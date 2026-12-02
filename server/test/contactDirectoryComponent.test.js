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
async function main() {
  const calls=[];
  const config={status:'success',rules:[],people:[{personId:'p',name:'人员',assignments:[]}],fields:[{id:'phone',label:'电话',type:'phone'}],departments:[{id:'d',name:'部门'}],identities:[],workGroups:[]};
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
  editor.nameInput({ detail: { value: 'Unrestricted nature' } });
  const audience = { section: 'audience', index: 0 };
  editor.typeChange({ currentTarget: { dataset: audience }, detail: { value: 1 } });
  await editor.save();
  assert.equal(attempts.length, 0);
  assert.equal(editor.data.activeClause, 'audience-0');
  assert.equal(editor.data.validationAnchor, 'directory-clause-audience-0');
  assert.notEqual(editor.data.notice, '');
  await editor.toggleChoice({ currentTarget: { dataset: { ...audience, key: 'departmentIds', id: 'd' } } });
  await editor.toggleChoice({ currentTarget: { dataset: { ...audience, key: 'natureIds', id: 'staff' } } });
  editor.clearNature({ currentTarget: { dataset: audience } });
  await editor.save();
  assert.notEqual(editor.data.notice, '');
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
  assert.equal(lazy.component.data.detailLoading,true);
  lazy.component.clearPrivate();
  finishDetail({status:'success',contact:{...basic,fields:[{label:'电话',type:'phone',value:'13800138000'}]}}); await opening;
  assert.equal(lazy.component.data.contact,null);
  lazy.component.activate(); await new Promise(resolve=>setImmediate(resolve));
  const secondOpen=lazy.component.openContact({currentTarget:{dataset:{key:'entry'}}});
  finishDetail({status:'success',contact:{...basic,fields:[{label:'电话',type:'phone',value:'13800138000'}]}}); await secondOpen;
  assert(lazy.component.data.contact.copyText.includes('电话：13800138000'));
  assert.equal(lazy.component.data.hasDetailFields, true);
  lazy.component.clearPrivate(); assert.equal(lazy.component.data.contact,null);
  const directCalls=[];
  const direct=fixture(async input=>{ directCalls.push(input); return input.data.key ? {status:'success',contact:{...basic,key:input.data.key,relatedPositions:[{key:'other',label:'server-generated-label',hasAssignment:true,departmentName:'Department',identityCategoryName:'Role',workGroupName:''}]}} : {status:'success',groups:[]}; });
  direct.component.data.admin=false; direct.component.properties.initialKey='entry'; direct.component.activate(); await new Promise(resolve=>setImmediate(resolve));
  assert.equal(directCalls.length,1); assert.equal(directCalls[0].data.key,'entry');
  assert.equal(direct.component.data.contact.related[0].label,'Department · Role');
  assert.equal(direct.component.data.hasRelatedPositions, true);
  await direct.component.openContact({currentTarget:{dataset:{key:'other'}}});
  assert.equal(directCalls[1].data.key,'other'); assert.equal(direct.component.data.contact.key,'other');
  direct.component.clearPrivate();
  assert.equal(direct.component.data.contact,null);
  assert.equal(directCalls.length,2);
  direct.component.properties.initialKey=''; direct.component.activate(); await new Promise(resolve=>setImmediate(resolve));
  assert.equal(directCalls[2].data.summaryOnly,true);
  direct.component.clearPrivate();
  console.log('PASS 小程序真实保存参数、人员确认、删除取消/确认、处理提示、隐藏清理和迟到响应丢弃');
}
main().catch(error=>{console.error(error);process.exitCode=1;});
