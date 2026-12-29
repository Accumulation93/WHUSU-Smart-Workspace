'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const { createRequire } = require('node:module');
const filename = path.resolve(__dirname, '../../miniprogram/components/contact-directory/contact-directory.js');
const baseRequire = createRequire(filename);
function fixture(api) {
  let definition, snapshot = 1;
  const listeners = new Map(), events = [], scrolls = [];
  const mocks = {
    '../../utils/api': { callFunction: api, getErrorText: (error, fallback) => error.message || fallback, showShortToast() {} },
    '../../utils/orgSession': { beginRequest: () => snapshot, isRequestCurrent: (page, request) => request === snapshot, invalidateRequests: () => snapshot++ },
    '../../utils/eventBus': { on: (key, callback) => listeners.set(key, callback), off: (key, callback) => { if (listeners.get(key) === callback) listeners.delete(key); } }
  };
  vm.runInNewContext(fs.readFileSync(filename,'utf8'), { Component: value => {definition=value;}, require: name => mocks[name] || baseRequire(name),
    wx: { pageScrollTo: value=>scrolls.push(value), nextTick: callback=>callback(), setClipboardData() {}, makePhoneCall() {} }, Map, Set, Promise, console });
  const component = { properties: {initialKey:''}, data: {...JSON.parse(JSON.stringify(definition.data)),admin:true}, ...definition.methods,
    setData(patch, callback) {
      for (const [key,value] of Object.entries(patch)) {
        const parts=key.replace(/\[(\d+)\]/g,'.$1').split('.'); let target=this.data;
        parts.slice(0,-1).forEach(part=>{target=target[part];}); target[parts.at(-1)]=value;
      }
      if(callback) callback();
    }, triggerEvent(name, detail) { events.push({name,detail}); },
    createSelectorQuery() { return { select(){return this;}, boundingClientRect(){return this;},selectViewport(){return this;},scrollOffset(){return this;},exec(callback){callback([{top:100},{scrollTop:200}]);} }; }
  };
  return { component, events, listeners, scrolls };
}
function assertRuleSpacing(markup) {
  const rules = markup.slice(markup.indexOf('class="directory-rule"'), markup.indexOf('bindtap="toggleRuleDetails"'));
  assert.ok(rules.includes("'selection-option-card' : 'directory-rule-summary'") &&
    rules.includes('class="card-actions directory-actions directory-small-actions"'), '普通和批量规则共用独立操作行');
  const css = fs.readFileSync(filename.slice(0, -3) + '.wxss', 'utf8').replace(/\s+/g, ' ');
  assert.match(css, /\.directory-rule \{[^}]*display: flex;[^}]*flex-direction: column;[^}]*gap: var\(--ui-action-gap\)/,
    '摘要与展开、编辑等操作之间保留一份操作间距');
  assert.match(css, /\.directory-stack \{[^}]*gap: var\(--ui-field-gap/);
  assert.doesNotMatch(css.slice(css.indexOf('@media')), /\.directory-stack\s*[,{}][^}]*\bgap:/, '平板不得覆盖父级基础间距');
  assert.ok(css.includes('.directory-stack > .directory-rule { margin-top: calc(var(--ui-card-gap) - var(--ui-field-gap))'),
    '规则分组仅补足父级间距与卡片间距之差');
  assert.match(css, /\.directory-stack \.card-actions \{[^}]*margin-top: 0 !important;[^}]*padding-top: 0;[^}]*border-top: 0/,
    '管理端页面不能再给操作行叠加分隔线和双层留白');
  assert.match(css, /\.directory-stack > \.card-actions[^{]*\{[^}]*margin-top: calc\(var\(--ui-action-gap\) - var\(--ui-field-gap\)\) !important/,
    '批量计数和表单下方操作行只补足父级间距差值');
}
async function main() {
  const calls=[];
  const config={status:'success',rules:[],people:[{personId:'p',name:'人员',assignments:[]}],fields:[{id:'phone',label:'电话',type:'phone'}],departments:[{id:'d',name:'部门'}],identities:[],workGroups:[]};
  const auth = baseRequire('../../locales/zh-CN/authorization');
  const mismatch = baseRequire('../../locales/zh-CN/scoringExtension').participantScope.groupMismatch;
  const scope = (departmentIds, workGroupIds) => ({ type:'scope', departmentIds, workGroupIds, natureIds:[], identityCategoryIds:[] });
  const moved = { id:'rule', name:'R', version:2, enabled:true, fieldIds:['phone'],
    audience:[scope(['d'],['d1','e1','e2']), scope(['d'],['e1','f1'])],
    targets:[scope(['d','e'],['d1','e1']), { ...scope([],['e1']), sameDepartment:true }, scope([],['e1']), scope(['d'],['missing','f1'])] };
  const catalog = { ...config, rules:[moved, { ...moved, id:'readonly', canUpdate:false }],
    departments:[{id:'d', name:'D'}, {id:'e', name:'E'}],
    workGroups:[{id:'d1',name:'M',departmentId:'d'}, {id:'e1',name:'M',departmentId:'e'},
      {id:'e2',name:'N',departmentId:'e'}, {id:'f1',name:'F',departmentId:'removed'}] };
  const testDirectory = fixture(async input => {
    assert.equal(input.name, 'getContactDirectoryConfiguration');
    return JSON.parse(JSON.stringify(catalog));
  });
  const panel = testDirectory.component;
  panel.activate();
  await new Promise(resolve => setImmediate(resolve));
  const [active, readonly] = panel.data.rules;
  const [primaryClause, secondaryClause] = active.summary[0].groups;
  assert.equal(primaryClause.groupWarning, mismatch);
  assert.equal(secondaryClause.groupWarning, mismatch);
  assert.deepEqual(Array.from(primaryClause.selectedGroups, group => !!group.highlightDepartment), [false,true,true]);
  assert.deepEqual(Array.from(secondaryClause.selectedGroups, group => !!group.highlightDepartment), [true,false]);
  assert.ok(primaryClause.selectedGroups.every(group => !group.warning));
  assert.equal(primaryClause.selectedGroups[1].departmentName, 'E');
  assert.ok(active.summary[1].groups.every(group => !group.groupWarning && group.selectedGroups.every(row => !row.highlightDepartment)));
  const readOnlyGroup = readonly.summary[0].groups[0].selectedGroups[1];
  assert.ok(readonly.summary[0].groups.every(group => !group.groupWarning));
  assert.ok(readOnlyGroup.highlightDepartment);
  assert.equal(readOnlyGroup.departmentName, auth.dimensionLabel(auth.fieldLabels.departmentId, 'E'));
  const condition = {currentTarget:{dataset:{section:'audience', index:0}}};
  panel.edit({currentTarget:{dataset:{id:'rule'}}});
  panel.editSection(condition);
  panel.editClause(condition);
  const original = JSON.stringify(panel.data.draft);
  panel.openGroups(condition);
  assert.equal(panel.data.groupPicker.options.find(group => group.id === 'e1').unavailableReason, mismatch);
  panel.closeGroups();
  assert.equal(panel.data.sections[0].clauses[0].groupWarning, mismatch);
  assert.equal(JSON.stringify(panel.data.draft), original);
  await panel.toggleChoice({currentTarget:{dataset:{...condition.currentTarget.dataset, key:'departmentIds', id:'e'}}});
  assert.ok(!panel.data.sections[0].clauses[0].groupWarning);
  assert.ok(panel.data.sections[0].clauses[0].selectedGroups.every(group => !group.highlightDepartment));
  assert.equal(panel.data.sections[0].clauses[1].groupWarning, mismatch);
  panel.openGroups(condition);
  assert.deepEqual(Array.from(panel.data.groupPicker.value), ['d1','e1','e2']);
  moved.canUpdate = false;
  testDirectory.listeners.get('org:changed')();
  await new Promise(resolve => setImmediate(resolve));
  await panel.confirmGroups({detail:{ids:['d1']}});
  assert.equal(panel.data.draft, null);
  assert.equal(panel.data.groupPicker, null);
  assert.equal(panel.data.rules[0].canUpdate, false);
  panel.clearPrivate();

  const overlap = { ...catalog, rules:[{ id:'both', name:'both', version:1, enabled:true, fieldIds:['phone'],
    audience:[{type:'people',personIds:['p']}, scope(['d','e'],['d1'])],
    targets:[{type:'people',personIds:['q']}, scope(['d','e'],['e1'])] }],
    people:[...catalog.people, {personId:'q',name:'人员',assignments:[]}] };
  const check = fixture(async request => {
    assert.equal(request.name,'getContactDirectoryConfiguration');
    return JSON.parse(JSON.stringify(overlap));
  });
  const host = check.component;
  host.activate();
  await new Promise(resolve=>setImmediate(resolve));
  const reopen = () => host.edit({currentTarget:{dataset:{id:'both'}}});
  const enter = (section,index) => ({currentTarget:{dataset:{section,index}}});
  const choiceData = detail => ({currentTarget:{dataset:{pickerRevision:host.data.pickerRevision}},detail});
  reopen();
  host.openPeople(enter('audience',0));
  const oldPerson = choiceData({keys:['p']});
  host.closePeople();
  host.openPeople(enter('targets',0));
  host.confirmPeople(oldPerson);
  assert.deepEqual(Array.from(host.data.draft.targets[0].personIds), ['q']);
  host.closePeople(oldPerson);
  assert.ok(host.data.pickerVisible);
  host.confirmPeople(choiceData({keys:['p']}));
  assert.deepEqual(Array.from(host.data.draft.targets[0].personIds), ['p']);
  host.openGroups(enter('audience',1));
  const oldGroup = choiceData({ids:['d1']});
  host.closeGroups();
  host.openGroups(enter('targets',1));
  await host.confirmGroups(oldGroup);
  assert.deepEqual(Array.from(host.data.draft.targets[1].workGroupIds), ['e1']);
  host.closeGroups(oldGroup);
  assert.ok(host.data.groupPicker);
  await host.confirmGroups(choiceData({ids:['d1']}));
  assert.deepEqual(Array.from(host.data.draft.targets[1].workGroupIds), ['d1']);
  reopen();
  host.openPeople(enter('targets',0));
  const outdated = choiceData({keys:['p']});
  check.listeners.get('org:changed')();
  await new Promise(resolve=>setImmediate(resolve));
  reopen();
  host.openPeople(enter('targets',0));
  host.confirmPeople(outdated);
  assert.deepEqual(Array.from(host.data.draft.targets[0].personIds), ['q']);
  assert.ok(host.data.pickerVisible);
  host.clearPrivate();
  const markup = fs.readFileSync(filename.slice(0, -3)+'.wxml','utf8');
  assertRuleSpacing(markup);
  assert.equal(markup.split('data-picker-revision="{{pickerRevision}}"').length, 3);

  const f=fixture(async input=>{calls.push(input);return input.name==='getContactDirectoryConfiguration'?config:{status:'success'};});
  const c=f.component;c.activate();await new Promise(resolve=>setImmediate(resolve));
  c.edit({currentTarget:{dataset:{}}}); c.nameInput({detail:{value:'测试规则'}});
  c.openPeople({currentTarget:{dataset:{section:'audience',index:0}}}); c.confirmPeople({detail:{keys:['p']}});
  assert.equal(c.data.activeClause,'');
  assert.equal(c.data.sections[0].clauses[0].selectedPeople[0].personId, 'p');
  assert.equal(c.data.sections[0].clauses[0].missingPeople, false);
  c.data.draft.audience[0].personIds.push('missing-person');
  c.refreshEditor();
  assert.equal(c.data.sections[0].clauses[0].selectedPeople.length, 1);
  assert.equal(c.data.sections[0].clauses[0].missingPeople, true);
  c.data.draft.audience[0].personIds.pop();
  c.refreshEditor();
  c.editSection({currentTarget:{dataset:{section:'targets'}}});
  c.addClause({currentTarget:{dataset:{section:'targets',type:'people'}}});
  assert.equal(c.data.activeClause,'targets-1');
  assert.equal(c.data.draft.targets[1].type,'people');
  c.editSection({currentTarget:{dataset:{section:'audience'}}});
  assert.deepEqual(Array.from(c.data.draft.audience[0].personIds),['p']);
  c.removeClause({currentTarget:{dataset:{section:'targets',index:1}}});
  c.finishSection();assert.equal(c.data.activeSection,'');
  c.toggleChoice({currentTarget:{dataset:{id:'phone'}}});
  c.save();await new Promise(resolve=>setImmediate(resolve));
  const submitted=calls.find(call=>call.name==='saveContactDirectoryRule').data;
  assert.deepEqual(JSON.parse(JSON.stringify(submitted)),{id:'',version:0,name:'测试规则',enabled:true,audience:[{type:'people',personIds:['p']}],targets:[{type:'self'}],fieldIds:['phone']});
  assert(f.events.some(event=>event.name==='busychange'&&event.detail.busy));assert.equal(c.data.busy,false);assert.equal(c.data.draft,null);
  c.setData({rules:[{id:'r',version:1,name:'规则',enabled:true}],selected:['r']});c.deleteSelected();
  assert.equal(c.data.deleteTargets.length,1);c.cancelDelete();assert(!calls.some(call=>call.name==='batchContactDirectoryRules'));
  c.deleteSelected();c.confirmDelete();await new Promise(resolve=>setImmediate(resolve));
  assert(calls.some(call=>call.name==='batchContactDirectoryRules'));assert.equal(c.data.deleteTargets,null);
  c.clearPrivate();assert.equal(f.listeners.size,0);assert.equal(c.data.people.length,0);
  assert.equal(c.data.batchMode,false);assert.equal(c.data.activeSection,'');

  let savedRule;
  const attempts = [];
  const unrestricted = fixture(async input => {
    if (input.name === 'getContactDirectoryConfiguration') {
      return { ...config, rules: savedRule ? [savedRule] : [], natures: [{ id: 'staff', name: 'Staff' }] };
    }
    attempts.push(input.data);
    if (attempts.length === 1) return { status: 'directory_staleReferences' };
    savedRule = { ...input.data, id: 'unrestricted', version: 1 };
    return { status: 'success' };
  });
  const editor = unrestricted.component;
  editor.activate();
  await new Promise(resolve => setImmediate(resolve));
  editor.edit({ currentTarget: { dataset: {} } });
  await editor.save();
  assert.equal(editor.data.notice, editor.data.copy.nameRequired);
  editor.nameInput({ detail: { value: 'x'.repeat(81) } });
  assert.equal(editor.data.notice, editor.data.copy.nameTooLong);
  editor.nameInput({ detail: { value: 'Unrestricted nature' } });
  assert.equal(editor.data.notice, '');
  assert.equal(editor.data.validationAnchor, '');
  const audience = { section: 'audience', index: 0 };
  editor.typeChange({ currentTarget: { dataset: audience }, detail: { value: 1 } });
  await editor.save();
  assert.equal(attempts.length, 0);
  assert.equal(editor.data.activeClause, 'audience-0');
  assert.equal(editor.data.validationAnchor, 'directory-clause-audience-0');
  assert.notEqual(editor.data.notice, '');
  await editor.toggleChoice({ currentTarget: { dataset: { ...audience, key: 'departmentIds', id: 'd' } } });
  assert.equal(editor.data.notice, '');
  assert.equal(editor.data.validationAnchor, '');
  await editor.toggleChoice({ currentTarget: { dataset: { ...audience, key: 'natureIds', id: 'staff' } } });
  editor.clearNature({ currentTarget: { dataset: audience } });
  await editor.save();
  assert.notEqual(editor.data.notice, '');
  const serverFailure = editor.data.notice;
  editor.refreshEditor();
  assert.equal(editor.data.notice, serverFailure);
  assert.ok(editor.data.draft);
  assert.equal(editor.data.busy, false);
  await editor.save();
  assert.equal(attempts.length, 2);
  assert.deepEqual(JSON.parse(JSON.stringify(attempts[1].audience)), [{ type: 'scope', natureIds: [], departmentIds: ['d'], identityCategoryIds: [], workGroupIds: [] }]);
  assert.equal(editor.data.draft, null);
  assert.equal(editor.data.rules[0].id, 'unrestricted');
  editor.clearPrivate();

  const writes = [];
  const assignedRule = { enabled: true, version: 1, audience: [{ type: 'people', personIds: ['p'] }],
    targets: [{ type: 'self' }], fieldIds: [] };
  const rows = Array.from({ length: 12 }, (_, index) => ({ ...assignedRule, id: 'r' + index, name: 'Rule ' + index }));
  const selectedAnchors = [], editorRequests = [];
  const returningAdmin = fixture(async input => {
    editorRequests.push(input.name);
    if (input.name === 'getContactDirectoryConfiguration') return { ...config, rules: rows };
    assert.equal(input.name, 'saveContactDirectoryRule');
    const rule = { ...input.data, id: 'new', version: 1 };
    rows.push(rule);
    return { status: 'success', rule };
  });
  const adminEditor = returningAdmin.component;
  adminEditor.createSelectorQuery = () => ({
    select(selector) { selectedAnchors.push(selector); this.element = true; return this; },
    boundingClientRect() { return this; }, selectViewport() { return this; }, scrollOffset() { return this; },
    exec(cb) { cb(this.element ? [{ top:100 }, { scrollTop:0 }] : [{ scrollTop:2891 }]); }
  });
  adminEditor.activate();
  await new Promise(resolve => setImmediate(resolve));
  adminEditor.edit({ currentTarget: { dataset: { id: 'r11' } } });
  adminEditor.cancel();
  assert.equal(returningAdmin.scrolls.at(-1).scrollTop, 2891);
  adminEditor.edit({ currentTarget: { dataset: {} } });
  adminEditor.nameInput({ detail: { value: 'New rule' } });
  await adminEditor.save();
  assert.equal(adminEditor.data.notice, adminEditor.data.copy.audiencePeopleRequired);
  adminEditor.openPeople(condition);
  adminEditor.confirmPeople({ detail: { keys: ['p'] } });
  assert.equal(adminEditor.data.notice, '');
  adminEditor.toggleFields();
  assert.equal(adminEditor.data.notice, '');
  await adminEditor.save();
  assert.deepEqual(editorRequests, ['getContactDirectoryConfiguration', 'saveContactDirectoryRule', 'getContactDirectoryConfiguration']);
  assert.equal(adminEditor.data.rules[12].audience[0].personIds[0], 'p');
  assert.equal(selectedAnchors.at(-1), '#directory-rule-row-new');
  adminEditor.clearPrivate();
  const limited = fixture(async input => {
    if (input.name === 'getContactDirectoryConfiguration') return {
      ...config, canCreate: false, rules: [
        { ...assignedRule, id: 'readable', name: 'Read only', canUpdate: false, canDelete: false },
        { ...assignedRule, id: 'editable', name: 'Editable', canUpdate: true, canDelete: false },
        { ...assignedRule, id: 'deletable', name: 'Deletable', canUpdate: false, canDelete: true }
      ]
    };
    writes.push(input.data);
    return { status: 'success' };
  }).component;
  limited.activate(); await new Promise(resolve => setImmediate(resolve));
  assert.equal(limited.data.canCreateRule, false);
  const selectRule = (id, copy = false) => ({ currentTarget: { dataset: { id, copy } } });
  limited.edit(selectRule());
  limited.edit(selectRule('readable'));
  limited.edit(selectRule('editable', true));
  limited.toggleEnabled(selectRule('readable'));
  assert.equal(limited.data.draft, null);
  assert.equal(writes.length, 0);
  limited.edit(selectRule('editable'));
  assert.equal(limited.data.draft.id, 'editable');
  limited.cancel();
  limited.toggleBatch();
  limited.toggleRule(selectRule('readable'));
  assert.equal(limited.data.selected.length, 0);
  limited.selectAll();
  assert.deepEqual(Array.from(limited.data.selected), ['deletable']);
  limited.deleteSelected();
  limited.data.rules[2].canDelete = false;
  limited.confirmDelete();
  assert.equal(writes.length, 0);
  limited.cancelDelete();
  limited.data.rules[2].canDelete = true;
  limited.deleteSelected();
  limited.confirmDelete();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(JSON.parse(JSON.stringify(writes)), [{ action: 'delete', rules: [{ id: 'deletable', version: 1 }] }]);
  limited.clearPrivate();

  // 结束本轮清掉勾选。取消编辑和取消删除都只是回到本轮选择。
  const batchWrites = [];
  const batch = fixture(async input => {
    if (input.name === 'getContactDirectoryConfiguration') return {
      ...config, rules: ['a', 'b', 'locked'].map(id => ({
        ...assignedRule, id, name:id, canUpdate:true, canDelete:id !== 'locked'
      }))
    };
    batchWrites.push(input.data);
    return { status: 'directory_conflict', message: 'mock-failure' };
  }).component;
  batch.activate();
  await new Promise(resolve => setImmediate(resolve));
  batch.toggleBatch();
  batch.toggleRule(selectRule('a'));
  batch.edit(selectRule('a'));
  batch.cancel();
  assert.deepEqual(Array.from(batch.data.selected), ['a']);
  batch.toggleBatch();
  assert.equal(batch.data.batchMode, false);
  assert.equal(batch.data.selected.length, 0);
  assert.equal(batch.data.selectedText, batch.data.copy.selectedRules.replace('{count}', '0'));
  assert.equal(batch.data.rules.some(rule => rule.selected), false);
  batch.selectAll();
  batch.toggleRule(selectRule('a'));
  assert.equal(batch.data.selected.length, 0);
  batch.toggleBatch();
  batch.toggleRule(selectRule('b'));
  batch.deleteSelected();
  batch.toggleBatch();
  assert.equal(batch.data.batchMode, true);
  assert.deepEqual(Array.from(batch.data.deleteTargets, rule => rule.id), ['b']);
  batch.cancelDelete();
  assert.equal(batchWrites.length, 0);
  assert.deepEqual(Array.from(batch.data.selected), ['b']);
  batch.deleteSelected();
  batch.confirmDelete();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(JSON.parse(JSON.stringify(batchWrites)), [{ action:'delete', rules:[{id:'b',version:1}] }]);
  assert.equal(batch.data.notice, 'mock-failure');
  const template = fs.readFileSync(path.join(path.dirname(filename), 'contact-directory.wxml'), 'utf8');
  const preview = template.slice(template.indexOf('id="directory-delete"'), template.indexOf('bindtap="cancelDelete"'));
  assert.ok(preview.includes('aria-role="alert">{{notice}}'));
  batch.cancelDelete();
  assert.equal(batch.data.notice, '');
  assert.deepEqual(Array.from(batch.data.selected), ['b']);
  batch.clearSelection();
  assert.equal(batch.data.selected.length, 0);
  batch.selectAll();
  assert.deepEqual(Array.from(batch.data.selected), ['a','b']);
  batch.clearPrivate();
  assert.equal(batch.data.selected.length, 0);
  assert.equal(batch.data.batchMode, false);

  const feedback = baseRequire('../../locales/zh-CN/requestFeedback');
  for (const failure of [null, {statusCode:500, message:'failure'}, {timedOut:true, message:'timeout'}, {status:'unrecognized_response', message:'invalid'}]) {
    let attempts = 0, reads = 0;
    const pending = fixture(async input => {
      if (input.name === 'getContactDirectoryConfiguration') {
        reads++;
        if (reads === 2) return {status:'network_failed', message:'read-failed'};
        return {...config,rules:[{...assignedRule,id:'a',name:'A',canDelete:true}]};
      }
      attempts++;
      if (failure && failure.timedOut) throw failure;
      return failure;
    }).component;
    pending.activate();
    await new Promise(resolve => setImmediate(resolve));
    pending.toggleBatch();
    pending.toggleRule(selectRule('a'));
    pending.deleteSelected();
    pending.confirmDelete();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(pending.data.deleteUnconfirmed, true);
    assert.equal(pending.data.deleteText, feedback.unknownTitle);
    assert.ok(pending.data.copy.verifyRuleDeletion);
    assert.equal(pending.data.notice, pending.data.copy.verifyRuleDeletion);
    assert.equal(pending.data.closeAction, baseRequire('../../locales/zh-CN/common').actions.close);
    assert.equal(pending.data.refreshAction, feedback.refreshAction);
    pending.confirmDelete();
    assert.equal(attempts, 1);
    await pending.load();
    assert.equal(pending.data.loadFailed, true);
    assert.equal(pending.data.notice, 'read-failed');
    if (failure && failure.timedOut) {
      pending.cancelDelete();
      assert.equal(pending.data.deleteTargets, null);
      assert.equal(pending.data.notice, feedback.writeResultUnknown);
      pending.deleteSelected();
      assert.equal(pending.data.deleteTargets, null);
    }
    pending.confirmDelete();
    await pending.load();
    assert.equal(attempts, 1);
    assert.equal(reads, 3);
    assert.equal(pending.data.deleteUnconfirmed, false);
    assert.equal(pending.data.deleteTargets, null);
    assert.equal(pending.data.selected.length, 0);
    assert.equal(pending.blocked(), false);
    pending.clearPrivate();
  }

  let resolveRead;const late=fixture(()=>new Promise(resolve=>{resolveRead=resolve;}));late.component.activate();late.component.clearPrivate();resolveRead(config);await new Promise(resolve=>setImmediate(resolve));
  assert.equal(late.component.data.people.length,0);
  let finishDetail;
  const basic = { key:'entry',name:'联系人',departmentId:'d1',departmentName:'部门',identityCategoryId:'i1',identityCategoryName:'成员',fields:[],relatedKeys:[] };
  const lazyCalls=[];
  const lazy = fixture(input => {
    lazyCalls.push(input);
    return input.data.key ? new Promise(resolve=>{finishDetail=resolve;}) : Promise.resolve({status:'success',groups:[{key:'group',name:'部门',items:[basic]}]});
  });
  lazy.component.data.admin=false; lazy.component.activate(); await new Promise(resolve=>setImmediate(resolve));
  assert.equal(lazyCalls[0].data.summaryOnly,true);
  assert.equal(lazyCalls.length,1);
  assert.equal(lazy.component.data.hasContacts, true);
  lazy.component.search({ detail: { value: 'absent' } });
  assert.equal(lazy.component.data.hasContacts, false);
  lazy.component.search({ detail: { value: '' } });
  assert.equal(lazy.component.data.hasContacts, true);
  const filterEvent = key => ({ currentTarget: { dataset: { key } } });
  lazy.component.toggleTag(filterEvent('department:d1'));
  lazy.component.toggleTag(filterEvent('identity:i1'));
  assert.deepEqual(Array.from(lazy.component.data.selectedTags), ['department:d1', 'identity:i1']);
  lazy.component.clearTagGroup(filterEvent('department'));
  assert.deepEqual(Array.from(lazy.component.data.selectedTags), ['identity:i1']);
  assert.equal(lazy.component.data.tagGroups.find(group => group.key === 'department').selectedCount, 0);
  lazy.component.clearTags();
  assert.equal(lazy.component.data.selectedTags.length, 0);
  assert.equal(lazyCalls.length, 1);
  const opening=lazy.component.openContact({currentTarget:{dataset:{key:'entry'}}});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(lazy.component.data.detailLoading,true);
  lazy.component.clearPrivate();
  finishDetail({status:'success',contact:{...basic,fields:[{label:'电话',type:'phone',value:'13800138000'}]}}); await opening;
  assert.equal(lazy.component.data.contact,null);
  lazy.component.activate(); await new Promise(resolve=>setImmediate(resolve));
  const secondOpen=lazy.component.openContact({currentTarget:{dataset:{key:'entry'}}});
  await new Promise(resolve=>setImmediate(resolve));
  finishDetail({status:'success',contact:{...basic,fields:[{label:'电话',type:'phone',value:'13800138000'}]}}); await secondOpen;
  assert(lazy.component.data.contact.copyText.includes('电话：13800138000'));
  assert.equal(lazy.component.data.hasDetailFields, true);
  lazy.component.clearPrivate(); assert.equal(lazy.component.data.contact,null);
  const first = { ...basic, key:'a', assignmentNature:'staff', assignmentNatureName:'Staff', departmentId:'a', departmentName:'Office A', workGroupId:'g1', workGroupName:'Planning' };
  const last = { ...first, key:'b', departmentId:'b', departmentName:'Office B', workGroupId:'g2' };
  const related = { ...last, identityCategoryName:'Lead', fields:[{label:'Hidden',value:'private'}] };
  const directory = fixture(async input => input.data.key
    ? {status:'success',contact:{...first,relatedPositions:[related]}}
    : {status:'success',groups:[{key:'org',items:[first,last]}]});
  const list = directory.component;
  list.data.admin = false;
  list.activate(); await new Promise(resolve=>setImmediate(resolve));
  const choice = key => ({ currentTarget:{ dataset:{key} } });
  const returnCalls = [];
  let pendingContact;
  const returning = fixture(async ({ data }) => {
    returnCalls.push(data.key || 'list');
    if (data.key) {
      if (returnCalls.length === 2) return { status:'success', contact:first };
      if (returnCalls.length === 3) return new Promise(resolve => { pendingContact = resolve; });
      return { status:'directory_contactUnavailable', message:'unavailable' };
    }
    return { status:'success', groups:[{ key:'org', items:returnCalls.length === 1 ? [first,last] : [last] }] };
  });
  const reader = returning.component;
  reader.data.admin = false;
  reader.activate();
  await new Promise(resolve => setImmediate(resolve));
  reader.search({detail:{value:'Office'}});
  reader.toggleTag(choice('nature:staff'));
  reader.toggleTag(choice('department:a'));
  reader.createSelectorQuery = () => ({
    select() { this.element = true; return this; }, boundingClientRect() { return this; },
    selectViewport() { return this; }, scrollOffset() { return this; },
    exec(cb) { cb(this.element ? [{ top:100 }, { scrollTop:0 }] : [{ scrollTop:3250 }]); }
  });
  await reader.openContact(choice('a'));
  reader.returnToDirectory();
  assert.equal(reader.data.detailKey, '');
  assert.equal(reader.data.query, 'Office');
  assert.deepEqual(Array.from(reader.data.selectedTags), ['nature:staff','department:a']);
  assert.equal(returning.scrolls.at(-1).scrollTop, 3250);
  const delayed = reader.openContact(choice('a'));
  await new Promise(resolve => setImmediate(resolve));
  reader.returnToDirectory();
  pendingContact({status:'success',contact:first});
  await delayed;
  assert.equal(reader.data.contact, null);
  assert.deepEqual(returnCalls,['list','a','a']);
  await reader.openContact(choice('a'));
  assert.equal(reader.data.contact, null);
  assert.equal(reader.data.groups.length, 0);
  assert.ok(reader.data.detailNotice);
  reader.returnToDirectory();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(returnCalls,['list','a','a','a','list']);
  assert.deepEqual(Array.from(reader.data.selectedTags),['nature:staff']);
  assert.equal(reader.data.query, 'Office');
  assert.equal(reader.data.groups[0].items[0].key, 'b');
  reader.clearPrivate();
  for (const key of ['nature:staff','department:a','workGroup:g1']) list.toggleTag(choice(key));
  await list.openContact(choice('a'));
  assert.deepEqual(list.data.contact.related[0].assignment, {
    assignmentNatureName:'Staff',departmentName:'Office B',identityCategoryName:'Lead',workGroupName:'Planning',workGroupLabel:'Planning'
  });
  assert.equal(list.data.contact.related[0].label, 'Office B · Lead · Planning');
  list.locate(choice('b'));
  assert.deepEqual(Array.from(list.data.selectedTags), ['nature:staff']);
  assert.ok(list.data.groups.some(group => group.items.some(item => item.key === 'b')));
  assert.equal(list.data.detailKey, '');
  list.clearPrivate();
  const prefixed = { ...first, workGroupName: 'Office A · Planning' };
  const twin = { ...first, key:'twin', workGroupId:'g3', assignmentNatureName:'Other' };
  const position = { key:twin.key, departmentName:twin.departmentName, identityCategoryName:twin.identityCategoryName, workGroupName:twin.workGroupName };
  const sameDepartment = fixture(async input => input.data.key
    ? { status:'success', contact:{ ...prefixed, relatedPositions:[position] } }
    : { status:'success', groups:[{ key:'org', items:[prefixed, twin] }] }).component;
  sameDepartment.data.admin = false;
  await sameDepartment.activate();
  await new Promise(resolve=>setImmediate(resolve));
  const format = baseRequire('../../locales/zh-CN/personnelPicker').groupWithDepartment;
  const searchKey = text => {
    sameDepartment.search({ detail: { value:text } });
    return Array.from(sameDepartment.data.groups, group => Array.from(group.items, item => item.key)).flat();
  };
  sameDepartment.toggleTag(choice('department:a'));
  assert.deepEqual(searchKey(format('Planning', '')), ['a']);
  assert.deepEqual(searchKey('Office A · Planning'), ['a']);
  sameDepartment.toggleTag(choice('workGroup:g3'));
  assert.deepEqual(searchKey(format('Planning', '')), []);
  assert.deepEqual(searchKey('Planning'), ['twin']);
  sameDepartment.clearTags();
  assert.deepEqual(searchKey(''), ['a', 'twin']);
  await sameDepartment.openContact(choice('a'));
  const current = sameDepartment.data.contact;
  assert.equal(current.workGroupName, 'Office A · Planning');
  assert.equal(current.workGroupLabel, format('Planning', ''));
  assert.equal(current.related[0].assignment.workGroupLabel, 'Planning');
  assert.equal(current.related[0].assignment.assignmentNatureName, 'Other');
  assert.ok(current.copyText.includes('Office A · Planning'));
  position.identityCategoryName = 'Reassigned';
  await sameDepartment.openContact(choice('a'));
  assert.equal(sameDepartment.data.contact.related[0].assignment.assignmentNatureName, '');
  sameDepartment.clearPrivate();
  const retryCalls = [];
  const retry = fixture(async input => {
    retryCalls.push(input.data.key);
    if (retryCalls.length === 2) return {status:'error'};
    return { status:'success', contact:input.data.key === 'a' ? { ...first, relatedPositions:[last] } : { ...last, relatedPositions:[] } };
  }).component;
  retry.data.admin = false;
  retry.properties.initialKey = 'a';
  retry.activate(); await new Promise(resolve=>setImmediate(resolve));
  await retry.locate(choice('b'));
  assert.ok(retry.data.detailNotice);
  await retry.openContact(choice(''));
  assert.deepEqual(retryCalls, ['a','b','b']);
  assert.equal(retry.data.contact.key, 'b');
  assert.equal(retry.data.detailNotice, '');
  retry.clearPrivate();

  const directCalls=[];
  const direct=fixture(async input=>{ directCalls.push(input); return input.data.key ? {status:'success',contact:{...basic,key:input.data.key,relatedPositions:[{key:'other',label:'server-generated-label',hasAssignment:true,departmentName:'Department',identityCategoryName:'Role',workGroupName:''}]}} : {status:'success',groups:[]}; });
  direct.component.data.admin=false; direct.component.properties.initialKey='entry'; direct.component.activate(); await new Promise(resolve=>setImmediate(resolve));
  assert.equal(directCalls.length,1); assert.equal(directCalls[0].data.key,'entry');
  assert.equal(direct.component.data.contact.related[0].label,'Department · Role');
  assert.equal(direct.component.data.hasRelatedPositions, true);
  await direct.component.openContact({currentTarget:{dataset:{key:'other'}}});
  assert.equal(directCalls[1].data.key,'other'); assert.equal(direct.component.data.contact.key,'other');
  direct.component.returnToDirectory();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(directCalls[2].data.summaryOnly,true);
  direct.component.clearPrivate();
  assert.equal(direct.component.data.contact,null);
  assert.equal(directCalls.length,3);
  direct.component.activate(); await new Promise(resolve=>setImmediate(resolve));
  assert.equal(directCalls[3].data.summaryOnly,true);
  direct.component.clearPrivate();
  direct.component.properties.initialKey=''; direct.component.activate(); await new Promise(resolve=>setImmediate(resolve));
  assert.equal(directCalls[4].data.summaryOnly,true);
  direct.component.clearPrivate();
  console.log('PASS 小程序真实保存参数、人员确认、删除取消/确认、处理提示、隐藏清理和迟到响应丢弃');
}
main().catch(error=>{console.error(error);process.exitCode=1;});
