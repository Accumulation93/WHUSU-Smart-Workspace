'use strict';
const A=require('../../../../../utils/pickerList');
const{groupLabels,shortGroupName,buildAssignmentLabelSearch}=require('../../../../../utils/workGroupLabels');
const Q=require('../../../../../locales/zh-CN/personnelPicker');

function text(f){
return String(f===undefined||f===null?'':f).trim();
}

function uniqueBy(p,R){
const q=new Set();
return(p||[]).filter(function(item){
const key=R(item);
if(!key||q.has(key))return false;
q.add(key);
return true;
});
}

function assignmentFields(person,assignment){
const c=assignment||{};
const j=c.assignment||{};
return{
personId:text(person.personId||person.person_id||c.personId||c.person_id),
id:text(person.id||person.hrId||c.hrId||c.legacyHrId),
hrId:text(person.hrId||person.id||c.hrId||c.legacyHrId),
name:text(person.name||person.personName||c.name||c.personName),
assignmentId:text(c.assignmentId||c.assignment_id||c.id),
assignmentNature:text(c.assignmentNature||c.assignmentKind||c.natureId||j.assignmentKind),
assignmentNatureLabel:text(c.assignmentNatureLabel||c.assignmentNatureName||c.natureName||j.assignmentNatureLabel||j.assignmentNatureName),
assignmentLabel:text(c.assignmentLabel||c.assignment_label||c._eligibleAssignmentText||c._selectionText||j.assignmentLabel),
departmentId:text(c.departmentId||c.department_id||j.departmentId),
departmentName:text(c.departmentName||c.department_name||c.department||j.departmentName),
identityCategoryId:text(c.identityCategoryId||c.identity_category_id||j.identityCategoryId),
identityCategoryName:text(c.identityCategoryName||c.identity_category_name||c.identityCategory||c.identity||j.identityCategoryName),
workGroupId:text(c.workGroupId||c.work_group_id||j.workGroupId),
workGroupName:text(c.workGroupName||c.work_group_name||c.workGroup||j.workGroupName),
isCurrent:Boolean(c.isCurrent)
};
}

function flattenAssignmentOptions(d){
const I=[];
for(const person of(Array.isArray(d)?d:[])){

const J=person.eligibleAssignments==null?person.assignments:person.eligibleAssignments;
const B=J==null?[person]:A(J);
for(const assignment of B){
if(!assignment)continue;
const r=assignmentFields(person,assignment);
if(!r.assignmentId)continue;
r.selectionKey=r.assignmentId;
I.push(r);
}
}
return uniqueBy(I,function(item){return item.selectionKey;});
}

function normalizePersonOptions(d){
const s=new Map();
for(const person of(Array.isArray(d)?d:[])){
const personId=text(person.personId||person.person_id||person.id||person.hrId);
if(!personId)continue;
if(!s.has(personId))s.set(personId,{
selectionKey:personId,
personId,
id:text(person.id||person.hrId),
hrId:text(person.hrId||person.id),
name:text(person.name||person.personName),
assignmentId:'',
assignmentLabel:'',
departmentId:'',
departmentName:'',
identityCategoryId:'',
identityCategoryName:'',
workGroupId:'',
workGroupName:'',
assignments:[]
});
const t=s.get(personId);
const K=A(person.assignments);
const B=K.length||person.eligibleAssignments==null
?(person.assignments==null?[person]:K)
:A(person.eligibleAssignments);
for(const assignment of B){
if(!assignment)continue;
const g=assignmentFields(person,assignment);

if(assignment===person&& !person.assignmentId&& !person.assignment_id&&
!g.assignmentNature&& !g.assignmentNatureLabel&& !g.assignmentLabel&&
!g.departmentId&& !g.departmentName&& !g.identityCategoryId&&
!g.identityCategoryName&& !g.workGroupId&& !g.workGroupName)continue;
if(g.assignmentId)t.assignments.push(g);
}
}
return Array.from(s.values(),function(item){
item.assignments=uniqueBy(item.assignments,assignment=>assignment.assignmentId);
return item;
});
}

function normalizeOptions(d,C){
const t=C==='person'
?normalizePersonOptions(d)
:flattenAssignmentOptions(d);
retainDistinctGroupNames(t);
return t;
}

function tupleList(item){
return Array.isArray(item.assignments)&&item.assignments.length?item.assignments:[item];
}


const u=new WeakMap();
function retainDistinctGroupNames(d){
const D=[];
for(const item of d){
for(const tuple of tupleList(item))if(tuple.workGroupName)D.push(tuple);
}
const n=groupLabels(D.map(tuple=>({
name:tuple.workGroupName,departmentName:tuple.departmentName,departmentId:tuple.departmentId
})),Q.groupWithDepartment);
D.forEach((tuple,o)=>{
if(n[o]!==shortGroupLabel(tuple))u.set(tuple,n[o]);
});
}

function shortGroupLabel(tuple){
return shortGroupName(tuple.workGroupName,tuple.departmentName);
}

function groupLabel(tuple){
return u.get(tuple)||shortGroupLabel(tuple);
}


function extraRole(label,q){
const v=text(label).split(/\s*·\s*/);
const m=Array.from(q).filter(Boolean).map(f=>f.split(/\s*·\s*/))
.sort((a,b)=>b.length-a.length);
const E=[];
for(let i=0;i<v.length;){
const L=m.find(S=>S.every((T,U)=>T===v[i+U]));
if(L)i+=L.length;
else E.push(v[i++]);
}
return E.length===v.length?label:uniqueBy(E,V=>V).join(' · ');
}

function roleTags(tuple,k,F,G){
const w=[];
const m=new Set([text(k),text(tuple.name)]);
function add(kind,f){
const label=text(f);
if(!label||w.some(tag=>tag.kind===kind&&tag.text===label))return;
w.push({kind,text:label});
m.add(label);
}
add('nature',tuple.assignmentNatureLabel||F);
add('department',tuple.departmentName);
add('workGroup',groupLabel(tuple));
if(u.has(tuple)){
m.add(text(tuple.workGroupName));
m.add(shortGroupLabel(tuple));
}
add('identity',tuple.identityCategoryName);
add('role',extraRole(text(tuple.assignmentLabel),m));
if(!w.some(tag=>tag.kind!=='nature'))add('role',G);
return w;
}

function roleRows(item,F,G){
return tupleList(item).filter(tuple=>tuple.assignmentId).map(function(tuple){
return{key:tuple.assignmentId,tags:roleTags(tuple,item.name,F,G)};
});
}



function uniqueDepartmentId(d,h){
if(!h)return'';
let id='';
for(const item of d||[]){
for(const tuple of tupleList(item)){
if(tuple.departmentName!==h)continue;
if(!tuple.departmentId||(id&&tuple.departmentId!==id))return'';
id=tuple.departmentId;
}
}
return id;
}

function knownGroupDepartment(d,h){
return uniqueDepartmentId(d,h)?h:'';
}


function restoredDepartment(W,d,h){
const id=uniqueDepartmentId(W,h);
if(!id)return h;
let k='';
for(const item of d){
for(const tuple of tupleList(item)){
if(tuple.departmentId!==id)continue;
if(!tuple.departmentName||(k&&k!==tuple.departmentName))return'';
k=tuple.departmentName;
}
}
return uniqueDepartmentId(d,k)===id?k:'';
}

function workGroupOptions(d,X,h){
const M=[{label:X,departmentName:''}];
const H=new Map();
for(const item of d||[]){
for(const tuple of tupleList(item)){
const departmentName=text(tuple.departmentName);
if(h&&departmentName!==h)continue;
const label=groupLabel(tuple);
if(!label)continue;
if(!H.has(departmentName))H.set(departmentName,new Set());
const n=H.get(departmentName);

const x=text(tuple.workGroupId);
const key=x?'id:'+x:'name:'+tuple.workGroupName;
if(n.has(key))continue;
n.add(key);
const row={label,departmentName};
if(x)row.workGroupId=x;
if(label!==tuple.workGroupName)row.originalName=tuple.workGroupName;
M.push(row);
}
}
return M;
}

function tupleMatches(tuple,e){
return(!e.nature||tuple.assignmentNatureLabel===e.nature)
&&(!e.department||tuple.departmentName===e.department)
&&(!e.identity||tuple.identityCategoryName===e.identity)
&&(!e.workGroup||(typeof e.workGroup==='string'
?tuple.workGroupName===e.workGroup||groupLabel(tuple)===e.workGroup
:tuple.departmentName===e.workGroup.departmentName&&
(e.workGroup.workGroupId?tuple.workGroupId===e.workGroup.workGroupId
:!tuple.workGroupId&&tuple.workGroupName===(e.workGroup.originalName||e.workGroup.label))));
}

function filterOptions(d,e){
const y=text(e&&e.keyword).toLowerCase();
const Y=buildAssignmentLabelSearch(y.includes('·')?(d||[]).flatMap(tupleList):[],y);
return(d||[]).filter(function(item){
return tupleList(item).some(function(tuple){
if(!tupleMatches(tuple,e||{}))return false;
if(!y)return true;
return[item.name,Y(tuple),tuple.assignmentNatureLabel,tuple.departmentName,
tuple.identityCategoryName,tuple.workGroupName,u.get(tuple)].join(' ').toLowerCase().indexOf(y)>=0;
});
});
}

function optionNames(d,N,O){
const P=[];
for(const item of(d||[])){
for(const tuple of tupleList(item)){
if(O&&tuple.assignmentNatureLabel!==O)continue;
const f=N==='workGroupName'?groupLabel(tuple):text(tuple[N]);
if(f)P.push(f);
}
}
return uniqueBy(P,function(f){return f;});
}

function selectedKeys(f,C){
return uniqueBy((Array.isArray(f)?f:[]).map(function(item){
if(typeof item==='string')return text(item);
return C==='person'
?text(item.selectionKey||item.personId||item.id||item.hrId)
:text(item.selectionKey||item.assignmentId||item.assignment_id||item.id);
}),function(key){return key;});
}

function toggleSelection(Z,key,_0){
const l=selectedKeys(Z,'assignment');
const z=text(key);
if(!z)return l;
const o=l.indexOf(z);
if(o>=0)l.splice(o,1);
else if(_0)l.push(z);
else l.splice(0,l.length,z);
return l;
}

function selectionSummary(p,_1){
const _2=Array.isArray(p)?p:[];
const _3=_2.map(function(item){
const assignment=text(item.assignmentLabel||item._eligibleAssignmentText||item._assignmentText);
return[text(item.name),assignment].filter(Boolean).join(' · ');
}).filter(Boolean);
return[text(_1),_3.join('；')].filter(Boolean).join(' · ');
}

module.exports={
filterOptions,
normalizeOptions,
optionNames,
roleRows,
roleTags,
knownGroupDepartment,
restoredDepartment,
workGroupOptions,
selectedKeys,
toggleSelection,
selectionSummary
};
