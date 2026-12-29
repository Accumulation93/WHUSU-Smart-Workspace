// 由 scripts/sync-shared-modules.js 从唯一源生成，请勿直接修改；修改唯一源后重新运行 node scripts/sync-shared-modules.js --write
'use strict';

// 用 null 表示“不了解”，有效的 0 分与空值必须单独区分。
function scoreReviewValue(answer) {
  if (answer.isUnknown === true) return null;
  const raw = answer.score;
  if (typeof raw !== 'number' && (typeof raw !== 'string' || !raw.trim())) return undefined;
  const score = Number(raw);
  return Number.isFinite(score) ? score : undefined;
}

// 仅供用户手动核对已提交的主观评分。核对失败不能更换页面基准，也不能自动重发。
function reviewScoreRevision(result, payload, questions, baseline) {
  const record = result.existingRecord || {};
  const target = result.target || {};
  const scorer = result.scorer || {};
  const bundle = result.templateBundle || {};
  const revision = Number(record.revisionNumber);
  if (result.status !== 'success' || result.readOnly || bundle.degraded ||
      !record.id || record.id !== payload.existingRecordId ||
      !Number.isSafeInteger(revision) || revision <= payload.existingRecordRevision ||
      !payload.activityId || (result.currentActivity || {}).id !== payload.activityId ||
      !payload.targetId || (target.assignmentId || target.objectId || target.id) !== payload.targetId ||
      !(payload.scorerAssignmentId || payload.scorerId) ||
      (scorer.assignmentId || scorer.id) !== (payload.scorerAssignmentId || payload.scorerId) ||
      !payload.templateConfigSignature || (result.rule || {}).templateConfigSignature !== payload.templateConfigSignature ||
      record.templateConfigSignature !== payload.templateConfigSignature ||
      !Array.isArray(bundle.questions) || !questions.length || bundle.questions.length !== questions.length ||
      !baseline || baseline.length !== questions.length || payload.answers.length !== questions.length) return null;

  const rows = [];
  for (let i = 0; i < questions.length; i++) {
    const question = questions[i];
    const saved = bundle.questions[i];
    const answer = payload.answers[i];
    if (!saved || !saved.id || saved.id !== question.id || saved.templateId !== question.templateId ||
        saved.questionIndex !== (question.questionIndex || question.index) ||
        saved.globalQuestionIndex !== i + 1 || answer.questionIndex !== i + 1 ||
        typeof saved.isUnknown !== 'boolean' || (saved.isUnknown && !question.allowUnknown)) return null;
    const latest = scoreReviewValue(saved);
    const draft = scoreReviewValue(answer);
    if (latest === undefined || draft === undefined || baseline[i] === undefined) return null;
    const keepDraft = draft !== baseline[i] && draft !== latest;
    rows.push({
      latest,
      keepDraft,
      conflict: keepDraft && (latest !== baseline[i] || question.reviewConflict === true)
    });
  }
  const conflict = rows.findIndex(row => row.conflict);
  return { revision, rows, index: conflict >= 0 ? conflict : rows.findIndex(row => row.keepDraft) };
}

const sharedModule = Object.freeze({ scoreReviewValue, reviewScoreRevision });

export { scoreReviewValue, reviewScoreRevision };
export default sharedModule;
