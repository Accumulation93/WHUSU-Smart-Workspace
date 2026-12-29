'use strict';
function presentAuditSubmitter(_0,_1,_2){
const _3=_1||[];
const _4=_3.find(_5=>_5.eventType==='submit')||{};
const _6=_3.some(_5=>_5.eventType==='resubmit');
const[eventName,submissionName]=[_4.operatorName,_0.submitterName]
.map(_7=>typeof _7==='string'&&_7.trim()!==_2?_7.trim():'');
const _8=eventName&&_4.operatorPersonId;
const _9=_0.submittedPersonId||'';
return{
name:eventName||submissionName,
hrId:_8&&_8!==_9?'':_0.submittedBy||'',
personId:_8||_9,
snapshot:_4.operatorContextSnapshot||(!_6&&_0.submittedContextSnapshot)||null
};
}


function presentAuditStep(_0,_a,_1,_b){
const round=Number(_a.round||1);
const _c=['withdrawn','rejected','approved'].includes(_0.status);
let state='future';
if(_a.status==='approved')state='approved';
else if(_a.status==='rejected')state='rejected';
else if(_a.status==='superseded'||_c)state='stopped';
else if(_0.status==='in_progress'&&round===Number(_b||round)
&&_a.status==='pending'&&Number(_a.sortOrder)===Number(_0.currentStepIndex))state='active';
const _d=state==='approved'?'approve':state==='rejected'?'reject':'';
const _5=_d&&(_1||[]).find(_e=>_e.eventType===_d
&&Number(_e.round||1)===round
&&(_e.stepId?_e.stepId===_a.id:Number(_e.stepIndex)===Number(_a.sortOrder)));
const _f=_5&&_5.operatorContextSnapshot||_a.processedContextSnapshot;
let _g=_f;
if(typeof _g==='string'){try{_g=JSON.parse(_g);}catch(_){_g=null;}}
const _h=_5&&_5.operatorName||_g&&_g.name||'';
return{state,actorName:_h,hasActor:Boolean(_h),snapshot:_g||null,
directApproval:!!_g&&_g.directApproval===true,bypassed:!!_g&&_g.bypassedStep===true};
}
function signingStepCurrent(_i,_j){
if(!_i|| !_j|| !_i.submission||_i.submission.status!=='in_progress')return false;
const _k=_j.directApproval===true;
const _l=_k?_i.canDirectApprove===true
&&(_i.directApprovalSteps||[]).some(_e=>_e.stepId===_j.stepId&&_e.actionType!=='pass')
:_i.canApproveCurrentStep===true;
if(!_l)return false;
const _m=Array.isArray(_i.steps)?_i.steps:[];
const round=Math.max(1,..._m.map(_a=>Number(_a.round||1)));
const _a=_m.find(_e=>_e.id===_j.stepId);
const file=(_i.files||[]).find(_e=>_e.id===_j.file.id);
return!!_a&&_a.status==='pending'&&Number(_a.round||1)===round
&&Number(_a.round||1)===Number(_j.round||1)
&&(_k||Number(_a.sortOrder)===Number(_i.submission.currentStepIndex))
&& !!file&&file.fileHash===_j.file.fileHash;
}
function materialsOfAuditDraft(_n){
if(!_n)return[];
return _n.materials.concat(...Object.values(_n.files).map(file=>file.exports||[]))
.sort((_o,_p)=>(_o.layerOrder||0)-(_p.layerOrder||0));
}
function auditMaterialInput(material){
return{fileId:material.fileId,signatureType:material.signatureType,
positionX:material.positionX,positionY:material.positionY,size:material.size||1,
rotation:material.rotation||0,page:material.page||1,
...(material.widthRatio==null?{}:{widthRatio:material.widthRatio}),
...(material.signatureType==='stamp'?{stampId:material.stampId}:{imageData:material.imageData})};
}
function directAuditStampChoices(_q,_r){
return(_q||[]).filter(_s=> !_r||_s.assignmentId===_r)
.flatMap(_s=>(_s.stamps||[]).map(_t=>({..._t,assignmentId:_s.assignmentId,
selectionId:_s.assignmentId+'|'+_t.id,assignmentLabel:_s.label})));
}
function missingAuditMaterial(_u,_v,_w){
if(_u==='pass')return'';
if(!_v.length)return _u;
const _x=new Map();
for(const material of _w){
const _y=_x.get(material.fileId)||{signature:false,stamp:false};
if(material.signatureType==='signature')_y.signature=true;
if(material.signatureType==='stamp')_y.stamp=true;
_x.set(material.fileId,_y);
}
for(const file of _v){
const{signature:signatures,stamp:stamps}=_x.get(file.id)||{};
if(_u==='either'&& !signatures&& !stamps)return'either';
if(_u==='both'&& !signatures&& !stamps)return'both';
if((_u==='sign'||_u==='both')&& !signatures)return'sign';
if((_u==='stamp'||_u==='estamp'||_u==='both')&& !stamps)return'stamp';
}
return'';
}
function isRevisionDraft(_a){
return(_a.round===0||_a.round==='0')&&_a.status==='draft';
}

function groupAuditRounds(_0,_m,_1){
const _z=new Map();
function group(_7){
const round=Math.max(1,Number(_7)||1);
if(!_z.has(round))_z.set(round,{round,steps:[],events:[]});
return _z.get(round);
}
(_m||[]).forEach(_a=>{
if(!isRevisionDraft(_a))group(_a.round).steps.push(_a);
});
(_1||[]).forEach(_5=>group(_5.round).events.push(_5));
if(!_z.size)return[];
const _10=Array.from(_z.values()).sort((a,b)=>a.round-b.round);
_10.forEach((_e,_11)=>{
_e.current=_11===_10.length-1;
const _c=_e.events.filter(_5=>['withdraw','reject'].includes(_5.eventType)).slice(-1)[0];
_e.status=_e.current?_0.status:_c?(_c.eventType==='withdraw'?'withdrawn':'rejected')
:_e.steps.some(_a=>_a.status==='rejected')?'rejected'
:_e.steps.length&&_e.steps.every(_a=>_a.status==='approved')?'approved':'stopped';
_e.expanded=_e.current|| !['withdrawn','rejected','stopped'].includes(_e.status);
});
return _10;
}
module.exports={presentAuditSubmitter,presentAuditStep,signingStepCurrent,groupAuditRounds,isRevisionDraft,
materialsOfAuditDraft,auditMaterialInput,directAuditStampChoices,missingAuditMaterial};
