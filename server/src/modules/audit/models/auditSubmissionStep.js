const pool = require('../../../config/db');
const natureRulePolicy = require('../../../core/services/natureRulePolicy');
const identityNatureRule = require('../../../core/models/identityNatureRule');
const { getCurrentOrgId } = require('../../../utils/orgContext');
const { getColumns, requireSnapshotColumns } = require('../services/auditSchemaCapabilities');
const { memo, getState } = require('../../../utils/requestWork');
const changes = require('../../../core/models/operationRows').trackLockedRows('audit_step');

function rememberStep(conn, row) {
  changes.remember(conn, row.id, { status: row.status, stepIndex: row.sort_order, round: row.round, type: row.action_type });
}
const {
  resolveActorAssignment,
  snapshotToAssignment,
  listActiveAssignments
} = require('../services/auditAssignmentContext');
const {
  effectiveConditionsForAuthorization,
  validateConditionShape
} = require('../services/auditWorkflowPolicy');

async function getBySubmissionId(submissionId, conn) {
  const orgId = await getCurrentOrgId();
  const db = conn || pool;
  const [rows] = await db.query(
    'SELECT * FROM audit_submission_steps WHERE submission_id = ? AND org_id = ? ORDER BY sort_order',
    [submissionId, orgId]
  );
  return rows;
}

async function getBySubmissionIdForUpdate(submissionId, conn) {
  const orgId = await getCurrentOrgId();
  const [rows] = await conn.query(
    `SELECT * FROM audit_submission_steps
      WHERE submission_id = ? AND org_id = ?
      ORDER BY round, sort_order, id
      FOR UPDATE`,
    [submissionId, orgId]
  );
  for (const row of rows) rememberStep(conn, row);
  return rows;
}

async function getById(id) {
  const orgId = await getCurrentOrgId();
  const [rows] = await pool.query(
    'SELECT * FROM audit_submission_steps WHERE id = ? AND org_id = ?',
    [id, orgId]
  );
  return rows[0] || null;
}

async function getByIdForUpdate(id, conn) {
  const orgId = await getCurrentOrgId();
  const [rows] = await conn.query(
    'SELECT * FROM audit_submission_steps WHERE id = ? AND org_id = ? FOR UPDATE',
    [id, orgId]
  );
  if (rows[0]) rememberStep(conn, rows[0]);
  return rows[0] || null;
}

async function getCurrentStep(submissionId, currentStepIndex) {
  const orgId = await getCurrentOrgId();
  const [rows] = await pool.query(
    'SELECT * FROM audit_submission_steps WHERE submission_id = ? AND sort_order = ? AND org_id = ? ORDER BY round DESC LIMIT 1',
    [submissionId, currentStepIndex, orgId]
  );
  return rows[0] || null;
}

/**
 * Read current template conditions only while creating or explicitly editing a flow.
 * Historical submission authorization must never call this function.
 * @param {string} templateStepId
 * @returns {Array|null} parsed conditions array or null
 */
async function getTemplateStepConditions(templateStepId) {
  const orgId = await getCurrentOrgId();
  const [condRows] = await pool.query(
    'SELECT * FROM audit_flow_template_step_conditions WHERE template_step_id = ? AND org_id = ? ORDER BY sort_order',
    [templateStepId, orgId]
  );
  if (!condRows.length) return null;
  return condRows.map(c => ({
    conditionType: c.condition_type,
    natureIds: natureRulePolicy.normalize(c.nature_ids),
    personHrIds: c.person_hr_ids,
    assignmentIds: c.assignment_ids,
    departmentScope: c.department_scope,
    specificDepartmentId: c.specific_department_id,
    workGroupScope: c.work_group_scope,
    specificWorkGroupId: c.specific_work_group_id,
    identityScope: c.identity_scope,
    specificIdentityId: c.specific_identity_id
  }));
}

// 同一申请的步骤来自同一条提交记录。只准备提交人资料，各任职仍分别判断审批条件。
async function loadPendingSubmitters(orgId, pendingRows) {
  const bySubmission = new Map();
  const missing = new Map();
  for (const row of pendingRows) {
    if (bySubmission.has(row.submission_id)) continue;
    const snapshot = snapshotToAssignment(row.submitted_context_snapshot, row.submitted_by);
    bySubmission.set(row.submission_id, snapshot);
    const id = row.submitted_assignment_id;
    if (snapshot || !id) continue;
    if (!missing.has(id)) missing.set(id, []);
    missing.get(id).push(row.submission_id);
  }
  const ids = [...missing.keys()];
  for (let start = 0; start < ids.length; start += 500) {
    const assignments = await listActiveAssignments(orgId, { assignmentIds: ids.slice(start, start + 500) });
    for (const assignment of assignments) {
      for (const submissionId of missing.get(assignment.assignment_id) || []) {
        bySubmission.set(submissionId, assignment);
      }
    }
  }
  return bySubmission;
}

/**
 * Get pending steps that the given approver can approve.
 * Authorization is based exclusively on the immutable step_conditions_json snapshot.
 * Missing or corrupt historical snapshots fail closed and must never fall back to
 * the mutable template or legacy flat fields.
 */
async function getPendingByApprover(actor, approverOverride, options = {}) {
  const orgId = await getCurrentOrgId();
  const approver = approverOverride || await resolveActorAssignment(actor, orgId);
  if (!approver) return [];
  // 列表、轮询版本和待办使用同一组字段。创建时间沿用步骤值，申请编号和提交人取自原申请。
  const [pendingRows] = await memo('auditPending:' + orgId, async () => {
    // 历史库可能没有旧版展示列。审批资格始终由步骤条件快照决定。
    const columns = await getColumns('audit_submission_steps');
    const scope = columns.has('scope_type') ? 'ass.scope_type' : 'NULL AS scope_type';
    return pool.query(
      `SELECT ass.id, ass.submission_id, ass.sort_order, ass.round, ass.action_type, ass.created_at,
              ass.step_conditions_json, ass.approver_type, ass.approver_identity_id, ${scope}, ass.step_name,
              asub.submission_number, asub.title, asub.submitted_by, asub.submitted_assignment_id, asub.submitted_context_snapshot
       FROM audit_submission_steps ass
       JOIN audit_submissions asub ON asub.id = ass.submission_id AND asub.org_id = ass.org_id
       WHERE ass.status = 'pending' AND asub.status = 'in_progress'
         AND ass.sort_order = asub.current_step_index AND ass.org_id = ?
         AND ass.round = (SELECT MAX(newer.round) FROM audit_submission_steps newer
           WHERE newer.org_id = ass.org_id AND newer.submission_id = ass.submission_id
             AND newer.sort_order = ass.sort_order)`,
      [orgId]
    );
  });

  const submitterMap = await memo('auditSubmitterBatch:' + orgId, () => loadPendingSubmitters(orgId, pendingRows));
  let rows = [];

  for (const row of pendingRows) {
    const submitter = submitterMap.get(row.submission_id);
    if (!submitter) continue;

    if (!row.step_conditions_json) continue;
    try {
      const conditions = await memo('auditConditions:' + orgId + ':' + row.id, () => JSON.parse(row.step_conditions_json));
      if (matchesAnyCondition(conditions, approver, [submitter])) rows.push(row);
    } catch (_) {
      // 快照缺失或损坏时失败关闭；模板后续修改不得重新授权历史步骤。
    }
  }

  // Deduplicate by submission_id: keep only the MAX round per submission.
  // After resubmission, old rounds' pending steps still exist in the DB,
  // but the approver should only see the latest round's pending step.
  let bestBySubmission = {};
  for (let ri = 0; ri < rows.length; ri++) {
    let r = rows[ri];
    let sid = r.submission_id;
    if (!bestBySubmission[sid] || r.round > bestBySubmission[sid].round) {
      bestBySubmission[sid] = r;
    }
  }
  rows = Object.values(bestBySubmission);


  // Sort by created_at DESC
  if (!options.unsorted) rows.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  return rows;
}

/**
 * Helper: check if a value exists in a comma-separated list.
 * Both inputs are coerced to strings for robust comparison.
 */
function csvSet(csv) {
  const source = String(csv || '');
  const state = getState();
  if (!state || !state.readOnly) return new Set(source.split(',').map(value => value.trim()).filter(Boolean));
  if (!state.conditionSets) state.conditionSets = new Map();
  if (!state.conditionSets.has(source)) state.conditionSets.set(source, new Set(source.split(',').map(value => value.trim()).filter(Boolean)));
  return state.conditionSets.get(source);
}

function inCsv(csv, value) {
  if (csv == null || value == null) return false;
  let csvStr = String(csv).trim();
  let valStr = String(value).trim();
  if (!csvStr || !valStr) return false;
  return csvSet(csvStr).has(valStr);
}

/**
 * Check whether the approver matches ANY condition in the conditions array.
 *
 * 运行时指定会以 designationOverride 标记附加到原始条件之后。存在该标记时，
 * 只检查本轮指定岗位；原始条件继续保留，供驳回重提恢复。没有本轮指定时，
 * 严格按模板原始条件的 OR 关系判断。
 *
 * @param {Array} conditions - Parsed JSON array of approver conditions
 * @param {object} approver - Candidate approver HR info
 * @param {object} submitter - Submission submitter HR info
 * @returns {boolean}
 */
function matchesAnyCondition(conditions, approver, submitter) {
  if (!Array.isArray(conditions) || !conditions.length) return false;
  const effectiveConditions = effectiveConditionsForAuthorization(conditions);

  for (const cond of effectiveConditions) {
    if (!validateConditionShape(cond).ok) return false;
    if (!natureRulePolicy.matches(cond.natureIds, approver.assignment_kind)) continue;
    if (cond.conditionType === 'submitter') {
      // 本人绑定申请发起时的自然人与岗位，不能在换岗后扩大权限。
      const submitters = Array.isArray(submitter) ? submitter : [submitter];
      if (submitters.some(item => item && approver.person_id && approver.assignment_id
        && String(item.person_id || '') === String(approver.person_id)
        && String(item.assignment_id || '') === String(approver.assignment_id))) return true;
    } else if (cond.conditionType === 'person') {
      // Person condition: approver must be in the personHrIds list
      const personMatch = csvSet(cond.personHrIds).has(String(approver.id));
      const assignmentIds = csvSet(cond.assignmentIds || cond.personAssignmentIds);
      // 人员条件必须同时绑定明确岗位。旧条件没有 assignmentIds 时失败关闭，
      // 禁止同一自然人切换到另一个岗位后继承原岗位的审批权限。
      const assignmentMatch = assignmentIds.size > 0 &&
        assignmentIds.has(String(approver.assignment_id || ''));
      if (personMatch && assignmentMatch) return true;
    } else {
      let identMatch = matchesIdentityScopeCondition(cond, approver, submitter);
      if (identMatch) return true;
    }
  }

  return false;
}

/**
 * Check whether an approver matches an identity_scope condition.
 * Each dimension (department, work_group, identity) is independently resolved.
 * @param {object} cond - Single condition from step_conditions_json
 * @param {object} approver - Candidate approver
 * @param {object} submitter - Submission submitter
 * @returns {boolean}
 */
function matchesIdentityScopeCondition(cond, approver, submitter) {
  if (!validateConditionShape(cond).ok || cond.conditionType !== 'identity_scope') return false;
  if (!natureRulePolicy.matches(cond.natureIds, approver.assignment_kind)) return false;
  const submitters = Array.isArray(submitter) ? submitter.filter(Boolean) : (submitter ? [submitter] : []);
  // Department check
  let deptScope = cond.departmentScope || 'all';
  if (deptScope === 'specific') {
    let specificDeptId = (cond.specificDepartmentId || '').trim();
    if (!specificDeptId || !inCsv(specificDeptId, approver.department_id)) return false;
  } else if (deptScope === 'own') {
    let deptOwnMatch = submitters.some(function(item) {
      return String(approver.department_id) === String(item.department_id);
    });
    if (!deptOwnMatch) return false;
  }

  // Work group check
  let wgScope = cond.workGroupScope || 'all';
  if (wgScope === 'specific') {
    let specificWgId = (cond.specificWorkGroupId || '').trim();
    if (!specificWgId || !inCsv(specificWgId, approver.work_group_id)) return false;
  } else if (wgScope === 'own') {
    let wgOwnMatch = submitters.some(function(item) {
      return String(approver.work_group_id) === String(item.work_group_id);
    });
    if (!wgOwnMatch) return false;
  }
  // Identity check
  let identScope = cond.identityScope || 'all';
  if (identScope === 'specific') {
    let specificIdentId = (cond.specificIdentityId || '').trim();
    if (!specificIdentId || !inCsv(specificIdentId, approver.identity_id)) return false;
  } else if (identScope === 'own') {
    let identOwnMatch = submitters.some(function(item) {
      return String(approver.identity_id) === String(item.identity_id);
    });
    if (!identOwnMatch) return false;
  }
  return true;
}

/**
 * Legacy scope check for flat-field steps.
 * @param {object} step - The submission step row
 * @param {object} approver - The candidate approver's HR info
 * @param {object} submitter - The submission submitter's HR info
 */
function matchesScope(step, approver, submitter) {
  const submitters = Array.isArray(submitter) ? submitter.filter(Boolean) : (submitter ? [submitter] : []);
  const scopeType = (step.scope_type || '').trim();
  if (!scopeType || scopeType === 'all') return true;

  if (scopeType === 'same_department') {
    return submitters.some(function(item) {
      return String(approver.department_id) === String(item.department_id);
    });
  }

  if (scopeType === 'same_work_group') {
    return submitters.some(function(item) {
      return String(approver.work_group_id) === String(item.work_group_id);
    });
  }

  if (scopeType === 'specific_department') {
    const departmentId = String(step.scope_department_id || '').trim();
    return Boolean(departmentId) &&
      String(approver.department_id || '') === departmentId;
  }

  if (scopeType === 'specific_work_group') {
    const departmentId = String(step.scope_department_id || '').trim();
    const workGroupId = String(step.scope_work_group_id || '').trim();
    return Boolean(departmentId && workGroupId) &&
      String(approver.department_id || '') === departmentId &&
      String(approver.work_group_id || '') === workGroupId;
  }

  // Unknown or corrupt legacy scope values must never broaden approval access.
  return false;
}

async function create(id, data, conn) {
  const {
    submissionId, templateStepId, sortOrder,
    approverType, approverHrId, approverIdentityId,
    actionType, round, status,
    stepConditionsJson, stepName, allowApproverDesignation
  } = data;
  const orgId = await getCurrentOrgId();
  const db = conn || pool;
  const conditions = typeof stepConditionsJson === 'string' ? JSON.parse(stepConditionsJson) : stepConditionsJson;
  const savedRound = Number.isInteger(Number(round)) && Number(round) >= 0 ? Number(round) : 1;
  if (Array.isArray(conditions)) {
    for (const condition of conditions) {
      await identityNatureRule.validate(db, orgId, condition.natureIds, condition.specificIdentityId);
    }
  }
  await db.query(
    `INSERT INTO audit_submission_steps
     (id, submission_id, template_step_id, sort_order, approver_type, approver_hr_id, approver_identity_id,
      step_conditions_json,
       action_type, allow_approver_designation, step_name, status, round, org_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id, submissionId, templateStepId || null, sortOrder || 1,
      approverType || 'identity', approverHrId || null, approverIdentityId || null,
      stepConditionsJson || null,
      actionType || 'sign', allowApproverDesignation ? 1 : 0, stepName || '', status || 'pending',
      savedRound, orgId
    ]
  );
  changes.created(db, id, { status: status || 'pending', stepIndex: sortOrder || 1,
    round: savedRound, type: actionType || 'sign' });
}

async function updateStatus(id, data, conn) {
  const {
    status,
    comment,
    rejectionReason,
    processedAt,
    processedPersonId,
    processedAssignmentId,
    processedContextSnapshot
  } = data;
  const orgId = await getCurrentOrgId();
  const db = conn || pool;
  const fields = ['status = ?'];
  const params = [status];

  if (comment !== undefined) { fields.push('comment = ?'); params.push(comment); }
  if (rejectionReason !== undefined) { fields.push('rejection_reason = ?'); params.push(rejectionReason); }
  if (processedAt !== undefined) { fields.push('processed_at = ?'); params.push(processedAt); }

  const availableColumns = await getColumns('audit_submission_steps', db);
  requireSnapshotColumns(availableColumns, 'processed');
  if (availableColumns.has('processed_person_id')) {
    fields.push('processed_person_id = ?');
    params.push(processedPersonId || null);
  }
  if (availableColumns.has('processed_assignment_id')) {
    fields.push('processed_assignment_id = ?');
    params.push(processedAssignmentId || null);
  }
  if (availableColumns.has('processed_context_snapshot')) {
    fields.push('processed_context_snapshot = ?');
    params.push(processedContextSnapshot && typeof processedContextSnapshot === 'object'
      ? JSON.stringify(processedContextSnapshot)
      : processedContextSnapshot || null);
  }

  params.push(id, orgId);
  const [result] = await db.query(`UPDATE audit_submission_steps SET ${fields.join(', ')} WHERE id = ? AND org_id = ?`, params);
  changes.updated(db, id, result, 'update', { status });
}

async function getMaxRound(submissionId, sortOrder, conn) {
  const orgId = await getCurrentOrgId();
  const db = conn || pool;
  const [rows] = await db.query(
    'SELECT MAX(round) AS max_round FROM audit_submission_steps WHERE submission_id = ? AND sort_order = ? AND org_id = ?',
    [submissionId, sortOrder, orgId]
  );
  return (rows[0] && rows[0].max_round) || 1;
}

async function removeBySubmissionId(submissionId, conn) {
  const orgId = await getCurrentOrgId();
  const db = conn || pool;
  await db.query('DELETE FROM audit_submission_steps WHERE submission_id = ? AND org_id = ?', [submissionId, orgId]);
}

module.exports = {
  getBySubmissionId, getBySubmissionIdForUpdate, getById, getByIdForUpdate, getCurrentStep, getPendingByApprover, create, updateStatus, getMaxRound,
  removeBySubmissionId,
  getTemplateStepConditions,
  matchesScope, matchesAnyCondition, matchesIdentityScopeCondition
};
