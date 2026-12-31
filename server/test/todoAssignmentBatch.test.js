'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const work = require('../src/utils/requestWork');
const organizationId = 'org';
const start = Date.parse('2026-12-01T08:00:00.000Z');
const actors = Array.from({ length: 760 }, (_, i) => {
  const personId = 'p' + Math.floor(i / 2);
  return { organizationId, personId, role: 'user', active: true,
    assignment: { id: 'job' + i, organizationId, personId, active: true } };
});
const rules = Array.from({ length: 40 }, (_, group) => ({
  policy: {
    id: 'rule' + group, organizationId, enabled: true, effect: 'deny', fields: null,
    subjects: [{ kind: 'assignments', ids: actors.slice(group * 19, group * 19 + 19).map(a => a.assignment.id) }],
    capabilities: ['scoring.participation.create'],
    scopes: [{ kind: 'records', ids: ['x' + group % 2] }],
    startsAt: new Date(start + 190).toISOString(), endsAt: new Date(start + 570).toISOString()
  }
}));
const targets = ['x0', 'x1'].map(id => ({ id, type: 'scoring.participation', organizationId }));

function mock(path, exports) {
  const id = require.resolve('../src/' + path);
  require.cache[id] = { id, filename: id, loaded: true, exports };
}
let state;
mock('config/db', { withTransaction: run => run({}) });
mock('core/models/authorizationIdentity', {
  loadEffectiveAssignmentsForAuthorization: async (connection, org, ids) => {
    assert.equal(org, organizationId);
    const selected = new Set(ids);
    return actors.filter(a => selected.has(a.assignment.id));
  },
  loadMessageActor: async (connection, reference, id) => actors.find(a => a.assignment.id === id)
});
mock('core/models/authorization', { read: async () => state });
const policy = require('../src/core/services/authorizationPolicy');
const session = require('../src/core/services/authorizationSession');
const { CATALOG } = require('../src/core/services/authorizationCatalog');
const calls = { prepared: 0, tracked: 0, evaluated: 0 };
function counted(key, fn) {
  return (...args) => {
    calls[key]++;
    return fn(...args);
  };
}
mock('core/services/authorizationPolicy', { ...policy,
  preparePolicies: counted('prepared', policy.preparePolicies), evaluate: counted('evaluated', policy.evaluate) });
mock('core/services/authorizationSession', { ...session,
  trackAuthorizationBoundaries: counted('tracked', session.trackAuthorizationBoundaries) });
const { prepareRelatedAssignments, prepareRelated } = require('../src/modules/audit/models/todoAuthorization');

test('群发只准备一份规则，按每个任职的时刻和目标逐项对照原计算', async t => {
  calls.prepared = calls.tracked = calls.evaluated = 0;
  state = { mode: 'enforced', rules };
  let now = start;
  t.mock.method(Date, 'now', () => now++);
  const batch = await work.run(async () => {
    const entries = await prepareRelatedAssignments(organizationId, actors.map(a => a.assignment.id));
    assert.equal(work.getState().nextBusinessBoundary, start + 190);
    return entries;
  });
  assert.equal(batch.size, actors.length);
  assert.equal(now, start + actors.length);
  const allowed = [0, 0];
  for (const [i, actor] of actors.entries()) {
    const entry = batch.get(actor.assignment.id);
    assert.equal(entry.personId, actor.personId);
    const prepared = policy.preparePolicies(rules.map(row => row.policy), CATALOG);
    for (const [index, resource] of targets.entries()) {
      const expected = ['read', 'create'].every(action => policy.evaluate({
        actor, resource, catalog: CATALOG, prepared, now: start + i, capability: resource.type + '.' + action,
        businessAllowed: true, businessGranted: true
      }).allowed);
      const actual = entry.allowed(resource);
      assert.equal(actual, expected, actor.assignment.id + '/' + resource.id);
      allowed[index] += Number(actual);
    }
  }
  assert.deepEqual(allowed, [570, 570]);
  assert.deepEqual({ ...calls }, { prepared: 1, tracked: 1, evaluated: 3040 });
});

test('同一请求的下一批和个人待办分别读取当时规则', async t => {
  t.mock.method(Date, 'now', () => start + 300);
  const id = actors[0].assignment.id;
  await work.run(async () => {
    work.getState().readOnly = true;
    state = { mode: 'enforced', rules };
    const first = await prepareRelatedAssignments(organizationId, [id]);
    state = { mode: 'enforced', rules: [] };
    const next = await prepareRelatedAssignments(organizationId, [id]);
    const personal = await prepareRelated(organizationId, id, {});
    assert.equal(first.get(id).allowed(targets[0]), false);
    assert.equal(next.get(id).allowed(targets[0]), true);
    assert.equal(personal(targets[0]), true);
  });
});

test('同批中时钟回拨时仍追踪最早的生效边界', async t => {
  state = { mode: 'enforced', rules };
  const times = [start + 300, start + 100];
  t.mock.method(Date, 'now', () => times.shift());
  await work.run(async () => {
    const entries = await prepareRelatedAssignments(organizationId, ['job0', 'job1']);
    assert.equal(entries.get('job0').allowed(targets[0]), false);
    assert.equal(entries.get('job1').allowed(targets[0]), true);
    assert.equal(work.getState().nextBusinessBoundary, start + 190);
  });
});
