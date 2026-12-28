// 由 scripts/sync-shared-modules.js 从唯一源生成，请勿直接修改；修改唯一源后重新运行 node scripts/sync-shared-modules.js --write
'use strict';
import relations from './identityNatureRelations.js';
const sharedModule = Object.freeze({
  approvalNatureLabel: relations.nature,
  approvalLegacyNature: relations.legacyScope,
  assignmentNatureMismatch: '指定的工作角色不符合原模板的性质要求，请重新选择。',
  assignmentNatureUnknown: '无法核实该工作角色的性质，请改选其他工作角色。',
  assignmentNatureConflict: '原模板对该工作角色的性质要求不一致，请改选其他工作角色或修改原条件。',
  starterConditionGroupsHint: '发起申请时使用的工作角色须符合任意一组条件。同组条件须由同一个工作角色同时满足。',
  starterConditionGroup: index => `发起条件组 ${index}`,
  starterIdentityScopeHint: '发起申请时使用的工作角色须同时满足以下条件。',
  starterPeopleCondition: names => `指定人员可发起：${names}。`,
  starterAssignmentsCondition: labels => `以下工作角色可以发起申请：${labels}。`,
  starterConditionIncomplete: '本组部分条件未能读取，暂时无法完整显示发起范围。',
  starterRangeUnavailable: '暂时无法确认哪些工作角色可以发起申请。',
  starterConditionNeedsReview: '这组发起条件包含当前不支持的设置，请打开模板核对。',
  approvalConditionGroupsHint: '符合任意一组条件即可。同组条件须由同一个工作角色同时满足。',
  approvalConditionGroup: index => '条件组 ' + index,
  approvalAnyGroup: '符合任意一组即可',
  approvalSameRole: '同一工作角色须满足本组全部条件',
  approvalAnyPerson: '以下任一人审批',
  approvalAnyAssignment: '以下任一工作角色审批',
  approvalIdentityScopeHint: '工作角色须同时满足以下条件，并有权审批此步骤。',
  approvalSpecificValuesHint: '同一类中列出多个选项时，符合任意一个即可。',
  approvalSubmitterCondition: '由申请人本人审批。',
  approvalPeopleCondition: names => '指定审批人：' + names + '。',
  approvalAssignmentsCondition: labels => `以下工作角色可以审批：${labels}。`,
  approvalDepartmentLabel: '部门', approvalIdentityLabel: '身份类别', approvalWorkGroupLabel: '职能组',
  approvalAllDepartments: '不限部门', approvalAllIdentities: '不限身份类别', approvalAllWorkGroups: '不限职能组',
  approvalOwnDepartment: '与提交申请时的部门相同', approvalOwnIdentity: '与提交申请时的身份类别相同', approvalOwnWorkGroup: '与提交申请时的职能组相同',
  approvalSpecifiedValues: names => '指定：' + names,
  approvalConditionIncomplete: '本组部分条件未能读取，暂时无法完整显示审批范围。',
  approvalDimensionUnavailable: '此项条件暂未确认',
  approverRangeUnavailable: '暂时无法确认审批人范围',
  allIdentityApprovers: identity => `本组织内，身份类别为「${identity}」的工作角色可以审批。`,
  sameDepartmentApprovers: identity => `与提交申请时的部门相同且身份类别为「${identity}」的工作角色可以审批。`,
  sameWorkGroupApprovers: identity => `与提交申请时的职能组相同且身份类别为「${identity}」的工作角色可以审批。`,
  departmentApprovers: (department,identity) => `「${department}」内，身份类别为「${identity}」的工作角色可以审批。`,
  workGroupApprovers: (department,group,identity) => `在「${department}」的「${group}」内，身份类别为「${identity}」的工作角色可以审批。`
});

export default sharedModule;
