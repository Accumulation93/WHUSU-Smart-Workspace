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
  const choose = index => definition.methods.choose.call(row, { currentTarget: { dataset: { index } } });
  return { row, choose, events };
}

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

const sorts = mount(['score', 'name', 'department', 'workGroup'].map(value => ({ label: value, value })), { rangeKey: 'label' });
sorts.choose(3);
assert.deepEqual(sorts.events, [{ name: 'change', detail: { value: '3' } }]);

// 全局横滑样式使 scroll-view 占满父级。它与标签直接并排时，滑到底仍会被裁掉标签宽度。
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
console.log('小程序共享筛选行通过单选、末项、清除、多选、同名不同值、空候选及横滑容器结构验证。');
