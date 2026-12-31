const pool = require('../../../config/db');
const { getCurrentOrgId } = require('../../../utils/orgContext');
const conditionModel = require('./auditFlowTemplateStepCondition');

async function readTemplateSteps(templateId, conn, withConditions) {
  const orgId = await getCurrentOrgId();
  const db = conn || pool;
  const [rows] = await db.query(
    'SELECT * FROM audit_flow_template_steps WHERE template_id = ? AND org_id = ? ORDER BY sort_order',
    [templateId, orgId]
  );

  if (withConditions) await attachConditions(rows, db, orgId);
  return rows;
}

function getByTemplateId(templateId, conn) {
  return readTemplateSteps(templateId, conn, true);
}

// 发起和编辑会按流程顺序单独读条件，事务内仍要在锁定模板后重读。
function getRowsByTemplateId(templateId, conn) {
  return readTemplateSteps(templateId, conn, false);
}

// 新建或编辑申请时只能指定第一步。允许指定后，调用方再单独读取这一步的条件。
async function getFirstStepForDesignation(templateId) {
  const orgId = await getCurrentOrgId();
  const [rows] = await pool.query(
    `SELECT id, approver_type, allow_approver_designation FROM audit_flow_template_steps
      WHERE template_id = ? AND org_id = ? AND sort_order = 1 LIMIT 1`,
    [templateId, orgId]
  );
  return rows[0] || null;
}

async function getGroupedByTemplateIds(templateIds, conn) {
  const grouped = new Map(templateIds.map(id => [id, []]));
  if (!grouped.size) return grouped;
  const orgId = await getCurrentOrgId();
  const db = conn || pool;
  // 用模板表的原始主键归组，保持与数据库对历史编号的匹配方式一致。
  const [rows] = await db.query(
    `SELECT s.*, t.id AS template_key FROM audit_flow_template_steps s
     JOIN audit_flow_templates t ON t.id = s.template_id AND t.org_id = s.org_id
     WHERE t.id IN (?) AND s.org_id = ? ORDER BY s.sort_order`,
    [templateIds, orgId]
  );
  await attachConditions(rows, db, orgId);
  for (const row of rows) grouped.get(row.template_key).push(row);
  return grouped;
}

async function attachConditions(rows, db, orgId) {
  if (!rows.length) return;
  const [conditions] = await db.query(
    'SELECT * FROM audit_flow_template_step_conditions WHERE template_step_id IN (?) AND org_id = ? ORDER BY sort_order',
    [rows.map(row => row.id), orgId]
  );
  const byStep = new Map();
  for (const row of rows) {
    row.conditions = [];
    byStep.set(row.id, row.conditions);
  }
  for (const condition of conditions) byStep.get(condition.template_step_id)?.push(condition);
}

async function getById(id) {
  const orgId = await getCurrentOrgId();
  const [rows] = await pool.query(
    'SELECT * FROM audit_flow_template_steps WHERE id = ? AND org_id = ?',
    [id, orgId]
  );
  if (rows[0]) {
    rows[0].conditions = await conditionModel.getByTemplateStepId(id);
  }
  return rows[0] || null;
}

async function create(id, data, conn) {
  const { templateId, sortOrder, actionType, name, allowApproverDesignation } = data;
  const orgId = await getCurrentOrgId();
  const db = conn || pool;
  await db.query(
    `INSERT INTO audit_flow_template_steps
     (id, template_id, sort_order, action_type, allow_approver_designation, name, org_id)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [id, templateId, sortOrder || 1, actionType || 'sign', allowApproverDesignation ? 1 : 0, name || '', orgId]
  );
}

async function removeByTemplateId(templateId, conn) {
  const orgId = await getCurrentOrgId();
  const db = conn || pool;
  // FK CASCADE handles condition cleanup, but be explicit
  await conditionModel.removeByTemplateId(templateId, db);
  await db.query('DELETE FROM audit_flow_template_steps WHERE template_id = ? AND org_id = ?', [templateId, orgId]);
}

async function remove(id, conn) {
  const orgId = await getCurrentOrgId();
  const db = conn || pool;
  await conditionModel.removeByTemplateStepId(id, db);
  await db.query('DELETE FROM audit_flow_template_steps WHERE id = ? AND org_id = ?', [id, orgId]);
}

module.exports = {
  getByTemplateId, getRowsByTemplateId, getFirstStepForDesignation, getGroupedByTemplateIds,
  getById, create, removeByTemplateId, remove
};
