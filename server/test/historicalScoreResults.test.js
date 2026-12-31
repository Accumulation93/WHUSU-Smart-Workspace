const assert = require('assert');
const Module = require('module');

const activity = {
  id: 'history-activity',
  name: '历史评分活动',
  description: '用于验证历史组织评分结果'
};

const members = [
  {
    id: 'target-1',
    legacy_hr_id: 'target-1',
    person_id: 'person-target-1',
    name: '被评人',
    student_id: '20260001',
    department_id: '',
    identity_id: '',
    work_group_id: ''
  },
  {
    id: 'scorer-1',
    legacy_hr_id: 'scorer-1',
    person_id: 'person-scorer-1',
    name: '评分人',
    student_id: '20260002',
    department_id: '',
    identity_id: '',
    work_group_id: ''
  }
];

const records = [
  {
    id: 'record-1',
    activity_id: activity.id,
    scorer_id: 'scorer-1',
    target_id: 'target-1',
    rule_id: 'rule-1',
    submitted_at: '2026-07-01 10:00:00',
    template_config_signature: ''
  }
];

const emptyListModel = { async getAll() { return []; } };
const mocks = {
  '../../../core/models/adminInfo': {
    async getByOpenid() { return { id: 'admin-1', admin_level: 'admin' }; }
  },
  '../models/scoreActivity': {
    async getById(id) { return id === activity.id ? activity : null; },
    async selectedForRequest(req) { return req.body.activityId === activity.id ? activity : null; }
  },
  '../models/activityUnknownRatioPolicy': {
    async getByActivity() { return null; }
  },
  '../../../core/models/hrInfo': {
    async getAll() { return members; }
  },
  '../../../core/models/department': emptyListModel,
  '../../../core/models/identity': emptyListModel,
  '../../../core/models/workGroup': emptyListModel,
  '../models/scoreTemplate': emptyListModel,
  '../models/scoreQuestion': {},
  '../models/rateRule': {
    async getByActivity() {
      return [{
        id: 'rule-1',
        scorer_key: '::',
        scorer_department_id: '',
        scorer_identity_id: '',
        allow_self_assessment: 1
      }];
    }
  },
  '../models/rateRuleClause': {
    async getByRuleIds() { return []; }
  },
  '../models/clauseTemplateConfig': {
    async getByClauseIds() { return []; },
    async getActiveWeightMapByActivity() { return new Map(); }
  },
  '../models/scoreRecord': {
    async getByActivity() { return records; },
    async getByTarget() { return records; }
  },
  '../models/scoreAnswer': {
    async getCalculationScores() { return []; }
  },
  '../services/participants': {
    normalizeGranularity(value) { return value === 'assignment' ? 'assignment' : 'person'; },
    async listParticipants() { return members; },
    buildAssignmentLabel() { return ''; },
    participantRecordId(record, side) { return record[side + '_id']; },
    resolveHistoricalParticipant() { assert.fail('评分明细不应展开会被计分快照覆盖的资料'); }
  },
  '../../../core/models/systemConfig': {},
  '../../../config/db': {
    async query() { return [[]]; }
  },
  '../../../utils/orgContext': {
    async getCurrentOrgId() { return 'history-org'; }
  },
  '../utils/sharedCache': { async versionedKey(key, orgId) { return key + ':v2:' + orgId; } }
};

const originalLoad = Module._load;
Module._load = function(request, parent, isMain) {
  if (Object.prototype.hasOwnProperty.call(mocks, request)) return mocks[request];
  return originalLoad.call(this, request, parent, isMain);
};
const router = require('../src/modules/scoring/routes/results');
Module._load = originalLoad;

const routeLayer = router.stack.find((layer) => layer.route && layer.route.path === '/getScoreResults');
assert(routeLayer, '缺少 getScoreResults 路由');
const handler = routeLayer.route.stack[0].handle;

async function invoke(dataType, extraBody) {
  let payload;
  await handler({
    admin: { id: 'admin-1', admin_level: 'admin' },
    body: Object.assign({
      activityId: activity.id,
      dataType,
      filters: {}
    }, extraBody || {})
  }, {
    json(value) {
      payload = value;
      return value;
    }
  });
  return payload;
}

async function run() {
  const targetRecords = await invoke('targetRecords', { targetId: 'target-1' });
  assert.strictEqual(targetRecords.status, 'historical_snapshot_missing');
  assert.strictEqual(targetRecords.missingSnapshotCount, 1);

  const recordList = await invoke('records');
  assert.strictEqual(recordList.status, 'historical_snapshot_missing');
  assert.strictEqual(recordList.missingSnapshotCount, 1);
  assert.strictEqual(recordList.affectedRecordCount, 1);

  const rule = { id: 'rule-1', scorerDepartmentId: 'department-test', scorerIdentityCategoryId: 'identity-test', allowSelfAssessment: true };
  const target = { participantId: 'target-1', subjectKey: 'assignment:target-1', personId: 'person-target-1', assignmentId: 'target-1', context: {} };
  const scorer = { participantId: 'scorer-1', subjectKey: 'assignment:scorer-1', personId: 'person-scorer-1', assignmentId: 'scorer-1', context: {} };
  const clause = { id: 'clause-1', scopeType: 'all_people', targetIdentityCategoryId: '', requireAllComplete: false, requiredTargets: [target] };
  const templates = [{ templateId: 'template-1', templateName: '保留的题目', weight: 1, sortOrder: 1,
    calculationMethod: 'weighted_average', trimHighCount: 0, trimLowCount: 0,
    questions: [{ id: 'q1', questionIndex: 1, globalQuestionIndex: 1, question: '问题', scoreLabel: '', minValue: 0, startValue: 0, maxValue: 100, stepValue: 1 }] }];
  const snapshot = { version: 1, activityId: activity.id, participantGranularity: 'assignment', templateConfigSignature: 'v2:test',
    calculationPolicySignature: require('../src/modules/scoring/utils/calculationSnapshotSignature').buildCalculationPolicySignature({ rule, clause, templates }, 1),
    scorer, target, rule, clause, templates };
  records[0].template_config_signature = snapshot.templateConfigSignature;
  records[0].scorer_assignment_id = 'scorer-1';
  records[0].target_assignment_id = 'target-1';
  scorer.context.name = '提交时的评分人';
  target.context.name = '提交时的被评人';
  records[0].calculation_context_snapshot = JSON.stringify(snapshot);
  mocks['../models/scoreAnswer'].getCalculationScores = async () => [{ record_id: 'record-1', question_index: 1, score: 80 }];
  const detail = await invoke('detail');
  assert.strictEqual(detail.status, 'success', detail.message);
  assert.strictEqual(detail.detailRows.length, 1, '完整历史依据必须实际进入明细生成分支');
  assert.strictEqual(detail.detailRows[0].signatureStale, false);
  const row = detail.detailRows[0];
  assert.deepEqual([row.scorerName, row.name, row.submittedAt],
    [scorer.context.name, target.context.name, records[0].submitted_at]);

  console.log('历史评分缺少依据显式失败、完整依据明细分支测试通过');
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
