'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const calendar = require('../shared/calendarView');
const copy = require('../shared/locales/zh-CN/calendar');
const relations = require('../shared/locales/zh-CN/identityNatureRelations');
const metadata = { people: [{ personId: 'p', name: '成员甲', assignments: [] }], natures: [{ id: 'staff', name: '本会岗位' }], departments: [{ id: 'd', name: '办公室' }], identities: [], workGroups: [] };
assert.deepEqual(calendar.participantSourceSummary({ type: 'people', personIds: ['p'] }, metadata, copy, relations), [copy.participantPeopleSummary(1, '成员甲')]);
assert.deepEqual(calendar.participantSourceSummary({ type: 'people', personIds: ['missing'] }, metadata, copy, relations), [copy.participantPeopleCount.replace('{count}', '1')]);
const scope = { type: 'scope', natureIds: ['staff'], departmentIds: [], identityCategoryIds: [], workGroupIds: [], sameDepartment: true };
const lines = calendar.participantSourceSummary(scope, metadata, copy, relations);
assert(lines.includes(copy.scopeFieldLine(copy.department, copy.sameDepartment)));
assert(!lines.some(line => line.includes('查看者')));
const filename = path.resolve(__dirname, '../miniprogram/components/calendar-conditions/calendar-conditions.js');
let definition, pageScrolls = 0;
vm.runInNewContext(fs.readFileSync(filename, 'utf8'), { Component(value) { definition = value; }, require: createRequire(filename), wx: { pageScrollTo() { pageScrolls++; } }, console });
const changes = [];
const reveals = [];
const component = { ...definition.methods, data: { ...definition.data }, properties: { value: [{ type: 'people', personIds: ['p'] }, scope], metadata, participants: true, audience: false, disabled: false },
  setData(patch, callback) { Object.assign(this.data, patch); if(callback)callback(); },
  triggerEvent(name, detail) { if(name === 'reveal') reveals.push(detail); if(name === 'change') { changes.push(detail.value); this.properties.value = detail.value; this.rebuild(); } },
  createSelectorQuery() { return { select() { return this; }, boundingClientRect() { return this; }, selectViewport() { return this; }, scrollOffset() { return this; }, exec(done) { done([{ top: 100 }, { scrollTop: 0 }]); } }; }
};
const event = index => ({ currentTarget: { dataset: { index } } });
component.rebuild();assert.equal(component.data.activeIndex, -1);
assert.equal(component.data.rows[1].dimensions[0].summary,copy.sameDepartment);
assert.equal(component.data.rows[1].dimensions[1].summary,copy.unlimited);
component.editSource(event(0));assert.equal(component.data.activeIndex, 0);
component.openPicker(event(0));component.closePicker();assert.equal(changes.length, 0);
component.editSource(event(1));component.finishSource();assert.equal(changes.length, 0);
component.add({ currentTarget: { dataset: { type: 'people' } } });assert.equal(component.data.activeIndex, 2);
component.openPicker(event(2));component.confirmPicker({ detail: { items: [{ personId: 'p' }] } });
assert.equal(component.data.activeIndex, -1);assert.deepEqual(Array.from(component.properties.value[2].personIds), ['p']);
component.remove(event(2));assert.equal(component.properties.value.length, 2);assert.equal(component.properties.value[1].sameDepartment, true);
component.properties.disabled = true;const before = changes.length;component.add({ currentTarget: { dataset: { type: 'scope' } } });assert.equal(changes.length, before);
component.properties.disabled = false; component.properties.value = [{ type: 'people', personIds: ['p'] }];
component.remove(event(0)); assert.equal(component.properties.value.length, 1);
component.properties.allowEmpty = true; component.remove(event(0)); assert.equal(component.properties.value.length, 0);
component.properties.embedded = true; const previousScrolls = pageScrolls;
component.add({ currentTarget: { dataset: { type: 'people' } } });
assert.equal(pageScrolls, previousScrolls); assert.equal(reveals.at(-1).index, 0);
const indexed = values => Object.assign({}, values);
const pairs = ['d','e'].map(id => ({ id: 'a' + id, departmentId: id, departmentName: id.toUpperCase(),
  workGroupId: 'g' + id, workGroupName: 'G', identityCategoryName: 'I' }));
const input = [{ type: 'people', personIds: indexed(['p']) }, { type: 'scope', natureIds: indexed(['staff']),
  departmentIds: indexed(['e']), workGroupIds: indexed(['ge']), identityCategoryIds: indexed(['i']) }];
const beforeInput = JSON.stringify(input);
component.properties.value = input;
component.properties.metadata = {
  people: indexed([{ personId: 'p', name: 'P', assignments: indexed(pairs) }]),
  departments: indexed(pairs.map(a => ({id: a.departmentId, name: a.departmentName}))),
  workGroups: indexed(pairs.map(a => ({id: a.workGroupId, name: a.workGroupName, departmentId: a.departmentId}))),
  natures: indexed(metadata.natures), identities: indexed([{id: 'i', name: 'I', natureIds: indexed(['staff'])}])
};
component.rebuild();
assert.deepEqual(Array.from(component.data.people[0].assignments, row => row.assignmentId), ['ad','ae']);
assert.equal(component.data.rows[0].selectedPeople[0].positions.length, 2);
assert.equal(component.data.rows[1].dimensions[1].options[0].selected, true);
assert.deepEqual(Array.from(component.data.rows[1].dimensions[2].options, group => group.id), ['ge']);
assert.equal(component.data.rows[1].selectedGroups[0].departmentName, 'E');
component.openPicker(event(0));
assert.deepEqual(Array.from(component.data.selected), ['p']);
component.confirmPicker({ detail: { items: [{personId:'p'}] } });
assert.deepEqual(JSON.parse(JSON.stringify(component.properties.value)), [
  { type: 'people', personIds: ['p'] },
  { type: 'scope', natureIds: ['staff'], departmentIds: ['e'], workGroupIds: ['ge'], identityCategoryIds: ['i'] }
]);
assert.equal(JSON.stringify(input), beforeInput);

// 读取实际 WXML 的祖先条件，防止确认后收起编辑区时把名单和失效提示一起藏起来。
const markup = fs.readFileSync(filename.slice(0, -3) + '.wxml', 'utf8');
assert(!markup.includes('copy.participantSourcesHelp'));
assert(markup.includes('copy.staleReferences') && markup.includes('relations.legacyScopeHelp'));
const audit = fs.readFileSync(path.resolve(__dirname, 'ui-audit.js'), 'utf8');
const scanner = {};
vm.runInNewContext(audit.slice(audit.indexOf('function tokenizeWxml('), audit.indexOf('function scanWxml(')), scanner);
function renders(marker, row, participants) {
  const stack = [];
  for (const { raw } of scanner.tokenizeWxml(markup)) {
    if (raw.startsWith('<!--')) continue;
    if (raw.startsWith('</')) { stack.pop(); continue; }
    const guards = stack.concat(raw);
    if (raw.includes(marker)) return guards.every(tag => {
      const start = tag.indexOf(' wx:if="{{');
      if (start < 0) return true;
      const expression = tag.slice(start + ' wx:if="{{'.length, tag.indexOf('}}"', start));
      return !!vm.runInNewContext(expression, { row, participants });
    });
    if (!raw.endsWith('/>')) stack.push(raw);
  }
  assert.fail(marker);
}
const roster = 'people="{{row.selectedPeople}}"';
const missing = 'wx:if="{{row.missingPeople}}"';
const pick = 'bindtap="openPicker"';
assert.equal(component.data.rows[0].expanded, false);
assert.equal(renders(roster, component.data.rows[0], true), true);
assert.equal(renders(pick, component.data.rows[0], true), false);
component.properties.value = [{ type: 'people', personIds: ['q', 'p', 'removed'] }];
component.properties.metadata.people[1] = { personId: 'q', name: 'P', assignments: [] };
component.properties.disabled = true;
component.rebuild();
const selected = component.data.rows[0];
assert.deepEqual(Array.from(selected.selectedPeople, person => person.personId), ['q', 'p']);
assert.equal(selected.selectedPeople[1].positions.length, 2);
assert.equal(renders(roster, selected, true), true);
assert.equal(renders(missing, selected, true), true);
assert.equal(renders('wx:for="{{row.summary}}"', selected, true), false);
assert.equal(renders(pick, { ...selected, expanded: true }, true), true);
assert.equal(renders(pick, selected, false), true);
assert.equal(renders(roster, { ...selected, type: 'scope' }, true), false);
console.log('PASS 参会来源摘要、相同岗位主体、单组编辑、人员取消/确认、草稿保留及禁用写入');
