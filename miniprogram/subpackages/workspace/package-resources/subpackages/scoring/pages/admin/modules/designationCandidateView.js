'use strict';

const i=[
'identity_only',
'same_department_identity',
'same_work_group_identity'
];

function filterCandidatesForClause(e,j){
const f=Array.isArray(e)?e:[];
const c=j||{};
const b=c.scopeType||'all_people';
const d=c.granteeDepartmentId||'';
const k=c.granteeIdentityId||'';
const g=c.targetIdentityId||'';
const h=new Set();

if(b==='same_work_group_identity'||b==='same_work_group_all'){
f.forEach(function(a){
if(a.departmentId===d
&&a.identityId===k
&&(!c.granteeNatureIds||c.granteeNatureIds.indexOf(a.assignmentNature)>=0)
&&a.workGroupId){
h.add(a.workGroupId);
}
});
}

return f.filter(function(a){
if(c.natureIds&&c.natureIds.indexOf(a.assignmentNature)<0)return false;
if((g||i.includes(b))
&&a.identityId!==g)return false;
if(b==='all_people'||b==='identity_only')return true;
if(b==='same_department_identity'||b==='same_department_all'){
return a.departmentId===d;
}
if(b==='same_work_group_identity'||b==='same_work_group_all'){
return a.departmentId===d
&&h.has(a.workGroupId);
}
return false;
});
}

module.exports={filterCandidatesForClause};
