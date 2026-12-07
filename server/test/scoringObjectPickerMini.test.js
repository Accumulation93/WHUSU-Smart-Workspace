const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const test=require('node:test');
function fixture(){
  let definition;
  const events=[];
  const sandbox={Component(value){definition=value;},require(name){return name.endsWith('authorization')?{configurationCopy:{batch:{}}}:{allGroups:'all',selectedObjectCount:'{count}'};}};
  vm.runInNewContext(fs.readFileSync(path.resolve(__dirname,'../../miniprogram/components/scoring-object-picker/scoring-object-picker.js'),'utf8'),sandbox);
  const component={properties:{busy:false,confirmDisabled:false,options:[{id:'a',name:'Alpha',groupName:'G',description:'first'},{id:'b',name:'Beta',groupName:'H',description:'second'}]},data:{...definition.data},...definition.methods,setData(value){Object.assign(this.data,value);},triggerEvent(name,value){events.push({name,value});}};
  component.refresh();return {component,events};
}
test('整卡再次点击取消，确认只返回当前选择',()=>{
  const {component,events}=fixture();component.toggle({currentTarget:{dataset:{id:'a'}}});assert.equal(component.data.rows[0].selected,true);
  component.toggle({currentTarget:{dataset:{id:'a'}}});assert.equal(component.data.rows[0].selected,false);
  component.toggle({currentTarget:{dataset:{id:'b'}}});component.confirm();assert.equal(events.at(-1).name,'confirm');assert.equal(events.at(-1).value.ids.join(','),'b');
});
test('筛选后全选仅加入可见结果，保留其他选中项',()=>{
  const {component}=fixture();component.toggle({currentTarget:{dataset:{id:'a'}}});component.search({detail:{value:'second'}});component.selectAll();assert.equal(component.data.selected.join(','),'a,b');component.clear();assert.equal(component.data.selected.length,0);
});
test('忙碌期间阻止搜索、分组、选择、清空和确认取消',()=>{
  const {component,events}=fixture();component.toggle({currentTarget:{dataset:{id:'a'}}});events.length=0;component.properties.busy=true;
  component.search({detail:{value:'second'}});component.changeGroup({detail:{value:1}});component.toggle({currentTarget:{dataset:{id:'a'}}});component.selectAll();component.clear();component.confirm();component.cancel();
  assert.equal(component.data.query,'');assert.equal(component.data.groupIndex,0);assert.equal(component.data.selected.join(','),'a');assert.equal(events.length,0);
});
