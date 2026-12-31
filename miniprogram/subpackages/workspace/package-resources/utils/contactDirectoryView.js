'use strict';
const G=require('../../../../utils/workGroupLabels');
function blankClause(type){
if(type==='self')return{type};
if(type==='people')return{type,personIds:[]};
return{type:'scope',natureIds:[],departmentIds:[],identityCategoryIds:[],workGroupIds:[]};
}
function blankRule(){return{name:'',enabled:true,audience:[blankClause('people')],targets:[blankClause('self')],fieldIds:[]};}
function payload(d){
const clean=(A,_2)=>A.map(clause=>{
if(clause.type==='people')return{type:clause.type,personIds:clause.personIds.slice()};
if(clause.type==='self')return{type:'self'};
const value={type:'scope',natureIds:clause.natureIds||[]};
const B=['departmentIds','identityCategoryIds','workGroupIds'];
if(_2)B.push('sameNature','sameDepartment','sameIdentity','sameWorkGroup');
B.forEach(key=>{
if(clause[key]!==undefined)value[key]=clause[key];
});
return value;
});
return{id:d.id||'',version:d.version||0,name:d.name,enabled:d.enabled,
audience:clean(d.audience,false),targets:clean(d.targets,true),fieldIds:d.fieldIds.slice()};
}
function editableRule(d){
if(!d)return blankRule();
const O=payload(d);
for(const section of['audience','targets']){
d[section].forEach((clause,index)=>{
if(clause.type==='scope'&&clause.natureIds==null&& !clause.sameNature){
O[section][index].legacyNature=true;
}
});
}
return O;
}
function legacyNatureSelections(d,H,relations){
const C=d.audience.concat(d.targets)
.filter(clause=>clause.legacyNature&&(clause.natureIds.length||clause.sameNature));
const f=H.filter(u=>C.some(clause=>clause.natureIds.includes(u.id))).map(u=>u.name);
if(C.some(clause=>clause.sameNature))f.push(relations.directorySameNatureSummary);
return f;
}
function scopeWorkGroups(a){
const x=new Set((a.departments||[]).map(item=>item.id));
return(a.workGroups||[]).filter(item=>item.departmentId&&x.has(item.departmentId));
}


function scopeOptions(a,clause,P,_3){
const key=P.key;
const options=key==='workGroupIds'?scopeWorkGroups(a):a[P.options]||[];
if(key!=='departmentIds'&&key!=='workGroupIds')return options;
const Q=new Set(clause[key]||[]);
const j=clause.sameDepartment?[]:clause.departmentIds||[];
const R=options.filter(g=>{
const k=Q.delete(g.id);
return k||key==='departmentIds'|| !j.length||j.includes(g.departmentId);
});
Q.forEach(id=>R.push({id,name:_3}));
return R;
}


function groupPicker(a,clause,f){
if(!clause||clause.type!=='scope'||clause.sameWorkGroup)return null;
const{auth,picker,groupMismatch}=f;
const j=a.departments||[];
const _4=new Map(j.map(item=>[item.id,item.name]));
const y=new Set(clause.sameDepartment?[]:clause.departmentIds||[]);
const groups=new Map((a.workGroups||[]).map(item=>[item.id,item]));
const value=(clause.workGroupIds||[]).slice();
const options=scopeOptions(a,clause,{key:'workGroupIds'},auth.unavailableReference).map(row=>{
const item=groups.get(row.id);
const name=item&&(item.displayName||item.name)||row.name;
const I=item&&_4.get(item.departmentId);
const g={id:row.id,name,departmentId:item&&item.departmentId,
departmentName:I||auth.dimensionLabel(auth.fieldLabels.departmentId,auth.permissionUnavailable)};
if(item&&(item.originalName||item.name)!==name)g.originalName=item.originalName||item.name;
if(!I||(y.size&& !y.has(item.departmentId))){
g.removeOnly=true;
if(I)g.unavailableReason=groupMismatch;
}
return g;
});
const J=j.filter(row=> !y.size||y.has(row.id)).map(({id,name})=>({id,name}));
const filters=J.length?[{key:'departmentId',label:picker.department,options:J,
defaultId:y.size===1?J[0].id:''}]:[];
return{options,filters,value};
}


function groupPickerChange(a,clause,ids,f){
const q=groupPicker(a,clause,f);
if(!q|| !Array.isArray(ids))return null;
const D=new Map(q.options.map(row=>[row.id,row]));
const l=[...new Set(ids)];
if(l.some(id=> !D.has(id)||D.get(id).removeOnly))return null;
const k=new Set(l);
if(q.value.length===l.length&&q.value.every(id=>k.has(id)))return{patch:null};
const patch={workGroupIds:l};
if(l.length&& !q.value.some(id=>D.get(id).removeOnly))return{patch};
const{auth,copy,picker}=f;
const x=new Set((a.departments||[]).map(item=>item.id));
const describe=o=>o.length?o.map(id=>{
const row=D.get(id);
return[auth.dimensionLabel(picker.workGroup,row.name),
x.has(row.departmentId)?auth.dimensionLabel(auth.fieldLabels.departmentId,row.departmentName)
:row.departmentName].join('\n');
}).join('\n\n'):auth.dimensionLabel(copy.workGroup,copy.unlimited||copy.any);
const _5=new Set(q.value);
const title=l.some(id=> !_5.has(id))?copy.workGroup:auth.removeCondition;
return{patch,dialog:{title,body:[auth.beforeChange,describe(q.value),
auth.afterChange,describe(l)].join('\n'),confirmText:picker.confirm,cancelText:picker.cancelSelection}};
}

function workGroupLine(item,j,auth,picker){
return[auth.dimensionLabel(picker.workGroup,item?item.name:auth.unavailableReference),
auth.dimensionLabel(auth.fieldLabels.departmentId,item&&(j.get(item.departmentId)||item.departmentName)||auth.permissionUnavailable)].join('\n');
}


function relativeScopeChange(a,clause,key,z,f){
const m=key==='departmentIds';
const same=m?'sameDepartment':'sameWorkGroup';
if(!clause||clause.type!=='scope'||(!m&&key!=='workGroupIds')||Boolean(clause[same])===z)return null;
const o=clause[key]||[];
const patch={[same]:z,[key]:[]};
if(z&& !o.length)return{patch};
const{copy,auth,picker}=f;
const title=m?copy.department:copy.workGroup;
const j=new Map((a.departments||[]).map(item=>[item.id,item.name]));
const groups=new Map(scopeWorkGroups(a).map(item=>[item.id,item]));
const S=auth.dimensionLabel(title,copy[same]);
const _6=z?o.map(id=>m
?auth.dimensionLabel(title,j.get(id)||auth.unavailableReference)
:workGroupLine(groups.get(id),j,auth,picker)).join('\n\n'):S;
const _7=z?S:auth.dimensionLabel(title,copy.unlimited||copy.any);
const _8=JSON.stringify(clause);
return{patch,current:value=>JSON.stringify(value)===_8,dialog:{
title,body:auth.beforeChange+'\n'+_6+'\n\n'+auth.afterChange+'\n'+_7,
confirmText:picker.confirm,cancelText:picker.cancelSelection
}};
}


function scopeChange(a,clause,key,id,f){
const m=key==='departmentIds';
if(clause.type!=='scope'||(!m&&key!=='workGroupIds')||
clause[m?'sameDepartment':'sameWorkGroup'])return null;
const j=new Map((a.departments||[]).map(item=>[item.id,item.name]));
const groups=new Map(scopeWorkGroups(a).map(item=>[item.id,item]));
const o=clause[key]||[];
const K=o.includes(id);
const group=groups.get(id);
const C= !clause.sameDepartment&&(clause.departmentIds||[]).length;
const T=m?j.has(id):group&&(!C||clause.departmentIds.includes(group.departmentId));
if(!K&& !T)return null;
const l=K?o.filter(value=>value!==id):o.concat(id);
const patch={[key]:l};
const k=clause.sameWorkGroup?[]:clause.workGroupIds||[];
const r=[];
if(m&&l.length){
const _9=k.filter(value=>{
const item=groups.get(value);
if(!item|| !item.departmentId||l.includes(item.departmentId))return true;
r.push(item);
return false;
});
if(r.length)patch.workGroupIds=_9;
}

const _a=m&&k.length&&k.every(value=>groups.has(value)&&groups.get(value).departmentId===id);
if(!r.length&&(!K||(T&&(l.length||_a))))return{patch};
const{auth,copy,picker,relations}=f;
const groupLine=item=>workGroupLine(item,j,auth,picker);
const U=copy.unlimited||copy.any;
const L=r.map(groupLine);
if(r.length){
if(!patch.workGroupIds.length)L.push(auth.afterChange+'\n'+auth.dimensionLabel(copy.workGroup,U));
}else{
const describe=A=>A.length?A.map(value=>m
?auth.dimensionLabel(copy.department,j.get(value)||auth.unavailableReference)
:groupLine(groups.get(value))).join('\n\n'):auth.dimensionLabel(m?copy.department:copy.workGroup,U);
L.push(auth.beforeChange+'\n'+describe(o),auth.afterChange+'\n'+describe(l));
}
return{patch,dialog:{
title:r.length?relations.clearIncompatibleSelection:auth.removeCondition,
body:L.join('\n\n'),
confirmText:r.length?relations.clearIncompatibleSelection:picker.confirm,
cancelText:picker.cancelSelection
}};
}

function ruleIssue(d,copy){
const M=Array.from(d.name.trim()).length;
if(!M||M>80)return{message:M?copy.nameTooLong:copy.nameRequired};
for(const section of['audience','targets']){
for(const[index,clause]of d[section].entries()){
if(clause.type==='people'&& !clause.personIds.length){
return{section,index,message:copy[section+'PeopleRequired']};
}
if(clause.type!=='scope')continue;
const _b=['natureIds','departmentIds','identityCategoryIds','workGroupIds'].some(key=>(clause[key]||[]).length);
const _c=section==='targets'&&['sameNature','sameDepartment','sameIdentity','sameWorkGroup'].some(key=>clause[key]);
if(!_b&& !_c)return{section,index,message:copy.scopeConditionRequired(copy[section+'GroupTitle'](index+1))};
}
}
return null;
}

function directoryPeople(a,s){
const v=a.people||[];
const H=new Map((a.natures||[]).map(row=>[row.id,row.name]));
const f=G.groupLabels(v.flatMap(e=>(e.assignments||[]).map(p=>({
departmentId:p.departmentId,departmentName:p.departmentName,name:p.workGroupName
}))),s);
let i=0;
return v.map(e=> !Array.isArray(e.assignments)?e:{...e,
assignments:e.assignments.map(p=>({...p,workGroupLabel:f[i++],
assignmentNatureLabel:p.assignmentNatureLabel||p.assignmentNatureName||p.natureName||H.get(p.nature)||''
}))
});
}
function peopleOptions(v){
return(v||[]).map(e=>({id:e.personId,personId:e.personId,name:e.name,
assignments:(e.assignments||[]).map(b=>Object.assign({},b,{
assignmentId:b.id||b.assignmentId,department:b.departmentName,identity:b.identityCategoryName,
assignmentNatureLabel:b.assignmentNatureLabel||b.assignmentNatureName||b.natureName||'',
workGroup:b.workGroupName
}))}));
}

function selectedPeopleRows(_d,v,_e,V){
const W=new Map((v||[]).map(e=>[e.personId,e]));
return(_d||[]).filter(id=>W.has(id)).map(id=>{
const e=W.get(id);
return{
personId:id,
name:e.name,
positionNotice:Array.isArray(e.assignments)?'':_e,
positions:(e.assignments||[]).map(b=>({
...(b.assignmentNatureLabel||b.assignmentNatureName||b.natureName
?{assignmentNatureName:b.assignmentNatureLabel||b.assignmentNatureName||b.natureName}:{}),
identityCategory:b.identityCategoryName||'',
department:b.departmentName||'',
workGroup:(V&&V(b))||b.workGroupLabel||b.workGroupName||'',
label:b.identityCategoryName||b.departmentName||b.workGroupName?'':b.assignmentLabel||''
}))
};
});
}

const X=Object.freeze([
{key:'nature',idKey:'assignmentNature',labelKey:'nature',displayKey:'assignmentNatureName'},
{key:'department',idKey:'departmentId',labelKey:'department',displayKey:'departmentName'},
{key:'identity',idKey:'identityCategoryId',labelKey:'identity',displayKey:'identityCategoryName'},
{key:'workGroup',idKey:'workGroupId',labelKey:'workGroup',displayKey:'workGroupName'}
]);

function contactTags(item){
return X.flatMap(c=>{
const id=String(item&&item[c.idKey]||'').trim();
const label=String(item&&((c.key==='workGroup'&&item.workGroupLabel)||item[c.displayKey])||'').trim();
return id&&label?[{key:c.key+':'+id,category:c.key,id,label}]:[];
});
}

function tagGroups(groups,copy,selectedTags=[]){
const k=new Set((Array.isArray(selectedTags)?selectedTags:[]).map(String));
const Y=new Map(X.map(c=>[c.key,{
key:c.key,
label:copy[c.labelKey]||'',
options:[]
}]));
for(const group of groups||[]){
for(const item of group.items||[]){
for(const tag of item.tags||[]){
const c=Y.get(tag.category);
if(c&& !c.options.some(g=>g.key===tag.key)){
c.options.push(tag.category==='workGroup'?{...tag,departmentName:item.departmentName||''}:tag);
}
}
}
}
return Array.from(Y.values()).filter(c=>c.options.length).map(c=>Object.assign({},c,{
options:c.options.sort((_f,_g)=>_f.label.localeCompare(_g.label,'zh-CN'))
.map(g=>Object.assign({},g,{selected:k.has(g.key)})),
selectedCount:c.options.filter(g=>k.has(g.key)).length
}));
}

function availableTagKeys(groups){
return new Set((groups||[]).flatMap(group=>(group.items||[]).flatMap(item=>(item.tags||[]).map(tag=>tag.key))));
}


function tagsForPosition(item,selectedTags){
const k=new Set(selectedTags);
const _h=new Set((item.tags||[]).filter(tag=>k.has(tag.key)).map(tag=>tag.category));
return selectedTags.filter(key=>_h.has(key.split(':',1)[0]));
}

function filterGroups(groups,_i,selectedTags=[]){
const Z=String(_i||'').trim().toLocaleLowerCase();
const k=new Set((Array.isArray(selectedTags)?selectedTags:[]).map(String));
const E=new Map();
k.forEach(key=>{
const c=key.split(':',1)[0];
if(!E.has(c))E.set(c,new Set());
E.get(c).add(key);
});
return(groups||[]).map(group=>Object.assign({},group,{items:group.items.filter(item=>{
const _j=[item.name,item.departmentName,item.assignmentNatureName,item.identityCategoryName,item.workGroupName]
.join(' ').toLocaleLowerCase().includes(Z);
if(!_j&& !String(item.workGroupLabel||'').toLocaleLowerCase().includes(Z))return false;
return Array.from(E.values()).every(B=>(item.tags||[]).some(tag=>B.has(tag.key)));
})}))
.filter(group=>group.items.length);
}
function decorateGroups(groups,w,copy,s){
if(s){
const f=G.groupLabels(groups.flatMap(group=>group.items.map(item=>({
name:item.workGroupName,departmentId:item.departmentId,departmentName:item.departmentName
}))),s);
let i=0;
groups=groups.map(group=>({...group,items:group.items.map(item=>({...item,workGroupLabel:f[i++]}))}));
}
const position=item=>item.hasAssignment===false?copy.noPosition:[item.departmentName,item.identityCategoryName,item.workGroupName].filter(Boolean).join(' · ');
const link=n=>({
key:n.key,label:position({...n,workGroupName:n.workGroupLabel||n.workGroupName}),
assignment:n.hasAssignment===false?null:{
assignmentNatureName:n.assignmentNatureName||'',departmentName:n.departmentName||'',
identityCategoryName:n.identityCategoryName||'',workGroupName:n.workGroupName||'',
workGroupLabel:n.workGroupLabel||n.workGroupName||''
}
});
const index=new Map();
groups.forEach(group=>group.items.forEach(item=>index.set(item.key,item)));
return groups.map(group=>Object.assign({},group,{name:group.hasAssignment===false?copy.noPosition:group.name,items:group.items.map(item=>Object.assign({},item,{
departmentName:item.hasAssignment===false?copy.noPosition:item.departmentName,
positionText:position(item),
basicText:[item.name,position(item)].filter(Boolean).join(' · '),
tags:contactTags(item),
fields:(item.fields||[]).map(h=>Object.assign({},h,{
value:w&&h.type==='date'?w.formatDateTextOnly(h.value)
:w&&h.type==='datetime'?w.formatDateTimeText(h.value):h.value,
phone:h.type==='phone'&& /^\+?[\d ()-]{3,30}$/.test(h.value)?h.value:''})),
related:Array.isArray(item.relatedPositions)?item.relatedPositions.map(link):(item.relatedKeys||[]).filter(key=>index.has(key)).map(key=>link(index.get(key)))
}))}));
}
function decorateContact(_0,w,copy,s,groups=[]){

const x=new Map(groups.flatMap(group=>group.items.map(item=>[item.key,item])));
const N=[_0,...(_0.relatedPositions||[])];
const f=s&&G.groupLabels(N.map(item=>({
departmentName:item.departmentName,name:item.workGroupName
})),s);
const F=N.map(row=>{
const t=x.get(row.key);
return t&&t.departmentName===row.departmentName&&t.identityCategoryName===row.identityCategoryName
&&t.workGroupName===row.workGroupName&&(!row.departmentId||row.departmentId===t.departmentId)
&&(!row.workGroupId||row.workGroupId===t.workGroupId)?t:null;
});
const _k=F.every(Boolean);
const _1=N.map((row,i)=>({...row,
assignmentNatureName:row.assignmentNatureName==null&&i>0&&F[i]?F[i].assignmentNatureName:row.assignmentNatureName,
workGroupLabel:(_k&&F[i].workGroupLabel)||(f&&f[i])||row.workGroupName
}));
const item=decorateGroups([{items:[{..._1[0],relatedPositions:_1.slice(1)}]}],w,copy)[0].items[0];
item.copyText=[item.basicText].concat(item.fields.filter(h=>h.value).map(h=>h.label+'：'+h.value)).join('\n');
return item;
}
function ruleSections(d,a,copy,relations){
const clauseLines=(clause,section)=>{
if(clause.type==='self')return[copy.self];
if(clause.type==='people')return[clause.personIds.length?copy.specifiedPeopleLine(clause.personIds.length,(a.people||[]).filter(e=>clause.personIds.includes(e.personId)).map(e=>e.name).join('、')):section==='audience'?copy.audienceEmpty:copy.targetsEmpty];
const u= !relations?'':clause.sameNature?relations.directorySameNatureSummary:!(clause.natureIds||[]).length?copy.any:clause.natureIds.map(id=>((a.natures||[]).find(item=>item.id===id)||{}).name||copy.unnamed).join('、');
return[relations?copy.scopeFieldLine(relations.nature,u):u].concat([['departmentIds','departments','sameDepartment','department'],['identityCategoryIds','identities','sameIdentity','identity'],['workGroupIds','workGroups','sameWorkGroup','workGroup']]
.filter(([key,options,same])=>clause[same]||(clause[key]||[]).length)
.map(([key,options,same,label])=>copy.scopeFieldLine(copy[label],(clause[same]?copy[same]:(clause[key]||[]).map(id=>{
const g=(a[options]||[]).find(item=>item.id===id);
if(!g)return copy.unnamed;
return g.name;
}).join('、')))));
};
return['audience','targets'].map(key=>({key,title:copy[key],hint:copy[key+'Help'],groups:d[key].map((clause,index)=>({
key:index,title:copy[key+'GroupTitle'](index+1),hint:clause.type==='self'?copy.selfHelp:copy[key+(clause.type==='scope'?'ScopeHelp':'PeopleHelp')],lines:clauseLines(clause,key)
}))})).concat([{key:'fields',title:copy.columns,groups:[{key:'fields',title:'',hint:'',
lines:[d.fieldIds.map(id=>(a.fields.find(h=>h.id===id)||{}).label||copy.unnamed).join('、')||copy.baseOnly]}]}]);
}
function ruleSummary(d,a,copy,relations){
return ruleSections(d,a,copy,relations).map(section=>copy.summarySection(section.title,section.groups.map(group=>group.lines)));
}
module.exports={scopeOptions,scopeChange,relativeScopeChange,groupPicker,groupPickerChange,blankClause,blankRule,payload,editableRule,legacyNatureSelections,ruleIssue,directoryPeople,peopleOptions,selectedPeopleRows,contactTags,tagGroups,availableTagKeys,tagsForPosition,filterGroups,
decorateGroups,decorateContact,ruleSummary,ruleSections};
