'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

let definition;
global.Component = component => { definition = component; };
require('../miniprogram/components/list-filter-row/list-filter-row');
delete global.Component;

function mount(range, { rangeKey = '', multiple = false, value = 0 } = {}) {
  const events = [];
  const row = {
    data: { range, rangeKey, multiple, value },
    setData(patch) { Object.assign(this.data, patch); },
    triggerEvent(name, detail) { events.push({ name, detail }); }
  };
  definition.observers['range, rangeKey, multiple'].call(row, range, rangeKey, multiple);
  const capture = index => ({
    index, choiceToken: row.data.options[index]?.choiceToken, scopeVersion: row.data.scopeVersion
  });
  const send = dataset => definition.methods.choose.call(row, { currentTarget: { dataset } });
  const choose = index => send(capture(index));
  const update = next => {
    row.data.range = next;
    definition.observers['range, rangeKey, multiple'].call(row, next, rangeKey, multiple);
  };
  return { row, choose, events, capture, send, update };
}

const picker = require('../miniprogram/locales/zh-CN/personnelPicker');
const legacy = mount([
  { label: 'Alpha · Media', departmentName: 'Alpha', value: 'g1', selected: true },
  { label: 'Media', departmentName: 'Alpha', value: 'g2' },
  { label: 'B · Research · Media', departmentName: 'B', value: 'g3' },
  { label: 'Other · Office', departmentName: 'B', value: 'g4' }
], { rangeKey: 'label', multiple: true });
assert.deepEqual(legacy.row.data.options.map(row => row.label), [
  picker.groupWithDepartment('Media', ''), 'Media', 'Research · Media', 'Other · Office'
]);
legacy.choose(1);
assert.deepEqual(legacy.events[0].detail.value, ['g1', 'g2']);
assert.equal(legacy.row.data.range[0].label, 'Alpha · Media');

const single = mount(['All', 'Department']);
assert.deepEqual(single.row.data.options.map(item => item.label), ['All', 'Department']);
single.choose(0);
assert.equal(single.events.length, 0);
single.choose(1);
assert.deepEqual(single.events[0], { name: 'change', detail: { value: '1' } });
single.row.data.value = 1;
single.choose(0);
assert.deepEqual(single.events[1].detail.value, '0');

const multiple = mount([
  { label: 'Same label', value: 'department-a', selected: true },
  { label: 'Same label', value: 'department-b', selected: false }
], { rangeKey: 'label', multiple: true });
assert.deepEqual(multiple.row.data.options.map(item => item.selected), [true, false]);
multiple.choose(1);
assert.deepEqual(multiple.events[0].detail.value, ['department-a', 'department-b']);
multiple.choose(0);
assert.deepEqual(multiple.events[1].detail.value, []);
assert.deepEqual(mount([]).row.data.options, []);

// 交替切换同名组、目录重排和关窗后收到的旧点击必须失效。
for (const multiple of [true, false]) {
  const first = {label: 'Desk', departmentName: 'D', workGroupId: 'g1', value: 'g1'};
  const second = { ...first, workGroupId: 'g2', value: 'g2' };
  const all = {label: 'All', value: ''};
  const r = mount([all, first], { rangeKey: 'label', multiple });
  const old = r.capture(1);
  r.update([all, second]);
  r.send(old);
  r.send({index: 1});
  assert.equal(r.events.length, 0);
  const now = r.capture(1);
  r.update([all, {...second,selected:false}]);
  r.send(now);
  assert.deepEqual(r.events[0].detail.value, multiple ? ['g2'] : '1');
  const reopened = mount([all, second], { rangeKey: 'label', multiple });
  reopened.send(now);
  assert.equal(reopened.events.length, 0);
  r.row.data.scopeVersion = 2;
  r.send(now);
  assert.equal(r.events.length, 1);
  r.choose(1);
  assert.equal(r.events[1].detail.scopeVersion, 2);
  for (const index of [null, false, '', ' ', [], -1, 1.5, '1e0', '0x1', 3]) {
    r.send({...r.capture(0),index});
  }
  assert.equal(r.events.length, 2);
}

const indexed = rows => Object.assign({}, rows);
const selections = [
  { label: 'M', departmentName: 'D', value: 'd1', selected: true },
  { label: 'M', departmentName: 'E', value: 'e1', selected: false }
];
const paired = mount(indexed(selections), { rangeKey: 'label', multiple: true });
assert.deepEqual(paired.row.data.options.map(row => row.departmentName), ['D', 'E']);
paired.choose('1');
paired.choose(0);
assert.deepEqual(paired.events.map(event => event.detail.value), [['d1', 'e1'], []]);
assert.deepEqual(selections.map(row => row.selected), [true, false]);
const only = mount(indexed([selections[0]]), { rangeKey: 'label', multiple: true });
only.choose(1);
only.choose(0);
assert.deepEqual(only.events.map(event => event.detail.value), [[]]);
for (const range of [[], {}, { 1: selections[0] }]) {
  const none = mount(range, { rangeKey: 'label', multiple: true });
  none.choose(0);
  assert.deepEqual(none.events, []);
  assert.deepEqual(none.row.data.options, []);
}
const indexedSingle = mount(indexed(['All', 'D']));
indexedSingle.choose(1);
indexedSingle.choose(2);
assert.deepEqual(indexedSingle.events.map(event => event.detail.value), ['1']);

const sorts = mount(['score', 'name', 'department', 'workGroup'].map(value => ({ label: value, value })), { rangeKey: 'label' });
sorts.choose(3);
assert.deepEqual(sorts.events, [{ name: 'change', detail: { value: '3' } }]);

// 全局横滑样式使 scroll-view 占满父级。它与标签直接并排时，滑到底仍会被裁掉标签宽度。
// 看板与下方的普通筛选复用同一控件。增大看板触控区域不得覆盖相邻筛选行。
const workbench = fs.readFileSync(path.resolve(__dirname, '../miniprogram/subpackages/scoring/pages/admin/adminWorkbenchStyles.wxss'), 'utf8');
const dashboardRules = Array.from(workbench.matchAll(/([^{}]+)\{([^{}]*)\}/g))
  .filter(([, selector, body]) => selector.includes('.score-dash') && /--ui-compact-(height|padding-y)\s*:/.test(body));
assert.ok(dashboardRules.length > 0);
for (const [, selector] of dashboardRules) assert.equal(selector.trim(), '.score-dash');

const component = path.resolve(__dirname, '../miniprogram/components/list-filter-row/list-filter-row');
const markup = fs.readFileSync(component + '.wxml', 'utf8').split(/\s+/).join(' ');
const styles = fs.readFileSync(path.resolve(__dirname, '../miniprogram/styles/list-filters.wxss'), 'utf8');
assert.ok(markup.includes('<view class="ui-list-filter-viewport"> <scroll-view class="ui-list-filter-scroll ui-dialog-scroll--x" scroll-x'),
  '原生筛选滚动区需要独立的剩余宽度容器');
assert.ok(markup.includes('<view class="ui-list-filter-track"> <view wx:for="{{options}}"'), '全部选项须在同一横向轨道中');
assert.match(styles, /\.ui-list-filter-label\s*\{[^}]*flex:\s*0 0 6\.25em;/, '标签列需为六个汉字和字宽取整预留空间');
assert.match(styles, /\.ui-list-filter-row\s*>\s*\.ui-list-filter-scroll,\s*\.ui-list-filter-viewport\s*\{[^}]*flex:\s*1 1 0%[^}]*width:\s*0;[^}]*min-width:\s*0;/);
assert.match(styles, /\.ui-list-filter-scroll\s*\{[^}]*width:\s*100%;/);
assert.match(styles, /\.ui-list-filter-track\s*\{[^}]*padding:\s*2px var\(--ui-label-gap\) 2px 1px;/);
assert.match(styles, /\.ui-list-filter-chip\s*\{[^}]*flex:\s*none;/);
assert.match(styles, /\.ui-list-filter-track\s*\{[^}]*width:\s*max-content;/);
assert.match(styles, /\.ui-list-filter-track\s*>\s*\.ui-list-filter-chip\s*\{[^}]*flex-wrap:\s*wrap;[^}]*max-width:\s*44vw;[^}]*white-space:\s*normal;/);
assert.match(styles, /\.ui-list-filter-track\s*>\s*\.ui-list-filter-chip\s*>\s*text\s*\{[^}]*max-width:\s*100%;[^}]*white-space:\s*normal;/);
// 520px 视口、字号放大到 150% 时，标题后的滚动区实测宽约 242px，16em 会达到 312px。
const cap = styles.match(/\.ui-list-filter-track > \.ui-list-filter-chip\s*\{\s*max-width:\s*min\(([\d.]+)vw,\s*([\d.]+)em\)/);
assert(cap && Math.min(5.2 * Number(cap[1]), 19.5 * Number(cap[2])) + 4 <= 242, '放大字号后末项仍需完整滚入可见区域');
assert.ok(markup.includes('data-choice-token="{{item.choiceToken}}"'));
assert.ok(markup.includes('data-scope-version="{{scopeVersion}}"'));
assert.equal(definition.properties.departmentContext, String);
assert.ok(markup.includes('item.departmentName && item.departmentName !== departmentContext'));
assert.ok(markup.includes('aria-label="{{item.label}} {{item.departmentName}}"'));
console.log('小程序共享筛选行通过单选、末项、清除、多选、同名不同值、空候选及横滑容器结构验证。');
