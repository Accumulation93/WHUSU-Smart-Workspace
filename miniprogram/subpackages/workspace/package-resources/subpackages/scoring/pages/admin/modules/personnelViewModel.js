const{roleTags}=require('../../../../../components/personnel-picker/personnelPickerModel');

function safeText(d){
return String(d==null?'':d).trim();
}

function buildAssignmentLabel(b){
const a=b||{};
return[
safeText(a.identityCategoryName||a.identity),
safeText(a.department),
safeText(a.workGroup)
].filter(Boolean).join(' · ');
}

function assignmentDisplay(a,personName){
const h=safeText(a.identityCategoryName||a.identity);
const i=roleTags({
name:a.name,
assignmentNatureLabel:a.assignmentNatureLabel,
departmentName:a.department||a.departmentName,
workGroupName:a.workGroup||a.workGroupName,
identityCategoryName:h,
assignmentLabel:a.assignmentLabel
},personName);
const j=i.find(tag=>tag.kind==='workGroup');
const k=i.find(tag=>tag.kind==='role');
const l=safeText(a.positionName||a.roleName||a.assignmentName)||(k&&k.text)||'';
return{displayWorkGroup:j?j.text:'',extraRole:l===h?'':l};
}

function normalizeAssignments(g,u,enforced=false,personName=''){

const allowed=(c,m)=>c.canEditAssignments===true
&&(m===true||(!enforced&&m===undefined));
return(g||[]).map((c)=>Object.assign({},c,{
canAddAssignment:allowed(c,c.canAddAssignment),
hasAssignments:Array.isArray(c.assignments)&&c.assignments.length>0,
assignments:(c.assignments||[]).map((b)=>Object.assign({},b,assignmentDisplay(b,personName),{
canEdit:allowed(c,b.canEdit),
canDelete:allowed(c,b.canDelete),
assignmentNature:safeText(b.assignmentNature||b.assignmentKind),
identityCategoryId:safeText(b.identityCategoryId||b.identityId),
identityCategoryName:safeText(b.identityCategoryName||b.identity),
assignmentLabel:safeText(b.assignmentLabel)
||buildAssignmentLabel(b)
||safeText(u)
}))
}));
}

function buildProfileComparisonRows(v,w,x,n){
const y=w||{};
const o=x||{};
return(v||[]).filter((e)=>Object.prototype.hasOwnProperty.call(o,e.id))
.map((e)=>{
const p=safeText(y[e.id]);
const q=safeText(o[e.id]);
return{
id:e.id,
label:safeText(e.label),
effectiveValue:p||n,
pendingValue:q||n,
changed:p!==q
};
});
}

function hasBasicIdentityChange(z,A){
const r=z||{};
const s=A||{};
return safeText(r.name)!==safeText(s._name)
||safeText(r.studentId)!==safeText(s._studentId);
}

function decorateCorrectionPreview(B,C){
const d=B||{};
const t=C||{};
const f=t.account||{};
const decorateOrganizations=(g)=>(g||[]).map((c)=>Object.assign({},c,{
membershipStatusText:t[c.membershipStatus]||safeText(c.membershipStatus)
}));
return Object.assign({},d,{
accountStatusText:f[d.accountStatus]||f.unbound||safeText(d.accountStatus),
organizations:decorateOrganizations(d.organizations),
conflictPerson:d.conflictPerson?Object.assign({},d.conflictPerson,{
accountStatusText:f[d.conflictPerson.accountStatus]
||f.unbound
||safeText(d.conflictPerson.accountStatus),
organizations:decorateOrganizations(d.conflictPerson.organizations)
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
