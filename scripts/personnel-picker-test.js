'use strict';

const assert = require('assert');
const model = require('../miniprogram/components/personnel-picker/personnelPickerModel');
const { groupWithDepartment } = require('../miniprogram/locales/zh-CN/personnelPicker');

const people = [{
  id: 'person-1',
  personId: 'person-1',
  name: '测试人员',
  studentId: '20260001',
  eligibleAssignments: [
    { assignmentId: 'a-1', assignmentLabel: '负责人 · 部门甲', departmentName: '部门甲', identityCategoryName: '负责人', workGroupName: '甲组' },
    { assignmentId: 'a-2', assignmentLabel: '成员 · 部门乙', departmentName: '部门乙', identityCategoryName: '成员', workGroupName: '乙组' }
  ]
}];

const assignments = model.normalizeOptions(people, 'assignment');
assert.deepStrictEqual(assignments.map(function(item) { return item.selectionKey; }), ['a-1', 'a-2']);
assert.strictEqual(model.filterOptions(assignments, { department: '部门甲', identity: '成员', workGroup: '', keyword: '' }).length, 0,
  '部门和身份必须命中同一岗位元组');
assert.strictEqual(model.filterOptions(assignments, { department: '部门甲', identity: '负责人', workGroup: '甲组', keyword: '测试' }).length, 1);
assert.deepStrictEqual(model.selectedKeys([{ assignmentId: 'a-1' }, 'a-1', { assignmentId: 'a-2' }], 'assignment'), ['a-1', 'a-2']);
assert.deepStrictEqual(model.toggleSelection([], 'a-1', false), ['a-1'], '单选应写入唯一草稿项');
assert.deepStrictEqual(model.toggleSelection(['a-1'], 'a-2', false), ['a-2'], '单选新项应替换旧草稿项');
assert.deepStrictEqual(model.toggleSelection(['a-1'], 'a-2', true), ['a-1', 'a-2'], '多选应追加草稿项');
assert.deepStrictEqual(model.toggleSelection(['a-1', 'a-2'], 'a-1', true), ['a-2'], '再次点击应取消单项');
assert.deepStrictEqual(model.toggleSelection(['a-1'], 'a-1', true), [], '取消最后一项后应允许确认空数组');
assert.strictEqual(
  model.selectionSummary(assignments, '已选 2 项'),
  '已选 2 项 · 测试人员 · 负责人 · 部门甲；测试人员 · 成员 · 部门乙',
  '岗位摘要必须同时展示人数、姓名和岗位'
);

const persons = model.normalizeOptions(people, 'person');
assert.strictEqual(persons.length, 1);
assert.strictEqual(persons[0].assignments.length, 2);
assert.strictEqual(model.filterOptions(persons, { department: '部门乙', identity: '成员', workGroup: '乙组', keyword: '' }).length, 1);

const componentSource = require('fs').readFileSync(require('path').join(__dirname, '../miniprogram/components/personnel-picker/personnel-picker.js'), 'utf8');
assert.match(componentSource, /draftKeys/, '组件必须在内部维护临时选择');
assert.match(componentSource, /triggerEvent\('confirm',[\s\S]*keys:/, '确认事件必须回传 keys 与 items');
assert.match(componentSource, /cancelSelection:[\s\S]*triggerEvent\('cancel'\)/, '取消弹窗不得写回页面值');

// 展开已选区只改变展示状态，不能隐式改写草稿或通知业务页面。
let definition;
require('vm').runInNewContext(componentSource, {
  require: function(id) {
    if (id.endsWith('/operationEvents')) return require('../miniprogram/utils/operationEvents');
    if (id.includes('personnelPickerModel')) return model;
    if (id.endsWith('/dialogFocus')) return require('../miniprogram/utils/dialogFocus');
    if (id.includes('identityNatureRelations')) return require('../miniprogram/locales/zh-CN/identityNatureRelations');
    if (id.includes('scoringExtension')) return require('../miniprogram/locales/zh-CN/scoringExtension');
    return require('../miniprogram/locales/zh-CN/personnelPicker');
  },
  Component: function(value) { definition = value; }
  ,setTimeout, clearTimeout
});
const events = [];
const instance = Object.assign({
  data: Object.assign({}, definition.data),
  properties: { value: ['a-1'], options: people, selectionLevel: 'assignment', multiple: true },
  setData: function(patch, callback) {
    for (const [key, value] of Object.entries(patch)) {
      const row = /^(filteredOptions|selectedItems)\[(\d+)\](\._selected)?$/.exec(key);
      if (row && row[3]) this.data[row[1]][Number(row[2])]._selected = value;
      else if (row) this.data[row[1]][Number(row[2])] = value;
      else this.data[key] = value;
    }
    if (callback) callback.call(this);
  },
  triggerEvent: function(name, payload) { events.push({ name, payload }); }
}, definition.methods);
instance._resetDraft();
assert.strictEqual(instance.data.selectedExpanded, false);
instance.toggleSelectedExpanded();
assert.strictEqual(instance.data.selectedExpanded, true);
assert.deepStrictEqual(Array.from(instance.data.draftKeys), ['a-1']);
instance.toggleOption({ currentTarget: { dataset: { key: 'a-1' } } });
assert.strictEqual(instance.data.selectedItems.length, 0, '展开列表中取消最后一项应更新摘要');
assert.strictEqual(events.length, 0, '展开与取消单项均不得通知业务保存');
instance.toggleOption({ currentTarget: { dataset: { key: 'a-1', current: true } } });
assert.deepEqual(Array.from(instance.data.draftKeys), [], '已选区的迟到移除事件不能重新选中');
instance.toggleOption({ currentTarget: { dataset: { key: 'removed' } } });
assert.deepEqual(Array.from(instance.data.draftKeys), [], '目录刷新后不能选中新失效的岗位');
instance.properties.confirmLoading = true;
instance.cancelSelection();
instance.toggleOption({ currentTarget: { dataset: { key: 'a-1' } } });
assert.deepEqual(Array.from(instance.data.draftKeys), []);
assert.equal(events.length, 0, '提交中不能取消或切换草稿');
instance.properties.confirmLoading = false;
instance._resetDraft();
assert.strictEqual(instance.data.selectedExpanded, false, '重开时恢复紧凑摘要');
assert.deepStrictEqual(Array.from(instance.data.draftKeys), ['a-1'], '未确认的取消不能覆盖外部值');


const markup = require('fs').readFileSync(require('path').join(__dirname, '../miniprogram/components/personnel-picker/personnel-picker.wxml'), 'utf8');
const pickerStyles = require('fs').readFileSync(require('path').join(__dirname, '../miniprogram/components/personnel-picker/personnel-picker.wxss'), 'utf8');
assert(markup.includes("objectMode ? 'personnel-picker-object-list'"), '对象列表须按实际模式为筛选和全选预留空间');
assert(pickerStyles.includes('calc(var(--ui-dialog-available) - var(--picker-list-reserve))'), '候选高度应受弹窗实际可用空间限制');
// 320 × 568 无键盘，18 字部门与其余 3 个标签占据约 139px，原上限 126px。
const portraitPeople = pickerStyles.split('@media (max-width: 519px) and (orientation: portrait) {')[1] || '';
const phonePersonFloor = portraitPeople.split('\n}')[0].match(/\.personnel-picker-option-list:not\(\.personnel-picker-object-list\)\s*\{\s*--picker-list-floor:\s*max\(296rpx, calc\(([\d.]+)px - var\(--kb-height, 0px\)\)\)/);
assert(phonePersonFloor && Number(phonePersonFloor[1]) >= 139.14 + 13.82 + 2,
  '窄屏未打开键盘时，人员候选末卡的姓名与多行标签须能同时显示');
// 微信开发者工具 390 × 844，单行部门筛选、折叠摘要时，内层最多可用 547.29 - 197.97 - 20.57 像素。
const reserve = pickerStyles.match(/\.personnel-picker-object-list\s*\{\s*--picker-list-reserve:\s*([\d.]+)rpx;/);
assert(reserve && Number(reserve[1]) > 0);
const visibleList = 666.6 - Number(reserve[1]) * 390 / 750;
assert(visibleList >= 2 * 71.08 && visibleList <= 547.29 - 197.97 - 20.57, '单部门候选至少露出两行，滚到底部时末组应完整可见');
// 矮横屏输入时保留标题、关闭和操作按钮，正文必须得到整行，长标题能独立横滑。
const appStyles = require('fs').readFileSync(require('path').join(__dirname, '../miniprogram/app.wxss'), 'utf8');
const typing = appStyles.split('@media (orientation: landscape) {').at(-1).split('\n}')[0];
const narrowTyping = appStyles.split('@media (orientation: landscape) and (max-width: 640px) {')[1].split('\n}')[0];
assert(markup.includes('aria-role="button" aria-label="{{localeCopy.close}}"'));
assert(markup.includes('<text class="personnel-picker-close-label" aria-hidden="{{true}}">{{localeCopy.close}}</text>'));
assert.match(typing, /\.personnel-picker-close\.popup-close\s*\{[^}]*min-height: max\(44px, var\(--ui-control-height\)\) !important;[^}]*justify-content: center !important;/);
assert.match(narrowTyping, /\.personnel-picker-close\.popup-close\s*\{[^}]*min-width: 44px;/);
assert.match(narrowTyping, /\.personnel-picker-close-label\s*\{[^}]*display: none;/);
assert.match(narrowTyping, /\.personnel-picker-close\.popup-close::after\s*\{[^}]*margin-left: 0;/);
assert.match(narrowTyping, /\.personnel-picker-footer\.ui-action-pair > button\s*\{[^}]*min-width: 60px;/);
assert(typing.includes('.personnel-picker-overlay.ui-overlay {') && typing.includes('--ui-dialog-edge: 0px;'),
  '短横屏输入时两类选择器保留键盘及导航避让，不再重复扣边距');
assert(typing.includes('var(--ui-dialog-available) - 2 * var(--ui-control-height)') &&
  typing.includes('border-top-width: 0;') && typing.includes('border-bottom-width: 0;'),
  '520×280 窗口扣除 48px 导航与 144px 键盘后，88px 须能完整容纳两行 44px 控件');
assert.match(typing, /\.ui-portal-surface--typing [^{]*\.personnel-picker-shell[^{]*\{[^}]*grid-template-rows: auto minmax\(0, 1fr\);/);
assert.match(typing, /\.personnel-picker-footer\s*\{[^}]*grid-row: 1;[^}]*grid-column: 2;[^}]*grid-auto-flow: column;/);
assert.match(typing, /\.personnel-picker-body\s*\{[^}]*grid-row: 2;[^}]*grid-column: 1 \/ -1;/);
assert.match(typing, /\.personnel-picker-title\s*\{[^}]*white-space: nowrap;/);
assert(markup.includes('class="personnel-picker-title-scroll ui-dialog-scroll--x"'));
assert.match(pickerStyles, /\.personnel-picker-title-scroll\.ui-dialog-scroll--x\s*\{[^}]*flex: 1 1 0%;[^}]*min-width: 0;/);
// 520×280 收键后，14 字标题换成两行会挤掉末卡。两列让放大后的部门标签不独占一行。
const compact = pickerStyles.split('@media (orientation: landscape) and (max-height: 360px) and (max-width: 640px),')[1] || '';
assert(compact.includes('(orientation: landscape) and (max-height: 300px) {'));
assert(compact.includes('--picker-panel-gap: var(--picker-body-gap);'));
assert.match(compact, /\.personnel-picker-title\s*\{[^}]*white-space:\s*nowrap/);
assert.match(compact, /\.object-picker-grid\s*\{[^}]*repeat\(2, minmax\(0, 1fr\)\)/);
assert.match(compact, /\.personnel-picker-card:last-child\s*\{[^}]*margin-bottom:\s*0/);
const shortPhone = pickerStyles.split('@media (max-width: 519px) and (max-height: 600px) {')[1] || '';
assert.match(shortPhone, /\.personnel-picker-list \.personnel-picker-card:not\(\.object-picker-card\):last-child\s*\{\s*margin-bottom:\s*max\(0px, calc\(var\(--ui-list-gap\) - var\(--kb-height, 0px\)\)\)/,
  '短屏输入时，人员末卡不应在滚动留白前再占一份卡间距');
assert(markup.includes("objectMode ? '' : 'personnel-picker-person-tail'"));
const shortTags = shortPhone.match(/\.personnel-picker-card:not\(\.object-picker-card\) \.ui-role-tag\s*\{([^}]+)\}/);
assert(shortTags && shortTags[1].includes('var(--kb-height, 0px)') && shortTags[1].includes('var(--ui-dialog-available)'),
  '短屏人员卡的标签留白须同时考虑键盘与弹窗实际可用高度');
assert(!/font-size|line-height|padding-top|padding-bottom/.test(shortTags[1]));
// 320 × 481、216px 键盘下，正文高 75.67px，末卡标签行宽 214.81px。
const compactInset = shortTags[1].match(/--picker-tag-inset:\s*min\(8px, max\(([\d.]+)px,/);
assert(compactInset && 15 * 12 + 4 * (2 + 2 * Number(compactInset[1])) + 3 * 2.56 <= 214.81,
  '四个短标签可同排时，不应因额外留白把姓名推到可视区之外');
for (const side of ['left', 'right']) assert(shortTags[1].includes('padding-' + side + ': var(--picker-tag-inset)'));
assert(!shortPhone.includes('> :first-child'), '微信样式编译器不接受该无类名的子选择器');
assert.match(shortPhone, /\.personnel-picker-selected-list \.personnel-picker-person-tail\s*\{\s*max-height:\s*max\(var\(--picker-inset\), calc\(28rpx - var\(--kb-height, 0px\)\)\)/,
  '短屏输入时，已选人员与候选人员应保留相同的尾部空间');
assert(!/selection-card-toggle|personnel-picker-avatar|studentId|_initial/.test(markup), '人员卡不得恢复独立勾选、姓氏头像或学号');
assert.strictEqual((markup.match(/catchtap="toggleOption"/g) || []).length, 2, '候选区与已选区均由整卡切换选择');
assert(assignments.every(item => !Object.hasOwnProperty.call(item, 'studentId')));
assert.strictEqual(model.filterOptions(assignments, { keyword: '20260001' }).length, 0, '不得通过学号搜索旁路识别人');
instance.toggleOption({ currentTarget: { dataset: { key: 'a-2' } } });
instance.cancelSelection();
assert.strictEqual(events[0].name, 'cancel');
assert.deepStrictEqual(instance.properties.value, ['a-1'], '取消弹窗不得改写外部值');
instance._resetDraft();
instance.toggleOption({ currentTarget: { dataset: { key: 'a-1' } } });
instance.confirmSelection();
assert.strictEqual(events[1].payload.keys.length, 0, '整卡取消全部后允许确认空数组');

for (const file of ['miniprogram/subpackages/scoring/pages/admin/adminWorkbenchContent.wxml', 'miniprogram/subpackages/venue/pages/venueManage/venueManagementContent.wxml']) {
  const content = require('fs').readFileSync(require('path').join(__dirname, '..', file), 'utf8');
  assert(!content.includes('selection-card-toggle'), file + ' 不得恢复独立选择控件');
  if (file.endsWith('/venueManagementContent.wxml')) {
    const choice = content.split('\n').find(line => line.includes('catchtap="toggleFlowNature"'));
    assert(choice && choice.includes('class="ui-choice ui-motion-chip') &&
      choice.includes("ruleForm._editingCondition.natureSelection[item.id] ? 'is-selected'") &&
      choice.includes('aria-checked="{{!!ruleForm._editingCondition.natureSelection[item.id]}}"'),
    file + ' 角色性质须由全局选项整卡切换，并同步选中和无障碍状态');
  } else {
    assert(content.includes('selection-option-card-selected'), file + ' 必须使用整卡选中状态');
  }
}

instance.properties.emitSelectionChange = true;
instance.toggleOption({ currentTarget: { dataset: { key: 'a-2' } } });
assert.strictEqual(events[2].name, 'selectionchange');
assert.strictEqual(events[2].payload.count, 1);
assert.deepStrictEqual(Object.keys(events[2].payload), ['count'], '显式订阅的草稿变化只发送数量');

// 同一人可能来自岗位平铺列表，也可能来自按人聚合的目录。岗位行不得按姓名合并。
const flatRoles = [
  { personId: 'person-1', name: '测试人员', studentId: '20260001', assignmentId: 'job-a',
    assignmentNatureLabel: '常规', departmentName: '部门甲', workGroupName: '部门甲 · 甲·乙组',
    identityCategoryName: '职委', assignmentLabel: '测试人员 · 部门甲 · 甲·乙组 · 职委 · 联络员' },
  { personId: 'person-1', name: '测试人员', assignmentId: 'job-b', assignmentNatureLabel: '专项',
    departmentName: '部门乙', workGroupName: '甲·乙组', identityCategoryName: '学员', assignmentLabel: '学员 · 部门乙 · 甲·乙组' },
  { personId: 'person-2', name: '测试人员', assignmentId: 'job-c', assignmentLabel: '负责人' }
];
const homonyms = model.normalizeOptions([{
  name: '案例', assignmentId: 'assignment-shared', department: '宣传', workGroup: '宣传 · 宣传',
  assignmentNatureLabel: '宣传', identityCategory: '宣传', assignmentLabel: '案例 · 宣传 · 宣传 · 组长 · 组长'
}], 'assignment');
assert.deepStrictEqual(model.roleRows(homonyms[0]), [{ key: 'assignment-shared', tags: [
  {kind:'nature', text:'宣传'}, {kind:'department', text:'宣传'}, {kind:'workGroup', text:'宣传'},
  {kind:'identity', text:'宣传'}, {kind:'role', text:'组长'}
]}]);
const combined = flatRoles.concat(flatRoles[0]);
const byPerson = model.normalizeOptions(combined, 'person');
assert.deepStrictEqual(byPerson.map(person => person.assignments.map(row => row.assignmentId)), [['job-a', 'job-b'], ['job-c']]);
assert.deepStrictEqual(model.optionNames(byPerson, 'workGroupName'), ['甲·乙组']);
const workGroups = model.workGroupOptions(byPerson, '全部');
const knownDepartment = model.normalizeOptions(flatRoles.map((role, index) => ({
  ...role, departmentId: 'dept-' + index
})), 'person');
assert.strictEqual(model.knownGroupDepartment(knownDepartment, '部门甲'), '部门甲');
assert.strictEqual(model.knownGroupDepartment(knownDepartment, ''), '');
assert.strictEqual(model.knownGroupDepartment(byPerson, '部门甲'), '', '只有名称时不得推断可省略部门');
assert.strictEqual(model.knownGroupDepartment(knownDepartment.concat({departmentName:'部门甲',departmentId:'other'}), '部门甲'), '',
  '同名部门编号不同时要保留标签');
assert.strictEqual(model.knownGroupDepartment(knownDepartment.concat({departmentName:'部门甲'}), '部门甲'), '');
assert.strictEqual(model.knownGroupDepartment(knownDepartment, '不存在的部门'), '');
assert.deepStrictEqual(workGroups, [
  { label: '全部', departmentName: '' }, { label: '甲·乙组', departmentName: '部门甲', originalName: '部门甲 · 甲·乙组' },
  { label: '甲·乙组', departmentName: '部门乙' }
]);
assert.strictEqual(model.filterOptions(byPerson, { workGroup: workGroups[1], identity: '学员' }).length, 0);
assert.strictEqual(model.filterOptions(byPerson, { workGroup: workGroups[2], identity: '学员' }).length, 1);
assert.strictEqual(model.filterOptions(byPerson, { department: '部门甲', workGroup: '甲·乙组', identity: '学员' }).length, 0);
assert.strictEqual(model.filterOptions(byPerson, { department: '部门甲', workGroup: '甲·乙组', keyword: '联络员' }).length, 1);
assert.strictEqual(model.filterOptions(byPerson, { department: '部门乙', keyword: '联络员' }).length, 0);
assert.strictEqual(model.filterOptions(byPerson, { workGroup: workGroups[1], keyword: '学员' }).length, 0);
assert.strictEqual(model.filterOptions(byPerson, { department: '部门乙', keyword: '测试人员' }).length, 1);
assert.strictEqual(model.filterOptions(byPerson, { keyword: '部门甲 · 甲·乙组' }).length, 1, '整理标签不能改变原始搜索字段');
const expectedRows = [
  { key: 'job-a', tags: [
    { kind: 'nature', text: '常规' }, { kind: 'department', text: '部门甲' },
    { kind: 'workGroup', text: '甲·乙组' }, { kind: 'identity', text: '职委' },
    { kind: 'role', text: '联络员' }
  ] },
  { key: 'job-b', tags: [
    { kind: 'nature', text: '专项' }, { kind: 'department', text: '部门乙' },
    { kind: 'workGroup', text: '甲·乙组' }, { kind: 'identity', text: '学员' }
  ] }
];
assert.deepStrictEqual(model.roleRows(byPerson[0]), expectedRows);
assert.deepStrictEqual(model.roleRows(model.normalizeOptions([{
  personId: 'person-1', name: '测试人员', assignments: flatRoles.slice(0, 2)
}], 'person')[0]), expectedRows);

instance.properties = { value: ['person-1'], options: combined, selectionLevel: 'person', multiple: true };
instance._resetDraft();
const firstCard = instance.data.filteredOptions[0];
assert.deepStrictEqual(Object.keys(firstCard).sort(), ['_displayName', '_roleRows', '_selected', 'selectionKey']);
assert.deepStrictEqual(firstCard._roleRows, expectedRows);
instance.toggleSelectedExpanded();
assert.deepStrictEqual(instance.data.selectedItems[0]._roleRows, expectedRows);
assert.strictEqual(firstCard._displayName, '测试人员');
assert(!JSON.stringify(firstCard).includes('20260001'));
assert(JSON.stringify(firstCard).length < JSON.stringify(byPerson[0]).length);
instance.onDepartmentChange({ detail: { value: 2 } });
instance.confirmSelection();
assert.deepStrictEqual(JSON.parse(JSON.stringify(events[3].payload.items)), [byPerson[0]], '筛选和卡片精简不得截掉确认事件中的其他岗位');
instance.properties = { value: ['job-b', 'job-a'], options: combined, selectionLevel: 'assignment', multiple: true };
instance._resetDraft();
assert.deepStrictEqual(instance.data.filteredOptions.map(card => card._roleRows.length), [1, 1, 1]);
assert.deepStrictEqual(instance.data.filteredOptions[0]._roleRows, [expectedRows[0]]);
assert.strictEqual(instance.data.filteredOptions[2]._roleRows[0].tags[0].text, definition.data.relations.natureMissing);
instance.onWorkGroupChange({ detail: { value: 1 } });
assert.deepStrictEqual(instance.data.filteredOptions.map(row => row.selectionKey), ['job-a']);
instance.onDepartmentChange({ detail: { value: 2 } });
assert.strictEqual(instance.data.workGroupIndex, 0, '切换部门不得误选同名职能组');
assert.deepStrictEqual(instance.data.workGroupOptions, [workGroups[0], workGroups[2]]);
instance.onWorkGroupChange({ detail: { value: 1 } });
instance.onDepartmentChange({ detail: { value: 0 } });
assert.strictEqual(instance.data.workGroupIndex, 2, '切回全部部门时按原部门保留已选职能组');
assert.deepStrictEqual(instance.data.filteredOptions.map(row => row.selectionKey), ['job-b']);
instance.confirmSelection();
assert.deepStrictEqual(JSON.parse(JSON.stringify(events[4].payload.items)), model.normalizeOptions(combined, 'assignment').slice(0, 2));
assert.deepStrictEqual(events[4].payload.keys, ['job-b', 'job-a']);
instance.properties.options = [flatRoles[1], flatRoles[0]];
instance._refreshOptions(instance.data.draftKeys);
assert.strictEqual(instance.data.workGroupIndex, 1, '候选项重新排序后按部门与组名回显');
assert.deepStrictEqual(instance.data.filteredOptions.map(row => row.selectionKey), ['job-b']);
instance.properties.options = [flatRoles[0]];
instance._refreshOptions(instance.data.draftKeys);
assert.strictEqual(instance.data.workGroupIndex, 0, '已筛选的组消失后恢复全部');
assert.deepStrictEqual(instance.data.draftKeys, ['job-b', 'job-a'], '筛选变化不得悄悄删减已选草稿');
assert.equal(instance.data.selectedItems.length, 2);
assert.equal(instance.data.selectedExpanded, true);
assert.equal(instance.data.selectedItems[0].selectionKey, 'job-b');
assert.equal(instance.data.hasUnavailable, true);
const eventCount = events.length;
instance.confirmSelection();
assert.equal(events.length, eventCount, '不能回传数量不同的选择键和岗位清单');
instance.toggleOption({ currentTarget: { dataset: { key: 'job-b' } } });
assert.equal(instance.data.hasUnavailable, true, '旧候选的点击不能移除已选区的失效岗位');
instance.toggleOption({ currentTarget: { dataset: { key: 'job-b', current: true } } });
assert.equal(instance.data.hasUnavailable, false);
instance.confirmSelection();
assert.deepEqual(Array.from(events.at(-1).payload.keys), ['job-a']);
assert.deepEqual(Array.from(events.at(-1).payload.items, row => row.selectionKey), ['job-a']);

for (const prop of ['loading','errorText']) {
  const before = events.length;
  instance.properties[prop] = prop === 'loading' ? true : 'error';
  instance.toggleOption({ currentTarget: { dataset: { key: 'job-a' } } });
  instance.confirmSelection();
  assert.equal(events.length, before);
  assert.deepEqual(Array.from(instance.data.draftKeys), ['job-a']);
  delete instance.properties[prop];
}

const sameLabel = [
  { ...flatRoles[0], workGroupId: 'g1', workGroupName: '部门甲 · 设计组' },
  { ...flatRoles[1], departmentName: '部门甲', workGroupId: 'g2', workGroupName: '设计组' }
];
instance.properties.options = sameLabel;
instance._resetDraft();
const markedGroup = groupWithDepartment('设计组', '');
assert.deepEqual(instance.data.workGroupOptions.map(row => row.label), ['全部', markedGroup, '设计组']);
assert.deepEqual(instance.data.workGroupOptions.slice(1).map(row => row.workGroupId), ['g1', 'g2']);
instance.onWorkGroupChange({ detail: { value: 2 } });
assert.deepEqual(instance.data.filteredOptions.map(row => row.selectionKey), ['job-b']);
instance.properties.options = sameLabel.slice().reverse();
instance._refreshOptions(instance.data.draftKeys);
assert.equal(instance.data.workGroupIndex, 1);
assert.deepEqual(instance.data.filteredOptions.map(row => row.selectionKey), ['job-b']);
instance.onNatureChange({ detail: { value: 1 } });
instance.onIdentityChange({ detail: { value: 1 } });
instance.properties.options = sameLabel;
instance._refreshOptions(instance.data.draftKeys);
assert.equal(instance.data.natureOptions[instance.data.natureIndex], '专项');
assert.equal(instance.data.identityOptions[instance.data.identityIndex], '学员');
assert.deepEqual(instance.data.identityOptions, ['全部', '学员']);

const tableSource = require('fs').readFileSync(require('path').join(__dirname, '../miniprogram/components/readonly-person-table/readonly-person-table.js'), 'utf8');
let table;
require('vm').runInNewContext(tableSource, {
  require: require('node:module').createRequire(require.resolve('../miniprogram/components/readonly-person-table/readonly-person-table')),
  Component(value) { table = value; }
});
let rows;
table.observers['people, historicalPositionText'].call({ setData(patch) { rows = patch.rows; } }, [
  { name: '测试人员', positions: flatRoles.slice(0, 2) },
  { targetName: '测试人员', targetDepartment: '部门甲', targetWorkGroup: '甲·乙组', targetIdentity: '职委' },
  { name: '测试人员', historicalAssignmentUnavailable: true, positions: [] }
], '历史岗位');
// 部门甲同时有带前缀的旧组和简称组。只有原名带前缀的那一项需要区分。
const tableTags = expectedRows.map(row => row.tags.map(tag => ({ ...tag })));
tableTags[0][2].text = groupWithDepartment('甲·乙组', '');
assert.deepStrictEqual(rows[0].positions, tableTags);
assert.deepStrictEqual(rows[1].positions[0], expectedRows[0].tags.slice(1, 4));
assert.strictEqual(rows[2].positionNotice, '历史岗位');
assert(!JSON.stringify(rows).includes('20260001'));
// 微信跨组件传递的嵌套列表偶尔表现为从 0 开始的数字键对象。
const indexedRoles = Object.assign({}, flatRoles.slice(0, 2));
const nestedPerson = { personId: 'person-1', id: 'hr-1', name: '测试人员', assignments: indexedRoles };
const snapshot = JSON.stringify(nestedPerson);
instance.properties = { selectionLevel: 'person', multiple: true, options: [nestedPerson], value: ['person-1'] };
instance._resetDraft();
instance.toggleSelectedExpanded();
assert.equal(instance.data.filteredOptions.length, 1);
assert.deepStrictEqual(instance.data.selectedItems[0]._roleRows, expectedRows);
assert.deepStrictEqual(Array.from(instance.data.departmentOptions), ['全部', '部门甲', '部门乙']);
instance.onWorkGroupChange({ detail: { value: 2 } });
assert.equal(instance.data.filteredOptions.length, 1);
instance.onIdentityChange({ detail: { value: 1 } });
assert.equal(instance.data.filteredOptions.length, 0, '同名组和身份不能跨岗位命中');
instance.confirmSelection();
assert.deepStrictEqual(Array.from(events.at(-1).payload.keys), ['person-1']);
assert.deepStrictEqual(events.at(-1).payload.items[0].assignments.map(row => row.assignmentId), ['job-a', 'job-b']);
const eligiblePerson = { ...nestedPerson, assignments: [flatRoles[2]], eligibleAssignments: indexedRoles };
instance.properties = { selectionLevel: 'assignment', multiple: true, options: [eligiblePerson], value: ['job-b'] };
instance._resetDraft();
assert.deepStrictEqual(instance.data.filteredOptions.map(row => row.selectionKey), ['job-a', 'job-b']);
instance.confirmSelection();
assert.deepStrictEqual(Array.from(events.at(-1).payload.keys), ['job-b']);
assert.equal(events.at(-1).payload.items[0].hrId, 'hr-1');
assert.equal(events.at(-1).payload.items[0].assignmentId, 'job-b');
for (const eligibleAssignments of [[], {}, { 1: flatRoles[0] }, { unrelated: flatRoles[1] }]) {
  assert.deepStrictEqual(model.normalizeOptions([{ ...eligiblePerson, eligibleAssignments }], 'assignment'), []);
}
assert.deepStrictEqual(model.normalizeOptions([{ id: 'hr-1', assignments: [] }], 'person')[0].assignments, []);
assert.deepStrictEqual(model.normalizeOptions([nestedPerson], 'assignment').map(row => row.assignmentId), ['job-a', 'job-b']);
table.observers['people, historicalPositionText'].call({ setData(patch) { rows = patch.rows; } }, [
  { name: nestedPerson.name, positions: indexedRoles }
], '');
assert.deepStrictEqual(rows[0].positions, expectedRows.map(row => row.tags));
assert.equal(JSON.stringify(nestedPerson), snapshot);
// 先滚至最后一人再收窄部门时，内层列表须回到第一人；选中和移除不改变滚动锚点。
instance.properties = { value: [], options: people, selectionLevel: 'assignment', multiple: true };
instance._resetDraft();
const previousRevision = instance.data.optionRevision || 0;
instance.onDepartmentChange({detail: {value: 1}});
assert.strictEqual(instance.data.optionRevision, previousRevision + 1);
assert.deepStrictEqual(Array.from(instance.data.filteredOptions, item => item.selectionKey), ['a-1']);
instance.toggleOption({currentTarget: {dataset: {key: 'a-1'}}});
instance.toggleSelectedExpanded();
assert.strictEqual(instance.data.optionRevision, previousRevision + 1);
instance.onWorkGroupChange({detail: {value: 1}});
assert.strictEqual(instance.data.optionRevision, previousRevision + 2);
assert.deepStrictEqual(Array.from(instance.data.draftKeys), ['a-1']);
assert.ok(markup.includes('scroll-into-view="{{optionRevision') && markup.includes('id="picker-start"') &&
  markup.includes('id="picker-option-{{index}}"'), '只滚动内层候选列表，已选区和外部窗体不得被重置');
// 已限定一个可核实的部门时仅收起筛选项的重复标签。已选、候选、辅助描述仍能辨认归属。
instance.properties = {
  value:['person-1'], selectionLevel:'person', multiple:true,
  options:flatRoles.map((role,index) => ({...role,departmentId:'dept-'+index}))
};
instance._resetDraft();
assert.equal(instance.data.groupDepartmentContext, '');
instance.onDepartmentChange({ detail: { value:1 } });
assert.equal(instance.data.groupDepartmentContext, '部门甲');
assert.equal(instance.data.workGroupOptions[1].departmentName, '部门甲');
instance.toggleSelectedExpanded();
for (const cards of [instance.data.selectedItems, instance.data.filteredOptions]) {
  assert.deepStrictEqual(cards[0]._roleRows.map(row => row.tags.find(tag => tag.kind === 'department').text), ['部门甲','部门乙']);
}
instance.onWorkGroupChange({ detail: { value:1 } });
instance.onDepartmentChange({ detail: { value:0 } });
assert.equal(instance.data.groupDepartmentContext, '');
assert.equal(instance.data.workGroup.departmentName, '部门甲');
assert.deepEqual(Array.from(instance.data.draftKeys), ['person-1']);
assert.ok(markup.includes('department-context="{{groupDepartmentContext}}"'));

// 授权指定人员按自然人聚合，旧目录缺组编号时也不能用简写合并两个合法原名。
const groupCandidates = require('../miniprogram/subpackages/org/utils/authorizationPresentation').personnelOptions({
  assignments: [
    ['p1','job-1','甲部','甲部 · 设计组'], ['p1','job-2','乙部','联络组'],
    ['p2','job-3','甲部','设计组'], ['p3','job-4','乙部','设计组']
  ].map(([personId,assignmentId,departmentName,workGroupName]) => ({
    personId, assignmentId, name: personId, departmentName, workGroupName, identityCategoryName: '成员'
  }))
}, 'people');
instance.properties = { value: ['p1'], selectionLevel: 'person', multiple: true, options: groupCandidates };
instance.data.visible = true;
instance._resetDraft();
instance.toggleSelectedExpanded();
instance.onDepartmentChange({ detail: { value: 1 } });
assert.deepEqual(instance.data.workGroupOptions.map(row => row.label), ['全部', markedGroup, '设计组']);
for (const cards of [instance.data.filteredOptions, instance.data.selectedItems]) {
  const tags = cards[0]._roleRows[0].tags;
  assert.equal(tags.find(tag => tag.kind === 'workGroup').text, markedGroup);
  assert.equal(tags.some(tag => tag.kind === 'role' || tag.text.includes('甲部 · 设计组')), false);
}
instance.onWorkGroupChange({ detail: { value: 1 } });
assert.deepEqual(instance.data.filteredOptions.map(row => row.selectionKey), ['p1']);
instance._applyView(instance.data.draftKeys, { keyword: '联络组' });
assert.equal(instance.data.filteredOptions.length, 0, '另一岗位的职能组不能与当前部门拼成命中');
assert.deepEqual(instance.data.draftKeys, ['p1']);
instance._applyView(instance.data.draftKeys, { keyword: '' });
instance.onWorkGroupChange({ detail: { value: 2 } });
assert.deepEqual(instance.data.filteredOptions.map(row => row.selectionKey), ['p2']);
instance.toggleOption({ currentTarget: { dataset: { key: 'p1', current: true } } });
assert.deepEqual(instance.data.draftKeys, []);
instance.cancelSelection();
assert.equal(events[events.length - 1].name, 'cancel');
instance._resetDraft();
assert.deepEqual(instance.data.draftKeys, ['p1']);
instance.onDepartmentChange({ detail: { value: 1 } });
instance.onWorkGroupChange({ detail: { value: 2 } });
instance.properties.options = groupCandidates.slice(0, 1);
instance._onOptionsChange();
assert.equal(instance.data.workGroupIndex, 0, '原组移出后，不能自动改选简写相同的组');
instance.confirmSelection();
assert.deepEqual(events[events.length - 1].payload.keys, ['p1']);
assert.deepEqual(events[events.length - 1].payload.items[0].assignments.map(item => item.assignmentId), ['job-1', 'job-2']);
assert.equal(events[events.length - 1].payload.items[0].assignments[0].workGroupName, '甲部 · 设计组');

// 同一组的多个岗位共享编号，跨部门不参与排序，原始名称和岗位键不变。
const variants = [
  ['a','g1','甲部','甲部·设计组'], ['b','g2','甲部','甲部 · 设计组'],
  ['c','g1','甲部','甲部·设计组'], ['d','g3','甲部','设计组'], ['e','g4','乙部','乙部·设计组']
].map(([assignmentId, workGroupId, departmentName, workGroupName]) => ({
  assignmentId, workGroupId, departmentName, workGroupName,
  assignmentLabel: [departmentName, workGroupName, '联络员'].join(' · ')
}));
const variantLabels = { g1:groupWithDepartment('设计组', 2), g2:groupWithDepartment('设计组', 1), g3:'设计组', g4:'设计组' };
for (const order of [variants, variants.slice().reverse(), variants.slice(0, 3)]) {
  const normalized = model.normalizeOptions(order, 'assignment');
  const groups = model.workGroupOptions(normalized, '全部');
  assert.equal(groups.length, new Set(order.map(row => row.workGroupId)).size + 1);
  for (const group of groups.slice(1)) {
    assert.equal(group.label, variantLabels[group.workGroupId]);
    const matches = model.filterOptions(normalized, { workGroup:group });
    assert.deepStrictEqual(matches.map(row => row.selectionKey), order.filter(row => row.workGroupId === group.workGroupId).map(row => row.assignmentId));
    for (const row of matches) {
      assert.equal(row.workGroupName, order.find(item => item.assignmentId === row.assignmentId).workGroupName);
      assert.deepStrictEqual(model.roleRows(row)[0].tags.map(tag => tag.text), [row.departmentName, group.label, '联络员']);
    }
  }
}

// 只提供人员编号和姓名时仍可按姓名选择，不把人员编号用作不存在的岗位。
const namesOnly = [{ id:'h1', hrId:'h1', name:'成员甲' }, { id:'p2', personId:'p2', name:'成员乙' }];
instance.properties = { value:['h1'], options:namesOnly, selectionLevel:'person', multiple:true };
instance._resetDraft();
instance.toggleSelectedExpanded();
instance._applyView(instance.data.draftKeys, { keyword:'成员甲' });
assert.deepEqual(instance.data.filteredOptions.map(card => card.selectionKey), ['h1']);
for (const cards of [instance.data.filteredOptions, instance.data.selectedItems]) assert.deepEqual(cards[0]._roleRows, []);
instance.confirmSelection();
assert.deepEqual(events.at(-1).payload.keys, ['h1']);
assert.deepEqual(events.at(-1).payload.items[0].assignments, []);
const oldRoles = model.normalizeOptions([
  { personId:'p', id:'old', name:'成员', department:'甲部' },
  { personId:'p', id:'h', name:'成员', assignment_id:'role' },
  { personId:'p', id:'h', name:'成员', assignments:[{ id:'nested' }] }
], 'person');
assert.deepEqual(oldRoles[0].assignments.map(role => role.assignmentId), ['old','role','nested']);

// 切换或清空性质只清除不兼容的身份。身份顺序变化时，仍按原选项回显。
const linkedRoles = [
  ['p1','a1','常规','成员'], ['p2','a2','专项','负责人'], ['p3','a3','专项','成员'],
  ['p1','a4','独有','委员'], ['p4','a5','常规','负责人']
].map(([personId, assignmentId, assignmentNatureLabel, identityCategoryName]) => ({
  personId, assignmentId, assignmentNatureLabel, identityCategoryName, name:personId,
  departmentId:'d', departmentName:'甲部', workGroupId:'g', workGroupName:'文编组'
}));
const pickFilter = (filter, value) => instance.onPickerFilter({ currentTarget:{dataset:{filter}},detail:{value:String(value)} });
for (const level of ['person','assignment']) {
  const person = level === 'person';
  const last = person ? 'p4' : 'a5';
  instance.properties = { value:[last], options:linkedRoles, selectionLevel:level, multiple:true };
  instance._resetDraft();
  pickFilter('department',1);
  pickFilter('workGroup',1);
  pickFilter('nature',instance.data.natureOptions.indexOf('常规'));
  pickFilter('identity',1);
  pickFilter('nature',instance.data.natureOptions.indexOf('专项'));
  assert.equal(instance.data.identityIndex, 2);
  assert.equal(instance.data.identity, '成员');
  assert.deepEqual(instance.data.filteredOptions.map(card => card.selectionKey), person ? ['p3'] : ['a3']);
  pickFilter('nature',0);
  assert.equal(instance.data.identityIndex, 1);
  assert.deepEqual(instance.data.filteredOptions.map(card => card.selectionKey), person ? ['p1','p3'] : ['a1','a3']);
  assert.equal(instance.data.workGroup.workGroupId, 'g');
  assert.deepEqual(instance.data.draftKeys, [last]);
  pickFilter('nature',instance.data.natureOptions.indexOf('独有'));
  assert.equal(instance.data.identityIndex, 0);
  assert.equal(instance.data.identity, '');
  instance._applyView(instance.data.draftKeys, { keyword:'没有匹配' });
  assert.equal(instance.data.filteredOptions.length, 0);
  instance.toggleOption({ currentTarget:{dataset:{key:last,current:true}} });
  instance.cancelSelection();
  assert.equal(events.at(-1).name, 'cancel');
  instance._resetDraft();
  const end = instance.data.filteredOptions.at(-1);
  assert.equal(end.selectionKey, last);
  assert.equal(end._selected, true);
  instance.toggleOption({ currentTarget:{dataset:{key:end.selectionKey}} });
  instance.confirmSelection();
  assert.deepEqual(events.at(-1).payload.keys, []);
}

// 授权目录的组合摘要不应让同部门短名组命中另一个组的完整原名。
const authorization = require('../miniprogram/subpackages/org/utils/authorizationPresentation');
const linkedDirectory = { assignments:['D · M','M'].map((workGroupName, index) => ({
  assignmentId:'a'+index, personId:'p'+index, name:'Name'+index, natureName:'N', identityCategoryName:'I',
  departmentId:'d', departmentName:'D', workGroupId:'g'+index, workGroupName
})) };
for (const level of ['assignment','person']) {
  const source = authorization.personnelOptions(linkedDirectory, level === 'person' ? 'people' : 'user');
  const rows = model.normalizeOptions(source,level);
  assert.equal(model.knownGroupDepartment(rows, 'D'), 'D');
  assert.deepStrictEqual(model.workGroupOptions(rows, '', 'D').slice(1).map(item => item.workGroupId), ['g0','g1']);
  const hit = keyword => model.filterOptions(rows,{ keyword }).map(row => row.selectionKey);
  const first = level === 'person' ? 'p0' : 'a0';
  assert.deepStrictEqual(hit('D · M'), [first]);
  assert.deepStrictEqual(hit(groupWithDepartment('M','')), [first]);
  assert.equal(hit('I · D').length, 2);
  assert.equal(hit('Name1').length, 1);
  assert.equal(hit('M').length, 2);
}

// 字典允许登记与自动标记同名的原名。标记和编号都应让出已占用的标题。
const reserved = ['D · M','M',groupWithDepartment('M',''),groupWithDepartment('M',1),'D · M'];
const captions = require('../shared/workGroupLabels').groupLabels;
for (const order of [reserved, reserved.slice().reverse()]) {
  const rows = order.map(name => ({name,departmentName:'D',departmentId:'d'}));
  const expected = order.map(name => name === 'D · M' ? groupWithDepartment('M',2) : name);
  assert.deepStrictEqual(captions(rows,groupWithDepartment), expected);
  assert.deepStrictEqual(rows.map(row => row.name), order);
}
// 短屏上展开大量已选项后，搜索框因键盘而滚动。关闭后再开时摘要已折叠，
// 旧窗口的滚动位置和未完成的焦点定位不能带入新窗口。
const focus = require('../miniprogram/utils/dialogFocus');
const offset = focus.offsetFor({ top:152, bottom:277, scrollTop:0 }, { top:344, bottom:366 }, null, 328);
assert.equal(offset, 99);
const longList = Array.from({ length:81 }, (_, i) => ({ assignmentId:'a'+i, name:'示例成员'+i }));
const initialKeys = longList.slice(0,24).map(item => item.assignmentId);
instance.properties = { options:longList, value:initialKeys, selectionLevel:'assignment', multiple:true };
instance._onVisibleChange(true);
instance.toggleSelectedExpanded();
instance.data.dialogFieldScroll = { personnel:offset };
instance._dialogFocus = { timers:[] };
instance._applyView(instance.data.draftKeys, { keyword:'示例成员8' });
instance.toggleOption({ currentTarget:{dataset:{key:'a80'}} });
assert.equal(instance.data.dialogFieldScroll.personnel, offset);
assert.equal(instance.data.selectedItems.at(-1).selectionKey, 'a80');
instance.cancelSelection();
instance._onVisibleChange(false);
assert.equal(instance._dialogFocus, null);
instance._onVisibleChange(true);
assert.equal(instance.data.dialogFieldScroll.personnel, 0);
assert.equal(instance.data.selectedExpanded, false);
assert.equal(instance.data.keyword, '');
assert.deepStrictEqual(instance.data.draftKeys, initialKeys);
instance.toggleSelectedExpanded();
assert.equal(instance.data.selectedItems.at(-1).selectionKey, 'a23');
instance.toggleSelectedExpanded();
assert.equal(instance.data.filteredOptions.at(-1).selectionKey, 'a80');
// 搜索尚未完成就隐藏时，重开页面仍按最后输入筛选，确认只返回当时实际勾选的行。
instance.data.visible = true;
const pending = value => instance.onKeywordInput({detail:{value}});
const hidePicker = () => definition.pageLifetimes.hide.call(instance);
const showPicker = () => definition.pageLifetimes.show?.call(instance);
pending('示例成员1');
pending('示例成员80');
hidePicker();
assert.equal(instance.data.keyword, '');
showPicker();
assert.equal(instance.data.keyword, '示例成员80');
assert.deepEqual(Array.from(instance.data.filteredOptions, item => item.selectionKey), ['a80']);
const afterSearch = instance.data.optionRevision;
showPicker();
assert.equal(instance.data.optionRevision, afterSearch);
const oldCandidate = key => instance.toggleOption({currentTarget:{dataset:{key}}});
oldCandidate('a79');
oldCandidate('a0');
assert.deepEqual(instance.data.draftKeys, initialKeys);
instance.toggleOption({currentTarget:{dataset:{key:'a0', current:true}}});
oldCandidate('a80');
instance.confirmSelection();
assert.deepEqual(Array.from(events.at(-1).payload.keys), [...initialKeys.slice(1), 'a80']);
pending('');
hidePicker();
showPicker();
assert.equal(instance.data.keyword, '');
assert.equal(instance.data.filteredOptions.length, 81);
pending('示例成员2');
hidePicker();
instance._onVisibleChange(false);
instance._onVisibleChange(true);
showPicker();
assert.equal(instance.data.keyword, '');
assert.equal(instance.data.filteredOptions.length, 81);
assert.deepEqual(instance.data.draftKeys, initialKeys);
// 按键尚未触发延迟搜索时，旧行不能混入草稿。有效行仍应立即显示勾选。
pending('示例成员80');
oldCandidate('a79');
assert.deepEqual(instance.data.draftKeys, initialKeys);
assert.deepEqual(Array.from(instance.data.filteredOptions, row => row.selectionKey), ['a80']);
assert.equal(instance._searchTimer, null);
oldCandidate('a80');
assert.equal(instance.data.filteredOptions[0]._selected, true);
pending('示例成员79');
hidePicker();
const eventTotal = events.length;
oldCandidate('a80');
instance.toggleOption({currentTarget:{dataset:{key:'a0',current:true}}});
instance.confirmSelection();
instance.cancelSelection();
pending('示例成员78');
assert.equal(events.length, eventTotal);
assert.deepEqual(instance.data.draftKeys, [...initialKeys, 'a80']);
showPicker();
assert.equal(instance.data.keyword, '示例成员79');
oldCandidate('a79');
instance.confirmSelection();
assert.deepEqual(Array.from(events.at(-1).payload.keys), [...initialKeys, 'a80', 'a79']);
instance.data.visible = false;
instance._onVisibleChange(false);
oldCandidate('a79');
instance.confirmSelection();
assert.equal(events.length, eventTotal + 1);
assert.deepEqual(instance.data.draftKeys, [...initialKeys, 'a80', 'a79']);
instance.data.visible = true;
instance._onVisibleChange(true);
pending('示例成员1');
definition.lifetimes.detached.call(instance);
assert.equal(instance._searchTimer, null);
assert.equal(instance._pendingKeyword, undefined);
// 单选预填多条时不能替用户裁掉旧值。跨筛选取消或直接换选后才可确认。
{
  const notice = require('../miniprogram/locales/zh-CN/personnelPicker').singleSelectionLimit;
  assert.ok(notice);
  instance.properties = { value:['a0','a1'], options:longList, selectionLevel:'assignment', multiple:false };
  instance._resetDraft();
  assert.equal(instance.data.selectedExpanded, true);
  assert.equal(instance.data.unavailableText, notice);
  const before = events.length;
  instance.confirmSelection();
  assert.equal(events.length, before);
  instance._applyView(instance.data.draftKeys, { keyword:'示例成员80' });
  instance.toggleOption({ currentTarget:{dataset:{key:'a0', current:true}} });
  instance.confirmSelection();
  assert.deepEqual(Array.from(events.at(-1).payload.keys), ['a1']);
  instance._resetDraft();
  oldCandidate('a2');
  instance.confirmSelection();
  assert.deepEqual(Array.from(events.at(-1).payload.keys), ['a2']);
  instance.properties.value = ['a0','a1','removed'];
  instance._resetDraft();
  assert.equal(instance.data.unavailableText, require('../miniprogram/locales/zh-CN/scoringExtension').participantScope.unavailable);
  instance.toggleOption({ currentTarget:{dataset:{key:'removed', current:true}} });
  assert.equal(instance.data.unavailableText, notice);
  instance.properties.multiple = true;
  definition.properties.multiple.observer.call(instance);
  assert.equal(instance.data.hasUnavailable, false);
  instance.confirmSelection();
  assert.deepEqual(Array.from(events.at(-1).payload.keys), ['a0','a1']);
}
// 由真实筛选行产生 change，再模拟事件晚于部门、性质、目录或窗口变化送达。
{
  const file = require.resolve('../miniprogram/components/list-filter-row/list-filter-row');
  let rowDefinition;
  require('vm').runInNewContext(require('fs').readFileSync(file, 'utf8'), {
    require: require('module').createRequire(file), Component(value) { rowDefinition = value; }
  }, {filename: file});
  function click(filter, index) {
    const range = instance.data[filter + 'Options'];
    const rangeKey = filter === 'workGroup' ? 'label' : '';
    const scopeVersion = instance.data.filterRevision;
    let result;
    const row = {
      data: {range, rangeKey, scopeVersion, value: instance.data[filter + 'Index']},
      setData(patch) { Object.assign(this.data, patch); },
      triggerEvent(name, detail) {
        assert.equal(name, 'change');
        assert.equal(detail.scopeVersion, scopeVersion);
        result = {currentTarget: {dataset: {filter}}, detail};
      }
    };
    rowDefinition.observers['range, rangeKey, multiple'].call(row, range, rangeKey, false);
    const choiceToken = row.data.options[index].choiceToken;
    rowDefinition.methods.choose.call(row, {currentTarget: {dataset: {index, choiceToken, scopeVersion}}});
    assert.ok(result);
    return result;
  }
  const roles = ['甲部','乙部'].map((departmentName, index) => ({
    name:'成员' + index, assignmentId:'a' + index, departmentId:'d' + index, departmentName,
    workGroupId:'g' + index, workGroupName:'联络组', assignmentNatureLabel:'性质' + index,
    identityCategoryName:'身份' + index
  }));
  instance.properties = {options:roles, value:['a0'], selectionLevel:'assignment', multiple:true};
  instance._onVisibleChange(true);
  const oldDepartment = click('department', 1);
  instance.onPickerFilter(oldDepartment);
  const oldGroup = click('workGroup', 1);
  instance.onPickerFilter(click('department', 2));
  instance.onPickerFilter(oldGroup);
  assert.equal(instance.data.workGroupIndex, 0, '旧部门的首组不能选中新部门的同名首组');
  const freshGroup = click('workGroup', 1);
  instance.onKeywordInput({detail:{value:'成员'}});
  instance._applyPendingSearch();
  instance.toggleOption({currentTarget:{dataset:{key:'a1'}}});
  instance.onPickerFilter(freshGroup);
  assert.equal(instance.data.workGroup.workGroupId, 'g1', '搜索和勾选不能使有效筛选事件失效');
  const oldIdentity = click('identity', 1);
  instance.onPickerFilter(click('nature', 2));
  instance.onPickerFilter(oldIdentity);
  assert.equal(instance.data.identityIndex, 0);
  instance.onPickerFilter(click('identity', 1));
  assert.equal(instance.data.identity, '身份1');
  for (const filter of ['department','workGroup','nature','identity']) {
    const active = instance.data[filter + 'Index'];
    assert.ok(active > 0);
    for (const value of [undefined, null, false, '', ' ', '1x', [], -1, 0.5, 99]) {
      instance.onPickerFilter({currentTarget:{dataset:{filter}},detail:{value}});
      assert.equal(instance.data[filter + 'Index'], active);
    }
  }
  assert.deepEqual(Array.from(instance.data.draftKeys), ['a0','a1']);
  const beforeReopen = click('department', 1);
  instance._onVisibleChange(false);
  instance._onVisibleChange(true);
  instance.onPickerFilter(beforeReopen);
  assert.equal(instance.data.departmentIndex, 0);
  const beforeRefresh = click('department', 1);
  const oldNature = click('nature', 1);
  instance.properties.options = roles.slice().reverse();
  instance._onOptionsChange();
  instance.onPickerFilter(beforeRefresh);
  instance.onPickerFilter(oldNature);
  assert.equal(instance.data.departmentIndex, 0);
  assert.equal(instance.data.natureIndex, 0);
  pickFilter('department', 2);
  assert.equal(instance.data.department, '甲部', '保留旧调用只传 value 的选择路径');
}

// 目录换岗时按部门编号跟随改名，不把同名新部门当成原部门，失效草稿仍可移除。
for (const selectionLevel of ['person', 'assignment']) {
  const roles = ['甲部', '乙部'].map((departmentName, i) => ({
    name: '模拟' + i, departmentName, departmentId: 'd' + i, personId: 'p' + i, assignmentId: 'a' + i,
    workGroupName: '联络组', workGroupId: 'g' + i
  }));
  const key = selectionLevel === 'person' ? 'p0' : 'a0';
  instance.properties = { options: roles, selectionLevel, value: [], multiple: true };
  instance.data.visible = true;
  instance._onVisibleChange(true);
  pickFilter('department', 1);
  pickFilter('workGroup', 1);
  instance.toggleOption({currentTarget:{dataset:{key}}});
  const refresh = options => {
    instance.properties.options = options;
    instance._onOptionsChange();
  };
  refresh([roles[1], {...roles[0], departmentName:'改名甲部'}]);
  assert.equal(instance.data.department, '改名甲部');
  assert.equal(instance.data.departmentIndex, 2);
  assert.equal(instance.data.workGroup.workGroupId, 'g0');
  assert.deepEqual(Array.from(instance.data.filteredOptions, row => row.selectionKey), [key]);
  definition.pageLifetimes.hide.call(instance);
  refresh([roles[1], {...roles[0], departmentName:'改名甲部', departmentId:'other', assignmentId:'next', personId:'another'}]);
  definition.pageLifetimes.show.call(instance);
  assert.equal(instance.data.departmentIndex, 0);
  assert.equal(instance.data.workGroupIndex, 0);
  assert.equal(instance.data.filteredOptions.length, 2);
  assert.deepEqual(Array.from(instance.data.draftKeys), [key]);
  assert.equal(instance.data.hasUnavailable, true);
  const count = events.length;
  instance.confirmSelection();
  assert.equal(events.length, count);
  refresh([]);
  assert.equal(instance.data.filteredOptions.length, 0);
  refresh(roles);
  assert.deepEqual(Array.from(instance.data.draftKeys), [key]);
  assert.equal(instance.data.hasUnavailable, false);
  pickFilter('workGroup', 1);
  refresh([{...roles[0], departmentName:'改名甲部'}, roles[1]]);
  assert.equal(instance.data.departmentIndex, 0);
  assert.equal(instance.data.workGroup.departmentName, '改名甲部');
  instance._onVisibleChange(false);
  instance._onVisibleChange(true);
  assert.equal(instance.data.departmentIndex, 0);
  assert.equal(instance.data.workGroupIndex, 0);
  assert.deepEqual(Array.from(instance.data.draftKeys), []);
}
// 目录、已选区分别分批展示，确认须包含未展开、未加载和被搜索隐藏的选择。
{
  const options = Array.from({ length: 4000 }, (_, i) => ({
    assignmentId: 'assign-' + String(i).padStart(5,'0'), name: '人员' + String(i).padStart(5,'0'),
    personId: 'p-' + i, assignmentNatureLabel: '常设岗位', identityCategoryName: '组员',
    departmentId: 'd' + i%2, departmentName: '部门' + (i%2 ? '甲' : '乙'), workGroupName: '项目组'
  }));
  const keys = options.map(row => row.assignmentId);
  const preselected = keys.slice(0,500).reverse();
  const patches = [];
  const original = instance.setData;
  instance.setData = function(patch) {
    assert.ok(Buffer.byteLength(JSON.stringify(patch)) < 65536, '大目录须分批传输卡片');
    patches.push(patch);
    original.call(this, patch);
  };
  instance.properties = { options, value: preselected, selectionLevel:'assignment', multiple:true };
  instance.data.visible = true;
  instance._onVisibleChange(true);
  assert.equal(instance.data.selectedItems.length, 0);
  assert.ok(instance.data.filteredOptions.length > 0 && instance.data.filteredOptions.length < 4000);
  assert.equal(instance._cards.size, instance.data.filteredOptions.length, '首屏不预先组装未展示的卡片');
  assert.equal(instance.data.optionCount, 4000);
  const more = action => instance.onPickerAction({ currentTarget: { dataset: { action } } });
  const load = (field, action, count) => {
    while (instance.data[field].length < count) {
      const before = instance.data[field].length;
      more(action);
      assert.ok(instance.data[field].length > before);
      assert.ok(!Object.hasOwn(patches.at(-1),field), '追加下一批不能重传原列表');
    }
    const n = patches.length;
    more(action);
    assert.equal(patches.length, n);
  };
  load('filteredOptions', 'moreOptions', 4000);
  assert.deepEqual(Array.from(instance.data.filteredOptions, row => row.selectionKey), keys);
  assert.ok(instance.data.filteredOptions[499]._selected);
  oldCandidate(keys.at(-1));
  assert.equal(instance.data.filteredOptions.at(-1)._selected, true);
  assert.ok(!patches.at(-1).selectedItems, '折叠时只发计数和变化的行');
  assert.ok(Buffer.byteLength(JSON.stringify(patches.at(-1))) < 1000);
  instance.confirmSelection();
  assert.deepEqual(Array.from(events.at(-1).payload.keys), [...preselected, keys.at(-1)]);
  assert.deepEqual(Array.from(events.at(-1).payload.items, item => item.assignmentId), [...keys.slice(0,500), keys.at(-1)]);
  pending('人员03999');
  oldCandidate(keys[0]);
  assert.equal(instance.data.filteredOptions.length,1);
  assert.equal(instance.data.draftKeys.length,501);
  instance.toggleSelectedExpanded();
  for (const selected of [false,true]) {
    oldCandidate(keys.at(-1));
    assert.equal(instance.data.filteredOptions[0]._selected,selected);
    assert.ok(!patches.at(-1).selectedItems, '已选区刚展开也只更新变化行');
  }
  load('selectedItems', 'moreSelected', 501);
  assert.equal(instance.data.selectedItems.at(-1).selectionKey, keys.at(-1));
  instance.toggleOption({ currentTarget: { dataset: { key: keys[499], current:true } } });
  assert.equal(instance.data.selectedItems[499]._removed,true);
  oldCandidate(keys.at(-1));
  assert.equal(instance.data.selectedItems[500]._removed,true);
  oldCandidate(keys.at(-1));
  assert.equal(instance.data.selectedItems[500]._displayName,options.at(-1).name);
  assert.equal(instance.data.selectedItems.length,501,'重选应复用原有卡片位置');
  instance.toggleSelectedExpanded();
  assert.equal(instance.data.selectedItems.length,0);
  pending('');
  oldCandidate(keys.at(-1));
  assert.equal(instance.data.draftKeys.length,499, '清空搜索后立刻点击原来可见的末行仍应生效');
  assert.ok(instance.data.filteredOptions.length < 4000);
  load('filteredOptions', 'moreOptions', 4000);
  assert.equal(instance.data.filteredOptions.at(-1)._selected,false);
  assert.equal(instance.data.filteredOptions[499]._selected,false);
  instance.confirmSelection();
  assert.deepEqual(Array.from(events.at(-1).payload.keys),preselected.slice(1));
  instance._onVisibleChange(true);
  const before = instance.data.filteredOptions.length;
  hidePicker();
  more('moreOptions');
  assert.equal(instance.data.filteredOptions.length,before);
  showPicker();
  instance.setData = original;
  assert.ok(markup.includes('data-action="moreSelected"') && markup.includes('data-action="moreOptions"'));
  assert.equal((markup.match(/bindscrolltolower="onPickerAction"/g) || []).length, 2);
}
console.log('共享人员选择器逻辑测试通过');
