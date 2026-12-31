'use strict';

function safeText(e){
return String(e||'').trim();
}

function buildAssignmentLabel(b){
const a=b||{};
const i=safeText(a.assignmentLabel);
if(i)return i;
return[
safeText(a.identityCategoryName||a.identity),
safeText(a.department),
safeText(a.workGroup)
].filter(Boolean).join(' · ');
}

function normalizeAssignment(b,c){
const a=b||{};
const assignmentNature=safeText(a.assignmentNature||a.assignmentKind);
const l=c&&c.assignmentNatureDisplayLabels||{};
return{
assignmentId:safeText(a.assignmentId||a.id),
assignmentNature,
assignmentNatureLabel:l[assignmentNature]||assignmentNature,
department:safeText(a.department),
identityCategoryName:safeText(a.identityCategoryName||a.identity),
workGroup:safeText(a.workGroup),
assignmentLabel:buildAssignmentLabel(a)
};
}

function buildAdminCandidate(f,c){
const a=f||{};
return{
id:a.id,
name:safeText(a.name),
studentId:safeText(a.studentId),
assignments:(Array.isArray(a.assignments)?a.assignments:[])
.map((b)=>normalizeAssignment(b,c))
.filter((b)=>b.assignmentId)
};
}

function candidateMatches(d,g,legacyNatureLabels={}){
const j=safeText(g).toLowerCase();
if(!j)return true;
const m=[d.name,d.studentId];
const n=(d.assignments||[]).reduce((o,b)=>o.concat([
b.assignmentNature,
b.assignmentNatureLabel,
legacyNatureLabels[b.assignmentNature],
b.department,
b.identityCategoryName,
b.workGroup,
b.assignmentLabel
]),[]);
return m.concat(n).some((e)=>(
safeText(e).toLowerCase().indexOf(j)!== -1
));
}

function filterAdminCandidates(k,g,p,c){
const max=Math.max(0,Number(p)||0);
const legacyNatureLabels=c&&c.assignmentNatureLabels||{};
const h=[];
(Array.isArray(k)?k:[]).some((f)=>{
const d=buildAdminCandidate(f,c);
if(candidateMatches(d,g,legacyNatureLabels))h.push(d);
return max>0&&h.length>=max;
});
return h;
}

module.exports={
buildAdminCandidate,
candidateMatches,
filterAdminCandidates
};
