const localeCopy = require('../../locales/zh-CN/generated/core/routes/hrProfile');
const retiredCopy = require('../../locales/zh-CN/generated/core/routes/admin');
const personnelCopy = require('../../locales/zh-CN/core/personnel');
const authorizationCopy = require('../../locales/zh-CN/authorization');
const { authorizationError } = require('../services/authorizationError');
const { format: localeFormat } = require('../../locales/runtime');
const express = require('express');
const router = express.Router();
const { createNotification } = require('../../modules/audit/utils/notificationHelper');
const { safeString, generateId, buildNameMap, normalizeEmptyValue } = require('../../utils/helpers');
const { nowMysqlUtc } = require('../../utils/dateTime');
const { normalizeDateValue, normalizeDateTimeValue } = require('../../utils/dateValue');
const { getCurrentOrgId } = require('../../utils/orgContext');
const { resolveCurrentAdmin } = require('../services/adminRequestContext');
const { resolveSelfHrProfileSubject } = require('../services/selfHrProfileSubject');
const hrInfoModel = require('../models/hrInfo');
const departmentModel = require('../models/department');
const identityModel = require('../models/identity');
const workGroupModel = require('../models/workGroup');
const profileTemplateModel = require('../models/hrProfileTemplate');
const profileFieldModel = require('../models/hrProfileField');
const profileApplicability = require('../models/hrProfileApplicability');
const profileRecordModel = require('../models/hrProfileRecord');
const profileValueModel = require('../models/hrProfileValue');
const profileReviewEventModel = require('../models/hrProfileReviewEvent');
const templateLibrary = require('../services/hrProfileTemplateLibrary');
const { loadEffectivePermissions, hasAnyPermission } = require('../services/adminPermissions');
const { resolveHrBindingStates } = require('../services/userBindingStatus');
const { countUserCharacters } = require('../services/hrDomainPolicy');
const unifiedIdentityModel = require('../models/unifiedIdentity');
const pool = require('../../config/db');

const TEMPLATE_KEY = 'default_hr_profile_template';
const MODE_TEXT_MAP = {
  direct: personnelCopy.profileModeDirect,
  audit: personnelCopy.profileModeAudit,
  readonly: personnelCopy.profileModeReadonly
};
const PROFILE_STATUS_TEXT = {
  pending: personnelCopy.profileStatusPending,
  rejected: personnelCopy.profileStatusRejected,
  approved: personnelCopy.profileStatusApproved
};

function sendHrProfileFailure(req, res, error) {
  if (error.code === 'authorization_forbidden') return res.status(403).json({ status: 'forbidden', message: localeCopy.copy_f048be09ae });
  if (error.code === 'authorization_conflict') return res.status(409).json({ status: error.code, message: authorizationCopy.conflict });
  if (error.code === 'authorization_stale_reference') return res.status(409).json({ status: error.code, message: authorizationCopy.staleReference });
  if (req.logger) {
    req.logger.error('HR profile operation failed', {
      event: 'hr.profile.operation_failed',
      endpoint: safeString(req.path),
      code: safeString(error && error.code),
      error: safeString(error && error.message)
    });
  }
  return res.status(500).json({
    status: 'error',
    message: personnelCopy.hrProfileOperationFailed
  });
}

function parseJsonObject(value) {
  if (!value) return {};
  if (value && typeof value === 'object' && !Array.isArray(value)) return value;
  try {
    const parsed = JSON.parse(String(value));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch (_) {
    return {};
  }
}

function parseJsonArray(value) {
  if (Array.isArray(value)) return value;
  try {
    const parsed = value ? JSON.parse(String(value)) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch (_) {
    return [];
  }
}

function profileFieldResponse(field, historical) {
  return {
    id: safeString(field.id),
    label: safeString(field.label),
    type: safeString(field.type || 'text'),
    required: historical ? false : Boolean(field.required),
    minLength: field.min_length,
    maxLength: field.max_length,
    numberRule: field.number_rule,
    allowDecimal: Boolean(field.allow_decimal),
    minDigits: field.min_digits,
    maxDigits: field.max_digits,
    minValue: field.min_value,
    maxValue: field.max_value,
    options: parseJsonArray(field.options_json),
    historical: Boolean(historical)
  };
}

async function ensureAdmin(req) {
  return req.admin || await resolveCurrentAdmin(req);
}

async function ensureTemplatePermission(req, permissionKeys) {
  if (req.unifiedAuthorization) {
    const actions = {
      '/listHrProfileTemplates': ['hr.profileTemplates.read', 'hr.profileSelection.read'],
      '/saveHrProfileTemplateDefinition': [req.body.id ? 'hr.profileTemplates.update' : 'hr.profileTemplates.create'],
      '/duplicateHrProfileTemplateDefinition': ['hr.profileTemplates.create'],
      '/deleteHrProfileTemplateDefinition': ['hr.profileTemplates.delete'],
      '/getHrProfileTemplateSwitchContext': ['hr.profileSelection.read'],
      '/previewHrProfileTemplateSwitch': ['hr.profileSelection.update'],
      '/applyHrProfileTemplateSwitch': ['hr.profileSelection.update'],
      '/saveOrgHrProfileTemplateSettings': ['hr.profileSelection.update'],
      '/getHrProfileFieldApplicability': ['hr.profileSelection.read', 'hr.profileSelection.update'],
      '/saveHrProfileFieldApplicability': ['hr.profileSelection.update']
    };
    const capabilities = actions[req.path] || [];
    const reference = req.unifiedAuthorization.reference;
    const templateId = safeString(req.body.id);
    const context = await require('../models/hrAuthorization').templateAccess(reference, capabilities, null, templateId);
    context.authorize = connection => require('../models/hrAuthorization').templateAccess(reference, capabilities, connection, templateId);
    return context;
  }
  const admin = await ensureAdmin(req);
  if (!admin) return null;
  const orgId = await getCurrentOrgId();
  const effective = req.adminPermissions || await loadEffectivePermissions(admin, orgId);
  if (!hasAnyPermission(effective, permissionKeys)) return null;
  return { admin, orgId, effective, authorize: connection => require('../models/authorizationBusinessRoute').requireLegacyWrite(connection, orgId) };
}

function normalizeTemplateField(field) {
  return {
    id: safeString(field.id),
    label: safeString(field.label),
    type: safeString(field.type || 'text'),
    required: field.required === true,
    minLength: field.minLength == null ? null : Number(field.minLength),
    maxLength: field.maxLength == null ? null : Number(field.maxLength),
    numberRule: safeString(field.numberRule || 'value_range'),
    allowDecimal: field.allowDecimal !== false,
    minDigits: field.minDigits == null ? null : Number(field.minDigits),
    maxDigits: field.maxDigits == null ? null : Number(field.maxDigits),
    minValue: field.minValue == null ? null : Number(field.minValue),
    maxValue: field.maxValue == null ? null : Number(field.maxValue),
    options: Array.isArray(field.options) ? field.options.map((item) => safeString(item)).filter(Boolean) : []
  };
}

function validateFieldValue(field, rawValue, isAdmin) {
  const value = normalizeEmptyValue(rawValue);
  if (field.required && !value && !isAdmin) return localeFormat(localeCopy.copy_377d9cc43d, [field.label]);
  if (!value) return '';
  if (field.type === 'text') {
    const characterCount = countUserCharacters(value);
    if (field.minLength != null && characterCount < field.minLength) return localeFormat(localeCopy.copy_245abb6cb3, [field.label, field.minLength]);
    if (field.maxLength != null && characterCount > field.maxLength) return localeFormat(localeCopy.copy_0d42479c01, [field.label, field.maxLength]);
    return '';
  }
  if (field.type === 'number') {
    if (field.allowDecimal === false && !/^[+-]?\d+$/.test(value)) return localeFormat(localeCopy.copy_25da4c9917, [field.label]);
    const num = Number(value);
    if (!Number.isFinite(num)) return localeFormat(localeCopy.copy_803a916bfb, [field.label]);
    if (field.numberRule === 'length_range') {
      const nlen = String(value).replace(/^[+-]/, '').replace('.', '').length;
      if (field.minDigits != null && nlen < field.minDigits) return localeFormat(localeCopy.copy_8d415deaa0, [field.label, field.minDigits]);
      if (field.maxDigits != null && nlen > field.maxDigits) return localeFormat(localeCopy.copy_8ce15854f9, [field.label, field.maxDigits]);
    } else {
      if (field.minValue != null && num < field.minValue) return localeFormat(localeCopy.copy_2c1cbd4cee, [field.label, field.minValue]);
      if (field.maxValue != null && num > field.maxValue) return localeFormat(localeCopy.copy_3f2df8f2ed, [field.label, field.maxValue]);
    }
    return '';
  }
  if (field.type === 'sequence') { if (field.options.indexOf(value) === -1) return localeFormat(localeCopy.copy_02808711c5, [field.label]); return ''; }
  if (field.type === 'date' && !normalizeDateValue(value)) return localeFormat(localeCopy.copy_c8aa4ca152, [field.label]);
  if (field.type === 'datetime' && !normalizeDateTimeValue(value)) return localeFormat(localeCopy.copy_c8aa4ca152, [field.label]);
  if (field.type === 'phone' && !/^1[3-9]\d{9}$/.test(value)) return localeFormat(localeCopy.copy_e840878ac4, [field.label]);
  if (field.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return localeFormat(localeCopy.copy_f117197c23, [field.label]);
  return '';
}

function profileCompleteness(fields, effectiveValues, pendingValues, auditStatus) {
  const source = auditStatus === 'pending' && Object.keys(pendingValues || {}).length
    ? pendingValues
    : effectiveValues;
  const missingRequiredFieldIds = (fields || [])
    .filter((field) => field.required)
    .filter((field) => !safeString(source && source[field.id]))
    .map((field) => field.id);
  return {
    isComplete: missingRequiredFieldIds.length === 0,
    missingRequiredFieldIds
  };
}

/**
 * 补充资料的提交信息分两组，各自独立、互不覆盖：
 *   本人提交（submitted）：时间 + 提交人（本人）；
 *   管理员维护（maintained）：时间 + 维护人。
 * 历史数据两组都可能没有记录，此时只给“资料最后变更时间”，不猜提交人。
 */
function profileSubmissionFields(submissions, record) {
  const self = submissions && submissions.self;
  const admin = submissions && submissions.admin;
  return {
    selfSubmittedAt: self ? (self.created_at || null) : null,
    selfSubmittedByName: self ? safeString(self.reviewer_name) : '',
    maintainedAt: admin ? (admin.created_at || null) : null,
    maintainedByName: admin ? safeString(admin.reviewer_name) : '',
    maintainedByPersonId: admin ? safeString(admin.reviewer_person_id) : '',
    lastChangedAt: (record && (record.reviewed_at || record.updated_at)) || null
  };
}

/**
 * 状态以“当前模板的必填完整性”为准：旧数据可能带着 approved 但必填是空的，
 * 这种记录对外只能显示未提交，不能继续算已生效。
 */
function effectiveProfileStatus(auditStatus, completeness) {
  const status = safeString(auditStatus) || 'none';
  if (status === 'approved' && completeness && !completeness.isComplete) return 'none';
  return status;
}

async function enrichHrWithOrg(hr) {
  if (!hr) return null;
  const [departments, identities, workGroups] = await Promise.all([
    departmentModel.getAll(), identityModel.getAll(), workGroupModel.getAll()
  ]);
  const deptMap = buildNameMap(departments);
  const identMap = buildNameMap(identities);
  const wgMap = buildNameMap(workGroups);
  return {
    id: hr.id, name: safeString(hr.name), studentId: safeString(hr.student_id),
    personId: safeString(hr.person_id),
    membershipId: safeString(hr.membership_id),
    membershipStatus: safeString(hr.membership_status) || 'active',
    joinedAt: hr.joined_at || null,
    leftAt: hr.left_at || null,
    departmentId: safeString(hr.department_id), department: deptMap.get(safeString(hr.department_id)) || '',
    identityId: safeString(hr.identity_id), identity: identMap.get(safeString(hr.identity_id)) || '',
    workGroupId: safeString(hr.work_group_id), workGroup: wgMap.get(safeString(hr.work_group_id)) || ''
  };
}

// getUserHrProfile
router.post('/getUserHrProfile', async (req, res) => {
  try {
    const subject = await resolveSelfHrProfileSubject(req);
    if (subject.status !== 'success') return res.json(subject);
    const { hr } = subject;

    const template = await profileTemplateModel.getByTemplateKey(TEMPLATE_KEY);
    const templateFields = template?.id ? await profileFieldModel.getByTemplateId(template.id) : [];
    const activeFields = await profileApplicability.forMember(templateFields, hr.id, subject.organizationId);
    const templateData = template ? {
      description: template.description || '',
      editMode: template.edit_mode || 'direct',
      modeText: MODE_TEXT_MAP[template.edit_mode || 'direct'] || MODE_TEXT_MAP.direct,
      fields: template.id
        ? activeFields.map((f) => ({
            id: f.id, label: f.label, type: f.type, required: !!f.required,
            minLength: f.min_length, maxLength: f.max_length,
            numberRule: f.number_rule, allowDecimal: !!f.allow_decimal,
            minDigits: f.min_digits, maxDigits: f.max_digits,
            minValue: f.min_value, maxValue: f.max_value,
            hint: f.hint || '',
            options: f.options_json ? JSON.parse(f.options_json) : []
          }))
        : []
    } : null;

    const record = await profileRecordModel.getByHrId(hr.id);
    const activeFieldIds = new Set(templateData ? templateData.fields.map((field) => field.id) : []);
    let values = {};
    let pendingValues = {};
    if (record) {
      const [vals, pvals] = await Promise.all([
        profileValueModel.getByRecordIdAndPending(record.id, 0),
        profileValueModel.getByRecordIdAndPending(record.id, 1)
      ]);
      vals.forEach((v) => { if (activeFieldIds.has(v.field_id)) values[v.field_id] = v.field_value; });
      pvals.forEach((v) => { if (activeFieldIds.has(v.field_id)) pendingValues[v.field_id] = v.field_value; });
    }
    const auditStatus = record ? (record.audit_status || 'none') : 'none';
    const rejectionReason = record ? (record.rejection_reason || '') : '';
    const completeness = profileCompleteness(
      templateData ? templateData.fields : [], values, pendingValues, auditStatus
    );
    const displayStatus = effectiveProfileStatus(auditStatus, completeness);

    res.json({
      status: 'success',
      profile: await enrichHrWithOrg(hr),
      template: templateData,
      profileFieldsNotApplicable: templateFields.length > 0 && activeFields.length === 0,
      values, pendingValues, auditStatus: displayStatus, reviewStatus: auditStatus, rejectionReason,
      isComplete: completeness.isComplete,
      missingRequiredFieldIds: completeness.missingRequiredFieldIds,
      statusText: PROFILE_STATUS_TEXT[displayStatus] || localeCopy.copy_ede4536b9a
    });
  } catch (e) {
    return sendHrProfileFailure(req, res, e);
  }
});

// submitUserHrProfile
router.post('/submitUserHrProfile', async (req, res) => {
  try {
    const openid = ''; // 历史列不再写入微信身份；本人由统一账号与成员关系确定。
    const values = req.body.values && typeof req.body.values === 'object' ? req.body.values : {};
    const subject = await resolveSelfHrProfileSubject(req);
    if (subject.status !== 'success') return res.json(subject);
    const { hr, personId, organizationId: orgId } = subject;

    const result = await pool.withTransaction(async connection => {
      await unifiedIdentityModel.lockActiveBusinessSubjects(connection, [{ personId, legacyHrId: hr.id, organizationId: orgId }]);
      const template = await profileTemplateModel.getActiveSnapshot(connection, orgId, true);
      if (!template) return { status: 'missing_template', message: localeCopy.copy_8e41ad7690 };

    const editMode = template.edit_mode || 'direct';
    if (editMode === 'readonly') return { status: 'readonly', message: localeCopy.copy_a3d05cdf3f };

      const templateFields = await profileFieldModel.getByTemplateId(template.id, connection);
      const fields = await profileApplicability.forMember(templateFields, hr.id, orgId, connection);
      const applicableIds = new Set(fields.map(field => field.id));
      if (templateFields.some(field => !applicableIds.has(field.id) && (!fields.length || Object.hasOwn(values, field.id)))) {
        return { status: 'forbidden', message: localeCopy.copy_f048be09ae };
      }
    if (!fields.length) return { status: 'success', mode: editMode };
    const normalizedFields = fields.map((f) => ({
      id: f.id, label: f.label, type: f.type, required: !!f.required,
      minLength: f.min_length, maxLength: f.max_length,
      numberRule: f.number_rule, allowDecimal: !!f.allow_decimal,
      minDigits: f.min_digits, maxDigits: f.max_digits,
      minValue: f.min_value, maxValue: f.max_value,
      options: f.options_json ? JSON.parse(f.options_json) : []
    }));

    const normalizedValues = {};
    const activeFieldIds = normalizedFields.map((field) => field.id);
    for (const field of normalizedFields) {
      const rawValue = values[field.id];
      const err = validateFieldValue(field, rawValue);
      if (err) return { status: 'invalid_params', message: err };
      normalizedValues[field.id] = rawValue == null ? '' : String(rawValue).trim();
      if (field.type === 'date' && normalizedValues[field.id]) {
        const normalized = normalizeDateValue(normalizedValues[field.id]);
        if (normalized) normalizedValues[field.id] = normalized;
      }
      if (field.type === 'datetime' && normalizedValues[field.id]) {
        normalizedValues[field.id] = normalizeDateTimeValue(normalizedValues[field.id]) || normalizedValues[field.id];
      }
    }

    const nowUtc = nowMysqlUtc();
    // 本人提交在入口就要求必填齐全；这里再兜一次状态口径，保证“必填没填完”永远不会变成已生效。
    const completeness = profileCompleteness(normalizedFields, normalizedValues, {}, 'none');
    const submitStatus = editMode === 'audit'
      ? 'pending'
      : (completeness.isComplete ? 'approved' : 'none');
      const existing = await profileRecordModel.getByHrId(hr.id, connection, orgId, true);
      const recordId = existing ? existing.id : generateId();
      if (existing) {
        const pendingOutsideScope = editMode !== 'audit' && existing.audit_status === 'pending'
          && (await profileValueModel.getByRecordIdAndPending(recordId, 1, connection, orgId, true))
            .some(value => !applicableIds.has(value.field_id));
        await profileRecordModel.update(existing.id, {
          template_snapshot_id: template.id,
          ...(pendingOutsideScope ? {} : {
            audit_status: submitStatus,
            rejection_reason: '',
            requested_at: editMode === 'audit' ? nowUtc : existing.requested_at,
            reviewed_at: submitStatus === 'approved' ? nowUtc : (editMode === 'audit' ? existing.reviewed_at : null)
          }),
          updated_at: nowUtc
        }, connection, orgId);
      } else {
        await profileRecordModel.create(recordId, {
          hrId: hr.id,
          name: hr.name || '',
          openid,
          templateSnapshotId: template.id,
          auditStatus: submitStatus,
          requestedAt: editMode === 'audit' ? nowUtc : null,
          reviewedAt: submitStatus === 'approved' ? nowUtc : null
        }, connection, orgId);
      }
      const targetPending = editMode === 'audit' ? 1 : 0;
      await profileValueModel.removeByRecordIdAndPendingFields(
        recordId, targetPending, activeFieldIds, connection, orgId
      );
      if (editMode !== 'audit') {
        await profileValueModel.removeByRecordIdAndPendingFields(
          recordId, 1, activeFieldIds, connection, orgId
        );
      }
      // 批量写入：字段多时只发少量多值语句，事务内的语句数不再随字段数线性增长。
      await profileValueModel.createMany(
        Object.entries(normalizedValues).map(([fieldId, fieldValue]) => ({
          id: generateId(), recordId, isPending: targetPending === 1, fieldId, fieldValue
        })),
        connection,
        orgId
      );
      // 本人提交同样留痕，导出与详情才能回答“谁在什么时候提交的”。
      await profileReviewEventModel.create({
        recordId,
        action: 'submitted',
        reviewerPersonId: personId,
        reviewerContextId: req.authContext && req.authContext.contextId,
        effectiveValues: editMode === 'audit' ? {} : normalizedValues,
        pendingValues: editMode === 'audit' ? normalizedValues : {},
        organizationId: orgId
      }, connection);
      return { status: 'success', mode: editMode,
        message: editMode === 'audit' ? personnelCopy.profileSubmitted : personnelCopy.profileSaved };
    });
    return result.status === 'forbidden' ? res.status(403).json(result) : res.json(result);
  } catch (e) {
    return sendHrProfileFailure(req, res, e);
  }
});

router.post('/getHrProfileFieldApplicability', async (req, res) => {
  try {
    const context = await ensureTemplatePermission(req, ['hr.profile_templates.select']);
    if (!context) return res.status(403).json({ status: 'forbidden' });
    return res.json(await profileApplicability.list(context.orgId, context.authorize));
  } catch (error) {
    return sendHrProfileFailure(req, res, error);
  }
});

router.post('/saveHrProfileFieldApplicability', async (req, res) => {
  try {
    const context = await ensureTemplatePermission(req, ['hr.profile_templates.select']);
    if (!context) return res.status(403).json({ status: 'forbidden' });
    return res.json(await profileApplicability.save(context.orgId, req.body || {}, context.authorize));
  } catch (error) {
    return sendHrProfileFailure(req, res, error);
  }
});

// 共享模板库与当前组织快照
router.post('/listHrProfileTemplates', async (req, res) => {
  try {
    const context = await ensureTemplatePermission(req, ['hr.profile_templates.manage', 'hr.profile_templates.select', 'hr.profile_templates.manage.delete']);
    if (!context) return res.json({ status: 'forbidden', message: localeCopy.copy_6e88bbec97 });
    const [list, activeSnapshot] = await Promise.all([
      templateLibrary.listTemplates(), templateLibrary.getActiveSnapshot(context.orgId)
    ]);
    return res.json({
      status: 'success', list, activeSnapshot,
      canManage: hasAnyPermission(context.effective, ['hr.profile_templates.manage']),
      canSelect: hasAnyPermission(context.effective, ['hr.profile_templates.select'])
    });
  } catch (e) {
    return sendHrProfileFailure(req, res, e);
  }
});

router.post('/saveHrProfileTemplateDefinition', async (req, res) => {
  try {
    const context = await ensureTemplatePermission(req, ['hr.profile_templates.manage']);
    if (!context) return res.json({ status: 'forbidden', message: localeCopy.copy_6e88bbec97 });
    return res.json(await templateLibrary.saveDefinition(req.body || {}, context.admin, context.authorize));
  } catch (e) {
    return sendHrProfileFailure(req, res, e);
  }
});

router.post('/duplicateHrProfileTemplateDefinition', async (req, res) => {
  try {
    const context = await ensureTemplatePermission(req, ['hr.profile_templates.manage']);
    if (!context) return res.json({ status: 'forbidden', message: localeCopy.copy_6e88bbec97 });
    return res.json(await templateLibrary.duplicateDefinition(safeString(req.body.id), context.admin, context.authorize));
  } catch (e) {
    return sendHrProfileFailure(req, res, e);
  }
});

router.post('/deleteHrProfileTemplateDefinition', async (req, res) => {
  try {
    const context = await ensureTemplatePermission(req, ['hr.profile_templates.manage.delete']);
    if (!context) return res.json({ status: 'forbidden', message: localeCopy.copy_6e88bbec97 });
    return res.json(await templateLibrary.deleteDefinition(safeString(req.body.id), context.authorize));
  } catch (e) {
    return sendHrProfileFailure(req, res, e);
  }
});

router.post('/getHrProfileTemplateSwitchContext', async (req, res) => {
  try {
    const context = await ensureTemplatePermission(req, ['hr.profile_templates.select']);
    if (!context) return res.json({ status: 'forbidden', message: localeCopy.copy_04b27bdf7e });
    const result = await templateLibrary.getSwitchContext(context.orgId, safeString(req.body.targetTemplateId));
    return res.json(result ? { status: 'success', ...result } : { status: 'not_found', message: localeCopy.copy_53d06945ab });
  } catch (e) {
    return sendHrProfileFailure(req, res, e);
  }
});

router.post('/previewHrProfileTemplateSwitch', async (req, res) => {
  try {
    const context = await ensureTemplatePermission(req, ['hr.profile_templates.select']);
    if (!context) return res.json({ status: 'forbidden', message: localeCopy.copy_04b27bdf7e });
    const result = await templateLibrary.preflightSwitch(
      context.orgId, safeString(req.body.targetTemplateId), req.body.fieldActions
    );
    if (result && result.status !== 'success') {
      req.logger.warn('HR template switch preview rejected', {
        status: result.status,
        message: result.message,
        blockerCount: result.blockers ? result.blockers.length : 0
      });
    }
    return res.json(result);
  } catch (e) {
    return sendHrProfileFailure(req, res, e);
  }
});

router.post('/applyHrProfileTemplateSwitch', async (req, res) => {
  try {
    const context = await ensureTemplatePermission(req, ['hr.profile_templates.select']);
    if (!context) return res.json({ status: 'forbidden', message: localeCopy.copy_04b27bdf7e });
    const result = await templateLibrary.applySwitch(
      context.orgId, safeString(req.body.targetTemplateId), req.body.fieldActions,
      safeString(req.body.switchToken), req.body.confirmDelete === true, context.admin,
      req.body.ignoreInvalid === true, context.authorize
    );
    if (result && result.status !== 'success') {
      req.logger.warn('HR template switch apply rejected', {
        status: result.status,
        message: result.message
      });
    }
    return res.json(result);
  } catch (e) {
    return sendHrProfileFailure(req, res, e);
  }
});

router.post('/saveOrgHrProfileTemplateSettings', async (req, res) => {
  try {
    const context = await ensureTemplatePermission(req, ['hr.profile_templates.select']);
    if (!context) return res.json({ status: 'forbidden', message: localeCopy.copy_04b27bdf7e });
    return res.json(await templateLibrary.saveOrgSettings(
      context.orgId, safeString(req.body.description), safeString(req.body.editMode || 'direct'), context.admin, context.authorize
    ));
  } catch (e) {
    return sendHrProfileFailure(req, res, e);
  }
});

// 旧快照写接口已被模板定义接口替代，必须明确退役，禁止返回可误判的业务状态。
router.post('/saveHrProfileTemplate', (req, res) => {
  return res.status(410).json({
    status: 'legacy_api_retired',
    message: retiredCopy.copy_0429e2ed3a
  });
});

// listHrProfileAdminData
router.post('/listHrProfileAdminData', async (req, res) => {
  try {
    const reference = req.unifiedAuthorization?.reference;
    const admin = reference ? null : await ensureAdmin(req);
    if (!reference && !admin) return res.json({ status: 'forbidden', message: localeCopy.copy_f048be09ae });
    const result = reference
      ? await require('../models/hrAuthorization').readDirectory(reference, {}, build)
      : await build(null);
    return res.json(result);
  } catch (e) {
    return sendHrProfileFailure(req, res, e);
  }

  async function build(access) {
    const authorization = require('../models/hrAuthorization');
    const orgId = await getCurrentOrgId();
    const [template, hrRows, allRecords] = await Promise.all([
      profileTemplateModel.getByTemplateKey(TEMPLATE_KEY),
      access ? [...access.members.values()].map(member => member.row) : hrInfoModel.getMembershipDirectory(),
      profileRecordModel.getAll()
    ]);
    const records = access ? allRecords.filter(record => access.members.has(record.hr_id)) : allRecords;

    const [bindingStates, assignmentSummaries] = await Promise.all([
      access ? new Map() : resolveHrBindingStates(hrRows, orgId),
      unifiedIdentityModel.listDirectoryAssignmentSummaries(hrRows.map((row) => row.id), orgId)
    ]);

    const recordMap = new Map(records.map((r) => [safeString(r.hr_id), r]));

    const recordIds = records.map(r => r.id).filter(Boolean);
    const [allCurrentValues, allPendingValues] = await Promise.all([
      recordIds.length ? profileValueModel.getByRecordIdsAndPending(recordIds, 0) : [],
      recordIds.length ? profileValueModel.getByRecordIdsAndPending(recordIds, 1) : []
    ]);

    const currentValuesByRecord = new Map();
    allCurrentValues.forEach(v => {
      if (!currentValuesByRecord.has(v.record_id)) currentValuesByRecord.set(v.record_id, {});
      currentValuesByRecord.get(v.record_id)[v.field_id] = v.field_value;
    });
    const pendingValuesByRecord = new Map();
    allPendingValues.forEach(v => {
      if (!pendingValuesByRecord.has(v.record_id)) pendingValuesByRecord.set(v.record_id, {});
      pendingValuesByRecord.get(v.record_id)[v.field_id] = v.field_value;
    });
    // 最后一次提交（时间/提交人/类别）随列表一起返回，导出直接可用。
    const lastSubmissions = await profileReviewEventModel.listLatestSubmissionsByRecordIds(recordIds, orgId);

    const fields = template && template.id ? await profileFieldModel.getByTemplateId(template.id) : [];
    const fieldObjs = fields.map((f) => ({
      id: f.id, label: f.label, type: f.type, required: !!f.required,
      options: f.options_json ? JSON.parse(f.options_json) : []
    }));
    const activeFieldIds = new Set(fieldObjs.map((field) => field.id));

    const summarizeValues = (valsMap) => fieldObjs
      .map((f) => { const v = valsMap[f.id]; return v ? `${f.label}：${v}` : ''; })
      .filter(Boolean).join('；');

    const rows = [];
    for (const item of hrRows) {
      const record = recordMap.get(item.id);
      const currentRaw = record ? (currentValuesByRecord.get(record.id) || {}) : {};
      const pendingRaw = record ? (pendingValuesByRecord.get(record.id) || {}) : {};
      const currentValues = Object.keys(currentRaw).reduce((result, fieldId) => {
        if (activeFieldIds.has(fieldId)) result[fieldId] = currentRaw[fieldId];
        return result;
      }, {});
      const pendingValues = Object.keys(pendingRaw).reduce((result, fieldId) => {
        if (activeFieldIds.has(fieldId)) result[fieldId] = pendingRaw[fieldId];
        return result;
      }, {});
      const auditStatus = safeString(record ? record.audit_status || 'none' : 'none') || 'none';
      const applicable = new Set(profileApplicability.applicableFields(fields,
        assignmentSummaries.get(safeString(item.id))?.assignments || []).map(field => field.id));
      const completeness = profileCompleteness(fieldObjs.filter(field => applicable.has(field.id)), currentValues, pendingValues, auditStatus);
      const displayStatus = effectiveProfileStatus(auditStatus, completeness);
      const submission = profileSubmissionFields(
        record ? lastSubmissions.get(safeString(record.id)) : null,
        record
      );

      const binding = bindingStates.get(safeString(item.id)) || {
        status: 'unbound',
        userInfoId: '',
        boundOpenid: ''
      };
      const assignmentSummary = assignmentSummaries.get(safeString(item.id)) || {
        count: 0,
        departments: [],
        identities: [],
        workGroups: [],
        assignmentNatures: [],
        assignments: []
      };
      rows.push({
        id: item.id,
        personId: safeString(item.person_id),
        membershipId: safeString(item.membership_id),
        membershipStatus: safeString(item.membership_status) || 'active',
        joinedAt: item.joined_at || null,
        leftAt: item.left_at || null,
        recordId: safeString(record ? record.id : ''),
        name: safeString(item.name),
        studentId: safeString(item.student_id),
        assignmentCount: assignmentSummary.count,
        assignments: assignmentSummary.assignments,
        assignmentNatures: assignmentSummary.assignmentNatures,
        departments: assignmentSummary.departments,
        identities: assignmentSummary.identities,
        workGroups: assignmentSummary.workGroups,
        department: assignmentSummary.departments.join('、'),
        identity: assignmentSummary.identities.join('、'),
        workGroup: assignmentSummary.workGroups.join('、'),
        currentSummary: summarizeValues(currentValues) || localeCopy.copy_4049b5c6cd,
        pendingSummary: summarizeValues(pendingValues),
        currentValues,
        pendingValues,
        auditStatus: displayStatus,
        reviewStatus: auditStatus,
        auditStatusText: PROFILE_STATUS_TEXT[displayStatus] || localeCopy.copy_67f2697101,
        isComplete: completeness.isComplete,
        missingRequiredFieldIds: completeness.missingRequiredFieldIds,
        rejectionReason: safeString(record ? record.rejection_reason : ''),
        hasPending: auditStatus === 'pending' && Object.keys(pendingValues).length > 0,
        selfSubmittedAt: submission.selfSubmittedAt,
        selfSubmittedByName: submission.selfSubmittedByName,
        maintainedAt: submission.maintainedAt,
        maintainedByName: submission.maintainedByName,
        maintainedByPersonId: submission.maintainedByPersonId,
        lastChangedAt: submission.lastChangedAt,
        userInfoId: binding.userInfoId,
        boundOpenid: binding.boundOpenid ? safeString(binding.boundOpenid).slice(0, 8) + '***' : '',
        wxBindStatus: binding.status
      });
    }
    const visibleFieldIds = access ? new Set([...access.members.values()].flatMap(member => authorization.visibleProfileFields(member, fields).map(field => field.id))) : null;
    return {
      status: 'success',
      template: template ? {
        description: template.description || '',
        editMode: template.edit_mode || 'direct',
        modeText: MODE_TEXT_MAP[template.edit_mode || 'direct'] || MODE_TEXT_MAP.direct,
        fields: fields.filter(field => !visibleFieldIds || visibleFieldIds.has(field.id)).map((f) => ({
          id: f.id, label: f.label, type: f.type, required: !!f.required,
          minLength: f.min_length, maxLength: f.max_length,
          numberRule: f.number_rule, allowDecimal: !!f.allow_decimal,
          minDigits: f.min_digits, maxDigits: f.max_digits,
          minValue: f.min_value, maxValue: f.max_value,
          hint: f.hint || '',
          options: f.options_json ? JSON.parse(f.options_json) : []
        }))
      } : null,
      rows: access ? rows.map(row => authorization.profileRow(row, access.members.get(row.id), fieldObjs, localeCopy.copy_4049b5c6cd)) : rows,
      capabilities: {
        canManagePeople: access ? [...access.members.values()].some(member => member.writableFields.size > 0) : hasAnyPermission(req.adminPermissions, ['hr.people']),
        canReviewProfiles: access ? [...access.members.values()].some(member => member.reviewFields.size > 0) : hasAnyPermission(req.adminPermissions, ['hr.profile_review']),
        canGlobalAccountManage: !access && hasAnyPermission(req.adminPermissions, ['auth.accounts.global_manage'])
      }
    };
  }
});

// reviewHrProfileChange
router.post('/reviewHrProfileChange', async (req, res) => {
  try {
    const reference = req.unifiedAuthorization?.reference;
    const admin = reference ? null : await ensureAdmin(req);
    if (!reference && !admin) return res.json({ status: 'forbidden', message: localeCopy.copy_f048be09ae });

    const hrId = safeString(req.body.hrId);
    const studentId = safeString(req.body.studentId);
    const action = safeString(req.body.action);
    const reason = safeString(req.body.reason);

    if ((reference ? !hrId : (!hrId && !studentId)) || ['approve', 'reject'].indexOf(action) === -1) {
      return res.json({ status: 'invalid_params', message: localeCopy.copy_2941385e2b });
    }
    if (action === 'reject' && !reason) {
      return res.json({ status: 'invalid_params', message: personnelCopy.rejectReasonRequired });
    }

    const hrRecord = hrId
      ? await hrInfoModel.getById(hrId)
      : await hrInfoModel.getByStudentId(studentId);
    if (!hrRecord) return res.json({ status: 'not_found', message: localeCopy.copy_8709282967 });

    const orgId = await getCurrentOrgId();
    const nowUtc = nowMysqlUtc();
    const reviewResult = await pool.withTransaction(async (connection) => {
      const authorize = await require('../models/hrAuthorization').prepareWrite(connection, reference, orgId);
      await unifiedIdentityModel.lockActiveBusinessSubjects(connection, [{
        legacyHrId: hrRecord.id,
        organizationId: orgId
      }]);
      const record = await profileRecordModel.getByHrId(hrRecord.id, connection, orgId, true);
      if (!record) return { status: 'not_found' };
      const effectiveVals = await profileValueModel.getByRecordIdAndPending(
        record.id, 0, connection, orgId, true
      );
      const pendingVals = await profileValueModel.getByRecordIdAndPending(
        record.id, 1, connection, orgId, true
      );
      if (!pendingVals.length || safeString(record.audit_status) !== 'pending') {
        return { status: 'invalid_operation' };
      }
      const pendingFieldIds = Array.from(new Set(pendingVals.map((value) => value.field_id)));
      await authorize(hrRecord.id, 'hr.profileReview.approve', pendingFieldIds.map(id => 'profile:' + id));
      const submittedFields = await profileFieldModel.getByIds(pendingFieldIds, orgId, connection);
      if (submittedFields.length !== pendingFieldIds.length) return { status: 'invalid_operation' };
      const effectiveSnapshot = {};
      const pendingSnapshot = {};
      effectiveVals.forEach((value) => { effectiveSnapshot[value.field_id] = value.field_value; });
      pendingVals.forEach((value) => { pendingSnapshot[value.field_id] = value.field_value; });
      if (action === 'approve') {
        await profileValueModel.removeByRecordIdAndPendingFields(
          record.id, 0, pendingFieldIds, connection, orgId
        );
        await profileValueModel.createMany(
          pendingVals.map((value) => ({
            id: generateId(), recordId: record.id, isPending: false,
            fieldId: value.field_id, fieldValue: value.field_value
          })),
          connection,
          orgId
        );
        await profileValueModel.removeByRecordIdAndPendingFields(
          record.id, 1, pendingFieldIds, connection, orgId
        );
        await profileRecordModel.update(record.id, {
          audit_status: 'approved', rejection_reason: '', reviewed_at: nowUtc, updated_at: nowUtc
        }, connection, orgId);
      } else {
        await profileValueModel.removeByRecordIdAndPendingFields(
          record.id, 1, pendingFieldIds, connection, orgId
        );
        await profileRecordModel.update(record.id, {
          audit_status: 'rejected', rejection_reason: reason, reviewed_at: nowUtc, updated_at: nowUtc
        }, connection, orgId);
      }
      await profileReviewEventModel.create({
        recordId: record.id,
        action,
        reason,
        reviewerPersonId: req.authAccount && req.authAccount.personId,
        reviewerContextId: req.authContext && req.authContext.contextId,
        effectiveValues: effectiveSnapshot,
        pendingValues: pendingSnapshot,
        organizationId: orgId
      }, connection);
      return { status: 'success', recordId: record.id };
    });

    if (reviewResult.status === 'not_found') {
      return res.json({ status: 'not_found', message: localeCopy.copy_8709282967 });
    }
    if (reviewResult.status === 'invalid_operation') {
      return res.json({ status: 'invalid_operation', message: localeCopy.copy_0095182bd4 });
    }

    try {
      await createNotification({
        hrId: hrRecord.id,
        eventKey: 'hr-profile-review:' + reviewResult.recordId + ':' + nowUtc,
        type: action === 'approve' ? 'hr_profile_approved' : 'hr_profile_rejected',
        title: action === 'approve' ? personnelCopy.profileApproved : personnelCopy.profileRejected,
        description: action === 'approve'
          ? personnelCopy.profileApprovedNotice
          : localeFormat(personnelCopy.profileRejectedNotice, [reason]),
        category: 'hr',
        targetType: 'hr_profile',
        targetId: hrRecord.id,
        targetUrl: '/subpackages/workspace/pages/home/home?subApp=hr'
      });
    } catch (notificationError) {
      req.logger.error('HR profile review notification failed', {
        error: safeString(notificationError.message),
        recordId: reviewResult.recordId
      });
    }

    res.json({ status: 'success' });
  } catch (e) {
    return sendHrProfileFailure(req, res, e);
  }
});

// getHrPersonDetail
router.post('/getHrPersonDetail', async (req, res) => {
  try {
    const reference = req.unifiedAuthorization?.reference;
    const admin = reference ? null : await ensureAdmin(req);
    if (!reference && !admin) return res.json({ status: 'forbidden', message: localeCopy.copy_f048be09ae });

    const hrId = safeString(req.body.hrId);
    if (!hrId) return res.json({ status: 'invalid_params', message: localeCopy.copy_eb00430bd4 });

    const result = reference
      ? await require('../models/hrAuthorization').readDirectory(reference, { hrId }, access => build(hrId, access))
      : await build(hrId, null);
    return res.json(result);
  } catch (e) {
    return sendHrProfileFailure(req, res, e);
  }

  async function build(hrId, access) {
    const authorization = require('../models/hrAuthorization');
    const member = access?.members.get(hrId);
    const hr = member ? member.row : await hrInfoModel.getByIdIncludingFormer(hrId);
    if (!hr) return { status: 'not_found', message: localeCopy.copy_9ccefa96da };
    const orgId = await getCurrentOrgId();

    const template = await profileTemplateModel.getByTemplateKey(TEMPLATE_KEY);
    const templateData = template ? {
      description: template.description || '',
      editMode: template.edit_mode || 'direct',
      modeText: MODE_TEXT_MAP[template.edit_mode || 'direct'] || MODE_TEXT_MAP.direct,
      fields: template.id
        ? (await profileFieldModel.getByTemplateId(template.id)).map((f) => ({
            id: f.id, label: f.label, type: f.type, required: !!f.required,
            minLength: f.min_length, maxLength: f.max_length,
            numberRule: f.number_rule, allowDecimal: !!f.allow_decimal,
            minDigits: f.min_digits, maxDigits: f.max_digits,
            minValue: f.min_value, maxValue: f.max_value,
            hint: f.hint || '',
            options: f.options_json ? JSON.parse(f.options_json) : []
          }))
        : []
    } : null;
    if (member && templateData) templateData.fields = authorization.visibleProfileFields(member, templateData.fields);

    const record = await profileRecordModel.getByHrId(hrId);
    const activeFieldIds = new Set(templateData ? templateData.fields.map((field) => field.id) : []);
    let values = {};
    let pendingValues = {};
    let reviewablePending = false;
    const reviewHistory = record
      ? await profileReviewEventModel.listByRecordId(record.id, orgId)
      : [];
    const submissions = record
      ? await profileReviewEventModel.getLatestSubmissions(record.id, orgId)
      : { self: null, admin: null };
    if (record) {
      const [vals, pvals] = await Promise.all([
        profileValueModel.getByRecordIdAndPending(record.id, 0, pool, orgId),
        profileValueModel.getByRecordIdAndPending(record.id, 1, pool, orgId)
      ]);
      vals.forEach((value) => {
        if (activeFieldIds.has(value.field_id)) values[value.field_id] = value.field_value;
      });
      pvals.forEach((value) => {
        if (activeFieldIds.has(value.field_id)) pendingValues[value.field_id] = value.field_value;
      });
      reviewablePending = pvals.length > 0 && pvals.every(value => activeFieldIds.has(value.field_id))
        && (!member || member.reviewGrants.some(grant => pvals.every(value => grant.has('profile:' + value.field_id))));
    }

    const auditStatus = record ? (record.audit_status || 'none') : 'none';
    const rejectionReason = record ? (record.rejection_reason || '') : '';
    const completeness = profileCompleteness(
      templateData ? templateData.fields : [], values, pendingValues, auditStatus
    );
    const displayStatus = effectiveProfileStatus(auditStatus, completeness);

    const showReview = !member || member.fields.has('reviewStatus');
    return {
      status: 'success',
      profile: member ? authorization.basics(member) : await enrichHrWithOrg(hr),
      template: templateData,
      values,
      pendingValues,
      ...(member ? { writableFieldIds: (templateData?.fields || []).filter(field => member.writableFields.has('profile:' + field.id)).map(field => field.id),
        canReviewProfiles: reviewablePending && record?.audit_status === 'pending' } : {}),
      historicalFields: [],
      auditStatus: showReview ? displayStatus : undefined,
      reviewStatus: showReview ? auditStatus : undefined,
      auditStatusText: showReview ? (PROFILE_STATUS_TEXT[displayStatus] || localeCopy.copy_67f2697101) : undefined,
      isComplete: completeness.isComplete,
      missingRequiredFieldIds: completeness.missingRequiredFieldIds,
      rejectionReason: showReview ? rejectionReason : undefined,
      hasPending: showReview && auditStatus === 'pending' && Object.keys(pendingValues).length > 0,
      reviewHistory: showReview ? reviewHistory.map((item) => ({
        id: safeString(item.id),
        action: safeString(item.action),
        reason: safeString(item.reason),
        reviewerName: safeString(item.reviewer_name),
        reviewerPersonId: safeString(item.reviewer_person_id),
        reviewerContextId: safeString(item.reviewer_context_id),
        createdAt: item.created_at
      })) : [],
      membershipStatus: !member || member.fields.has('membershipStatus') ? safeString(hr.membership_status) || 'active' : undefined,
      joinedAt: !member || member.fields.has('membershipStatus') ? hr.joined_at || null : undefined,
      leftAt: !member || member.fields.has('membershipStatus') ? hr.left_at || null : undefined,
      ...(showReview ? profileSubmissionFields(submissions, record) : {})
    };
  }
});

// saveHrPersonFull
router.post('/saveHrPersonFull', async (req, res) => {
  try {
    const openid = ''; // 管理操作同样不以微信标识记录本人。
    const reference = req.unifiedAuthorization?.reference;
    const admin = reference ? null : await ensureAdmin(req);
    if (!reference && !admin) return res.json({ status: 'forbidden', message: localeCopy.copy_f048be09ae });

    const hrId = safeString(req.body.hrId);
    const name = safeString(req.body.name);
    const studentId = safeString(req.body.studentId);
    if (req.body.profileValues != null && (typeof req.body.profileValues !== 'object' || Array.isArray(req.body.profileValues))) {
      return res.json({ status: 'invalid_params', message: localeCopy.copy_2941385e2b });
    }
    const profileValues = req.body.profileValues || {};

    if (!reference && (!name || !studentId)) {
      return res.json({ status: 'invalid_params', message: localeCopy.copy_2ffe8c71d9 });
    }
    if (!hrId) return res.json({ status: 'invalid_params', message: localeCopy.copy_eb00430bd4 });

    const hr = await hrInfoModel.getById(hrId);
    if (!hr) return res.json({ status: 'not_found', message: localeCopy.copy_9ccefa96da });
    const canManagePeople = Boolean(req.adminPermissions && (
      (req.adminPermissions.permissions && req.adminPermissions.permissions['hr.people'])
      || req.adminPermissions['hr.people']
    ));
    if (!reference && !canManagePeople) {
      return res.json({ status: 'permission_denied', message: localeCopy.copy_b0fe1df7fb });
    }

    const now = nowMysqlUtc();
    if (((!reference || name) && name !== safeString(hr.name)) || ((!reference || studentId) && studentId !== safeString(hr.student_id))) {
      return res.json({
        status: 'person_correction_required',
        message: personnelCopy.personCorrectionRequired
      });
    }

    if (Object.keys(profileValues).length > 0) {
      const template = await profileTemplateModel.getByTemplateKey(TEMPLATE_KEY);
      if (!template) return res.json({ status: 'missing_template', message: localeCopy.copy_8e41ad7690 });

      const fields = template.id ? await profileFieldModel.getByTemplateId(template.id) : [];
      const normalizedFields = fields.map((f) => ({
        id: f.id, label: f.label, type: f.type, required: !!f.required,
        minLength: f.min_length, maxLength: f.max_length,
        numberRule: f.number_rule, allowDecimal: !!f.allow_decimal,
        minDigits: f.min_digits, maxDigits: f.max_digits,
        minValue: f.min_value, maxValue: f.max_value,
        options: f.options_json ? JSON.parse(f.options_json) : []
      }));

      const fieldMap = new Map(normalizedFields.map((f) => [f.id, f]));
      const normalizedValues = {};
      for (const [fieldId, rawValue] of Object.entries(profileValues)) {
        const field = fieldMap.get(fieldId);
        if (!field) {
          if (reference) return res.json({ status: 'invalid_params', message: localeCopy.copy_2941385e2b });
          continue;
        }
        const err = validateFieldValue(field, rawValue, true);
        if (err) return res.json({ status: 'invalid_params', message: err });
        normalizedValues[fieldId] = rawValue == null ? '' : String(rawValue).trim();
        if (field.type === 'date' && normalizedValues[fieldId]) {
          const normalized = normalizeDateValue(normalizedValues[fieldId]);
          if (normalized) normalizedValues[fieldId] = normalized;
        }
        if (field.type === 'datetime' && normalizedValues[fieldId]) {
          normalizedValues[fieldId] = normalizeDateTimeValue(normalizedValues[fieldId]) || normalizedValues[fieldId];
        }
      }

      const orgId = await getCurrentOrgId();
      // 必填项没填完只能算“未提交”：可以保存，但绝不能标成已生效。
      await pool.withTransaction(async (connection) => {
        const authorize = await require('../models/hrAuthorization').prepareWrite(connection, reference, orgId);
        await unifiedIdentityModel.lockActiveBusinessSubjects(connection, [{
          legacyHrId: hrId,
          organizationId: orgId
        }]);
        if (reference && !await require('../models/hrAuthorization').profileSnapshotUnchanged(connection, orgId, template.id, fields)) {
          // 旧字段可能已经不存在。先核验目标成员的维护权限，然后终止事务，不映射或重放旧输入。
          await authorize(hrId, 'hr.people.update', []);
          throw authorizationError('authorization_stale_reference');
        }
        await authorize(hrId, 'hr.people.update', Object.keys(normalizedValues).map(id => 'profile:' + id));
        const existing = await profileRecordModel.getByHrId(hrId, connection, orgId, true);
        const recordId = existing ? existing.id : generateId();
        const currentRows = reference && existing
          ? await profileValueModel.getByRecordIdAndPending(existing.id, 0, connection, orgId, true) : [];
        const effectiveValues = Object.assign({}, Object.fromEntries(currentRows.filter(row => fieldMap.has(row.field_id)).map(row => [row.field_id, row.field_value])), normalizedValues);
        const completeness = profileCompleteness(normalizedFields, effectiveValues, {}, 'none');
        const pendingRows = existing
          ? await profileValueModel.getByRecordIdAndPending(existing.id, 1, connection, orgId, true)
          : [];
        const pendingSnapshot = {};
        pendingRows.forEach((row) => {
          if (fieldMap.has(row.field_id)) pendingSnapshot[row.field_id] = row.field_value;
        });
        const preservePending = Boolean(
          existing
          && safeString(existing.audit_status) === 'pending'
          && Object.keys(pendingSnapshot).length
        );
        const nextStatus = preservePending
          ? 'pending'
          : (completeness.isComplete ? 'approved' : 'none');
        if (existing) {
          await profileValueModel.removeByRecordIdAndPendingFields(
            existing.id, 0, reference ? Object.keys(normalizedValues) : normalizedFields.map((field) => field.id), connection, orgId
          );
          await profileRecordModel.update(existing.id, {
            templateSnapshotId: template.id,
            auditStatus: nextStatus,
            rejectionReason: preservePending ? safeString(existing.rejection_reason) : '',
            reviewedAt: nextStatus === 'approved' ? now : (preservePending ? existing.reviewed_at : null),
            updatedAt: now
          }, connection, orgId);
        } else {
          await profileRecordModel.create(recordId, {
            hrId, name: hr.name, openid, templateSnapshotId: template.id,
            auditStatus: nextStatus, reviewedAt: nextStatus === 'approved' ? now : null
          }, connection, orgId);
        }
        await profileValueModel.createMany(
          Object.entries(normalizedValues).map(([fieldId, fieldValue]) => ({
            id: generateId(), recordId, isPending: false, fieldId, fieldValue
          })),
          connection,
          orgId
        );
        await profileReviewEventModel.create({
          recordId,
          action: 'maintained',
          reviewerPersonId: req.authAccount && req.authAccount.personId,
          reviewerContextId: req.authContext && req.authContext.contextId,
          effectiveValues,
          pendingValues: pendingSnapshot,
          organizationId: orgId
        }, connection);
      });
    } else if (reference) {
      await pool.withTransaction(async connection => {
        const authorize = await require('../models/hrAuthorization').prepareWrite(connection, reference, await getCurrentOrgId());
        await authorize(hrId, 'hr.people.update', []);
      });
    }

    res.json({ status: 'success', message: localeCopy.copy_3c00278e45 });
  } catch (e) {
    return sendHrProfileFailure(req, res, e);
  }
});

module.exports = router;
