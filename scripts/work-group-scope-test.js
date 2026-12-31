'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const { walkElements } = require('./lib/wxmlElements');
const appToast = require('../miniprogram/utils/appToast');
const scope = require('../miniprogram/utils/workGroupScope');
const view = require('../miniprogram/utils/contactDirectoryView');
const picker = require('../miniprogram/locales/zh-CN/personnelPicker');
const auth = require('../miniprogram/locales/zh-CN/authorization');
const labels = require('../miniprogram/locales/zh-CN/identityNatureRelations');
const admin = 'subpackages/scoring/pages/admin/';
const departments = [{ id: 'd', name: 'D' }, { id: 'e', name: 'E' }];
const workGroups = departments.map(({ id, name }) => ({ id: id + '1', name: 'M', departmentId: id, departmentName: name }));
const metadata = { departments, workGroups, people: [], fields: [], identities: [], natures: [] };
const directory = { assignments: [], dimensions: { departmentId: departments, workGroupId: workGroups } };
const rows = departments.map(item => ({ name: item.id, department: item.name, workGroup: 'M' }));
const tap = (dataset, value) => ({ currentTarget: { dataset }, detail: { value } });

test('职能组显示与提交分离，部门前缀、同名组和原始搜索值互不混用', () => {
  const directory = { departments, workGroups: [
    { id: 'a', departmentId: 'd', name: 'D · M' },
    { id: 'b', departmentId: 'd', name: 'M' },
    { id: 'c', departmentId: 'e', name: 'E · M · T' },
    { id: 'x', departmentId: 'lost', name: 'E · Y' }
  ] };
  const original = JSON.stringify(directory);
  const display = scope.scopeDirectory(directory);
  const caption = picker.groupWithDepartment('M', '');
  assert.deepEqual(display.workGroups.map(row => row.name), [caption, 'M', 'M · T', 'E · Y']);
  assert.equal(JSON.stringify(directory), original);
  const project = scope.summaryProjector(display, 'missing');
  const { selectedGroups } = project({type:'scope', workGroupIds:['c', 'a']});
  assert.deepEqual(selectedGroups.map(row => [row.id, row.name, row.departmentName]), [['c', 'M · T', 'E'], ['a', caption, 'D']]);
  const list = scope.namedGroups([{department:'D', workGroup:'D · M'}, {department:'D', workGroup:'M'}]);
  const saved = list.find(group => group.label === 'D · M');
  assert.equal(saved.displayName, caption);
  assert.equal(scope.scopedFilter(list, 'D', saved, '').selected.label, 'D · M');
  assert.equal(scope.scopedFilter(list, 'E', saved, '').index, 0);
});

test('通讯录与日程人员选择不把部门和组名拼接成另一个可检索的岗位', () => {
  const model = require('../miniprogram/components/personnel-picker/personnelPickerModel');
  const source = ['D · M', 'M'].map((workGroupName, index) => ({
    personId: 'p' + index, name: 'person' + index,
    assignments: [{ id:'a' + index, departmentId:'d', departmentName:'D', workGroupId:'g' + index, workGroupName }]
  }));
  const people = view.peopleOptions(source);
  assert.deepEqual(people.map(row => row.assignments[0].assignmentId), ['a0','a1']);
  const rows = model.normalizeOptions(people, 'person');
  const matches = model.filterOptions(rows, { keyword:'D · M' });
  assert.deepEqual(matches.map(row => row.selectionKey), ['p0']);
  assert.equal(source[0].assignments[0].workGroupName, 'D · M');
});

function fixture(relative) {
  let definition;
  const capture = def => { definition = def; return def; };
  const filename = path.resolve(__dirname, '../miniprogram/', relative + '.js');
  const localRequire = createRequire(filename);
  const context = { Page: capture, Behavior: capture, Component: capture, module: {}, console, setTimeout, clearTimeout,
    require(id) {
      if (id.endsWith('/orgSession')) return {
        beginRequest: () => ({}), isRequestCurrent: () => true,
        getSnapshot: () => ({ orgId:'org', contextId:'admin' }), isCurrent: () => true
      };
      return localRequire(id);
    }
  };
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), context, { filename });
  return { ...(definition.methods || definition), observers: definition.observers, _active: true,
    properties: {}, data: { ...definition.data }, events: [],
    triggerEvent(name, detail) { this.events.push({ name, detail }); },
    setData(patch, callback) {
      for (const [key, value] of Object.entries(patch)) {
        const parts = key.replace(/\[(\d+)\]/g, '.$1').split('.');
        const last = parts.pop();
        parts.reduce((row, part) => row[part], this.data)[last] = value;
      }
      if (callback) callback();
    }
  };
}

test('活动组件接收微信数字键对象后仍按部门限定同名职能组，并能识别对象的所属部门', () => {
  const panel = fixture(admin + 'components/activityPanel/activityPanel');
  const dictionaries = {
    departments: { 0: { id: 'A', name: 'First' }, 1: { id: 'B', name: 'Second' } },
    workGroups: { 0: { id: 'a1', name: 'Group', departmentId: 'A' }, 1: { id: 'b1', name: 'Group', departmentId: 'B' } }
  };
  const form = { visibility: { conditionGroups: { 0: {
    departmentIds: { 0: 'B' }, workGroupIds: { 0: 'b1' }, identityCategoryIds: {}, natureIds: {}
  } } } };
  panel.observers['activityVisibilityDictionaries.**'].call(panel, dictionaries);
  assert.equal(panel.data.sourceDepartments['g-a1'], 'First');
  assert.equal(panel.data.sourceDepartments['g-b1'], 'Second');
  panel.observers['activityForm.**, activityVisibilityDictionaries.**'].call(panel, form, dictionaries);
  const [group] = panel.data.visibilityGroupRows;
  const options = group.dimensions.find(item => item.key === 'workGroupIds').options;
  assert.deepEqual(Array.from(options, row => [row.id, row.departmentName, row.selected]), [['b1','Second',true]]);
  panel.observers['activityVisibilityDictionaries.**'].call(panel, {});
  assert.deepEqual(Object.keys(panel.data.sourceDepartments), []);
});

test('活动可见范围中调走的组可移除但不能重新选入，保存回读保留原同名组编号和岗位', async t => {
  const panel = fixture(admin + 'components/activityPanel/activityPanel');
  const activity = fixture(admin + 'modules/activityBehavior');
  const group = { natureIds:['n'], departmentIds:['d'], identityCategoryIds:[], workGroupIds:['legacy','e1'] };
  const dictionaries = { departments, workGroups:[workGroups[0], { id:'legacy', name:'D · M', departmentId:'d' },
    { id:'e1', name:'E · M', departmentId:'e' }, { id:'e2', name:'Other', departmentId:'e' }] };
  const visibility = { mode:'specified', assignmentIds:['a'], conditionGroups:[group] };
  Object.assign(activity.data, { authorizationEnforced:true, actionCapabilities:{ 'scoring.activities.update':true },
    activityForm:{ id:'old', name:'Activity', visibility }, activityVisibilityDictionaries:dictionaries, loadingMap:{} });
  const render = () => {
    panel.observers['activityForm.**, activityVisibilityDictionaries.**'].call(panel, activity.data.activityForm, dictionaries);
    return panel.data.visibilityGroupRows[0].dimensions[3].options;
  };
  const choose = id => activity.toggleActivityVisibilityCondition(tap({ index:0, key:'workGroupIds', id }));
  const messages = [];
  t.mock.method(appToast, 'showModal', options => { messages.push(options.content); });
  t.mock.method(appToast, 'showToast', () => {});
  assert.deepEqual(Array.from(render(), row => [row.id, row.name, row.departmentName, row.selected]), [
    ['d1', 'M', 'D', false], ['legacy', picker.groupWithDepartment('M', ''), 'D', true], ['e1', 'M', 'E', true]
  ]);
  choose('e1');
  choose('e1');
  assert.equal(messages.length, 1);
  assert.deepEqual(Array.from(render(), row => row.id), ['d1','legacy']);
  let saved;
  activity.setLoading = (key, value) => { activity.data.loadingMap[key] = value; };
  activity.callCloud = async (name, payload) => {
    if (name === 'saveScoreActivity') saved = JSON.parse(JSON.stringify(payload));
    if (name === 'listScoreActivities') return { status:'success', list:[saved] };
    return { status:'success' };
  };
  await activity.saveActivity();
  assert.deepEqual(activity.data.activityList[0].visibility, { ...visibility, conditionGroups:[{ ...group, workGroupIds:['legacy'] }] });
  assert.equal(dictionaries.workGroups[1].name, 'D · M');
});

test('unrestricted, stale and same modes never remove an unknown selection', () => {
  const ids = ['d1', 'missing'];
  for (const departments of [[], null, 'same', ['d']]) {
    let value;
    scope.reconcile(departments, ids, workGroups, kept => { value = kept; });
    assert.equal(value, ids);
  }
  assert.deepEqual(scope.retain(ids, scope.conflicts(['e'], ids, workGroups)), ['missing']);
  assert.equal(scope.retain('same', scope.conflicts(['e'], 'same', workGroups)), 'same');
});

test('日程和通讯录折叠时分别展示两个同名组的部门，保留同岗位、失效项和原始条件', () => {
  const clauses = [
    {type:'scope', natureIds:[], workGroupIds:['e1','d1']},
    {type:'scope', natureIds:[], workGroupIds:[], sameWorkGroup:true},
    {type:'scope', natureIds:[], workGroupIds:['old']}
  ];
  const before = JSON.stringify(clauses);
  const dictionary = {...metadata, workGroups:workGroups.map(({ id, name, departmentId })=>({id,name,departmentId}))};
  const calendar = fixture('components/calendar-conditions/calendar-conditions');
  calendar.properties = { metadata:dictionary, value:clauses, participants:true };
  calendar.rebuild();
  const contacts = fixture('components/contact-directory/contact-directory');
  contacts._metadata=dictionary;
  contacts.data.draft={audience:clauses,targets:clauses,fieldIds:[]};
  contacts.refreshEditor();
  for (const rows of [calendar.data.rows,...contacts.data.sections.map(section=>section.clauses)]) {
    assert.deepEqual(Array.from(rows[0].selectedGroups,option=>[option.id,option.name,option.departmentName]),[
      ['e1','M','E'],['d1','M','D']
    ]);
    assert.equal(rows[1].selectedGroups.length,0);
    assert.equal(rows[2].selectedGroups[0].id,'old');
    assert.notEqual(rows[2].selectedGroups[0].name,'old');
    assert.ok(rows[2].selectedGroups[0].name);
    assert.ok(!(rows[0].summary || rows[0].lines).some(line=>line.includes('M')));
  }
  assert.equal(calendar.data.rows[0].summary.length,0);
  assert.equal(calendar.data.rows[1].dimensions[2].summary,calendar.data.copy.sameWorkGroup);
  assert.equal(JSON.stringify(clauses),before);
});

test('calendar, contact rules and visibility ask before clearing conflicting groups', async t => {
  let confirm = false;
  const messages = [];
  t.mock.method(appToast, 'showModal', async options => { messages.push(options); return { confirm }; });
  const clause = () => ({ type: 'scope', departmentIds: [], workGroupIds: ['d1', 'e1'] });
  const calendar = fixture('components/calendar-conditions/calendar-conditions');
  calendar.properties = { metadata, value: [clause()] };
  const contacts = fixture('components/contact-directory/contact-directory');
  contacts._metadata = metadata;
  contacts.blocked = () => false;
  contacts.refreshEditor = () => {};
  contacts.data.draft = { targets: [clause()], audience: [clause()] };
  const activity = fixture(admin + 'modules/activityBehavior');
  activity.data.isSuperAdmin = true;
  activity.data.activityForm = { visibility: { conditionGroups: [clause()] } };
  activity.data.activityVisibilityDictionaries = metadata;
  const event = tap({ index: 0, key: 'departmentIds', id: 'e' });
  for (confirm of [false, true]) {
    await calendar.toggle(event);
    for (const section of ['targets', 'audience']) await contacts.toggleChoice(tap({ ...event.currentTarget.dataset, section }));
    await activity.toggleActivityVisibilityCondition(event);
    if (!confirm) assert.equal(calendar.events.length, 0);
    else calendar.properties.value = calendar.events[0].detail.value;
    for (const item of [calendar.properties.value[0], contacts.data.draft.targets[0], contacts.data.draft.audience[0], activity.data.activityForm.visibility.conditionGroups[0]]) {
      assert.deepEqual(Array.from(item.departmentIds), confirm ? ['e'] : []);
      assert.deepEqual(Array.from(item.workGroupIds), confirm ? ['e1'] : ['d1', 'e1']);
    }
  }
  assert.equal(messages.length, 8);
  for (const modal of messages) {
    assert.equal(modal.title, labels.clearIncompatibleSelection);
    const group = auth.dimensionLabel(picker.workGroup, 'M') + '\n' + auth.dimensionLabel(auth.fieldLabels.departmentId, 'D');
    assert.equal(modal.content, group);
  }
  calendar.rebuild();
  assert.deepEqual(Array.from(calendar.data.rows[0].dimensions[2].options, option => option.id), ['e1']);
  const panel = fixture(admin + 'components/activityPanel/activityPanel');
  panel.observers['activityForm.**, activityVisibilityDictionaries.**'].call(panel, activity.data.activityForm, metadata);
  assert.deepEqual(Array.from(panel.data.visibilityGroupRows[0].dimensions[3].options, option => option.id), ['e1']);
});


test('scope changes keep relative conditions and orphan groups, and never narrow by a removed department', () => {
  const orphan = { id: 'past', name: 'M', departmentId: 'removed' };
  const catalog = { ...metadata, workGroups: [...workGroups, orphan] };
  const previous = { ...view.blankClause('scope'), departmentIds: ['d','e'], workGroupIds: ['d1','e1','past'] };
  const copy = require('../miniprogram/locales/zh-CN/calendar');
  const text = { copy, auth, relations: labels, picker };
  const relative = { ...previous, sameWorkGroup: true, workGroupIds: [] };
  const dimension = { key: 'workGroupIds', options: 'workGroups' };
  assert.deepEqual(view.scopeChange(catalog, relative, 'departmentIds', 'd', text), { patch: { departmentIds: ['e'] } });
  assert.equal(view.scopeChange(catalog, relative, 'workGroupIds', 'e1', text), null);
  const moved = view.scopeChange(catalog, previous, 'departmentIds', 'd', text);
  assert.deepEqual(moved.patch, { departmentIds: ['e'], workGroupIds: ['e1','past'] });
  assert.equal(moved.dialog.body, [auth.dimensionLabel(copy.workGroup, 'M'), auth.dimensionLabel(auth.fieldLabels.departmentId, 'D')].join('\n'));
  const options = view.scopeOptions(catalog, { ...previous, ...moved.patch }, dimension, auth.unavailableReference);
  assert.deepEqual(options.map(option => option.id), ['e1', 'past']);
  assert.equal(options[1].name, auth.unavailableReference);
  const partial = view.scopeChange(catalog, { ...previous, ...moved.patch }, 'workGroupIds', 'past', text);
  const [before, after] = partial.dialog.body.split(auth.afterChange);
  assert.ok(before.includes(auth.unavailableReference) && !after.includes(auth.unavailableReference));
  assert.ok(before.includes('E') && after.includes('E') && !after.includes(copy.unlimited));
  const incompatible = { ...previous, departmentIds: ['e'], workGroupIds: ['d1'] };
  const ineligible = view.scopeOptions(catalog, incompatible, dimension, auth.unavailableReference);
  assert.deepEqual(ineligible.map(option => option.id), ['d1','e1']);
  const cleared = view.scopeChange(catalog, incompatible, 'workGroupIds', 'd1', text);
  assert.ok(cleared.dialog.body.includes(auth.dimensionLabel(copy.workGroup, copy.unlimited)));
  assert.deepEqual(cleared.patch, { workGroupIds: [] });
  assert.equal(view.scopeChange(catalog, { ...incompatible, ...cleared.patch }, 'workGroupIds', 'd1', text), null);
});

for (const editor of ['calendar', 'audience', 'targets']) {
  const setup = clauses => {
    const calendar = editor === 'calendar';
    const instance = fixture(calendar ? 'components/calendar-conditions/calendar-conditions' : 'components/contact-directory/contact-directory');
    const source = { ...metadata, workGroups: workGroups.map(({ id, name, departmentId }) => ({ id, name, departmentId })) };
    const blank = () => [{ type: 'self' }];
    instance.properties = { metadata: source, value: clauses };
    instance._metadata = source;
    instance.data.draft = { audience: blank(), targets: blank(), fieldIds: [], [editor]: clauses };
    const read = () => calendar ? instance.properties.value : instance.data.draft[editor];
    const click = async (key, id, index = 0) => {
      const event = tap({ key, id, index, section: editor });
      if (!calendar) return instance.toggleChoice(event);
      await instance.toggle(event);
      if (instance.events.length) instance.properties.value = instance.events.pop().detail.value;
    };
    const choices = key => {
      if (calendar) instance.rebuild();
      else instance.refreshEditor();
      const row = calendar ? instance.data.rows[0] : instance.data.sections.find(item => item.key === editor).clauses[0];
      const dimension = row.dimensions.find(item => item.key === key);
      return Array.from(dimension.choices || dimension.options, item => [item.id, item.name, item.selected]);
    };
    const remove = index => {
      instance[calendar ? 'remove' : 'removeClause'](tap({ section: editor, index }));
      if (calendar) instance.properties.value = instance.events.pop().detail.value;
    };
    return { instance, click, choices, read, remove };
  };
  const clause = (deps, groups) => ({ ...view.blankClause('scope'), natureIds: ['staff'], departmentIds: deps, workGroupIds: groups });
  const plain = value => JSON.parse(JSON.stringify(value));
  test(editor + ': 职能组按明确部门预填，取消不写，确认只传编号，原始组名可搜索', async () => {
    const original = clause(['d'], []);
    const { instance, read } = setup([original]);
    const raw = instance._metadata;
    raw.workGroups[0].name = 'D · M';
    if (editor !== 'calendar') instance._metadata = { ...raw, ...scope.scopeDirectory(raw) };
    const open = () => {
      instance.openGroups(tap({section:editor,index:0}));
      const data = instance.data.groupPicker;
      const dialog = fixture('components/scoring-object-picker/scoring-object-picker');
      dialog.properties = { ...data, criterion:true, filteredBulk:true };
      dialog.observers['visible,value'].call(dialog,true,data.value);
      return dialog;
    };
    const first = open();
    assert.equal(first.data.filterRows[0].index,1);
    first.search(tap({},'D · M'));
    assert.deepEqual(Array.from(first.data.rows, row => row.id),['d1']);
    first.selectAll();
    instance.closeGroups();
    assert.deepEqual(read()[0].workGroupIds,[]);
    const second = open();
    assert.deepEqual(Array.from(second.data.selected),[]);
    second.toggleOption(tap({key:'d1'}));
    second.confirm();
    await instance.confirmGroups(second.events.at(-1));
    const value = editor === 'calendar' ? instance.events.find(e => e.name === 'change').detail.value : read();
    assert.deepEqual(plain(value[0]),clause(['d'],['d1']));
    assert.deepEqual(instance.events.filter(e => e.name === 'pickerchange').map(e => e.detail.visible),[true,false,true,false]);
    for (const [ids,same,index] of [[['d','e'],false,0],[[],false,0],[['d'],true,0],[['none'],false,undefined]]) {
      read()[0].departmentIds = ids;
      read()[0].sameDepartment = same;
      const dialog = open();
      assert.equal(dialog.data.filterRows[0]?.index,index);
      if (same) assert.equal(dialog.data.rows.length,2);
      instance.closeGroups();
    }
  });
  test(editor + ': 旧组只能移除，清空须确认，拒绝和迟到的确认不改变草稿', async t => {
    const original = clause(['e'], ['d1','lost']);
    const { instance, read } = setup([original]);
    const messages = [];
    let accept=false, mutate;
    t.mock.method(appToast, 'showModal', async dialog => {
      messages.push(dialog);
      if (mutate) mutate();
      return {confirm:accept};
    });
    const remove = async () => {
      instance.openGroups(tap({section:editor,index:0}));
      const data = instance.data.groupPicker;
      const dialog = fixture('components/scoring-object-picker/scoring-object-picker');
      dialog.properties = { ...data, criterion:true, filteredBulk:true };
      dialog.observers['visible,value'].call(dialog,true,data.value);
      assert.equal(dialog.data.hasUnavailable,true);
      assert.deepEqual(Array.from(dialog.data.rows,row=>row.id),['e1']);
      for (const key of ['d1','lost']) dialog.toggleOption(tap({key,current:true}));
      dialog.onPickerFilter(tap({filter:'departmentId'},0));
      dialog.selectAll();
      assert.deepEqual(Array.from(dialog.data.selected),['e1']);
      dialog.clear();
      dialog.confirm();
      await instance.confirmGroups(dialog.events.at(-1));
    };
    await remove();
    assert.ok(messages[0].content.includes(auth.afterChange));
    assert.deepEqual(read()[0].workGroupIds,['d1','lost']);
    accept=true;
    mutate=()=>{read()[0].natureIds=['changed'];};
    await remove();
    assert.deepEqual(read()[0].workGroupIds,['d1','lost']);
    mutate=null;
    await remove();
    const value = editor === 'calendar' ? instance.events.find(e => e.name === 'change').detail.value : read();
    assert.deepEqual(plain(value[0].workGroupIds),[]);
    assert.deepEqual(plain(value[0].natureIds),['changed']);
  });
  if (editor !== 'audience') {
    test(editor + ': relative modes confirm replacements and clearing, ignoring late confirmations', async t => {
      const second = clause(['d'], ['d1']);
      const { instance, choices, read } = setup([clause(['d','e'], ['d1','e1']), second]);
      const copy = instance.data.copy, requests = [];
      let accept = false, mutate;
      t.mock.method(appToast, 'showModal', async options => {
        requests.push(options);
        if (mutate) mutate();
        return { confirm: accept };
      });
      const switchTo = async (key, same, enabled) => {
        const event = tap({ section: editor, index: 0, key, same }, enabled);
        if (editor !== 'calendar') return instance.sameChange(event);
        await instance.same(event);
        if (instance.events.length) instance.properties.value = instance.events.pop().detail.value;
      };
      for (const [key, same, label] of [['workGroupIds','sameWorkGroup',copy.workGroup], ['departmentIds','sameDepartment',copy.department]]) {
        choices(key);
        const previous = plain(read()[0]);
        for (const enabled of [true,false]) {
          for (accept of [false,true]) {
            const count = requests.length;
            await switchTo(key,same,enabled);
            assert.equal(requests.length, count + 1);
            const dialog = requests.at(-1);
            assert.equal(dialog.title, label);
            assert.ok(dialog.content.includes(auth.dimensionLabel(label, copy[same])));
            if (enabled) {
              for (const name of ['D','E']) assert.ok(dialog.content.includes(name));
            } else assert.ok(dialog.content.includes(auth.dimensionLabel(label, copy.any || copy.unlimited)));
            assert.equal(Boolean(read()[0][same]), accept ? enabled : !enabled);
            assert.deepEqual(plain(read()[0][key]), !accept && enabled ? previous[key] : []);
            assert.deepEqual(plain(read()[1]),second);
          }
        }
        const count = requests.length;
        await switchTo(key,same,true);
        assert.equal(requests.length,count);
        assert.equal(read()[0][same],true);
      }
      mutate = () => { read()[0].natureIds = ['changed']; };
      await switchTo('workGroupIds','sameWorkGroup',false);
      assert.equal(read()[0].sameWorkGroup,true);
      assert.deepEqual(plain(read()[0].natureIds), ['changed']);
    });
  }
  test(editor + ': stale choices remain removable without adding missing or out-of-scope values', async t => {
    let accept = false;
    const messages = [];
    t.mock.method(appToast, 'showModal', async options => { messages.push(options); return { confirm: accept }; });
    const { instance, read, click, choices } = setup([clause(['removed'], ['old']), clause(['d'], ['d1'])]);
    const previous = plain(read());
    if (editor !== 'calendar') {
      instance.typeChange(tap({ section: editor, index: 1 }, 1));
      assert.deepEqual(plain(read()), previous);
    }
    assert.deepEqual(choices('departmentIds').at(-1), ['removed', auth.unavailableReference, true]);
    assert.deepEqual(choices('workGroupIds'), [['old', auth.unavailableReference, true]]);
    await click('workGroupIds', 'old');
    assert.deepEqual(plain(read()), previous);
    assert.equal(messages.length, 1);
    assert.ok(messages[0].content.includes(auth.afterChange));
    assert.ok(!messages[0].content.includes('old'));
    accept = true;
    await click('workGroupIds', 'old');
    await click('departmentIds', 'removed');
    assert.deepEqual(plain(read()), [clause([], []), previous[1]]);
    assert.deepEqual(choices('workGroupIds').map(row => row[0]), ['d1', 'e1']);
    assert.deepEqual(choices('departmentIds').map(row => row[0]), ['d', 'e']);
    assert.equal(view.scopeChange(metadata, read()[0], 'departmentIds', 'removed'), null);
    assert.equal(view.scopeChange(metadata, read()[0], 'workGroupIds', 'old'), null);
    assert.equal(view.scopeChange(metadata, read()[1], 'workGroupIds', 'e1'), null);
    const orphan = { ...metadata, workGroups: [{ id: 'old', name: 'M', departmentId: 'missing' }] };
    assert.equal(view.scopeChange(orphan, read()[0], 'workGroupIds', 'old'), null);
    assert.deepEqual(view.scopeOptions(orphan, read()[0], { key: 'workGroupIds' }, auth.unavailableReference), []);
  });
  test(editor + ': removing one department handles only its group, manual clears are confirmed, stale replies are ignored', async t => {
    let response = false;
    const messages = [];
    t.mock.method(appToast, 'showModal', async options => { messages.push(options); return { confirm: await response }; });
    const previous = [clause(['d', 'e'], ['d1', 'e1', 'old']), clause(['d'], ['d1'])];
    const { read, click, remove } = setup(plain(previous));
    await click('departmentIds', 'd');
    assert.deepEqual(plain(read()), previous);
    assert.ok(messages[0].content.includes(auth.dimensionLabel(auth.fieldLabels.departmentId, 'D')));
    assert.ok(!messages[0].content.includes(auth.dimensionLabel(auth.fieldLabels.departmentId, 'E')));
    response = true;
    await click('departmentIds', 'd');
    assert.deepEqual(plain(read()), [clause(['e'], ['e1', 'old']), previous[1]]);
    await click('workGroupIds', 'old');
    response = false;
    await click('workGroupIds', 'e1');
    assert.deepEqual(plain(read())[0], clause(['e'], ['e1']));
    assert.equal(messages.at(-1).title, auth.removeCondition);
    response = true;
    await click('workGroupIds', 'e1');
    assert.deepEqual(plain(read())[0], clause(['e'], []));
    let finish;
    response = new Promise(resolve => { finish = resolve; });
    const pending = click('departmentIds', 'e');
    remove(0);
    finish(true);
    await pending;
    assert.deepEqual(plain(read()), [previous[1]]);
  });
}

test('authorization and profile applicability distinguish same-name groups, remove an empty optional dimension only on confirmation', async t => {
  let confirm = false;
  t.mock.method(appToast, 'showModal', async () => ({ confirm }));
  const auth = fixture('subpackages/org/components/authorization-dimensions/authorization-dimensions');
  auth.properties = { directory, value: { workGroupId: ['d1'] } };
  const profile = fixture(admin + 'components/hrProfileApplicability/hrProfileApplicability');
  profile.properties.canEdit = true;
  profile._snapshot = { dimensions: directory.dimensions, fields: [{ rules: [{ workGroupId: ['d1'] }] }] };
  profile.select(0);
  profile.chooseDimension(tap({}, 1));
  for (confirm of [false, true]) {
    await auth.choose(tap({ key: 'departmentId', id: 'e' }));
    await profile.toggleOption(tap({ id: 'e' }));
    assert.equal(auth.events.length, confirm ? 1 : 0);
    if (confirm) auth.properties.value = auth.events[0].detail.value;
    for (const item of [auth.properties.value, profile._rules[0]]) {
      assert.deepEqual(JSON.parse(JSON.stringify(item)), confirm ? { departmentId: ['e'] } : { workGroupId: ['d1'] });
    }
  }
  auth.refresh();
  profile.chooseDimension(tap({}, 3));
  assert.deepEqual(Array.from(auth.data.groups[3].items, choice => choice.id), ['e1']);
  assert.deepEqual(Array.from(profile.data.options, choice => choice.departmentName), ['E']);
});

test('补充资料范围按部门更新同名组，清空恢复目录，失效部门和组只能取消', () => {
  const profile = fixture(admin + 'components/hrProfileApplicability/hrProfileApplicability');
  const rule = { departmentId: ['d', 'old-dept'], workGroupId: ['old-group', 'e1'] };
  profile.properties.canEdit = true;
  profile._snapshot = { dimensions: directory.dimensions, fields: [{ rules: [rule] }] };
  profile.select(0);
  const choose = index => profile.chooseDimension(tap({}, index));
  const toggle = id => profile.toggleOption(tap({ id }));
  const ids = () => Array.from(profile.data.options, item => item.id);
  choose(3);
  assert.deepEqual(ids(), ['d1', 'e1', 'old-group']);
  assert.equal(profile.data.options[1].checked, true);
  assert.equal(profile.data.options[2].name, auth.unavailableReference);
  assert.equal(profile.data.options[2].checked, true);
  assert.equal(profile.data.dirty, false);
  toggle('old-group');
  toggle('old-group');
  toggle('e1');
  toggle('e1');
  assert.deepEqual(ids(), ['d1']);
  assert.equal(profile._rules[0].workGroupId, undefined);
  choose(1);
  assert.deepEqual(ids(), ['d', 'e', 'old-dept']);
  assert.equal(profile.data.options[2].name, auth.unavailableReference);
  toggle('old-dept');
  toggle('old-dept');
  toggle('d');
  choose(3);
  assert.deepEqual(ids(), ['d1', 'e1']);
  choose(1);
  toggle('e');
  choose(3);
  assert.deepEqual(ids(), ['e1']);
  toggle('e1');
  assert.deepEqual(JSON.parse(JSON.stringify(profile._rules)), [{ departmentId: ['e'], workGroupId: ['e1'] }]);
  assert.deepEqual(rule, { departmentId: ['d', 'old-dept'], workGroupId: ['old-group', 'e1'] });
  profile._snapshot = { dimensions: {}, fields: [{ rules: [rule] }] };
  profile.select(0);
  for (const index of [1, 3]) {
    choose(index);
    assert.deepEqual(ids(), []);
  }
  assert.equal(profile.data.dirty, false);
});

test('authorization retains indexed role selections and department-dependent groups', async t => {
  const indexed = list => Object.assign({}, list);
  const auth = fixture('subpackages/org/components/authorization-dimensions/authorization-dimensions');
  const value = { natureId: indexed(['n']), departmentId: indexed(['d']), identityCategoryId: indexed(['i']), workGroupId: indexed(['d1']) };
  const source = JSON.stringify(value);
  auth.properties = { relative: true, value, directory: { assignments: {}, dimensions: {
    departmentId: indexed(departments), workGroupId: indexed(workGroups),
    natureId: indexed([{id:'n',name:'N'}]), identityCategoryId: indexed([{id:'i',name:'I',natureIds:indexed(['n'])}])
  } } };
  auth.refresh();
  assert.equal(auth.data.natureMissing, false);
  assert.ok(auth.data.groups.every(row => row.summary === auth.data.ui.selectionCount(1)));
  assert.equal(auth.data.groups[2].items[0].incompatible, false);
  assert.deepEqual(Array.from(auth.data.groups[3].items, row => [row.id, row.selected]), [['d1',true]]);
  await auth.choose(tap({ key:'departmentId',id:'e' }));
  assert.deepEqual(JSON.parse(JSON.stringify(auth.events.pop().detail.value)), {
    natureId:['n'],departmentId:['d','e'],identityCategoryId:['i'],workGroupId:['d1']
  });
  assert.equal(JSON.stringify(value),source);
  auth.properties.value = { ...value, departmentId:indexed(['d','e']), natureId:'same' };
  t.mock.method(appToast, 'showModal', async () => ({ confirm:false }));
  await auth.choose(tap({ key:'departmentId',id:'d' }));
  assert.equal(auth.events.length,0);
  await auth.choose(tap({ key:'workGroupId',id:'e1' }));
  assert.deepEqual(JSON.parse(JSON.stringify(auth.events.pop().detail.value)), {
    natureId:'same',departmentId:['d','e'],identityCategoryId:['i'],workGroupId:['d1','e1']
  });
  auth.properties.value = { ...value, departmentId:{1:'d'} };
  auth.choose(tap({ key:'departmentId',id:'e' }));
  assert.equal(auth.events.length,0);
});

test('contact tags, HR directory and allocations keep selections across a department reset', () => {
  const contacts = fixture('components/contact-directory/contact-directory');
  contacts._groups = [{ items: workGroups.map(row => {
    const item = { ...row, workGroupId: row.id, workGroupName: row.name };
    return { ...item, tags: view.contactTags(item) };
  }) }];
  const filtered = contacts.directoryFilterState('', ['department:e', 'workGroup:e1', 'workGroup:d1']);
  assert.deepEqual(Array.from(filtered.selectedTags), ['department:e', 'workGroup:e1']);
  assert.equal(filtered.groups[0].items.length, 1);
  assert.equal(filtered.tagGroups.find(row => row.key === 'workGroup').options.length, 1);
  const hr = fixture(admin + 'modules/hrInfoBehavior');
  hr.data.hrProfileFilters = { workGroups: ['d1', 'e1'], departments: [] };
  hr.data.hrProfileFilterOptions = { workGroups: workGroups.map(row => ({ departmentId: row.departmentId, value: row.id })) };
  hr.refreshHrProfileRows = () => {};
  hr.onHrProfileFilterGroupChange(tap({ field: 'departments' }, ['e']));
  hr.clearHrProfileFilterChip(tap({ category: 'departments', value: 'e' }));
  assert.deepEqual(Array.from(hr.data.hrProfileFilters.workGroups), ['e1']);
  const allocations = fixture('subpackages/org/pages/authorization/authorization');
  allocations._state = { rules: [], schemes: [], catalog: [] };
  allocations._directory = directory;
  allocations.refreshCards();
  const choose = (key, index) => allocations.filterAllocations(tap({ key }, index));
  choose('workGroupId', 2);
  choose('departmentId', 2);
  assert.equal(allocations.data.allocationFilterFields.find(item => item.key === 'workGroupId').options.length, 2);
  choose('departmentId', 0);
  assert.equal(allocations.data.allocationFilters.workGroupId, 'e1');
  choose('departmentId', 1);
  assert.equal(allocations.data.allocationFilters.workGroupId, undefined);
});

test('权限分配跳过只有全部的条件，保留单个实际选项和清空入口', () => {
  const page = fixture('subpackages/org/pages/authorization/authorization');
  page._state = { rules: [], schemes: [], catalog: [] };
  page._directory = { assignments: [], dimensions: { departmentId: departments, workGroupId: [workGroups[0]] } };
  const field = key => page.data.allocationFilterFields.find(item => item.key === key);
  page.refreshCards();
  assert.equal(field('schemeId'), undefined);
  assert.equal(field('application'), undefined);
  assert.equal(field('workGroupId').options.length, 2);
  assert.equal(field('departmentId').more, true);
  page.filterAllocations(tap({ key: 'workGroupId' }, 1));
  assert.equal(field('workGroupId').index, 1);
  page.filterAllocations(tap({ key: 'departmentId' }, 2));
  assert.equal(field('workGroupId'), undefined);
  assert.equal(page.data.allocationFilters.workGroupId, undefined);
  page.clearAllocationFilters();
  assert.equal(field('workGroupId').index, 0);
  assert.equal(page.data.hasAllocationFilters, false);
});

test('public results and merit lists filter by the department and group pair', () => {
  const home = fixture('subpackages/workspace/pages/home/home');
  home._publicationRows = { flat: rows, groups: [], workGroups: scope.namedGroups(rows) };
  home.onResultFilterDepartment(tap({ value: 'E' }));
  assert.equal(home.data.resultWorkGroups.length, 1);
  home.onResultFilterWorkGroup(tap({ department: 'E', value: 'M' }));
  home.onResultFilterDepartment(tap({ value: '' }));
  assert.deepEqual(Array.from(home.data.filteredResults, row => row.department), ['E']);
  home.onResultFilterDepartment(tap({ value: 'D' }));
  assert.equal(home.data.resultFilterWorkGroup, '');
  home.onResultFilterClear();
  assert.equal(home.data.resultWorkGroups.length, 2);
  const merit = fixture(admin + 'modules/publicationBehavior');
  const all = require('../miniprogram/locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/publicationBehavior').copy_31d4595959;
  Object.assign(merit.data, { meritSummaryGroups: [{ members: rows }], meritSummaryDeptOptions: [all, 'D', 'E'],
    meritSummaryWgOptions: scope.scopedFilter(scope.namedGroups(rows), all, null, all).options,
    meritSummaryWgIndex: 0, meritSummaryFilterDept: all, meritSummaryFilterIdent: all, meritSummaryFilterWg: all });
  const change = (field, index) => merit.onMeritSummaryFilterChange(tap({ field }, index));
  change('department', 2);
  change('workGroup', 1);
  change('department', 0);
  assert.deepEqual(Array.from(merit.data.meritSummaryFilteredGroups[0].members, row => row.department), ['E']);
  change('department', 1);
  assert.equal(merit.data.meritSummaryFilterWg, all);
  // 两个部门的同名组都在第 1 个位置，旧列表迟到的点击不能改选新组。
  merit.onMeritSummaryFilterChange(tap({ field: 'workGroup', department: 'E' }, 1));
  assert.equal(merit.data.meritSummaryWgIndex, 0);
  merit.onMeritSummaryFilterChange(tap({ field: 'workGroup', department: 'D' }, 1));
  assert.equal(merit.data.meritSummaryWgIndex, 1);
  change('department', 0);
  merit.onMeritSummaryFilterChange(tap({ field: 'workGroup', department: 'D' }, 0));
  assert.equal(merit.data.meritSummaryFilterWg, 'M');
  merit.onMeritSummaryFilterChange(tap({ field: 'workGroup', department: all }, 0));
  assert.equal(merit.data.meritSummaryFilterWg, all);
  const markup = fs.readFileSync(path.resolve(__dirname, '../miniprogram/', admin, 'adminWorkbenchContent.wxml'), 'utf8');
  const row = markup.split('\n').find(line => line.includes('range="{{meritSummaryWgOptions}}"'));
  assert.ok(row.includes('data-department="{{meritSummaryFilterDept}}"'));
});

test('评分任务没有实际选项时收起对应行和空框，切换部门后仍能恢复职能组', async () => {
  const relative = 'subpackages/scoring/pages/scorerTasks/scorerTasks';
  const page = fixture(relative);
  const markup = fs.readFileSync(path.resolve(__dirname, '../miniprogram', relative + '.wxml'), 'utf8');
  const visible = () => {
    const keys = [];
    walkElements(markup, ({ name, attrs, classes }) => {
      const key = classes.includes('ui-list-filter-stack') ? 'stack' : name === 'list-filter-row' && attrs['data-field'];
      const condition = attrs['wx:if'];
      if (key && (!condition || vm.runInNewContext(condition.slice(2, -2), { ...page.data }))) keys.push(key);
    });
    return keys;
  };
  page.data.activityId = 'test';
  page.callCloud = async () => ({ status: 'success', scorers: [] });
  await page.loadData();
  assert.deepEqual(visible(), []);
  page.callCloud = async () => ({ status: 'success', scorers: [rows[0]], filterOptions: { departments: ['D', 'E'] } });
  await page.loadData();
  assert.deepEqual(visible(), ['stack', 'department', 'workGroup']);
  page.onFilterChange(tap({ field: 'department' }, 2));
  await new Promise(setImmediate);
  assert.deepEqual(visible(), ['stack', 'department']);
  page.onFilterChange(tap({ field: 'department' }, 0));
  await new Promise(setImmediate);
  assert.deepEqual(visible(), ['stack', 'department', 'workGroup']);
  page.callCloud = async () => ({ status: 'success', scorers: [], filterOptions: { identities: ['R'] } });
  await page.loadData();
  assert.deepEqual(visible(), ['stack', 'identity']);
  page.callCloud = async () => ({ status: 'success', scorers: [] });
  page.onFilterChange(tap({ field: 'identity' }, 1));
  await new Promise(setImmediate);
  assert.equal(page.data.filters.identity, 'R');
  assert.deepEqual(visible(), ['stack', 'identity']);
  page.onFilterChange(tap({ field: 'identity' }, 0));
  await new Promise(setImmediate);
  assert.equal(page.data.filters.identity, page.data.filterOptions.identities[0]);
  assert.deepEqual(visible(), []);
});

test('scorer task filter options survive filtered responses and send the matching department', async () => {
  const tasks = fixture('subpackages/scoring/pages/scorerTasks/scorerTasks');
  tasks.data.activityId = 'test';
  const requests = [];
  tasks.callCloud = async (name, body) => {
    requests.push(body.filters);
    return { status: 'success', scorers: rows, filterOptions: { departments: requests.length > 1 ? ['E'] : ['D', 'E'] } };
  };
  await tasks.loadData();
  const load = tasks.loadData.bind(tasks);
  let pending;
  tasks.loadData = () => { pending = load(); };
  async function change(field, index) {
    tasks.onFilterChange(tap({ field }, index));
    await pending;
  }
  await change('department', 2);
  assert.equal(tasks.data.filterOptions.workGroups.length, 2);
  await change('workGroup', 1);
  await change('department', 0);
  assert.equal(tasks.data.filterOptions.departments.length, 3);
  assert.equal(requests.at(-1).department, 'E');
  assert.equal(requests.at(-1).workGroup, 'M');
  await change('department', 1);
  assert.equal(requests.at(-1).department, 'D');
  assert.equal(requests.at(-1).workGroup, tasks.data.filterOptions.workGroups[0].label);
});

test('评分结果按授权目录列出跨部门同名组，并用所属部门和组名筛选明细与完成情况', async () => {
  const result = fixture(admin + 'modules/resultBehavior');
  const { emptyResultFilters } = require('../miniprogram/subpackages/scoring/pages/admin/modules/adminUtils');
  const pk = require('../miniprogram/utils/pickerIndex.wxs');
  const all = emptyResultFilters().department;
  const calls = [];
  Object.assign(result.data, {
    authorizationEnforced:true, canReadScoreResults:true, canReadScoreTasks:true, currentActivityId:'activity',
    systemConfig:{ timezone:'Asia/Shanghai' }, scoreResultsRaw:{}, resultFilters:emptyResultFilters(),
    resultSortOptions:[{ value:'score_desc' }], resultViewOptions:[{value:'overview'}, {value:'completion'}],
    departmentList: departments, identityList: [], workGroupList: [
      { id:'eg', departmentId:'e', departmentName:'D', name:'M' },
      { id:'dg', departmentId:'d', name:'M' },
      { id:'legacy', departmentName:'E', name:'N' },
      { id:'duplicate', departmentId:'e', name:'M' },
      { id:'orphan', departmentId:'removed', departmentName:'E', name:'X' },
      { id:'foreign', departmentName:'F', name:'Y' }
    ]
  });
  result.setLoading = () => {};
  result.callCloud = async (name, body) => {
    calls.push({ name, ...body });
    return { status:'success', overviewRows:rows, completionBoards:{departments:[]} };
  };
  const load = result.loadScoreResults.bind(result);
  let pending;
  result.loadScoreResults = options => (pending = load(options));
  await result.loadScoreResults();
  const options = () => result.data.resultFilterOptions.workGroups;
  const pairs = () => Array.from(options(), item => [item.label, item.departmentName]);
  const change = async (field, index) => {
    result.onResultFilterChange(tap({ field, department:result.data.resultFilters.department }, String(index)));
    await pending;
  };
  assert.deepEqual(pairs(), [[all,''], ['M','D'], ['M','E'], ['N','E']]);
  const filter = fixture('components/list-filter-row/list-filter-row');
  filter.observers['range, rangeKey, multiple'].call(filter, options(), 'label', false);
  assert.equal(filter.data.options[2].departmentName, 'E');
  filter.choose(tap({ index:2, choiceToken:filter.data.options[2].choiceToken }));
  await change('workGroup', filter.events[0].detail.value);
  assert.deepEqual(pairs(), [[all,''], ['M','E'], ['N','E']]);
  assert.equal(pk.idx(options(), result.data.resultFilters.workGroup), 1);
  assert.equal(calls.at(-1).filters.department, 'E');
  assert.equal(calls.at(-1).filters.workGroup, 'M');
  assert.deepEqual(Array.from(result.data.scoreResultsView.overviewVisibleRows, row => row.department), ['E']);
  const count = calls.length;
  result.onResultFilterChange(tap({ field:'workGroup', department:all }, '2'));
  assert.equal(calls.length, count);
  await change('viewMode', 1);
  assert.equal(calls.at(-1).dataType, 'completion');
  assert.equal(calls.at(-1).filters.department, 'E');
  assert.equal(calls.at(-1).filters.workGroup, 'M');
  await change('department', 1);
  assert.deepEqual(pairs(), [[all,''], ['M','D']]);
  assert.equal(calls.at(-1).filters.department, 'D');
  assert.equal(calls.at(-1).filters.workGroup, all);
  await change('workGroup', 1);
  assert.equal(calls.at(-1).filters.department, 'D');
  assert.equal(calls.at(-1).filters.workGroup, 'M');
  await change('workGroup', 0);
  assert.equal(calls.at(-1).filters.department, 'D');
  assert.equal(calls.at(-1).filters.workGroup, all);
  await change('workGroup', 1);
  await change('department', 0);
  assert.equal(calls.at(-1).filters.department, all);
  assert.equal(calls.at(-1).filters.workGroup, all);
  assert.equal(options().length, 4);
  assert.ok(calls.every(call => call.name === 'getScoreResults'));
  result.data.canReadScoreTasks = false;
  const reads = calls.length;
  await result.loadScoreResults();
  assert.equal(calls.length, reads);
  const wxml = fs.readFileSync(path.resolve(__dirname, '../miniprogram', admin, 'adminWorkbenchContent.wxml'), 'utf8');
  const line = wxml.split('\n').find(row => row.includes('range="{{resultFilterOptions.workGroups}}"'));
  assert.ok(line.includes('range-key="label"') && line.includes('data-department="{{resultFilters.department}}"'));
});

test('结果专用权限没有字典时按已授权岗位补齐候选，过滤后可改选，切换活动不复用旧组', async () => {
  const result = fixture(admin + 'modules/resultBehavior');
  const { emptyResultFilters } = require('../miniprogram/subpackages/scoring/pages/admin/modules/adminUtils');
  const all = emptyResultFilters().department;
  const calls = [];
  Object.assign(result.data, {
    authorizationEnforced:true, canReadScoreResults:true, canReadScoreTasks:true, currentActivityId:'a',
    systemConfig:{timezone:'Asia/Shanghai'}, scoreResultsRaw:{}, resultFilters:emptyResultFilters(),
    resultSortOptions:[{value:'score_desc'}], resultViewOptions:[{value:'overview'},{value:'completion'}],
    departmentList:[], identityList:[], workGroupList:[]
  });
  result.setLoading = () => {};
  result.callCloud = async (name, body) => {
    assert.equal(name, 'getScoreResults');
    calls.push(body);
    const source = body.activityId === 'b' ? [] : body.dataType === 'completion' ? rows.slice(0, 1) : rows;
    const matched = source.filter(row => body.filters.department === all || row.department === body.filters.department);
    return { status:'success', filterOptions:{departments:matched.map(row => row.department), workGroups:['M', 'X']},
      overviewRows: body.dataType === 'overview' ? matched : [], scorerCompletionRows: body.dataType === 'completion' ? matched : [] };
  };
  const load = result.loadScoreResults.bind(result);
  let pending;
  result.loadScoreResults = options => (pending = load(options));
  const change = async (field, index) => {
    result.onResultFilterChange(tap({field,department:result.data.resultFilters.department}, String(index)));
    await pending;
  };
  const pairs = () => Array.from(result.data.resultFilterOptions.workGroups, row => [row.departmentName, row.label]);
  await result.loadScoreResults();
  assert.deepEqual(pairs(), [['', all], ['D', 'M'], ['E', 'M']]);
  await change('workGroup', 2);
  assert.equal(calls.at(-1).filters.department, 'E');
  assert.equal(calls.at(-1).filters.workGroup, 'M');
  assert.deepEqual(Array.from(result.data.resultFilterOptions.departments), [all, 'D', 'E']);
  await change('department', 1);
  assert.equal(calls.at(-1).filters.department, 'D');
  assert.equal(calls.at(-1).filters.workGroup, all);
  await change('viewMode', 1);
  assert.deepEqual(pairs(), [['', all], ['D', 'M']]);
  await change('workGroup', 1);
  result.data.currentActivityId = 'b';
  result.clearScoreResultsState();
  await result.loadScoreResults();
  assert.equal(calls.at(-1).filters.department, all);
  assert.equal(calls.at(-1).filters.workGroup, all);
  assert.deepEqual(pairs(), [['', all]]);
  const reads = calls.length;
  Object.assign(result.data, { departmentList:departments, workGroupList:workGroups });
  await result.loadScoreResults({reuseExisting:true});
  assert.equal(calls.length, reads);
  assert.deepEqual(pairs(), [['', all], ['D', 'M'], ['E', 'M']]);
});

test('评分结果切回时按当前目录复查选中部门和组，缓存与导出不能沿用失效筛选', async t => {
  const result = fixture(admin + 'modules/resultBehavior');
  const rules = fixture(admin + 'modules/ruleBehavior');
  const { emptyResultFilters } = require('../miniprogram/subpackages/scoring/pages/admin/modules/adminUtils');
  const pk = require('../miniprogram/utils/pickerIndex.wxs');
  const all = emptyResultFilters().department;
  const calls = [];
  const original = appToast.showToast;
  appToast.showToast = () => {};
  t.after(() => { appToast.showToast = original; });
  Object.assign(result.data, {
    authorizationEnforced:true, canReadScoreResults:true, canExportScoreResults:true, currentActivityId:'activity',
    systemConfig:{ timezone:'Asia/Shanghai' }, scoreResultsRaw:{}, resultFilters:emptyResultFilters(),
    resultSortOptions:[{ value:'score_desc' }], resultViewOptions:[{value:'overview'}],
    departmentList:departments, identityList:[{name:'I'}, {name:'J'}], workGroupList:workGroups
  });
  rules.data = result.data;
  rules.refreshRuleNatureChoices = rules.setRuleListState = rules.setLoading = result.setLoading = () => {};
  rules.callCloud = async () => ({
    status:'success', rules:[], configurationCandidates:{
      departments:[departments[0]], identities:[{name:'I'}], workGroups:[workGroups[0]]
    }
  });
  result.callCloud = async (name, body) => {
    calls.push({ name, ...body });
    if (name === 'exportScoreResults') return { status:'unavailable' };
    const visible = rows.map((row, i) => ({ ...row, identity:i ? 'J' : 'I' }))
      .filter(row => ['department', 'identity', 'workGroup'].every(field => body.filters[field] === all || body.filters[field] === row[field]));
    return { status:'success', overviewRows:visible, stats:{totalMembers:visible.length} };
  };
  const load = result.loadScoreResults.bind(result);
  let pending;
  result.loadScoreResults = options => (pending = load(options));
  const choose = async (field, index) => {
    result.onResultFilterChange(tap({ field, department: result.data.resultFilters.department }, String(index)));
    await pending;
  };
  await result.loadScoreResults();
  await choose('workGroup', 2);
  await choose('identity', 2);
  const fields = filters => [filters.department, filters.identity, filters.workGroup];
  assert.deepEqual(fields(calls.at(-1).filters), ['E','J','M']);
  await result._doExportScoreResults('overview', 'csv');
  assert.equal(calls.at(-1).name, 'exportScoreResults');
  assert.deepEqual(fields(calls.at(-1).filters), ['E','J','M']);
  await result.loadScoreResults({reuseExisting:true});
  assert.equal(calls.length, 4);
  assert.equal(await rules.loadRuleList({ silent:true }), true);
  await result.loadScoreResults({reuseExisting:true});
  const data = result.data;
  assert.equal(pk.idx(data.resultFilterOptions.departments, data.resultFilters.department), 0);
  assert.deepEqual(fields(data.resultFilters), [all,all,all]);
  assert.equal(calls.length, 5);
  assert.equal(calls.at(-1).name, 'getScoreResults');
  assert.deepEqual(fields(calls.at(-1).filters), [all,all,all]);
  assert.deepEqual(Array.from(data.resultFilterOptions.workGroups, item => item.departmentName), ['', 'D']);
  assert.equal(data.scoreResultsView.overviewVisibleRows.length, 2);
  await result._doExportScoreResults('overview', 'csv');
  assert.deepEqual(fields(calls.at(-1).filters), [all,all,all]);
  await choose('workGroup', 1);
  data.workGroupList = [workGroups[1]];
  await result.loadScoreResults({reuseExisting:true});
  assert.deepEqual(fields(calls.at(-1).filters), ['D',all,all]);
  data.departmentList = departments;
  data.workGroupList = workGroups;
  data.resultFilters = { ...emptyResultFilters(), workGroup:'M' };
  await result.loadScoreResults();
  assert.deepEqual(fields(calls.at(-1).filters), [all,all,all]);
});

for (const change of ['removed', 'groupOnly', 'mode']) {
  test('对象活动按最新目录校验分组和来源，完成情况按评分人职能组筛选 ' + change, async t => {
    const result = fixture(admin + 'modules/resultBehavior');
    const { emptyResultFilters } = require('../miniprogram/subpackages/scoring/pages/admin/modules/adminUtils');
    const all = emptyResultFilters().department;
    const pk = require('../miniprogram/utils/pickerIndex.wxs');
    const calls = [];
    t.mock.method(appToast, 'showToast', () => {});
    Object.assign(result.data, {
      authorizationEnforced:true, canReadScoreResults:true, canReadScoreTasks:true, canExportScoreResults:true,
      currentActivityId:'a', currentActivityTargetKind:'object', systemConfig:{timezone:'Asia/Shanghai'},
      scoreResultsRaw:{}, resultFilters:emptyResultFilters(), loadingMap:{},
      resultSortOptions:[{value:'score_desc'}], resultViewOptions:[{value:'overview'},{value:'completion'}],
      departmentList:departments, identityList:[{name:'I'}], workGroupList:workGroups
    });
    let objects = [
      {id:'a', name:'A', groupName:'G', sourceType:'custom'},
      {id:'b', name:'B', groupName:'M', sourceType:'hr.departments'}
    ];
    result.setLoading = () => {};
    result.callCloud = async (name, body) => {
      calls.push({name, ...body});
      if (name === 'exportScoreResults') return {status:'unavailable'};
      const activity = {id:'a', targetKind:'object'};
      if (body.dataType === 'completion') return {status:'success', activity, scorerCompletionRows:rows};
      const matched = objects.filter(row => ['groupName','sourceType'].every(field => body.filters[field] === all || row[field] === body.filters[field]));
      return {status:'success', activity, overviewRows:matched, filterOptions:{
        objectGroups:objects.map(row => row.groupName), sourceTypes:Array.from(new Set(objects.map(row => row.sourceType)))
      }};
    };
    const load = result.loadScoreResults.bind(result);
    let pending;
    result.loadScoreResults = options => (pending = load(options));
    const choose = async (field, index) => {
      result.onResultFilterChange(tap({field,department:result.data.resultFilters.department}, String(index)));
      await pending;
    };
    await result.loadScoreResults();
    await choose('groupName', 2);
    await choose('sourceType', 2);
    assert.deepEqual(Array.from(result.data.scoreResultsView.overviewVisibleRows, row => row.id), ['b']);
    const last = () => calls.at(-1).filters;
    if (change === 'mode') {
      await choose('viewMode', 1);
      assert.deepEqual([last().groupName,last().sourceType], [all,all]);
      await choose('workGroup', 2);
      await choose('identity', 1);
      assert.deepEqual([last().department,last().workGroup,last().identity], ['E','M','I']);
      await choose('viewMode', 0);
      assert.deepEqual([last().department,last().workGroup,last().identity], [all,all,all]);
      assert.equal(result.data.scoreResultsView.overviewVisibleRows.length, 2);
      return;
    }
    objects = change === 'removed' ? objects.slice(0,1) : [objects[0],{...objects[1],groupName:'H'}];
    const expectedSource = change === 'removed' ? all : 'hr.departments';
    const before = calls.length;
    await result.loadScoreResults({nocache:true});
    assert.equal(calls.length, before+2);
    assert.deepEqual([last().groupName,last().sourceType], [all,expectedSource]);
    assert.equal(result.data.resultFilters.groupName, all);
    assert.equal(pk.idx(result.data.resultObjectGroupOptions, result.data.resultFilters.groupName), 0);
    assert.equal(result.data.scoreResultsView.overviewVisibleRows.length, 1);
    await result._doExportScoreResults('overview','csv');
    assert.equal(calls.at(-1).name, 'exportScoreResults');
    assert.deepEqual([last().groupName,last().sourceType], [all,expectedSource]);
  });
}

for (const [viewMode, field] of [['calculation','calculationRows'], ['detail','detailRows'], ['records','recordRows']]) {
  test('对象分组在续批时失效，清掉旧行并从新条件的第一批重新读取 ' + viewMode, async () => {
    const result = fixture(admin + 'modules/resultBehavior');
    const { emptyResultFilters } = require('../miniprogram/subpackages/scoring/pages/admin/modules/adminUtils');
    const all = emptyResultFilters().department;
    Object.assign(result.data, {
      currentActivityId:'a', currentActivityTargetKind:'object', systemConfig:{timezone:'Asia/Shanghai'},
      scoreResultsRaw:{}, resultFilters:{...emptyResultFilters(),viewMode,groupName:'G',sourceType:'custom'},
      resultSortOptions:[{value:'score_desc'}], resultPagination:{}, loadingMap:{}
    });
    const calls = [];
    result.setLoading = (key,value) => { result.data.loadingMap[key] = value; };
    result.callCloud = async (name, body) => {
      const { offset, filters } = body;
      calls.push([offset, filters.groupName, filters.sourceType]);
      const first = calls.length === 1;
      // 接口的 objectGroups 来自筛选和分页之前的候选。旧分组在首批后被移除。
      const groupName = first ? 'G' : 'H';
      const list = first ? ['old-1','old-2'] : filters.groupName === all ? ['new-1','new-2'] : [];
      const batch = list.slice(offset,offset+1).map(id => ({id,groupName,sourceType:'custom'}));
      return {status:'success',activity:{id:'a',targetKind:'object'},[field]:batch,
        filterOptions:{objectGroups:[groupName],sourceTypes:['custom']},
        pagination:{offset,nextOffset:offset+batch.length,total:list.length,returnedCount:batch.length,hasMore:offset+batch.length<list.length}};
    };
    await result.loadScoreResults();
    assert.deepEqual(calls, [[0,'G','custom'],[1,'G','custom'],[0,all,'custom'],[1,all,'custom']]);
    assert.deepEqual(Array.from(result.data.scoreResultsRaw[field], row=>row.id), ['new-1','new-2']);
    assert.deepEqual(Array.from(result.data.scoreResultsView[field], row=>row.id), ['new-1','new-2']);
    assert.equal(result.data.resultPagination[viewMode].total, 2);
    assert.equal(result.data.loadingMap.results, false);
    await result.loadScoreResults({reuseExisting:true});
    assert.equal(calls.length, 4);
  });
}

test('同名职能组确认逐项标明所属部门，取消保留原值，确认只清除冲突组', async t => {
  const messages = [];
  let confirm = false;
  t.mock.method(appToast, 'showModal', async options => { messages.push(options.content); return { confirm }; });
  const groups = workGroups.map(({ id, name, departmentId }) => ({ id, name, departmentId }));
  const line = name => auth.dimensionLabel(picker.workGroup, 'M') + '\n' + auth.dimensionLabel(auth.fieldLabels.departmentId, name);
  const activity = fixture(admin + 'modules/activityBehavior');
  activity.data.user = { permissions: { 'scoring.activities': true } };
  const rule = { departmentIds: [], workGroupIds: ['d1', 'e1'] };
  activity.data.activityForm = { visibility: { conditionGroups: [rule] } };
  activity.data.activityVisibilityDictionaries = { departments: Object.assign({}, departments), workGroups: groups };
  const click = () => activity.toggleActivityVisibilityCondition(tap({ index: 0, key: 'departmentIds', id: 'e' }));
  await click();
  assert.equal(activity.data.activityForm.visibility.conditionGroups[0], rule);
  confirm = true;
  await click();
  assert.deepEqual(Array.from(activity.data.activityForm.visibility.conditionGroups[0].workGroupIds), ['e1']);
  const selected = ['d1', 'e1', 'old'];
  let kept;
  await scope.reconcile(['other'], selected, groups, ids => { kept = ids; }, departments);
  assert.deepEqual(kept, ['old']);
  assert.deepEqual(selected, ['d1', 'e1', 'old']);
  assert.deepEqual(messages, [line('D'), line('D'), line('D') + '\n\n' + line('E')]);
});

test('活动表单对数字键职能组字典和已选值可连续多选、取消与清空', async t => {
  const indexed = rows => Object.assign({}, rows);
  const choices = indexed(workGroups.map(({ id, name, departmentId }) => ({ id, name, departmentId })));
  const messages = [];
  let confirm = false;
  t.mock.method(appToast, 'showModal', async options => { messages.push(options.content); return { confirm }; });
  const activity = fixture(admin + 'modules/activityBehavior');
  activity.data.authorizationEnforced = true;
  activity.data.actionCapabilities = { 'scoring.activities.create': true };
  const group = { departmentIds: {}, workGroupIds: indexed(['d1']) };
  activity.data.activityForm = { visibility: { mode: 'specified', conditionGroups: indexed([group]) } };
  activity.data.activityVisibilityDictionaries = { departments: indexed(departments), workGroups: choices };
  const choose = (key, id) => activity.onActivityPanelAction({ detail: {
    name: 'toggleActivityVisibilityCondition', dataset: { index: 0, key, id }
  } });
  const read = () => activity.data.activityForm.visibility.conditionGroups[0];
  await choose('workGroupIds', 'e1');
  assert.deepEqual(Array.from(read().workGroupIds), ['d1', 'e1']);
  const previous = read();
  await choose('departmentIds', 'e');
  assert.equal(read(), previous);
  assert.ok(messages[0].includes(auth.dimensionLabel(auth.fieldLabels.departmentId, 'D')));
  confirm = true;
  await choose('departmentIds', 'e');
  assert.deepEqual(Array.from(read().workGroupIds), ['e1']);
  await choose('departmentIds', 'e');
  assert.deepEqual(Array.from(read().departmentIds), []);
  assert.deepEqual(Array.from(read().workGroupIds), ['e1']);
  await choose('workGroupIds', 'e1');
  assert.deepEqual(Array.from(read().workGroupIds), []);
  assert.equal(messages.length, 2);
});

test('只读时不能更改活动可见范围，已打开的确认也不能覆盖新状态', async t => {
  const activity = fixture(admin + 'modules/activityBehavior');
  const group = { departmentIds: [], workGroupIds: ['d1', 'e1'] };
  const permissions = { 'scoring.activities.update': true };
  Object.assign(activity.data, {
    authorizationEnforced: true, actionCapabilities: permissions,
    activityForm: { id: 'a', visibility: { mode: 'specified', conditionGroups: [group] } },
    activityVisibilityDictionaries: metadata
  });
  let respond;
  t.mock.method(appToast, 'showModal', () => new Promise(resolve => { respond = resolve; }));
  const change = (key, id) => activity.toggleActivityVisibilityCondition(tap({index:0, key, id}));
  const pending = change('departmentIds', 'e');
  permissions['scoring.activities.update'] = false;
  respond({confirm:true});
  await pending;
  await change('workGroupIds', 'd1');
  assert.equal(activity.data.activityForm.visibility.conditionGroups[0], group);
  permissions['scoring.activities.update'] = true;
  const old = change('departmentIds', 'e');
  activity.data.activityVisibilityLoading = true;
  respond({confirm:true});
  await old;
  assert.equal(activity.data.activityForm.visibility.conditionGroups[0], group);
});

test('数字键目录中没有部门名称的同名组仍能按部门确认，空目录不擅自清空', async t => {
  const indexed = rows => Object.assign({}, rows);
  const choices = indexed(workGroups.map(({ id, name, departmentId }) => ({ id, name, departmentId })));
  const selected = indexed(['d1', 'e1', 'old']);
  const list = indexed(['d']);
  const dictionary = indexed(departments);
  const messages = [];
  t.mock.method(appToast, 'showModal', async options => { messages.push(options.content); return { confirm:true }; });
  assert.equal(scope.allowed(list, choices[1]), false);
  assert.deepEqual(scope.conflicts(list, selected, choices), [choices[1]]);
  let kept;
  await scope.reconcile(list, selected, choices, value => { kept = value; }, dictionary);
  assert.deepEqual(kept, ['d1','old']);
  assert.ok(messages[0].includes(auth.dimensionLabel(auth.fieldLabels.departmentId, 'E')));
  await scope.reconcile(list, selected, {}, value => { kept = value; }, dictionary);
  assert.equal(kept, selected);
  assert.equal(messages.length, 1);
});

test('公示管理按同一次授权返回的唯一部门区分同名职能组，缺岗、冲突、非职能组和失效来源不推断', async () => {
  const page=fixture(admin+'modules/publicationBehavior');
  const objects=['w0','w1','empty','conflict','missing','w1','w0'].map((sourceId,index)=>({
    id:'o'+index,sourceType:index===5?'custom':'hr.workGroups',sourceId,
    name:'M',groupName:index%2?'B':'A',isAvailable:index!==6
  }));
  const indexed=rows=>Object.assign({},rows);
  const departments=[{id:'d',name:'D'},{id:'e',name:'E'},{id:'f',name:'F'}];
  let assignments=[['w0','d'],['w0','d'],['w1','e'],['conflict','d'],['conflict','e'],['missing','not-visible']]
    .map(([workGroupId,departmentId])=>({workGroupId,departmentId}));
  const form=()=>({id:'',publicationId:'pub',clauseScopeType:'specific_objects',clauseObjectIds:['o0']});
  Object.assign(page.data,{loadingMap:{},authorizationEnforced:true,actionCapabilities:{'scoring.publications.update':true},
    publicationForm:{id:'pub',activityId:'activity'},publicationActivityOptions:[{id:'activity',targetKind:'object',canOpen:true}],
    pubViewRuleForm:form(),pubMeritRuleForm:form()});
  page.setLoading=page.rebuildPubViewRuleFilters=page.rebuildPubMeritRuleFilters=page.loadMeritListSummary=()=>{};
  page.callCloud=async name=>{
    assert.equal(name,'getResultPublication');
    return {status:'success',publication:{id:'pub',activityId:'activity'},targetKind:'object',access:{update:true},
      objectCandidates:indexed(objects),assignmentCandidates:indexed(assignments),configurationCandidates:{departments:indexed(departments)},
      viewRules:[],meritRules:[{id:'r',clauses:[{id:'c',scopeType:'all_objects',quotaLimit:2}]}]};
  };
  await page.loadPublicationData('activity');
  const data=page.data;
  assert.equal(data.publicationLoadFailed,false);
  assert.deepEqual(Array.from(data.publicationObjectCandidates,row=>row.departmentName || ''),['D','E','','','','','']);
  for (const name of ['pubViewRuleForm','pubMeritRuleForm']) {
    page.openPublicationObjectPicker(tap({form:name}));
    assert.deepEqual(Array.from(data.publicationObjectPickerFilters,row=>row.key),['departmentId','groupName']);
    assert.deepEqual(Array.from(data.publicationObjectPickerFilters[0].options,row=>row.id),['d','e']);
    assert.equal(data.publicationObjectPickerOptions.length,7);
    page.closeDesignationPicker();
    assert.deepEqual(Array.from(data[name].clauseObjectIds),['o0']);
    page.openPublicationObjectPicker(tap({form:name}));
    page.confirmPublicationObjectPicker({detail:{ids:['o1']}});
    assert.equal(data[name].clauseSelectedObjects[0].departmentName,'E');
    assert.deepEqual(Array.from(data[name].clauseObjectIds),['o1']);
  }
  await page.openDesignationPicker(tap({clauseId:'c',pubId:'pub'}));
  assert.equal(data.publicationObjectPickerOptions.length,6);
  assert.equal(data.publicationObjectPickerFilters[0].options.length,2);
  page.closeDesignationPicker();
  assignments=[];
  await page.loadPublicationData('activity');
  page.openPublicationObjectPicker(tap({form:'pubViewRuleForm'}));
  assert.equal(data.publicationObjectPickerFilters,null);
  assert.equal(data.publicationObjectPickerOptions.length,7);
  assert.equal(data.publicationObjectPickerOptions.some(row=>row.departmentName),false);
});

test('通讯录规则和条件共用的职能组摘要允许长名称换行，展开按钮独立保留宽度', () => {
  const css = fs.readFileSync(path.resolve(__dirname, '../miniprogram/components/contact-directory/contact-directory.wxss'), 'utf8');
  assert.match(css, /\.directory-note\s*\{[^}]*overflow-wrap:\s*anywhere/);
  assert.match(css, /\.directory-filter-head\s*>\s*\.directory-note\s*\{[^}]*flex:\s*none/);
});

test('通讯录清空部门后保留岗位和同名组选项，只定位滑出视口的已选组', () => {
  const contacts = fixture('components/contact-directory/contact-directory');
  contacts._groups = Array.from({ length: 28 }, (_, i) => ({ key: 'd' + i, items: Array.from({ length: 4 }, (_, j) => {
    const item = { key: 'p' + i + '-' + j, name: j === 1 && [14, 20].includes(i) ? 'Same Name' : 'Other',
      departmentId: 'd' + i, departmentName: 'Department ' + (i + 1), workGroupId: 'w' + i + '-' + j, workGroupName: 'Unit ' + j };
    return { ...item, tags: view.contactTags(item) };
  }) }));
  const field = () => contacts.data.tagGroups.find(row => row.key === 'workGroup');
  const toggle = key => contacts.toggleTag(tap({ key }));
  let queries = 0, visible = false, delayed = null, wait = false;
  contacts.createSelectorQuery = () => ({
    select(selector) { assert.equal(selector, '#directory-tags-workGroup'); return this; },
    selectAll(selector) { assert.equal(selector, '#directory-tags-workGroup .is-active'); return this; },
    boundingClientRect() {},
    exec(done) {
      queries++;
      const index = field().options.findIndex(row => row.selected);
      const left = visible ? 60 : 4700;
      const run = () => done([{ left: 40, right: 310 }, [{ id: 'directory-tag-workGroup-' + index, left, right: left + 130 }]]);
      if (wait) delayed = run; else run();
    }
  });
  contacts.setData(contacts.directoryFilterState('', []));
  toggle('department:d14'); toggle('workGroup:w14-1');
  assert.equal(contacts.data.groups[0].items[0].key, 'p14-1');
  assert.equal(queries, 0);
  contacts.search(tap({}, 'no matches'));
  assert.equal(contacts.data.hasContacts, false);
  contacts.search(tap({}, ''));
  contacts.clearTagGroup(tap({ key: 'department' }));
  assert.equal(field().options.length, 112);
  assert.equal(field().scrollTarget, 'directory-tag-workGroup-42');
  assert.equal(field().options[42].departmentName, 'Department 15');
  assert.deepEqual(Array.from(contacts.data.selectedTags), ['workGroup:w14-1']);
  contacts.search(tap({}, 'Same Name'));
  assert.equal(queries, 1);
  visible = true;
  toggle('department:d14');
  assert.equal(queries, 2);
  assert.equal(field().scrollTarget, undefined);
  wait = true;
  contacts.clearTagGroup(tap({ key: 'department' }));
  toggle('department:d20');
  delayed();
  assert.equal(field().scrollTarget, undefined);
  assert.deepEqual(Array.from(contacts.data.selectedTags), ['department:d20']);
  toggle('workGroup:w20-1');
  assert.equal(contacts.data.groups[0].items[0].key, 'p20-1');
  contacts.clearTags();
  assert.equal(contacts.data.groups.length, 2);
  contacts.search(tap({}, ''));
  assert.equal(contacts.data.groups.length, 28);
});

test('权限分配在长名单中途按部门和同名组筛选，清空恢复第一页', () => {
  const page = fixture('subpackages/org/pages/authorization/authorization');
  page.data.tab = 'rules';
  const assignments = Array.from({ length: 81 }, (_, i) => ({
    assignmentId: 'job-' + i, personId: [14, 20].includes(i) ? 'same' : 'person-' + i, name: 'Member',
    departmentId: 'd' + i, departmentName: 'Department ' + (i + 1), workGroupId: 'w' + i, workGroupName: 'Planning'
  }));
  page._directory = { assignments, adminGrants: [] };
  page._state = { rules: assignments.map(row => ({ id: 'rule-' + row.assignmentId, name: 'Rule', policy: {
    enabled: true, effect: 'allow', subjects: [{ kind: 'assignments', ids: [row.assignmentId] }],
    capabilities: [], scopes: [{ kind: 'self' }], fields: null
  } })), schemes: [], catalog: [] };
  page.refreshCards();
  page.changeAllocationPage(tap({ direction: 1 }));
  assert.equal(page.data.allocationPage, 2);
  const choose = (key, id) => {
    const options = page.data.allocationFilterFields.find(row => row.key === key).options;
    const index = options.findIndex(row => row.id === id);
    assert.ok(index >= 0);
    page.filterAllocations(tap({ key }, index));
  };
  choose('departmentId', 'd14'); choose('workGroupId', 'w14');
  assert.equal(page.data.allocations[0].id, 'rule-job-14');
  page.toggleAllocationFilters(); page.toggleAllocationFilters();
  assert.equal(page.data.allocationFilters.workGroupId, 'w14');
  choose('departmentId', 'd20');
  assert.equal(page.data.allocationFilters.workGroupId, undefined);
  choose('workGroupId', 'w20');
  assert.equal(page.data.allocations[0].id, 'rule-job-20');
  page.search(tap({}, 'no matches'));
  assert.equal(page.data.allocations.length, 0);
  choose('departmentId', '');
  assert.equal(page.data.allocationFilters.workGroupId, 'w20');
  page.clearAllocationFilters();
  assert.equal(page.data.allocations.length, 20);
  assert.equal(page.data.allocationPage, 1);
  const cache = page._allocationAssignments;
  const department = () => page.data.allocations[0].recipientRows[0].tags.find(tag => tag.kind === 'department').text;
  assert.equal(department(), 'Department 1');
  page.refreshCards();
  assert.equal(page._allocationAssignments, cache);
  page._directory = { assignments: [{ ...assignments[0], departmentName: 'New department' }], adminGrants: [] };
  page.refreshCards();
  assert.equal(department(), 'New department');
  page._directory.assignments = assignments;
  page.refreshCards();
  assert.equal(department(), 'Department 1');
});
