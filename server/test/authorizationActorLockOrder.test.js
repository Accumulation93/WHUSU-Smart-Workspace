'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { loadActor } = require('../src/core/models/authorizationIdentity');

const reference = {
  accountId: 'account',
  personId: 'person',
  sessionId: 'session',
  contextId: 'context',
  organizationId: 'org'
};

test('事务先取组织锁，再按原会话核对账号、人员与工作角色，不接受过期会话', async () => {
  const calls = [];
  const connection = {
    async query(sql, params) {
      calls.push({ sql, params });
      return calls.length === 1 ? [[{ id: 'org' }]] : [[]];
    }
  };
  assert.equal(await loadActor(connection, reference, true), null);
  assert.equal(calls.length, 2);
  assert.match(calls[0].sql, /FROM organizations WHERE id\s*=\s*\? FOR UPDATE/);
  assert.deepEqual(calls[0].params, [reference.organizationId]);
  assert.match(calls[1].sql, /JOIN persons p/);
  assert.match(calls[1].sql, /JOIN auth_sessions s/);
  assert.match(calls[1].sql, /s\.revoked_at IS NULL AND s\.expires_at > UTC_TIMESTAMP\(3\) FOR UPDATE/);
  assert.deepEqual(calls[1].params, [
    reference.accountId, reference.personId, reference.sessionId, reference.contextId, reference.organizationId
  ]);
});

test('组织不存在时不查个人。普通读取不新增查询和锁', async () => {
  const calls = [];
  const connection = { async query(sql) { calls.push(sql); return [[]]; } };
  assert.equal(await loadActor(connection, reference, true), null);
  assert.equal(calls.length, 1);
  assert.doesNotMatch(calls[0], /persons/);
  assert.equal(await loadActor(connection, reference), null);
  assert.equal(calls.length, 2);
  assert.match(calls[1], /JOIN persons p/);
  assert.doesNotMatch(calls[1], /FOR UPDATE|FOR SHARE/);
});
