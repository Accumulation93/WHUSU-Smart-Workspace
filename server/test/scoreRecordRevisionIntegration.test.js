'use strict';

const assert = require('assert');
const Module = require('module');
process.env.AUTH_IDENTITY_SECRET = require('node:crypto').randomBytes(32).toString('hex');
const { buildCalculationPolicySignature } = require('../src/modules/scoring/utils/calculationSnapshotSignature');

process.env.DB_USER = process.env.DB_USER || 'test-only';
process.env.DB_PASSWORD = process.env.DB_PASSWORD || 'test-only';

const scorer = {
  id: 'assignment-scorer', assignment_id: 'assignment-scorer', legacy_hr_id: 'hr-scorer',
  person_id: 'person-scorer', membership_id: 'membership-scorer', name: '评分人', student_id: '1',
  department_id: 'department-1', identity_id: 'identity-scorer', work_group_id: '', assignment_kind: 'staff'
};
const target = {
  id: 'assignment-target', assignment_id: 'assignment-target', legacy_hr_id: 'hr-target',
  person_id: 'person-target', membership_id: 'membership-target', name: '被评人', student_id: '2',
  department_id: 'department-1', identity_id: 'identity-target', work_group_id: '', assignment_kind: 'staff'
};
const templates = [{
  templateId: 'template-1', templateName: '历史模板', weight: 1, sortOrder: 1,
  calculationMethod: 'weighted_average', trimHighCount: 0, trimLowCount: 0,
  questions: [{
    id: 'question-1', questionIndex: 1, globalQuestionIndex: 1, question: '历史问题', scoreLabel: '',
    minValue: 0, startValue: 0, maxValue: 100, stepValue: 1
  }]
}];
const policy = {
  rule: { id: 'rule-1', scorerDepartmentId: 'department-1', scorerIdentityCategoryId: 'identity-scorer', allowSelfAssessment: false },
  clause: { id: 'clause-1', scopeType: 'all_people', targetIdentityCategoryId: '', requireAllComplete: false, requiredTargets: [] },
  templates
};
const calculationSnapshot = {
  version: 1,
  capturedAt: '2026-08-01 00:00:00',
  activityId: 'activity-1',
  participantGranularity: 'assignment',
  templateConfigSignature: 'v2:historical',
  calculationPolicySignature: buildCalculationPolicySignature(policy, 1),
  scorer: { participantId: scorer.id, subjectKey: 'assignment:' + scorer.id },
  target: { participantId: target.id, subjectKey: 'assignment:' + target.id },
  rule: policy.rule,
  clause: policy.clause,
  templates
};
const record = {
  id: 'record-1', org_id: 'org-1', activity_id: 'activity-1', rule_id: 'rule-1',
  scorer_id: 'hr-scorer', scorer_person_id: 'person-scorer', scorer_assignment_id: scorer.id,
  scorer_subject_key: 'assignment:' + scorer.id,
  target_id: 'hr-target', target_person_id: 'person-target', target_assignment_id: target.id,
  target_subject_key: 'assignment:' + target.id,
  template_config_signature: 'v2:historical',
  calculation_context_snapshot: JSON.stringify(calculationSnapshot),
  submitted_at: '2026-08-01 00:00:00', revision_number: 3, updated_at: '2026-08-01 00:00:00'
};
const oldAnswers = [{ question_index: 1, score: 80 }];
const operations = [];
const history = [];
const insertedAnswers = [];
let cacheInvalidated = false;
let lockedVersion = record.revision_number;

const connection = {
  async query(sql, params) {
    const normalized = String(sql).replace(/\s+/g, ' ').trim();
    if (/^SELECT \* FROM score_records/i.test(normalized)) {
      operations.push('lock-record');
      return [[{ ...record, revision_number: lockedVersion }]];
    }
    if (/^SELECT id FROM score_activities WHERE id = \? AND org_id = \? FOR SHARE$/i.test(normalized)) {
      assert.deepStrictEqual(params, ['activity-1', 'org-1']);
      operations.push('lock-activity');
      return [[{ id: 'activity-1' }]];
    }
    if (/^INSERT INTO score_record_revisions/i.test(normalized)) {
      throw new Error('重新评分不得保存旧评分副本');
    }
    if (/^SELECT record_id, question_index, score, is_unknown FROM score_answers/i.test(normalized)) {
      assert.match(normalized, /FOR UPDATE$/);
      assert.deepStrictEqual(params, ['org-1', ['record-1']]);
      return [[{ record_id: 'record-1', question_index: 1, score: 80, is_unknown: 0 }]];
    }
    if (/^INSERT INTO scoring_audit_history/i.test(normalized)) {
      const keys = normalized.match(/\(([^)]+)\)/)[1].split(/,\s*/);
      for (const row of params[0]) history.push(Object.fromEntries(keys.map((key, i) => [key, row[i]])));
      return [{ affectedRows: params[0].length }];
    }
    if (/^UPDATE score_records SET revision_number/i.test(normalized)) {
      operations.push('advance');
      assert.deepStrictEqual([params[0], params[4]], [4, 3]);
      return [{ affectedRows: 1 }];
    }
    if (/^DELETE FROM score_answers/i.test(normalized)) {
      operations.push('delete-current-answers');
      return [{ affectedRows: 1 }];
    }
    if (/^INSERT INTO score_answers/i.test(normalized)) {
      operations.push('insert-current-answer');
      insertedAnswers.push({ questionIndex: params[2], score: params[3] });
      return [{ affectedRows: 1 }];
    }
    throw new Error('Unexpected SQL: ' + normalized);
  }
};

const emptyModel = {};
const mocks = {
  '../models/participationAuthorization': { async checkTarget(_req, actualConnection, organizationId, selected, action) {
    assert.strictEqual(actualConnection, connection);
    assert.strictEqual(organizationId, 'org-1');
    assert.strictEqual(selected.assignment_id, 'assignment-target');
    assert.strictEqual(action, 'update');
  } },
  '../../../config/db': {
    async withTransaction(callback) { return callback(connection); },
    async query() { throw new Error('评分覆盖不得绕过事务连接'); }
  },
  '../../../core/models/department': { async getAll() { return [{ id: 'department-1', name: '部门' }]; } },
  '../../../core/models/identity': { async getAll() { return [{ id: 'identity-scorer', name: '评分人' }, { id: 'identity-target', name: '被评人' }]; } },
  '../../../core/models/workGroup': { async getAll() { return []; } },
  '../../../core/models/systemConfig': { async get() { return { timezone: 8 }; } },
  '../utils/pubCache': { async invalidate(activityId, orgId) { cacheInvalidated = activityId === 'activity-1' && orgId === 'org-1'; } },
  '../utils/sharedCache': { async invalidatePrefix(prefix) { assert.strictEqual(prefix, 'overview_org-1_activity-1_'); } },
  '../models/scoreActivity': {
    async selectedForRequest() { return this.getById(); },
    async getById() { return { id: 'activity-1', name: '活动', is_paused: 1, participant_granularity: 'assignment' }; }
  },
  '../models/activityUnknownRatioPolicy': {
    async getByActivity(orgId, activityId, options) {
      assert.strictEqual(orgId, 'org-1');
      assert.strictEqual(activityId, 'activity-1');
      assert.strictEqual(options && options.connection, connection,
        '修改评分必须在同一事务内读取活动级“不了解”比例');
      return null;
    }
  },
  '../models/scoreTemplate': { async getForScoring() { throw new Error('覆盖不得读取当前模板'); } },
  '../models/scoringLocation': { async requireSubmissionActivity(actualConnection) {
    assert.strictEqual(actualConnection, connection);
    return { activity: { id: 'activity-1', is_paused: 1 }, actor: { active: true } };
  } },
  '../models/scoreQuestion': { async getByTemplateIds() { throw new Error('覆盖不得读取当前题目'); } },
  '../models/rateRule': { async getByKey() { throw new Error('覆盖不得套用当前规则'); } },
  '../models/rateRuleClause': emptyModel,
  '../models/clauseTemplateConfig': emptyModel,
  '../models/scoreRecord': {
    async getByParticipantPair() { return [record]; }
  },
  '../models/scoreAnswer': {
    createMany: require('../src/modules/scoring/models/scoreAnswer').createMany,
    async getByRecordId() { return oldAnswers; }
  },
  '../../../core/models/adminInfo': emptyModel,
  '../../../core/services/currentActor': {
    async resolveCurrentActor() { return { ok: true, actor: { type: 'user', assignmentId: scorer.id, contextId: 'context-scorer' } }; }
  },
  '../../../core/models/unifiedIdentity': { async lockActiveBusinessSubjects() { operations.push('lock-subjects'); } },
  '../../../utils/requestDeduplication': {
    stableResourceId() { return 'score-resource'; },
    async claim() { return { claimed: true, enabled: false }; },
    async complete() { operations.push('dedup-complete'); }
  },
  '../services/participants': {
    normalizeGranularity() { return 'assignment'; },
    async resolveActorParticipant() { return scorer; },
    async resolveParticipant() { return target; },
    participantSubjectKey(item) { return 'assignment:' + item.assignment_id; },
    buildAssignmentLabel() { return '岗位'; },
    buildAssignmentSnapshot(item, extra) { return { assignmentId: item.assignment_id, contextId: extra && extra.contextId || '' }; }
  },
  '../../../utils/orgContext': { async getCurrentOrgId() { return 'org-1'; } }
};

const originalLoad = Module._load;
Module._load = function(request, parent, isMain) {
  if (Object.prototype.hasOwnProperty.call(mocks, request)) return mocks[request];
  return originalLoad.call(this, request, parent, isMain);
};
const router = require('../src/modules/scoring/routes/scoring');

const layer = router.stack.find((item) => item.route && item.route.path === '/submitScoreRecord');
assert(layer, '缺少 submitScoreRecord 路由');

(async function run() {
  const request = {
    authAccount: { id: 'account-scorer', personId: 'person-scorer' },
    authContext: { role: 'user', personId: 'person-scorer', contextId: 'context-scorer', organizationId: 'org-1' },
    body: {
      targetId: target.id,
      activityId: 'activity-1',
      templateConfigSignature: 'v2:historical',
      existingRecordId: 'record-1',
      existingRecordRevision: 3,
      clientRequestId: 'revision-request-1',
      answers: [{ questionIndex: 1, score: 90 }]
    }
  };
  let payload;
  const res = { json(value) { payload = value; return value; } };
  await layer.route.stack[0].handle(request, res);

  assert.strictEqual(payload.status, 'success', payload.message);
  assert.strictEqual(payload.updated, true);
  assert.strictEqual(Object.prototype.hasOwnProperty.call(payload, 'revised'), false);
  assert.strictEqual(payload.revisionNumber, 4);
  assert.deepStrictEqual(insertedAnswers, [{ questionIndex: 1, score: 90 }]);
  assert.strictEqual(operations.includes('archive'), false);
  assert(operations.indexOf('advance') < operations.indexOf('delete-current-answers'));
  assert.strictEqual(cacheInvalidated, true);
  assert.deepStrictEqual(JSON.parse(history[0].before_answers), [[1, 80, false]]);
  assert.deepStrictEqual(JSON.parse(history[0].after_answers), [[1, 90, false]]);

  // 页面与前置读取均为第 3 版，但事务取得锁时另一请求已保存第 4 版。
  lockedVersion = 4;
  cacheInvalidated = false;
  await layer.route.stack[0].handle({ ...request, body: {
    ...request.body, clientRequestId: 'revision-race', answers: [{ questionIndex: 1, score: 75 }]
  } }, res);
  assert.strictEqual(payload.status, 'score_revision_conflict');
  assert.strictEqual(operations.filter(op => op === 'advance').length, 1);
  assert.deepStrictEqual(insertedAnswers, [{ questionIndex: 1, score: 90 }]);
  assert.strictEqual(cacheInvalidated, false);
  assert.equal(history[1].before_revision, 4);
  assert.equal(history[1].after_answers, null);

  payload = null;
  await layer.route.stack[0].handle({
    authAccount: { id: 'account-scorer', personId: 'person-scorer' },
    authContext: { role: 'user', personId: 'person-scorer', contextId: 'context-scorer', organizationId: 'org-1' },
    body: {
      targetId: target.id,
      activityId: 'activity-1',
      templateConfigSignature: 'v2:historical',
      existingRecordId: 'record-1',
      existingRecordRevision: 4,
      clientRequestId: 'revision-request-duplicate-answer',
      answers: [
        { questionIndex: 1, score: 90 },
        { questionIndex: 1, score: 95 }
      ]
    }
  }, {
    json(value) { payload = value; return value; }
  });
  assert.strictEqual(payload.status, 'invalid_score');
  assert.match(payload.message, /重复题目|不完整/);
  assert.deepStrictEqual(history.map(row => row.event_type), ['update', 'reject', 'reject']);
  console.log('评分覆盖事务替换当前答案、保留逐题历史并刷新结果缓存测试通过');
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
}).finally(() => {
  Module._load = originalLoad;
});
