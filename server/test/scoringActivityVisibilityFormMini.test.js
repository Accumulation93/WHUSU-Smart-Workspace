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

function fixture(){
  let behavior;
  const notices=[];
  const extension={visibilityGroups:{emptyGroupError:'{index}'},visibilityLoadFailed:'failed'};
  const sandbox={module:{exports:{}},Behavior(value){behavior=value;},require(name){
    if (name.endsWith('/appToast')) return sandbox.wx;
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
test('指定工作角色确认保留条件组，条件选择保留指定岗位',()=>{
  const {page}=fixture();page.confirmActivityVisibility({detail:{items:[{assignmentId:'b'}]}});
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
test('相同新建ID换草稿后，旧人员候选成功和失败均不影响新草稿',async()=>{
  for(const failure of [false,true]){
    const {page,notices}=fixture();page._activityDraftRevision=1;let finish;
    page.callCloud=()=>new Promise((resolve,reject)=>{finish=failure?reject:resolve;});
    const pending=page.openActivityVisibility();page._activityDraftRevision=2;
    finish(failure?new Error('late'):{status:'success',assignments:[]});await pending;
    assert.notEqual(page.data.activityVisibilityPicker,true);assert.equal(notices.length,0);
  }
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
test('导入系统对象后所有对象默认收起且保留原对象',()=>{
  const {page}=fixture();page.data.activityForm.objects=[{name:'A'}];page.data.activityObjectExpandedIndex=0;page.data.activitySourceObjects=[{id:'source',sourceId:'source',sourceType:'venue',name:'Venue'}];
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
