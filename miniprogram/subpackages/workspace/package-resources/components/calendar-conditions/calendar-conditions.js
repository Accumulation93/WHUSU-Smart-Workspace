'use strict';
const appToast=require('../../../../../utils/appToast');
const u=require('../../utils/workGroupScope');
const j=require('../../utils/actionFeedback');
const copy=require('../../../../../locales/zh-CN/calendar');
const relations=require('../../../../../locales/zh-CN/identityNatureRelations');
const auth=require('../../../../../locales/zh-CN/authorization');
const J=require('../../locales/zh-CN/scoringExtension').participantScope;
const picker=require('../../../../../locales/zh-CN/personnelPicker');
const A={copy,relations,auth,picker,groupMismatch:J.groupMismatch};
const K=require('../../../../../locales/zh-CN/home').text;
const m=require('../../utils/contactDirectoryView');
const g=require('../../../../../utils/pickerList');
const T=require('../../utils/calendarView');
const{getNavigationBarMetrics}=require('../../../../../utils/navigationBarMetrics');
const C=[{key:'departmentIds',same:'sameDepartment',label:'department',options:'departments'},{key:'identityCategoryIds',same:'sameIdentity',label:'identity',options:'identities'},{key:'workGroupIds',same:'sameWorkGroup',label:'workGroup',options:'workGroups'}];

function calendarMetadata(source){
return{
...u.scopeDirectory(source),
natures:g(source.natures),
identities:g(source.identities).map(row=>({...row,natureIds:g(row.natureIds)})),
people:g(source.people).map(f=>{
if(f.assignments==null||Array.isArray(f.assignments))return f;
const assignments=g(f.assignments);
return{...f,assignments:assignments.length===Object.keys(f.assignments).length?assignments:null};
})
};
}

const U=['personIds','natureIds','departmentIds','identityCategoryIds','workGroupIds'];
function calendarClause(row){
const clause={...row};
for(const key of U){
if(row[key]==null||Array.isArray(row[key]))continue;
const ids=g(row[key]);

if(typeof row[key]!=='object'||ids.length!==Object.keys(row[key]).length)return null;
clause[key]=ids;
}
return clause;
}


function retainChoices(k,ids,V){
const D=new Set(ids||[]);
for(const item of k)D.delete(item.id);
return D.size?k.concat(Array.from(D,id=>({id,name:V}))):k;
}
function identityMatches(item,clause){
return clause.sameNature||g(item.natureIds).some(id=>(clause.natureIds||[]).includes(id));
}
function conditionCatalog(metadata,clause){
if(clause.type!=='scope')return{...metadata,identities:[]};
const selected=new Set(clause.identityCategoryIds||[]);
const v=[];
for(const item of metadata.identities){
if(identityMatches(item,clause))v.push(item);
else if(selected.has(item.id)){
const W=item.natureIds.length&&(clause.natureIds||[]).length?relations.incompatible:auth.permissionUnavailable;
v.push({...item,name:auth.dimensionLabel(item.name,W)});
}
}
return{
...metadata,
natures:retainChoices(metadata.natures,clause.natureIds,auth.permissionUnavailable),
departments:retainChoices(metadata.departments,clause.departmentIds,auth.permissionUnavailable),
identities:retainChoices(v,clause.identityCategoryIds,auth.permissionUnavailable)
};
}
function describeChoices(key,k,n){
const X=key==='natureIds'?relations.nature:copy.identity;
const Y=new Map(k.map(item=>[item.id,item.name]));
if(!n.length&&key==='natureIds')return relations.selectNatureRequired;
return auth.dimensionLabel(X,n.length
?n.map(id=>Y.get(id)||auth.permissionUnavailable).join('、'):copy.unlimited);
}


function selectedGroupView(a,E,B,clause){
if(!E)return a;
const Z=B.get(E.departmentId);
if(!Z){
return{...a,departmentName:auth.dimensionLabel(auth.fieldLabels.departmentId,auth.permissionUnavailable),unknownDepartment:true};
}
if(!clause.sameDepartment&&(clause.departmentIds||[]).length&& !clause.departmentIds.includes(E.departmentId)){
return{...a,highlightDepartment:true};
}
return a;
}
function groupConfirmation(w,row,o){
const s=row&&row.selectedGroups;
if(!s|| !s.some(a=>a.unknownDepartment))return w.body;
const describe=h=>h.map(a=>[
auth.dimensionLabel(picker.workGroup,a.name),
a.unknownDepartment?a.departmentName:auth.dimensionLabel(auth.fieldLabels.departmentId,a.departmentName||auth.permissionUnavailable)
].join('\n')).join('\n\n');
const F=o==null?auth.dimensionLabel(copy.workGroup,copy.sameWorkGroup)
:o.length?describe(s.filter(a=>o.includes(a.id))):auth.dimensionLabel(copy.workGroup,copy.unlimited);
return[auth.beforeChange,describe(s),auth.afterChange,F].join('\n');
}


function stalePicker(_0,z){
const row=z&&z.currentTarget&&z.currentTarget.dataset;
return row&&row.pickerRevision!=null&&Number(row.pickerRevision)!==_0.pickerRevision;
}

Component({
behaviors:[require('../../../../../utils/operationEvents').use('add editSource expand finishSource openGroups openPicker remove same toggle typeChange')],
options:{styleIsolation:'apply-shared'},
properties:{value:{type:Array,value:[]},metadata:{type:Object,value:{}},audience:Boolean,participants:Boolean,disabled:Boolean,allowEmpty:Boolean,embedded:Boolean},
data:{copy,relations,rows:[],types:[],activeIndex:-1,pickerVisible:false,people:[],selected:[],
pickerRevision:0,groupPicker:null,chooseLabel:picker.choose,expandLabel:picker.expandSelected,collapseLabel:picker.collapseSelected,
groupSearch:K.search,groupNoMatch:K.noMatchingResults},
observers:{'value,metadata,audience':function(){this._pendingChoice=null;if(this.data.groupPicker)this.closeGroups();this.rebuild();}},
lifetimes:{attached:function(){this._visible=true;},detached:function(){this._visible=false;this._scrollPending=null;this._groupTarget=null;}},
pageLifetimes:{show:function(){this._visible=true;},hide:function(){this._visible=false;this._pendingChoice=null;this._scrollPending=null;if(this.data.groupPicker)this.closeGroups();else this.closePicker();}},
methods:{
rebuild:function(){
const G=this.properties.audience?['people','scope']:['self','people','scope'];
const value=this.properties.value.map(calendarClause),metadata=calendarMetadata(this.properties.metadata);
if(value.includes(null)){
this.setData({rows:[],people:[],pickerVisible:false});
return j('changed');
}
const people=m.peopleOptions(metadata.people);
const B=new Map((metadata.departments||[]).map(item=>[item.id,item.name]));
const L=new Map(metadata.workGroups.map(item=>[item.id,item]));
const M=new Set();
for(const clause of value)for(const id of clause.personIds||[])M.add(id);
const _1=metadata.people.filter(f=>M.has(f.personId)).map(f=>{
if(!Array.isArray(f.assignments))return f;
const assignments=f.assignments.map(item=>{
const a=L.get(item.workGroupId);
if(!a|| !a.name|| !a.departmentId||a.departmentId!==item.departmentId|| !item.workGroupName)return item;
return{...item,workGroupName:a.name};
});
return{...f,assignments};
});
const _2=u.summaryProjector(metadata,auth.unavailableReference);
const sourceSummary=(clause,x)=>{
const{textClause,selectedGroups}=_2(clause);
const N=T.participantSourceSummary(textClause,x,copy,relations);
const s=selectedGroups.map(a=>selectedGroupView(a,L.get(a.id),B,clause));
return{
selectedGroups:s,
groupWarning:s.some(a=>a.highlightDepartment)?J.groupMismatch:'',
summary:selectedGroups.length?N.filter(_3=>_3!==copy.participantScopeEmpty):N
};
};
const _4=new Set((metadata.people||[]).map(f=>f.personId));
if(!this._initialized&&value.length){this._initialized=true;const O=value.findIndex(clause=>clause.type==='people'&&!(clause.personIds||[]).length||clause.type==='scope'&&Array.isArray(clause.natureIds)&&!clause.natureIds.length&&!clause.sameNature);if(O>=0)this.setData({activeIndex:O});}
const rows=value.map((clause,index)=>{
const x=conditionCatalog(metadata,clause);
const P=sourceSummary(clause,x);
const selectedGroups=new Map(P.selectedGroups.map(a=>[a.id,a]));
return{index,type:clause.type,typeIndex:G.indexOf(clause.type),
expanded:this.data.activeIndex===index,...P,
sameNature:Boolean(clause.sameNature),legacyNature:clause.natureIds==null&&!clause.sameNature,natures:x.natures.map(item=>({id:item.id,name:item.name,selected:(clause.natureIds||[]).includes(item.id)})),
selectedPeople:m.selectedPeopleRows(clause.personIds,_1,copy.staleReferences),
missingPeople:(clause.personIds||[]).some(id=>!_4.has(id)),
selectedText:copy.participantPeopleCount.replace('{count}',String((clause.personIds||[]).length)),
count:(clause.personIds||[]).length,dimensions:C.map(c=>({key:c.key,same:c.same,label:copy[c.label],sameLabel:copy[c.same],
summary:clause[c.same]?copy[c.same]:!(clause[c.key]||[]).length?copy.unlimited:(clause[c.key]||[]).map(id=>{const p=(x[c.options]||[]).find(item=>item.id===id);return p?p.name:copy.staleReferences;}).join('、'),
checked:Boolean(clause[c.same]),expanded:Boolean(this._expanded&&this._expanded[index+c.key]),
count:(clause[c.key]||[]).length,options:(c.key==='identityCategoryIds'?x.identities:m.scopeOptions(metadata,clause,c,auth.unavailableReference))
.map(p=>{
const a=c.key==='workGroupIds'&&selectedGroups.get(p.id);
if(a)return{...a,selected:true};
return{id:p.id,name:p.name,departmentName:B.get(p.departmentId)||p.departmentName||'',
selected:(clause[c.key]||[]).includes(p.id)};
})}))};
});
this._types=G;this.setData({rows,people,types:G.map(q=>copy[q==='people'?'choosePeople':q==='scope'?'chooseScope':'self'])},()=>{
if(this._scrollPending==null)return;
const index=this._scrollPending;this._scrollPending=null;
if(this.properties.embedded){this.triggerEvent('reveal',{index});return;}
this.createSelectorQuery().select('#calendar-source-'+index).boundingClientRect().selectViewport().scrollOffset().exec(y=>{
if(this._visible===false||this.data.activeIndex!==index||!y[0]||!y[1])return;
const scrollTop=Math.max(0,y[0].top+y[1].scrollTop-getNavigationBarMetrics().totalHeight);
wx.pageScrollTo({scrollTop,duration:200});
});
});
},
publish:function(h){
if(this.properties.disabled)return;
const value=h.map(calendarClause);
if(value.includes(null))return j('changed');
this.triggerEvent('change',{value});
},
patch:function(index,_5){
const h=JSON.parse(JSON.stringify(this.properties.value));
if(!h[index])return;
h[index]=calendarClause(h[index]);
if(!h[index])return j('changed');
_5(h[index]);
this.publish(h);
},
typeChange:function(e){
const index=Number(e.currentTarget.dataset.index),q=this._types[Number(e.detail.value)];
const row=this.properties.value[index];
if(this.properties.disabled||!q||!row||row.type===q)return;
const h=this.properties.value.slice();
h[index]=m.blankClause(q);
this.publish(h);
},
add:function(e){if(this.properties.disabled)return;const q=e&&e.currentTarget.dataset.type||'scope';this._scrollPending=this.properties.value.length;this.setData({activeIndex:this.properties.value.length});this.publish(this.properties.value.concat(m.blankClause(q)));},
editSource:function(e){
const index=Number(e.currentTarget.dataset.index);
if(this.properties.disabled||!this.properties.value[index])return;
this._scrollPending=index;
this.setData({activeIndex:index},()=>this.rebuild());
},
finishSource:function(){this.setData({activeIndex:-1},()=>this.rebuild());},
remove:function(e){if(this.properties.allowEmpty||this.properties.value.length>1){this.setData({activeIndex:-1});this.publish(this.properties.value.filter((_,i)=>i!==Number(e.currentTarget.dataset.index)));}},
expand:function(e){const key=e.currentTarget.dataset.index+e.currentTarget.dataset.key;this._expanded=this._expanded||{};this._expanded[key]=!this._expanded[key];this.rebuild();},
async confirmChoice(index,d,w){
const metadata=this.properties.metadata;
const snapshot=JSON.stringify(d);
const Q={};
this._pendingChoice=Q;
const y=await appToast.showModal(w);
if(this._pendingChoice!==Q)return false;
this._pendingChoice=null;
return y.confirm&&this._visible!==false&& !this.properties.disabled&&
this.properties.metadata===metadata&&this.properties.value[index]===d&&
JSON.stringify(d)===snapshot;
},
toggle:async function(e){
const{index,key,id}=e.currentTarget.dataset,d=this.properties.value[Number(index)];
if(this.properties.disabled||this._visible===false||!d||d.type!=='scope')return;
const source=calendarClause(d);
if(!source)return j('changed');
if(!['departmentIds','workGroupIds','natureIds','identityCategoryIds'].includes(key))return;
const n=source[key]||[],o=n.includes(id)?n.filter(value=>value!==id):n.concat(id);
if(key==='departmentIds'||key==='workGroupIds'){
const metadata=this.properties.metadata;
const b=m.scopeChange(u.scopeDirectory(metadata),source,key,id,A);
if(!b)return j('changed');
if(b.dialog){
const content=key==='workGroupIds'?groupConfirmation(b.dialog,this.data.rows[index],o):b.dialog.body;
if(!await this.confirmChoice(index,d,{...b.dialog,content}))return;
}
if(this._visible===false||this.properties.metadata!==metadata||this.properties.value[Number(index)]!==d)return;
return this.patch(Number(index),clause=>Object.assign(clause,b.patch));
}
const l=key==='natureIds',metadata=this.properties.metadata;
const v=g(metadata.identities);
const k=l?g(metadata.natures):v;
const H=k.some(item=>item.id===id&&(l||identityMatches(item,source)));
if(!n.includes(id)&&(!H||(!l&&source.sameIdentity)))return j('changed');
const I=l&&H?v.filter(item=>{
const R=g(item.natureIds);
return R.length&&(source.identityCategoryIds||[]).includes(item.id)&& !R.some(value=>o.includes(value));
}):[];
if(!H||(!l&& !o.length)){
const content=[auth.beforeChange,describeChoices(key,k,n),auth.afterChange,describeChoices(key,k,o)].join('\n');
if(!await this.confirmChoice(index,d,{title:auth.removeCondition,content,confirmText:picker.confirm,cancelText:picker.cancelSelection}))return;
}
if(I.length&& !await this.confirmChoice(index,d,{
title:relations.incompatibleSelectionTitle,content:[relations.incompatibleSelectionHelp].concat(I.map(item=>item.name)).join('\n'),
confirmText:relations.clearIncompatibleSelection,cancelText:copy.cancel
}))return;
this.patch(Number(index),clause=>{clause[key]=o;if(key==='natureIds'){delete clause.sameNature;clause.identityCategoryIds=(clause.identityCategoryIds||[]).filter(value=>!I.some(item=>item.id===value));}});
},
same:async function(e){
const{index,key,same}=e.currentTarget.dataset;
const t=Boolean(e.detail.value);
if(this.properties.disabled||this.properties.audience||this._visible===false)return;
const d=this.properties.value[Number(index)],metadata=this.properties.metadata;
const source=d&&calendarClause(d);
if(!source||source.type!=='scope')return j('changed');
if(key!=='departmentIds'&&key!=='workGroupIds'){
const l=key==='natureIds';
if((!l&&key!=='identityCategoryIds')||same!==(l?'sameNature':'sameIdentity')||Boolean(source[same])===t)return;
if((source[key]||[]).length|| !t){
const k=g(l?metadata.natures:metadata.identities);
const S=l?relations.calendarSameNatureSummary:copy.sameIdentity;
const _6=t?describeChoices(key,k,source[key]):S;
const F=t?S:describeChoices(key,k,[]);
const _7=l?'sameNature':'dimensions['+C.findIndex(item=>item.key===key)+'].checked';
this.setData({['rows['+index+'].'+_7]:Boolean(source[same])});
if(!await this.confirmChoice(index,d,{title:l?relations.nature:copy.identity,
content:[auth.beforeChange,_6,auth.afterChange,F].join('\n'),
confirmText:picker.confirm,cancelText:picker.cancelSelection})||this.properties.audience)return;
}
return this.patch(Number(index),clause=>{clause[same]=t;clause[key]=[];});
}
const b=m.relativeScopeChange(u.scopeDirectory(metadata),source,key,t,A);
if(!b)return;
if(b.dialog){
const c=C.findIndex(item=>item.key===key);
if(this.data.rows[index])this.setData({['rows['+index+'].dimensions['+c+'].checked']:Boolean(source[same])});
const content=key==='workGroupIds'&&t?groupConfirmation(b.dialog,this.data.rows[index],null):b.dialog.body;
if(!await this.confirmChoice(index,d,{...b.dialog,content})||
this.properties.audience|| !b.current(calendarClause(d)))return;
}
this.patch(Number(index),clause=>Object.assign(clause,b.patch));
},
openGroups(e){
if(this.properties.disabled||this.data.pickerVisible||this.data.groupPicker||this._visible===false)return;
const index=Number(e.currentTarget.dataset.index);
const source=this.properties.value[index],metadata=this.properties.metadata;
const w=source&&m.groupPicker(u.scopeDirectory(metadata),calendarClause(source),A);
if(!w)return j('changed');
this._pendingChoice=null;
this._groupTarget={index,source,metadata,snapshot:JSON.stringify(source)};
this.setData({groupPicker:w,pickerRevision:this.data.pickerRevision+1});
this.triggerEvent('pickerchange',{visible:true});
},
closeGroups(z){
if(stalePicker(this.data,z))return;
this._groupTarget=null;
this.setData({groupPicker:null});
this.triggerEvent('pickerchange',{visible:false});
},
async confirmGroups(e){
if(stalePicker(this.data,e))return;
const r=this._groupTarget;
if(!r|| !this.data.groupPicker)return;
const{index,source,metadata,snapshot}=r;
this.closeGroups();
if(this.properties.disabled||this._visible===false||this.properties.metadata!==metadata||
this.properties.value[index]!==source||JSON.stringify(source)!==snapshot)return j('changed');
const b=m.groupPickerChange(u.scopeDirectory(metadata),calendarClause(source),e.detail.ids,A);
if(!b)return j('changed');
if(!b.patch||b.dialog&& !await this.confirmChoice(index,source,{...b.dialog,content:b.dialog.body}))return;
this.patch(index,clause=>Object.assign(clause,b.patch));
},
openPicker:function(e){
if(this.properties.disabled||this.data.pickerVisible||this.data.groupPicker||this._visible===false)return;
this._pendingChoice=null;
const index=Number(e.currentTarget.dataset.index),source=this.properties.value[index];
if(!source||source.type!=='people')return j('changed');
const selected=g(source.personIds);
this._pickerTarget={index,source,snapshot:JSON.stringify(selected)};
this.setData({pickerVisible:true,selected,pickerRevision:this.data.pickerRevision+1});
this.triggerEvent('pickerchange',{visible:true});
},
closePicker:function(e){
if(stalePicker(this.data,e))return;
this._pickerTarget=null;
this.setData({pickerVisible:false,selected:[]});
this.triggerEvent('pickerchange',{visible:false});
},
confirmPicker:function(e){
if(stalePicker(this.data,e))return;
const r=this._pickerTarget;
if(!r|| !this.data.pickerVisible||this._visible===false)return;
const row=this.properties.value[r.index];
const ids=e.detail.items.map(item=>item.personId||item.id);
const people=new Set(g(this.properties.metadata.people).map(item=>item.personId));
if(this.properties.disabled||row!==r.source||row.type!=='people'||
JSON.stringify(g(row.personIds))!==r.snapshot||ids.some(id=> !people.has(id))){
this.closePicker();
return j('changed');
}
this.setData({activeIndex:-1});
this.patch(r.index,clause=>{clause.personIds=ids;});
this.closePicker();
}
}
});
