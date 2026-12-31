'use strict';
const assert = require('node:assert/strict');
const Module = require('node:module');
const { projectFields } = require('../src/core/services/authorizationPolicy');
const original = Module._load;
let purpose = 'activities';
let actor = { active: true, role: 'admin' };
const activity = { id: 'activity', name: 'Name', description: 'Restricted description', target_kind: 'object',
  location_policy_json: { enabled: true, latitude: 30, longitude: 114, radiusMeters: 200 } };
const connection = { async query(sql) {
  if (sql.includes('FROM score_activities')) return [[activity]];
  return [[]];
} };
Module._load = function(name, parent, main) {
  if (name.endsWith('/config/db')) return { withTransaction: work => work(connection) };
  if (name === '../../../core/models/authorizationIdentity') return { loadActor: async () => actor };
  if (name === '../../../core/models/systemConfig') return { get: async () => ({ timezone: 8 }) };
  if (name === '../../../core/services/authorizationSession') return { async createActorAuthorizationSession(conn, lockedActor, options) {
    assert.equal(conn, connection);
    assert.equal(lockedActor, actor);
    assert.equal(options.lock, true);
    return {
      check: input => ({ allowed: purpose !== 'rules' || input.capability.startsWith('scoring.rules.'), fields: purpose === 'activities' ? ['name'] : null }),
      project: projectFields
    };
  } };
  return original.call(this, name, parent, main);
};
const directory = require('../src/modules/scoring/models/activityDirectory');
(async () => {
  try {
    let rows = await directory.list({ organizationId: 'org' }, purpose);
    assert.equal(rows[0].name, 'Name');
    for (const key of ['description','startDate','endDate','isCurrent','isPaused','requiresLocation','targetKind']) assert(!Object.hasOwn(rows[0], key), key);
    purpose = 'rules';
    rows = await directory.list({ organizationId: 'org' }, purpose);
    assert.equal(rows[0].name, 'Name'); assert.equal(rows[0].targetKind, 'object');
    assert.equal(rows[0].activityStatus, 'open');
    assert(!Object.hasOwn(rows[0], 'description')); assert(!Object.hasOwn(rows[0], 'requiresLocation'));
    purpose = '';
    actor = { active: true, role: 'user', assignment: { id: 'assignment' } };
    rows = await directory.list({ organizationId: 'org' });
    assert.equal(rows[0].requiresLocation, true);
    activity.visibility_json = { mode: 'specified', assignmentIds: [] };
    assert.deepEqual(await directory.list({ organizationId: 'org' }), []);
    actor = null;
    await assert.rejects(directory.list({ organizationId: 'org' }, 'results'), { code: 'authorization_forbidden' });
    console.log('活动目录字段限制、独立规则选择器和普通端隐藏/定位提示通过');
  } finally { Module._load = original; }
})().catch(error => { console.error(error); process.exitCode = 1; });
