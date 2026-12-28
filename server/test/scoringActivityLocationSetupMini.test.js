const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const test=require('node:test');

test('活动管理不提供选点、定位或位置权限入口',()=>{
  const folder=path.join(__dirname,'../../miniprogram/subpackages/scoring/pages/admin/components/activityPanel');
  const view=fs.readFileSync(path.join(folder,'activityPanel.wxml'),'utf8');
  assert.doesNotMatch(view,/locationPolicy|scoringExtension\.location|locateActivity|chooseActivityLocation/);
  let component;
  vm.runInNewContext(fs.readFileSync(path.join(folder,'activityPanel.js'),'utf8'),{Component(value){component=value;},require:require('node:module').createRequire(path.join(folder, 'activityPanel.js'))});
  const form={locationPolicy:{enabled:true,name:'Library',address:'Road'}};
  let observed;
  component.observers['activityForm.**, activityVisibilityDictionaries.**'].call({setData(value){observed=value;}},form,{});
  assert.deepEqual(Object.keys(observed),['visibilityGroupRows']);
  assert.equal(Object.keys(component.methods).some(key=>/locat/i.test(key)),false);
});
test('活动日期展示保留原值和编辑索引，不进行时区平移',()=>{
  let component;
  const source=path.join(__dirname,'../../miniprogram/subpackages/scoring/pages/admin/components/activityPanel/activityPanel.js');
  const {createHrProfileDate}=require('../../shared/hrProfileDate');
  vm.runInNewContext(fs.readFileSync(source,'utf8'),{Component(value){component=value;},require(name){return name.endsWith('/utils/hrProfileDate')?createHrProfileDate(()=>({offset:-12})):require('node:module').createRequire(source)(name);}});
  const list=[{id:'year-end',startDate:'2026-12-31',endDate:'2027-01-01',description:'original'},{id:'leap',startDate:'2028-02-29',endDate:'2028-02-29'},{id:'empty',startDate:'',endDate:''}];
  const original=JSON.stringify(list);let data;
  component.observers['activityList.**'].call({setData(value){data=value;}},list);
  assert.equal(JSON.stringify(list),original);
  assert.deepEqual(Array.from(data.activityDisplayList,row=>row.id),['year-end','leap','empty']);
  assert.equal(data.activityDisplayList[0].startDateText,'2026.12.31');
  assert.equal(data.activityDisplayList[0].endDateText,'2027.01.01');
  assert.equal(data.activityDisplayList[1].startDateText,'2028.02.29');
  assert.equal(data.activityDisplayList[2].startDateText,'');
  assert.equal(data.activityDisplayList[0].startDate,'2026-12-31');
});
