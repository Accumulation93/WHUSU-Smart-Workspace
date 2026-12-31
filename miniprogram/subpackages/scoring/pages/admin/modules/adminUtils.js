const appToast = require('../../../../../utils/appToast');
const groupPickerCopy = require('../../../../../locales/zh-CN/personnelPicker');
const extension = require('../../../../../locales/zh-CN/scoringExtension');
const ruleCopy = require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/ruleBehavior');
const localeCopy = require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/adminUtils');
const { format: localeFormat } = require('../../../../../locales/runtime');
const fieldMatching = require('../../../../../utils/hrFieldMatching');
const scoreOptionsTool = require('../../../../../utils/scoringScoreOptions');
const { getErrorText: getApiErrorText } = require('../../../../../utils/api');
const {
  formatDateTextOnly,
  formatDateTimeText,
  normalizeDateLiteral,
  normalizeDateTimeInstant,
  detectColumnDateType
} = require('../../../../../utils/hrProfileDate');
// Auto-extracted pure utilities and constants from admin.js
// These functions have NO Page 'this' context — they are pure data transforms.
// All constants and factories used by admin.js and behaviors are here.

const TAB_LIST = ['activities', 'templates', 'rules', 'results', 'hrInfo', 'hrTemplates', 'departments', 'workGroups', 'assignmentNatures', 'identities', 'admins', 'settings', 'publications', 'auditTemplates', 'auditStamps', 'auditSubmissions', 'auditVerification'];
const TIMEZONE_OPTIONS = [
  { value: -12, label: localeCopy.copy_f9cadda36d },
  { value: -11, label: localeCopy.copy_4570b42d70 },
  { value: -10, label: localeCopy.copy_757124dc6b },
  { value: -9, label: localeCopy.copy_7cd25c7e87 },
  { value: -8, label: localeCopy.copy_55c5b5ff7b },
  { value: -7, label: localeCopy.copy_ec688c2a7c },
  { value: -6, label: localeCopy.copy_a0e4ae632c },
  { value: -5, label: localeCopy.copy_4462cb7b00 },
  { value: -4, label: localeCopy.copy_72c79414ae },
  { value: -3, label: localeCopy.copy_cf2edf4e91 },
  { value: -2, label: localeCopy.copy_657e432e78 },
  { value: -1, label: localeCopy.copy_2952640fa0 },
  { value: 0, label: localeCopy.copy_609094214c },
  { value: 1, label: localeCopy.copy_d13ebf61e8 },
  { value: 2, label: localeCopy.copy_2f4c345a3b },
  { value: 3, label: localeCopy.copy_ab805e8327 },
  { value: 4, label: localeCopy.copy_484de22700 },
  { value: 5, label: localeCopy.copy_b0e703c2d3 },
  { value: 6, label: localeCopy.copy_467bc10285 },
  { value: 7, label: localeCopy.copy_e2418cf46c },
  { value: 8, label: localeCopy.copy_05746fc036 },
  { value: 9, label: localeCopy.copy_5f0a93e6d5 },
  { value: 10, label: localeCopy.copy_9d0e9da601 },
  { value: 11, label: localeCopy.copy_04e6a36058 },
  { value: 12, label: localeCopy.copy_570fa0981d }
];
const RULE_SCOPE_OPTIONS = [
  { value: 'same_department_identity', label: localeCopy.copy_e315078ee8 },
  { value: 'same_department_all', label: localeCopy.copy_2603ee59e5 },
  { value: 'same_work_group_identity', label: localeCopy.copy_f9444318ff },
  { value: 'same_work_group_all', label: localeCopy.copy_12771a58c9 },
  { value: 'identity_only', label: localeCopy.copy_22676ecf45 },
  { value: 'all_people', label: localeCopy.copy_76d431a4dc }
];
const VIEW_SCOPE_OPTIONS = [
  { value: 'own_results', label: localeCopy.copy_9a4a6e8793 },
  { value: 'same_work_group_identity', label: localeCopy.copy_3787c80077 },
  { value: 'same_work_group_all', label: localeCopy.copy_fd80cc149b },
  { value: 'same_department_identity', label: localeCopy.copy_c70c40dae1 },
  { value: 'same_department_all', label: localeCopy.copy_8e7c345003 },
  { value: 'all_people', label: localeCopy.copy_1580e09c5c }
];
const VIEW_SCOPE_LABEL_MAP = VIEW_SCOPE_OPTIONS.reduce((map, item) => { map[item.value] = item.label; return map; }, {});
const PROFILE_EDIT_MODE_OPTIONS = [
  { value: 'direct', label: localeCopy.copy_bc64256f91 },
  { value: 'audit', label: localeCopy.copy_424e9fe3b4 },
  { value: 'readonly', label: localeCopy.copy_a1399ed0a2 }
];
const PROFILE_FIELD_TYPE_OPTIONS = [
  { value: 'text', label: localeCopy.copy_12e5c96d1e },
  { value: 'number', label: localeCopy.copy_dfb6c2130f },
  { value: 'sequence', label: localeCopy.copy_f942ac6f2a },
  { value: 'date', label: localeCopy.copy_45d46b9df2 },
  { value: 'datetime', label: localeCopy.profileFieldTypeDatetime },
  { value: 'phone', label: localeCopy.copy_8e0c2b3066 },
  { value: 'email', label: localeCopy.copy_138db9568c }
];
const NUMBER_RULE_OPTIONS = [
  { value: 'value_range', label: localeCopy.copy_4588759d51 },
  { value: 'length_range', label: localeCopy.copy_97fbcb1897 }
];

const RULE_SCOPE_LABEL_MAP = RULE_SCOPE_OPTIONS.reduce((map, item) => {
  map[item.value] = item.label;
  return map;
}, {});

function toNumber(value, fallback = 0) {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

const TEMPLATE_CSV_FIELDS = [
  { key: 'question',   label: localeCopy.questionContent, aliases: [localeCopy.copy_12fc5f1a33, localeCopy.copy_1af596e2ba, localeCopy.copy_b66cf0dd1d, 'question'] },
  { key: 'scoreLabel', label: localeCopy.copy_fd0da10351, aliases: [localeCopy.copy_fd0da10351, localeCopy.copy_28d0daa28f, 'scoreLabel', localeCopy.copy_1702a69e64, localeCopy.copy_10b1158748] },
  { key: 'weight', label: extension.unknownRatio.template.questionWeight, aliases: [extension.unknownRatio.template.questionWeight, 'weight', 'questionWeight'] },
  { key: 'allowUnknown', label: extension.unknownRatio.template.allowUnknown, aliases: [extension.unknownRatio.template.allowUnknown, 'allowUnknown'] },
  { key: 'minValue',   label: localeCopy.copy_e24b33ba5f,   aliases: [localeCopy.copy_e24b33ba5f, localeCopy.copy_c741409c82, 'minValue', 'min', localeCopy.copy_9a2cca25f2] },
  { key: 'startValue', label: localeCopy.initialScore,   aliases: [localeCopy.copy_4366ed3bb6, localeCopy.copy_ce2a519308, 'startValue', 'start', localeCopy.copy_62f0d4f3c1] },
  { key: 'maxValue',   label: localeCopy.copy_8ca6566932,   aliases: [localeCopy.copy_8ca6566932, localeCopy.copy_fb031f3568, 'maxValue', 'max', localeCopy.copy_103f952a56] },
  { key: 'stepValue',  label: localeCopy.copy_4b62966880,   aliases: [localeCopy.copy_4b62966880, extension.scoreOptions.template.legacyColumnAlias, localeCopy.copy_8c44208d45, 'stepValue', 'step', localeCopy.copy_13d5166c86] }
];

function _csvEscapeField(value) {
  const s = String(value == null ? '' : value);
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return '"' + s.replace(/"/g, '""') + '"';
  }
  return s;
}

function formatScoreFixed3(value) {
  return toNumber(value, 0).toFixed(3);
}

function clampNumber(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

// ── Progress bar colour: 0–100 HSL lookup (red → orange → yellow → green, always bright) ──
function getProgressColor(ratePercent) {
  const t = clampNumber(toNumber(ratePercent, 0), 0, 100) / 100;

  // Hue: 0° red → 30° orange → 55° golden-yellow → 140° green
  let hue;
  if (t < 0.35)       hue = (t / 0.35) * 30;               // 0–35%  red → orange
  else if (t < 0.65)  hue = 30 + ((t - 0.35) / 0.30) * 25; // 35–65% orange → yellow
  else                hue = 55 + ((t - 0.65) / 0.35) * 85;  // 65–100% yellow → green

  // Saturation: high throughout (80–95%), peaking in the middle
  const sat = 85 + Math.sin(t * Math.PI) * 10;

  // Lightness: bright range (48–58%), peaking at golden-yellow
  const light = 50 + Math.sin(t * Math.PI) * 8;

  return `hsl(${Math.round(hue)}, ${Math.round(sat)}%, ${Math.round(light)}%)`;
}

function buildProgressFillStyle(ratePercent) {
  const percent = clampNumber(toNumber(ratePercent, 0), 0, 100);
  const color = getProgressColor(percent);
  return `width: ${percent}%; background: linear-gradient(90deg, rgba(255,255,255,0.30), ${color});`;
}

function emptyRuleForm(useCriteria = false) {
  return {
    id: '',
    scorerSelection:useCriteria?'criteria':'conditions',scorerAssignmentIds:[],
    ...(useCriteria ? {
      scorerCriteria: { departmentIds: null, workGroupIds: null, identityIds: null, natureIds: null },
      clauseTargetCriteria: { departmentIds: null, workGroupIds: null, identityIds: null, natureIds: null },
      clauseTargetAssignmentIds: []
    } : {}),
    scorerDepartmentId: '',
    scorerDepartment: '',
    scorerIdentityId: '',
    scorerIdentity: '',
    natureIds: [],
    legacyNature: false,
    allowSelfAssessment: true,
    scorerUnknownRatioMaxPercent: '',
    clauseScope: RULE_SCOPE_OPTIONS[0].value,
    clauseScopeLabel: RULE_SCOPE_OPTIONS[0].label,
    clauseObjectIds:[],clauseGroupNames:[],
    clauseTargetIdentityId: '',
    clauseTargetIdentity: '',
    clauseNatureIds: [],
    clauseRequireAllComplete: false,
    clauseUnknownRatioMaxPercent: '',
    clauseUnknownRatioSubsetPolicies: [],
    clauseTemplateId: '',
    clauseTemplateMode: 'subjective',
    clauseTemplateName: '',
    clauseTemplateWeight: '1',
    clauseTemplateOrder: '',
    clauseCalculationMethod: 'weighted_average',
    clauseTrimHighCount: 0,
    clauseTrimLowCount: 0,
    clauseTemplateConfigEditingIndex: -1,
    clauseEditingIndex: -1,
    isRuleClauseEditorVisible: false,
    isTemplateConfigEditorVisible: false,
    clauseTemplateConfigs: [],
    clauses: []
  };
}

function emptyHrForm() {
  return {
    id: '',
    name: '',
    studentId: '',
    department: '',
    identity: '',
    workGroup: ''
  };
}

function createEmptyProfileField() {
  return {
    id: `profile_field_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
    label: '',
    type: PROFILE_FIELD_TYPE_OPTIONS[0].value,
    typeLabel: PROFILE_FIELD_TYPE_OPTIONS[0].label,
    typeIndex: 0,
    required: false,
    minLength: '',
    maxLength: '',
    numberRule: NUMBER_RULE_OPTIONS[0].value,
    numberRuleLabel: NUMBER_RULE_OPTIONS[0].label,
    numberRuleIndex: 0,
    allowDecimal: true,
    minDigits: '',
    maxDigits: '',
    minValue: '',
    maxValue: '',
    optionsText: '',
    hint: ''
  };
}

function emptyHrProfileTemplateForm() {
  return {
    id: '',
    name: '',
    description: '',
    editMode: PROFILE_EDIT_MODE_OPTIONS[0].value,
    editModeLabel: PROFILE_EDIT_MODE_OPTIONS[0].label,
    editModeIndex: 0,
    fields: [createEmptyProfileField()]
  };
}

function normalizeHrProfileFieldForForm(field = {}) {
  const type = field.type || PROFILE_FIELD_TYPE_OPTIONS[0].value;
  const typeOption = PROFILE_FIELD_TYPE_OPTIONS.find((item) => item.value === type) || PROFILE_FIELD_TYPE_OPTIONS[0];
  const numberRule = field.numberRule || NUMBER_RULE_OPTIONS[0].value;
  const numberRuleOption = NUMBER_RULE_OPTIONS.find((item) => item.value === numberRule) || NUMBER_RULE_OPTIONS[0];
  return {
    id: field.id || createEmptyProfileField().id,
    label: field.label || '',
    type,
    typeLabel: typeOption.label,
    typeIndex: PROFILE_FIELD_TYPE_OPTIONS.indexOf(typeOption),
    required: field.required === true,
    minLength: field.minLength == null ? '' : String(field.minLength),
    maxLength: field.maxLength == null ? '' : String(field.maxLength),
    numberRule,
    numberRuleLabel: numberRuleOption.label,
    numberRuleIndex: NUMBER_RULE_OPTIONS.indexOf(numberRuleOption),
    allowDecimal: field.allowDecimal !== false,
    minDigits: field.minDigits == null ? '' : String(field.minDigits),
    maxDigits: field.maxDigits == null ? '' : String(field.maxDigits),
    minValue: field.minValue == null ? '' : String(field.minValue),
    maxValue: field.maxValue == null ? '' : String(field.maxValue),
    optionsText: Array.isArray(field.options) ? field.options.join('\n') : '',
    hint: field.hint == null ? '' : String(field.hint)
  };
}

function emptyAdminForm() {
  return {
    id: '',
    name: '',
    studentId: '',
    adminLevel: 'admin'
  };
}

function emptyDepartmentForm() {
  return {
    id: '',
    name: '',
    description: ''
  };
}

function emptyWorkGroupForm() {
  return {
    id: '',
    name: '',
    departmentId: '',
    departmentCode: '',
    departmentName: '',
    description: ''
  };
}

function emptyIdentityForm() {
  return {
    id: '',
    name: '',
    description: '',
    natureIds: []
  };
}

function emptyActivityForm() {
  return {
    targetKind:'person', objects:[], visibility:{mode:'all',assignmentIds:[]},
    id: '',
    name: '',
    description: '',
    startDate: '',
    endDate: ''
  };
}

function createEmptyQuestion() {
  return {
    question: '',
    weight: '1',
    allowUnknown: false,
    scoreLabel: '',
    minValue: '0',
    startValue: '0',
    maxValue: '10',
    stepValue: '1',
    scoreInput: '1',
    scoreOptions: [],
    scoreOptionsText: '',
    scoreOptionsPreview: '',
    scoreSummaryText: localeCopy.copy_e24b33ba5f + ' 0',
    scoreMode: 'continuous'
  };
}

function normalizeTemplateQuestionForForm(question = {}) {
  const scoreOptions = scoreOptionsTool.storedScoreOptions(question.scoreOptions);
  const scoreOptionsText = scoreOptionsTool.formatScoreOptions(scoreOptions);
  return {
    question: question.question || '',
    weight: String(question.weight == null ? 1 : question.weight),
    allowUnknown: question.allowUnknown === true,
    scoreLabel: question.scoreLabel || '',
    minValue: String(question.minValue == null ? 0 : question.minValue),
    startValue: String(question.startValue == null ? 0 : question.startValue),
    maxValue: String(question.maxValue == null ? 0 : question.maxValue),
    stepValue: String(question.stepValue == null ? 0.5 : question.stepValue),
    scoreInput: scoreOptionsTool.formatScoreInput(question),
    scoreOptions,
    scoreOptionsText,
    scoreOptionsPreview: scoreOptions.length ? extension.scoreOptions.template.preview({ scores: scoreOptionsText }) : '',
    scoreSummaryText: scoreOptions.length
      ? extension.scoreOptions.template.preview({ scores: scoreOptionsText })
      : localeCopy.copy_e24b33ba5f + ' ' + String(question.minValue == null ? 0 : question.minValue),
    scoreMode: scoreOptions.length ? 'options' : 'continuous'
  };
}

function applyTemplateQuestionScoreInput(question, rawValue) {
  const value = String(rawValue == null ? '' : rawValue);
  const parsed = scoreOptionsTool.parseScoreStepInput(value);
  question.scoreInput = value;
  if (!parsed.ok) {
    question.scoreOptions = [];
    question.scoreOptionsText = '';
    question.scoreOptionsPreview = '';
    question.scoreSummaryText = localeCopy.copy_e24b33ba5f + ' ' + question.minValue;
    question.scoreMode = 'invalid';
    return parsed;
  }
  question.scoreMode = parsed.mode;
  question.scoreOptions = parsed.scoreOptions;
  question.scoreOptionsText = scoreOptionsTool.formatScoreOptions(parsed.scoreOptions);
  question.scoreOptionsPreview = parsed.scoreOptions.length
    ? extension.scoreOptions.template.preview({ scores: question.scoreOptionsText }) : '';
  question.scoreSummaryText = parsed.scoreOptions.length
    ? question.scoreOptionsPreview
    : localeCopy.copy_e24b33ba5f + ' ' + question.minValue;
  if (parsed.mode === 'options') {
    question.minValue = String(parsed.minValue);
    question.startValue = String(parsed.startValue);
    question.maxValue = String(parsed.maxValue);
    question.stepValue = String(parsed.stepValue);
  } else {
    question.stepValue = String(parsed.stepValue);
  }
  return parsed;
}

function emptyTemplateForm() {
  return {
    id: '',
    name: '',
    description: '',
    questions: []
  };
}

function createLocalInviteCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i += 1) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

function templateModeFields(mode, method, high, low) {
  const objective = mode === 'objective';
  return {
    mode: objective ? 'objective' : 'subjective',
    calculationMethod: objective ? 'weighted_average' : method || 'weighted_average',
    trimHighCount: objective ? 0 : Number(high || 0),
    trimLowCount: objective ? 0 : Number(low || 0)
  };
}

function templateDraftFields(form) {
  return templateModeFields(form.clauseTemplateMode, form.clauseCalculationMethod, form.clauseTrimHighCount, form.clauseTrimLowCount);
}

function createTemplateConfig(config = {}) {
  return {
    templateId: config.templateId || '',
    templateName: config.templateName || '',
    weight: config.weight == null ? '1' : String(config.weight),
    sortOrder: config.sortOrder == null ? '' : String(config.sortOrder),
    ...templateModeFields(config.mode, config.calculationMethod, config.trimHighCount, config.trimLowCount)
  };
}

function normalizeClauseForEdit(clause = {}) {
  const templateConfigs = Array.isArray(clause.templateConfigs) && clause.templateConfigs.length
    ? clause.templateConfigs.map((item) => createTemplateConfig(item))
    : [];

  return {
    scopeType: clause.scopeType || RULE_SCOPE_OPTIONS[0].value,
    ...(clause.scopeType === 'criteria' ? { targetCriteria: clause.targetCriteria } : {}),
    ...(clause.scopeType === 'assignments' ? { targetAssignmentIds: (clause.targetAssignmentIds || []).slice() } : {}),
    scopeLabel: getScopeLabel(clause.scopeType || RULE_SCOPE_OPTIONS[0].value),
    objectIds:Array.isArray(clause.objectIds)?clause.objectIds.slice():[],groupNames:Array.isArray(clause.groupNames)?clause.groupNames.slice():[],
    targetIdentityId: String(clause.targetIdentityId || '').trim(),
    natureIds: Array.isArray(clause.natureIds) ? clause.natureIds.slice() : null,
    targetIdentity: String(clause.targetIdentity || '').trim(),
    requireAllComplete: clause.requireAllComplete === true,
    unknownRatioPolicies: Array.isArray(clause.unknownRatioPolicies)
      ? clause.unknownRatioPolicies.map(policy => ({
        scopeType: policy.scopeType,
        templateIds: Array.isArray(policy.templateIds) ? policy.templateIds.slice() : [],
        maxPercent: Number(policy.maxPercent)
      }))
      : [],
    templateConfigs
  };
}

function moveItem(list, fromIndex, toIndex) {
  const nextList = [...list];
  const [moved] = nextList.splice(fromIndex, 1);
  nextList.splice(toIndex, 0, moved);
  return nextList;
}

function refreshTemplateConfigSortOrder(templateConfigs = []) {
  return templateConfigs.map((item, index) => ({
    ...item,
    sortOrder: String(index + 1)
  }));
}

// 分组名可为空，也可能与“未分组”的展示名同名。选择键仅用于弹窗。
function objectGroupChoices(names, selected) {
  const active = new Set(names);
  const original = [...new Set(selected || [])];
  const options = [...new Set([...active, ...original])].map(group => ({
    id: 'g:' + group, name: group || extension.noGroup, group,
    // 分组名称由旧规则持有，当前活动暂时没有对应对象也可保留，移除后不能再勾回。
    removeOnly: !active.has(group), keepOnConfirm: !active.has(group),
    extra: active.has(group) ? '' : extension.visibilityGroups.unavailableOption
  }));
  return {options, value: original.map(group => 'g:' + group)};
}

function objectGroupNames(options, ids) {
  if (!Array.isArray(ids)) return null;
  const groups = new Map(options.map(row => [row.id, row.group]));
  if (ids.some(id => !groups.has(id))) return null;
  return [...new Set(ids.map(id => groups.get(id)))];
}

function objectGroupSummary(names) {
  const values = [...new Set(names || [])];
  if (!values.length) return extension.chooseObjectGroups;
  return values.length === 1 ? values[0] || extension.noGroup : groupPickerCopy.selectedCount(values.length);
}

function getScopeLabel(value) {
  if (value === 'criteria') return extension.participantScope.conditions;
  if (value === 'assignments') return extension.participantScope.assignments;
  return ({all_objects:extension.allObjects,object_groups:extension.objectGroups,specific_objects:extension.specifiedObjects})[value] || RULE_SCOPE_LABEL_MAP[value] || value || '';
}

function normalizeTemplateConfigsForSave(templateConfigs = []) {
  return refreshTemplateConfigSortOrder((templateConfigs || [])
    .map((item) => ({
      templateId: String(item.templateId || '').trim(),
      templateName: String(item.templateName || '').trim(),
      weight: String(item.weight == null ? '1' : item.weight).trim(),
      sortOrder: String(item.sortOrder || '').trim(),
      ...templateModeFields(item.mode, item.calculationMethod, item.trimHighCount, item.trimLowCount)
    }))
    .filter((item) => item.templateId));
}

function buildPendingTemplateConfigForSave(form = {}) {
  const templateId = String(form.clauseTemplateId || '').trim();
  if (!templateId) {
    return {
      status: 'empty'
    };
  }

  const weight = Number(form.clauseTemplateWeight);
  if (!Number.isFinite(weight) || weight <= 0) {
    return {
      status: 'invalid',
      message: extension.templateWeightInvalid
    };
  }

  const currentConfigs = Array.isArray(form.clauseTemplateConfigs) ? form.clauseTemplateConfigs : [];
  const editingIndex = Number(form.clauseTemplateConfigEditingIndex);
  const sortOrderValue = editingIndex >= 0 && currentConfigs[editingIndex]
    ? Number(currentConfigs[editingIndex].sortOrder) || (editingIndex + 1)
    : currentConfigs.length + 1;

  return {
    status: 'ready',
    config: {
      templateId,
      templateName: String(form.clauseTemplateName || '').trim(),
      weight: String(weight),
      sortOrder: String(sortOrderValue),
      ...templateDraftFields(form)
    }
  };
}

// 仅移除本次编辑中消失的主观模板。其他失效引用仍交给保存校验，不能悄悄丢弃。
function templatePolicyPatch(form, nextConfigs) {
  const active = new Set(nextConfigs.filter(row => row.mode !== 'objective').map(row => row.templateId));
  const removed = new Set((form.clauseTemplateConfigs || [])
    .filter(row => row.mode !== 'objective' && !active.has(row.templateId)).map(row => row.templateId));
  if (!removed.size) return {};
  if (!active.size) return { clauseUnknownRatioMaxPercent: '', clauseUnknownRatioSubsetPolicies: [] };
  const policies = [];
  for (const policy of form.clauseUnknownRatioSubsetPolicies || []) {
    const before = policy.templateIds || [];
    const templateIds = before.filter(id => !removed.has(id));
    if (!before.length || templateIds.length) policies.push({ ...policy, templateIds });
  }
  return { clauseUnknownRatioSubsetPolicies: policies };
}

function mergePendingTemplateConfig(form = {}) {
  const templateConfigs = [...(form.clauseTemplateConfigs || [])];
  const pending = buildPendingTemplateConfigForSave(form);
  if (pending.status !== 'ready') {
    return {
      ok: pending.status !== 'invalid',
      message: pending.message || '',
      templateConfigs: normalizeTemplateConfigsForSave(templateConfigs)
    };
  }

  const editingIndex = Number(form.clauseTemplateConfigEditingIndex);
  if (templateConfigs.some((item, index) => index !== editingIndex
    && String(item.templateId || '').trim() === pending.config.templateId)) {
    return { ok: false, message: ruleCopy.copy_6a36edd369 };
  }
  if (editingIndex >= 0 && templateConfigs[editingIndex]) {
    templateConfigs[editingIndex] = pending.config;
  } else {
    templateConfigs.push(pending.config);
  }

  return {
    ok: true,
    message: '',
    templateConfigs: normalizeTemplateConfigsForSave(templateConfigs)
  };
}

function hasPendingRuleClauseDraft(form = {}) {
  return Number(form.clauseEditingIndex) >= 0
    || String(form.clauseTargetIdentityId || '').trim()
    || form.clauseRequireAllComplete === true
    || String(form.clauseTemplateId || '').trim()
    || (Array.isArray(form.clauseTemplateConfigs) && form.clauseTemplateConfigs.length > 0)
    || (form.isRuleClauseEditorVisible && String(form.clauseScope || RULE_SCOPE_OPTIONS[0].value) !== RULE_SCOPE_OPTIONS[0].value);
}

function buildRuleClausesForSave(form = {}) {
  const clauses = Array.isArray(form.clauses)
    ? form.clauses.map((item) => normalizeClauseForEdit(item))
    : [];
  if (!hasPendingRuleClauseDraft(form)) {
    return {
      ok: true,
      clauses,
      message: ''
    };
  }

  const mergedConfigResult = mergePendingTemplateConfig(form);
  if (!mergedConfigResult.ok) {
    return {
      ok: false,
      clauses,
      message: mergedConfigResult.message
    };
  }

  const clauseScope = String(form.clauseScope || RULE_SCOPE_OPTIONS[0].value);
  const custom = clauseScope === 'criteria' || clauseScope === 'assignments';
  const targetIdentityId = custom ? '' : String(form.clauseTargetIdentityId || '').trim();
  const targetIdentity = custom ? '' : String(form.clauseTargetIdentity || '').trim();
  if (clauseScope === 'assignments' && !(form.clauseTargetAssignmentIds || []).length) return {ok:false,clauses,message:extension.participantScope.targetsRequired};
  if (!custom && !['all_objects','object_groups','specific_objects'].includes(clauseScope) && clauseScope !== 'all_people' && clauseScope.indexOf('_all') === -1 && !targetIdentityId) {
    return {
      ok: false,
      clauses,
      message: localeCopy.copy_7151fd51a0
    };
  }

  if(clauseScope==='specific_objects'&&!(form.clauseObjectIds || []).length)return {ok:false,clauses,message:extension.objectsRequired};
  if(clauseScope==='object_groups'&&!(form.clauseGroupNames || []).length)return {ok:false,clauses,message:extension.objectGroupsRequired};
  const nextClause = {
    objectIds:clauseScope==='specific_objects'?(form.clauseObjectIds || []).slice():[],groupNames:clauseScope==='object_groups'?(form.clauseGroupNames || []).slice():[],
    natureIds: custom || ['all_objects','object_groups','specific_objects'].includes(clauseScope)?null:(Array.isArray(form.clauseNatureIds) ? form.clauseNatureIds.slice() : null),
    ...(clauseScope === 'criteria' ? {targetCriteria:form.clauseTargetCriteria} : {}),
    ...(clauseScope === 'assignments' ? {targetAssignmentIds:form.clauseTargetAssignmentIds.slice()} : {}),
    scopeType: clauseScope,
    scopeLabel: getScopeLabel(clauseScope),
    targetIdentityId,
    targetIdentity,
    requireAllComplete: form.clauseRequireAllComplete === true,
    unknownRatioPolicies: [],
    templateConfigs: mergedConfigResult.templateConfigs
  };
  const allTemplateIds = nextClause.templateConfigs.filter(config => config.mode !== 'objective').map(config => config.templateId).sort();
  const policyDraft = { ...form, ...templatePolicyPatch(form, nextClause.templateConfigs) };
  const allPercentText = String(policyDraft.clauseUnknownRatioMaxPercent == null ? '' : policyDraft.clauseUnknownRatioMaxPercent).trim();
  if (allPercentText && allTemplateIds.length) {
    const allPercent = Number(allPercentText);
    if (!/^\d+(\.\d{1,2})?$/.test(allPercentText)
      || !Number.isFinite(allPercent) || allPercent < 0 || allPercent > 100) {
      return { ok: false, clauses, message: extension.unknownRatio.policy.validation.invalidPercent };
    }
    nextClause.unknownRatioPolicies.push({
      scopeType: 'clause_all',
      templateIds: allTemplateIds,
      maxPercent: Math.round(allPercent * 100) / 100
    });
  }
  const seenPolicyKeys = new Set(nextClause.unknownRatioPolicies.map(policy => policy.scopeType + '::' + policy.templateIds.slice().sort().join('|')));
  for (const sourcePolicy of allTemplateIds.length && Array.isArray(policyDraft.clauseUnknownRatioSubsetPolicies) ? policyDraft.clauseUnknownRatioSubsetPolicies : []) {
    const percentText = String(sourcePolicy.maxPercent == null ? '' : sourcePolicy.maxPercent).trim();
    const selectedIds = [...new Set(Array.isArray(sourcePolicy.templateIds) ? sourcePolicy.templateIds : [])].sort();
    if (!percentText && !selectedIds.length) continue;
    const percent = Number(percentText);
    if (!percentText || !/^\d+(\.\d{1,2})?$/.test(percentText)
      || !Number.isFinite(percent) || percent < 0 || percent > 100) {
      return { ok: false, clauses, message: extension.unknownRatio.policy.validation.invalidPercent };
    }
    if (!selectedIds.length) {
      return { ok: false, clauses, message: extension.unknownRatio.policy.validation.templateRequired };
    }
    if (selectedIds.some(id => !allTemplateIds.includes(id))) {
      return { ok: false, clauses, message: extension.unknownRatio.policy.validation.removeTemplateBlocked };
    }
    const scopeType = selectedIds.length === allTemplateIds.length ? 'clause_all' : 'clause_templates';
    const key = scopeType + '::' + selectedIds.join('|');
    if (seenPolicyKeys.has(key)) {
      return { ok: false, clauses, message: extension.unknownRatio.policy.validation.duplicate };
    }
    seenPolicyKeys.add(key);
    nextClause.unknownRatioPolicies.push({
      scopeType,
      templateIds: selectedIds,
      maxPercent: Math.round(percent * 100) / 100
    });
  }
  const editingIndex = Number(form.clauseEditingIndex);
  if (editingIndex >= 0 && clauses[editingIndex]) {
    clauses[editingIndex] = nextClause;
  } else {
    const exists = clauses.some((item) => (
      item.scopeType === nextClause.scopeType
      && JSON.stringify(item.objectIds || []) === JSON.stringify(nextClause.objectIds)
      && JSON.stringify(item.groupNames || []) === JSON.stringify(nextClause.groupNames)
      && item.targetIdentityId === nextClause.targetIdentityId
      && JSON.stringify(item.targetCriteria) === JSON.stringify(nextClause.targetCriteria)
      && JSON.stringify(item.targetAssignmentIds) === JSON.stringify(nextClause.targetAssignmentIds)
      && JSON.stringify(item.natureIds) === JSON.stringify(nextClause.natureIds)
      && item.requireAllComplete === nextClause.requireAllComplete
      && JSON.stringify(item.templateConfigs || []) === JSON.stringify(nextClause.templateConfigs)
    ));
    if (!exists) {
      clauses.push(nextClause);
    }
  }

  return {
    ok: true,
    clauses,
    message: ''
  };
}

function hasSubjectiveRuleClause(clauses) {
  return clauses.some(clause => (clause.templateConfigs || []).some(config => config.mode !== 'objective'));
}

function buildScorerUnknownRatioPolicy(maxPercentValue, clauses) {
  if (clauses && !hasSubjectiveRuleClause(clauses)) return { ok: true, policy: null };
  const raw = String(maxPercentValue == null ? '' : maxPercentValue).trim();
  if (!raw) return { ok: true, policy: null };
  const maxPercent = Number(raw);
  if (!/^\d+(\.\d{1,2})?$/.test(raw)
    || !Number.isFinite(maxPercent) || maxPercent < 0 || maxPercent > 100) {
    return { ok: false, policy: null, message: extension.unknownRatio.policy.validation.invalidPercent };
  }
  return { ok: true, policy: { scopeType: 'scorer_total', maxPercent: Math.round(maxPercent * 100) / 100 } };
}

function buildRuleClausesForBatchApply(form = {}) {
  const clauses = Array.isArray(form.clauses)
    ? form.clauses.map((item) => normalizeClauseForEdit(item))
    : [];
  return {
    ok: clauses.length > 0,
    clauses,
    message: clauses.length ? '' : localeCopy.copy_30a324d851
  };
}

function buildRuleClauseText(clause = {}) {
  const scopeText = getScopeLabel(clause.scopeType) || localeCopy.copy_f8d4dcaa31;
  const identityText = clause.targetIdentity ? localeCopy.targetIdentitySummary(clause.targetIdentity) : '';
  const completeText = clause.requireAllComplete ? localeCopy.copy_a610bcb008 : localeCopy.copy_67c8d6955e;
  const questionText = (clause.templateConfigs || []).length
    ? (clause.templateConfigs || [])
      .map((config) => localeFormat(localeCopy.copy_6a6e8afeff, [config.templateName || localeCopy.copy_a3c996a525, config.weight, config.sortOrder]))
      .join('、')
    : localeCopy.copy_52740940a5;
  return [scopeText, identityText, completeText, questionText].filter(Boolean).join('；');
}

function buildRuleListItem(rule = {}) {
  const clauses = (rule.clauses || []).map((item) => normalizeClauseForEdit(item));
  const unknownRatioSummaries = [];
  if (rule.scorerUnknownRatioPolicy && hasSubjectiveRuleClause(clauses)) {
    unknownRatioSummaries.push(extension.unknownRatio.policy.summary.scorerTotal({
      maxPercent: rule.scorerUnknownRatioPolicy.maxPercent
    }));
  }
  clauses.forEach((clause) => {
    (clause.unknownRatioPolicies || []).forEach((policy) => {
      if (policy.scopeType === 'clause_all') {
        unknownRatioSummaries.push(extension.unknownRatio.policy.summary.clauseAll({
          maxPercent: policy.maxPercent
        }));
        return;
      }
      const selectedIds = new Set(policy.templateIds || []);
      const templateNames = (clause.templateConfigs || [])
        .filter((config) => selectedIds.has(config.templateId))
        .map((config) => config.templateName || localeCopy.copy_a3c996a525)
        .join('、');
      unknownRatioSummaries.push(extension.unknownRatio.policy.summary.partial({
        templateNames,
        maxPercent: policy.maxPercent
      }));
    });
  });
  return {
    id: String(rule.id || '').trim(),
    scorerSelection:rule.scorerSelection || 'conditions',scorerAssignmentIds:(rule.scorerAssignmentIds || []).slice(),
    scorerCriteria: rule.scorerCriteria || null,
    activityId: String(rule.activityId || '').trim(),
    activityName: String(rule.activityName || '').trim(),
    scorerDepartmentId: String(rule.scorerDepartmentId || '').trim(),
    scorerDepartment: String(rule.scorerDepartment || '').trim(),
    scorerIdentityId: String(rule.scorerIdentityId || '').trim(),
    scorerIdentity: String(rule.scorerIdentity || '').trim(),
    natureIds: Array.isArray(rule.natureIds) ? rule.natureIds.slice() : null,
    allowSelfAssessment: rule.allowSelfAssessment !== false,
    scorerUnknownRatioPolicy: rule.scorerUnknownRatioPolicy || null,
    unknownRatioSummaries,
    clauses,
    ruleCount: clauses.length,
    clausesText: clauses.length
      ? clauses.map((clause) => buildRuleClauseText(clause)).join(' | ')
      : localeCopy.copy_06c9003301
  };
}

function markSelectedRules(ruleList = [], selectedRuleIds = []) {
  const selectedIdSet = new Set((selectedRuleIds || []).map((item) => String(item)));
  return (ruleList || []).map((item) => ({
    ...item,
    isSelected: selectedIdSet.has(String(item.id || ''))
  }));
}

function createSelectedRuleIdMap(selectedRuleIds = []) {
  return (selectedRuleIds || []).reduce((map, item) => {
    const id = String(item || '').trim();
    if (id) {
      map[id] = true;
    }
    return map;
  }, {});
}

function emptyRuleFilters() {
  return {
    department: localeCopy.copy_31d4595959,
    identity: localeCopy.copy_31d4595959
  };
}

function buildRuleFilterOptions(ruleList = []) {
  const departments = [];
  const identities = [];
  const departmentSet = new Set();
  const identitySet = new Set();

  (ruleList || []).forEach((item) => {
    for (const [department,identity] of item.filterPairs || [[item.scorerDepartment,item.scorerIdentity]]) {
      if (department && !departmentSet.has(department)) {
        departmentSet.add(department);
        departments.push(department);
      }
      if (identity && !identitySet.has(identity)) {
        identitySet.add(identity);
        identities.push(identity);
      }
    }
  });

  return {
    departments: [localeCopy.copy_31d4595959, ...departments.sort((a, b) => a.localeCompare(b, 'zh-CN'))],
    identities: [localeCopy.copy_31d4595959, ...identities.sort((a, b) => a.localeCompare(b, 'zh-CN'))]
  };
}

function normalizeRuleFilters(filters = {}, filterOptions = buildRuleFilterOptions()) {
  const department = (filterOptions.departments || []).includes(filters.department) ? filters.department : localeCopy.copy_31d4595959;
  const identity = (filterOptions.identities || []).includes(filters.identity) ? filters.identity : localeCopy.copy_31d4595959;
  return {
    department,
    identity
  };
}

function filterRuleList(ruleList = [], filters = emptyRuleFilters()) {
  return (ruleList || []).filter((item) => {
    const byDepartment = filters.department && filters.department !== localeCopy.copy_31d4595959;
    const byIdentity = filters.identity && filters.identity !== localeCopy.copy_31d4595959;
    if (!byDepartment && !byIdentity) return true;
    return (item.filterPairs || [[item.scorerDepartment,item.scorerIdentity]]).some(([department,identity]) =>
      (!byDepartment || department === filters.department) && (!byIdentity || identity === filters.identity));
  });
}

function buildResultFilterOptions(values = []) {
  return [localeCopy.copy_31d4595959, ...values.filter(Boolean)];
}

function showShortToast(title, icon = 'none') {
  appToast.showToast({
    title,
    icon
  });
}

function getErrorText(error, fallback) {
  return getApiErrorText(error, fallback);
}

const HR_PROFILE_SEARCH_FIELDS = [
  { value: 'all', label: localeCopy.hrSearchAllCore },
  { value: 'name', label: localeCopy.hrSearchName },
  { value: 'studentId', label: localeCopy.hrSearchStudentId },
  { value: 'assignmentNature', label: localeCopy.hrAssignmentNature },
  { value: 'department', label: localeCopy.hrSearchDepartment },
  { value: 'identity', label: localeCopy.hrSearchIdentity },
  { value: 'workGroup', label: localeCopy.hrSearchWorkGroup },
  { value: 'membershipStatus', label: localeCopy.hrSearchMembershipStatus },
  { value: 'accountStatus', label: localeCopy.hrSearchAccountStatus },
  { value: 'profileStatus', label: localeCopy.hrSearchProfileStatus }
];

const HR_PROFILE_SORT_OPTIONS = [
  { value: 'name_asc', label: localeCopy.hrSortNameAsc },
  { value: 'student_id_asc', label: localeCopy.hrSortStudentIdAsc },
  { value: 'membership_status', label: localeCopy.hrSortMembershipStatus },
  { value: 'assignment_count_desc', label: localeCopy.hrSortAssignmentCount },
  { value: 'profile_status', label: localeCopy.hrSortProfileStatus },
  { value: 'joined_at_desc', label: localeCopy.hrSortJoinedAt },
  { value: 'left_at_desc', label: localeCopy.hrSortLeftAt }
];
const HR_PROFILE_STATUS_OPTIONS = [
  localeCopy.hrProfilePending,
  localeCopy.hrProfileApproved,
  localeCopy.hrProfileRejected,
  localeCopy.hrProfileNone
];

function emptyHrProfileFilters() {
  return {
    searchField: 'all',
    keyword: '',
    membershipStatuses: [],
    positionStates: [],
    assignmentNatures: [],
    departments: [],
    identities: [],
    workGroups: [],
    profileStatuses: [],
    completenessStates: [],
    accountStates: [],
    bindingStates: [],
    sortMode: 'name_asc'
  };
}

// 目录可逐人省略未授权字段。只有明确的零或空岗位数组才表示没有岗位。
function getHrAssignmentCount(row) {
  const count = row.assignmentCount;
  if (count === undefined && Array.isArray(row.assignments)) return row.assignments.length;
  if (typeof count === 'string' && /^\d+$/.test(count)) return Number(count);
  return Number.isInteger(count) && count >= 0 ? count : null;
}

function hrDirectoryQueryOptions(rows, hasPositions, hasReviews, hasMembership, hasAccountStates) {
  const hasStudentId = rows.some(row => row.studentId);
  const hasAssignments = rows.some(row => Array.isArray(row.assignments) && row.assignments.length);
  return {
    searchFields: HR_PROFILE_SEARCH_FIELDS.filter(item => {
      if (item.value === 'studentId') return hasStudentId;
      if (item.value === 'membershipStatus') return hasMembership;
      if (item.value === 'accountStatus') return hasAccountStates;
      if (item.value === 'profileStatus') return hasReviews;
      if (['assignmentNature', 'department', 'identity', 'workGroup'].includes(item.value)) return hasAssignments;
      return true;
    }),
    sortModes: HR_PROFILE_SORT_OPTIONS.filter(item => {
      if (item.value === 'student_id_asc') return hasStudentId;
      if (item.value === 'membership_status') return hasMembership;
      if (item.value === 'assignment_count_desc') return hasPositions;
      if (item.value === 'profile_status') return hasReviews;
      return true;
    })
  };
}

function emptyHrProfileFilterOptions() {
  return {
    ...hrDirectoryQueryOptions([]),
    membershipStatuses: [],
    positionStates: [],
    assignmentNatures: [],
    departments: [],
    identities: [],
    workGroups: [],
    profileStatuses: [],
    completenessStates: [],
    accountStates: [],
    bindingStates: []
  };
}

function getHrProfileReviewStatus(item) {
  // 旧接口的 none 也可能是新增必填项后资料不完整，不能据此认定未提交。
  if (item.reviewStatus !== undefined) return item.reviewStatus || '';
  return item.auditStatus === 'none' ? '' : item.auditStatus || '';
}

// 只转换展示值，生效和待审资料均按字段类型处理。日期样式的文本保留原样。
function formatHrProfileValue(type, raw) {
  const value = raw == null ? '' : String(raw);
  if (type === 'date') return formatDateTextOnly(value);
  if (type === 'datetime') return formatDateTimeText(normalizeDateTimeInstant(value)) || value;
  return value;
}

function getHrProfileStatusOrder(auditStatus) {
  if (auditStatus === 'pending') {
    return 0;
  }
  if (auditStatus === 'none') {
    return 1;
  }
  if (auditStatus === 'approved') {
    return 2;
  }
  return 3;
}

function normalizeAssignmentFilterTuple(assignment) {
  const source = assignment || {};
  const department = String(source.department || source.departmentName || '');
  const identity = String(source.identityCategoryName || source.identity || source.identityName || '');
  const workGroup = String(source.workGroup || source.workGroupName || '');
  const departmentId = String(source.departmentId || '');
  const identityCategoryId = String(source.identityCategoryId || source.identityId || '');
  const workGroupId = String(source.workGroupId || '');
  const departmentValue = departmentId || (department ? 'legacy-department:' + department : '');
  const identityValue = identityCategoryId || (identity ? 'legacy-identity:' + identity : '');
  const workGroupValue = workGroupId || (workGroup
    ? 'legacy-work-group:' + (departmentId || department) + ':' + workGroup
    : '');
  return {
    assignmentNature: String(source.assignmentNature || source.assignmentKind || ''),
    assignmentNatureLabel: String(source.assignmentNatureLabel || ''),
    department,
    departmentValue,
    identity,
    identityValue,
    workGroup,
    workGroupValue
  };
}

function addFilterOption(optionMap, value, label) {
  if (!value || !label || optionMap.has(value)) return;
  optionMap.set(value, { value, label });
}

function buildHrProfileFilterOptions(rows = []) {
  const hasPositions = rows.length > 0 && rows.every(row => getHrAssignmentCount(row) !== null);
  const hasMembership = rows.some(row => row.membershipStatus === 'active' || row.membershipStatus === 'left');
  const hasAccountStates = rows.some(row => row.showAccountState !== false && row.accountState);
  const hasReviews = rows.length > 0 && rows.every(row => ['pending', 'approved', 'rejected', 'none'].includes(getHrProfileReviewStatus(row)));
  const hasCompleteness = rows.length > 0 && rows.every(row => typeof row.isComplete === 'boolean');
  const assignmentNatures = new Map();
  const legacyNatureLabels = { staff: localeCopy.hrNatureStaff, liaison: localeCopy.hrNatureLiaison, other: localeCopy.hrNatureOther };
  const departments = new Map();
  const identities = new Map();
  const workGroups = new Map();

  rows.forEach((item) => {
    const assignments = Array.isArray(item.assignments) ? item.assignments : [];
    assignments.forEach((assignment) => {
      const tuple = normalizeAssignmentFilterTuple(assignment);
      addFilterOption(assignmentNatures, tuple.assignmentNature, tuple.assignmentNatureLabel || legacyNatureLabels[tuple.assignmentNature]);
      addFilterOption(departments, tuple.departmentValue, tuple.department);
      addFilterOption(identities, tuple.identityValue, tuple.identity);
      if (tuple.workGroupValue && tuple.workGroup && !workGroups.has(tuple.workGroupValue)) {
        workGroups.set(tuple.workGroupValue, {
          value: tuple.workGroupValue, label: tuple.workGroup, departmentName: tuple.department, departmentId: tuple.departmentValue
        });
      }
    });
  });

  const option = (value, label) => ({ value, label });
  const sortOptions = (optionMap) => Array.from(optionMap.values()).sort((a, b) => (
    String(a.label).localeCompare(String(b.label), 'zh-CN') || String(a.value).localeCompare(String(b.value))
  ));
  return {
    ...hrDirectoryQueryOptions(rows, hasPositions, hasReviews, hasMembership, hasAccountStates),
    membershipStatuses: hasMembership ? [option('active', localeCopy.hrMembershipActive), option('left', localeCopy.hrMembershipLeft)] : [],
    positionStates: hasPositions ? [option('with_position', localeCopy.hrWithPosition), option('without_position', localeCopy.hrWithoutPosition)] : [],
    assignmentNatures: sortOptions(assignmentNatures),
    departments: sortOptions(departments),
    identities: sortOptions(identities),
    workGroups: sortOptions(workGroups),
    profileStatuses: hasReviews ? [
      option('pending', localeCopy.hrProfilePending), option('approved', localeCopy.hrProfileApproved),
      option('rejected', localeCopy.hrProfileRejected), option('none', localeCopy.hrProfileNone)
    ] : [],
    completenessStates: hasCompleteness ? [option('complete', localeCopy.hrProfileComplete), option('incomplete', localeCopy.hrProfileIncomplete)] : [],
    accountStates: hasAccountStates ? [
      option('verified', localeCopy.hrAccountActive),
      option('pending_verification', localeCopy.hrAccountPendingVerification),
      option('recovery_required', localeCopy.hrAccountRecoveryRequired),
      option('frozen', localeCopy.hrAccountFrozen),
      option('unbound', localeCopy.hrAccountUnbound),
      option('unknown', localeCopy.hrAccountUnknown)
    ] : [],
    bindingStates: rows.some(row => row.wxBindStatus === 'bound' || row.wxBindStatus === 'unbound')
      ? [option('bound', localeCopy.hrBindingBound), option('unbound', localeCopy.hrBindingUnbound)]
      : []
  };
}

function applyHrProfileFilters(rows = [], filters = emptyHrProfileFilters()) {
  const keyword = String(filters.keyword || '').trim().toLowerCase();
  const field = filters.searchField || 'all';
  const matches = value => String(value || '').toLowerCase().includes(keyword);
  const selected = (key) => Array.isArray(filters[key]) ? filters[key] : [];
  const includesSelected = (key, value) => !selected(key).length || selected(key).includes(value);
  const assignmentKinds = { staff: localeCopy.hrNatureStaff, liaison: localeCopy.hrNatureLiaison, other: localeCopy.hrNatureOther };
  const assignmentFiltersActive = selected('assignmentNatures').length || selected('departments').length
    || selected('identities').length || selected('workGroups').length;
  const matchesAssignment = tuple => includesSelected('assignmentNatures', tuple.assignmentNature)
    && includesSelected('departments', tuple.departmentValue)
    && includesSelected('identities', tuple.identityValue)
    && includesSelected('workGroups', tuple.workGroupValue);
  const filtered = (rows || []).filter((item) => {
    if (!includesSelected('membershipStatuses', item.membershipStatus)) return false;
    if (selected('positionStates').length) {
      const count = getHrAssignmentCount(item);
      if (count === null || !includesSelected('positionStates', count > 0 ? 'with_position' : 'without_position')) return false;
    }
    if (!includesSelected('profileStatuses', getHrProfileReviewStatus(item))) return false;
    if (selected('completenessStates').length && (typeof item.isComplete !== 'boolean'
      || !includesSelected('completenessStates', item.isComplete ? 'complete' : 'incomplete'))) return false;
    if (!includesSelected('accountStates', item.showAccountState === false ? '' : item.accountState)) return false;
    if (!includesSelected('bindingStates', item.wxBindStatus)) return false;
    const assignments = Array.isArray(item.assignments) ? item.assignments : [];
    const matchingAssignments = assignmentFiltersActive
      ? assignments.map(normalizeAssignmentFilterTuple).filter(matchesAssignment)
      : assignments;
    if (assignmentFiltersActive && !matchingAssignments.length) return false;
    if (!keyword) return true;
    if (field === 'name' || field === 'studentId') return matches(item[field]);
    if (field === 'membershipStatus') return matches(item.membershipStatusText);
    const accountText = item.showAccountState === false ? '' : item.accountStateText;
    if (field === 'accountStatus') return matches(accountText);
    if (field === 'profileStatus') return matches(item.auditStatusText);
    // 岗位字段只搜索同一批符合筛选条件的岗位，使用可见名称，不搜索内部编号。
    const assignmentText = matchingAssignments.map(assignment => {
      const tuple = assignmentFiltersActive ? assignment : normalizeAssignmentFilterTuple(assignment);
      const nature = tuple.assignmentNatureLabel || assignmentKinds[tuple.assignmentNature] || '';
      if (field === 'assignmentNature') return nature;
      if (field === 'department' || field === 'identity' || field === 'workGroup') return tuple[field];
      return [nature, tuple.department, tuple.identity, tuple.workGroup].filter(Boolean).join(' ');
    }).join(' ');
    return field === 'all'
      ? matches([item.name, item.studentId, assignmentText, item.membershipStatusText, accountText, item.auditStatusText].join(' '))
      : matches(assignmentText);
  });
  const dateValue = (value) => value ? new Date(value).getTime() || 0 : 0;
  return filtered.sort((a, b) => {
    const mode = filters.sortMode || 'name_asc';
    if (mode === 'student_id_asc') return String(a.studentId || '').localeCompare(String(b.studentId || ''), 'zh-CN');
    if (mode === 'membership_status') return String(a.membershipStatus || '').localeCompare(String(b.membershipStatus || '')) || String(a.name || '').localeCompare(String(b.name || ''), 'zh-CN');
    if (mode === 'assignment_count_desc') return Number(b.assignmentCount || 0) - Number(a.assignmentCount || 0) || String(a.name || '').localeCompare(String(b.name || ''), 'zh-CN');
    if (mode === 'profile_status') return getHrProfileStatusOrder(getHrProfileReviewStatus(a)) - getHrProfileStatusOrder(getHrProfileReviewStatus(b)) || String(a.name || '').localeCompare(String(b.name || ''), 'zh-CN');
    if (mode === 'joined_at_desc') return dateValue(b.joinedAt) - dateValue(a.joinedAt) || String(a.name || '').localeCompare(String(b.name || ''), 'zh-CN');
    if (mode === 'left_at_desc') return dateValue(b.leftAt) - dateValue(a.leftAt) || String(a.name || '').localeCompare(String(b.name || ''), 'zh-CN');
    return String(a.name || '').localeCompare(String(b.name || ''), 'zh-CN');
  });
}

function emptyResultFilters() {
  return {
    department: localeCopy.copy_31d4595959,
    identity: localeCopy.copy_31d4595959,
    workGroup: localeCopy.copy_31d4595959,
    viewMode: 'overview',
    sortMode: 'score_desc'
  };
}

function isValidDateString(value) {
  return Boolean(normalizeDateLiteral(value));
}

function isValidDateTimeValue(value) {
  return Boolean(normalizeDateTimeInstant(value));
}

function getNumericLength(value) {
  return String(value || '').replace(/^[+-]/, '').replace('.', '').length;
}

function getProfileFieldTypeLabel(type) {
  if (type === 'number') {
    return localeCopy.copy_dfb6c2130f;
  }
  if (type === 'sequence') {
    return localeCopy.copy_5f0b7c7728;
  }
  if (type === 'date') {
    return localeCopy.copy_45d46b9df2;
  }
  if (type === 'phone') {
    return localeCopy.copy_8e0c2b3066;
  }
  if (type === 'email') {
    return localeCopy.copy_138db9568c;
  }
  return localeCopy.copy_7dd268a8b6;
}

function buildFieldHint(field = {}) {
  if (field.type === 'text' && ((field.minLength != null && field.minLength !== '') || (field.maxLength != null && field.maxLength !== ''))) {
    const parts = [];
    if (field.minLength != null && field.minLength !== '') {
      parts.push(localeFormat(localeCopy.copy_3f8754b30b, [field.minLength]));
    }
    if (field.maxLength != null && field.maxLength !== '') {
      parts.push(localeFormat(localeCopy.copy_451c378411, [field.maxLength]));
    }
    return localeFormat(localeCopy.copy_4be5ecab0a, [parts.join('，')]);
  }

  if (field.type === 'number') {
    const decimalText = field.allowDecimal === false ? localeCopy.copy_a3dea6ada5 : localeCopy.copy_ad3542efbf;
    if (field.numberRule === 'length_range' && ((field.minDigits != null && field.minDigits !== '') || (field.maxDigits != null && field.maxDigits !== ''))) {
      const parts = [];
      if (field.minDigits != null && field.minDigits !== '') {
        parts.push(localeFormat(localeCopy.copy_3f8754b30b, [field.minDigits]));
      }
      if (field.maxDigits != null && field.maxDigits !== '') {
        parts.push(localeFormat(localeCopy.copy_451c378411, [field.maxDigits]));
      }
      return localeFormat(localeCopy.copy_d55da089ba, [parts.join('，'), decimalText]);
    }
    if ((field.minValue != null && field.minValue !== '') || (field.maxValue != null && field.maxValue !== '')) {
      const parts = [];
      if (field.minValue != null && field.minValue !== '') {
        parts.push(localeFormat(localeCopy.copy_82f906c927, [field.minValue]));
      }
      if (field.maxValue != null && field.maxValue !== '') {
        parts.push(localeFormat(localeCopy.copy_5a2de860a6, [field.maxValue]));
      }
      return localeFormat(localeCopy.copy_62b07016a8, [parts.join('，'), decimalText]);
    }
    return decimalText;
  }

  if (field.type === 'date') {
    return localeCopy.copy_fd57aa07b7;
  }

  if (field.type === 'datetime') {
    return localeCopy.profileFieldHintDatetime;
  }

  if (field.type === 'phone') {
    return localeCopy.copy_388528b146;
  }

  if (field.type === 'email') {
    return localeCopy.copy_4dbdb20d7c;
  }

  return '';
}

function validateProfileField(field = {}, rawValue) {
  const value = normalizeEmptyValue(rawValue);

  if (!value) {
    return '';
  }

  if (field.type === 'text') {
    const characterCount = Array.from(value).length;
    if (field.minLength != null && field.minLength !== '' && characterCount < field.minLength) {
      return localeFormat(localeCopy.copy_245abb6cb3, [field.label, field.minLength]);
    }
    if (field.maxLength != null && field.maxLength !== '' && characterCount > field.maxLength) {
      return localeFormat(localeCopy.copy_0d42479c01, [field.label, field.maxLength]);
    }
  }

  if (field.type === 'number') {
    if (field.allowDecimal === false && !/^[+-]?\d+$/.test(value)) {
      return localeFormat(localeCopy.copy_8d49f37a37, [field.label]);
    }
    const numberValue = Number(value);
    if (!Number.isFinite(numberValue)) {
      return localeFormat(localeCopy.copy_952bf81d5f, [field.label]);
    }
    if (field.numberRule === 'length_range') {
      const numericLength = getNumericLength(value);
      if (field.minDigits != null && field.minDigits !== '' && numericLength < field.minDigits) {
        return localeFormat(localeCopy.copy_8d415deaa0, [field.label, field.minDigits]);
      }
      if (field.maxDigits != null && field.maxDigits !== '' && numericLength > field.maxDigits) {
        return localeFormat(localeCopy.copy_8ce15854f9, [field.label, field.maxDigits]);
      }
    } else {
      if (field.minValue != null && field.minValue !== '' && numberValue < field.minValue) {
        return localeFormat(localeCopy.copy_2c1cbd4cee, [field.label, field.minValue]);
      }
      if (field.maxValue != null && field.maxValue !== '' && numberValue > field.maxValue) {
        return localeFormat(localeCopy.copy_3f2df8f2ed, [field.label, field.maxValue]);
      }
    }
  }

  if (field.type === 'sequence' && Array.isArray(field.options) && field.options.length && field.options.indexOf(value) === -1) {
    return localeFormat(localeCopy.copy_8a0bd4d5b9, [field.label]);
  }

  if (field.type === 'date' && !isValidDateString(value)) {
    return localeFormat(localeCopy.copy_993602ff18, [field.label]);
  }

  if (field.type === 'datetime' && !isValidDateTimeValue(value)) {
    return localeFormat(localeCopy.copy_993602ff18, [field.label]);
  }

  if (field.type === 'phone' && !/^1[3-9]\d{9}$/.test(value)) {
    return localeFormat(localeCopy.copy_9973008adb, [field.label]);
  }

  if (field.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
    return localeFormat(localeCopy.copy_9973008adb, [field.label]);
  }

  return '';
}

function tryParseDateValue(value) {
  const literal = normalizeDateLiteral(value);
  if (!literal) return null;
  const parts = literal.split('-').map((item) => Number(item));
  return { year: parts[0], month: parts[1], day: parts[2] };
}

function detectFieldTypeFromValues(values) {
  let nonEmpty = (values || []).filter(function (v) { return String(v || '').trim() !== ''; });
  if (!nonEmpty.length) return 'text';

  let allDate = true;
  let allPhone = true;
  let allEmail = true;
  let allNumber = true;

  const columnDateType = detectColumnDateType(nonEmpty);
  if (columnDateType) return columnDateType;

  for (let i = 0; i < nonEmpty.length; i++) {
    let v = String(nonEmpty[i]).trim();
    if (!tryParseDateValue(v)) allDate = false;
    if (!/^1[3-9]\d{9}$/.test(v)) allPhone = false;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) allEmail = false;
    if (!isFinite(Number(v)) || v === '') allNumber = false;
  }

  if (allDate) return 'date';
  if (allPhone) return 'phone';
  if (allEmail) return 'email';
  if (allNumber) return 'number';
  return 'text';
}

let EMPTY_VALUE_ALIASES = ['null', 'NULL', 'Null', localeCopy.copy_54e953f1bb, localeCopy.copy_da3d159c7a, 'N/A', 'NA', 'n/a', 'na', '-', '—', 'none', 'None', '/', '\\'];

function normalizeEmptyValue(value) {
  let v = String(value == null ? '' : value).trim();
  if (!v) return '';
  if (EMPTY_VALUE_ALIASES.indexOf(v) !== -1) return '';
  return v;
}

function getFieldTypeDisplayName(fieldDef) {
  let ft = (fieldDef && fieldDef.type) || 'text';
  let option = PROFILE_FIELD_TYPE_OPTIONS.find(function (item) { return item.value === ft; });
  return option ? option.label : localeCopy.copy_12e5c96d1e;
}

function getFieldTypeLabelForTarget(target, templateFields) {
  if (!target || target === 'ignore') return '—';
  if (target === 'name' || target === 'studentId' || target === 'department'
      || target === 'identity' || target === 'workGroup') {
    return localeCopy.copy_12e5c96d1e;
  }
  let fields = templateFields || [];
  for (let i = 0; i < fields.length; i++) {
    if (fields[i].id === target) return getFieldTypeDisplayName(fields[i]);
  }
  return localeCopy.copy_12e5c96d1e;
}

function validateCsvValueAgainstField(value, fieldDef) {
  let v = normalizeEmptyValue(value);
  let fieldType = (fieldDef && fieldDef.type) || 'text';
  let typeLabel = getFieldTypeDisplayName(fieldDef);
  const fieldLabel = String(fieldDef && fieldDef.label || typeLabel);

  if (!v) return { ok: true };

  if (fieldType === 'text') {
    if (fieldDef.minLength && v.length < Number(fieldDef.minLength)) {
      return { ok: false, reason: localeFormat(localeCopy.copy_245abb6cb3, [fieldLabel, fieldDef.minLength]), fieldType: typeLabel };
    }
    if (fieldDef.maxLength && v.length > Number(fieldDef.maxLength)) {
      return { ok: false, reason: localeFormat(localeCopy.copy_0d42479c01, [fieldLabel, fieldDef.maxLength]), fieldType: typeLabel };
    }
    return { ok: true };
  }

  if (fieldType === 'number') {
    if (fieldDef.allowDecimal === false && !/^[+-]?\d+$/.test(v)) {
      return { ok: false, reason: localeCopy.copy_007b4d4286, fieldType: typeLabel };
    }
    let num = Number(v);
    if (!isFinite(num)) return { ok: false, reason: localeCopy.copy_d208f302ad, fieldType: typeLabel };
    if (fieldDef.numberRule === 'length_range') {
      let nlen = String(v).replace(/^[+-]/, '').replace('.', '').length;
      if (fieldDef.minDigits && nlen < Number(fieldDef.minDigits)) {
        return { ok: false, reason: localeFormat(localeCopy.copy_8d415deaa0, [fieldLabel, fieldDef.minDigits]), fieldType: typeLabel };
      }
      if (fieldDef.maxDigits && nlen > Number(fieldDef.maxDigits)) {
        return { ok: false, reason: localeFormat(localeCopy.copy_8ce15854f9, [fieldLabel, fieldDef.maxDigits]), fieldType: typeLabel };
      }
    } else {
      if (fieldDef.minValue !== '' && fieldDef.minValue != null && num < Number(fieldDef.minValue)) {
        return { ok: false, reason: localeFormat(localeCopy.copy_2c1cbd4cee, [fieldLabel, fieldDef.minValue]), fieldType: typeLabel };
      }
      if (fieldDef.maxValue !== '' && fieldDef.maxValue != null && num > Number(fieldDef.maxValue)) {
        return { ok: false, reason: localeFormat(localeCopy.copy_3f2df8f2ed, [fieldLabel, fieldDef.maxValue]), fieldType: typeLabel };
      }
    }
    return { ok: true };
  }

  if (fieldType === 'sequence') {
    let optionsArr = [];
    if (Array.isArray(fieldDef.options)) {
      optionsArr = fieldDef.options;
    } else if (fieldDef.optionsText) {
      optionsArr = String(fieldDef.optionsText).split(/[\n,]/).map(function (s) { return s.trim(); }).filter(function (s) { return s; });
    }
    if (optionsArr.length && optionsArr.indexOf(v) === -1) {
      return { ok: false, reason: localeCopy.copy_821b3229b0, fieldType: typeLabel };
    }
    return { ok: true };
  }

  if (fieldType === 'date') {
    if (!normalizeDateLiteral(v)) return { ok: false, reason: localeCopy.copy_a1eb0bc51c, fieldType: typeLabel };
    return { ok: true };
  }

  if (fieldType === 'datetime') {
    if (!normalizeDateTimeInstant(v)) return { ok: false, reason: localeCopy.copy_a1eb0bc51c, fieldType: typeLabel };
    return { ok: true };
  }

  if (fieldType === 'phone') {
    if (!/^1[3-9]\d{9}$/.test(v)) return { ok: false, reason: localeCopy.copy_332cb0e0e9, fieldType: typeLabel };
    return { ok: true };
  }

  if (fieldType === 'email') {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return { ok: false, reason: localeCopy.copy_0ce7e15a71, fieldType: typeLabel };
    return { ok: true };
  }

  return { ok: true };
}

function jaccardCharSimilarity(a, b) {
  return fieldMatching.jaccardCharSimilarity(a, b);
}

function autoMapCsvColumn(headerName, templateFields) {
  let h = String(headerName || '').trim().toLowerCase();
  if (!h) return 'ignore';
  let MIN_SIMILARITY = 0.4;

  let basicCandidates = [
    { target: 'name', aliases: [localeCopy.copy_3c946202ff, 'name'] },
    { target: 'studentId', aliases: [localeCopy.copy_cbb853db1b, 'studentid', 'student id'] },
    { target: 'department', aliases: [localeCopy.copy_027e560285, localeCopy.copy_62f8e70200, localeCopy.copy_bc011e4e3b, localeCopy.copy_a98e7f3519, 'department'] },
    { target: 'identity', aliases: [localeCopy.copy_51b18db06b, localeCopy.copy_474f638a6f, 'identity'] },
    { target: 'workGroup', aliases: [localeCopy.copy_6e82088dd6, localeCopy.copy_be736f763d, localeCopy.copy_7b66955494, 'workgroup', 'work group'] }
  ];

  function scoreCandidates(candidates, source) {
    let best = null;
    for (let i = 0; i < candidates.length; i++) {
      let cand = candidates[i];
      let aliases = cand.aliases || [cand.label || ''];
      for (let j = 0; j < aliases.length; j++) {
        let alias = String(aliases[j] || '').trim().toLowerCase();
        if (!alias) continue;
        const score = fieldMatching.scoreFieldLabels(h, alias).score;
        if (score >= MIN_SIMILARITY) {
          if (!best || score > best.score) {
            best = { target: cand.target || cand.id, score: score, source: source };
          } else if (score === best.score && source === 'ext' && best.source === 'basic') {
            best = { target: cand.target || cand.id, score: score, source: source };
          }
        }
      }
    }
    return best;
  }

  let bestBasic = scoreCandidates(basicCandidates, 'basic');

  let extCandidates = [];
  let fields = templateFields || [];
  for (let i = 0; i < fields.length; i++) {
    extCandidates.push({ target: fields[i].id, aliases: [fields[i].label] });
  }
  let bestExt = scoreCandidates(extCandidates, 'ext');

  let winner = null;
  if (bestBasic && bestExt) {
    if (bestExt.score > bestBasic.score) {
      winner = bestExt;
    } else if (bestBasic.score > bestExt.score) {
      winner = bestBasic;
    } else {
      winner = bestExt;
    }
  } else {
    winner = bestBasic || bestExt;
  }

  return winner ? winner.target : 'ignore';
}

function buildCsvMappingOptions(templateFields) {
  let labels = [localeCopy.copy_d7f0ba5c5a, localeCopy.copy_3c946202ff, localeCopy.copy_cbb853db1b, localeCopy.copy_62f8e70200, localeCopy.copy_474f638a6f, localeCopy.copy_41b3f85916];
  let values = ['ignore', 'name', 'studentId', 'department', 'identity', 'workGroup'];
  let fields = templateFields || [];
  for (let i = 0; i < fields.length; i++) {
    labels.push('→ ' + fields[i].label + localeCopy.copy_06bb0a0ac7);
    values.push(fields[i].id);
  }
  return { labels: labels, values: values };
}

function getOptionIndex(values, target) {
  for (let i = 0; i < values.length; i++) {
    if (values[i] === target) return i;
  }
  return 0;
}

function refreshCsvMappingOptions(rows, templateFields) {
  let allOptions = buildCsvMappingOptions(templateFields);
  let occupiedTargets = {};
  let sourceRows = rows || [];
  for (let i = 0; i < sourceRows.length; i++) {
    let target = sourceRows[i] && sourceRows[i].target;
    if (target && target !== 'ignore') occupiedTargets[target] = i;
  }

  let nextRows = [];
  for (let rowIndex = 0; rowIndex < sourceRows.length; rowIndex++) {
    let sourceRow = sourceRows[rowIndex] || {};
    let labels = [];
    let values = [];
    for (let optionIndex = 0; optionIndex < allOptions.values.length; optionIndex++) {
      let value = allOptions.values[optionIndex];
      if (value !== 'ignore' && occupiedTargets[value] !== undefined && occupiedTargets[value] !== rowIndex) {
        continue;
      }
      labels.push(allOptions.labels[optionIndex]);
      values.push(value);
    }
    let target = sourceRow.target || 'ignore';
    if (values.indexOf(target) === -1) target = 'ignore';
    let currentOptionIndex = getOptionIndex(values, target);
    nextRows.push({
      columnIndex: sourceRow.columnIndex,
      columnKey: sourceRow.columnKey,
      header: sourceRow.header,
      target: target,
      fieldTypeLabel: getFieldTypeLabelForTarget(target, templateFields),
      sampleValue: sourceRow.sampleValue,
      mappingLabels: labels,
      mappingValues: values,
      optionIndex: currentOptionIndex,
      optionLabel: labels[currentOptionIndex] || labels[0] || localeCopy.copy_e19cf95e29
    });
  }
  return nextRows;
}

function buildCsvColumnMapping(headers, samples, templateFields) {
  let mapping = buildCsvMappingOptions(templateFields);
  let rows = [];
  let occupiedTargets = {};

  for (let i = 0; i < headers.length; i++) {
    let header = headers[i];
    let sampleValues = [];
    // samples[0] = header row, samples[1..N] = data rows, aligned by index
    for (let r = 1; r < Math.min(samples.length, 6); r++) {
      let dr = samples[r] || [];
      sampleValues.push(dr[i] || '');
    }

    let target = autoMapCsvColumn(header, templateFields);
    if (target !== 'ignore' && occupiedTargets[target] !== undefined) target = 'ignore';
    if (target !== 'ignore') occupiedTargets[target] = i;

    rows.push({
      columnIndex: i,
      columnKey: 'column-' + i,
      header: header,
      target: target,
      sampleValue: sampleValues.length > 0 ? String(sampleValues[0] || '').trim() : ''
    });
  }
  return {
    rows: refreshCsvMappingOptions(rows, templateFields),
    labels: mapping.labels,
    values: mapping.values
  };
}


module.exports = {
  objectGroupChoices, objectGroupNames, objectGroupSummary,
  TAB_LIST,
  TIMEZONE_OPTIONS,
  RULE_SCOPE_OPTIONS,
  VIEW_SCOPE_OPTIONS,
  VIEW_SCOPE_LABEL_MAP,
  PROFILE_EDIT_MODE_OPTIONS,
  PROFILE_FIELD_TYPE_OPTIONS,
  NUMBER_RULE_OPTIONS,
  RULE_SCOPE_LABEL_MAP,
  toNumber,
  TEMPLATE_CSV_FIELDS,
  _csvEscapeField,
  formatScoreFixed3,
  clampNumber,
  getProgressColor,
  buildProgressFillStyle,
  emptyRuleForm,
  emptyHrForm,
  createEmptyProfileField,
  emptyHrProfileTemplateForm,
  normalizeHrProfileFieldForForm,
  emptyAdminForm,
  emptyDepartmentForm,
  emptyWorkGroupForm,
  emptyIdentityForm,
  emptyActivityForm,
  createEmptyQuestion,
  normalizeTemplateQuestionForForm,
  applyTemplateQuestionScoreInput,
  emptyTemplateForm,
  createLocalInviteCode,
  createTemplateConfig,
  templateDraftFields,
  normalizeClauseForEdit,
  moveItem,
  refreshTemplateConfigSortOrder,
  getScopeLabel,
  normalizeTemplateConfigsForSave,
  buildPendingTemplateConfigForSave,
  templatePolicyPatch,
  mergePendingTemplateConfig,
  hasPendingRuleClauseDraft,
  buildRuleClausesForSave,
  buildRuleClausesForBatchApply,
  hasSubjectiveRuleClause,
  buildScorerUnknownRatioPolicy,
  buildRuleClauseText,
  buildRuleListItem,
  markSelectedRules,
  createSelectedRuleIdMap,
  emptyRuleFilters,
  buildRuleFilterOptions,
  normalizeRuleFilters,
  filterRuleList,
  buildResultFilterOptions,
  showShortToast,
  getErrorText,
  HR_PROFILE_STATUS_OPTIONS,
  emptyHrProfileFilters,
  emptyHrProfileFilterOptions,
  getHrAssignmentCount,
  formatHrProfileValue,
  getHrProfileReviewStatus,
  getHrProfileStatusOrder,
  buildHrProfileFilterOptions,
  applyHrProfileFilters,
  normalizeAssignmentFilterTuple,
  emptyResultFilters,
  isValidDateString,
  getNumericLength,
  getProfileFieldTypeLabel,
  buildFieldHint,
  validateProfileField,
  tryParseDateValue,
  detectColumnDateType,
  detectFieldTypeFromValues,
  normalizeEmptyValue,
  getFieldTypeDisplayName,
  getFieldTypeLabelForTarget,
  validateCsvValueAgainstField,
  jaccardCharSimilarity,
  autoMapCsvColumn,
  buildCsvMappingOptions,
  getOptionIndex,
  refreshCsvMappingOptions,
  buildCsvColumnMapping
};
