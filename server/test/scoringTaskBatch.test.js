'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const work = require('../src/utils/requestWork');
const members = Array.from({ length: 760 }, (_, i) => ({
  id: 'a'+i, assignment_id:'a'+i, person_id:'p'+i, membership_id:'m'+i,
  department_id:'d'+Math.floor(i/19), identity_id:'i'+i%2,
  work_group_id:i%19 === 18 ? '' : 'g'+Math.floor(i%19/6), assignment_kind:'staff'
}));
const actor = { assignmentId:'a0', personId:'p0', membershipId:'m0' };
const criteria = fields => ({ departmentIds:null, workGroupIds:null, identityIds:null, natureIds:null, ...fields });
const clauses = {
  department: { scope_type:'criteria', target_criteria: JSON.stringify(criteria({ departmentIds:'same' })) },
  group: { scope_type:'criteria', target_criteria: criteria({ workGroupIds:'same' }) },
  named: { scope_type:'assignments', target_assignment_ids: JSON.stringify(['a30','a50','a200']) }
};
let assignmentReads = 0, rosterReads = 0;
function use(moduleName, exports) {
  const id = require.resolve('../src/'+moduleName);
  require.cache[id] = { id, filename:id, loaded:true, exports };
}
use('config/db', { async query(sql, args) {
  assert.equal(args[0], 'org');
  if (sql.includes('ma.id = ?')) {
    assignmentReads++;
    return [members.filter(row => row.id === args[1])];
  }
  assert.ok(sql.includes('FROM membership_assignments'));
  rosterReads++;
  return [members];
} });
use('utils/orgContext', { getCurrentOrgId:async () => 'org' });
use('core/models/systemConfig', { get:async () => ({timezone:8}) });
const model = (name, exports) => use('modules/scoring/models/'+name, exports);
model('scoreActivity', { getAll:async () => Object.keys(clauses).map(id => ({id})) });
model('rateRule', { getForScorer:async id => ({ id, allow_self_assessment:0, is_active:1 }) });
model('rateRuleClause', { getByRuleId:async id => [{id, ...clauses[id]}] });
model('clauseTemplateConfig', { getByClauseIds:async ids => ids.map(clause_id => ({clause_id})) });
model('scoreRecord', { getCompletionTargets:async () => [{target_assignment_id:'a1'}] });
const scope = require('../src/modules/scoring/utils/participantScope');
const service = require('../src/modules/scoring/services/scoringTaskService');
const now = new Date('2026-12-01T00:00:00Z');
const user = {id:'hr'};
const read = who => service.getUserScoringTasks(user, now, who, target => target.assignment_id !== 'a50');
function observe(fn) {
  return work.run(async () => { work.getState().readOnly = true; return fn(); });
}

test('同一任职读三场待办只在当次读取内复用，逐次扣除已交和不适用人员', async t => {
  const count = t.mock.method(scope, 'matchesTarget');
  assignmentReads = rosterReads = 0;
  const result = await observe(() => read(actor));
  assert.deepEqual(result.map(row => [row.activity.id, row.expectedCount, row.pendingCount]), [
    ['department',18,17], ['group',5,4], ['named',2,2]
  ]);
  assert.equal(assignmentReads, 1);
  assert.equal(count.mock.callCount(), 28);
  assert.equal(rosterReads, 1);
  await observe(async () => {
    assert.deepEqual(await read(actor), result);
    const other = {assignmentId:'a18', personId:'p18', membershipId:'m18'};
    const tasks = await read(other);
    assert.deepEqual(tasks.map(row => row.activity.id), ['department','named']);
  });
  assert.equal(rosterReads, 2);
  assert.equal(assignmentReads, 3);
});

test('同批 40 人共用活动清单，各自的适用范围和提交记录独立，下一批重新读取', async t => {
  const targetModel = require('../src/modules/scoring/models/scoringTargets');
  const records = require('../src/modules/scoring/models/scoreRecord');
  const rules = require('../src/modules/scoring/models/rateRuleClause');
  const activity = { id:'objects', target_kind:'object' };
  const bound = members.slice(0,40).map(row => ({
    assignmentId:row.id, personId:row.person_id, membershipId:row.membership_id
  }));
  let extra = false;
  let parses = 0;
  t.mock.method(rules, 'getByRuleId', async id => [
    { id, scope_type:'specific_objects', get object_ids() { parses++; return '["x","out"]'; } },
    { id:id+'-groups', scope_type:'object_groups', group_names:'["g"]' }
  ]);
  const list = t.mock.method(targetModel, 'listTargets', async (org, act) => {
    assert.equal(org, 'org');
    const rows = [{id:'x'}, {id:'out', isAvailable:false}, {id:'y',groupName:'g'}, {id:'other'}];
    if (extra && act.id === 'objects') rows.push({id:'z',groupName:'g'});
    return rows.map(row => ({...row, targetKind:'object'}));
  });
  const completion = t.mock.method(records, 'getCompletionTargets', async scorer =>
    Number(scorer.id.slice(1)) % 2 ? [{target_subject_key:'object:x'}] : []);
  const task = (who, i, act = activity) => service.getUserScoringTask(user, act, now, who,
    target => i % 4 < 2 || target.id !== 'y');
  await observe(async () => {
    const tasks = await Promise.all(bound.map((who,i) => task(who,i)));
    tasks.forEach((row,i) => assert.deepEqual(row && [row.expectedCount,row.pendingCount],
      [[2,2],[2,1],[1,1],null][i % 4]));
    assert.equal(completion.mock.callCount(),40);
    assert.equal(list.mock.callCount(), 1);
    assert.equal(parses, 1);
  });
  extra = true;
  await observe(async () => {
    assert.equal((await task(actor,0)).pendingCount,3);
    assert.equal((await task(actor,0,{ ...activity, id:'second' })).pendingCount,2);
  });
  assert.equal(completion.mock.callCount(),42);
  assert.equal(list.mock.callCount(), 3);
  assert.equal(parses, 3);
});
