'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const mysql = require('mysql2/promise');
const express = require('express');
const publicationCopy = require('../src/locales/zh-CN/generated/modules/scoring/routes/publications');

async function checkPublicationGrades(call, base, scores) {
  scores.set('object-a', { finalScore: 89.992 });
  scores.set('object-b', { finalScore: 90 });
  const numeric = await call('getPublicResults', { activityId: 'objects' });
  assert.equal(numeric.groups[0].members[0].finalScore, '89.992');

  // 配置顺序不同于分数顺序，80 分重叠，79.78 至 79.80 刻意留空。
  const gradeBands = [
    [90, 100, 'A'], [79.80, 80, 'First'], [80, 89.99, 'B'], [0, 79.78, 'C'], [-10, -0.01, 'D']
  ].map(([minScore, maxScore, gradeName]) => ({ minScore, maxScore, gradeName }));
  const result = await call('savePubViewRule', { ...base, clauses: [{ scopeType: 'all_objects', displayMode: 'grade', gradeBands }] });
  assert.equal(result.status, 'success', JSON.stringify(result));
  for (const [left, right, expected, batch] of [
    [89.992, 90, ['B', 'A'], false],
    [89.999, 89.99, ['B', 'B'], true],
    [-0.001, 0, ['D', 'C'], false],
    [79.799, 80, ['', 'First'], true],
    [-10.001, 100.001, ['', ''], false],
    [89.991, null, ['B'], true]
  ]) {
    scores.set('object-a', { finalScore: left });
    scores.set('object-b', { finalScore: right, hasFinalScore: right !== null });
    const response = await call('getPublicResults', { activityId: 'objects', batch });
    assert.equal(response.status, 'success', JSON.stringify(response));
    const rows = response.groups[0].members.slice().sort((a, b) => a.objectId.localeCompare(b.objectId));
    assert.deepEqual(rows.map(row => row.displayFacts.gradeName), expected);
    assert.deepEqual(rows.map(row => row.grade), expected.map(name => name || publicationCopy.copy_201bb379be));
    assert.ok(rows.every(row => !Object.hasOwn(row, 'finalScore') && !Object.hasOwn(row, 'sortScore')));
  }
}

test('object publication HTTP saves, scoped designations and frozen history persist atomically', async () => {
  const host = process.env.DEPLOY_TEST_DB_HOST || '127.0.0.1';
  const port = Number(process.env.DEPLOY_TEST_DB_PORT || 3362);
  assert.ok(['127.0.0.1', 'localhost', '::1'].includes(host), 'local isolated database required');
  const database = 'scoring_object_pub_' + process.pid + '_' + Date.now();
  const username = 'score_obj_pub_' + process.pid;
  const password = randomBytes(24).toString('hex');
  const admin = await mysql.createConnection({ host, port, user: process.env.TEST_DB_ADMIN_USER || 'root',
    password: process.env.TEST_DB_ADMIN_PASSWORD || '', multipleStatements: true });
  let pool, listener;
  const originalLoad = Module._load;
  try {
    await admin.query('CREATE DATABASE ?? CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci', [database]);
    await admin.query("CREATE USER ?@'%' IDENTIFIED BY ?", [username, password]);
    await admin.query("GRANT ALL PRIVILEGES ON ??.* TO ?@'%'", [database, username]);
    await admin.query('USE ??', [database]);
    await admin.query(readFileSync(path.join(__dirname, '../db/init.sql'), 'utf8'));
    await admin.query(`CREATE TABLE cache_domain_versions(org_id VARCHAR(64),domain VARCHAR(32),version BIGINT UNSIGNED NOT NULL,PRIMARY KEY(org_id,domain));
      CREATE TABLE IF NOT EXISTS organization_dictionary_locks(org_id VARCHAR(64) PRIMARY KEY);
      INSERT INTO organizations(id,name) VALUES ('org','Org'),('other','Other');
      INSERT INTO departments(id,name,org_id) VALUES ('department','Department','org');
      INSERT INTO identities(id,name,org_id) VALUES ('identity','Identity','org');
      INSERT INTO score_activities(id,name,org_id) VALUES ('objects','Objects','org'),('people','People','org'),('foreign','Foreign','other');
      INSERT INTO result_publications(id,activity_id,is_published,org_id) VALUES ('pub','objects',1,'org'),('person-pub','people',1,'org'),('foreign-pub','foreign',1,'other');`);
    const migration = name => readFileSync(path.join(__dirname, '../db/deploy', name), 'utf8');
    for (const name of ['20261031160000_unified_authorization.sql', '20261110190000_assignment_nature_description.sql', '20261111100000_identity_nature_links.sql', '20261111103000_publication_rule_natures.sql', '20261202220000_scoring_activity_objects.sql', '20261202222000_scoring_object_publications.sql']) {
      await admin.query(migration(name));
      await admin.query(migration(name));
    }
    await admin.query(`UPDATE score_activities SET target_kind='object' WHERE id IN ('objects','foreign');
      INSERT INTO score_activity_objects(id,org_id,activity_id,name,description,group_name) VALUES
      ('object-a','org','objects','Frozen A','Description A','G'),('object-b','org','objects','Frozen B','Description B','H'),
      ('foreign-object','other','foreign','Foreign','Outside','G');`);
    Object.assign(process.env, { DB_HOST: host, DB_PORT: String(port), DB_NAME: database, DB_USER: username, DB_PASSWORD: password });
    pool = require('../src/config/db');
    const participantService = require('../src/modules/scoring/services/participants');
    const actor = { id: 'viewer', assignment_id: 'viewer', person_id: 'person', legacy_hr_id: 'hr', name: 'Viewer',
      assignment_kind: 'staff', department_id: 'department', identity_id: 'identity', org_id: 'org' };
    // Authentication and the personnel directory are fixed fixtures; database writes and scope evaluation use production code.
    const scores = new Map([['object-a', { finalScore: 91 }], ['object-b', { finalScore: 82 }]]);
    const overrides = {
      '../../../core/services/adminRequestContext': { async resolveRequestAdmin() { return { id: 'admin', name: 'Admin', admin_level: 'super_admin' }; } },
      '../../../core/services/authorizationReference': { referenceFromRequest() { return null; } },
      '../models/publicationAuthorization': { async guard() { return () => {}; } },
      '../services/participants': { ...participantService, async listParticipants() { return [actor]; }, async resolveActorParticipant() { return actor; } },
      '../../../core/services/authenticatedContext': { getAuthenticatedContext() { return { role: 'user', personId: 'person', assignmentId: 'viewer' }; } },
      '../../../core/services/currentActor': { async resolveCurrentActor() { return { ok: true, actor: { type: 'user', personId: 'person', assignmentId: 'viewer' } }; } },
      '../services/publicationSummary': { async readPrepared() { return { finalScoreMap: scores, historicalTargets: [], diagnostics: { acceptedRecords: 2, reasons: {} } }; } },
      '../../../core/models/unifiedIdentity': { async lockActiveBusinessSubjects(_connection, rows) { assert.deepEqual(rows, []); } }
    };
    Module._load = function(request, parent, isMain) {
      return Object.hasOwn(overrides, request) ? overrides[request] : originalLoad.call(this, request, parent, isMain);
    };
    const router = require('../src/modules/scoring/routes/publications');
    Module._load = originalLoad;
    const app = express(); app.use(express.json());
    app.use((req, _res, next) => { req.authContext = {}; require('../src/utils/orgContext').orgStorage.run('org', next); });
    app.use('/api', router);
    listener = await new Promise(resolve => { const server = app.listen(0, '127.0.0.1', () => resolve(server)); });
    async function call(action, body) {
      const response = await fetch('http://127.0.0.1:' + listener.address().port + '/api/' + action,
        { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      return response.json();
    }
    const base = { publicationId: 'pub', granteeDepartmentId: 'department', granteeIdentityId: 'identity' };
    let response = await call('savePubViewRule', { ...base, clauses: [{ scopeType: 'specific_objects', objectIds: ['object-a'], displayMode: 'score' }] });
    assert.equal(response.status, 'success', JSON.stringify(response));
    const [[view]] = await admin.query('SELECT * FROM pub_view_rule_clauses WHERE rule_id=?', [response.id]);
    assert.deepEqual(view.object_ids, ['object-a']);
    assert.equal(view.target_identity_id, null);
    response = await call('savePubMeritRule', { ...base, clauses: [{ scopeType: 'specific_objects', objectIds: ['object-a'], quotaLimit: 1 }] });
    assert.equal(response.status, 'success', JSON.stringify(response));
    const [[merit]] = await admin.query('SELECT * FROM pub_merit_rule_clauses WHERE rule_id=?', [response.id]);
    assert.deepEqual(merit.object_ids, ['object-a']);
    const before = async () => JSON.stringify((await admin.query("SELECT * FROM merit_list_designations WHERE org_id='org' ORDER BY id"))[0]);
    response = await call('saveMeritListDesignations', { publicationId: 'pub', clauseIds: [merit.id], designationObjectIds: ['object-a'] });
    assert.equal(response.status, 'success', JSON.stringify(response));
    const [[saved]] = await admin.query("SELECT * FROM merit_list_designations WHERE publication_id='pub'");
    assert.equal(saved.target_object_id, 'object-a');
    assert.equal(saved.target_assignment_id, null);
    assert.equal(saved.target_hr_id, '');
    assert.equal(saved.target_context_snapshot.targetKind, 'object');
    assert.equal(saved.target_context_snapshot.name, 'Frozen A');
    const publicScores = await call('getPublicResults', { activityId: 'objects' });
    assert.equal(publicScores.status, 'success', JSON.stringify(publicScores));
    assert.equal(publicScores.targetKind, 'object');
    assert.equal(publicScores.groups.length, 1);
    assert.deepEqual(publicScores.groups[0].members.map(row => row.objectId), ['object-a']);
    assert.equal(publicScores.groups[0].members[0].assignmentId, undefined);
    assert.equal(publicScores.groups[0].members[0].finalScore, '91.000');
    const publicMerit = await call('getPublicMeritList', { activityId: 'objects' });
    assert.equal(publicMerit.status, 'success', JSON.stringify(publicMerit));
    assert.equal(publicMerit.targetKind, 'object');
    assert.deepEqual(publicMerit.designationCandidates.map(row => row.objectId), ['object-a']);
    assert.equal(publicMerit.meritList[0].targetObjectId, 'object-a');
    // The management read uses the same explicit authentication fixture as writes; scoped SQL and response projection remain real.
    const authorization = require('../src/modules/scoring/models/publicationAuthorization');
    const originalRead = authorization.read;
    let allowed = true;
    authorization.read = async (orgId, _reference, activityId, options = {}) => {
      if (!allowed) throw Object.assign(new Error('denied'), { code: 'authorization_forbidden' });
      const [rows] = await pool.query('SELECT * FROM result_publications WHERE activity_id=? AND org_id=?', [activityId, orgId]);
      return rows[0] ? { ...rows[0], ...(options.includeAccess ? { access: { update: true, delete: false, export: false } } : {}) } : null;
    };
    try {
      const management = await call('getResultPublication', { activityId: 'objects' });
      assert.equal(management.status, 'success', JSON.stringify(management));
      assert.equal(management.targetKind, 'object');
      assert.deepEqual(management.objectCandidates.map(row => row.id), ['object-a', 'object-b']);
      assert.equal(management.configurationCandidates.objects.length, 2);
      assert.equal(management.objectCandidates.some(row => row.id === 'foreign-object'), false);
      assert.equal(management.meritListDesignations[0].targetObjectId, 'object-a');
      await admin.query("INSERT INTO score_activities(id,name,target_kind,org_id) VALUES ('empty-objects','Empty','object','org')");
      const empty = await call('getResultPublication', { activityId: 'empty-objects' });
      assert.equal(empty.targetKind, 'object');
      assert.equal(empty.publication, null);
      assert.deepEqual(empty.objectCandidates, []);
      allowed = false;
      const denied = await call('getResultPublication', { activityId: 'objects' });
      assert.equal(denied.status, 'forbidden');
      assert.equal(denied.objectCandidates, undefined);
    } finally { authorization.read = originalRead; }
    const stable = await before();
    response = await call('saveMeritListDesignations', { publicationId: 'pub', clauseIds: [merit.id], designationObjectIds: ['object-b'] });
    assert.equal(response.status, 'out_of_scope', JSON.stringify(response));
    assert.equal(await before(), stable);
    response = await call('saveMeritListDesignations', { publicationId: 'pub', clauseIds: [merit.id], designationObjectIds: ['object-a', 'foreign-object'] });
    assert.equal(response.status, 'invalid_hr', JSON.stringify(response));
    assert.equal(await before(), stable);
    await admin.query("UPDATE score_activity_objects SET name='Renamed A' WHERE id='object-a'");
    const frozen = require('../src/modules/scoring/services/publicationAssignments').buildDesignationPresentation(saved);
    assert.equal(frozen.name, 'Frozen A');
    assert.equal(frozen.targetAssignmentId, undefined);
    const counts = async () => (await admin.query("SELECT COUNT(*) AS n FROM pub_view_rules WHERE org_id='org'"))[0][0].n;
    const count = await counts();
    response = await call('batchSavePubViewRules', { rules: [
      { ...base, clauses: [{ scopeType: 'object_groups', groupNames: ['G'] }] },
      { ...base, publicationId: 'person-pub', clauses: [{ scopeType: 'specific_objects', objectIds: ['object-a'] }] }
    ] });
    assert.equal(response.status, 'invalid_params', JSON.stringify(response));
    assert.equal(await counts(), count);
    const [[unchanged]] = await admin.query('SELECT * FROM pub_view_rule_clauses WHERE id=?', [view.id]);
    assert.deepEqual(unchanged.object_ids, ['object-a']);
    response = await call('savePubViewRule', { ...base, publicationId: 'foreign-pub', clauses: [{ scopeType: 'all_objects' }] });
    assert.equal(response.status, 'invalid_params');
    response = await call('savePubViewRule', { ...base, clauses: [{ scopeType: 'all_people' }] });
    assert.equal(response.status, 'invalid_params');
    response = await call('saveMeritListDesignations', { publicationId: 'pub', clauseIds: [merit.id], designationObjectIds: ['object-a'] });
    assert.equal(response.status, 'success', JSON.stringify(response));
    await checkPublicationGrades(call, base, scores);
  } finally {
    Module._load = originalLoad;
    if (listener) await new Promise(resolve => listener.close(resolve));
    if (pool) await pool.end();
    await admin.query('DROP DATABASE IF EXISTS ??', [database]);
    await admin.query("DROP USER IF EXISTS ?@'%'", [username]);
    await admin.end();
  }
});
