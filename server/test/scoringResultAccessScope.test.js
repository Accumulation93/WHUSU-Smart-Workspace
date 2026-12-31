'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

function fixture(t, { versioned = true } = {}) {
  const state = { revision: 4, org: '36', global: '2', denied: [], sql: [], nextRevision: 1 };
  const reference = { organizationId: 'org' };
  const row = { id: 'record', revision_number: 1, target_assignment_id: 'assignment', target_person_id: 'person',
    target_context_snapshot: { organizationId: 'org', assignmentId: 'assignment', departmentId: 'historical' } };
  const connection = { async query(sql, args) {
    state.sql.push({ sql, args });
    return [(state.records || [row]).map(item => ({ ...item, revision_number: state.nextRevision }))];
  } };
  const accessPath = require.resolve('../src/modules/scoring/models/resultAuthorization');
  const originals = new Map();
  function replace(path, exports) {
    const id = require.resolve(path);
    originals.set(id, require.cache[id]);
    if (exports) require.cache[id] = { id, filename: id, loaded: true, exports };
    else delete require.cache[id];
  }
  t.after(() => {
    for (const [id, original] of originals) {
      if (original) require.cache[id] = original;
      else delete require.cache[id];
    }
  });
  replace('../src/config/db', { withTransaction: callback => callback(connection) });
  replace('../src/core/models/cacheVersions', { async ensureReady() { if (!versioned) throw new Error('incomplete'); } });
  replace('../src/modules/scoring/models/scoreProjection', { getRevision: async () => ({ org: state.org, global: state.global }) });
  replace('../src/modules/scoring/services/submissionQueue', { waitForSubmissions: async () => {} });
  replace('../src/core/services/authorizationSession', { async createAuthorizationSession(conn, ref, opts) {
    assert.equal(conn, connection);
    assert.equal(ref, reference);
    assert.equal(opts.lock, true);
    return { mode: 'enforced', revision: state.revision, hasExplicitEntry: () => true,
      check: ({ capability, resource }) => {
        assert.equal(resource.organizationId, 'org');
        if (resource.id === 'record') assert.equal(resource.assignment.departmentId, 'historical');
        return { allowed: !state.denied.includes(capability) };
      } };
  } });
  replace('../src/modules/scoring/models/scoreRecord');
  replace(accessPath);
  const access = require(accessPath);
  return { reference, state, read: (scope, action = 'read') => access.read(reference, 'activity', action, scope) };
}

test('个人名单与答卷只核对本次命中的历史记录，不二次加载活动目录', async t => {
  const { state, read } = fixture(t);
  const target = await read({ targetId: 'assignment' });
  assert.equal(target.record('record'), true);
  assert.equal(target.record('other'), false);
  assert.equal(await target.confirm(), true);
  assert.equal(state.sql.length, 1);
  assert.match(state.sql[0].sql, /target_assignment_id\s*=\s*\?/);
  assert.match(state.sql[0].sql, /target_person_id\s*=\s*\?/);
  assert.match(state.sql[0].sql, /target_id\s*=\s*\?/);
  assert.ok(state.sql[0].args.includes('assignment'));
  const detail = await read({ recordId: 'record' });
  assert.equal(await detail.confirm(), true);
  assert.equal(state.sql.length, 2);
  assert.deepEqual(state.sql[1].args, ['org', 'activity', 'record']);
  const overview = await read();
  assert.equal(await overview.confirm(), true);
  assert.equal(state.sql.length, 3);
  assert.deepEqual(state.sql[2].args, ['org', 'activity']);
});

test('同一版本的授权到期、客观分或目录变动不能沿用旧判断', async t => {
  const { state, read } = fixture(t);
  const old = await read({ recordId: 'record' });
  state.denied = ['scoring.results.read'];
  assert.equal(await old.confirm(), false);
  const denied = await read({ recordId: 'record' });
  assert.equal(denied.record('record'), false);
  state.denied = [];
  assert.equal(await denied.confirm(), false);
  const newer = await read();
  state.org = '37';
  assert.equal(await newer.confirm(), false);
  const directory = await read();
  state.global = '3';
  assert.equal(await directory.confirm(), false);
  const target = await read();
  assert.equal(target.task({ assignmentId: 'other' }), true);
  state.denied = ['scoring.tasks.read'];
  assert.equal(await target.confirm(), false);
});

test('旧库触发器未配齐时，原始答卷版本变化仍会阻止响应', async t => {
  const { state, read } = fixture(t, { versioned: false });
  const detail = await read({ recordId: 'record' });
  assert.deepEqual(state.sql[0].args, ['org', 'activity']);
  state.nextRevision++;
  assert.equal(await detail.confirm(), false);
  assert.equal(state.sql.length, 2);
});

test('全场导出或任务不能借明细条件缩小核验范围，导出前撤权仍被拒绝', async t => {
  const { reference, state, read } = fixture(t);
  const { authorizedResultRead } = require('../src/modules/scoring/services/authorizedResultRead');
  const res = { status() { return this; }, json: data => data };
  const req = { unifiedAuthorization: { reference }, body: { activityId: 'activity', dataType: 'recordDetail', recordId: 'record' } };
  const handle = (request, response) => response.json({ status: 'success' });
  for (const action of ['read', 'export']) {
    const output = await authorizedResultRead(action, handle)(req, res);
    assert.equal(output.status, 'success');
    assert.deepEqual(state.sql.at(-1).args, ['org', 'activity']);
  }
  await authorizedResultRead('read', handle, { allowDetailScope: true })(req, res);
  assert.deepEqual(state.sql.at(-1).args, ['org', 'activity', 'record']);
  const file = await read({ recordId: 'record' }, 'export');
  assert.deepEqual(state.sql.at(-1).args, ['org', 'activity']);
  assert.equal(file.beginTaskExport(), true);
  assert.equal(file.task({ assignmentId: 'source' }), true);
  state.denied = ['scoring.tasks.export'];
  await assert.rejects(file.confirm(), { code: 'authorization_forbidden' });
});

test('个人任务只加载同一任职的计分资料，同时完整复核活动内的所有记录', async t => {
  const { state, read } = fixture(t);
  const task = { scorerKey: 'first' };
  const record = (id, scorer) => ({
    id, scorer_assignment_id: scorer, scorer_subject_key: 'assignment:' + scorer, scorer_person_id: 'same-person'
  });
  state.records = [record('one', 'first'), record('two', 'second'), record('three', 'first')];
  const access = await read(task);
  assert.deepEqual(access.scorerRecordIds, ['one', 'three']);
  assert.deepEqual(access.records(state.records), state.records);
  assert.match(state.sql[0].sql, /scorer_assignment_id,scorer_subject_key/);
  assert.deepEqual(state.sql[0].args, ['org', 'activity']);
  const empty = await read({ scorerKey: 'empty' });
  assert.deepEqual(empty.scorerRecordIds, ['one']);
  assert.equal((await read(task, 'export')).scorerRecordIds, null);
  assert.equal((await read()).scorerRecordIds, null);
  state.records[1].scorer_subject_key = 'person:same-person';
  assert.equal((await read(task)).scorerRecordIds, null);
  state.records[1] = record('two', 'second');
  state.records[1].scorer_assignment_id = null;
  assert.equal((await read(task)).scorerRecordIds, null);
  state.org = '37';
  assert.equal(await access.confirm(), false);
});

test('无事务版本保护时个人任务仍核对整场答卷，回复前逐行确认版本', async t => {
  const { state, read } = fixture(t, { versioned: false });
  state.records = [{ id: 'only', scorer_assignment_id: 'first', scorer_subject_key: 'assignment:first' }];
  const access = await read({ scorerKey: 'first' });
  assert.equal(access.scorerRecordIds, null);
  state.nextRevision++;
  assert.equal(await access.confirm(), false);
  assert.equal(state.sql.length, 2);
});
