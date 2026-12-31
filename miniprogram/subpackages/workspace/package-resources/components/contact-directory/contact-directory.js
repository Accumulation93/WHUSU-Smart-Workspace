'use strict';
const{pageKeyboardBehavior}=require('../../../../../utils/pageKeyboard');
const p=require('../../utils/actionFeedback');
const appToast=require('../../../../../utils/appToast');
const L=require('../../utils/workGroupScope');
const copy=require('../../../../../locales/zh-CN/contactDirectory');
const s=require('../../../../../locales/zh-CN/requestFeedback');
const _4=require('../../../../../locales/zh-CN/common');
const picker=require('../../../../../locales/zh-CN/personnelPicker');
const{all:allFilterOptions,confirm:confirmLabel}=picker;
const relations=require('../../../../../locales/zh-CN/identityNatureRelations');
const auth=require('../../../../../locales/zh-CN/authorization');
const w={copy,relations,auth,picker,groupMismatch:require('../../locales/zh-CN/scoringExtension').participantScope.groupMismatch};
const M=require('../../../../../locales/zh-CN/home').text;
const e=require('../../utils/contactDirectoryView');
const{callFunction,getErrorText,showShortToast}=require('../../../../../utils/api');
const q=require('../../../../../utils/orgSession');
const N=require('../../../../../utils/eventBus');
const O=require('../../utils/hrProfileDate');
const{getNavigationBarMetrics}=require('../../../../../utils/navigationBarMetrics');
const P=[
{key:'departmentIds',same:'sameDepartment',label:copy.department,options:'departments'},
{key:'identityCategoryIds',same:'sameIdentity',label:copy.identity,options:'identities'},
{key:'workGroupIds',same:'sameWorkGroup',label:copy.workGroup,options:'workGroups'}
];

function directoryProjector(metadata){
const x=L.summaryProjector(metadata,auth.unavailableReference);
const t=new Set(metadata.departments.filter(row=>row.name).map(row=>row.id));
const groups=new Map(metadata.workGroups.map(row=>[row.id,row.departmentId]));
return(b,_5)=>{
const d=x(b);
if(b.sameDepartment|| !(b.departmentIds||[]).length)return d;
for(const group of d.selectedGroups){
const Q=groups.get(group.id);
if(!t.has(Q)||b.departmentIds.includes(Q))continue;
group.highlightDepartment=true;
if(_5)d.groupWarning=w.groupMismatch;
else{
group.departmentName=auth.dimensionLabel(auth.fieldLabels.departmentId,group.departmentName);
}
}
return d;
};
}
function ruleSummary(c,metadata,x){
const R={...c};
const groups={};
for(const key of['audience','targets']){
const S=c[key].map(b=>x(b,c.canUpdate!==false));
R[key]=S.map(item=>item.textClause);
groups[key]=S;
}
const sections=e.ruleSections(R,metadata,copy,relations);
for(const section of sections){
if(!groups[section.key])continue;
section.groups.forEach((group,index)=>{
const b=groups[section.key][index];
group.selectedGroups=b.selectedGroups;
group.groupWarning=b.groupWarning||'';
});
}
return sections;
}


function issueAnchor(j){
return j.section?'directory-clause-'+j.section+'-'+j.index:'directory-rule-name';
}
function validationPatch(draft,y){
if(!y)return{};
const j=e.ruleIssue(draft,copy);
if(j&&issueAnchor(j)===y)return{notice:j.message};
return{notice:'',validationAnchor:''};
}
function stalePicker(data,a){
const row=a&&a.currentTarget&&a.currentTarget.dataset;
return row&&row.pickerRevision!=null&&Number(row.pickerRevision)!==data.pickerRevision;
}

Component({
behaviors:[require('../../../../../utils/operationEvents').use('!activate blocked canUpdateRule clearPrivate closeGroups closePeople confirmGroups confirmPeople current directoryFilterState nameInput refreshEditor revealSelectedWorkGroup scrollTo search setDirectoryTags setSelection toggleRelated write'),pageKeyboardBehavior],
options:{styleIsolation:'apply-shared'},
properties:{admin:{type:Boolean,value:false},initialKey:{type:String,value:''},copyId:{type:String,value:''}},
data:{copy,allFilterOptions,relations,groups:[],hasContacts:false,rules:[],selected:[],selectedText:'',query:'',tagGroups:[],selectedTags:[],tagsSelected:false,loading:false,busy:false,notice:'',loadFailed:false,
contact:null,detailKey:'',detailLoading:false,detailNotice:'',hasDetailFields:false,hasRelatedPositions:false,expandedFilters:{},fieldsExpanded:false,validationAnchor:'',
pickerRevision:0,groupPicker:null,chooseLabel:picker.choose,groupSearch:M.search,groupNoMatch:M.noMatchingResults,
draft:null,activeSection:'',activeClause:'',batchMode:false,canCreateRule:false,hasDeletableRules:false,
fieldsSummary:'',sections:[],fields:[],people:[],pickerVisible:false,pickerValue:[],deleteTargets:null,deleteText:'',
deleteUnconfirmed:false,closeAction:_4.actions.close,refreshAction:s.refreshAction,typeLabels:[copy.selectPeople,copy.scope,copy.self]},
lifetimes:{
attached:function(){this.activate();},
detached:function(){this.clearPrivate();}
},
pageLifetimes:{
hide:function(){this.clearPrivate();},
show:function(){if(!this._active)this.activate();}
},
methods:{
activate:function(){
this._active=true;
this._changed=()=>{this.clearPrivate();this.activate();};
N.on('org:changed',this._changed);
if(!this.data.admin&&this.properties.initialKey&&this._returnedKey!==this.properties.initialKey)this.openContact({currentTarget:{dataset:{key:this.properties.initialKey}}});
else this.load();
},
clearPrivate:function(){
this._directoryPosition=null;
this._ruleListPosition=null;
this._groupTarget=null;
if(this.data.groupPicker)this.setData({groupPicker:null});
if(this._changed)N.off('org:changed',this._changed);
this._changed=null;
this._active=false;q.invalidateRequests(this);this._groups=[];this._metadata=null;this._picker=null;
this.setData({activeSection:'',activeClause:'',batchMode:false,canCreateRule:false,hasDeletableRules:false,fieldsSummary:'',groups:[],hasContacts:false,rules:[],selected:[],draft:null,sections:[],fields:[],people:[],pickerVisible:false,pickerValue:[],query:'',tagGroups:[],selectedTags:[],tagsSelected:false,busy:false,deleteTargets:null,deleteUnconfirmed:false,contact:null,detailKey:'',detailLoading:false,detailNotice:'',hasDetailFields:false,hasRelatedPositions:false,expandedFilters:{},fieldsExpanded:false});
this.triggerEvent('pickerchange',{visible:false});
this.triggerEvent('busychange',{busy:false});
},
current:function(g){return this._active&&q.isRequestCurrent(this,g);},
load:async function(){
const g=q.beginRequest(this,'directory');
const _6=Boolean(this._groups&&this._groups.length);
this.setData({loading:true,notice:'',groups:_6?this.data.groups:[]});
try{
const d=await callFunction({name:this.data.admin?'getContactDirectoryConfiguration':'getContactDirectory',data:this.data.admin?{}:{summaryOnly:true}});
if(!this.current(g))return;
if(d.status!=='success')throw d;
if(this.data.admin){
const metadata={...d,...L.scopeDirectory(d),
people:e.directoryPeople(d,picker.groupWithDepartment)};
this._metadata=metadata;
const x=directoryProjector(metadata);
const rules=d.rules.map(c=>Object.assign({},c,{canUpdate:c.canUpdate!==false,
canDelete:c.canDelete!==false,summary:ruleSummary(c,metadata,x)}));
const hasDeletableRules=rules.some(c=>c.canDelete);
this.setData({rules,canCreateRule:d.canCreate!==false,hasDeletableRules,
batchMode:hasDeletableRules&&this.data.batchMode,people:e.peopleOptions(metadata.people),
selected:[],selectedText:copy.selectedRules.replace('{count}','0'),loadFailed:false,
deleteTargets:null,deleteUnconfirmed:false});
}else{
this._groups=e.decorateGroups(d.groups,O,copy,picker.groupWithDepartment);
const _7=this.directoryFilterState(this.data.query,this.data.selectedTags);
this.setData(Object.assign({loadFailed:false},_7));
}
}catch(error){if(this.current(g))this.setData({notice:getErrorText(error,copy.loadFailed),loadFailed:true});}
finally{if(this.current(g)){
this.setData({loading:false});
const id=this.properties.copyId;
if(this.data.admin&&id&&this._openedCopy!==id&& !this.data.loadFailed){
this._openedCopy=id;
if(this.data.rules.some(c=>c.id===id))this.edit({currentTarget:{dataset:{id}}});
}
}}
},
directoryFilterState:function(query,T){
const _8=e.availableTagKeys(this._groups||[]);
let h=(Array.isArray(T)?T:[]).filter(key=>_8.has(key));
const t=new Set(h.filter(key=>key.startsWith('department:')));
let tagGroups=e.tagGroups(this._groups||[],copy,h);
if(t.size){
const r=new Set();
for(const group of this._groups||[]){
for(const item of group.items||[]){
const U=item.tags||[];
if(!U.some(tag=>t.has(tag.key)))continue;
for(const tag of U)if(tag.category==='workGroup')r.add(tag.key);
}
}
h=h.filter(key=> !key.startsWith('workGroup:')||r.has(key));
for(const field of tagGroups){
if(field.key!=='workGroup')continue;
field.options=field.options.filter(k=>r.has(k.key));
field.selectedCount=field.options.filter(k=>k.selected).length;
}
tagGroups=tagGroups.filter(field=>field.options.length);
}
const groups=e.filterGroups(this._groups||[],query,h);
return{
query,
selectedTags:h,
tagsSelected:h.length>0,
tagGroups,
groups,
hasContacts:groups.length>0
};
},
search:function(a){this.setData(this.directoryFilterState(a.detail.value,this.data.selectedTags));},
setDirectoryTags:function(h){
const E=this.data.tagGroups.find(row=>row.key==='workGroup');
const u=this.directoryFilterState(this.data.query,h);
const current=u.tagGroups.find(row=>row.key==='workGroup');
const _9=current&&current.selectedCount&&E&&(current.options.length!==E.options.length
||current.options.some((k,index)=>k.key!==E.options[index].key));
this.setData(u,()=>{if(_9)this.revealSelectedWorkGroup();});
},
revealSelectedWorkGroup:function(){
const index=this.data.tagGroups.findIndex(row=>row.key==='workGroup');
if(!this._active||this.data.detailKey||index<0|| !this.data.tagGroups[index].selectedCount)return;
const row=this.data.tagGroups[index];
const query=this.createSelectorQuery();
query.select('#directory-tags-workGroup').boundingClientRect();
query.selectAll('#directory-tags-workGroup .is-active').boundingClientRect();
query.exec(d=>{
if(!this._active||this.data.detailKey||row!==this.data.tagGroups[index])return;
const F=d[0],D=d[1];
if(!F|| !D|| !D.length||D.some(box=>box.left>=F.left-1&&box.right<=F.right+1))return;
this.setData({['tagGroups['+index+'].scrollTarget']:D[0].id});
});
},
toggleTag:function(a){
const key=String(a.currentTarget.dataset.key||'');
if(!key)return;
const h=this.data.selectedTags.includes(key)
?this.data.selectedTags.filter(item=>item!==key)
:this.data.selectedTags.concat([key]);
this.setDirectoryTags(h);
},
clearTagGroup:function(a){
const key=a.currentTarget.dataset.key;
const group=this.data.tagGroups.find(item=>item.key===key);
if(!group|| !group.selectedCount)return;
const _a=new Set(group.options.map(k=>k.key));
const h=this.data.selectedTags.filter(tag=> !_a.has(tag));
this.setDirectoryTags(h);
},
clearTags:function(){this.setData(this.directoryFilterState(this.data.query,[]));},
openContact:async function(a){
const key=a.currentTarget.dataset.key||this.data.detailKey;
const _b=this.data.detailNotice&&key===this.data.detailKey;
const V=(this._groups||[]).flatMap(group=>group.items).find(item=>item.key===key)||(_b||key===this.properties.initialKey||(this.data.contact&&(this.data.contact.related||[]).some(item=>item.key===key))?{key,name:'',related:[]}:null);
if(!V)return;
const g=q.beginRequest(this,'contactDetail');
if(!this.data.detailKey&&this._groups&&this._groups.length){
const query=this.createSelectorQuery();
query.selectViewport().scrollOffset();
const[viewport]=await new Promise(_c=>query.exec(_c));
if(!this.current(g))return;
this._directoryPosition={key,scrollTop:viewport&&viewport.scrollTop};
}
this.setData({detailKey:key,contact:V,detailLoading:true,detailNotice:'',hasDetailFields:false,hasRelatedPositions:false},()=>{
if(this.current(g))this.scrollTo('#directory-detail');
});
try{
const d=await callFunction({name:'getContactDirectory',data:{key}});
if(!this.current(g)||this.data.detailKey!==key)return;
if(d.status!=='success')throw d;
if(!d.contact)throw{status:'directory_contactUnavailable',message:copy.contactUnavailable};
const contact=e.decorateContact(d.contact,O,copy,picker.groupWithDepartment,this._groups||[]);
this.setData({contact,detailLoading:false,hasDetailFields:contact.fields.length>0,hasRelatedPositions:contact.related.length>0});
}catch(error){
if(!this.current(g)||this.data.detailKey!==key)return;
const W=error.status==='directory_contactUnavailable'||error.status==='forbidden'||error.statusCode===403;
if(W){
this._groups=[];
this._directoryPosition=null;
}
this.setData({detailLoading:false,detailNotice:getErrorText(error,copy.loadFailed),
...(W?{contact:null,groups:[],tagGroups:[],hasContacts:false}:{})});
}
},
returnToDirectory:function(){
if(!this.data.detailKey)return;
const g=q.beginRequest(this,'contactDetail');
const l=this._directoryPosition;
this._directoryPosition=null;
this._returnedKey=this.properties.initialKey;
this.setData({contact:null,detailKey:'',detailLoading:false,detailNotice:'',
hasDetailFields:false,hasRelatedPositions:false},()=>{
if(!this.current(g)||this.data.detailKey)return;
if(!l){
wx.pageScrollTo({scrollTop:0,duration:0});
this.load();
return;
}
this.revealSelectedWorkGroup();
if(Number.isFinite(l.scrollTop))wx.pageScrollTo({scrollTop:l.scrollTop,duration:0});
else this.scrollTo('#contact-'+l.key);
});
},
toggleFilter:function(a){
const key=a.currentTarget.dataset.filter;
this.setData({['expandedFilters.'+key]:!this.data.expandedFilters[key]},()=>this.refreshEditor());
},
toggleFields:function(){this.setData({activeSection:this.data.activeSection==='fields'?'':'fields',fieldsExpanded:this.data.activeSection!=='fields'});},
toggleBatch:function(){
if(this.blocked()|| !this.data.hasDeletableRules)return;
this.setSelection([],!this.data.batchMode);
},
toggleRuleDetails:function(a){
const index=this.data.rules.findIndex(c=>c.id===a.currentTarget.dataset.id);
if(index>=0)this.setData({['rules['+index+'].expanded']:!this.data.rules[index].expanded});
},
editSection:function(a){if(!this.blocked())this.setData({activeSection:a.currentTarget.dataset.section,activeClause:''},()=>this.refreshEditor());},
finishSection:function(){this.setData({activeSection:'',activeClause:''},()=>this.refreshEditor());},
editClause:function(a){if(!this.blocked())this.setData({activeClause:a.currentTarget.dataset.section+'-'+a.currentTarget.dataset.index},()=>this.refreshEditor());},
finishClause:function(){this.setData({activeClause:''},()=>this.refreshEditor());},
copyValue:function(a){wx.setClipboardData({data:a.currentTarget.dataset.value,success:()=>showShortToast(copy.copied,'success'),fail:()=>showShortToast(copy.copyFailed)});},
callPhone:function(a){wx.makePhoneCall({phoneNumber:a.currentTarget.dataset.phone});},
locate:function(a){
const key=a.currentTarget.dataset.key;
const n=(this._groups||[]).flatMap(group=>group.items).find(item=>item.key===key);
if(!n)return this.openContact(a);
q.beginRequest(this,'contactDetail');
this._directoryPosition=null;
this.setData(Object.assign({contact:null,detailKey:'',detailLoading:false,detailNotice:'',hasDetailFields:false,hasRelatedPositions:false},
this.directoryFilterState('',e.tagsForPosition(n,this.data.selectedTags))),()=>{
this.revealSelectedWorkGroup();
this.scrollTo('#contact-'+key);
});
},
toggleRelated:function(a){
const group=Number(a.currentTarget.dataset.group),index=Number(a.currentTarget.dataset.index);
this.setData({['groups['+group+'].items['+index+'].expanded']:!this.data.groups[group].items[index].expanded});
},
scrollTo:function(_d){
const query=this.createSelectorQuery();
query.select(_d).boundingClientRect();query.selectViewport().scrollOffset();
query.exec(d=>{
if(this._active&&d[0]&&d[1])wx.pageScrollTo({scrollTop:Math.max(0,d[0].top+d[1].scrollTop-getNavigationBarMetrics().totalHeight),duration:200});
});
},
blocked:function(){return this.data.loading||this.data.busy||this.data.loadFailed||Boolean(this.data.deleteTargets);},
canUpdateRule:function(id){
const c=this.data.rules.find(item=>item.id===id);
return!!c&&c.canUpdate!==false;
},
edit:function(a){
if(this.blocked())return;
const id=a.currentTarget.dataset.id;
const X=Boolean(a.currentTarget.dataset.copy);
const z=this.data.rules.find(c=>c.id===id);
if((id&& !z)|| !(z&& !X?this.canUpdateRule(id):this.data.canCreateRule))return p('changed');
const draft=e.editableRule(z);
if(X){delete draft.id;delete draft.version;}
const l={id};
this._ruleListPosition=l;
const query=this.createSelectorQuery();
query.selectViewport().scrollOffset();
query.exec(([viewport])=>{
if(!this._active||this._ruleListPosition!==l||this.blocked())return;
l.scrollTop=viewport&&viewport.scrollTop;
this.setData({draft,notice:'',validationAnchor:'',activeSection:z?'':'audience',activeClause:z?'':'audience-0',expandedFilters:{},fieldsExpanded:false},()=>{this.refreshEditor();this.scrollTo('#directory-editor');});
});
},
refreshEditor:function(){
const draft=this.data.draft,metadata=this._metadata;
if(!draft|| !metadata)return;
const _e=new Set((metadata.people||[]).map(_f=>_f.personId));
const t=new Map(metadata.departments.map(item=>[item.id,item.name]));
const Y=ruleSummary(draft,metadata,directoryProjector(metadata));
const G=new Map(Y.map(section=>[section.key,section.groups]));
const sections=['audience','targets'].map(key=>({key,title:copy[key],help:copy[key+'Help'],typeLabel:copy[key+'Type'],addLabel:key==='audience'?copy.addAudience:copy.addTargets,removeLabel:key==='audience'?copy.removeAudience:copy.removeTargets,chooseLabel:key==='audience'?copy.chooseAudience:copy.chooseTargets,clauses:draft[key].map((b,index)=>({
expanded:this.data.activeClause===key+'-'+index,lines:G.get(key)[index].lines,
selectedGroups:G.get(key)[index].selectedGroups,
groupWarning:G.get(key)[index].groupWarning,
title:copy[key+'GroupTitle'](index+1),help:b.type==='self'?copy.selfHelp:copy[key+(b.type==='scope'?'ScopeHelp':'PeopleHelp')],
sameNature:Boolean(b.sameNature),
unrestrictedNature:!(b.natureIds||[]).length&& !b.sameNature,
natures:(metadata.natures||[]).map(item=>({id:item.id,name:item.name,selected:(b.natureIds||[]).includes(item.id)})),
index,type:b.type,typeIndex:['people','scope','self'].indexOf(b.type),
labels:key==='targets'?[copy.targetsPeople,copy.targetsScope,copy.self]:[copy.audiencePeople,copy.audienceScope],
selectedText:copy.selected.replace('{count}',String((b.personIds||[]).length)),
selectedPeople:e.selectedPeopleRows(b.personIds,metadata.people,copy.staleReferences),
missingPeople:(b.personIds||[]).some(id=> !_e.has(id)),
dimensions:P.map(m=>Object.assign({},m,{
filterKey:key+'-'+index+'-'+m.key,
expanded:Boolean(this.data.expandedFilters[key+'-'+index+'-'+m.key]),
summary:b[m.same]?copy[m.same]:((b[m.key]||[]).length?copy.selectedOptions.replace('{count}',String(b[m.key].length)):copy.any),
sameLabel:copy[m.same],isSame:Boolean(b[m.same]),
choices:e.scopeOptions(metadata,b,m,auth.unavailableReference).filter(k=>{
return m.key!=='identityCategoryIds'|| !(b.natureIds||[]).length||(k.natureIds||[]).some(id=>b.natureIds.includes(id));
}).map(k=>({id:k.id,
name:k.name,departmentName:t.get(k.departmentId)||k.departmentName||'',
selected:(b[m.key]||[]).includes(k.id)}))
}))
}))}));
this.setData({...validationPatch(draft,this.data.validationAnchor),sections,fieldsSummary:Y[2].groups[0].lines[0],fields:metadata.fields.map(field=>Object.assign({},field,{selected:draft.fieldIds.includes(field.id)}))});
},
nameInput:function(a){
if(!this.data.draft||this.data.busy)return;
const name=a.detail.value;
this.setData({'draft.name':name,...validationPatch({...this.data.draft,name},this.data.validationAnchor)});
},
enabledChange:function(a){this.setData({'draft.enabled':a.detail.value});},
cancel:function(){
if(this.data.busy|| !this.data.draft)return;
const l=this._ruleListPosition;
this.setData({draft:null,sections:[],fields:[],notice:'',validationAnchor:''},()=>{
if(!this._active|| !l||this._ruleListPosition!==l)return;
this._ruleListPosition=null;
if(Number.isFinite(l.scrollTop))wx.pageScrollTo({scrollTop:l.scrollTop,duration:0});
else if(l.id)this.scrollTo('#directory-rule-row-'+l.id);
});
},
typeChange:function(a){
if(this.blocked())return;
const{section,index}=a.currentTarget.dataset;
const A=['people','scope','self'][Number(a.detail.value)];
const b=this.data.draft&&this.data.draft[section][Number(index)];
if(!b|| !A||A===b.type)return;
this.setData({['draft.'+section+'['+index+']']:e.blankClause(A)},()=>this.refreshEditor());
},
addClause:function(a){
if(this.blocked())return;
const key=a.currentTarget.dataset.section;
const A=a.currentTarget.dataset.type||'scope',index=this.data.draft[key].length;
this.setData({['draft.'+key]:this.data.draft[key].concat([e.blankClause(A)]),activeClause:key+'-'+index},()=>{this.refreshEditor();wx.nextTick(()=>this.scrollTo('#directory-clause-'+key+'-'+index));});
},
removeClause:function(a){
if(this.blocked())return;
const{section,index}=a.currentTarget.dataset;
if(this.data.draft[section].length<2)return;
this.setData({['draft.'+section]:this.data.draft[section].filter((item,i)=>i!==Number(index)),activeClause:''},()=>this.refreshEditor());
},
toggleChoice:async function(a){
if(this.blocked())return;
const{section,index,key,id}=a.currentTarget.dataset;
const _g=section?'draft.'+section+'['+index+'].'+key:'draft.fieldIds';
const draft=this.data.draft,source=draft&&section&&draft[section][Number(index)];
if(!draft||(section&& !source))return;
if(key==='departmentIds'||key==='workGroupIds'){
const metadata=this._metadata;
const f=e.scopeChange(metadata,source,key,id,w);
if(!f)return p('changed');
const{departmentIds,workGroupIds}=source;
if(f.dialog&& !(await appToast.showModal({...f.dialog,content:f.dialog.body})).confirm)return;
if(this._metadata!==metadata||this.data.draft!==draft||draft[section][Number(index)]!==source||
source.departmentIds!==departmentIds||source.workGroupIds!==workGroupIds||this.blocked())return;
const B={};
for(const field of Object.keys(f.patch))B['draft.'+section+'['+index+'].'+field]=f.patch[field];
return this.setData(B,()=>this.refreshEditor());
}
const old=(section?source[key]:draft.fieldIds)||[];
const u=old.includes(id)?old.filter(C=>C!==id):old.concat([id]);
const o={[_g]:u};
if(key==='natureIds'){
const draft=this.data.draft,b=draft[section][Number(index)];
const H=(this._metadata.identities||[]).filter(item=>u.length&&(b.identityCategoryIds||[]).includes(item.id)&&!(item.natureIds||[]).some(_h=>u.includes(_h)));
if(H.length){
try{
const d=await appToast.showModal({title:relations.incompatibleSelectionTitle,content:[relations.incompatibleSelectionHelp].concat(H.map(item=>item.name)).join('\n'),confirmText:confirmLabel,cancelText:copy.cancel});
if(!d.confirm||this.data.draft!==draft)return;
}catch(error){
if(this.data.draft===draft)showShortToast(getErrorText(error,copy.operationFailed));
return;
}
}
if(section==='targets')o['draft.'+section+'['+index+'].sameNature']=false;
o['draft.'+section+'['+index+'].identityCategoryIds']=(b.identityCategoryIds||[]).filter(C=>!H.some(item=>item.id===C));
}
this.setData(o,()=>this.refreshEditor());
},
clearNature:function(a){
if(this.blocked())return;
const{section,index}=a.currentTarget.dataset;
const v='draft.'+section+'['+index+'].';
const o={[v+'natureIds']:[]};
if(section==='targets')o[v+'sameNature']=false;
this.setData(o,()=>this.refreshEditor());
},
sameChange:async function(a){
if(this.blocked())return;
const{section,index,same,key}=a.currentTarget.dataset;
const draft=this.data.draft,metadata=this._metadata;
if(section!=='targets'|| !draft)return;
const b=draft.targets[Number(index)];
const Z=Boolean(a.detail.value);
const v='draft.targets['+index+'].';
if(key==='departmentIds'||key==='workGroupIds'){
const f=e.relativeScopeChange(metadata,b,key,Z,w);
if(!f)return;
if(f.dialog){
const n=this.data.sections.findIndex(item=>item.key===section);
const m=P.findIndex(item=>item.key===key);
if(n>=0&&this.data.sections[n].clauses[index]){
this.setData({['sections['+n+'].clauses['+index+'].dimensions['+m+'].isSame']:Boolean(b[same])});
}
const d=await appToast.showModal({...f.dialog,content:f.dialog.body});
if(!d.confirm||this.blocked()||this._active===false||this._metadata!==metadata||
this.data.draft!==draft||draft.targets[Number(index)]!==b|| !f.current(b))return;
}
const B={};
for(const field of Object.keys(f.patch))B[v+field]=f.patch[field];
return this.setData(B,()=>this.refreshEditor());
}
this.setData({[v+same]:Z,[v+key]:[]},()=>this.refreshEditor());
},
openGroups(a){
if(this.blocked()||this.data.pickerVisible||this.data.groupPicker||this._active===false)return;
const{section,index}=a.currentTarget.dataset;
const draft=this.data.draft,metadata=this._metadata;
const source=draft&&draft[section]&&draft[section][index];
const _0=metadata&&e.groupPicker(metadata,source,w);
if(!_0)return p('changed');
this._groupTarget={section,index,draft,source,metadata,snapshot:JSON.stringify(source)};
this.setData({groupPicker:_0,pickerRevision:this.data.pickerRevision+1});
this.triggerEvent('pickerchange',{visible:true});
},
closeGroups(a){
if(stalePicker(this.data,a))return;
this._groupTarget=null;
this.setData({groupPicker:null});
this.triggerEvent('pickerchange',{visible:false});
},
async confirmGroups(a){
if(stalePicker(this.data,a))return;
const n=this._groupTarget;
if(!n|| !this.data.groupPicker)return;
const{section,index,draft,source,metadata,snapshot}=n;
this.closeGroups();
const current=()=> !this.blocked()&&this._active!==false&&this.data.draft===draft&&
this._metadata===metadata&&draft[section][index]===source&&JSON.stringify(source)===snapshot;
if(!current())return p('changed');
const f=e.groupPickerChange(metadata,source,a.detail.ids,w);
if(!f)return p('changed');
if(!f.patch)return;
if(f.dialog){
this._groupTarget=n;
const d=await appToast.showModal({...f.dialog,content:f.dialog.body});
if(this._groupTarget!==n)return;
this._groupTarget=null;
if(!d.confirm|| !current())return;
}
this.setData({['draft.'+section+'['+index+'].workGroupIds']:f.patch.workGroupIds},()=>this.refreshEditor());
},
openPeople:function(a){
if(this.blocked()||this.data.groupPicker||this.data.pickerVisible||this._active===false)return;
const{section,index}=a.currentTarget.dataset;
const draft=this.data.draft,source=draft&&draft[section]&&draft[section][index];
if(!source||source.type!=='people')return p('changed');
this._groupTarget=null;
this._picker={section,index,draft,source,metadata:this._metadata,ids:source.personIds};
const ids=source.personIds;
this.setData({pickerVisible:true,pickerRevision:this.data.pickerRevision+1,pickerValue:ids,pickerTitle:this._picker.section==='audience'?copy.chooseAudience:copy.chooseTargets});this.triggerEvent('pickerchange',{visible:true});
},
closePeople:function(a){
if(stalePicker(this.data,a))return;
this._picker=null;
this.setData({pickerVisible:false,pickerValue:[]});
this.triggerEvent('pickerchange',{visible:false});
},
confirmPeople:function(a){
if(stalePicker(this.data,a)|| !this._picker|| !this.data.pickerVisible)return;
const{section,index,draft,source,metadata,ids}=this._picker;
if(this.blocked()||this._active===false||this.data.draft!==draft||metadata!==this._metadata||
draft[section][index]!==source||source.personIds!==ids||source.type!=='people'){
this.closePeople();
return p('changed');
}
this.setData({['draft.'+section+'['+index+'].personIds']:a.detail.keys,activeClause:''},()=>this.refreshEditor());
this.closePeople();
},
toggleRule:function(a){
if(!this.data.batchMode)return;
if(this.blocked())return;
const id=a.currentTarget.dataset.id;
const h=this.data.selected.includes(id)?this.data.selected.filter(C=>C!==id):this.data.selected.concat([id]);
this.setSelection(h);
},
setSelection:function(h,batchMode=this.data.batchMode){
const _i=new Set(h);
const r=[];
const o={batchMode};
this.data.rules.forEach((c,index)=>{
const I=batchMode&&c.canDelete!==false&&_i.has(c.id);
if(I)r.push(c.id);
if(!!c.selected!==I)o['rules['+index+'].selected']=I;
});
this.setData({...o,selected:r,selectedText:copy.selectedRules.replace('{count}',String(r.length))});
},
selectAll:function(){if(!this.blocked())this.setSelection(this.data.rules.map(c=>c.id));},
clearSelection:function(){if(!this.blocked())this.setSelection([]);},
save:async function(){
const source=this.data.draft;
if(!source||this.blocked()||this._confirmingSave||this._active===false)return;
if(!(source.id?this.canUpdateRule(source.id):this.data.canCreateRule))return p('forbidden');
const j=e.ruleIssue(source,copy);
if(j){
const b=j.section?j.section+'-'+j.index:'';
const y=issueAnchor(j);
const o={notice:j.message,validationAnchor:y,validationSection:j.section||''};
if(b)Object.assign(o,{activeSection:j.section,activeClause:b});
this.setData(o,()=>{
this.refreshEditor();
wx.nextTick(()=>this.scrollTo('#'+y));
});
return;
}
const _1=e.legacyNatureSelections(source,this._metadata.natures||[],relations);
if(_1.length){
this._confirmingSave=true;
try{
const d=await appToast.showModal({title:relations.legacyScopeChangeTitle,content:relations.legacyScopeChangeHelp(_1),confirmText:copy.save,cancelText:copy.cancel});
if(!d.confirm||this.data.draft!==source)return;
}catch(error){
if(this.data.draft===source)this.setData({notice:getErrorText(error,copy.operationFailed),validationAnchor:''});
return;
}finally{this._confirmingSave=false;}
}
if(this.blocked()||this._active===false)return;
if(!(source.id?this.canUpdateRule(source.id):this.data.canCreateRule))return p('forbidden');
await this.write('saveContactDirectoryRule',e.payload(source));
},
toggleEnabled:function(a){
if(this.blocked())return;
const c=this.data.rules.find(item=>item.id===a.currentTarget.dataset.id);
if(!c||c.canUpdate===false)return p('changed');
this.write('batchContactDirectoryRules',{action:c.enabled?'disable':'enable',rules:[{id:c.id,version:c.version}]});
},
deleteSelected:function(){
if(this.blocked()|| !this.data.selected.length)return;
const J=this.data.rules.filter(c=>c.canDelete!==false&&this.data.selected.includes(c.id));
if(!J.length)return;
this.setData({deleteTargets:J,deleteText:copy.confirmDelete.replace('{count}',String(J.length)),notice:''},()=>this.scrollTo('#directory-delete'));
},
cancelDelete:function(){
if(this.data.busy|| !this.data.deleteTargets)return;
const _2=this.data.deleteUnconfirmed;
this.setData({deleteTargets:null,notice:_2?s.writeResultUnknown:''},()=>{
if(_2)this.scrollTo('#directory-refresh');
});
},
confirmDelete:function(){
if(this._active===false||this.data.loading||this.data.busy||this.data.loadFailed||this.data.deleteUnconfirmed|| !this.data.deleteTargets)return;
if(!this.data.deleteTargets.every(n=>this.data.rules.some(c=>c.id===n.id&&c.canDelete!==false)))return p('changed');
this.write('batchContactDirectoryRules',{action:'delete',rules:this.data.deleteTargets.map(c=>({id:c.id,version:c.version}))});
},
write:async function(name,data){
const g=q.beginRequest(this,'write');
let K;
this.setData({busy:true,notice:'',validationAnchor:''});
this.triggerEvent('busychange',{busy:true});
try{
const d=await callFunction({name,data});
if(!this.current(g))return;
if(!d||d.status!=='success')throw d;
this._ruleListPosition=null;
this.setData({draft:null,sections:[],fields:[],deleteTargets:null});
await this.load();
if(name==='saveContactDirectoryRule')K=(d.rule&&d.rule.id)||data.id;
}catch(error){
if(!this.current(g))return;
if(name==='batchContactDirectoryRules'&&data.action==='delete'){
const _3=error&&getErrorText(error);

if(!_3||error.timedOut||error.statusCode>=500||error.statusCode===408||
(!error.status&& !error.code&& !error.statusCode)||
['error','network_failed','unrecognized_response','request_in_progress'].includes(error.status)||
[s.writeResultUnknown,s.unsupportedResult,s.writeStillPending].includes(_3)){
this.setData({deleteUnconfirmed:true,loadFailed:true,deleteText:s.unknownTitle,notice:copy.verifyRuleDeletion});
return;
}
}
this.setData({notice:getErrorText(error,copy.operationFailed)||copy.operationFailed});
}
finally{
if(this.current(g)){
this.setData({busy:false},()=>{
if(!this.current(g)||this.data.draft)return;
if(this.data.loadFailed)this.scrollTo('#directory-refresh');
else if(K)this.scrollTo('#directory-rule-row-'+K);
});
this.triggerEvent('busychange',{busy:false});
}
}
}
}
});
