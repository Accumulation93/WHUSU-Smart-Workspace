const{roleTags}=require('../../../../../components/personnel-picker/personnelPickerModel');

function safeText(_0){
return String(_0==null?'':_0).trim();
}

function buildAssignmentLabel(_1){
const _2=_1||{};
return[
safeText(_2.identityCategoryName||_2.identity),
safeText(_2.department),
safeText(_2.workGroup)
].filter(Boolean).join(' · ');
}

function assignmentDisplay(_2,personName){
const _3=safeText(_2.identityCategoryName||_2.identity);
const _4=roleTags({
name:_2.name,
assignmentNatureLabel:_2.assignmentNatureLabel,
departmentName:_2.department||_2.departmentName,
workGroupName:_2.workGroup||_2.workGroupName,
identityCategoryName:_3,
assignmentLabel:_2.assignmentLabel
},personName);
const _5=_4.find(tag=>tag.kind==='workGroup');
const _6=_4.find(tag=>tag.kind==='role');
const _7=safeText(_2.positionName||_2.roleName||_2.assignmentName)||(_6&&_6.text)||'';
return{displayWorkGroup:_5?_5.text:'',extraRole:_7===_3?'':_7};
}

function normalizeAssignments(_8,_9,enforced=false,personName=''){

const allowed=(_a,_b)=>_a.canEditAssignments===true
&&(_b===true||(!enforced&&_b===undefined));
return(_8||[]).map((_a)=>Object.assign({},_a,{
canAddAssignment:allowed(_a,_a.canAddAssignment),
hasAssignments:Array.isArray(_a.assignments)&&_a.assignments.length>0,
assignments:(_a.assignments||[]).map((_1)=>Object.assign({},_1,assignmentDisplay(_1,personName),{
canEdit:allowed(_a,_1.canEdit),
canDelete:allowed(_a,_1.canDelete),
assignmentNature:safeText(_1.assignmentNature||_1.assignmentKind),
identityCategoryId:safeText(_1.identityCategoryId||_1.identityId),
identityCategoryName:safeText(_1.identityCategoryName||_1.identity),
assignmentLabel:safeText(_1.assignmentLabel)
||buildAssignmentLabel(_1)
||safeText(_9)
}))
}));
}

function buildProfileComparisonRows(_c,_d,_e,_f){
const _g=_d||{};
const _h=_e||{};
return(_c||[]).filter((_i)=>Object.prototype.hasOwnProperty.call(_h,_i.id))
.map((_i)=>{
const _j=safeText(_g[_i.id]);
const _k=safeText(_h[_i.id]);
return{
id:_i.id,
label:safeText(_i.label),
effectiveValue:_j||_f,
pendingValue:_k||_f,
changed:_j!==_k
};
});
}

function hasBasicIdentityChange(_l,_m){
const _n=_l||{};
const _o=_m||{};
return safeText(_n.name)!==safeText(_o._name)
||safeText(_n.studentId)!==safeText(_o._studentId);
}

function decorateCorrectionPreview(_p,_q){
const _0=_p||{};
const _r=_q||{};
const _s=_r.account||{};
const decorateOrganizations=(_8)=>(_8||[]).map((_a)=>Object.assign({},_a,{
membershipStatusText:_r[_a.membershipStatus]||safeText(_a.membershipStatus)
}));
return Object.assign({},_0,{
accountStatusText:_s[_0.accountStatus]||_s.unbound||safeText(_0.accountStatus),
organizations:decorateOrganizations(_0.organizations),
conflictPerson:_0.conflictPerson?Object.assign({},_0.conflictPerson,{
accountStatusText:_s[_0.conflictPerson.accountStatus]
||_s.unbound
||safeText(_0.conflictPerson.accountStatus),
organizations:decorateOrganizations(_0.conflictPerson.organizations)
}):null
});
}

module.exports={
buildAssignmentLabel,
normalizeAssignments,
buildProfileComparisonRows,
hasBasicIdentityChange,
decorateCorrectionPreview
};
