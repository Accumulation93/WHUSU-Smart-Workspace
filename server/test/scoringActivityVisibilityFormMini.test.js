const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const test=require('node:test');
test('活动列表区分正在加载、确实为空、请求失败和后续有数据', async () => {
  const folder = path.resolve(__dirname, '../../miniprogram/subpackages/scoring/pages/admin');
  const file = path.join(folder, 'modules/activityBehavior.js');
  const home = require('../../shared/locales/zh-CN/home').text;
  const activity = require('../../shared/locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/activityBehavior');
  const notices = [];
  let behavior, revision = 0;
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), {
    module: {}, Behavior(value) { behavior = value; return value; },
    require(name) {
      if (name.endsWith('/orgSession')) return { beginRequest: () => ++revision, isRequestCurrent: (_, token) => token === revision };
      if (name.endsWith('/appToast')) return { showToast: input => notices.push(input.title) };
      if (name.endsWith('/api')) return { createResultError: (_, message) => new Error(message) };
      return require(path.resolve(path.dirname(file), name));
    }
  });
  let response;
  const page = {
    ...behavior.methods, data: { activeTab: 'activities', loadingMap: {} },
    callCloud(name) { assert.equal(name, 'listScoreActivities'); return response; },
    setLoading(key, flag) { this.data.loadingMap[key] = flag; },
    setData(values) { Object.assign(this.data, values); }
  };
  let resolve;
  response = new Promise(done => { resolve = done; });
  const pending = page.loadActivityList();
  assert.equal(page.data.loadingMap.activities, true);
  response = { status: 'success', list: [] };
  await page.loadActivityList();
  assert.equal(page.data.loadingMap.activities, false);
  assert.equal(page.data.activityListNotice, home.noActivity);
  resolve({ status: 'error' });
  await pending;
  assert.equal(page.data.activityListNotice, home.noActivity);
  assert.equal(notices.length, 0);
  for (response of [{ status: 'error' }, { status: 'success' }]) {
    await page.loadActivityList();
    assert.equal(page.data.activityListNotice, activity.copy_8b63ce8619);
    assert.equal(notices.at(-1), activity.copy_8b63ce8619);
  }
  response = { status: 'success', list: [{ id: 'active', name: 'Example' }] };
  await page.loadActivityList();
  assert.equal(page.data.currentActivityId, 'active');
  assert.equal(page.data.activityListNotice, '');
  const host = fs.readFileSync(path.join(folder, 'adminWorkbenchContent.wxml'), 'utf8');
  const panel = fs.readFileSync(path.join(folder, 'components/activityPanel/activityPanel.wxml'), 'utf8');
  assert.ok(host.includes('activity-list-notice="{{activityListNotice}}"'));
  assert.ok(panel.includes('wx:if="{{activityListNotice && !activityList.length}}"'));
  assert.ok(panel.indexOf('{{activityListNotice}}') > panel.indexOf('{{loadingMap.activities}}'));
});

function fixture({session,actionFeedback}={}){
  let behavior;
  const notices=[];
  const extension={visibilityGroups:{emptyGroupError:'{index}'},visibilityLoadFailed:'failed'};
  const sandbox={module:{exports:{}},Behavior(value){behavior=value;},require(name){
    if (name.endsWith('/operationEvents')) return require('../../miniprogram/utils/operationEvents');
    if (name.endsWith('/appToast')) return sandbox.wx;
    if (name.endsWith('/orgSession') && session) return session;
    if (name.endsWith('/actionFeedback') && actionFeedback) return actionFeedback;
    if (name === './editorNavigation') return { revealScoringEditor() {} };
    if (name.endsWith('/actionFeedback')) return require('../../miniprogram/utils/actionFeedback');
    if (name.endsWith('/workGroupScope')) return require('../../miniprogram/utils/workGroupScope');
    if (name.endsWith('/pickerList')) return require('../../miniprogram/utils/pickerList');
    if(name.endsWith('scoringExtension'))return extension;if(name.endsWith('orgSession'))return {beginRequest:()=>({}),isRequestCurrent:()=>true,invalidateRequests(){}};if(name.endsWith('adminUtils'))return {emptyRuleForm:()=>({})};return {};},wx:{showModal(value){notices.push(value);},showToast(){}}};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../../miniprogram/subpackages/scoring/pages/admin/modules/activityBehavior.js'),'utf8'),sandbox);
  const page={data:{activityForm:{name:'A',visibility:{mode:'specified',assignmentIds:['a'],conditionGroups:[{natureIds:['n'],departmentIds:[],identityCategoryIds:[],workGroupIds:[]}]}},loadingMap:{}},...behavior.methods,setData(values){for(const [key,value]of Object.entries(values)){const parts=key.split('.');let target=this.data;for(const part of parts.slice(0,-1))target=target[part];target[parts[parts.length-1]]=value;}},loadActivityVisibilityDictionaries(){},setLoading(){throw new Error('保存应在请求前阻止');}};
  page.data.authorizationEnforced = true;
  page.data.actionCapabilities = { 'scoring.activities.create': true };
  page.data.activityVisibilityDictionaries = { departments: [{ id: 'd', name: 'D' }], workGroups: [] };
  return {page,notices,methods:behavior.methods};
}
test('活动人员读取被拒绝或异常时提醒并保留原选择，切换草稿后丢弃迟到异常', async () => {
  for (const mode of ['rejected', 'exception', 'stale']) {
    const { page, notices } = fixture();
    page.data.activityList = [{ id: 'activity', visibility: { mode: 'specified', assignmentIds: ['seat'] } }];
    page.callCloud = async () => {
      if (mode === 'rejected') return { status: 'forbidden' };
      if (mode === 'stale') page._activityDraftRevision++;
      throw new Error('fixture');
    };
    await page.editActivity({ currentTarget: { dataset: { index: 0 } } });
    assert.equal(page.data.activityForm.visibility.assignmentIds[0], 'seat');
    assert.deepEqual(notices.map(item => item.content), mode === 'stale' ? [] : ['failed']);
  }
});
test('指定工作角色确认保留条件组，条件选择保留指定岗位',async()=>{
  const {page}=fixture();
  const items=[{assignmentId:'b'}];
  page.callCloud=async()=>({status:'success',assignments:items});
  await page.openActivityVisibility();
  assert.equal(page.data.activityVisibilityPicker,true);
  page.confirmActivityVisibility({detail:{items}});
  assert.equal(page.data.activityForm.visibility.conditionGroups[0].natureIds[0],'n');
  page.toggleActivityVisibilityCondition({currentTarget:{dataset:{index:0,key:'departmentIds',id:'d'}}});
  assert.equal(page.data.activityForm.visibility.assignmentIds[0],'b');assert.equal(page.data.activityForm.visibility.conditionGroups[0].departmentIds[0],'d');
});
test('切换可见模式保留草稿，取消选项只取消对应组维度',()=>{
  const {page}=fixture();page.onActivityVisibilityMode({detail:{value:'0'}});page.onActivityVisibilityMode({detail:{value:'1'}});
  assert.equal(page.data.activityForm.visibility.assignmentIds[0],'a');
  page.toggleActivityVisibilityCondition({currentTarget:{dataset:{index:0,key:'natureIds',id:'n'}}});assert.equal(page.data.activityForm.visibility.conditionGroups[0].natureIds.length,0);
});
test('空条件组保存被拒绝，不发出保存请求',async()=>{
  const {page,notices}=fixture();page.data.activityForm.visibility.conditionGroups=[{natureIds:[],departmentIds:[],identityCategoryIds:[],workGroupIds:[]}];await page.saveActivity();assert.equal(notices.length,1);assert.equal(notices[0].content,'1');
});
test('只读规则用户切换活动仍加载对应规则，保留管理权限边界',async()=>{
  const {page}=fixture();let loaded=0;
  Object.assign(page.data,{activeTab:'rules',currentActivityId:'a',activityList:[{id:'b',name:'B',targetKind:'object',objects:[]}],authorizationEnforced:true,actionCapabilities:{'scoring.rules.read':true},ruleForm:{},loadingMap:{}});
  page.loadRuleList=async()=>{loaded++;};
  await page.selectManagedActivity({detail:{activityId:'b'}});
  assert.equal(page.data.currentActivityId,'b');assert.equal(page.data.currentActivityTargetKind,'object');assert.equal(loaded,1);assert.equal(page.data.actionCapabilities['scoring.rules.create'],undefined);
});
test('所有工作角色保存发送合法空集合，切换时仍保留原条件草稿',async()=>{
  const {page}=fixture();let payload,reset=false,loaded=false;
  page.data.activityForm.visibility.conditionGroups=[{natureIds:[],departmentIds:[],identityCategoryIds:[],workGroupIds:[]}];
  page.onActivityVisibilityMode({detail:{value:'0'}});
  const draft=page.data.activityForm.visibility;
  page.setLoading=()=>{};page.resetActivityForm=()=>{reset=true;};page.loadActivityList=async()=>{loaded=true;};
  page.callCloud=async(name,value)=>{assert.equal(name,'saveScoreActivity');payload=value;return {status:'success'};};
  await page.saveActivity();
  assert.equal(JSON.stringify(payload.visibility),JSON.stringify({mode:'all',assignmentIds:[],conditionGroups:[]}));
  assert.equal(draft.assignmentIds.length,1);assert.equal(draft.conditionGroups.length,1);assert.equal(reset,true);assert.equal(loaded,true);
});
test('加载评分对象时保存不发送请求',async()=>{
  const {page}=fixture();page.data.activitySourceLoading=true;page.callCloud=()=>{throw new Error('不得提交');};await page.saveActivity();
});
test('人员和系统对象选择前说明失效条件和权限变化，离页后不打扰新页面',async()=>{
  const issues=[];
  const {page}=fixture({actionFeedback:reason=>issues.push(reason)});
  let reads=0;
  page.callCloud=()=>{reads++;};
  page.data.actionCapabilities={};
  await page.openActivityVisibility();
  page.onActivityKind({detail:{value:1}});
  await page.loadActivitySourceTypes();
  await page.loadActivitySourceObjects({detail:{value:0}});
  page.data.actionCapabilities={'scoring.activities.create':true};
  page.onActivityKind({detail:{value:0}});
  await page.loadActivitySourceTypes();
  page._pageVisible=false;
  await page.openActivityVisibility();
  assert.deepEqual(issues,['forbidden','forbidden','forbidden','changed']);
  assert.equal(reads,0);
});

test('保存期间切后台，原会话恢复后只处理一次回执，换身份和换草稿丢弃旧回执',async()=>{
  for(const timing of ['before','after','context','draft','unknown','rejected']){
    let generation=0,context='original',writes=0,reads=0,reset=0,complete;
    const session={
      beginRequest:()=>({snapshot:context,generation}),
      isRequestCurrent:(_,request)=>request.snapshot===context&&request.generation===generation,
      isCurrent:snapshot=>snapshot===context,
      getSnapshot:()=>context
    };
    const issues=[];
    const {page,notices}=fixture({session,actionFeedback:reason=>issues.push(reason)});
    const script={module:{},Behavior:value=>value,require(name){
      if(name.endsWith('/orgSession'))return session;
      if(name.endsWith('/api'))return {callFunction:input=>{
        assert.equal(input.name,'saveScoreActivity');
        writes++;
        return new Promise((resolve,reject)=>{complete=timing==='unknown'?reject:resolve;});
      }};
      throw new Error(name);
    }};
    vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../../miniprogram/subpackages/scoring/pages/admin/modules/sharedApi.js'),'utf8'),script);
    Object.assign(page,script.module.exports.methods,{
      _pageVisible:true,_pageVisibilityGeneration:0,
      setLoading(key,value){this.data.loadingMap[key]=value;},
      resetActivityForm(){reset++;},
      async loadActivityList(){reads++;}
    });
    page.data.hasPermission=true;
    page._activityDraftRevision=1;
    const writing=page.saveActivity();
    page._pageVisible=false;
    page._pageVisibilityGeneration++;
    generation++;
    if(timing==='context')context='other';
    if(timing==='draft')page._activityDraftRevision++;
    if(timing==='after'){
      page._pageVisible=true;
      await page.resumeActivitySave();
      assert.equal(page.data.loadingMap.saveActivity,true);
    }
    complete(timing==='rejected'?{status:'duplicate',message:'duplicate'}:{status:'success'});
    await writing;
    if(timing!=='after'){
      assert.equal(reset,0);
      assert.equal(issues.length+notices.length,0);
      page._pageVisible=true;
      await page.resumeActivitySave();
    }
    await page.resumeActivitySave();
    const success=['before','after'].includes(timing);
    assert.equal(writes,1);
    assert.equal(reads,success?1:0);
    assert.equal(reset,success?1:0);
    assert.deepEqual(issues,timing==='unknown'?['unknown']:[]);
    assert.equal(notices.length,timing==='rejected'?1:0);
    if(timing!=='context')assert.equal(page.data.loadingMap.saveActivity,false);
  }
});
test('相同新建ID换草稿后，旧人员候选成功和失败均不影响新草稿',async()=>{
  for(const failure of [false,true]){
    const {page,notices}=fixture();page._activityDraftRevision=1;let finish;
    page.callCloud=()=>new Promise((resolve,reject)=>{finish=failure?reject:resolve;});
    const pending=page.openActivityVisibility();page._activityDraftRevision=2;
    finish(failure?new Error('late'):{status:'success',assignments:[]});await pending;
    assert.notEqual(page.data.activityVisibilityPicker,true);assert.equal(notices.length,0);
  }
});
test('候选未读完时切回全部、开始保存或撤销编辑权限，迟到的人员不能改写原选择', async () => {
  for (const action of ['all','save','revoke']) {
    const {page,notices}=fixture();
    let finish, saved, complete;
    page.setLoading=(key,value)=>{page.data.loadingMap[key]=value;};
    page.callCloud=(name,body)=>{
      if(name==='getScoreActivityCandidates')return new Promise(resolve=>{finish=resolve;});
      if(name==='saveScoreActivity'){
        saved=structuredClone(body);
        return new Promise(resolve=>{complete=resolve;});
      }
      throw new Error(name);
    };
    const pending=page.openActivityVisibility();
    let write;
    if(action==='save')write=page.saveActivity();
    if(action==='all'){
      page.onActivityVisibilityMode({detail:{value:0}});
      page.onActivityVisibilityMode({detail:{value:1}});
    }
    if(action==='revoke')page.data.actionCapabilities={};
    const items=[{assignmentId:'b'}];
    finish({status:'success',assignments:items});
    await pending;
    assert.notEqual(page.data.activityVisibilityPicker,true);
    page.confirmActivityVisibility({detail:{items}});
    assert.deepEqual(page.data.activityForm.visibility.assignmentIds,['a']);
    assert.equal(notices.length,0);
    if(action==='save'){
      assert.deepEqual(saved.visibility.assignmentIds,['a']);
      complete({status:'error'});
      await write;
      assert.equal(page.data.loadingMap.saveActivity,false);
      assert.deepEqual(page.data.activityForm.visibility.assignmentIds,['a']);
    }
  }
});
test('切换评分对象类型后终止旧分页，重新选择仍能成功导入', async () => {
  const {page}=fixture();
  page.onActivityKind({detail:{value:1}});
  page.data.activityForm.objects=[{name:'Existing'}];
  page.data.activitySourceTypes=[{value:'venue.resources'}];
  const item={sourceId:'venue',sourceType:'venue.resources',name:'Venue'};
  const pick={detail:{value:0}};
  let finish, reads=0;
  page.callCloud=()=>{
    reads++;
    if(reads===1)return new Promise(resolve=>{finish=resolve;});
    return {status:'success',items:[item]};
  };
  const pending=page.loadActivitySourceObjects(pick);
  page.onActivityKind({detail:{value:0}});
  page.onActivityKind({detail:{value:1}});
  finish({status:'success',items:[item],hasMore:true,nextAfter:'next'});
  await pending;
  assert.equal(reads,1);
  assert.equal(page.data.activitySourceLoading,false);
  assert.equal(page.data.activitySourcePicker,false);
  page.confirmActivitySourcePicker({detail:{ids:['venue']}});
  assert.equal(page.data.activityForm.objects.length,1);
  await page.loadActivitySourceObjects(pick);
  page.confirmActivitySourcePicker({detail:{ids:['venue']}});
  assert.equal(page.data.activityForm.objects.length,2);
  assert.equal(page.data.activityForm.objects[1].sourceId,'venue');
});
test('人员模式保留临时对象草稿但不提交，原人员活动不覆盖服务端后加入的对象',async()=>{
  for(const id of ['', 'existing']) {
    const {page}=fixture();
    let payload;
    page.data.activityForm.id=id;
    page.onActivityKind({detail:{value:1}});
    page.data.activityForm.objects=[{name:'Draft'},{sourceId:'venue',sourceType:'venue.resources',name:'Venue'}];
    page.onActivityKind({detail:{value:0}});
    page.setLoading=(key,value)=>{page.data.loadingMap[key]=value;};
    page.callCloud=async(name,body)=>{assert.equal(name,'saveScoreActivity');payload=structuredClone(body);return {status:'error'};};
    await page.saveActivity();
    assert.equal(payload.targetKind,'person');
    if(id)assert.equal(Object.hasOwn(payload,'objects'),false);
    else assert.deepEqual(payload.objects,[]);
    page.onActivityKind({detail:{value:1}});
    assert.equal(page.data.activityForm.objects[0].name,'Draft');
    assert.equal(page.data.activityForm.objects[1].sourceId,'venue');
  }
});
test('原非人员活动保留已有对象，确认移除最后一个后才可提交人员模式',async()=>{
  const {page,notices}=fixture();
  page.data.activityList=[{id:'saved',name:'Exhibits',targetKind:'object',objects:[{id:'one',name:'One'}]}];
  await page.editActivity({currentTarget:{dataset:{index:0}}});
  page.onActivityKind({detail:{value:0}});
  await page.saveActivity();
  assert.equal(notices.length,1);
  assert.equal(page.data.activityForm.objects[0].id,'one');
  page.onActivityKind({detail:{value:1}});
  page.removeActivityObject({currentTarget:{dataset:{index:0}}});
  notices[1].success({confirm:true});
  assert.equal(page.data.activityList[0].objects.length,1);
  page.onActivityKind({detail:{value:0}});
  let payload;
  page.setLoading=(key,value)=>{page.data.loadingMap[key]=value;};
  page.callCloud=async(name,body)=>{assert.equal(name,'saveScoreActivity');payload=structuredClone(body);return {status:'success'};};
  let read=false;
  page.resetActivityForm=()=>{};
  page.loadActivityList=async()=>{read=true;};
  await page.saveActivity();
  assert.deepEqual(payload.objects,[]);
  assert.equal(payload.targetKind,'person');
  assert.equal(read,true);
});
test('旧字典请求失败不覆盖新草稿状态',async()=>{
  const {page,methods}=fixture();page._activityDraftRevision=1;let reject;
  page.callCloud=()=>new Promise((_,fail)=>{reject=fail;});
  const pending=methods.loadActivityVisibilityDictionaries.call(page);page._activityDraftRevision=2;page.data.activityVisibilityFailed=false;
  reject(new Error('late'));await pending;assert.equal(page.data.activityVisibilityFailed,false);
});
test('新增对象自动展开末项，收起及切卡保留编辑草稿',()=>{
  const {page}=fixture();page.data.activityForm.objects=[{name:'A',groupName:'G',description:'Text'}];page.data.activityObjectExpandedIndex=-1;
  page.addActivityObject();assert.equal(page.data.activityObjectExpandedIndex,1);
  page.toggleActivityObjectEditor({currentTarget:{dataset:{index:1}}});assert.equal(page.data.activityObjectExpandedIndex,-1);
  page.toggleActivityObjectEditor({currentTarget:{dataset:{index:0}}});assert.equal(page.data.activityObjectExpandedIndex,0);assert.equal(page.data.activityForm.objects[0].description,'Text');
});
test('导入系统对象后所有对象默认收起且保留原对象',async()=>{
  const {page}=fixture();page.data.activityForm.objects=[{name:'A'}];page.data.activityObjectExpandedIndex=0;
  page.onActivityKind({detail:{value:1}});
  page.data.activitySourceTypes=[{value:'venue.resources'}];
  page.callCloud=async()=>({status:'success',items:[{sourceId:'source',sourceType:'venue.resources',name:'Venue'}]});
  await page.loadActivitySourceObjects({detail:{value:0}});
  assert.equal(page.data.activitySourcePicker,true);
  page.confirmActivitySourcePicker({detail:{ids:['source']}});assert.equal(page.data.activityObjectExpandedIndex,-1);assert.equal(page.data.activityForm.objects.length,2);assert.equal(page.data.activityForm.objects[1].name,'Venue');
});
test('保存期间不展开或收起对象编辑器',()=>{
  const {page}=fixture();page.data.activityForm.objects=[{name:'A'}];page.data.activityObjectExpandedIndex=-1;page.data.loadingMap={saveActivity:true};page.toggleActivityObjectEditor({currentTarget:{dataset:{index:0}}});assert.equal(page.data.activityObjectExpandedIndex,-1);
});

test('移除前序对象保持原编辑对象，移除当前对象后收起',()=>{
  const {page,notices}=fixture();
  page.data.activityForm.objects=[{name:'A'},{name:'B'},{name:'C',description:'Keep'}];
  page.data.activityObjectExpandedIndex=2;
  page.removeActivityObject({currentTarget:{dataset:{index:0}}});
  assert.equal(page.data.activityForm.objects.length,3);
  notices[0].success({confirm:true});
  assert.equal(page.data.activityObjectExpandedIndex,1);
  assert.equal(page.data.activityForm.objects[1].description,'Keep');
  page.removeActivityObject({currentTarget:{dataset:{index:1}}});
  notices[1].success({confirm:true});
  assert.equal(page.data.activityObjectExpandedIndex,-1);
  assert.equal(page.data.activityForm.objects[0].name,'B');
});
