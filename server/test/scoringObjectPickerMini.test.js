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
  component.refresh();
  const refreshDirectory = () => definition.observers['options,departments,criterion,filters'].call(component);
  return {component,events,open:ids=>definition.observers['visible,value'].call(component,true,ids),refreshDirectory};
}
const select = (picker,filter,value) => picker.onPickerFilter({currentTarget:{dataset:{filter}},detail:{value:String(value)}});
test('同名部门调序或重新打开后，旧的对象筛选事件不能改选另一部门', () => {
  const {component:p, open, refreshDirectory, events} = fixture();
  const file = path.resolve(__dirname, '../../miniprogram/components/list-filter-row/list-filter-row.js');
  let filterRow;
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), {
    require:require('node:module').createRequire(file),Component(value){ filterRow = value; }
  });
  const capture = index => {
    const filter = p.data.filterRows[0];
    const row = {data:{value:filter.index,scopeVersion:p.data.filterRevision},setData(patch){Object.assign(this.data,patch);}};
    let change;
    row.triggerEvent = (name, detail) => { change={currentTarget:{dataset:{filter:filter.key}},detail}; };
    filterRow.observers['range, rangeKey, multiple'].call(row,filter.labels,'',false);
    filterRow.methods.choose.call(row,{currentTarget:{dataset:{
      index,choiceToken:row.data.options[index].choiceToken,scopeVersion:row.data.scopeVersion
    }}});
    assert.equal(change.detail.scopeVersion,p.data.filterRevision);
    return change;
  };
  p.properties.visible=true;
  p.properties.options=[{id:'g1',name:'Desk',deptId:'a'},{id:'g2',name:'Desk',deptId:'b'}];
  const departments=[{id:'a',name:'Same'},{id:'b',name:'Same'}];
  p.properties.filters=[{key:'deptId',label:'Department',options:departments}];
  open(['g1']);
  const old=capture(1);
  p.properties.filters=[{...p.properties.filters[0],options:departments.slice().reverse()}];
  refreshDirectory();
  p.onPickerFilter(old);
  assert.equal(p.data.rows.length,2);
  const fresh=capture(1);
  p.search({detail:{value:'Desk'}});
  p.onPickerFilter(fresh);
  assert.deepEqual(Array.from(p.data.rows,r=>r.id),['g2']);
  for (const value of ['', null, false, ' ', [], -1, 1.2, '1e0', '0x0', 99]) {
    p.onPickerFilter({...old,detail:{value}});
    assert.equal(p.data.filterRows[0].index,1);
  }
  const pending=capture(2);
  open(['g1']);
  p.onPickerFilter(pending);
  assert.equal(p.data.rows.length,2);
  assert.deepEqual(Array.from(p.data.selected),['g1']);
  assert.equal(events.length,0);
});

test('字典和评分对象区分没有候选、只可移除旧选项与搜索无匹配', () => {
  const {component:p, open} = fixture();
  const home=require('../../miniprogram/locales/zh-CN/home').text;
  assert.ok(home.search && home.noMatchingResults);
  assert.equal(p.data.criterionSearch,home.search);
  assert.equal(p.data.criterionNoMatch,home.noMatchingResults);
  p.properties.criterion=true;
  p.properties.options=[{id:'old',name:'Before',removeOnly:true}];
  open(['old']);
  assert.equal(p.data.hasCandidates,false);
  assert.equal(p.data.hasVisibleOptions,true);
  p.clear();
  assert.equal(p.data.hasCandidates,false);
  assert.equal(p.data.hasVisibleOptions,false);
  p.properties.options=[{id:'new',name:'Now'}];
  open([]);
  p.search({detail:{value:'Missing'}});
  assert.equal(p.data.hasCandidates,true);
  assert.equal(p.data.hasVisibleOptions,false);
  const template=fs.readFileSync(path.resolve(__dirname,'../../miniprogram/components/personnel-picker/personnel-picker.wxml'),'utf8');
  assert.equal(template.split('scope-version="{{filterRevision}}"').length - 1,5);
  assert.ok(template.includes('keywordPlaceholder || (criterion ? criterionSearch : copy.objectSearch)'));
  assert.ok(template.includes('emptyText || copy.participantScope.empty'));
  assert.ok(template.includes('noMatchText || (criterion ? criterionNoMatch : copy.noMatchingObjects)'));
  assert.ok(template.includes('!hasCandidates && !hasVisibleOptions'));
});
test('审批和场地条件按同一目录显示和搜索组名，切部门不串组或更换已选项',()=>{
  const {component:p,open,events}=fixture();
  const label=require('../../miniprogram/locales/zh-CN/personnelPicker').groupWithDepartment('M','');
  const options=[
    {id:'g1',name:'D · M',deptId:'d',departmentName:'D'},
    {id:'g2',name:'M',deptId:'d',departmentName:'D'},
    {id:'g3',name:'M',deptId:'e',departmentName:'E'}
  ];
  Object.assign(p.properties,{criterion:true,options,filters:[{key:'deptId',options:[{id:'d',name:'D'},{id:'e',name:'E'}]}]});
  open(['g1']);p.toggleSelectedExpanded();
  assert.equal(p.data.selectedItems[0]._displayName,label);
  assert.deepEqual(Array.from(p.data.rows,row=>row._displayName),[label,'M','M']);
  for(const value of [label,'D · M']) {
    p.search({detail:{value}});
    assert.deepEqual(Array.from(p.data.rows,row=>row.id),['g1']);
  }
  select(p,'deptId',2);
  assert.equal(p.data.rows.length,0);
  p.search({detail:{value:''}});p.selectAll();p.confirm();
  assert.deepEqual(Array.from(events.at(-1).value.ids),['g1','g3']);
  assert.equal(options[0].name,'D · M');
  p.properties.criterion=false;
  open([]);assert.equal(p.data.rows[0]._displayName,'D · M');
});
test('系统评分对象按已核实的部门显示职能组，保留原名搜索和自定义名称',()=>{
  const {component:p,open,events}=fixture();
  const source={id:'a',name:'D · M',sourceType:'hr.workGroups',sourceId:'group-a',departmentId:'d',departmentName:'D'};
  const options=[source,{...source,id:'b',sourceId:'group-b',name:'M'},
    {...source,id:'c',sourceId:'group-c',departmentId:'e',departmentName:'E',name:'E · M'},
    {...source,id:'custom',sourceType:'custom',sourceId:''},
    {...source,id:'missing',sourceId:''},{...source,id:'unknown',departmentId:''},
    {...source,id:'unavailable',isAvailable:false}];
  const marked=require('../../miniprogram/locales/zh-CN/personnelPicker').groupWithDepartment('M','');
  Object.assign(p.properties,{options,filters:[{key:'departmentId',label:'department',
    options:[{id:'d',name:'D'},{id:'e',name:'E'}]}]});
  open(['a','c']);
  p.toggleSelectedExpanded();
  assert.deepEqual(Array.from(p.data.rows,item=>item._displayName),[marked,'M','M',source.name,source.name,source.name,source.name]);
  assert.deepEqual(Array.from(p.data.selectedItems,item=>[item._displayName,item._roleRows[0].tags[0].text]),[[marked,'D'],['M','E']]);
  select(p,'departmentId',2);
  p.search({detail:{value:'E · M'}});
  assert.deepEqual(Array.from(p.data.rows,item=>item.selectionKey),['c']);
  assert.equal(p.data.rows[0]._roleRows.length,0);
  assert.equal(p.data.selectedItems[1]._roleRows[0].tags[0].text,'E');
  select(p,'departmentId',0);
  p.search({detail:{value:marked}});
  assert.deepEqual(Array.from(p.data.rows,item=>item.selectionKey),['a']);
  assert.equal(p.data.rows[0]._roleRows[0].tags[0].text,'D');
  p.confirm();
  assert.deepEqual(Array.from(events.at(-1).value.ids),['a','c']);
  assert.equal(source.name,'D · M');
  assert.equal(source.originalName,undefined);
});
test('微信把嵌套列表转为连续数字键对象时仍能切换同名组，保留默认部门和已选草稿',()=>{
  const {component:p,open}=fixture();
  const choices={0:{id:'d1',name:'One'},1:{id:'d2',name:'Two'}};
  Object.assign(p.properties,{criterion:true,single:true,options:[
    {id:'g1',name:'G',departmentId:'d1',natureIds:{0:'n',1:'m'}},
    {id:'g2',name:'G',departmentId:'d2',natureIds:{0:'m'}}],
    filters:[{key:'departmentId',options:choices,defaultId:'d2'},
      {key:'natureIds',options:{0:{id:'n',name:'N'}}}]});
  open(['g1']);
  assert.equal(p.data.filterRows[0].labels.length,3);
  assert.equal(p.data.filterRows[0].index,2);
  assert.deepEqual(Array.from(p.data.rows,row=>row.id),['g2']);
  select(p,'departmentId',0);
  assert.equal(p.data.rows.length,2);
  select(p,'natureIds',1);
  assert.deepEqual(Array.from(p.data.rows,row=>row.id),['g1']);
  assert.equal(p.data.rows[0]._selected,true);
  p.properties.filters={0:{key:'departmentId',options:choices}};
  open([]);select(p,'departmentId',1);
  assert.deepEqual(Array.from(p.data.rows,row=>row.id),['g1']);
  for(const invalid of [{1:choices[1]},{0:choices[0],2:choices[1]},{d1:choices[0]},null]){
    p.properties.filters=[{key:'departmentId',options:invalid}];
    open([]);assert.equal(p.data.filterRows.length,0);
  }
});
test('单选替换跨筛选的旧值，取消不写回，不允许全选及异常多值确认',()=>{
  const {component:p,open,events}=fixture();
  Object.assign(p.properties,{single:true,criterion:true,allowClearAll:true,options:[
    {id:'a',name:'G',departmentId:'d',departmentName:'Alpha'},
    {id:'b',name:'G',departmentId:'e',departmentName:'Beta'}],
    filters:[{key:'departmentId',label:'department',options:[{id:'d',name:'Alpha'},{id:'e',name:'Beta'}]}]});
  const choose = key => p.toggleOption({currentTarget:{dataset:{key}}});
  open(['a']);
  p.selectAll();
  assert.equal(p.data.selected.join(','),'a');
  select(p,'departmentId',2);choose('b');
  assert.equal(p.data.selected.join(','),'b');
  assert.equal(events.some(event=>event.name==='confirm'),false);
  p.cancel();
  assert.equal(events.at(-1).name,'cancel');
  open(['a']);
  assert.deepEqual(Array.from(p.data.rows,row=>row._selected),[true,false]);
  choose('b');p.confirm();
  assert.equal(events.at(-1).value.ids.join(','),'b');
  choose('b');p.confirm();
  assert.equal(events.at(-1).value.ids.length,0);
  open(['a','b']);events.length=0;p.confirm();
  assert.equal(p.data.selectedExpanded,true);
  assert.equal(p.data.unavailableText,require('../../miniprogram/locales/zh-CN/personnelPicker').singleSelectionLimit);
  assert.equal(events.length,0);
  choose('a');p.confirm();assert.equal(events.at(-1).value.ids.join(','),'b');
  open(['stale']);events.length=0;p.confirm();
  assert.equal(events.length,0);
  choose('b');p.confirm();assert.equal(events.at(-1).value.ids.join(','),'b');
  open(['b']);p.onPickerAction({currentTarget:{dataset:{action:'clearAll'}}});p.confirm();
  assert.equal(events.at(-1).value.ids.length,0);
  p.properties.single=false;open(['a']);p.selectAll();p.confirm();
  assert.equal(events.at(-1).value.ids.join(','),'a,b');
});
test('原组选中但不在指定部门时，在已选区前置，移除后可确认且全选不恢复', () => {
  const {component:p,open,events} = fixture();
  const text = require('../../miniprogram/locales/zh-CN/scoringExtension').participantScope;
  p.properties.options = [
    {id:'good', name:'Group', departmentName:'A', departmentId:'a'},
    {id:'old', name:'Group', departmentName:'B', departmentId:'b', removeOnly:true, unavailableReason:text.groupMismatch},
    {id:'next', name:'Next', departmentName:'A', departmentId:'a'}
  ];
  p.properties.filters = [{key:'departmentId',defaultId:'a',options:[{id:'a',name:'A'}]}];
  open(['good','old']);
  assert.equal(p.data.hasUnavailable,true);
  assert.equal(p.data.unavailableText,text.groupMismatch);
  assert.equal(p.data.selectedExpanded,true);
  assert.deepEqual(Array.from(p.data.selectedItems, row => row.selectionKey),['old','good']);
  const [old,good] = p.data.selectedItems;
  assert.equal(old._roleRows[0].tags[0].kind,'warning');
  assert.equal(old._roleRows[0].tags[0].text,require('../../miniprogram/locales/zh-CN/authorization').configurationCopy.draft);
  assert.equal(good._roleRows[0].tags.some(tag => tag.kind === 'warning'),false);
  assert.deepEqual(Array.from(p.data.rows, row => row.id),['good','next']);
  p.confirm();
  assert.equal(events.length,0);
  p.toggleOption({currentTarget:{dataset:{current:true,key:'old'}}});
  assert.equal(p.data.hasUnavailable,false);
  p.selectAll();
  select(p,'departmentId',0);
  assert.deepEqual(Array.from(p.data.rows,row=>row.id),['good','next']);
  p.selectAll();
  p.confirm();
  assert.deepEqual(Array.from(events.at(-1).value.ids),['good','next']);
  open(['old','good']);
  select(p,'departmentId',0);
  assert.equal(p.data.rows.some(row=>row.id==='old'),true);
  const rows = p.data.rows;
  p.toggle({currentTarget:{dataset:{id:'old'}}});
  assert.equal(p.data.rows,rows);
  assert.equal(p.data.hasVisibleOptions,true);
  assert.deepEqual(Array.from(rows.filter(row=>!row.removeOnly || row._selected),row=>row.id),['good','next']);
  assert.equal(p.data.rows[0]._selected,true);
  p.search({detail:{value:'Group'}});
  assert.deepEqual(Array.from(p.data.rows,row=>row.id),['good']);
  p.properties.options = p.properties.options.filter(row=>row.removeOnly);
  open(['old']);
  select(p,'departmentId',0);
  assert.equal(p.data.hasVisibleOptions,true);
  p.clear();
  assert.equal(p.data.hasVisibleOptions,false);
  assert.equal(p.data.hasUnavailable,false);
  const template=fs.readFileSync(path.resolve(__dirname,'../../miniprogram/components/personnel-picker/personnel-picker.wxml'),'utf8');
  assert.ok(template.includes('wx:if="{{!objectMode || !item.removeOnly || item._selected}}"'));
  assert.ok(template.includes('objectMode ? !hasVisibleOptions : !filteredOptions.length'));
  open(['old','missing']);
  assert.equal(p.data.unavailableText,text.unavailable);
  assert.equal(p.data.selectedItems[0].selectionKey,'missing');
});

test('目录变化后才失效的旧值自动展开，有效跨筛选项和可保留的历史分组不阻止确认', () => {
  const {component:p,open,events} = fixture();
  open(['a','b']);
  select(p,'groupName',1);
  assert.equal(p.data.hasUnavailable,false);
  assert.equal(p.data.selectedExpanded,false);
  p.properties.options[1].removeOnly=true;
  p.refresh();
  assert.equal(p.data.selectedExpanded,true);
  assert.equal(p.data.hasUnavailable,true);
  p.toggleSelectedExpanded();
  p.search({detail:{value:'Alpha'}});
  assert.equal(p.data.selectedExpanded,false);
  p.properties.options[1].keepOnConfirm=true;
  open(['b']);
  assert.equal(p.data.hasUnavailable,false);
  p.toggleSelectedExpanded();
  assert.equal(p.data.selectedItems[0]._roleRows.some(role => role.tags.some(tag => tag.kind === 'warning')),false);
  p.confirm();
  assert.deepEqual(Array.from(events.at(-1).value.ids),['b']);
});

test('短组名带超长部门标签时，候选和已选区均使用整行卡片',()=>{
  const {component:p,open}=fixture();
  p.properties.options=[{id:'g',name:'Group',departmentName:'Department'.repeat(6)},{id:'b',name:'Brief'}];
  open(['g']);
  assert.equal(p.data.rows[0]._wide,true);
  assert.equal(p.data.rows[1]._wide,false);
  p.toggleSelectedExpanded();
  assert.equal(p.data.selectedItems[0]._wide,true);
});
test('名称和多个标签合计过长时整行显示，按实际展示的标签决定宽度',()=>{
  const {component:p,open}=fixture();
  const departmentName='D'.repeat(18);
  p.properties.options=[
    {id:'long',name:'G'.repeat(17),departmentId:'d',departmentName},
    {id:'short',name:'Group',departmentId:'d',departmentName,extra:departmentName},
    {id:'tags',name:'Group',departmentId:'d',departmentName,groupName:'U'.repeat(10)}
  ];
  p.properties.filters=[{key:'departmentId',options:[{id:'d',name:departmentName}]}];
  open(['long']);
  assert.deepEqual(p.data.rows.map(row=>row._wide),[true,false,true]);
  select(p,'departmentId',1);
  assert.deepEqual(p.data.rows.map(row=>row._wide),[false,false,true]);
  p.toggleSelectedExpanded();
  assert.equal(p.data.selectedItems[0]._wide,true);
});
test('整卡再次点击取消，确认只返回当前选择',()=>{
  const {component,events}=fixture();component.toggleOption({currentTarget:{dataset:{key:'a'}}});assert.equal(component.data.rows[0]._selected,true);
  component.toggleOption({currentTarget:{dataset:{key:'a'}}});assert.equal(component.data.rows[0]._selected,false);
  component.toggle({currentTarget:{dataset:{id:'b'}}});component.confirm();assert.equal(events.at(-1).name,'confirm');assert.equal(events.at(-1).value.ids.join(','),'b');
});
test('全选范围按可加入的结果判断，筛掉仅供移除的旧项不算缩小范围',()=>{
  const {component:p,open,events}=fixture();
  const old={id:'old',name:'Old',groupName:'I',removeOnly:true,unavailableReason:'Reason'};
  p.properties.options.push(old);
  Object.assign(p.properties,{filteredBulk:true,allowClearAll:true,single:true});
  open(['a','old']);
  assert.equal(p.data.unavailableText,old.unavailableReason);
  p.properties.single=false;
  open(['a']);
  assert.equal(p.data.filteredResults,false);
  p.search({detail:{value:'a'}});
  assert.equal(p.data.filteredResults,false);
  select(p,'groupName',2);
  assert.equal(p.data.filteredResults,true);
  const tap=action=>p.onPickerAction({currentTarget:{dataset:{action}}});
  tap('all');
  assert.deepEqual(Array.from(p.data.selected),['a','b']);
  tap('clear');
  assert.deepEqual(Array.from(p.data.selected),['a']);
  p.search({detail:{value:'missing'}});
  assert.equal(p.data.canSelect,false);
  assert.equal(p.data.canClear,false);
  tap('clearAll');
  p.confirm();
  assert.deepEqual(Array.from(events.at(-1).value.ids),[]);
  open(['a']);
  p.search({detail:{value:'second'}});
  assert.equal(p.data.filteredResults,true);
  p.search({detail:{value:''}});
  assert.equal(p.data.filteredResults,false);
});
test('筛选后全选仅加入可见结果，保留其他选中项',()=>{
  const {component}=fixture();component.toggle({currentTarget:{dataset:{id:'a'}}});component.search({detail:{value:'second'}});component.selectAll();assert.equal(component.data.selected.join(','),'a,b');component.clear();assert.equal(component.data.selected.length,0);
});
test('忙碌期间阻止搜索、分组、选择、清空和确认取消',()=>{
  const {component,events}=fixture();component.toggle({currentTarget:{dataset:{id:'a'}}});events.length=0;component.properties.busy=true;
  component.search({detail:{value:'second'}});select(component,'groupName',1);component.toggle({currentTarget:{dataset:{id:'a'}}});component.selectAll();component.clear();component.confirm();component.cancel();
  assert.equal(component.data.query,'');assert.equal(component.data.filterRows[0].index,0);assert.equal(component.data.selected.join(','),'a');assert.equal(events.length,0);
});
test('同名部门、多归属、旧项和显示名不一致的候选始终保留部门标签',()=>{
  const {component:p,open}=fixture();
  const group={id:'a',name:'G',departmentId:'1',departmentName:'A'};
  const options=[group, {...group,id:'b',departmentId:['1','2']}, {...group,id:'c',departmentName:'alias'},
    {...group,id:'d',removeOnly:true,keepOnConfirm:true}];
  const departments=[{id:'1',name:'A'},{id:'2',name:'A'}];
  Object.assign(p.properties,{options,filters:[{key:'departmentId',defaultId:'1',options:departments}]});
  open(['d']);
  const tags=()=>Array.from(p.data.rows,row=>row._roleRows[0]?.tags[0].text || '');
  assert.deepEqual(tags(),['A','A','alias','A']);
  departments[1].name='B';
  open(['d']);
  assert.deepEqual(tags(),['','A','alias','A']);
  select(p,'departmentId',0);
  assert.deepEqual(tags(),['A','A','alias','A']);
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
  assert.equal(p.data.rows[0]._roleRows.length,0);
  assert.equal(p.data.filterRows[0].labels[p.data.filterRows[0].index],'B');
  p.selectAll();p.toggleSelectedExpanded();
  assert.deepEqual(Array.from(p.data.selectedItems,item=>item._roleRows[0].tags[0].text),['A','B']);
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

test('更换筛选和搜索词让长对象名单从头显示，勾选或批量处理不跳动', () => {
  const {component:p,open} = fixture();
  p.properties.options = Array.from({length:175}, (_, i) => ({
    id: 'item-' + i, name: 'Object ' + i, departmentId: 'D' + (i % 7)
  }));
  p.properties.filters = [{key:'departmentId', options:Array.from({length:7}, (_, i) => ({id:'D'+i,name:'Department '+i}))}];
  open([]);
  p.toggle({currentTarget:{dataset:{id:'item-174'}}});
  const before = p.data.optionRevision || 0;
  select(p,'departmentId',7);
  assert.equal(p.data.optionRevision,before + 1);
  assert.equal(p.data.rows.length,25);
  assert.equal(p.data.rows[0].id,'item-6');
  assert.equal(p.data.rows[24]._selected,true);
  p.search({detail:{value:'Object'}});
  assert.equal(p.data.optionRevision,before + 2);
  p.selectAll();
  p.toggleSelectedExpanded();
  assert.equal(p.data.selected.length,25);
  assert.equal(p.data.optionRevision,before + 2);
  p.search({detail:{value:'Object 174'}});
  assert.equal(p.data.optionRevision,before + 3);
  assert.equal(p.data.rows.length,1);
  assert.equal(p.data.rows[0]._selected,true);
});

test('外层改部门时只更新自动预填，弹窗内手选、全部和已选草稿独立保留', () => {
  const {component:p,open,refreshDirectory,events}=fixture();
  const departments=['A','B','C'].map(id=>({id,name:id}));
  const rows=departments.map(item=>({id:'g'+item.id,name:'X',departmentId:item.id}));
  p.properties.visible=true;
  p.properties.options=rows;
  const change=(defaultId,options=departments)=>{
    p.properties.filters=[{key:'departmentId',label:'Department',options,defaultId}];
    refreshDirectory();
  };
  const visible=()=>Array.from(p.data.rows,row=>row.id);
  open(['gA']);
  change('A');
  assert.deepEqual(visible(),['gA']);
  change('B');
  assert.deepEqual(visible(),['gB']);
  change('');
  assert.deepEqual(visible(),['gA','gB','gC']);
  change('B');
  select(p,'departmentId',0);
  change('A');
  assert.deepEqual(visible(),['gA','gB','gC']);
  select(p,'departmentId',3);
  p.toggle({currentTarget:{dataset:{id:'gC'}}});
  change('B',departments.slice().reverse());
  assert.deepEqual(visible(),['gC']);
  change('B',departments.slice(0,2));
  assert.deepEqual(visible(),['gB']);
  change('A');
  assert.deepEqual(visible(),['gA']);
  assert.deepEqual(Array.from(p.data.selected),['gA','gC']);
  change('B',[]);
  p.properties.options=[];
  refreshDirectory();
  assert.deepEqual(visible(),[]);
  assert.equal(p.data.hasUnavailable,true);
  p.confirm();
  assert.equal(events.some(event=>event.name==='confirm'),false);
  p.properties.options=rows;
  change('B');
  assert.deepEqual(visible(),['gB']);
  assert.equal(p.data.hasUnavailable,false);
  open(['gA']);
  assert.deepEqual(visible(),['gB']);
  assert.deepEqual(Array.from(p.data.selected),['gA']);
});
