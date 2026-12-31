// 由 scripts/sync-shared-modules.js 从唯一源生成，请勿直接修改；修改唯一源后重新运行 node scripts/sync-shared-modules.js --write
'use strict';

const sharedModule = Object.freeze({
  memberSearchPlaceholder: '搜索姓名或学号',
  directoryTotal: '符合条件的成员（人）',
  selfProfileFormChanged: '要填写的资料项已变化，本次未提交。请重新加载后核对。',
  selfProfileEmpty: '请至少填写一项资料后再提交。',
  memberProfileFormChanged: '可填写的资料项已变化，本次未保存。请重新打开成员详情后核对。',
  excelFormatTitle: 'Excel',
  excelFormatExtension: '.xlsx',
  csvFormatTitle: 'CSV',
  csvFormatExtension: '.csv',
  hrTemplateSwitchActionMove: '移入现有资料',
  hrTemplateSwitchActionHide: '隐藏保存',
  hrTemplateSwitchActionDelete: '删除现有资料',
  hrTemplateSwitchDuplicateTarget: '请为每个资料项选择不同的目标资料项。',
  hrTemplateSwitchIncompatibleReportTitle: '部分资料无法移入',
  hrTemplateSwitchIncompatibleReportHint: '可将该项改为“隐藏保存”保留原资料，或选择“删除现有资料”；调整后重新检查。',
  hrTemplateSwitchIncompatibleReportDetailIntro: '以下内容不符合新资料项的格式，可返回修改。选择“清空不兼容内容并应用”会清空这些内容。',
  hrTemplateSwitchIncompatibleBackToEdit: '返回修改',
  hrTemplateSwitchIncompatibleApplyAnyway: '清空不兼容内容并应用',
  hrTemplateSwitchIncompatibleUnnamedMember: '未命名成员',
  hrTemplateSwitchIncompatibleOriginalValue: '原值',
  hrTemplateSwitchIncompatibleEmptyValue: '（空）',
  hrTemplateSwitchIncompatiblePending: '待审核',
  hrTemplateSwitchIncompatibleRow(count, field, target) {
    return `${field} → ${target}：${count} 条资料不符合格式`;
  },
  dictionaryRetry: '重新加载',
  dictionaryLoadFailed: Object.freeze({
    departments: Object.freeze({
      title: '部门列表加载失败',
      description: '暂时无法获取部门列表，已加载的内容会继续保留。'
    }),
    identities: Object.freeze({
      title: '身份类别加载失败',
      description: '暂时无法获取身份类别，已加载的内容会继续保留。'
    }),
    workGroups: Object.freeze({
      title: '职能组列表加载失败',
      description: '暂时无法获取职能组列表，已加载的内容会继续保留。'
    })
  }),
  dictionaryUsageDialogTitle: '暂时无法删除',
  dictionaryUsageDialogDescription: '以下配置或记录仍在使用此选项。请先调整可修改的配置。历史记录不能改写。',
  dictionaryUsageTargetLabel: '待删除选项',
  dictionaryUsageCount(count) {
    return `${count} 处使用`;
  },
  dictionaryUsageClose: '我知道了',
  dictionaryUsageCategories: Object.freeze({
    legacy_people: '历史人员资料',
    positions: '成员任职记录',
    work_groups: '职能组',
    scoring_rules: '评分规则',
    scoring_history: '评分历史',
    publication_rules: '考核结果公示规则',
    audit_templates: '审核模板',
    directory_rules: '通讯录规则',
    authorization_rules: '授权规则',
    calendar_rules: '日程安排规则',
    calendar_events: '日程记录',
    audit_history: '审核历史',
    venue_rules: '场地借用规则',
    venue_history: '场地借用历史',
    stamp_bindings: '印章使用授权',
    unknown: '其他业务内容'
  }),
  adminCandidateNoPosition: '暂无工作角色',
  adminCandidatePositionPrefix: '工作角色',
  hrProfileSelfSubmittedAt: '本人提交时间',
  hrProfileMaintainedAt: '管理员维护时间',
  hrProfileMaintainedBy: '维护管理员',
  hrProfileLastChangedAt: '资料最后变更时间',
  deletedPerson: '已删除人员',
  deletedPersonWithStudentId: '{0}（原学号 {1}）',
  assignmentNatureLabels: Object.freeze({
    staff: '本会岗位',
    liaison: '学院对接岗位',
    other: '其他岗位'
  }),
  assignmentNatureDisplayLabels: Object.freeze({
    staff: '本会工作角色',
    liaison: '学院对接工作角色',
    other: '其他工作角色'
  }),
  chooseAssignmentNature: '请选择工作角色性质',
  addAssignmentNature: '新增工作角色性质',
  assignmentNatureName: '工作角色性质名称',
  createAndSelectNature: '新增并选用',
  assignmentNatureMissing: '未记录工作角色性质'
});

export default sharedModule;
