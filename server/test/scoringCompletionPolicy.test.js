'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { canonicalizeCalculationSnapshot } = require('../src/modules/scoring/utils/calculationSnapshotSchema');
const {
  createCompletionPolicyKeyResolver, validateCalculationPolicySignature
} = require('../src/modules/scoring/utils/calculationSnapshotSignature');

function participant(id) {
  const personId = 'person-' + id;
  return {
    participantId: id, subjectKey: 'assignment:' + id, personId, assignmentId: id,
    context: { assignmentId: id, personId, departmentId: 'dept', identityCategoryId: 'identity' }
  };
}

function template(id, position) {
  return {
    templateId: id, weight: 0.5, sortOrder: position,
    questions: [{ id: 'q-' + id, question: '问题 ' + id, questionIndex: 1, globalQuestionIndex: position,
      minValue: 0, maxValue: 10, stepValue: 1, weight: 1, allowUnknown: true }]
  };
}

function snapshot(target, edit = () => {}, version = 8) {
  const source = {
    activityId: 'act', version, templateConfigSignature: 'form-' + target,
    scorer: participant('scorer'), target: participant(target),
    rule: {
      id: 'rule', scorerDepartmentId: 'dept', scorerIdentityCategoryId: 'identity',
      unknownRatioPolicies: [
        { policyId: 'limit', scopeType: 'scorer_total', templateIds: ['t'], maxPercent: 30 },
        { policyId: 'local', scopeType: 'clause_all', clauseId: 'clause', templateIds: ['t'], maxPercent: 50 }
      ]
    },
    clause: {
      id: 'clause', scopeType: version === 8 ? 'criteria' : 'all_people',
      targetCriteria: { departmentIds: 'same', workGroupIds: null, identityIds: null, natureIds: null },
      requireAllComplete: true, requiredTargets: [participant('a'), participant('b')]
    },
    templates: [template('t', 1)]
  };
  edit(source);
  return canonicalizeCalculationSnapshot(source);
}

async function calculate(first, second) {
  process.env.DB_USER ||= 'test-only';
  process.env.DB_PASSWORD ||= 'test-only';
  const { computeValidScoreMap } = require('../src/modules/scoring/utils/scoreCalc');
  const connection = {
    async query(sql) {
      if (sql.includes('FROM score_records')) return [[first, second].map(s => ({
        id: s.target.participantId, template_config_signature: s.templateConfigSignature,
        calculation_context_snapshot: JSON.stringify(s)
      }))];
      if (sql.includes('FROM score_answers')) return [[first, second].flatMap(s => s.templates.map(t => ({
        record_id: s.target.participantId, question_index: t.questions[0].globalQuestionIndex,
        score: t.templateId === 't' ? (s === first ? 10 : 8) : 2
      })))];
      assert.fail(sql);
    }
  };
  return computeValidScoreMap('act', 'org', {
    connection, includeCounts: true, currentTemplateWeights: new Map([['rule::t', 0.7], ['rule::extra', 0.3]])
  });
}

test('重存规则、调整模板权重和显示顺序后，仍按同一名单判断完成并按现行权重计分', async () => {
  for (const version of [7, 8]) {
    const first = snapshot('a', undefined, version);
    const before = structuredClone(first);
    for (const edit of [
      s => { s.clause.id = s.rule.unknownRatioPolicies[1].clauseId = 'new'; },
      s => { s.rule.unknownRatioPolicies[0].policyId = 'new-limit'; },
      s => { s.templates[0].weight = 0.7; },
      s => { s.templates[0].sortOrder = 2; },
      s => { s.clause.requiredTargets.reverse(); }
    ]) {
      const second = snapshot('b', edit, version);
      assert.equal(validateCalculationPolicySignature(second, first.calculationPolicySignature), false);
      const result = await calculate(first, second);
      assert.equal(result.diagnostics.acceptedRecords, 2);
      assert.equal(result.expectedByCount.get('a'), 1);
      assert.equal(result.finalScoreMap.get('a').finalScore, 7);
      assert.equal(result.finalScoreMap.get('b').finalScore, 5.6);
    }
    assert.deepEqual(first, before);
  }
});

test('交换模板后，分别按各份答卷原来的全局题号读取答案', async () => {
  const first = snapshot('a', s => { s.templates.push(template('extra', 2)); });
  const second = snapshot('b', s => { s.templates = [template('extra', 1), template('t', 2)]; });
  const result = await calculate(first, second);
  assert.equal(result.diagnostics.acceptedRecords, 2);
  assert.equal(result.finalScoreMap.get('a').finalScore, 7.6);
  assert.equal(result.finalScoreMap.get('b').finalScore, 6.2);
});

test('指定评分人、对象和分组按集合比较，名单内容变动仍隔离', async () => {
  const object = id => ({ participantId: id, subjectKey: 'object:' + id,
    context: { targetKind: 'object', objectId: id, groupName: id === 'a' ? '' : '乙' } });
  for (const scopeType of ['specific_objects', 'object_groups']) {
    const make = (id, extra = false) => snapshot(id, s => {
      s.target = object(id);
      s.rule.scorerSelection = 'assignments';
      s.rule.scorerAssignmentIds = id === 'a' ? ['scorer', 'other'] : ['other', 'scorer'];
      s.clause.scopeType = scopeType;
      s.clause.requiredTargets = [object('a'), object('b')];
      const list = scopeType === 'specific_objects' ? ['a', 'b'] : ['', '乙'];
      if (extra) list.push('c');
      s.clause[scopeType === 'specific_objects' ? 'objectIds' : 'groupNames'] = id === 'a' ? list : list.reverse();
    }, 7);
    const first = make('a');
    const before = structuredClone(first);
    const resolve = createCompletionPolicyKeyResolver();
    assert.equal(resolve(first), resolve(make('b')));
    assert.deepEqual(first, before);
    assert.equal((await calculate(first, make('b'))).diagnostics.acceptedRecords, 2);
    assert.equal((await calculate(first, make('b', true))).diagnostics.reasons.required_targets_incomplete, 2);
  }
});

test('不同规则、必评范围、题目和限制不能互相补齐，旧版与信息不全的快照保持隔离', async () => {
  const resolve = createCompletionPolicyKeyResolver();
  const first = snapshot('a');
  for (const edit of [
    s => { s.rule.id = 'different'; },
    s => { s.clause.requiredTargets.push(participant('c')); },
    s => { s.clause.targetCriteria.departmentIds = null; },
    s => { s.rule.unknownRatioPolicies[0].maxPercent = 40; },
    s => { s.rule.unknownRatioPolicies[0].templateIds = ['t', 'extra']; },
    s => { s.rule.unknownRatioPolicies[1].scopeType = 'clause_templates'; },
    s => { s.templates[0].questions[0].weight = 2; },
    s => { s.templates[0].questions[0].question = '新题'; },
    s => { s.templates[0].calculationMethod = 'trim_extremes'; }
  ]) {
    const second = snapshot('b', edit);
    assert.notEqual(resolve(first), resolve(second));
    const result = await calculate(first, second);
    assert.equal(result.diagnostics.reasons.required_targets_incomplete, 2);
  }
  for (const version of [2, 3, 4, 5, 6]) {
    assert.notEqual(resolve(snapshot('a', undefined, version)),
      resolve(snapshot('b', s => { s.templates[0].weight = 0.7; }, version)));
  }
  const missing = s => { s.templates[0].questions[0].question = ''; };
  assert.notEqual(resolve(snapshot('a', missing)), resolve(snapshot('b', s => {
    missing(s);
    s.templates[0].weight = 0.7;
  })));
  const changed = snapshot('b');
  changed.templates[0].weight = 0.7;
  assert.equal((await calculate(first, changed)).diagnostics.reasons.non_canonical_snapshot, 1);
});
