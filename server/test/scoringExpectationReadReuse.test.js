'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const base = '../src/';
function mock(path, exports) {
  const id = require.resolve(base + path);
  require.cache[id] = { id, filename: id, loaded: true, exports };
}
mock('config/db', {});
for (const path of ['models/scoreActivity', 'models/activityExtension', 'models/clauseTemplateConfig', 'services/participants']) {
  mock('modules/scoring/' + path, {});
}
const scope = require(base + 'modules/scoring/utils/participantScope');
let matches = 0;
mock('modules/scoring/utils/participantScope', { ...scope,
  matchesTarget(...args) { matches++; return scope.matchesTarget(...args); }
});
const objectScope = require(base + 'modules/scoring/models/scoringTargets');
const { buildExpectedTemplateWeights } = require(base + 'modules/scoring/services/scoreExpectations');
const departments = Array.from({ length: 40 }, (_, i) => 'dep' + i);
const members = departments.flatMap(departmentId => Array.from({ length: 19 }, (_, i) => {
  const id = departmentId + '-' + i;
  return { id, assignmentId: id, departmentId, personId: departmentId + '-p' + (i === 1 ? 0 : i),
    identityId: i % 3 === 0 ? 'lead' : i % 3 === 1 ? 'staff' : 'learner',
    workGroupId: i === 18 ? '' : 'g' + Math.floor(i / 6), assignmentNature: i % 2 ? 'liaison' : 'staff' };
}));
const criteria = values => ({ departmentIds: null, workGroupIds: null, identityIds: null, natureIds: null, ...values });
const plans = departments.map((departmentId, i) => ({
  id: departmentId, scorerSelection: 'criteria', scorerCriteria: criteria({ departmentIds: [departmentId] }),
  allowSelfAssessment: i % 2 === 0,
  clauses: [
    { scopeType: 'criteria', targetCriteria: criteria({ departmentIds: 'same', identityIds: ['lead'] }),
      templateConfigs: [{ templateId: 'dept', weight: 0.35 }, { templateId: 'peer', weight: '0.25' }] },
    { scopeType: 'criteria', targetCriteria: criteria({ workGroupIds: 'same', identityIds: ['staff'], natureIds: 'same' }),
      templateConfigs: [{ templateId: 'group', weight: 0.2 }] },
    { scopeType: 'assignments', targetAssignmentIds: [departmentId + '-2', departmentId + '-8'],
      templateConfigs: [{ templateId: 'named', weight: 1 }] }
  ]
}));
const weights = new Map([['dep1::dept', '0.73'], ['dep2::peer', 0]]);

// 旧算法逐个目标搜索符合完整条件的评分人，先按目标保留空行，再按规则和模板顺序写入。
function fullScan(scorers, targets, rules, currentWeights) {
  const result = new Map(targets.map(target => [target.id, new Map()]));
  for (const rule of rules) {
    const active = scorers.filter(scorer => scope.matchesScorer(rule, scorer));
    for (const clause of rule.clauses) {
      if (!clause.templateConfigs.length) continue;
      for (const target of targets) {
        const found = active.some(scorer => objectScope.isObject(target)
          ? objectScope.matchesObjectClause(clause, target)
          : scope.matchesTarget(clause, scorer, target) && (rule.allowSelfAssessment || scorer.personId !== target.personId));
        if (!found) continue;
        for (const config of clause.templateConfigs) {
          const key = rule.id + '::' + config.templateId;
          const override = currentWeights?.get(key);
          result.get(target.id).set(key, Number(override === undefined ? config.weight : override));
        }
      }
    }
  }
  return result;
}

const rows = table => [...table].map(([id, map]) => [id, [...map]]);
function compare(scorers, targets, rules, currentWeights) {
  const expected = fullScan(scorers, targets, rules, currentWeights);
  matches = 0;
  const actual = buildExpectedTemplateWeights(scorers, targets, rules, currentWeights);
  assert.deepEqual(rows(actual), rows(expected));
  return actual;
}

test('40 部门 760 份任职、120 条范围，逐人逐模板权重和顺序均与原算法一致', () => {
  const result = compare(members, members, plans, weights);
  assert.equal(result.size, 760);
  assert.equal([...result.values()].reduce((sum, entries) => sum + entries.size, 0), 880);
  assert.deepEqual([...result.get('dep1-0')], [['dep1::dept', 0.73], ['dep1::peer', 0.25]]);
  assert.equal(result.get('dep2-0').get('dep2::peer'), 0);
  // 原全目录匹配 1,723,720 次。同部门 760 次，同组 740 次，指定任职每部门 2 次。
  assert.ok(matches > 0 && matches <= 760 + 740 + 40 * 2, '实际匹配次数 ' + matches);
});

const template = templateId => [{ templateId, weight: 0.625 }];
const named = { id: 'named', scorerSelection: 'assignments', scorerAssignmentIds: ['dep0-0', 'dep0-1'] };

test('四维条件按不限、与评分人相同、指定值组成 81 种情况，逐一核对自评开关', () => {
  const sample = members.slice(0, 57);
  const scorerAssignmentIds = ['dep0-0', 'dep0-1', 'dep0-4', 'dep0-6', 'dep0-18', 'dep1-1', 'dep1-2', 'dep2-6'];
  const selected = { departmentIds: ['dep0', 'dep1'], workGroupIds: ['g0', 'g2'],
    identityIds: ['staff', 'learner'], natureIds: ['staff'] };
  let combinations = [{}];
  for (const [key, ids] of Object.entries(selected)) {
    combinations = combinations.flatMap(entry => [null, 'same', ids].map(value => ({ ...entry, [key]: value })));
  }
  assert.equal(combinations.length, 81);
  for (const targetCriteria of combinations) {
    const clauses = [{ scopeType: 'criteria', targetCriteria, templateConfigs: template('mix') }];
    for (const allowSelfAssessment of [false, true]) {
      compare(sample, sample, [{ ...named, scorerAssignmentIds, clauses, allowSelfAssessment }]);
    }
  }
});

test('同人兼任两职，自评按自然人排除，另一位评分人仍可独立满足条件', () => {
  const sample = members.slice(0, 4);
  const clauses = [{ scopeType: 'assignments', targetAssignmentIds: sample.map(row => row.id), templateConfigs: template('t') }];
  const rule = { ...named, allowSelfAssessment: false, clauses };
  for (const [configured, expected] of [
    [rule, [0, 0, 1, 1]],
    [{ ...rule, allowSelfAssessment: true }, [1, 1, 1, 1]],
    [{ ...rule, scorerAssignmentIds: [...named.scorerAssignmentIds, 'dep0-2'] }, [1, 1, 1, 1]]
  ]) {
    const result = compare(sample, sample, [configured]);
    assert.deepEqual([...result.values()].map(row => row.size), expected);
  }
});

test('旧范围和新条件仅匹配同部门同组，保留空组、兼任和跨部门同组号的差异', () => {
  const sample = members.slice(0, 38);
  const rule = { id: 'legacy', scorerSelection: 'conditions', scorerDepartmentId: 'dep0',
    scorerIdentityId: 'lead', allowSelfAssessment: false, clauses: [
      { scopeType: 'same_work_group_identity', targetIdentityId: 'staff', natureIds: ['staff'], templateConfigs: template('old') },
      { scopeType: 'criteria', targetCriteria: criteria({ workGroupIds: 'same', identityIds: ['staff'], natureIds: ['staff'] }),
        templateConfigs: template('new') },
      { scopeType: 'criteria', targetCriteria: criteria({ departmentIds: 'same', identityIds: 'same', natureIds: 'same' }),
        templateConfigs: template('peer') }
    ] };
  const result = compare(sample, sample, [rule]);
  assert.deepEqual([...result.get('dep0-4')], [['legacy::old', 0.625], ['legacy::new', 0.625]]);
  assert.equal(result.get('dep1-4').size, 0);
  assert.deepEqual([...result.get('dep0-18').keys()], ['legacy::peer']);
  const emptyGroup = compare([members[18]], sample, [{
    ...rule, allowSelfAssessment: true, clauses: [
      { scopeType: 'same_work_group_all', templateConfigs: template('old') },
      { scopeType: 'criteria', targetCriteria: criteria({ workGroupIds: 'same' }), templateConfigs: template('new') }
    ]
  }]);
  assert.equal(emptyGroup.get('dep0-18').size, 0);
});

test('对象按所属组、指定编号或全体匹配，未分组也可选且不受同人自评限制', () => {
  const objects = [
    { id: 'r1', objectId: 'event', targetKind: 'object', groupName: 'group', personId: members[0].personId },
    { id: 'r2', targetKind: 'object', groupName: '' },
    { id: 'r3', targetKind: 'object', groupName: 'group' }
  ];
  const rule = { ...named, allowSelfAssessment: false, clauses: [
    { scopeType: 'specific_objects', objectIds: ['event'], templateConfigs: template('one') },
    { scopeType: 'object_groups', groupNames: [''], templateConfigs: template('empty') },
    { scopeType: 'all_objects', templateConfigs: template('all') }
  ] };
  const result = compare(members, objects, [rule]);
  assert.deepEqual([...result.values()].map(row => [...row.keys()]), [
    ['named::one', 'named::all'], ['named::empty', 'named::all'], ['named::all']
  ]);
});

test('空范围、无对应任职或无模板时仍保留所有目标的空权重表', () => {
  const sample = members.slice(0, 3);
  const rules = [
    { ...named, clauses: [{ scopeType: 'all_people', templateConfigs: [] }] },
    plans[1],
    { ...named, id: 'other', clauses: [{ scopeType: 'assignments', targetAssignmentIds: ['dep1-0'], templateConfigs: template('t') }] }
  ];
  const result = compare(sample, sample, rules);
  assert.deepEqual([...result.values()].map(row => row.size), [0, 0, 0]);
  assert.equal(compare(sample, [], rules).size, 0);
  assert.equal(compare([], sample, rules).size, 3);
});
