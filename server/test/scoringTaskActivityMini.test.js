'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const file = path.resolve(__dirname,'../../miniprogram/subpackages/scoring/pages/scorerTasks/scorerTasks.js');
function fixture() {
  let definition;
  const generations = new Map();
  const calls = [];
  vm.runInNewContext(fs.readFileSync(file,'utf8'), { Page(value){definition=value;},wx:{showToast(){}},require(name){
    if(name.endsWith('/appToast')) return {showToast(){}};
    if(name.endsWith('/actionFeedback')) return require('../../miniprogram/utils/actionFeedback');
    if (name.endsWith('/workGroupScope')) return require(path.resolve(path.dirname(file), name));
    if(name.endsWith('/operationEvents') || name.includes('/locales/')) return require(path.resolve(path.dirname(file),name));
    if(name.endsWith('/orgSession')) return {beginRequest(page,key){const value=(generations.get(key)||0)+1;generations.set(key,value);return {key,value};},isRequestCurrent(page,request){return request.value===generations.get(request.key);},invalidateRequests(){for(const [key,value] of generations)generations.set(key,value+1);}};
    return {};
  }});
  const page={...definition,data:JSON.parse(JSON.stringify(definition.data)),setData(patch){Object.assign(this.data,patch);},async callCloud(name,body){calls.push({name,body});return name==='listAccessibleScoreActivities'?{status:'success',list:[{id:'old',name:'Old',targetKind:'person'},{id:'new',name:'New',targetKind:'object'}]}:{status:'success',scorers:[],stats:{totalPendingScorers:0}};}};
  return {page,calls};
}
test('完成情况页选择活动只发该活动查询并清理旧筛选',async()=>{
  const {page,calls}=fixture();
  page.data.activityId='old';await page.loadActivities();
  page.data.keyword='Old filter';
  page.onActivityChange({detail:{activityId:'new'}});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(page.data.activityId,'new');assert.equal(page.data.targetKind,'object');assert.equal(page.data.keyword,'');
  assert.equal(calls.at(-1).body.activityId,'new');
  assert.equal(calls.some(call=>call.name==='setCurrentScoreActivity'),false);
});
test('失去所选活动权限不静默切到另一活动，导出期间禁止切换',async()=>{
  const {page,calls}=fixture();page.data.activityId='missing';await page.loadActivities();
  assert.equal(page.data.activityId,'');assert(page.data.activityError);
  assert.equal(calls.filter(call=>call.name==='getScorerTaskStatus').length,0);
  page.data.activityId='old';page.setExportLoading('detail',true);
  page.onActivityChange({detail:{activityId:'new'}});assert.equal(page.data.activityId,'old');
});
