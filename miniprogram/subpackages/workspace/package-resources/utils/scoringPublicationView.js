'use strict';

function groupTitle(a,b,d){
const r=a||{};
if(d&&['all_objects','object_groups','specific_objects'].includes(r.scopeType))return({all_objects:d.allObjects,object_groups:d.objectGroups,specific_objects:d.specifiedObjects})[r.scopeType];
return({own_results:b.publicationGroupOwn,
same_department_identity:b.publicationGroupDepartment,same_department_all:b.publicationGroupDepartment,
same_work_group_identity:b.publicationGroupWorkGroup,same_work_group_all:b.publicationGroupWorkGroup,
all_people:b.publicationGroupOrganization})[r.scopeType]||b.publicationGroupUnknown;
}

function groupIdentity(a){
return['same_department_identity','same_work_group_identity'].includes(a.scopeType)
?String(a.targetIdentityName||'').trim():'';
}

function memberView(member){
const o=member.displayFacts||{};
return Object.assign({},member,{department:o.departmentName||'',identity:o.identityCategoryName||'',
workGroup:o.workGroupName||'',grade:o.gradeName||''});
}

const k=16;

function appendResultBatch(y,j){
if(!j.page|| !j.page.offset)return j;
const E=new Map(y.groups.map(a=>[a.clauseId,a.members]));
return Object.assign({},j,{page:Object.assign({},j.page,{stats:y.page.stats}),
groups:j.groups.map(a=>Object.assign({},a,{
members:(E.get(a.clauseId)||[]).concat(a.members)
}))});
}

function resultPage(a,F){
const z=a.members;
const p=Number.isSafeInteger(a.memberCount)?a.memberCount:z.length;
const page=Math.max(0,Math.min(F||0,Math.ceil(p/k)-1));
const l=page*k;
const A=z.slice(l,l+k).map((member,G)=>Object.assign({},member,{rank:l+G+1}));
return Object.assign({},a,{members:A,memberCount:p,page,hasPrevious:page>0,hasNext:l+k<p,
awaitingPage:A.length<Math.min(k,p-l)});
}

function formatAward(H,B){
return H.replace(/\{([a-z]+)\}/g,(I,key)=>Object.prototype.hasOwnProperty.call(B,key)?B[key]:I);
}

function targetIdentityOf(c){
return c.targetIdentityId||c.targetIdentity||'';
}

function targetKey(c){
return c.targetKind==='object'?c.objectId||c.targetObjectId||c.id:c.targetAssignmentId||c.assignmentId;
}

function awardGroups(s,h,b,d){
const t=s.targetKind==='object'&&d;
const f=new Map();
const C=new Map();
const u=new Map();
for(const clause of s.clauses||[]){
const i=targetIdentityOf(clause);
const key=clause.ruleId?JSON.stringify([clause.ruleId,i]):clause.id;
let a=f.get(key);
if(!a){
a={key:clause.id||key,label:t?groupTitle(clause,h.text,d):clause.targetIdentity||h.text.unclassified,clauses:[],members:[],limit:0,exact:false};
f.set(key,a);
const m=u.get(i)||[];
m.push(a);
u.set(i,m);
}
a.clauses.push(clause);
a.limit=Math.max(a.limit,Number(clause.quotaLimit)||0);
a.exact=a.exact||Boolean(clause.requireExactQuota);
if(clause.id)C.set(clause.id,a);
}

for(const member of s.meritList||[]){
const i=member.identityCategoryId||member.identityId||member.identity||'';
const m=u.get(i)||[];
let a=C.get(member.clauseId);
if(!a&& !member.clauseId&&m.length===1)a=m[0];
if(!a){
const key='saved:'+(member.clauseId||i);
a=f.get(key);
if(!a){
a={key,label:t?d.objectAwardList:member.identity||h.text.unclassified,clauses:[],members:[],limit:0,exact:false};
f.set(key,a);
}
}
a.members.push(member);
}

return Array.from(f.values(),a=>({...a,
quota:t?(a.limit?formatAward(a.exact?d.exactObjectQuota:d.maximumObjectQuota,{count:a.limit}):a.clauses.length?d.unlimitedObjects:''):a.limit?(a.exact?h.format.exactQuota(a.limit):h.format.maximumQuota(a.limit)):a.clauses.length?h.text.unlimitedPeople:'',
savedCount:formatAward(b.savedCount,{saved:a.members.length}),
overCount:a.limit&&a.members.length>a.limit?formatAward(b.savedOverCount,{extra:a.members.length-a.limit}):''
}));
}

function awardSummary(f,D,h,d){
return{
savedCount:D.length,
requiredCount:f.length&&f.every(a=>a.exact&&a.limit)
?d?formatAward(d.exactObjectQuota,{count:f.reduce((v,a)=>v+a.limit,0)}):h.format.exactQuota(f.reduce((v,a)=>v+a.limit,0)):'',
departmentCount:new Set(D.map(member=>member.departmentId||member.department).filter(Boolean)).size
};
}

function awardPicker(a,J){
const clauseIds=a.clauses.map(clause=>clause.id);
const i=targetIdentityOf(a.clauses[0]||{});
const q=new Set(a.members.map(targetKey).filter(Boolean));
const options=J.filter(c=>Array.isArray(c.clauseIds)?c.clauseIds.some(id=>clauseIds.includes(id)):targetIdentityOf(c)===i)
.map(c=>c.targetKind==='object'?{...c,id:targetKey(c)}:({...c,assignmentId:c.assignmentId||c.targetAssignmentId||c.id}));
return{clauseIds,options,selected:options.filter(c=>q.has(targetKey(c))
||(!Array.isArray(c.clauseIds)&& !q.size&&a.members.length&&c.isSelected))};
}

function awardSelectionNotice(a,e,b){
if(a.limit&&e>a.limit)return formatAward(b.selectFewer,{extra:e-a.limit});
if(a.exact&&e<a.limit)return formatAward(b.selectMore,{missing:a.limit-e});
return'';
}

function awardSaveNotice(w,a,e,b){
const g=[w.code,w.status];
if(g.includes('quota_mismatch')||g.includes('quota_exceeded')){
const required=Number(w.quotaLimit)||a.limit;
if(!required||e===required)return b.saveRulesChanged;
if(g.includes('quota_exceeded'))return e>required
?formatAward(b.saveOverMaximum,{required,extra:e-required}):b.saveRulesChanged;
return e<required?formatAward(b.saveTooFew,{required,missing:required-e})
:formatAward(b.saveTooMany,{required,extra:e-required});
}
if(g.includes('duplicate_hr')||g.includes('designation_conflict'))return b.saveAlreadyAssigned;
if(['invalid_hr','out_of_scope'].some(n=>g.includes(n)))return b.saveCandidateChanged;
if(['invalid_params','invalid_clause','not_found'].some(n=>g.includes(n)))return b.saveRulesChanged;
if(g.includes('not_published'))return b.savePublicationClosed;
if(['forbidden','no_permission','authorization_forbidden','work_context_required'].some(n=>g.includes(n)))return b.saveNoPermission;
return b.saveFailed;
}

function awardSaveIsUnknown(x){
return!x.status||x.status==='network_failed'||x.statusCode>=500;
}

function awardSavedMatches(a,e){
const q=new Set(a.members.map(targetKey));
return a.members.length===e.length&&e.every(id=>q.has(id));
}

module.exports={groupTitle,groupIdentity,memberView,appendResultBatch,resultPage,
awardGroups,awardSummary,awardPicker,awardSelectionNotice,awardSaveNotice,awardSaveIsUnknown,awardSavedMatches};
