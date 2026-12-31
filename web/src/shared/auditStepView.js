// 由 scripts/sync-shared-modules.js 从唯一源生成，请勿直接修改；修改唯一源后重新运行 node scripts/sync-shared-modules.js --write
'use strict';

// 临时附件凭据齐全后才允许发起申请。缺少凭据时仍处于上传阶段。
function auditUploadReady(result) {
  return !!result && result.status === 'success'
    && [result.fileId, result.fileToken].every(value => typeof value === 'string' && value.trim());
}

// 首次提交没有可供回读的申请编号。只在已知的业务拒绝下重新开放原表单。
function classifyAuditCreateResult(result) {
  const http = Number(result && result.statusCode);
  if (!result || result.timedOut || http === 408 || http >= 500) return 'unknown';
  if (result.status === 'success') {
    return !(http >= 400) && typeof result.id === 'string' && result.id.trim() ? 'created' : 'unknown';
  }
  const rejected = [
    'invalid_params', 'invalid_request', 'not_found', 'payload_too_large', 'rate_limited',
    'forbidden', 'permission_denied', 'wrong_context', 'context_forbidden', 'assignment_required',
    'assignment_mismatch', 'wrong_assignment', 'org_context_mismatch', 'org_context_required',
    'org_access_denied', 'invalid_role', 'client_upgrade_required', 'unauthorized', 'need_login',
    'auth_failed', 'session_expired'
  ];
  return rejected.includes(result.status) ? 'rejected' : 'unknown';
}

function presentAuditSubmitter(submission, events, unknownName) {
  const records = events || [];
  const firstSubmission = records.find(event => event.eventType === 'submit') || {};
  const resubmitted = records.some(event => event.eventType === 'resubmit');
  const [eventName, submissionName] = [firstSubmission.operatorName, submission.submitterName]
    .map(value => typeof value === 'string' && value.trim() !== unknownName ? value.trim() : '');
  const eventPersonId = eventName && firstSubmission.operatorPersonId;
  const submissionPersonId = submission.submittedPersonId || '';
  return {
    name: eventName || submissionName,
    hrId: eventPersonId && eventPersonId !== submissionPersonId ? '' : submission.submittedBy || '',
    personId: eventPersonId || submissionPersonId,
    snapshot: firstSubmission.operatorContextSnapshot || (!resubmitted && submission.submittedContextSnapshot) || null
  };
}

// 展示只能解释原始事实，不能按序号猜测已完成，不能用候选人替代实际经办人。
function presentAuditStep(submission, step, events, latestRound) {
  const round = Number(step.round || 1);
  const terminal = ['withdrawn', 'rejected', 'approved'].includes(submission.status);
  let state = 'future';
  if (step.status === 'approved') state = 'approved';
  else if (step.status === 'rejected') state = 'rejected';
  else if (step.status === 'superseded' || terminal) state = 'stopped';
  else if (submission.status === 'in_progress' && round === Number(latestRound || round)
    && step.status === 'pending' && Number(step.sortOrder) === Number(submission.currentStepIndex)) state = 'active';
  const eventType = state === 'approved' ? 'approve' : state === 'rejected' ? 'reject' : '';
  const event = eventType && (events || []).find(item => item.eventType === eventType
    && Number(item.round || 1) === round
    && (item.stepId ? item.stepId === step.id : Number(item.stepIndex) === Number(step.sortOrder)));
  const snapshot = event && event.operatorContextSnapshot || step.processedContextSnapshot;
  let context = snapshot;
  if (typeof context === 'string') { try { context = JSON.parse(context); } catch (_) { context = null; } }
  const name = event && event.operatorName || context && context.name || '';
  return { state, actorName: name, hasActor: Boolean(name), snapshot: context || null,
    directApproval: !!context && context.directApproval === true, bypassed: !!context && context.bypassedStep === true };
}
function signingStepCurrent(detail, target) {
  if (!detail || !target || !detail.submission || detail.submission.status !== 'in_progress') return false;
  const direct = target.directApproval === true;
  const allowed = direct ? detail.canDirectApprove === true
    && (detail.directApprovalSteps || []).some(item => item.stepId === target.stepId && item.actionType !== 'pass')
    : detail.canApproveCurrentStep === true;
  if (!allowed) return false;
  const steps = Array.isArray(detail.steps) ? detail.steps : [];
  const round = Math.max(1, ...steps.map(step => Number(step.round || 1)));
  const step = steps.find(item => item.id === target.stepId);
  const file = (detail.files || []).find(item => item.id === target.file.id);
  return !!step && step.status === 'pending' && Number(step.round || 1) === round
    && Number(step.round || 1) === Number(target.round || 1)
    && (direct || Number(step.sortOrder) === Number(detail.submission.currentStepIndex))
    && !!file && file.fileHash === target.file.fileHash;
}
// 写入被拒不等于步骤已处理。只用同一申请的最新详情核对，草稿只能留在原步骤、原附件。
function reviewRejectedDecision(detail, previous) {
  const { submission, steps, files, canApproveCurrentStep } = detail;
  const original = previous.step;
  if (!original || !original.id || !submission || submission.id !== previous.submissionId
    || !Array.isArray(steps) || !Array.isArray(files) || typeof canApproveCurrentStep !== 'boolean'
    || !['in_progress', 'withdrawn', 'approved', 'rejected'].includes(submission.status)) return 'incomplete';
  const matches = steps.filter(step => step.id === original.id);
  const step = matches[0];
  const round = Number(original.round || 1);
  if (matches.length !== 1 || Number(step.round || 1) !== round || step.sortOrder !== original.sortOrder) return 'incomplete';
  const latest = steps.reduce((max, item) => Math.max(max, Number(item.round || 1)), 1);
  if (submission.status === 'in_progress') {
    const current = steps.filter(item => Number(item.round || 1) === latest && item.sortOrder === submission.currentStepIndex);
    if (current.length !== 1 || !current[0].id || current[0].status !== 'pending') return 'incomplete';
  }
  if (latest !== round || submission.status === 'withdrawn' || step.status === 'superseded') return 'changed';
  if (step.status === 'approved' || step.status === 'rejected') {
    return presentAuditStep(submission, step, [], latest).bypassed
      || presentAuditStep(submission, step, detail.events, latest).bypassed ? 'changed' : 'handled';
  }
  if (submission.status !== 'in_progress' || submission.currentStepIndex !== step.sortOrder
    || step.status !== 'pending') return 'incomplete';
  if (!canApproveCurrentStep) return 'denied';
  if (!step.actionType || step.actionType !== original.actionType || files.some(file => !file.id || !file.fileHash)) return 'incomplete';
  return previous.files.length === files.length && files.every((file, index) =>
    file.id === previous.files[index].id && file.fileHash === previous.files[index].fileHash) ? 'editable' : 'replaced';
}

// 下一步仍由本人办理时，已处理提示须标明指的是上一个步骤。
function reviewedStepTitle(previous, current, copy) {
  if (!previous || !current || previous.id === current.id) return '';
  const name = (previous.stepName || '').trim();
  if (name && name !== (current.stepName || '').trim()) return name;
  const order = Number(previous.sortOrder);
  return Number.isInteger(order) && order > 0 ? copy.stepNumber(order) : copy.copy_265568fe85;
}

function materialsOfAuditDraft(draft) {
  if (!draft) return [];
  return draft.materials.concat(...Object.values(draft.files).map(file => file.exports || []))
    .sort((left, right) => (left.layerOrder || 0) - (right.layerOrder || 0));
}
function auditMaterialInput(material) {
  return { fileId: material.fileId, signatureType: material.signatureType,
    positionX: material.positionX, positionY: material.positionY, size: material.size || 1,
    rotation: material.rotation || 0, page: material.page || 1,
    ...(material.widthRatio == null ? {} : { widthRatio: material.widthRatio }),
    ...(material.signatureType === 'stamp' ? { stampId: material.stampId } : { imageData: material.imageData }) };
}
function directAuditStampChoices(sources, assignmentId) {
  return (sources || []).filter(source => !assignmentId || source.assignmentId === assignmentId)
    .flatMap(source => (source.stamps || []).map(stamp => ({ ...stamp, assignmentId: source.assignmentId,
      selectionId: source.assignmentId + '|' + stamp.id, assignmentLabel: source.label })));
}
function missingAuditMaterial(actionType, files, materials) {
  if (actionType === 'pass') return '';
  if (!files.length) return actionType;
  const byFile = new Map();
  for (const material of materials) {
    const facts = byFile.get(material.fileId) || { signature: false, stamp: false };
    if (material.signatureType === 'signature') facts.signature = true;
    if (material.signatureType === 'stamp') facts.stamp = true;
    byFile.set(material.fileId, facts);
  }
  for (const file of files) {
    const { signature: signatures, stamp: stamps } = byFile.get(file.id) || {};
    if (actionType === 'either' && !signatures && !stamps) return 'either';
    if (actionType === 'both' && !signatures && !stamps) return 'both';
    if ((actionType === 'sign' || actionType === 'both') && !signatures) return 'sign';
    if ((actionType === 'stamp' || actionType === 'estamp' || actionType === 'both') && !stamps) return 'stamp';
  }
  return '';
}
function isRevisionDraft(step) {
  return (step.round === 0 || step.round === '0') && step.status === 'draft';
}
// 轮次归属来自记录本身；历史结果不能从当前申请状态反推。
function groupAuditRounds(submission, steps, events) {
  const groups = new Map();
  function group(value) {
    const round = Math.max(1, Number(value) || 1);
    if (!groups.has(round)) groups.set(round, { round, steps: [], events: [] });
    return groups.get(round);
  }
  (steps || []).forEach(step => {
    if (!isRevisionDraft(step)) group(step.round).steps.push(step);
  });
  (events || []).forEach(event => group(event.round).events.push(event));
  if (!groups.size) return [];
  const result = Array.from(groups.values()).sort((a, b) => a.round - b.round);
  result.forEach((item, index) => {
    item.current = index === result.length - 1;
    const terminal = item.events.filter(event => ['withdraw', 'reject'].includes(event.eventType)).slice(-1)[0];
    item.status = item.current ? submission.status : terminal ? (terminal.eventType === 'withdraw' ? 'withdrawn' : 'rejected')
      : item.steps.some(step => step.status === 'rejected') ? 'rejected'
        : item.steps.length && item.steps.every(step => step.status === 'approved') ? 'approved' : 'stopped';
    item.expanded = item.current || !['withdrawn', 'rejected', 'stopped'].includes(item.status);
  });
  return result;
}
const sharedModule = Object.freeze({ auditUploadReady, classifyAuditCreateResult, presentAuditSubmitter, presentAuditStep, signingStepCurrent, reviewRejectedDecision, reviewedStepTitle, groupAuditRounds, isRevisionDraft,
  materialsOfAuditDraft, auditMaterialInput, directAuditStampChoices, missingAuditMaterial });

export { auditUploadReady, classifyAuditCreateResult, presentAuditSubmitter, presentAuditStep, signingStepCurrent, reviewRejectedDecision, reviewedStepTitle, groupAuditRounds, isRevisionDraft, materialsOfAuditDraft, auditMaterialInput, directAuditStampChoices, missingAuditMaterial };
export default sharedModule;
