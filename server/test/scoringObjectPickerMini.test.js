const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const test=require('node:test');
function fixture(){
  let definition;
  const events=[];
  const sandbox={Component(value){definition=value;},require(name){
    if (name.endsWith('dialogFocus')) return {};
    return require(path.resolve(__dirname,'../../miniprogram/components/scoring-object-picker',name));
  }};
  vm.runInNewContext(fs.readFileSync(path.resolve(__dirname,'../../miniprogram/components/scoring-object-picker/scoring-object-picker.js'),'utf8'),sandbox);
  const component={properties:{busy:false,confirmDisabled:false,options:[{id:'a',name:'Alpha',groupName:'G',description:'first'},{id:'b',name:'Beta',groupName:'H',description:'second'}]},data:{...definition.data},...definition.methods,setData(value){Object.assign(this.data,value);},triggerEvent(name,value){events.push({name,value});}};
  component.setData = function(patch) {
    for (const [key,value] of Object.entries(patch)) {
      const row = /^rows\[(\d+)\]\._selected$/.exec(key);
      if (row) this.data.rows[Number(row[1])]._selected = value;
      else this.data[key] = value;
    }
  };
  component.refresh();return {component,events,open:ids=>definition.observers['visible,value'].call(component,true,ids)};
}
const select = (picker,filter,value) => picker.onPickerFilter({currentTarget:{dataset:{filter}},detail:{value:String(value)}});
test('整卡再次点击取消，确认只返回当前选择',()=>{
  const {component,events}=fixture();component.toggleOption({currentTarget:{dataset:{key:'a'}}});assert.equal(component.data.rows[0]._selected,true);
  component.toggleOption({currentTarget:{dataset:{key:'a'}}});assert.equal(component.data.rows[0]._selected,false);
  component.toggle({currentTarget:{dataset:{id:'b'}}});component.confirm();assert.equal(events.at(-1).name,'confirm');assert.equal(events.at(-1).value.ids.join(','),'b');
});
test('筛选后全选仅加入可见结果，保留其他选中项',()=>{
  const {component}=fixture();component.toggle({currentTarget:{dataset:{id:'a'}}});component.search({detail:{value:'second'}});component.selectAll();assert.equal(component.data.selected.join(','),'a,b');component.clear();assert.equal(component.data.selected.length,0);
});
test('忙碌期间阻止搜索、分组、选择、清空和确认取消',()=>{
  const {component,events}=fixture();component.toggle({currentTarget:{dataset:{id:'a'}}});events.length=0;component.properties.busy=true;
  component.search({detail:{value:'second'}});select(component,'groupName',1);component.toggle({currentTarget:{dataset:{id:'a'}}});component.selectAll();component.clear();component.confirm();component.cancel();
  assert.equal(component.data.query,'');assert.equal(component.data.filterRows[0].index,0);assert.equal(component.data.selected.join(','),'a');assert.equal(events.length,0);
});
test('多维筛选按键相交，跨部门同名组互不影响，搜索和取消不丢草稿',()=>{
  const {component:p,open,events}=fixture();
  const options = [{id:'a',name:'G',departmentId:1,departmentName:'A',natureIds:['n','m']},
    {id:'b',name:'G',departmentId:2,departmentName:'B',natureIds:['m']},
    {id:'c',name:'H',departmentId:2,departmentName:'B',natureIds:['n']}];
  const filters=[{key:'departmentId',label:'department',options:[{id:'1',name:'A'},{id:'2',name:'B'}]},
    {key:'natureIds',label:'nature',options:[{id:'n',name:'N'},{id:'m',name:'M'}]}];
  Object.assign(p.properties,{options,filters,criterion:true,filteredBulk:true,allowClearAll:true});
  open(['a']);
  select(p,'departmentId',2);select(p,'natureIds',2);
  assert.equal(p.data.canClear,false);
  assert.deepEqual(Array.from(p.data.rows,r=>r.id),['b']);
  assert.equal(p.data.rows[0]._displayName,'G');
  assert.equal(p.data.rows[0]._roleRows[0].tags[0].text,'B');
  p.selectAll();p.toggleSelectedExpanded();
  assert.equal(p.data.selectedItems.length,2);
  p.clear();assert.equal(p.data.selected.join(','),'a');
  p.toggleOption({currentTarget:{dataset:{current:true,key:'a'}}});
  assert.equal(p.data.selectedExpanded,false);
  p.selectAll();p.cancel();assert.equal(events.at(-1).name,'cancel');
  open(['a']);assert.ok(p.data.filterRows.every(row=>row.index===0));
  p.search({detail:{value:'B'}});assert.equal(p.data.rows.length,2);
  p.selectAll();p.onPickerAction({currentTarget:{dataset:{action:'clearAll'}}});p.confirm();
  assert.equal(events.at(-1).value.ids.length,0);
});
test('旧分组可以显式关闭，指定部门逐个计数，数据换序后筛选不串项',()=>{
  const {component:p,open}=fixture();
  select(p,'groupName',2);assert.equal(p.data.rows[0].id,'b');
  p.properties.filters=[];open([]);assert.equal(p.data.filterRows.length,0);
  p.properties.options.forEach((row,i)=>{row.deptId=i;});
  p.properties.departments=[{deptId:0,deptName:'A'},{deptId:1,deptName:'B'}];
  open(['b']);assert.equal(p.data.rows[0].id,'a');assert.equal(p.data.filterRows[0].labels.length,2);
  p.selectAll();assert.match(p.data.filterRows[0].labels[0],/1/);
  p.properties.departments.reverse();p.refresh();
  assert.equal(p.data.filterRows[0].index,1);assert.equal(p.data.rows[0].id,'a');
  select(p,'deptId',123);assert.equal(p.data.rows[0].id,'a');
});
