'use strict';

const _0=[
'identity_only',
'same_department_identity',
'same_work_group_identity'
];

function filterCandidatesForClause(_1,_2){
const _3=Array.isArray(_1)?_1:[];
const _4=_2||{};
const _5=_4.scopeType||'all_people';
const _6=_4.granteeDepartmentId||'';
const _7=_4.granteeIdentityId||'';
const _8=_4.targetIdentityId||'';
const _9=new Set();

if(_5==='same_work_group_identity'||_5==='same_work_group_all'){
_3.forEach(function(_a){
if(_a.departmentId===_6
&&_a.identityId===_7
&&(!_4.granteeNatureIds||_4.granteeNatureIds.indexOf(_a.assignmentNature)>=0)
&&_a.workGroupId){
_9.add(_a.workGroupId);
}
});
}

return _3.filter(function(_a){
if(_4.natureIds&&_4.natureIds.indexOf(_a.assignmentNature)<0)return false;
if((_8||_0.includes(_5))
&&_a.identityId!==_8)return false;
if(_5==='all_people'||_5==='identity_only')return true;
if(_5==='same_department_identity'||_5==='same_department_all'){
return _a.departmentId===_6;
}
if(_5==='same_work_group_identity'||_5==='same_work_group_all'){
return _a.departmentId===_6
&&_9.has(_a.workGroupId);
}
return false;
});
}

module.exports={filterCandidatesForClause};
