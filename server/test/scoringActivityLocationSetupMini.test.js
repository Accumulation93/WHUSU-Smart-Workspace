const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const test=require('node:test');

function fixture() {
  let callback,session=true;
  const notices=[];
  const copy=new Proxy({}, {get:(_,key)=>key});
  const page={_activityDraftRevision:1,data:{activityForm:{id:'a',locationPolicy:{enabled:true,latitude:30,longitude:114,radiusMeters:200}}},setData(values){
    for(const [key,value] of Object.entries(values)){if(key==='activityForm.locationPolicy')this.data.activityForm.locationPolicy=value;else this.data[key]=value;}
  }};
  const sandbox={module:{exports:{}},require(name){return name.includes('orgSession')?{getSnapshot:()=>({}),isCurrent:()=>session}:{location:copy};},wx:{chooseLocation(options){callback=options;},getLocation(options){callback=options;},showModal(options){notices.push(options);}}};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../../miniprogram/subpackages/scoring/pages/admin/modules/activityLocationSetup.js'),'utf8'),sandbox);
  return {page,notices,wx:sandbox.wx,start:map=>sandbox.module.exports.selectLocation(page,map),callback:()=>callback,changeSession(){session=false;}};
}
test('地图隐藏页面仍回写同一草稿且标记 GCJ02',()=>{
  const f=fixture();f.start(true);f.page._pageVisible=false;
  f.callback().success({latitude:31,longitude:115,name:'A',address:'B'});f.callback().complete();
  assert.equal(f.page.data.activityForm.locationPolicy.coordinateType,'gcj02');assert.equal(f.page.data.activityForm.locationPolicy.name,'A');assert.equal(f.page.data.activityLocating,false);
});
test('地图取消保留原坐标与草稿且不弹错误',()=>{
  const f=fixture();const previous=f.page.data.activityForm.locationPolicy;f.start(true);f.callback().fail({errMsg:'chooseLocation:fail cancel'});f.callback().complete();
  assert.equal(f.page.data.activityForm.locationPolicy,previous);assert.equal(f.notices.length,0);assert.equal(f.page.data.activityLocating,false);
});
test('切换会话后地图结果不得写回',()=>{
  const f=fixture();f.start(true);f.changeSession();f.callback().success({latitude:31,longitude:115});assert.equal(f.page.data.activityForm.locationPolicy.latitude,30);
});
test('换草稿及卸载后地图结果不得写回',()=>{
  for(const invalidate of [page=>page._activityDraftRevision++,page=>page._activityLocationOperation=null]){
    const f=fixture();f.start(true);invalidate(f.page);f.callback().success({latitude:31,longitude:115});assert.equal(f.page.data.activityForm.locationPolicy.latitude,30);
  }
});
test('无效地图返回及权限拒绝保留旧点',()=>{
  const f=fixture();f.start(true);f.callback().success({latitude:NaN,longitude:115});assert.equal(f.page.data.activityForm.locationPolicy.latitude,30);assert.equal(f.notices[0].content,'placeInvalid');
  f.callback().fail({errMsg:'auth deny'});assert.equal(f.notices[1].content,'setupPermissionDenied');
});
test('当前位置保留 WGS84 并清理旧地址',()=>{
  const f=fixture();f.start(false);f.callback().success({latitude:31,longitude:115});assert.equal(f.page.data.activityForm.locationPolicy.coordinateType,'wgs84');assert.equal(f.page.data.activityForm.locationPolicy.address,'');
});
test('地图参数不携带定位类型，当前位置明确使用 WGS84',()=>{
  const f=fixture();f.start(true);assert.equal(Object.hasOwn(f.callback(),'type'),false);f.callback().complete();f.start(false);assert.equal(f.callback().type,'wgs84');
});
test('地图API同步异常也结束等待且保留原地点',()=>{
  const f=fixture();const previous=f.page.data.activityForm.locationPolicy;
  f.wx.chooseLocation=()=>{throw new Error('unavailable');};f.start(true);
  assert.equal(f.page.data.activityLocating,false);assert.equal(f.page.data.activityForm.locationPolicy,previous);assert.equal(f.notices[0].content,'mapUnavailable');
});
