'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { performance } = require('node:perf_hooks');
const work = require('../src/utils/requestWork');

test('群发完成记录按任职分批读取，与单人待办逐条一致，历史主体及非人员目标完整保留', {
  skip: !process.env.DEPLOY_TEST_DB_HOST
}, async t => require('./helpers/scoreSubmissionLoad')(async ({ post, pool, org, activityId }) => {
  const { orgStorage } = require('../src/utils/orgContext');
  const records = require('../src/modules/scoring/models/scoreRecord');
  const people = require('../src/modules/scoring/services/participants');
  const form = await post(0, 'getScoreFormData', { targetId: 'job1' });
  const saved = await post(0, 'submitScoreRecord', {
    targetId: 'job1', templateConfigSignature: form.rule.templateConfigSignature, clientRequestId: 'notice-batch',
    answers: form.templateBundle.questions.map((_, i) => ({ questionIndex: i + 1, score: 8 }))
  });
  assert.ok(saved.recordId);
  await pool.query("INSERT INTO score_activities(id, name, org_id) VALUES ('other', 'other', ?)", [org]);
  const insert = rows => pool.query(`INSERT INTO score_records
    (id,activity_id,org_id,rule_id,scorer_id,scorer_assignment_id,scorer_subject_key,target_id,
     target_assignment_id,target_subject_key,updated_at) VALUES ?`, [rows]);
  const row = (id, job, subject, target, key, organization = org, activity = activityId) =>
    [id, activity, organization, 'r0', id, job, subject, target || key, target, key, '2026-12-01 00:00:00'];
  await insert([
    row('legacy-key', null, 'assignment:job0', null, 'assignment:job2'),
    row('legacy-id', 'job0', 'person:p0', 'job3', 'assignment:job3'),
    row('repeat', 'job0', 'assignment:job0', 'job3', 'assignment:job3'),
    row('separate', 'job0', 'assignment:job1', null, 'object:orchard'),
    row('person-only', null, 'person:p0', 'job4', 'assignment:job4'),
    row('other-org', 'job0', 'assignment:job0', 'job5', 'assignment:job5', 'other-org'),
    row('other-activity', 'job0', 'assignment:job0', 'job6', 'assignment:job6', org, 'other')
  ]);
  const ids = Array.from({ length: 773 }, (_, i) => 'job' + i);
  for (let start = 2; start < ids.length - 1; start += 32) {
    await insert(ids.slice(start, Math.min(start + 32, ids.length - 1)).flatMap((id, n) =>
      Array.from({ length: 15 }, (_, j) => {
        const target = ids[(start + n + j + 1) % ids.length];
        return row(id + '-' + j, j % 2 ? null : id, 'assignment:' + id, target, 'assignment:' + target);
      })
    ));
  }
  const pairs = rows => rows.map(r => JSON.stringify([r.target_assignment_id, r.target_subject_key])).sort();
  await orgStorage.run(org, async () => {
    await t.test('按人读取只查指定答卷，跨组织及跨活动记录不混入，任务只取所需字段', async st => {
      const scope = [saved.recordId, 'legacy-id', 'legacy-key', 'other-org', 'other-activity'];
      const all = await records.getByActivity(activityId);
      assert.equal(all.length, 770 * 15 + 6);
      assert.deepEqual(await records.getByActivity(activityId, []), []);
      const query = st.mock.method(pool, 'query');
      const subset = await records.getByActivity(activityId, scope);
      const [sql, params] = query.mock.calls.at(-1).arguments;
      query.mock.restore();
      const ordered = rows => rows.slice().sort((a, b) => a.id.localeCompare(b.id));
      assert.equal(subset.length, 3);
      assert.deepEqual(ordered(subset), ordered(all.filter(r => scope.includes(r.id))));
      assert.deepEqual(Object.keys(subset[0]).sort(), ['calculation_context_snapshot', 'id', 'submitted_at', 'template_config_signature']);
      const [plan] = await pool.query('EXPLAIN ' + sql, params);
      st.diagnostic(JSON.stringify({ total: all.length, selected: subset.length, key: plan[0].key, rows: plan[0].rows }));
      assert.equal(plan[0].key, 'PRIMARY');
      assert.ok(Number(plan[0].rows) <= scope.length);
      const conn = await pool.getConnection();
      try {
        const readCount = async () => {
          const [stats] = await conn.query("SHOW SESSION STATUS LIKE 'Handler_read%'");
          return stats.reduce((sum, r) => sum + Number(r.Value), 0);
        };
        const start = await readCount();
        const [direct] = await conn.query(sql, params);
        const reads = (await readCount()) - start;
        assert.deepEqual(ordered(direct), ordered(subset));
        st.diagnostic(JSON.stringify({ reads, ids: scope.length }));
        assert.ok(reads > 0 && reads < 30);
      } finally {
        conn.release();
      }
      const personnel = await records.getTaskRecords(activityId, false);
      assert.equal(personnel.length, all.length);
      assert.deepEqual(Object.keys(personnel[0]).sort(), ['scorer_assignment_id', 'scorer_subject_key', 'target_assignment_id', 'target_subject_key']);
      assert.ok(personnel.some(row => row.scorer_subject_key === 'person:p0' && row.target_assignment_id === 'job3'));
      const objects = await records.getTaskRecords(activityId, true);
      assert.equal(objects.length, all.length);
      assert.deepEqual(Object.keys(objects[0]).sort(), ['calculation_context_snapshot', 'id', 'template_config_signature']);
      assert.deepEqual(objects.find(r => r.id === saved.recordId).calculation_context_snapshot,
        subset.find(r => r.id === saved.recordId).calculation_context_snapshot);
    });
    await work.run(async () => {
      work.getState().readOnly = true;
      const directory = await people.notificationParticipants(org);
      assert.equal(directory.byAssignment.size, ids.length);
      assert.equal(await people.notificationParticipants(org), directory);
      const actor = { assignmentId: 'job0', personId: 'p0', membershipId: 'm0' };
      const first = await people.resolveActorParticipant(org, actor, 'assignment', directory);
      const single = await people.resolveActorParticipant(org, actor, 'assignment');
      assert.equal(people.buildAssignmentFacts(first).assignmentId, single.id);
      for (const key of Object.keys(first)) assert.equal(first[key], single[key]);
      assert.ok(!Object.hasOwn(first, 'student_id'));
    });
    const { forEachConcurrent, forEachRecipientBatch } = require('../src/modules/audit/services/notificationOutboxService');
    const expected = new Map();
    const individual = async () => {
      await forEachConcurrent(ids, 8, async id => {
        expected.set(id, pairs(await records.getCompletionTargets({ id }, activityId)));
      });
    };
    const batches = async () => {
      const result = new Map();
      await forEachRecipientBatch(ids, async keys => {
        const group = await records.getBatchCompletionTargets(activityId, keys);
        for (const key of group.keys()) assert.ok(keys.includes(key));
        for (const key of keys) result.set(key, pairs(group.get(key) || []));
      });
      return result;
    };
    await individual();
    assert.deepEqual(expected.get('job0'), [
      ['job1','assignment:job1'], [null,'assignment:job2'], ['job3','assignment:job3'], [null,'object:orchard']
    ].map(item => JSON.stringify(item)).sort());
    assert.deepEqual(expected.get('job1'), ['[null,"object:orchard"]']);
    assert.deepEqual(expected.get('job772'), []);
    assert.equal((await records.getBatchCompletionTargets(activityId, [])).size, 0);
    const query = t.mock.method(pool, 'query');
    assert.deepEqual(await batches(), expected);
    assert.equal(query.mock.callCount(), 25);
    const [sql, params] = query.mock.calls[0].arguments;
    query.mock.restore();
    await pool.query('ANALYZE TABLE score_records');
    const [plan] = await pool.query('EXPLAIN ' + sql, params);
    const lookups = plan.filter(r => r.table === 'sr').map(({ type, key }) => ({ type, key }));
    assert.equal(lookups.length, 2);
    // 不能只看 EXPLAIN 的 ref。若每个收件人都按活动取全场，实际行读取量会高出数百倍。
    const connection = await pool.getConnection();
    let rowReads;
    try {
      async function reads() {
        const [rows] = await connection.query("SHOW SESSION STATUS LIKE 'Handler_read%'");
        return rows.reduce((sum, item) => sum + Number(item.Value), 0);
      }
      const before = await reads();
      const [sample] = await connection.query(sql, params);
      rowReads = (await reads()) - before;
      t.diagnostic(JSON.stringify({ lookups, rows: sample.length, rowReads }));
      assert.ok(rowReads > 0 && rowReads < 10000, '32 个任职一批的读取量 ' + rowReads);
    } finally {
      connection.release();
    }

    // 在同一连接池交替执行，旧版沿用 8 并发。只记本机结果，不以单轮耗时判断对错。
    const times = { individual: [], batches: [] };
    for (let i = 0; i < 5; i++) {
      for (const run of i % 2 ? [batches, individual] : [individual, batches]) {
        const started = performance.now();
        const result = await run();
        times[run.name].push(Math.round(performance.now() - started));
        if (run === batches) assert.deepEqual(result, expected);
      }
    }
    t.diagnostic(JSON.stringify({ assignments: ids.length, lookups, times }));

    // 使用同一任职目录和活动，另行比较完整待办计算，含规则、范围和已交记录。
    const { getUserScoringTask } = require('../src/modules/scoring/services/scoringTaskService');
    const { listBoundUsersInOrg, getScoringActivityForEvent } = require('../src/modules/audit/models/messageData');
    const users = await listBoundUsersInOrg(org);
    const activity = await getScoringActivityForEvent(activityId, org);
    const now = new Date();
    assert.equal(users.length, ids.length);
    const tasks = batched => work.run(async () => {
      const state = work.getState();
      state.readOnly = true;
      const result = new Map();
      const started = performance.now();
      const handle = async (user, batch) => {
        const actor = { personId: user.person_id, assignmentId: user.assignment_id };
        const task = await getUserScoringTask(user, activity, now, actor, () => true, batch);
        if (task) result.set(user.assignment_id, [task.pendingCount, task.expectedCount, task.dueAt]);
      };
      if (batched) {
        await forEachRecipientBatch(users, async group => {
          const batch = { assignmentIds: group.map(user => user.assignment_id) };
          await forEachConcurrent(group, 4, user => handle(user, batch));
        });
      } else {
        await forEachConcurrent(users, 8, user => handle(user));
      }
      return { result, queries: state.sqlCount, ms: Math.round(performance.now() - started) };
    });
    const runs = [];
    for (let i = 0; i < 3; i++) {
      const a = await tasks(i % 2 === 1);
      const b = await tasks(i % 2 === 0);
      const [before, after] = i % 2 === 0 ? [a, b] : [b, a];
      assert.ok(before.result.size > 0);
      assert.deepEqual(after.result, before.result);
      assert.equal(before.queries - after.queries, ids.length * 2 - 25);
      runs.push({ tasks: after.result.size, queries: [before.queries,after.queries], ms: [before.ms,after.ms] });
    }
    t.diagnostic(JSON.stringify({ runs }));
  });
}));
