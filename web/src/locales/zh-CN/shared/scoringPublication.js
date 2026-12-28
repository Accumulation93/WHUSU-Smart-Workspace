// 由 scripts/sync-shared-modules.js 从唯一源生成，请勿直接修改；修改唯一源后重新运行 node scripts/sync-shared-modules.js --write
'use strict';

const sharedModule = Object.freeze({
  notificationTitle: '考核结果已公示',
  notificationDescription: '「{0}」的考核结果已公示。',
  notPublished: '考核结果尚未公示',
  noViewPermission: '无权查看考核结果',
  ownScope: '仅查看本人考核结果',
  awardSelection: {
    savedCount: '已用 {saved} 个名额',
    savedOverCount: '超出 {extra} 个名额',
    selectMore: '请再选 {missing} 个工作角色。',
    selectFewer: '请取消选择 {extra} 个工作角色。',
    saveTooFew: '本组需选 {required} 个工作角色，请再选 {missing} 个。',
    saveTooMany: '本组需选 {required} 个工作角色，请取消选择 {extra} 个。',
    saveOverMaximum: '本组最多选 {required} 个工作角色，请取消选择 {extra} 个。',
    saveAlreadyAssigned: '所选成员中有人已在其他组，请取消重复选择。',
    saveCandidateChanged: '部分所选成员已不符合评优条件，请重新选择。',
    saveRulesChanged: '评优规则已更新，请重新加载名单后再选择。',
    savePublicationClosed: '这份评优名单已关闭，暂时无法修改。',
    saveNoPermission: '当前工作角色无权修改这份评优名单。请切换到有权限的工作角色或联系管理员。',
    saveSuccess: '评优名单已保存',
    saveFailed: '评优名单未能保存，请重试。',
    saveResultUnknown: '暂时无法确认评优名单是否已保存。请先重新加载名单，核对后再操作。',
    savedListDiffers: '重新加载的名单与本次选择不同，请核对后再保存。',
    savedNotRefreshed: '评优名单已保存，但列表未能刷新。请重新加载名单。'
  }
});

export default sharedModule;
