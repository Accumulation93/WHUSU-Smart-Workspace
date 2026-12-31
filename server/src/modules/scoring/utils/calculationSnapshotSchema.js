'use strict';

const { buildCalculationPolicySignature } = require('./calculationSnapshotSignature');
const natureRulePolicy = require('../../../core/services/natureRulePolicy');
const scoreOptionsTool = require('./scoringScoreOptions');
const participantScope = require('./participantScope');

const CALCULATION_SNAPSHOT_VERSION = 2;
const NATURE_CALCULATION_SNAPSHOT_VERSION = 3;
const LEGACY_CALCULATION_SNAPSHOT_VERSION = 1;
const QUESTION_WEIGHT_CALCULATION_SNAPSHOT_VERSION = 5;
const SCORE_OPTIONS_CALCULATION_SNAPSHOT_VERSION = 6;
const UNKNOWN_RATIO_POLICY_CALCULATION_SNAPSHOT_VERSION = 7;
const CRITERIA_CALCULATION_SNAPSHOT_VERSION = 8;

function text(value) {
  return value === null || value === undefined ? '' : String(value).trim();
}

function number(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function integer(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isInteger(parsed) ? parsed : fallback;
}

function bool(value) {
  return value === true || value === 1 || value === '1';
}

function canonicalParticipantEvidence(source) {
  const item = source || {};
  return {
    participantId: text(item.participantId),
    subjectKey: text(item.subjectKey),
    personId: text(item.personId),
    assignmentId: text(item.assignmentId)
  };
}

function canonicalAssignmentContext(source) {
  const item = source || {};
  return {
    contextId: text(item.contextId),
    organizationId: text(item.organizationId),
    organizationName: text(item.organizationName),
    membershipId: text(item.membershipId),
    personId: text(item.personId),
    legacyHrId: text(item.legacyHrId),
    name: text(item.name),
    studentId: text(item.studentId),
    assignmentId: text(item.assignmentId),
    assignmentNature: text(item.assignmentNature),
    assignmentLabel: text(item.assignmentLabel),
    departmentId: text(item.departmentId),
    department: text(item.department),
    identityCategoryId: text(item.identityCategoryId),
    identityCategory: text(item.identityCategory),
    workGroupId: text(item.workGroupId),
    workGroup: text(item.workGroup)
  };
}

function canonicalParticipant(source) {
  const item = source || {};
  return Object.assign(canonicalParticipantEvidence(item), {
    context: canonicalAssignmentContext(item.context)
  });
}

function canonicalQuestion(source, fallbackIndex, version) {
  const item = source || {};
  const questionIndex = integer(item.questionIndex, fallbackIndex);
  const canonical = {
    id: text(item.id),
    questionIndex,
    globalQuestionIndex: integer(item.globalQuestionIndex, questionIndex),
    question: text(item.question),
    scoreLabel: text(item.scoreLabel),
    minValue: number(item.minValue),
    startValue: number(item.startValue),
    maxValue: number(item.maxValue),
    stepValue: number(item.stepValue, 1)
  };
  if (Number(version) >= QUESTION_WEIGHT_CALCULATION_SNAPSHOT_VERSION) {
    canonical.weight = number(item.weight, 1);
    canonical.allowUnknown = bool(item.allowUnknown);
  }
  if (Number(version) >= SCORE_OPTIONS_CALCULATION_SNAPSHOT_VERSION) {
    canonical.scoreOptions = scoreOptionsTool.storedScoreOptions(item.scoreOptions);
  }
  return canonical;
}

function canonicalTemplate(source, fallbackSortOrder, version) {
  const item = source || {};
  const canonical = {
    templateId: text(item.templateId),
    templateName: text(item.templateName),
    weight: number(item.weight, 1),
    sortOrder: integer(item.sortOrder, fallbackSortOrder),
    calculationMethod: text(item.calculationMethod) || 'weighted_average',
    trimHighCount: integer(item.trimHighCount),
    trimLowCount: integer(item.trimLowCount),
    questions: (Array.isArray(item.questions) ? item.questions : [])
      .map((question, index) => canonicalQuestion(question, index + 1, version))
  };
  if (Number(version) >= QUESTION_WEIGHT_CALCULATION_SNAPSHOT_VERSION) {
    const scopeOrder = { record: 1, scorer_category: 2, all_scorers: 3, clause_all: 4, clause_templates: 5, scorer_total: 6 };
    canonical.unknownRatioRules = Number(version) >= UNKNOWN_RATIO_POLICY_CALCULATION_SNAPSHOT_VERSION
      ? []
      : (Array.isArray(item.unknownRatioRules) ? item.unknownRatioRules : [])
        .map(rule => ({
          scopeType: text(rule && rule.scopeType),
          maxPercent: number(rule && rule.maxPercent)
        }))
        .sort((left, right) => (scopeOrder[left.scopeType] || 99) - (scopeOrder[right.scopeType] || 99)
          || left.scopeType.localeCompare(right.scopeType));
  }
  return canonical;
}

function canonicalTarget(target) {
  if (target?.context?.targetKind !== 'object') return canonicalParticipant(target);
  const context = target.context;
  return {
    ...canonicalParticipantEvidence(target),
    assignmentId: '',
    targetKind: 'object',
    objectId: text(context.objectId),
    context: {
      targetKind: 'object', objectId: text(context.objectId), name: text(context.name),
      description: text(context.description), groupName: text(context.groupName),
      sourceType: text(context.sourceType) || 'custom', sourceId: text(context.sourceId)
    }
  };
}

function canonicalRecordFields(snapshot) {
  return {
    version: CALCULATION_SNAPSHOT_VERSION,
    capturedAt: text(snapshot.capturedAt),
    activityId: text(snapshot.activityId),
    participantGranularity: 'assignment',
    templateConfigSignature: text(snapshot.templateConfigSignature),
    calculationPolicySignature: '',
    scorer: canonicalParticipant(snapshot.scorer),
    target: canonicalTarget(snapshot.target)
  };
}

function canonicalizeCalculationSnapshot(source) {
  const snapshot = source || {};
  const rule = snapshot.rule || {};
  const clause = snapshot.clause || {};
  // 旧规则在读取时也可能带有换算后的条件，仅由实际匹配方式决定是否升级。
  const useCriteria = rule.scorerSelection === 'criteria'
    || clause.scopeType === 'criteria' || clause.scopeType === 'assignments';
  const sourceVersion = useCriteria ? CRITERIA_CALCULATION_SNAPSHOT_VERSION
    : Number(snapshot.version) || CALCULATION_SNAPSHOT_VERSION;
  const canonical = {
    ...canonicalRecordFields(snapshot),
    rule: {
      id: text(rule.id),
      scorerDepartmentId: text(rule.scorerDepartmentId),
      scorerIdentityCategoryId: text(rule.scorerIdentityCategoryId),
      allowSelfAssessment: bool(rule.allowSelfAssessment)
    },
    clause: {
      id: text(clause.id),
      scopeType: text(clause.scopeType),
      targetIdentityCategoryId: text(clause.targetIdentityCategoryId),
      requireAllComplete: bool(clause.requireAllComplete),
      requiredTargets: (Array.isArray(clause.requiredTargets) ? clause.requiredTargets : [])
        .map(canonicalParticipantEvidence)
    },
    templates: []
  };
  if (snapshot.target?.context?.targetKind === 'object' || Number(snapshot.version) === 4 || Number(snapshot.version) === NATURE_CALCULATION_SNAPSHOT_VERSION
    || rule.natureIds != null || clause.natureIds != null) {
    canonical.version = NATURE_CALCULATION_SNAPSHOT_VERSION;
    canonical.rule.natureIds = natureRulePolicy.normalize(rule.natureIds);
    canonical.clause.natureIds = natureRulePolicy.normalize(clause.natureIds);
  }
  if (Number(snapshot.version) === 4
    || sourceVersion >= QUESTION_WEIGHT_CALCULATION_SNAPSHOT_VERSION
    || snapshot.target?.context?.targetKind === 'object') {
    canonical.version = 4;
    canonical.rule.scorerSelection = rule.scorerSelection || 'conditions';
    canonical.rule.scorerAssignmentIds = Array.isArray(rule.scorerAssignmentIds) ? rule.scorerAssignmentIds.map(text) : [];
    canonical.clause.objectIds = Array.isArray(clause.objectIds) ? clause.objectIds.map(text) : [];
    canonical.clause.groupNames = Array.isArray(clause.groupNames) ? clause.groupNames.map(text) : [];
  }
  if (sourceVersion === CRITERIA_CALCULATION_SNAPSHOT_VERSION) {
    canonical.version = CRITERIA_CALCULATION_SNAPSHOT_VERSION;
    canonical.rule.scorerCriteria = rule.scorerSelection === 'criteria'
      ? participantScope.normalize(rule.scorerCriteria) : null;
    canonical.rule.scorerAssignmentIds = rule.scorerSelection === 'assignments'
      ? participantScope.ids(rule.scorerAssignmentIds) : [];
    canonical.clause.targetCriteria = clause.scopeType === 'criteria'
      ? participantScope.normalize(clause.targetCriteria, true) : null;
    canonical.clause.targetAssignmentIds = clause.scopeType === 'assignments'
      ? participantScope.ids(clause.targetAssignmentIds) : [];
  } else if (sourceVersion === QUESTION_WEIGHT_CALCULATION_SNAPSHOT_VERSION) {
    canonical.version = QUESTION_WEIGHT_CALCULATION_SNAPSHOT_VERSION;
  } else if (sourceVersion === SCORE_OPTIONS_CALCULATION_SNAPSHOT_VERSION) {
    canonical.version = SCORE_OPTIONS_CALCULATION_SNAPSHOT_VERSION;
  } else if (sourceVersion >= UNKNOWN_RATIO_POLICY_CALCULATION_SNAPSHOT_VERSION) {
    canonical.version = UNKNOWN_RATIO_POLICY_CALCULATION_SNAPSHOT_VERSION;
  }
  if (canonical.version >= UNKNOWN_RATIO_POLICY_CALCULATION_SNAPSHOT_VERSION) {
    const scopeOrder = { clause_all: 1, clause_templates: 2, scorer_total: 3, scorer_activity_total: 4 };
    canonical.rule.unknownRatioPolicies = (Array.isArray(rule.unknownRatioPolicies) ? rule.unknownRatioPolicies : [])
      .map(item => ({
        policyId: text(item && item.policyId),
        scopeType: text(item && item.scopeType),
        clauseId: text(item && item.clauseId),
        templateIds: [...new Set((Array.isArray(item && item.templateIds) ? item.templateIds : [])
          .map(text).filter(Boolean))].sort(),
        maxPercent: number(item && item.maxPercent)
      }))
      .sort((left, right) => (scopeOrder[left.scopeType] || 99) - (scopeOrder[right.scopeType] || 99)
        || left.clauseId.localeCompare(right.clauseId)
        || left.policyId.localeCompare(right.policyId));
  }
  canonical.templates = (Array.isArray(snapshot.templates) ? snapshot.templates : [])
    .map((template, index) => canonicalTemplate(template, index + 1, canonical.version));
  canonical.calculationPolicySignature = buildCalculationPolicySignature(canonical, canonical.version);
  return canonical;
}

function stableJson(value) {
  if (Array.isArray(value)) return '[' + value.map(stableJson).join(',') + ']';
  if (value && typeof value === 'object') {
    return '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + stableJson(value[key])).join(',') + '}';
  }
  return JSON.stringify(value);
}

function sameCanonicalValue(value, canonical) {
  if (value === canonical) return true;
  if (!value || !canonical || typeof value !== 'object' || typeof canonical !== 'object') return false;
  if (Array.isArray(canonical)) {
    return Array.isArray(value) && value.length === canonical.length
      && canonical.every((item, index) => sameCanonicalValue(value[index], item));
  }
  if (Array.isArray(value)) return false;
  const keys = Object.keys(canonical);
  return Object.keys(value).length === keys.length
    && keys.every(key => Object.hasOwn(value, key) && sameCanonicalValue(value[key], canonical[key]));
}

function isCanonicalCalculationSnapshot(snapshot, verifiedPolicies) {
  try {
    const version = Number(snapshot?.version);
    if (version < CALCULATION_SNAPSHOT_VERSION || !isSupportedCalculationSnapshotVersion(version)) return false;
    // 同批答卷只复用已逐字段核实的规则、条款和模板。签名只用于查找，命中后仍比较整份记录。
    const previous = verifiedPolicies?.get(snapshot.calculationPolicySignature);
    if (previous && previous.objectTarget === (snapshot.target?.context?.targetKind === 'object')) {
      return sameCanonicalValue(snapshot, {
        ...canonicalRecordFields(snapshot),
        ...previous.policy
      });
    }
    const canonical = canonicalizeCalculationSnapshot(snapshot);
    if (!sameCanonicalValue(snapshot, canonical)) return false;
    if (verifiedPolicies) {
      const { version, calculationPolicySignature, rule, clause, templates } = canonical;
      if (verifiedPolicies.size >= 32) verifiedPolicies.delete(verifiedPolicies.keys().next().value);
      verifiedPolicies.set(calculationPolicySignature, {
        objectTarget: canonical.target.targetKind === 'object',
        policy: { version, calculationPolicySignature, rule, clause, templates }
      });
    }
    return true;
  } catch (_) {
    return false;
  }
}

function isSupportedCalculationSnapshotVersion(value) {
  const version = Number(value);
  return version === 4 || version === LEGACY_CALCULATION_SNAPSHOT_VERSION || version === CALCULATION_SNAPSHOT_VERSION
    || version === NATURE_CALCULATION_SNAPSHOT_VERSION
    || version === QUESTION_WEIGHT_CALCULATION_SNAPSHOT_VERSION
    || version === SCORE_OPTIONS_CALCULATION_SNAPSHOT_VERSION
    || version === UNKNOWN_RATIO_POLICY_CALCULATION_SNAPSHOT_VERSION
    || version === CRITERIA_CALCULATION_SNAPSHOT_VERSION;
}

module.exports = {
  CALCULATION_SNAPSHOT_VERSION,
  NATURE_CALCULATION_SNAPSHOT_VERSION,
  LEGACY_CALCULATION_SNAPSHOT_VERSION,
  QUESTION_WEIGHT_CALCULATION_SNAPSHOT_VERSION,
  SCORE_OPTIONS_CALCULATION_SNAPSHOT_VERSION,
  UNKNOWN_RATIO_POLICY_CALCULATION_SNAPSHOT_VERSION,
  CRITERIA_CALCULATION_SNAPSHOT_VERSION,
  canonicalizeCalculationSnapshot,
  isCanonicalCalculationSnapshot,
  isSupportedCalculationSnapshotVersion,
  sameCanonicalValue,
  stableJson
};
