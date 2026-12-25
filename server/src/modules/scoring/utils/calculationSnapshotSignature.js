'use strict';

const crypto = require('crypto');

function projectParticipant(item) {
  const source = item || {};
  return {
    participantId: source.participantId,
    subjectKey: source.subjectKey,
    personId: source.personId,
    assignmentId: source.assignmentId
  };
}

function projectQuestion(item, signatureVersion) {
  const source = item || {};
  const projected = {
    id: source.id,
    questionIndex: source.questionIndex,
    globalQuestionIndex: source.globalQuestionIndex,
    question: source.question,
    scoreLabel: source.scoreLabel,
    minValue: source.minValue,
    startValue: source.startValue,
    maxValue: source.maxValue,
    stepValue: source.stepValue
  };
  if (Number(signatureVersion) >= 5) {
    projected.weight = source.weight;
    projected.allowUnknown = source.allowUnknown;
  }
  if (Number(signatureVersion) >= 6) projected.scoreOptions = source.scoreOptions;
  return projected;
}

function projectTemplate(item, signatureVersion) {
  const source = item || {};
  const projected = {
    templateId: source.templateId,
    templateName: source.templateName,
    weight: source.weight,
    sortOrder: source.sortOrder,
    calculationMethod: source.calculationMethod,
    trimHighCount: source.trimHighCount,
    trimLowCount: source.trimLowCount,
    questions: (source.questions || []).map(question => projectQuestion(question, signatureVersion))
  };
  if (Number(signatureVersion) >= 5) projected.unknownRatioRules = source.unknownRatioRules;
  return projected;
}

function projectCriteria(criteria) {
  if (!criteria) return null;
  // MySQL JSON 的字段顺序可能变化，摘要中的四个维度始终按固定顺序投影。
  return {
    departmentIds: criteria.departmentIds,
    workGroupIds: criteria.workGroupIds,
    identityIds: criteria.identityIds,
    natureIds: criteria.natureIds
  };
}

function projectCalculationPolicy(source, signatureVersion) {
  const snapshot = source || {};
  const rule = snapshot.rule || {};
  const clause = snapshot.clause || {};
  const projected = {
    rule: {
      id: rule.id,
      scorerDepartmentId: rule.scorerDepartmentId,
      scorerIdentityCategoryId: rule.scorerIdentityCategoryId,
      allowSelfAssessment: rule.allowSelfAssessment
    },
    clause: {
      id: clause.id,
      scopeType: clause.scopeType,
      targetIdentityCategoryId: clause.targetIdentityCategoryId,
      requireAllComplete: clause.requireAllComplete,
      requiredTargets: (clause.requiredTargets || []).map(projectParticipant)
    },
    templates: (snapshot.templates || []).map(template => projectTemplate(template, signatureVersion))
  };
  if (Number(signatureVersion || snapshot.version) >= 3) {
    projected.rule.natureIds = rule.natureIds === null ? null : rule.natureIds;
    projected.clause.natureIds = clause.natureIds === null ? null : clause.natureIds;
  }
  if (Number(signatureVersion || snapshot.version) === 4
    || Number(signatureVersion || snapshot.version) >= 5) {
    projected.rule.scorerSelection = rule.scorerSelection;
    projected.rule.scorerAssignmentIds = rule.scorerAssignmentIds;
    projected.clause.objectIds = clause.objectIds;
    projected.clause.groupNames = clause.groupNames;
  }
  if (Number(signatureVersion || snapshot.version) >= 7) {
    projected.rule.unknownRatioPolicies = (rule.unknownRatioPolicies || []).map(policy => ({
      policyId: policy.policyId,
      scopeType: policy.scopeType,
      clauseId: policy.clauseId,
      templateIds: policy.templateIds,
      maxPercent: policy.maxPercent
    }));
  }
  if (Number(signatureVersion || snapshot.version) >= 8) {
    projected.rule.scorerCriteria = projectCriteria(rule.scorerCriteria);
    projected.clause.targetCriteria = projectCriteria(clause.targetCriteria);
    projected.clause.targetAssignmentIds = clause.targetAssignmentIds;
  }
  return projected;
}

function calculationPolicyDigest(source, signatureVersion) {
  return crypto.createHash('sha256')
    .update(JSON.stringify(projectCalculationPolicy(source, signatureVersion)))
    .digest('hex');
}

function buildCalculationPolicySignature(source, signatureVersion = 2) {
  const version = [1, 3, 4, 5, 6, 7, 8].includes(Number(signatureVersion))
    ? Number(signatureVersion)
    : 2;
  return 'v' + version + ':' + calculationPolicyDigest(source, version);
}

function validateCalculationPolicySignature(source, signature) {
  const value = String(signature || '').trim();
  const match = /^v(1|2|3|4|5|6|7|8):([0-9a-f]{64})$/.exec(value);
  return Boolean(match && match[2] === calculationPolicyDigest(source, Number(match[1])));
}

module.exports = {
  projectCalculationPolicy,
  calculationPolicyDigest,
  buildCalculationPolicySignature,
  validateCalculationPolicySignature
};
