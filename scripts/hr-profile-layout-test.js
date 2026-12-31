const assert = require('assert');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');

function hydrateLocale(source, locale, variableName) {
  return Object.entries(locale).reduce((result, entry) => {
    const pattern = new RegExp(`\\b${variableName}\\.${entry[0]}\\b`, 'g');
    return result.replace(pattern, String(entry[1]));
  }, source);
}

const homeCopy = require('../miniprogram/locales/zh-CN/home').text;
const adminCopy = require('../miniprogram/locales/zh-CN/generated/subpackages/scoring/pages/admin/admin');
const homeWxml = hydrateLocale(
  fs.readFileSync(path.join(root, 'miniprogram/subpackages/workspace/pages/home/home.wxml'), 'utf8'),
  homeCopy,
  'copy'
);
const homeWxss = fs.readFileSync(path.join(root, 'miniprogram/subpackages/main/styles/home.wxss'), 'utf8');
const profilePageWxss = fs.readFileSync(path.join(root, 'miniprogram/subpackages/workspace/pages/home/home.wxss'), 'utf8');
const retryStyle = profilePageWxss.match(/\.profile-load-error \.profile-retry-btn\s*\{([^}]+)\}/);
assert(retryStyle && /flex:\s*none;/.test(retryStyle[1]) && /height:\s*auto;/.test(retryStyle[1])
    && ['width', 'min-width', 'max-width'].every((property) => retryStyle[1].includes(property + ': 100%;')),
  '纵向错误卡内的重试按钮必须解除双列 flex-basis，并遵循全宽自然高度契约');
const adminWxmlSource = require('./lib/miniprogramSource').readMarkup(
  path.join(root, 'miniprogram/subpackages/workspace/pages/admin/admin.wxml')
);
const adminWxml = hydrateLocale(
  adminWxmlSource,
  adminCopy,
  'localeCopy'
);
const hrDirectoryControlsWxml = hydrateLocale(
  fs.readFileSync(path.join(root, 'miniprogram/subpackages/scoring/pages/admin/components/hrDirectoryControls/hrDirectoryControls.wxml'), 'utf8'),
  adminCopy,
  'localeCopy'
);
const adminWxss = fs.readFileSync(path.join(root, 'miniprogram/subpackages/scoring/pages/admin/adminWorkbenchStyles.wxss'), 'utf8');
// 用真实条件比较整张卡片和操作行，避免只读成员目录多出一行空标题。
const { walkElements } = require('./lib/wxmlElements');
const vm = require('node:vm');
let hrToolbar, hrControls;
walkElements(adminWxmlSource, (node, parents) => {
  if (node.attrs.bindtap === 'startCreateHr') {
    hrToolbar = parents[parents.length - 1];
    hrControls = parents[parents.length - 2];
  }
});
const shows = (node, data) => !node.attrs['wx:if'] || Boolean(vm.runInNewContext(node.attrs['wx:if'].slice(2, -2), data));
for (const [activeTab, hrInfoMode, modes, canManageHrPeople, canImportHr, card, actions] of [
  ['hrInfo', 'profiles', 1, false, false, false, false],
  ['hrInfo', 'profiles', 1, true, false, true, true],
  ['hrInfo', 'profiles', 1, false, true, true, true],
  ['hrInfo', 'profiles', 2, false, false, true, false],
  ['hrInfo', 'directory', 2, true, true, true, false],
  ['hrInfo', 'policy', 1, false, false, false, false],
  ['hrTemplates', 'profiles', 2, true, true, false, false]
]) {
  const data = { activeTab, hrInfoMode, hrInfoModes: Array(modes), canManageHrPeople, canImportHr };
  assert.strictEqual(shows(hrControls, data), card, '仅有可切换页面或实际操作时才显示人事控制卡');
  assert.strictEqual(card && shows(hrToolbar, data), actions, '没有可用按钮时不留空操作行');
}
const identities = fs.readFileSync(path.join(root,
  'miniprogram/subpackages/scoring/pages/admin/components/identityManager/identityManager.wxml'), 'utf8');
let identityControls;
walkElements(identities, (node, parents) => {
  if (node.classes.includes('ui-list-filter')) identityControls = parents[parents.length - 1];
});
assert(!shows(identityControls, { identityRelationEnabled: false }));
assert(shows(identityControls, { identityRelationEnabled: true }));
assert(adminWxmlSource.includes('class="hr-member-header-name" wx:if="{{detailHrValues._name}}">·{{detailHrValues._name}}</text>')
    && adminWxmlSource.includes('value="{{detailHrValues._name}}"')
    && adminWxmlSource.includes('class="auth-recovery-person">{{authMemberConfirmName}}</view>'),
  '成员详情标题的姓名独立显示，保留正文姓名和确认弹窗的完整对象名称');
assert(/@media\s*\(max-width: 519px\) and \(max-height: 640px\)\s*\{\s*\.ui-portal-surface--typing \.hr-person-editor-shell \.hr-member-header-name\s*\{\s*display:\s*none;/.test(adminWxss)
    && /\.hr-person-editor-shell > \.ui-dialog-header \.modal-close\s*\{[^}]*flex:\s*none;[^}]*white-space:\s*nowrap;/.test(adminWxss)
    && /\.hr-person-editor-shell > \.ui-dialog-header \.modal-close\s*\{[^}]*min-height:\s*var\(--ui-compact-height\)/.test(adminWxss),
  '小屏键盘弹出时只收起标题中的姓名，关闭键不得收缩换行或失去最小高度');
assert(adminWxmlSource.includes('class="scroll-tail-space hr-detail-scroll-tail"')
    && /\.ui-portal-surface--typing \.hr-person-editor-shell \.hr-detail-scroll-tail\s*\{\s*display:\s*none;/.test(adminWxss)
    && /\.ui-portal-surface--typing \.hr-person-editor-shell \.organization-identity-card:last-child,\s*\.ui-portal-surface--typing \.hr-person-editor-shell \.assignment-card:last-child\s*\{\s*padding-bottom:\s*2px;/.test(adminWxss),
  '输入时收起成员详情的尾部空白，最后一岗的操作按钮在滚到底后应保持完整');
// 模板编辑器已拆成独立组件，编辑器的操作组规则在组件 WXSS 里维护。
const templateEditorWxss = fs.readFileSync(path.join(root,
  'miniprogram/subpackages/scoring/pages/admin/components/hrTemplateEditor/hrTemplateEditor.wxss'), 'utf8');
// 人事模板三个操作不能继承双列按钮 flex-basis 或恢复 Pad 固定行高。
const templateActionRules = Array.from(templateEditorWxss.matchAll(/\.hr-template-editor-actions\s*\{([^}]+)\}/g));
assert.strictEqual(templateActionRules.length, 2, '人事模板操作组应仅有手机基础规则和 Pad 覆盖');
assert(/display:\s*grid;/.test(templateActionRules[0][1])
    && /grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\);/.test(templateActionRules[0][1]),
  '手机人事模板操作组必须为两列网格');
assert(/grid-template-columns:\s*repeat\(3,\s*minmax\(0,\s*1fr\)\);/.test(templateActionRules[1][1]),
  'Pad 人事模板操作组必须为三列网格');
const templatePadContext = templateEditorWxss.slice(
  templateEditorWxss.lastIndexOf('@media', templateActionRules[1].index), templateActionRules[1].index);
assert(/^@media\s*\(min-width:\s*520px\)\s*\{/.test(templatePadContext),
  '三列操作覆盖必须从 Pad 竖屏断点开始，并继续适用于横屏');
assert(templateActionRules.every(rule => /gap:\s*var\(--ui-action-gap\);/.test(rule[1])),
  '三个操作的间距必须统一采用操作组令牌');
const templateSaveRules = Array.from(templateEditorWxss.matchAll(/\.hr-template-editor-save\s*\{([^}]+)\}/g));
assert.strictEqual(templateSaveRules.length, 2);
assert(/grid-column:\s*1\s*\/\s*-1;/.test(templateSaveRules[0][1])
    && /grid-column:\s*auto;/.test(templateSaveRules[1][1]),
  '保存按钮手机跨整行，Pad 必须恢复单列');
const fieldOrderRow = templateEditorWxss.match(/\.hr-template-field-toggle-row\s*\{([^}]+)\}/);
assert(fieldOrderRow && /display:\s*grid;/.test(fieldOrderRow[1])
  && /grid-template-columns:\s*var\(--ui-compact-height\) repeat\(2, minmax\(0, 1fr\)\) minmax\(0, 1\.6fr\);/.test(fieldOrderRow[1]),
'资料项的拖动柄、上移、下移和编辑应各占一列');
const fieldOrderButton = templateEditorWxss.match(/\.hr-template-field-toggle-row\s*>\s*\.secondary-btn\s*\{([^}]+)\}/);
assert(fieldOrderButton && /(?:^|;)\s*width:\s*100%;/.test(fieldOrderButton[1])
  && /min-width:\s*0;/.test(fieldOrderButton[1]) && /margin:\s*0;/.test(fieldOrderButton[1]),
'移动和编辑按钮应遵守所在列宽，避免微信原生按钮默认宽度另起一行');
const insertMark = templateEditorWxss.match(/\.hr-template-option-row\s*>\s*\.hr-field-insert-line\s*\{([^}]+)\}/);
assert(/\.hr-template-option-row\s*\{[^}]*position:\s*relative;/.test(templateEditorWxss)
  && insertMark && /position:\s*absolute;/.test(insertMark[1])
  && /left:\s*0;/.test(insertMark[1]) && /right:\s*0;/.test(insertMark[1]),
'拖动选项的插入线需要铺满目标行，不能被横向排列挤到零宽度');
const templateButtonRule = templateEditorWxss.match(
  /\.hr-template-editor\s+\.hr-template-editor-actions\s*>\s*\.hr-template-editor-btn\s*\{([^}]+)\}/);
assert(templateButtonRule, '按钮必须使用编辑器内的高优先级直接子级规则');
const templateButtonStyle = templateButtonRule[1];
for (const declaration of [
  /display:\s*flex;/, /align-items:\s*center;/, /justify-content:\s*center;/,
  /flex:\s*none;/, /box-sizing:\s*border-box;/, /(?:^|;)\s*width:\s*100%;/,
  /min-width:\s*0\s*!important;/, /max-width:\s*100%\s*!important;/,
  /min-height:\s*var\(--ui-control-height\)\s*!important;/,
  /(?:^|;)\s*height:\s*auto\s*!important;/,
  /padding:\s*var\(--ui-control-padding-y\)\s+var\(--ui-control-padding-x\)\s*!important;/,
  /line-height:\s*var\(--ui-leading-control\)\s*!important;/,
  /white-space:\s*normal\s*!important;/, /overflow-wrap:\s*anywhere;/
]) assert(declaration.test(templateButtonStyle), '人事模板按钮缺少完整显示声明：' + declaration);
for (const wxss of [adminWxss, templateEditorWxss]) {
  for (const rule of wxss.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!/\.hr-template-editor-btn\b/.test(rule[1]) || /::/.test(rule[1])) continue;
    assert(!/(?:^|;)\s*(?:height|line-height):\s*\d+(?:\.\d+)?(?:r?px)\b/.test(rule[2])
        && !/white-space:\s*nowrap|text-overflow:\s*ellipsis|-webkit-line-clamp:/.test(rule[2]),
      '任何断点均不得恢复人事模板按钮固定高度、固定行高或截断：' + rule[1].trim());
  }
}
const templateEditorWxmlSource = fs.readFileSync(path.join(root,
  'miniprogram/subpackages/scoring/pages/admin/components/hrTemplateEditor/hrTemplateEditor.wxml'), 'utf8');
for (const action of ['onAddField', 'onImportFields', 'onSave']) {
  assert(new RegExp('class="[^"]*hr-template-editor-btn[^"\\n]*"[^\\n]*bindtap="' + action + '"').test(templateEditorWxmlSource),
    '三个真实按钮均必须接入模板操作控件规则：' + action);
}
const optionsTextareaTag = templateEditorWxmlSource.match(/hr-template-options-textarea[^>]*/);
assert(optionsTextareaTag && !/auto-height/.test(optionsTextareaTag[0]),
  '选项框不能再依赖 auto-height，高度必须由行数控制');
assert(optionsTextareaTag && /--hr-option-rows: \{\{item\.optionsRows\}\}/.test(optionsTextareaTag[0]),
  '选项框必须把行数传进样式变量');
// 带占位符的文案必须先用 format 填好再渲染：把 pattern 直接写进 WXML 会显示成「共 {0} 项」。
const templateSaveCopy = require('../miniprogram/locales/zh-CN/hrTemplateSave');
const placeholderKeys = (locale) => Object.keys(locale).filter((key) =>
  typeof locale[key] === 'string' && /\{\d+\}/.test(locale[key]));
[
  { source: templateEditorWxmlSource, variable: 'localeCopy', locale: adminCopy, label: '编辑器 WXML' },
  { source: templateEditorWxmlSource, variable: 'hrTemplateCopy', locale: templateSaveCopy, label: '编辑器 WXML' },
  { source: adminWxmlSource, variable: 'localeCopy', locale: adminCopy, label: '页面 WXML' },
  { source: adminWxmlSource, variable: 'hrTemplateCopy', locale: templateSaveCopy, label: '页面 WXML' }
].forEach((item) => {
  placeholderKeys(item.locale).forEach((key) => {
    assert(!new RegExp('\\b' + item.variable + '\\.' + key + '\\b').test(item.source),
      item.label + ' 直接渲染了带占位符的文案：' + item.variable + '.' + key);
  });
});
const hrInfoBehavior = fs.readFileSync(path.join(root, 'miniprogram/subpackages/scoring/pages/admin/modules/hrInfoBehavior.js'), 'utf8');
// 选项框：全局 .field-textarea 在 Pad 档有 height:auto !important，组件里必须用三级类
// 选择器 + !important 按行数精确设高，并且不能再依赖 auto-height，否则又会塌成一行。
const optionsHeightRule = templateEditorWxss.match(
  /(?:\.hr-[a-z-]+\s+){2}\.hr-template-options-textarea\s*\{([^}]+)\}/);
assert(optionsHeightRule, '选项框高度必须用至少三级类选择器定义');
assert(/height:\s*calc\(var\(--hr-option-rows/.test(optionsHeightRule[1]) && /!important/.test(optionsHeightRule[1]),
  '选项框高度必须按行数计算并带 !important，避免被全局规则压回一行');
assert(/\.hr-template-description-textarea\s*\{[^}]*min-height:[^}]*!important/.test(templateEditorWxss),
  '模板说明同样要有最小行数兜底');
// 编辑器组件的三个操作必须由页面接收并落到原有方法上。
for (const wiring of [
  /case 'add-field': return this\.addHrProfileField\(\)/,
  /case 'import-fields': return this\.importTableFields\(\)/,
  /case 'save': return this\.saveHrProfileTemplate\(\)/
]) {
  assert(wiring.test(hrInfoBehavior), '编辑器操作必须接回页面方法：' + wiring);
}
const authPersonnelBehavior = fs.readFileSync(path.join(root, 'miniprogram/subpackages/scoring/pages/admin/modules/authPersonnelBehavior.js'), 'utf8');
const authManagementJs = fs.readFileSync(path.join(root, 'miniprogram/subpackages/org/pages/authManagement/authManagement.js'), 'utf8');
const accountSecurityJs = fs.readFileSync(path.join(root, 'miniprogram/subpackages/org/pages/accountSecurity/accountSecurity.js'), 'utf8');
const identityModel = fs.readFileSync(path.join(root, 'server/src/core/models/unifiedIdentity.js'), 'utf8');
const hrProfileRoute = fs.readFileSync(path.join(root, 'server/src/core/routes/hrProfile.js'), 'utf8');
const portalJs = fs.readFileSync(path.join(root, 'miniprogram/subpackages/main/pages/portal/portal.js'), 'utf8');

assert(
  /\.field-grid\s*\{[\s\S]*?display:\s*grid;[\s\S]*?repeat\(2,\s*minmax\(0,\s*1fr\)\)/.test(homeWxss),
  '普通用户人事信息必须在所有设备使用稳定的两列网格'
);
assert(
  /class="info-block info-block-wide" wx:if="\{\{user\.workGroup\}\}"/.test(homeWxml),
  '未设置工作分工时必须隐藏整行'
);
assert(!/user\.workGroup\s*\|\|\s*['"]未设置['"]/.test(homeWxml), '不得恢复工作分工占位卡');
assert(
  homeWxml.includes('<view class="info-label">{{' + homeCopy.workDivision + '}}</view>') && homeCopy.workDivision === '职能组',
  '普通用户人事信息必须显示完整字段名称'
);
assert(/class="hr-member-person"/.test(adminWxml), '成员姓名和学号必须使用稳定的个人信息区');
assert(
  !/hr-member-fact-label/.test(adminWxml),
  '管理端成员卡不得展示属于岗位的部门、身份或工作分工'
);
assert(
  /class="assignment-fact"[\s\S]*?所属部门[\s\S]*?class="assignment-fact"[\s\S]*?身份类别[\s\S]*?职能组/.test(adminWxml),
  '部门、身份和工作分工必须在岗位详情中分别展示'
);
assert(
  /class="[^"]*modal-body[^"]*detail-body[^"]*ui-dialog-body[^"]*ui-dialog-content[^"]*ui-dialog-content--stack[^"]*ui-dialog-scroll--fill[^"]*"[\s\S]*?scroll-into-view="\{\{detailScrollTarget\}\}"/.test(adminWxml),
  '岗位和补充资料编辑必须位于可滚动详情视口中'
);
assert(
  /class="modal-card hr-person-editor-shell ui-dialog-shell ui-dialog-shell--complex ui-dialog-shell--grid"/.test(adminWxml),
  '人事详情外壳必须使用三段网格契约，正文才能拿到确定高度并真正可滚动'
);
assert(
  !/ui-dialog-scroll--pane[^"]*"[\s\S]{0,200}?detailScrollTarget/.test(adminWxml),
  '人事详情外层正文不得再退回没有高度契约的 --pane 变体'
);
assert(
  !/主要岗位|设为主要岗位|isPrimary/.test(adminWxml),
  '人事界面不得保留主要岗位概念'
);
assert(
  /function buildHrProfileRenderState\([\s\S]*?source\.slice\(0, normalizedVisibleCount\)\.map\(toHrProfileListRow\)/.test(hrInfoBehavior)
    && /this\._hrProfileRawRows/.test(hrInfoBehavior)
    && /this\._hrProfileFilteredRows/.test(hrInfoBehavior)
    && (hrInfoBehavior.match(/buildHrProfileRenderState\(synchronizedRows, complete\)/g) || []).length === 2
    && /hrDirectoryBoard: complete \? buildHrDirectoryBoard\(source\) : null/.test(hrInfoBehavior),
  '人事列表必须只向视图传递摘要字段，完整补充资料应留在逻辑层供筛选和导出'
);
const createMemberForm = adminWxml.match(/<view class="edit-box" wx:if="\{\{activeTab === 'hrInfo'[\s\S]*?<\/view>\s*<view class="hr-template-workspace"/);
assert(createMemberForm, '应保留新增成员表单');
assert(!/所属部门|工作分工（职能组）/.test(createMemberForm[0]), '新增成员表单只能填写人员基础信息');
assert(/保存并继续填写资料/.test(createMemberForm[0]), '新增成员后应继续进入详情完善岗位和补充资料');

assert(/activeTab === 'hrInfo' && hrInfoMode === 'profiles'/.test(adminWxml)
    && /bindissueverification="issueSelectedHrVerificationCodes"/.test(adminWxml)
    && /bindrevokeverification="revokeSelectedHrVerificationCodes"/.test(adminWxml)
    && /bindissuerecovery="issueSelectedHrRecoveryCodes"/.test(adminWxml)
    && /bindrevokerecovery="revokeSelectedHrRecoveryCodes"/.test(adminWxml)
    && /disabled="\{\{governanceUnavailable \|\| authActionLoadingKey/.test(hrDirectoryControlsWxml),
  '人员认证和账号恢复的批量操作必须常驻成员资料工具区，并在不可用时原生禁用');
const memberCard = adminWxml.match(/<view class="hr-member-card[\s\S]*?<\/view>\s*<view class="empty-inline"/);
assert(memberCard, '应保留成员资料卡片');
assert(/accountStateText/.test(memberCard[0]), '成员外卡只需展示合并账号状态');
assert(/item\.canEditMember && canBrowseHrInfo && canManageHrPeople \? localeCopy\.copy_00cb20b85e : localeCopy\.hrViewDetail/.test(adminWxmlSource)
    && /canEditMember: item\.membershipStatus === 'active' \|\| \(!item\.membershipStatus && item\.canManagePeople === true\)/.test(hrInfoBehavior),
  '已离开成员和状态未知且未获编辑授权的成员只能显示“查看”，不得暗示仍可编辑');
assert(!/冻结账号|解绑微信|生成认证码|生成恢复码/.test(memberCard[0]),
  '单人账号操作不得暴露在成员外卡');
assert(/governance\.membershipStatus !== 'left'/.test(hrInfoBehavior),
  '已离开成员详情不得请求仅面向在职成员的账号治理接口');
const detailAccountSection = adminWxml.match(/<view class="detail-section hr-account-detail-section[\s\S]*?<view class="identity-overview-section/);
assert(detailAccountSection, '成员详情必须包含账号与认证分区');
assert(!/>当前状态</.test(detailAccountSection[0])
    && !/>微信绑定</.test(detailAccountSection[0])
    && !/>恢复方式</.test(detailAccountSection[0]),
  '成员详情不得用字段卡重复展示顶部账号状态，也不得创造微信绑定或恢复方式重复字段');
assert(/issueHrMemberVerificationCode/.test(detailAccountSection[0])
    && /issueHrMemberRecoveryCode/.test(detailAccountSection[0])
    && /requestAuthAccountFreeze/.test(detailAccountSection[0])
    && /requestHrWechatUnbind/.test(detailAccountSection[0]),
  '单人认证、恢复、冻结和解绑必须位于成员详情');
assert(/hrInfoMode === 'policy'/.test(adminWxml) && /认证设置/.test(adminWxml)
    && !/hrInfoMode === 'auth'/.test(adminWxml)
    && !/activeAuthPersonnelTab/.test(adminWxml),
  '认证设置可以独立显示，但不得保留重复的认证人员目录模式');
assert(/loadHrGovernanceRows/.test(authPersonnelBehavior)
    && /selectedHrMemberIds/.test(authPersonnelBehavior)
    && /patchHrGovernance/.test(authPersonnelBehavior),
  '成员资料必须直接合并账号治理数据并支持局部状态更新');
const directoryControlsWxss = fs.readFileSync(path.join(root,
  'miniprogram/subpackages/scoring/pages/admin/components/hrDirectoryControls/hrDirectoryControls.wxss'), 'utf8');
assert(/\.hr-member-tools-actions\s*\{[\s\S]*?display:\s*grid;[\s\S]*?repeat\(2,\s*minmax\(0,\s*1fr\)\)/.test(directoryControlsWxss)
    && /@media\s*\(min-width:\s*520px\)[\s\S]*?\.hr-member-tools-actions\s*\{[\s\S]*?repeat\(4,\s*minmax\(0,\s*1fr\)\)/.test(directoryControlsWxss),
  '成员批量工具必须在手机双列、Pad 四列并排，不能退化为每个按钮独占一行');
assert(/\.status-chip\s*\{[\s\S]*?border-radius:\s*18rpx;/.test(adminWxss),
  '成员状态标签必须保留柔和圆角，不能退化成方形');
assert(!/操作记录|安全审计/.test(adminWxml), '管理员页面不得向用户展示内部操作记录');
assert(!/label:\s*['"]身份认证['"]|label:\s*['"]账号安全['"]/.test(portalJs),
  '应用服务不得继续展示独立身份认证或账号安全入口');
assert(/id="account-and-login"/.test(homeWxml) && /账号与登录/.test(homeWxml),
  '普通用户账号设置必须并入人事信息');
assert(/tab=hrInfo/.test(authManagementJs), '旧认证管理地址必须重定向到成员资料');
assert(/subApp=hr&section=account/.test(accountSecurityJs), '旧账号安全地址必须重定向到普通用户人事信息');
assert(/const DIRECTORY_LIMIT = 2000/.test(authPersonnelBehavior)
    && /const MAX_AUTH_DIRECTORY_LIMIT = 2000/.test(identityModel),
  '账号与认证目录必须一次加载完整人员范围，不得沿用 100/200 条截断');
assert(/runBatchedAuthAction/.test(authPersonnelBehavior)
    && /batchSize: 50/.test(authPersonnelBehavior)
    && /batchSize: 100/.test(authPersonnelBehavior),
  '全选批量操作必须按服务端安全批次处理全部选中人员');
const freezeMethod = authPersonnelBehavior.match(/async toggleAuthAccountFrozen\(e\)\s*\{[\s\S]*?\r?\n\s*\},\r?\n\r?\n\s*async issueSelectedRecoveryCodes/);
assert(freezeMethod, '应保留账号冻结操作');
assert(!/loadAuthPersonnel|loadAuthAccounts|loadActiveTab/.test(freezeMethod[0]),
  '冻结账号只能局部更新当前人员，不得重新加载整个认证页面');
assert(!/unifiedIdentityModel\.resolvePersonByLegacyHrId/.test(hrProfileRoute),
  '历史人事 ID 不得调用未导出的统一身份方法');
assert(!/resolvePersonByLegacyHrId/.test(hrProfileRoute)
    || /personIdentityOverviewModel\.resolvePersonByLegacyHrId/.test(hrProfileRoute),
  '确需解析历史人事 ID 时必须由人员身份概览模型提供');

// 成员详情补充资料的选项题打开时必须停在当前值，而不是每次都回到第一项。
assert(/<picker[^>]*range="\{\{item\.options\}\}"[^>]*value="\{\{detailFieldValues\[item\.id\]\}\}"[^>]*>/.test(adminWxml),
  '成员详情序列字段必须按当前值初始化 picker');
assert(/<picker[^>]*mode="date"[^>]*value="\{\{detailFieldDates\[item\.id\]\}\}"[^>]*>/.test(adminWxml),
  '成员详情日期字段必须绑定 detailFieldDates，否则打开会回到今天');
assert(/detailFieldDates\[field\.id\] = toDatePickerValue\(vals\[field\.id\]\)/.test(hrInfoBehavior),
  '日期字段必须把工作区文本值转成原生 picker 需要的 YYYY-MM-DD');
const hrProfileDateUtil = fs.readFileSync(path.join(root, 'miniprogram/utils/hrProfileDate.js'), 'utf8');
const hrProfileDateRules = fs.readFileSync(path.join(root, 'shared/hrProfileDate.js'), 'utf8');
assert(/createHrProfileDate\(getSystemTimezoneConfig\)/.test(hrProfileDateUtil)
  && /function formatDateTextOnly/.test(hrProfileDateRules) && /function toDatePickerValue/.test(hrProfileDateRules),
  '日期展示与 picker 取值必须由共享的 hrProfileDate 工具提供');
assert(!/DATE_MONTH_NAMES/.test(hrInfoBehavior),
  '日期解析实现必须收敛到共享工具，不得在页面内重复实现');
// 普通用户端本人资料：日期展示精简为 2004.08.31，提交与 picker 仍用 YYYY-MM-DD。
const homeJs = fs.readFileSync(path.join(root, 'miniprogram/subpackages/workspace/pages/home/home.js'), 'utf8');
assert(/displayValue: field\.type === 'date' \? formatDateTextOnly\(rawValue\) : rawValue/.test(homeJs),
  '本人资料日期字段必须保留 YYYY-MM-DD 提交值并单独提供精简展示值');
const homeWxmlSource = fs.readFileSync(path.join(root, 'miniprogram/subpackages/workspace/pages/home/home.wxml'), 'utf8');
assert(/<view class="picker-value">\{\{item\.displayValue \|\| copy\.selectDate\}\}<\/view>/.test(homeWxmlSource),
  '本人资料日期控件展示必须使用精简格式');

// 滚动分页契约：scroll-view 只有拿到确定高度才会真正滚动。人事成员目录随页面
// 铺开后，唯一可达的加载入口就是页面级触底，因此三件事必须同时成立。
const adminJson = JSON.parse(fs.readFileSync(
  path.join(root, 'miniprogram/subpackages/workspace/pages/admin/admin.json'),
  'utf8'
));
assert(Number(adminJson.onReachBottomDistance) > 0,
  '人事成员目录依赖页面级触底加载，管理端必须设置 onReachBottomDistance');
// 触底加载必须挂在页面对象上（不放在 Behavior 里），避免真机对 Behavior 页面
// 生命周期方法的处理差异影响管理端。
const adminJsSource = fs.readFileSync(
  path.join(root, 'miniprogram/subpackages/workspace/pages/admin/admin.js'),
  'utf8'
);
assert(/onReachBottom\(\)\s*\{\s*this\.workbenchReachBottom\(\);\s*\}/.test(adminJsSource), 'Page必须显式注册触底并桥接共享工作台');
const adminBehaviorSource = fs.readFileSync(path.join(root, 'miniprogram/subpackages/scoring/pages/admin/adminWorkbenchBehavior.js'), 'utf8');
const hrReachBottom = adminBehaviorSource.match(/workbenchReachBottom\(\)\s*\{[\s\S]*?\n {2}\},/);
assert(hrReachBottom
    && /activeTab !== 'hrInfo'/.test(hrReachBottom[0])
    && /hrInfoMode !== 'profiles'/.test(hrReachBottom[0])
    && /loadMoreHrProfileRows\(\)/.test(hrReachBottom[0]),
  '管理端页面对象必须注册页面级触底，并只对人事成员目录分派 loadMoreHrProfileRows');
assert(!/onReachBottom\(\)\s*\{[\s\S]{0,400}?loadMoreHrProfileRows/.test(hrInfoBehavior),
  '触底加载不得定义在 Behavior 里，必须由页面对象统一注册');

function walkMiniProgram(dir, suffix, output = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkMiniProgram(full, suffix, output);
    else if (entry.name.endsWith(suffix)) output.push(full);
  }
  return output;
}


// 仅列表自身的高度或上限可约束滚动。子项高度和最小高度都不能代替列表上限。
function classHasBoundedHeight(wxssSource, className) {
  const blocks = Array.from(wxssSource.matchAll(new RegExp('\\.' + className + '(?![\\w-])[^\\s,{}]*\\s*(?:,[^{}]*)?\\{([^}]*)\\}', 'g')));
  return blocks.some((block) => Array.from(block[1].matchAll(/(?:^|[;\s])(height|max-height)\s*:\s*([^;]+)/g))
    .some((declaration) => {
      const value = declaration[2].trim().replace(/!important$/i, '').trim();
      return value && value !== 'none' && value !== 'auto' && value !== '0';
    }));
}

assert(!classHasBoundedHeight('.outer { min-height: 100px; } .outer .row { height: 56px; }', 'outer'));
assert(classHasBoundedHeight('.dialog .outer { height: auto; max-height: min(56vh, 180px); }', 'outer'));
const miniProgramRoot = path.join(root, 'miniprogram');
const allMiniJs = walkMiniProgram(miniProgramRoot, '.js')
  .map((file) => fs.readFileSync(file, 'utf8'))
  .join('\n');
const { styleReferences } = require('./miniprogram-static-assets');
const hostsByTemplate = new Map();
const scrollLowerPages = [];
for (const wxmlFile of walkMiniProgram(miniProgramRoot, '.wxml')) {
  walkElements(fs.readFileSync(wxmlFile, 'utf8'), ({ name, attrs, classes }) => {
    if (name === 'include' && attrs.src) {
      const target = path.resolve(path.dirname(wxmlFile), attrs.src);
      if (!hostsByTemplate.has(target)) hostsByTemplate.set(target, []);
      hostsByTemplate.get(target).push(wxmlFile);
    }
    if (name === 'scroll-view' && attrs.bindscrolltolower) {
      scrollLowerPages.push({
        file: path.relative(root, wxmlFile).replace(/\\/g, '/'),
        handler: attrs.bindscrolltolower,
        classNames: classes.filter(value => /^[\w-]+$/.test(value)),
        pageDir: path.dirname(wxmlFile), wxmlFile
      });
    }
  });
}

function loadStyles(file, seen = new Set()) {
  if (seen.has(file)) return '';
  seen.add(file);
  const css = fs.readFileSync(file, 'utf8');
  return [css, ...styleReferences(css).map(ref =>
    loadStyles(path.resolve(path.dirname(file), ref.value), seen)
  )].join('\n');
}
assert(scrollLowerPages.length > 0, '应至少保留一个触底加载列表用于分页');
for (const entry of scrollLowerPages) {
  // 死绑定：处理器被删空或根本不存在，用户滑到底也不会有任何反应。
  const handlerPattern = new RegExp('(^|[^\\w.])' + entry.handler + '\\s*\\([^)]*\\)\\s*\\{\\s*(?://[^\\n]*\\n\\s*)*\\}');
  assert(!handlerPattern.test(allMiniJs),
    entry.file + ' 的 bindscrolltolower="' + entry.handler + '" 指向空处理器，必须删除绑定或恢复真实分页');
  assert(new RegExp('(^|[^\\w.])' + entry.handler + '\\s*\\(').test(allMiniJs),
    entry.file + ' 的 bindscrolltolower="' + entry.handler + '" 找不到处理器定义');
  // 可达性：容器没有确定高度时，页面必须补页面级触底，否则事件永远不触发。
  // 跨分包 include 的模板与样式分开生成，按宿主实引的样式检查。
  if (entry.file.includes('/main/templates/package-resources/')) {
    const hosts = hostsByTemplate.get(entry.wxmlFile);
    assert(hosts && hosts.length, entry.file + ' 未找到实际引用它的分包宿主');
    for (const host of hosts) {
      const file = host.slice(0, -5);
      const css = loadStyles(file + '.wxss');
      const bounded = entry.classNames.some(name => classHasBoundedHeight(css, name));
      assert(bounded || /onReachBottom\s*\(/.test(fs.readFileSync(file + '.js', 'utf8')),
        entry.file + ' 的触底列表在宿主 ' + host + ' 缺少可滚动的高度限制');
    }
    continue;
  }
  const stylePaths = walkMiniProgram(entry.pageDir, '.wxss');
  const dirWxss = stylePaths
    .map((file) => fs.readFileSync(file, 'utf8'))
    .join('\n');
  const dirJs = walkMiniProgram(entry.pageDir, '.js')
    .map((file) => fs.readFileSync(file, 'utf8'))
    .join('\n');
  const bounded = entry.classNames.some((className) => classHasBoundedHeight(dirWxss, className));
  assert(bounded || /onReachBottom\s*\(/.test(dirJs),
    entry.file + ' 的触底列表既没有确定高度容器，也没有注册 onReachBottom，滑动到底不会加载更多');
}

console.log('hr profile layout tests passed');
