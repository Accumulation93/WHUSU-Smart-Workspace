'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
require.cache[require.resolve('../src/config/db')] = { loaded: true, exports: {} };
const identity = require('../src/core/models/authorizationIdentity');
const auth = require('../src/core/services/authorizationSession');
const { requireSubmissionActivity } = require('../src/modules/scoring/models/scoringLocation');
const { checkTarget } = require('../src/modules/scoring/models/participationAuthorization');

test('提交只取一次已锁定的活动和身份，逐项核对目标、动作、会话及组织', async t => {
  const req = { authAccount: { id: 'a', personId: 'p' }, authSession: { id: 's' },
    authContext: { role: 'user', contextId: 'c', organizationId: 'o', personId: 'p' }, body: {} };
  let reads = 0, expired = false;
  const activity = { id: 'activity', org_id: 'o', target_kind: 'person' };
  const db = { async query(sql, params) {
    if (sql.includes('FROM auth_sessions')) {
      assert.deepEqual(params, ['s', 'a', 'o', 'c']);
      assert.match(sql, /expires_at>UTC_TIMESTAMP\(3\) FOR UPDATE/);
      return [expired ? [] : [{ id: 's' }]];
    }
    assert.match(sql, /^SELECT \* FROM score_activities .*FOR UPDATE$/);
    assert.deepEqual(params, ['o', 'activity']);
    reads++;
    return [[activity]];
  } };
  const load = t.mock.method(identity, 'loadActor', async (connection, ref, lock) => {
    assert.equal(connection, db);
    assert.equal(lock, true);
    return { ...ref, active: true, assignment: { id: 'assignment' } };
  });
  const authorize = t.mock.method(auth, 'createActorAuthorizationSession', async (connection, actor, options) => {
    assert.equal(connection, db);
    assert.equal(actor.accountId, 'a');
    assert.equal(options.lock, true);
    return { check: ({ resource, capability }) => ({
      allowed: resource.organizationId === 'o' && resource.id === 'target' && !capability.endsWith('.update')
    }) };
  });
  const locked = await requireSubmissionActivity(db, req, 'o', 'activity');
  assert.equal(locked.activity, activity);
  const verify = (actor, action, target = 'target') => checkTarget(req, db, 'o', { id: target }, action, actor);
  const permitted = await verify(locked.actor, 'create');
  assert.equal(permitted({ id: 'target' }), true);
  assert.equal(permitted({ id: 'other' }), false);
  await assert.rejects(verify(locked.actor, 'update'), { code: 'authorization_forbidden' });
  await assert.rejects(verify(locked.actor, 'create', 'other'), { code: 'authorization_forbidden' });
  for (const key of ['accountId', 'sessionId', 'contextId', 'personId', 'organizationId']) {
    await assert.rejects(verify({ ...locked.actor, [key]: 'other' }, 'create'), { code: 'authorization_forbidden' });
  }
  expired = true;
  await assert.rejects(verify(locked.actor, 'create'), { code: 'authorization_forbidden' });
  assert.equal(authorize.mock.callCount(), 3);
  assert.equal(load.mock.callCount(), 1);
  assert.equal(reads, 1);
  load.mock.mockImplementation(async () => null);
  await assert.rejects(requireSubmissionActivity(db, req, 'o', 'activity'), { code: 'authorization_forbidden' });
});
