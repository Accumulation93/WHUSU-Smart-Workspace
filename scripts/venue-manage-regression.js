'use strict';
const path = require('node:path');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const test = require('node:test');
const vm = require('node:vm');
const root = process.cwd();
const dir = 'miniprogram/subpackages/venue/pages/venueManage';
const target = path.resolve(root, dir);
const read = name => fs.readFileSync(path.join(target,name),'utf8');
const api = require(path.join(root,'miniprogram/utils/api'));
const org = require(path.join(root,'miniprogram/utils/orgSession'));
const ruleDisplay = require(path.join(root,'miniprogram/subpackages/venue/utils/venueRuleDisplay'));
const feedback = require(path.join(root,'miniprogram/locales/zh-CN/requestFeedback'));
const markup = read('venueManagementContent.wxml');
const style = read('venueManage.wxss');
const room = { id:'v',name:'A'.repeat(200),location:'B'.repeat(500),description:null,image_url:'stored' };
const flow = { id:'f',name:'审批',allow_user_select:0,allow_designate_first:0,allow_designate_next:0,is_active:1,steps:[] };
const evt = (id='v', field='', value=true, type='open') => ({ currentTarget:{ dataset:{ id,field,type } },detail:{value} });
const pause = () => { let resume; const result = new Promise(resolve=>{resume=resolve;}); return {resume,result}; };
const ok = {status:'success'};
const directory = { ...ok, venues:[room], configurationVenues:[{id:'v',name:room.name}] };
global.wx = {getStorageSync(){return '';},setStorageSync(){}};
function page(reply = () => ok, confirm = () => Promise.resolve({confirm:true})) {
  const calls = [], notices = [], titles = [];
  const module = {exports:{}};
  const filename = path.join(target, 'venueManagementBehavior.js');
  vm.runInNewContext(read('venueManagementBehavior.js'),{module, Behavior:v=>v, require(name){
    if(name.includes('/locales/'))return require(path.resolve(root,dir,name));
    if(name.endsWith('/api'))return {...api,callFunction:async o=>{calls.push(o);return reply(o);},showShortToast:t=>notices.push(t)};
    if(name.endsWith('/orgSession'))return org;
    if(name.endsWith('/venueRuleDisplay'))return ruleDisplay;
    if(name.endsWith('/actionFeedback'))return key=>notices.push(key);
    if(name.endsWith('/appToast'))return {showModal(o){titles.push(o.title);notices.push(o.content);const answer=confirm(o);if(o.success)answer.then(o.success);return answer;},hideLoading(){}};
    return {};
  }},{filename});
  const value = module.exports;
  return { ...value.methods, calls, notices, titles, _authorizationVisible:true, releaseDialogScrollLock(){}, unbindDialogKeyboard(){},loadFlowReferenceData(){},
    data:{...value.data,venues:[room],configurationVenues:[room],rulesVenueId:'v',ruleTabs:[{key:'open'}],approvalFlows:[{...flow}],selectedFlowId:'f'},
    setData(patch, cb){ for(const [k,v] of Object.entries(patch)){const a=k.replace(/\[(\d+)\]/g,'.$1').split('.');let row=this.data;for(const n of a.slice(0,-1))row=row[n];row[a.at(-1)]=v;} if(cb)cb(); }
  };
}
test('新增时拒绝空白和超长，允许 200 个码点及 500 字位置，成功后回读', async()=>{
  let saved;
  const p = page(o => {if(o.name==='listVenues') return {...directory,venues:[saved]};saved={...o.data,id:'v',image_url:null};return {...ok,id:'v'};});
  p.startAdd();
  for(const [name,location] of [['  ',''],['🎻'.repeat(201),''],['场地','站'.repeat(501)]]){
    p.data.editName=name;p.data.editLocation=location;await p.saveVenue();
  }
  assert.equal(p.calls.length,0);
  p.data.editName='  '+'🎻'.repeat(200)+' ';p.data.editLocation=room.location;await p.saveVenue();
  assert.deepEqual(p.calls.map(o=>o.name),['saveVenue','listVenues']);
  assert.equal(p.data.venues[0].name,'🎻'.repeat(200));
  assert.equal(p.data.venues[0].location.length,500);
  assert.equal(p.data.editing,false);
});
test('连点一次写入，保存期间不能改动草稿，拒绝后仍能修正',async()=>{
  const pending=pause(); const p=page(()=>pending.result);p.startAdd();p.data.editName='甲';
  const one=p.saveVenue(), two=p.saveVenue();
  p.cancelEdit();p.startAdd();p.onFieldInput(evt('','editName','乙'));
  pending.resume({status:'forbidden'});await Promise.all([one,two]);
  assert.equal(p.calls.length,1);assert.equal(p.data.editName,'甲');
  assert.equal(p.data.editing,true);assert.equal(p.data.venueSaving,false);assert.equal(p.notices.length,1);
  p.onFieldInput(evt('','editName','丙'));assert.equal(p.data.editName,'丙');
});
test('隐藏后迟到响应不会关闭新草稿、提示成功或发起刷新',async()=>{
  const pending=pause();const p=page(()=>pending.result);
  p.startAdd();p.data.editName='甲';const save=p.saveVenue();
  p.managementHide();p._authorizationVisible=true;p.startAdd();p.data.editName='乙';
  pending.resume({...ok,id:'v'});await save;
  assert.equal(p.data.editing,true);assert.equal(p.data.editName,'乙');assert.equal(p.calls.length,1);assert.equal(p.notices.length,0);
});
test('有权限编辑时保留图片，字段缺失时禁止写入',async()=>{
  const p=page(o=>o.name==='listVenues'?directory:{...ok,id:'v'});p.startEdit(evt());await p.saveVenue();
  assert.equal(p.calls[0].data.imageUrl,room.image_url);
  assert.deepEqual(p.notices, []);
  p.data.venues=[{id:'v',name:'乙'}];p.startEdit(evt());assert.equal(p.data.editing,false);
});
test('确认删除时展示对象，取消或权限撤销都不提交',async()=>{
  const pending=pause();const p=page(()=>ok,()=>pending.result);
  p.data.authorizationEnforced=true;p.data.actionCapabilities={'venue.resources.delete':true};
  const removing=p.deleteVenue(evt());p.data.actionCapabilities={};pending.resume({confirm:true});await removing;
  assert.equal(p.calls.length,0);assert.ok(p.notices[0].includes(room.name));
  const q=page(()=>ok,()=>Promise.resolve({confirm:false}));await q.deleteVenue(evt());assert.equal(q.calls.length,0);
});
test('已保存但刷新失败可以重新读取，不能重复写入',async()=>{
  let failed=true;const p=page(o=>o.name==='listVenues'?failed?{status:'forbidden'}:directory:{...ok,id:'v'});
  p.startAdd();p.data.editName='乙'; await p.saveVenue();
  assert.equal(p.data.venueLoadFailed,true);assert.equal(p.data.editing,false);
  assert.equal(p.titles[0],p.data.localeCopy.venueSaved);
  assert.equal(p.notices.length,1);assert.ok(p.notices[0]);assert.notEqual(p.notices[0],p.titles[0]);
  failed=false;await p.loadVenues();assert.equal(p.data.venueLoadFailed,false);
  assert.equal(p.calls.filter(c=>c.name==='saveVenue').length,1);
});
test('事由保存后回读，回读失败仅显示一次说明，正常刷新不弹框',async()=>{
  let rows=[], fail=false;
  const p=page(({name,data})=>{
    if(name==='saveVenueBookingPurpose'){rows=[{id:'rule',text:data.text}];return ok;}
    if(name==='listVenueBookingPurposes')return fail?{status:'forbidden'}:{...ok,purposes:rows};
    throw new Error(name);
  });
  p.data.purposeEditId='';p.data.purposeEditText='  活动  ';
  await p.savePurpose();
  assert.equal(p.data.purposes[0].text,'活动');
  assert.deepEqual(p.notices,[]);
  p.startEditPurpose({currentTarget:{dataset:{id:'rule'}}});
  p.data.purposeEditText='会议';fail=true;
  await p.savePurpose();
  assert.equal(p.notices.length,1);
  assert.equal(p.titles[0],p.data.localeCopy.purposeSaved);
  fail=false;await p.loadPurposes();
  assert.equal(p.data.purposes[0].text,'会议');
  assert.deepEqual(p.calls.map(o=>o.name),['saveVenueBookingPurpose','listVenueBookingPurposes','saveVenueBookingPurpose','listVenueBookingPurposes','listVenueBookingPurposes']);
});
test('未知写入结果不误导立即重试且保留草稿',async()=>{
  const p=page(()=>({status:'unrecognized_response'}));p.startAdd();p.data.editName='甲';await p.saveVenue();
  assert.equal(p.notices[0],feedback.writeResultUnknown);assert.equal(p.calls.length,1);assert.equal(p.data.editName,'甲');assert.equal(p.data.editing,true);
});
test('长名称与描述独立换行，受限场地不显示规则入口',async()=>{
  assert.match(style,/\.list-item-stacked \.list-name,[^}]+overflow-wrap:\s*anywhere/);
  assert.match(markup,/item.configuration && ruleTabs.length/g);
  const p=page(()=>({...directory,configurationVenues:[]}));p.data.authorizationEnforced=true;p.data.actionCapabilities={};
  await p.loadVenues();assert.equal(p.data.venues[0].configuration,false);
});
function listResult(o) {
  if(o.name==='listVenueApprovalFlows')return {...ok, flows:[{...flow}]};
  if(o.name==='listVenueOpenRules')return {...ok, rules:[{id:'o',cycle_type:'monthly',cycle_values:[2,12],name:'月',time_start:'12:25',time_end:'13:17',is_active:0}]};
  if(o.name==='listVenueBookingRules')return {...ok,rules:[{id:'b',rule_type:'person',is_active:1}]};
  return {...ok,rules:[]};
}
test('没有规则权限不打开窗口、也不请求规则',async()=>{
  const p=page(listResult);p.data.authorizationEnforced=true;p.data.configurationVenues=[];p.data.actionCapabilities={'venue.openRules.read':true};
  await p.openRules(evt());assert.equal(p.data.rulesVisible,false);assert.equal(p.calls.length,0);
});
test('读取失败可重试，开放周期、时刻和指定审批人名称可回显',async()=>{
  let fail=true;const p=page(o=>fail&&o.name==='listVenueOpenRules'?{status:'forbidden'}:listResult(o));
  await p.openRules(evt());assert.equal(p.data.rulesFailed,true);assert.equal(p.data.rulesLoading,false);
  fail=false;await p.refreshRules();assert.equal(p.data.rulesFailed,false);
  assert.match(p.data.openRules[0]._timeLabel,/12:25.+13:17/);assert.equal(p.data.bookingRules[0]._ruleTypeLabel,p.getRuleTypeLabel('person'));
  p.openRuleEditor(evt('o'));assert.equal(p.data.ruleForm._cycleTypeIndex,2);assert.equal(p.data.ruleForm.cycleType,'monthly');
});
test('规则窗口关闭后迟到读取不回填，也不再发下一个请求',async()=>{
  const pending=pause();const p=page(o=>o.name==='listVenueOpenRules'?pending.result:listResult(o));
  const read=p.openRules(evt());const count=p.calls.length;p.closeRules();
  pending.resume(listResult({name:'listVenueOpenRules'}));await read;
  assert.equal(p.data.openRules.length,0);assert.equal(p.calls.length,count);assert.equal(p.data.rulesVenueId,'');
});
test('开关互斥写入，第二次提交保留第一次成功设置',async()=>{
  const pending=pause();const p=page(()=>pending.result);p.data.rulesVisible=true;
  const first=p.toggleApprovalFlowFlag(evt('f','allow_designate_first'));
  const second=p.toggleApprovalFlowFlag(evt('f','allow_designate_next'));
  pending.resume(ok);await Promise.all([first,second]);assert.equal(p.calls.length,1);
  await p.toggleApprovalFlowFlag(evt('f','allow_designate_next'));
  assert.equal(p.calls[1].data.allowDesignateFirst,true);assert.equal(p.calls[1].data.allowDesignateNext,true);
  assert.equal(p.calls[1].data.allowUserSelect,false);assert.equal(p.data.approvalFlow.allow_designate_next,1);
});
test('开关保存遭拒恢复原值，角色切换后的响应不覆盖新角色',async()=>{
  const p=page(o=>o.name==='saveVenueApprovalFlowMeta'?{status:'forbidden'}:listResult(o));p.data.rulesVisible=true;
  await p.toggleApprovalFlowFlag(evt('f','allow_user_select'));
  assert.equal(p.data.approvalFlows[0].allow_user_select,0);assert.equal(p.data.flowFlagSaving,false);
  assert.equal(p.calls.filter(o=>o.name==='saveVenueApprovalFlowMeta').length,1);
  assert.equal(p.calls.filter(o=>o.name==='listVenueApprovalFlows').length,1);
  const pending=pause();const q=page(()=>pending.result);q.data.rulesVisible=true;
  const toggling=q.toggleApprovalFlowFlag(evt('f','allow_designate_first'));q.managementHide();
  q.data.approvalFlows=[{...flow}];q._authorizationVisible=true;pending.resume(ok);await toggling;
  assert.equal(q.data.approvalFlows[0].allow_designate_first,0);assert.equal(q.notices.length,0);
});
test('状态缺失不能显示启用，长名称进入正文，三个开关分行并且不被文字挤压',()=>{
  const rules=markup.slice(markup.indexOf('<viewport-portal wx:if="{{rulesVisible}}" keyboard-height="{{dialogBodyInset.window || 0}}">'),markup.indexOf('<!-- ═══ Rule Editor'));
  assert.equal(rules.split('item.is_active === 0 || item.is_active === 1').length-1,4);
  assert.ok(rules.indexOf('{{rulesVenueName}}')>rules.indexOf('<scroll-view'));
  assert.equal(rules.split('disabled="{{flowFlagSaving ||').length-1,3);
  assert.match(style,/\.flow-switch-row\s*\{[^}]+flex-direction:\s*column/);
  assert.match(style,/\.flow-switch-item switch\s*\{[^}]+flex:\s*none/);
});
