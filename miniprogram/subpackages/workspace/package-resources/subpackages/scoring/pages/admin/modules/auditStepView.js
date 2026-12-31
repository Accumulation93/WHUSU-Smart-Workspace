'use strict';


function auditUploadReady(e){
return!!e&&e.status==='success'
&&[e.fileId,e.fileToken].every(k=>typeof k==='string'&&k.trim());
}


function classifyAuditCreateResult(e){
const v=Number(e&&e.statusCode);
if(!e||e.timedOut||v===408||v>=500)return'unknown';
if(e.status==='success'){
return!(v>=400)&&typeof e.id==='string'&&e.id.trim()?'created':'unknown';
}
const K=[
'invalid_params','invalid_request','not_found','payload_too_large','rate_limited',
'forbidden','permission_denied','wrong_context','context_forbidden','assignment_required',
'assignment_mismatch','wrong_assignment','org_context_mismatch','org_context_required',
'org_access_denied','invalid_role','client_upgrade_required','unauthorized','need_login',
'auth_failed','session_expired'
];
return K.includes(e.status)?'rejected':'unknown';
}

function presentAuditSubmitter(submission,q,L){
const C=q||[];
const w=C.find(f=>f.eventType==='submit')||{};
const M=C.some(f=>f.eventType==='resubmit');
const[eventName,submissionName]=[w.operatorName,submission.submitterName]
.map(k=>typeof k==='string'&&k.trim()!==L?k.trim():'');
const x=eventName&&w.operatorPersonId;
const D=submission.submittedPersonId||'';
return{
name:eventName||submissionName,
hrId:x&&x!==D?'':submission.submittedBy||'',
personId:x||D,
snapshot:w.operatorContextSnapshot||(!M&&submission.submittedContextSnapshot)||null
};
}


function presentAuditStep(submission,c,q,N){
const round=Number(c.round||1);
const s=['withdrawn','rejected','approved'].includes(submission.status);
let state='future';
if(c.status==='approved')state='approved';
else if(c.status==='rejected')state='rejected';
else if(c.status==='superseded'||s)state='stopped';
else if(submission.status==='in_progress'&&round===Number(N||round)
&&c.status==='pending'&&Number(c.sortOrder)===Number(submission.currentStepIndex))state='active';
const E=state==='approved'?'approve':state==='rejected'?'reject':'';
const f=E&&(q||[]).find(d=>d.eventType===E
&&Number(d.round||1)===round
&&(d.stepId?d.stepId===c.id:Number(d.stepIndex)===Number(c.sortOrder)));
const O=f&&f.operatorContextSnapshot||c.processedContextSnapshot;
let h=O;
if(typeof h==='string'){try{h=JSON.parse(h);}catch(_){h=null;}}
const n=f&&f.operatorName||h&&h.name||'';
return{state,actorName:n,hasActor:Boolean(n),snapshot:h||null,
directApproval:!!h&&h.directApproval===true,bypassed:!!h&&h.bypassedStep===true};
}
function signingStepCurrent(g,l){
if(!g|| !l|| !g.submission||g.submission.status!=='in_progress')return false;
const F=l.directApproval===true;
const P=F?g.canDirectApprove===true
&&(g.directApprovalSteps||[]).some(d=>d.stepId===l.stepId&&d.actionType!=='pass')
:g.canApproveCurrentStep===true;
if(!P)return false;
const steps=Array.isArray(g.steps)?g.steps:[];
const round=Math.max(1,...steps.map(c=>Number(c.round||1)));
const c=steps.find(d=>d.id===l.stepId);
const file=(g.files||[]).find(d=>d.id===l.file.id);
return!!c&&c.status==='pending'&&Number(c.round||1)===round
&&Number(c.round||1)===Number(l.round||1)
&&(F||Number(c.sortOrder)===Number(g.submission.currentStepIndex))
&& !!file&&file.fileHash===l.file.fileHash;
}

function reviewRejectedDecision(g,i){
const{submission,steps,files,canApproveCurrentStep}=g;
const o=i.step;
if(!o|| !o.id|| !submission||submission.id!==i.submissionId
|| !Array.isArray(steps)|| !Array.isArray(files)||typeof canApproveCurrentStep!=='boolean'
|| !['in_progress','withdrawn','approved','rejected'].includes(submission.status))return'incomplete';
const G=steps.filter(c=>c.id===o.id);
const c=G[0];
const round=Number(o.round||1);
if(G.length!==1||Number(c.round||1)!==round||c.sortOrder!==o.sortOrder)return'incomplete';
const t=steps.reduce((max,d)=>Math.max(max,Number(d.round||1)),1);
if(submission.status==='in_progress'){
const m=steps.filter(d=>Number(d.round||1)===t&&d.sortOrder===submission.currentStepIndex);
if(m.length!==1|| !m[0].id||m[0].status!=='pending')return'incomplete';
}
if(t!==round||submission.status==='withdrawn'||c.status==='superseded')return'changed';
if(c.status==='approved'||c.status==='rejected'){
return presentAuditStep(submission,c,[],t).bypassed
||presentAuditStep(submission,c,g.events,t).bypassed?'changed':'handled';
}
if(submission.status!=='in_progress'||submission.currentStepIndex!==c.sortOrder
||c.status!=='pending')return'incomplete';
if(!canApproveCurrentStep)return'denied';
if(!c.actionType||c.actionType!==o.actionType||files.some(file=> !file.id|| !file.fileHash))return'incomplete';
return i.files.length===files.length&&files.every((file,u)=>
file.id===i.files[u].id&&file.fileHash===i.files[u].fileHash)?'editable':'replaced';
}


function reviewedStepTitle(i,m,H){
if(!i|| !m||i.id===m.id)return'';
const n=(i.stepName||'').trim();
if(n&&n!==(m.stepName||'').trim())return n;
const y=Number(i.sortOrder);
return Number.isInteger(y)&&y>0?H.stepNumber(y):H.copy_265568fe85;
}

function materialsOfAuditDraft(z){
if(!z)return[];
return z.materials.concat(...Object.values(z.files).map(file=>file.exports||[]))
.sort((Q,R)=>(Q.layerOrder||0)-(R.layerOrder||0));
}
function auditMaterialInput(material){
return{fileId:material.fileId,signatureType:material.signatureType,
positionX:material.positionX,positionY:material.positionY,size:material.size||1,
rotation:material.rotation||0,page:material.page||1,
...(material.widthRatio==null?{}:{widthRatio:material.widthRatio}),
...(material.signatureType==='stamp'?{stampId:material.stampId}:{imageData:material.imageData})};
}
function directAuditStampChoices(S,I){
return(S||[]).filter(p=> !I||p.assignmentId===I)
.flatMap(p=>(p.stamps||[]).map(J=>({...J,assignmentId:p.assignmentId,
selectionId:p.assignmentId+'|'+J.id,assignmentLabel:p.label})));
}
function missingAuditMaterial(j,files,T){
if(j==='pass')return'';
if(!files.length)return j;
const A=new Map();
for(const material of T){
const B=A.get(material.fileId)||{signature:false,stamp:false};
if(material.signatureType==='signature')B.signature=true;
if(material.signatureType==='stamp')B.stamp=true;
A.set(material.fileId,B);
}
for(const file of files){
const{signature:signatures,stamp:stamps}=A.get(file.id)||{};
if(j==='either'&& !signatures&& !stamps)return'either';
if(j==='both'&& !signatures&& !stamps)return'both';
if((j==='sign'||j==='both')&& !signatures)return'sign';
if((j==='stamp'||j==='estamp'||j==='both')&& !stamps)return'stamp';
}
return'';
}
function isRevisionDraft(c){
return(c.round===0||c.round==='0')&&c.status==='draft';
}

function groupAuditRounds(submission,steps,q){
const r=new Map();
function group(k){
const round=Math.max(1,Number(k)||1);
if(!r.has(round))r.set(round,{round,steps:[],events:[]});
return r.get(round);
}
(steps||[]).forEach(c=>{
if(!isRevisionDraft(c))group(c.round).steps.push(c);
});
(q||[]).forEach(f=>group(f.round).events.push(f));
if(!r.size)return[];
const e=Array.from(r.values()).sort((a,b)=>a.round-b.round);
e.forEach((d,u)=>{
d.current=u===e.length-1;
const s=d.events.filter(f=>['withdraw','reject'].includes(f.eventType)).slice(-1)[0];
d.status=d.current?submission.status:s?(s.eventType==='withdraw'?'withdrawn':'rejected')
:d.steps.some(c=>c.status==='rejected')?'rejected'
:d.steps.length&&d.steps.every(c=>c.status==='approved')?'approved':'stopped';
d.expanded=d.current|| !['withdrawn','rejected','stopped'].includes(d.status);
});
return e;
}
module.exports={auditUploadReady,classifyAuditCreateResult,presentAuditSubmitter,presentAuditStep,signingStepCurrent,reviewRejectedDecision,reviewedStepTitle,groupAuditRounds,isRevisionDraft,
materialsOfAuditDraft,auditMaterialInput,directAuditStampChoices,missingAuditMaterial};
