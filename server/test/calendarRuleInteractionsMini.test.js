'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const root = path.resolve(__dirname, '../../miniprogram');
const policy = require('../src/core/services/calendarPolicy');
const controls = require('../../shared/locales/zh-CN/controlLayout');
const feedback = require('../../shared/locales/zh-CN/requestFeedback');
const relations = require('../../shared/locales/zh-CN/identityNatureRelations');
const copy = require('../../shared/locales/zh-CN/calendar');
const authorization = require('../../shared/locales/zh-CN/authorization');
const tap = (dataset, value) => ({ currentTarget: { dataset }, detail: { value } });

function mount(kind, respond, wx = {}, confirm = () => false) {
  const folder = kind === 'conditions' ? 'components/' : 'subpackages/workspace/components/';
  const file = path.join(root, folder, 'calendar-' + kind, 'calendar-' + kind + '.js');
  const local = createRequire(file), calls = [], messages = [], scrolls = [], events = [];
  let definition, revision = 0;
  const session = { getSnapshot: () => ({ contextId: 'role' }), isCurrent: () => true,
    beginRequest: () => revision, invalidateRequests: () => revision++,
    consume: () => ({ changed: false }), isRequestCurrent: (_, value) => value === revision };
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), {
    Component: value => { definition = value; },
    wx: { pageScrollTo: options => scrolls.push(options.scrollTop), ...wx },
    require(name) {
      if (name.endsWith('/orgSession')) return session;
      if (kind === 'conditions' && name.endsWith('/actionFeedback')) return reason => messages.push({reason});
      if (name.endsWith('/appToast')) return {
        showModal: options => { messages.push(options); return Promise.resolve({ confirm: confirm(options) }); },
        show: options => messages.push(options)
      };
      if (name.endsWith('/navigationBarMetrics')) return { getNavigationBarMetrics: () => ({ totalHeight: 83 }) };
      if (name.endsWith('/api')) return { getErrorText: local(name).getErrorText,
        callFunction: async request => { calls.push(request); return respond(request); } };
      return local(name);
    }
  }, { filename: file });
  const page = { ...definition.methods, _visible: true, data: { ...definition.data },
    setData(values, done) {
      for (const [key, value] of Object.entries(values)) {
        const keys = key.split(/[.\[\]]/).filter(Boolean);
        let parent = this.data;
        while (keys.length > 1) parent = parent[keys.shift()];
        parent[keys[0]] = value;
      }
      if (done) done();
    },
    createSelectorQuery() {
      return { select() { return this; }, selectViewport() { return this; }, boundingClientRect() { return this; },
        scrollOffset() { return this; }, exec(done) { done([{ top: -125 }, { scrollTop: 500 }]); } };
    },
    triggerEvent(name, detail) {
      events.push({ name, detail });
      if (name === 'change') { this.properties.value = detail.value; this.rebuild(); }
    }
  };
  return { page, session, calls, events, messages, scrolls, definition, markup: fs.readFileSync(file.slice(0, -3) + '.wxml', 'utf8') };
}

test('日程的日期导航等高，周重复和安排权限各自同排，末项可独立选中和取消', () => {
  const editor = mount('editor');
  const rules = mount('rules');
  const styles = fs.readFileSync(path.join(root, 'subpackages/workspace/pages/calendar/calendar.wxss'), 'utf8');
  assert.match(styles, /\.calendar-page \.ui-inline-control-row\s*\{[^}]*--ui-inline-control-height:\s*var\(--ui-field-control-height\)/);
  // 微信原生日历选择器可能会生成一层包裹元素。不能依赖日期表面是 picker 的直接子元素。
  assert.match(styles, /\.calendar-page \.ui-inline-control-row > picker\s*\{\s*display:\s*grid;[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)/);
  assert.match(styles, /\.calendar-page \.ui-inline-control-row \.picker-display\s*\{[^}]*display:\s*flex\s*!important;[^}]*min-height:\s*100%\s*!important;/);
  for (const [fixture, group, values, columns] of [
    [editor, 'calendar-weekdays', 'weekdays', 7],
    [rules, 'calendar-rule-permissions', 'actions', 3]
  ]) {
    assert.ok(fixture.markup.includes('class="calendar-actions ' + group + '"><view wx:for="{{' + values + '}}"'));
    const css = styles.split('.calendar-actions.' + group + ' {')[1].split('}')[0].replaceAll(' ', '');
    assert.ok(css.includes('grid-template-columns:repeat(' + columns + ',minmax(0,1fr))'));
  }
  editor.page.weekday(tap({ value: 7 }));
  assert.equal(editor.page.data.weekdays[6].selected, true);
  editor.page.weekday(tap({ value: 7 }));
  assert.equal(editor.page.data.weekdays[6].selected, false);
  rules.page.data.canCreate = true;
  rules.page.create();
  rules.page.action(tap({ key: 'cancel' }));
  assert.deepEqual(Array.from(rules.page.data.draft.actions), ['assign', 'cancel']);
  rules.page.action(tap({ key: 'cancel' }));
  assert.deepEqual(Array.from(rules.page.data.draft.actions), ['assign']);
});

function groupDirectory() {
  const departments = [{ id:'a', name:'Alpha' }, { id:'b', name:'Beta' }];
  const workGroups = ['Alpha · Media', 'Media', 'Beta · Media', 'Research · Design'].map((name, index) =>
    ({ id:'g' + index, name, departmentId:index < 2 ? 'a' : 'b' }));
  const people = workGroups.map((group, index) => ({
    personId:'p' + index, name:'Alex', assignments:[{
      id:'r' + index, departmentId:group.departmentId, departmentName:departments[index < 2 ? 0 : 1].name,
      workGroupId:group.id, workGroupName:group.name, identityCategoryName:'I1', assignmentNatureName:'N1'
    }]
  }));
  return { departments, workGroups, people, natures:[{ id:'n', name:'N1' }] };
}

const qualifiedMedia = require('../../shared/locales/zh-CN/personnelPicker').groupWithDepartment('Media', '');
for (const first of ['departmentIds', 'workGroupIds']) {
  test('跨部门同名组在选择、撤销部门和重开后始终按完整目录区分，先选 ' + first, async () => {
    const { page } = mount('conditions', null, {}, () => true);
    const metadata = groupDirectory();
    const scope = { type:'scope', natureIds:['n'], departmentIds:[], workGroupIds:[] };
    page.properties = { metadata, value:[scope], participants:true };
    page.editSource(tap({ index:0 }));
    const press = key => page.toggle(tap({ index:0, key, id:key === 'departmentIds' ? 'a' : 'g0' }));
    const options = () => Array.from(page.data.rows[0].dimensions[2].options, item => [item.name, item.departmentName]);
    const all = [[qualifiedMedia, 'Alpha'], ['Media', 'Alpha'], ['Media', 'Beta'], ['Research · Design', 'Beta']];
    await press(first);
    await press(first === 'departmentIds' ? 'workGroupIds' : 'departmentIds');
    assert.deepEqual(options(), all.slice(0, 2));
    await press('departmentIds');
    page.finishSource();
    page.editSource(tap({ index:0 }));
    assert.deepEqual(options(), all);
    assert.deepEqual(Array.from(page.data.rows[0].selectedGroups, item => item.name), [qualifiedMedia]);
    assert.deepEqual(Array.from(page.properties.value[0].workGroupIds), ['g0']);
    assert.deepEqual(Array.from(page.properties.value[0].departmentIds), []);
    assert.deepEqual(metadata, groupDirectory());
  });
}

test('人员按原始组名精确检索，确认回到条件编辑器仍区分同部门重名组且只写编号', () => {
  const pickerModel = require('../../miniprogram/components/personnel-picker/personnelPickerModel');
  const { page } = mount('conditions');
  const metadata = groupDirectory();
  page.properties = { metadata, value:[{ type:'people', personIds:[] }], participants:true };
  page.rebuild();
  page.openPicker(tap({ index:0 }));
  const options = pickerModel.normalizeOptions(page.data.people, 'person');
  const matches = pickerModel.filterOptions(options, { keyword:'Alpha · Media' });
  assert.deepEqual(matches.map(item => item.selectionKey), ['p0']);
  page.confirmPicker({ detail:{ items:options.slice(0, 3) } });
  assert.equal(page.data.pickerVisible, false);
  assert.deepEqual(Array.from(page.properties.value[0].personIds), ['p0', 'p1', 'p2']);
  assert.deepEqual(Array.from(page.data.rows[0].selectedPeople, item => item.positions[0].workGroup),
    [qualifiedMedia, 'Media', 'Media']);
  assert.equal(page.data.people[0].assignments[0].workGroupName, 'Alpha · Media');
  assert.deepEqual(metadata, groupDirectory());
});

for (const key of ['departmentIds','workGroupIds']) {
  test('切回前台或原位刷新目录后，相对条件的旧确认不再改写范围 ' + key, async () => {
    const { page, definition, events }=mount('conditions',null,{},()=>true);
    const row={type:'scope',natureIds:['n'],departmentIds:['d'],workGroupIds:['g']};
    const metadata={departments:[{id:'d',name:'A'}],workGroups:[{id:'g',name:'G',departmentId:'d'}]};
    page.properties={value:[row],metadata,participants:true};
    page.rebuild();
    const press=()=>page.same(tap({index:0,key,same:key==='departmentIds'?'sameDepartment':'sameWorkGroup'},true));
    const leave=press();
    definition.pageLifetimes.hide.call(page);
    definition.pageLifetimes.show.call(page);
    await leave;
    const refresh=press();
    metadata.departments[0].name='B';
    definition.observers['value,metadata,audience'].call(page);
    await refresh;
    assert.equal(events.filter(e=>e.name==='change').length,0);
    assert.equal(page.properties.value[0],row);
    await press();
    assert.equal(events.filter(e=>e.name==='change').length,1);
    assert.equal(page.properties.value[0][key].length,0);
    assert.equal(page.properties.value[0][key==='departmentIds'?'workGroupIds':'departmentIds'].length,1);
  });
}

test('指定人员窗口关闭、换组或人员目录改变时，不接受旧人员确认',()=>{
  const {page,definition,events}=mount('conditions');
  const start={type:'people',personIds:['p']},scope={type:'scope',natureIds:['n']};
  page.properties={value:[start],metadata:{people:[{personId:'p'},{personId:'q'}]},embedded:true,participants:true};
  const open=()=>page.openPicker(tap({index:0}));
  const confirm=()=>page.confirmPicker({detail:{items:[{personId:'q'}]}});
  const writes=()=>events.filter(e=>e.name==='change').length;
  page.rebuild();
  open();
  definition.pageLifetimes.hide.call(page);
  definition.pageLifetimes.show.call(page);
  confirm();
  assert.equal(writes(),0);
  open();
  page.properties.value=[scope];
  confirm();
  assert.equal(page.properties.value[0],scope);
  assert.equal(writes(),0);
  page.properties.value=[start];
  open();
  const removed=page.properties.metadata.people.pop();
  confirm();
  assert.equal(writes(),0);
  page.properties.metadata.people.push(removed);
  open();
  confirm();
  confirm();
  assert.equal(writes(),1);
  assert.deepEqual(Array.from(page.properties.value[0].personIds),['q']);
});

test('职能组转部门或归属缺失时，条件摘要、已选卡和移除确认一致',async()=>{
  let accept=false;
  const {page,events,messages,markup}=mount('conditions',null,{},()=>accept);
  const first={type:'scope',natureIds:['n'],departmentIds:['a'],workGroupIds:['g']};
  const group={id:'g',name:'Operations',departmentId:'b'};
  page.properties={participants:true,value:[first,{...first,sameDepartment:true,departmentIds:[]},{...first,departmentIds:[]}],
    metadata:{departments:[{id:'a',name:'A'},{id:'b',name:'B'}],workGroups:[group]}};
  page.rebuild();
  const rows=()=>page.data.rows, warning=require('../../shared/locales/zh-CN/scoringExtension').participantScope.groupMismatch;
  assert.equal(rows()[0].groupWarning,warning);
  assert.ok(rows()[0].selectedGroups[0].highlightDepartment);
  assert.ok(rows()[0].dimensions[2].options[0].highlightDepartment);
  assert.ok(markup.includes('{{warning}}') && markup.includes('<scoring-object-picker'));
  assert.ok(markup.includes('wx:if="{{!row.expanded}}" is="selected-work-groups"'));
  assert.equal(markup.split('warning:row.groupWarning,hideWarning:disabled').length - 1, 2);
  first.workGroupIds.push('g2','g3');
  page.properties.metadata.workGroups.push({...group,id:'g2',name:'Media'},{...group,id:'g3',departmentId:'removed'});
  page.rebuild();
  assert.equal(rows()[0].groupWarning,warning);
  assert.deepEqual(Array.from(rows()[0].selectedGroups, item => !!item.highlightDepartment),[true,true,false]);
  assert.ok(rows()[0].selectedGroups.every(group => !group.warning));
  first.workGroupIds.splice(1);
  page.properties.metadata.workGroups.splice(1);
  page.rebuild();
  page.openGroups(tap({index:0}));
  assert.equal(page.data.groupPicker.options[0].unavailableReason, warning);
  assert.equal(page.data.groupPicker.options[0].removeOnly, true);
  page.closeGroups();
  events.length=0;
  assert.ok(!rows()[1].groupWarning && !rows()[2].groupWarning);
  group.departmentId='removed';
  page.rebuild();
  assert.ok(!rows()[0].groupWarning);
  for(const item of [rows()[0].selectedGroups[0],rows()[0].dimensions[2].options[0]]){
    assert.equal(item.name,group.name);
    assert.ok(item.departmentName.includes(authorization.permissionUnavailable));
    assert.ok(!item.highlightDepartment);
  }
  const remove=()=>page.toggle(tap({index:0,key:'workGroupIds',id:'g'}));
  await remove();
  assert.equal(events.length,0);
  assert.ok(messages[0].content.includes(group.name)&&messages[0].content.includes(copy.unlimited));
  accept=true;
  await remove();
  assert.equal(rows()[0].selectedGroups.length,0);
  assert.equal(rows()[0].dimensions[2].options.length,0);
  assert.equal(rows()[1].selectedGroups.length,1);
});

for (const mode of ['participants', 'audience', 'targets', 'embedded']) {
  test('目录未列出的性质与身份保留在原条件，取消或过期确认不改草稿 ' + mode, async () => {
    let accept = false;
    const {page, events, messages} = mount('conditions', null, {}, () => accept);
    const old = {type:'scope', natureIds:['n','oldNature'], departmentIds:['oldDept'], identityCategoryIds:['i','oldIdentity']};
    const other = {type:'scope',natureIds:['n']};
    const metadata = { natures:[{id:'n',name:'N'}], identities:[{id:'i',name:'I',natureIds:['n']}] };
    page.properties = { value:[old,other],metadata,embedded:mode==='embedded',audience:mode==='audience',
      participants:mode==='participants'||mode==='embedded' };
    page.rebuild();
    const first = page.data.rows[0], second = page.data.rows[1], missing = authorization.permissionUnavailable;
    assert.equal(first.summary.filter(line=>line.includes(missing)).length,3);
    assert.ok(first.natures.some(row=>row.name===missing && row.selected));
    assert.ok(first.dimensions[1].options.some(row=>row.name===missing && row.selected));
    assert.equal(second.natures.length,1);
    assert.equal(second.dimensions[1].options.length,1);
    const remove = (key,id) => page.toggle(tap({index:0,key,id}));
    await remove('identityCategoryIds','oldIdentity');
    assert.ok(messages[0].content.includes(authorization.beforeChange));
    assert.ok(messages[0].content.includes(authorization.afterChange));
    assert.equal(events.length,0);
    accept=true;
    const pending = remove('natureIds','oldNature');
    page.properties.metadata={...metadata};
    await pending;
    assert.equal(events.length,0);
    const locked = remove('identityCategoryIds','oldIdentity');
    page.properties.disabled=true;
    await locked;
    assert.equal(events.length,0);
    page.properties.disabled=false;
    await remove('identityCategoryIds','oldIdentity');
    await remove('natureIds','oldNature');
    assert.equal(events.length,2);
    const updated=JSON.parse(JSON.stringify(page.properties.value));
    assert.deepEqual(updated,[{...old,identityCategoryIds:['i'],natureIds:['n']},other]);
    assert.equal(old.natureIds.length,2);
    assert.equal(old.identityCategoryIds.length,2);
  });
}

test('最后一项性质清空后仍需重选，改用与安排人相同之前能取消', async () => {
  let accept=false;
  const {page,messages,events}=mount('conditions',null,{},()=>accept);
  const source={type:'scope',natureIds:['old'],identityCategoryIds:['i']};
  page.properties={value:[source],metadata:{},participants:true};
  page.rebuild();
  const same = () => page.same(tap({index:0,key:'identityCategoryIds',same:'sameIdentity'},true));
  await same();
  assert.equal(events.length,0);
  assert.ok(messages.at(-1).content.includes(copy.sameIdentity));
  accept=true;
  await same();
  assert.equal(page.properties.value[0].sameIdentity,true);
  assert.equal(page.properties.value[0].identityCategoryIds.length,0);
  await page.toggle(tap({index:0,key:'natureIds',id:'old'}));
  assert.ok(messages.at(-1).content.includes(relations.selectNatureRequired));
  assert.equal(page.properties.value[0].natureIds.length,0);
  assert.ok(!messages.at(-1).content.includes(copy.unlimited));
});

test('身份与性质不匹配仍可辨认，清空前提示实际影响，缺失关联不会因改性质而被删除',async()=>{
  const {page,messages}=mount('conditions',null,{},()=>true);
  page.properties={value:[{type:'scope',natureIds:['n'],identityCategoryIds:['x','i']}],
    metadata:{natures:[{id:'n',name:'N'},{id:'m',name:'M'}],identities:[{id:'i',name:'I',natureIds:['other']},{id:'x',name:'X'}]}};
  page.rebuild();
  assert.ok(page.data.rows[0].summary.some(line=>line.includes('I')&&line.includes(relations.incompatible)));
  await page.toggle(tap({index:0,key:'natureIds',id:'m'}));
  assert.deepEqual(Array.from(page.properties.value[0].identityCategoryIds),['x']);
  await page.toggle(tap({index:0,key:'identityCategoryIds',id:'x'}));
  assert.ok(messages.at(-1).content.includes(copy.unlimited));
  assert.equal(page.properties.value[0].identityCategoryIds.length,0);
});

test('组织日程确认空人员条件时保留范围，补选后只写一次', async () => {
  const stage = mount('editor', ({ name }) => ({ status:'success', id:name, timezoneOffset:480 }));
  const { page, calls, messages } = stage;
  page.initialize({ date:'2026-12-26' });
  await page.load();
  page.field(tap({ field:'title' }, 'Test'));
  page.visibility(tap({}, true));
  const first = { type:'scope', natureIds:['n'], departmentIds:['a'], workGroupIds:['g'] };
  page.targets(tap({}, [first, { type:'people', personIds:[] }]));
  await page.save();
  const writes = () => calls.filter(row => row.name === 'saveCalendarEvent');
  assert.equal(writes().length, 0);
  assert.equal(messages[0].content, authorization.dimensionLabel(authorization.alternativeGroup(2),copy.participantPeopleEmpty));
  assert.equal(page.data.draft.targets[0], first);
  page.targets(tap({}, [first, { type:'people', personIds:['p'] }]));
  await Promise.all([page.save(), page.save()]);
  assert.equal(writes().length, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(writes()[0].data.targets)), [first, { type:'people', personIds:['p'] }]);
});

test('活动来源能移除最后一个参会条件，保存后回读为空', async () => {
  let stored = [{ type:'people', personIds:['p'] }];
  const { page, calls, markup } = mount('editor', ({name, data}) => {
    if (name === 'saveCalendarParticipants') stored = JSON.parse(JSON.stringify(data.targets));
    return { status:'success', version:3, canEdit:true, targets:stored };
  });
  assert.ok(markup.includes('allow-empty="{{!!sourceKind}}"'));
  page.initialize({ sourceKind:'venue_activity', sourceId:'sample' });
  await page.load();
  const form = mount('conditions').page;
  form.properties = { value:stored, metadata:{}, participants:true, allowEmpty:Boolean(page.data.sourceKind) };
  form.rebuild();
  form.remove(tap({index:0}));
  page.targets(tap({},form.properties.value));
  await page.save();
  assert.equal(calls.filter(row => row.name === 'saveCalendarParticipants').length, 1);
  await page.load();
  assert.deepEqual(page.data.draft.targets, []);
});

test('日程规则两侧的空人员条件分别提示，纠正后回读保留另一条件', async () => {
  let stored = [];
  const { page, calls, messages } = mount('rules', ({name, data}) => {
    if (name === 'saveCalendarRule') stored = [{ ...policy.normalize(data), id:'r', version:1 }];
    return { status:'success', rules:stored };
  });
  await page.load();
  page.create();
  page.name(tap({},'Test'));
  const writes = () => calls.filter(row => row.name === 'saveCalendarRule');
  for (const key of ['audience', 'targets']) {
    const other = { type:'scope', natureIds:['n'], departmentIds:['d'], workGroupIds:['g'] };
    page.conditions(tap({ key },[other, { type:'people', personIds:[] }]));
    await page.save();
    assert.equal(writes().length, 0);
    assert.equal(messages.at(-1).title, copy[key]);
    assert.equal(messages.at(-1).content, authorization.dimensionLabel(authorization.alternativeGroup(2),copy.participantPeopleEmpty));
    page.conditions(tap({ key },[other, { type:'people', personIds:[key] }]));
  }
  await page.save();
  assert.equal(writes().length, 1);
  page.edit(tap({ id:'r' }));
  for (const key of ['audience', 'targets']) {
    assert.deepEqual(Array.from(page.data.draft[key][0].workGroupIds), ['g']);
    assert.deepEqual(Array.from(page.data.draft[key][1].personIds), [key]);
  }
});

test('编辑长列表中的规则时保留草稿，选中数与保存后回读一致', async () => {
  const rule = { id: 'r', name: 'T'.repeat(80), version: 1, enabled: true, canDelete: true, canUpdate: true,
    audience: [{ type: 'scope', natureIds: ['staff'] }], targets: [{ type: 'self' }], actions: ['assign'] };
  let rows = [rule, { ...rule, id: 'r2' }], failRead = false;
  const { page, scrolls, messages, calls, markup } = mount('rules', ({ name, data }) => {
    if (name === 'saveCalendarRule') {
      rows[0] = { ...policy.normalize(data), version: 2 };
      return { status: 'success' };
    }
    assert.equal(name, 'getCalendarRules');
    return failRead ? { status: 'error', message: 'internal' } : { status: 'success', rules: rows };
  });
  await page.load();
  for (const [id, count] of [['r', 1], ['r2', 2], ['r', 1], ['r2', 0]]) {
    page.select(tap({ id }));
    assert.equal(page.data.selectedText, count ? controls.selectedItems(count) : '');
  }
  assert.ok(markup.includes('{{selectedText}}') && markup.includes('{{copy.editAudienceGroup}}'));
  page.edit(tap({ id: 'r' }));
  page.action(tap({ key: 'update' }));
  assert.deepEqual(scrolls, [292]);
  page.name(tap({}, 'Updated'));
  page.conditions(tap({ key: 'audience' }, [{ type: 'scope', natureIds: [] }]));
  await page.save();
  assert.equal(messages[0].content, relations.selectNatureRequired);
  assert.equal(page.data.notice, '');
  await page.load();
  assert.equal(calls.length, 1);
  assert.equal(page.data.draft.name, 'Updated');
  page.conditions(tap({ key: 'audience' }, [{ type: 'scope', natureIds: ['staff'] }]));
  failRead = true;
  await page.save();
  assert.equal(page.data.saved, true);
  assert.equal(page.data.failed, true);
  assert.equal(page.data.notice, feedback.readFailed);
  failRead = false;
  await page.load();
  assert.equal(page.data.rules[0].name, 'Updated');
  assert.equal(page.data.rules[0].version, 2);
  assert.equal(calls.filter(call => call.name === 'saveCalendarRule').length, 1);
});

test('来源类型未变保留数字键条件，滚动避开顶栏，嵌入弹窗只定位正文', () => {
  const { page, scrolls, events } = mount('conditions');
  page.properties = { value: [{ type: 'people', personIds: { 0: 'p' } }, { type: 'scope', natureIds: { 0: 'staff' } }],
    metadata: {}, participants: true };
  page.rebuild();
  page.typeChange(tap({ index: '0' }, '1'));
  page.typeChange(tap({ index: '1' }, '2'));
  assert.equal(events.length, 0);
  page.editSource(tap({ index: '1' }));
  page.add(tap({ type: 'people' }));
  assert.deepEqual(scrolls, [292, 292]);
  assert.deepEqual(Array.from(page.properties.value[0].personIds), ['p']);
  assert.deepEqual(Array.from(page.properties.value[1].natureIds), ['staff']);
  page.properties.embedded = true;
  page.editSource(tap({ index: '0' }));
  assert.equal(events.at(-1).name, 'reveal');
  assert.equal(events.at(-1).detail.index, 0);
  assert.deepEqual(scrolls, [292, 292]);
  page.typeChange(tap({ index: '0' }, '2'));
  assert.equal(page.properties.value[0].type, 'scope');
  assert.equal(page.properties.value[0].personIds, undefined);
});

const subscription = { status: 'success', url: 'https://example.invalid/test', server: 'example.invalid',
  username: 'fixture', password: 'fixture' };

test('订阅、停用与关闭各自对应一次手势，复制成功及失败都反馈', async () => {
  const copied = [];
  const { page, calls, messages, markup } = mount('system', ({ data }) =>
    data.action === 'create' ? subscription : { status: 'success', revoked: true },
  { setClipboardData: options => copied.push(options) });
  page.ask(tap({ action: 'create' }));
  page.ask(tap({ action: 'revoke' }));
  await page.execute();
  assert.equal(calls[0].data.action, 'create');
  for (const key of ['server', 'username', 'password', 'url']) {
    page.copy(tap({ key }));
    assert.equal(copied.at(-1).data, subscription[key]);
  }
  copied[3].fail();
  assert.equal(messages.at(-1).content, feedback.copyFailed);
  page.copy(tap({ key: 'url' }));
  copied.at(-1).success();
  assert.equal(messages.at(-1).text, copy.copied);
  page.ask(tap({ action: 'revoke' }));
  assert.equal(page.data.notice, '');
  page.close();
  await page.execute();
  assert.equal(calls.length, 1);
  assert.equal(page.data.subscription, subscription);
  page.ask(tap({ action: 'revoke' }));
  await page.execute();
  assert.equal(page.data.subscription, null);
  assert.equal(page.data.notice, copy.subscriptionRevoked);
  assert.ok(!markup.includes('copy.save'));
  assert.equal(calls.length, 2);
});

test('订阅拒绝保留有效值，结果未确认隐藏旧值，离开后不接收迟到反馈', async () => {
  for (const action of ['create', 'revoke']) {
    let reply;
    const { page, messages, calls } = mount('system', () => new Promise(resolve => { reply = resolve; }));
    page.data.subscription = subscription;
    for (const outcome of ['forbidden', 'error', 'hidden']) {
      page.ask(tap({ action }));
      const promise = page.execute();
      if (outcome === 'hidden') { page.suspend(); page.resume(); }
      await page.execute();
      reply(outcome === 'hidden' ? subscription : { status: outcome, message: 'internal' });
      await promise;
      assert.equal(page.data.busy, false);
      assert.equal(page.data.confirmation, false);
      assert.equal(page.data.subscription, outcome === 'forbidden' ? subscription : null);
      assert.equal(page.data.notice, '');
    }
    assert.equal(calls.length, 3);
    assert.equal(messages.length, 2);
    assert.equal(messages[0].content, feedback.forbidden);
    assert.equal(messages[1].title, feedback.unknownTitle);
    assert.equal(messages[1].content, action === 'create' ? copy.subscriptionResetConfirm : copy.subscriptionStopConfirm);
  }
});

for (const type of ['people','scope']) {
  test('日程重开下一项时，' + type + ' 旧确认和取消不得作用于新条件', async () => {
    const {page,events,markup} = mount('conditions',null,{},()=>true);
    const people = type === 'people';
    const source = n => people ? { type, personIds:['p'+n] }
      : { type, natureIds:['n'], departmentIds:['a'], workGroupIds:['g'+n] };
    page.properties={metadata:groupDirectory(),value:[source(0),source(1)],participants:true};
    page.rebuild();
    const open = n => page[people?'openPicker':'openGroups'](tap({index:n}));
    const close = event => page[people?'closePicker':'closeGroups'](event);
    const accept = event => page[people?'confirmPicker':'confirmGroups'](event);
    const choiceData = () => ({currentTarget:{dataset:{pickerRevision:page.data.pickerRevision}},
      detail:people ? {items:[{personId:'p0'}]} : {ids:['g0']}});
    open(0);
    const previous=choiceData();
    close();
    open(1);
    await accept(previous);
    close(previous);
    assert.deepEqual(page.properties.value, [source(0),source(1)]);
    assert.ok(people?page.data.pickerVisible:page.data.groupPicker);
    assert.equal(events.filter(event=>event.name==='change').length,0);
    await accept(choiceData());
    assert.deepEqual(Array.from(page.properties.value[1][people?'personIds':'workGroupIds']),[people?'p0':'g0']);
    assert.equal(events.filter(event=>event.name==='change').length,1);
    assert.equal(markup.split('data-picker-revision="{{pickerRevision}}"').length,3);
  });
}

for (const kind of ['editor','rules']) {
  test(kind + ' 保存中切换角色立即重读，新旧角色交换后旧响应不能清除本轮草稿和保存状态', async () => {
    let role = 'a', generation = 1, seen;
    const replies = [];
    const {page,session,calls,events} = mount(kind, request => {
      if (request.name.startsWith('save')) return new Promise(resolve => replies.push(resolve));
      const target = {type:'scope', natureIds:['n'], departmentIds:[role], identityCategoryIds:[], workGroupIds:['group-' + role]};
      const rule = {id:'rule', name:'Rule', enabled:true, version:generation, actions:['assign'], audience:[target],targets:[target]};
      return {status:'success',canEdit:true,rules:[rule],targets:[target],version:generation,
        departments:[{id:role,name:role}],workGroups:[{id:'group-'+role,name:'Group',departmentId:role}]};
    });
    session.getSnapshot = () => ({contextId:role,version:generation});
    session.consume = () => {
      const changed = seen != null && seen !== generation;
      seen = generation;
      return {changed};
    };
    const edit = () => {
      if (kind === 'rules') page.edit(tap({id:'rule'}));
      assert.equal(page.data.draft.targets[0].workGroupIds[0], 'group-' + role);
    };
    const resume = async () => { page.resume(); await new Promise(resolve => setImmediate(resolve)); };
    page.initialize({sourceKind:'venue_activity',sourceId:'record',date:'2026-12-20'});
    await resume();
    edit();
    const previous = page.save();
    assert.equal(replies.length,1);
    assert.equal(page.data.busy,true);
    for (const next of ['b','a']) {
      page.suspend();
      generation++;
      role = next;
      await resume();
      assert.equal(page.data.metadata.departments?.[0]?.id,role);
      assert.equal(page.data.busy,false);
      edit();
    }
    const current = page.save();
    assert.equal(replies.length,2);
    replies[0]({status:'success'});
    await previous;
    assert.equal(page.data.busy,true);
    assert.equal(page.data.saved,false);
    assert.equal(page.data.draft.version,3);
    assert.equal(events.filter(event=>event.name==='saved').length,0);
    replies[1]({status:'success'});
    await current;
    assert.equal(page.data.busy,false);
    assert.deepEqual(calls.filter(item=>item.name.startsWith('save')).map(item=>item.data.version),[1,3]);
    if (kind === 'editor') assert.equal(events.filter(event=>event.name==='saved').length,1);
    else assert.equal(page.data.draft,null);
  });
}

test('参会来源用与条件同次返回的部门和组，取消后仍能跨部门选择同名组并保存', async () => {
  const catalog = groupDirectory();
  const initial = {type:'scope', natureIds:['n'], departmentIds:[], identityCategoryIds:[], workGroupIds:[], sameDepartment:true};
  let saved;
  const {page:editor,calls} = mount('editor', input => {
    if (input.name === 'getCalendarParticipants') return {status:'success',canEdit:true,version:4,...catalog,targets:[saved||initial]};
    if (input.name === 'saveCalendarParticipants') saved = input.data.targets[0];
    return {status:'success',departments:[{id:'old',name:'Old'}],workGroups:[]};
  });
  editor.initialize({sourceKind:'venue_booking',sourceId:'record',date:'2026-12-20'});
  await editor.load();
  const {page} = mount('conditions',null,{},()=>true);
  page.properties = {metadata:editor.data.metadata,value:editor.data.draft.targets,participants:true};
  page.rebuild();
  const open = (id, candidates) => {
    page.openGroups(tap({index:0}));
    const group = page.data.groupPicker;
    assert.equal(group.filters[0]?.defaultId,id);
    assert.deepEqual(Array.from(group.options,item=>item.id),candidates);
    return {currentTarget:{dataset:{pickerRevision:page.data.pickerRevision}},detail:{ids:[candidates[0]]}};
  };
  const dept = tap({index:0,key:'departmentIds',id:'a'});
  const all = ['g0','g1','g2','g3'];
  page.closeGroups(open('',all));
  await page.same(tap({index:0,key:'departmentIds',same:'sameDepartment'},false));
  await page.toggle(dept);
  const stale = open('a',['g0','g1']);
  page.closeGroups(stale);
  await page.toggle(dept);
  const current = open('',all);
  await page.confirmGroups(stale);
  assert.ok(page.data.groupPicker);
  current.detail.ids=['g2'];
  await page.confirmGroups(current);
  editor.targets({detail:{value:page.properties.value}});
  await editor.save();
  assert.equal(calls.filter(request=>request.name==='saveCalendarParticipants').length,1);
  assert.deepEqual(JSON.parse(JSON.stringify(saved)),{...initial,sameDepartment:false,workGroupIds:['g2']});
  await editor.load();
  assert.equal(editor.data.draft.targets[0].workGroupIds[0],'g2');
});
