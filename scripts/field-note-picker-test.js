'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');

function mount(name, properties) {
  const filename = path.resolve(__dirname, '../miniprogram/components', name, name + '.js');
  let component;
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), {
    Component(definition) { component = definition; },
    require: createRequire(filename)
  }, { filename });
  const page = {
    ...component.methods,
    data: { ...component.data, ...properties },
    properties,
    setData(values, done) { Object.assign(this.data, values); if (done) done(); }
  };
  return { component, page };
}

test('部门默认值只在打开时生效，手动改回全部后搜索和重排不重置', () => {
  const departments = [{ id: 1, name: 'A' }, { id: 2, name: 'B' }];
  const filters = [{ key: 'departmentId', options: departments, defaultId: 2 }];
  const options = departments.map(row => ({ id: 'g' + row.id, name: 'G', departmentId: row.id, departmentName: row.name }));
  const { page, component } = mount('scoring-object-picker', { options, filters, visible: true, criterion: true });
  const open = () => component.observers['visible,value'].call(page, true, ['g1']);
  const refresh = () => component.observers['options,departments,criterion,filters'].call(page);
  open();
  assert.equal(page.data.filterRows[0].index, 2);
  assert.deepEqual(Array.from(page.data.rows, row => row.id), ['g2']);
  assert.deepEqual(Array.from(page.data.selected), ['g1']);
  page.onPickerFilter({ currentTarget: { dataset: { filter: 'departmentId' } }, detail: { value: 0 } });
  page.search({ detail: { value: 'G' } });
  departments.reverse();
  refresh();
  assert.equal(page.data.filterRows[0].index, 0);
  assert.equal(page.data.rows.length, 2);
  open();
  assert.equal(page.data.filterRows[0].index, 1);
  filters[0].options = [departments[1]];
  refresh();
  assert.equal(page.data.filterRows[0].index, 0);
  page.properties.filters = [];
  refresh();
  assert.equal(page.data.filterRows.length, 0);
  assert.equal(page.data.rows.length, 2);
});

test('候选刷新后失效项仍可移除，保留可用对象，重新加载恢复选中', () => {
  const options = [{ id: 'A', name: 'a' }, { id: 'B', name: 'b' }];
  const { page, component } = mount('scoring-object-picker', { options, filters: [], visible: true, criterion: true });
  const events = [];
  page.triggerEvent = (action, data) => events.push({action, data});
  component.observers['visible,value'].call(page, true, ['A','B']);
  page.search({ detail: { value: 'a' } });
  assert.equal(page.data.hasUnavailable, false);
  page.properties.options = [options[0]];
  page.refresh();
  assert.equal(page.data.hasUnavailable, true);
  assert.equal(page.data.selectedExpanded, true);
  assert.deepEqual(Array.from(page.data.selectedItems, item => item.selectionKey), ['B','A']);
  page.confirm();
  assert.equal(events.length, 0);
  page.toggleSelectedExpanded();
  assert.equal(page.data.selectedExpanded, false);
  page.cancel();
  assert.equal(events.at(-1).action, 'cancel');
  component.observers['visible,value'].call(page, true, ['A','B']);
  assert.equal(page.data.selectedExpanded, true);
  page.properties.options = options;
  page.refresh();
  assert.equal(page.data.hasUnavailable, false);
  assert.deepEqual(Array.from(page.data.selected), ['A','B']);
  page.properties.options = [options[0]];
  page.refresh();
  page.toggleOption({currentTarget:{dataset:{current:true,key:'B'}}});
  page.confirm();
  assert.equal(events.at(-1).action, 'confirm');
  assert.deepEqual(Array.from(events.at(-1).data.ids), ['A']);
});

test('对象选择器只在关闭时撤销搜索框定位，重开后从摘要开始', () => {
  const options = Array.from({length: 32}, (_, i) => ({id: i + 1, name: 'G' + i, departmentId: i % 2 + 1}));
  const filters = [{key: 'departmentId', options: [{id: 1, name: 'A'}, {id: 2, name: 'B'}], defaultId: 2}];
  const value = options.slice(0, 24).map(row => row.id);
  const { page, component } = mount('scoring-object-picker', {options, filters, criterion: true});
  const visible = flag => {
    page.properties.visible = flag;
    component.observers['visible,value'].call(page, flag, value);
  };
  page.setData = function(patch) {
    for (const [key, val] of Object.entries(patch)) {
      if (key === 'dialogFieldScroll.personnel') this.data.dialogFieldScroll.personnel = val;
      else this.data[key] = val;
    }
  };
  visible(true);
  page.toggleSelectedExpanded();
  assert.equal(page.data.selectedItems.length, 24);
  page.data.dialogFieldScroll = {personnel: 99};
  const focus = page._dialogFocus = {timers: []};
  page.onPickerFilter({currentTarget: {dataset: {filter: 'departmentId'}}, detail: {value: 0}});
  page.search({detail: {value: 'G1'}});
  component.observers['options,departments,criterion,filters'].call(page);
  assert.equal(page.data.filterRows[0].index, 0);
  assert.equal(page.data.dialogFieldScroll.personnel, 99);
  visible(true);
  assert.equal(page.data.dialogFieldScroll.personnel, 99);
  assert.equal(page._dialogFocus, focus);
  visible(false);
  visible(true);
  assert.equal(page.data.dialogFieldScroll.personnel, 0);
  assert.equal(page._dialogFocus, null);
  assert.equal(page.data.query, '');
  assert.equal(page.data.filterRows[0].index, 2);
  assert.equal(page.data.selectedExpanded, false);
  assert.deepEqual(Array.from(page.data.selected), value);
});

test('对象选择器切到无候选部门或搜索无匹配时仍可核对并确认先前选择', () => {
  const filters = [{key: 'departmentId', options: [{id: 1, name: 'A'}, {id: 2, name: 'B'}]}];
  const options = [{id: 3, name: 'G', departmentId: 1}];
  const {page, component} = mount('scoring-object-picker', {options, filters, visible: true, criterion: true});
  const confirmed = [];
  page.triggerEvent = (name, detail) => { if (name === 'confirm') confirmed.push(Array.from(detail.ids)); };
  component.observers['visible,value'].call(page, true, [3]);
  page.onPickerFilter({currentTarget: {dataset: {filter: 'departmentId'}}, detail: {value: 2}});
  assert.equal(page.data.hasVisibleOptions, false);
  assert.equal(page.data.canSelect, false);
  assert.equal(page.data.canClear, true);
  page.toggleSelectedExpanded();
  assert.equal(page.data.selectedItems[0].selectionKey, 3);
  page.onPickerFilter({currentTarget: {dataset: {filter: 'departmentId'}}, detail: {value: 0}});
  assert.equal(page.data.hasVisibleOptions, true);
  page.onKeywordInput({detail: {value: 'X'}});
  assert.equal(page.data.hasVisibleOptions, false);
  page.confirmSelection();
  assert.deepEqual(confirmed, [[3]]);
});

test('填写说明超过三行才能展开，短说明、换行、迟到测量和离页不遗留按钮', () => {
  const { page, component } = mount('field-note', { text: 'A' });
  const callbacks = [];
  page.createSelectorQuery = () => ({
    select() { return this; },
    fields(options, callback) { callbacks.push(callback); return this; },
    exec() {}
  });
  const render = height => callbacks.shift()({ 'line-height': '18.75px', height });
  component.lifetimes.ready.call(page);
  render(56.25);
  assert.equal(page.data.long, false);
  component.pageLifetimes.resize.call(page);
  render(75);
  assert.equal(page.data.long, true);
  page.toggle();
  assert.equal(page.data.expanded, true);
  page.measure();
  page.data.text = 'B';
  component.properties.text.observer.call(page);
  render(112);
  assert.equal(page.data.expanded, false);
  assert.equal(page.data.long, false);
  callbacks.shift()(null);
  assert.equal(page.data.long, false);
  page.measure();
  component.lifetimes.detached.call(page);
  render(112);
  assert.equal(page.data.long, false);
});

test('对象选择器隐藏或已关闭后到达的候选点击和提交不能改写草稿或写回页面', () => {
  const options = [{id: 1, name: 'A'}, {id: 2, name: 'B'}];
  const {page, component} = mount('scoring-object-picker', {
    options, criterion: true, allowClearAll: true, visible: true
  });
  const events = [];
  page.triggerEvent = (name, payload) => events.push({name, payload});
  const tap = (key, current = false) => page.toggleOption({currentTarget:{dataset:{key, current}}});
  const stale = () => {
    tap(2);
    tap(1, true);
    page.onPickerAction({currentTarget:{dataset:{action:'clearAll'}}});
    page.onKeywordInput({detail:{value:'B'}});
    page.confirmSelection();
    page.cancelSelection();
  };
  component.observers['visible,value'].call(page, true, [1]);
  component.pageLifetimes?.hide.call(page);
  stale();
  assert.deepEqual(events, []);
  assert.deepEqual(Array.from(page.data.selected), [1]);
  assert.equal(page.data.query, '');
  component.pageLifetimes.show.call(page);
  tap(2);
  page.confirmSelection();
  assert.deepEqual(Array.from(events.at(-1).payload.ids), [1, 2]);
  page.properties.visible = false;
  component.observers['visible,value'].call(page, false, []);
  stale();
  assert.deepEqual(events.map(event => event.name), ['selectionchange', 'confirm']);
  assert.deepEqual(Array.from(page.data.selected), [1, 2]);
});
