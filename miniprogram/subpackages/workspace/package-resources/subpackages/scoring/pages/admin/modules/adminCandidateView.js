'use strict';

function safeText(_0){
return String(_0||'').trim();
}

function buildAssignmentLabel(_1){
const _2=_1||{};
const _3=safeText(_2.assignmentLabel);
if(_3)return _3;
return[
safeText(_2.identityCategoryName||_2.identity),
safeText(_2.department),
safeText(_2.workGroup)
].filter(Boolean).join(' · ');
}

function normalizeAssignment(_1,_4){
const _2=_1||{};
const assignmentNature=safeText(_2.assignmentNature||_2.assignmentKind);
const _5=_4&&_4.assignmentNatureDisplayLabels||{};
return{
assignmentId:safeText(_2.assignmentId||_2.id),
assignmentNature,
assignmentNatureLabel:_5[assignmentNature]||assignmentNature,
department:safeText(_2.department),
identityCategoryName:safeText(_2.identityCategoryName||_2.identity),
workGroup:safeText(_2.workGroup),
assignmentLabel:buildAssignmentLabel(_2)
};
}

function buildAdminCandidate(_6,_4){
const _2=_6||{};
return{
id:_2.id,
name:safeText(_2.name),
studentId:safeText(_2.studentId),
assignments:(Array.isArray(_2.assignments)?_2.assignments:[])
.map((_1)=>normalizeAssignment(_1,_4))
.filter((_1)=>_1.assignmentId)
};
}

function candidateMatches(_7,_8,legacyNatureLabels={}){
const _9=safeText(_8).toLowerCase();
if(!_9)return true;
const _a=[_7.name,_7.studentId];
const _b=(_7.assignments||[]).reduce((_c,_1)=>_c.concat([
_1.assignmentNature,
_1.assignmentNatureLabel,
legacyNatureLabels[_1.assignmentNature],
_1.department,
_1.identityCategoryName,
_1.workGroup,
_1.assignmentLabel
]),[]);
return _a.concat(_b).some((_0)=>(
safeText(_0).toLowerCase().indexOf(_9)!== -1
));
}

function filterAdminCandidates(_d,_8,_e,_4){
const max=Math.max(0,Number(_e)||0);
const legacyNatureLabels=_4&&_4.assignmentNatureLabels||{};
const _f=[];
(Array.isArray(_d)?_d:[]).some((_6)=>{
const _7=buildAdminCandidate(_6,_4);
if(candidateMatches(_7,_8,legacyNatureLabels))_f.push(_7);
return max>0&&_f.length>=max;
});
return _f;
}

module.exports={
buildAdminCandidate,
candidateMatches,
filterAdminCandidates
};
