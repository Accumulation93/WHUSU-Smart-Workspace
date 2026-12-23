// 由 scripts/sync-shared-modules.js 从唯一源生成，请勿直接修改；修改唯一源后重新运行 node scripts/sync-shared-modules.js --write
'use strict';

// 独立定稿：docs/copy/request-feedback-editorial-20261103.md。
const sharedModule = Object.freeze({
  networkUnavailable: '网络连接失败，请检查网络后重试',
  readTimeout: '加载超时，请重试',
  readFailed: '暂时无法加载，请稍后重试',
  sessionExpired: '登录已失效，请重新登录',
  loginRequired: '请先登录后再操作',
  forbidden: '当前工作角色没有这项操作权限',
  roleUnavailable: '当前工作角色已不可用，请重新选择工作角色。',
  organizationUnavailable: '当前无法访问这个组织，请重新选择组织。',
  resourceUnavailable: '这项内容已不存在或无法访问，请返回列表刷新。',
  conflict: '内容已被更新，请刷新后核对，再重新保存。',
  referenceChanged: '所选内容已发生变化，请重新选择后再提交。',
  invalidInput: '填写内容不符合要求，请检查后再提交。',
  busy: '服务暂时繁忙，请稍后重试',
  rateLimited: '操作过于频繁，请稍后重试',
  retryAfterSeconds: seconds => `操作过于频繁，请在 ${seconds} 秒后重试。`,
  cancelled: '已取消',
  incompleteTitle: '操作未完成',
  unknownTitle: '操作结果待确认',
  incompleteHelp: '未能完成这次操作。请稍后再试，若仍有问题，请联系管理员。',
  writeRejected: '本次操作未获通过，请核对页面内容；如仍无法完成，请联系管理员。',
  writeResultUnknown: '暂未确认操作结果，请先刷新查看，避免重复提交。',
  checkingWriteResult: '正在确认操作结果，请稍候',
  writeStillPending: '操作仍在处理中，请稍后查看结果',
  unsupportedResult: '暂时无法确认处理结果，请刷新查看；如仍有问题，请联系管理员。',
  outdatedClient: '当前版本不支持这项操作，请更新后重试。',
  partialRead: '部分内容未能加载，已显示可读取的内容，请重试。',
  copyFailed: '复制未完成，请重试',
  downloadFailed: '文件下载失败，请检查网络后重试',
  fileSaveFailed: '文件未能保存，请重新选择保存方式。',
  emptyResult: '暂无内容',
  retryAction: '重试',
  refreshAction: '刷新',
  loginAction: '去登录',
  chooseRoleAction: '选择工作角色'
});

export default sharedModule;
