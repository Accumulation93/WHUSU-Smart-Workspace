'use strict';

const assert = require('node:assert/strict');
const { buildWorkbookBuffer } = require('../../src/utils/excelFile');
const { buildRows, parseRows } = require('../../src/modules/scoring/utils/objectiveScoreTable');
const copy = require('../../src/locales/zh-CN/objectiveScoring');
const publication = require('../../src/modules/scoring/services/publicationSummary');

// 使用授权集成测试的临时组织、账号和两个真实岗位。切换同一个账号的工作角色，验证导入权不串岗。
module.exports = async function verifyObjectiveScores({ admin, post, activityId, otherActivityId, setUserFixture }) {
  const first = 'assignment';
  const second = 'second-assignment';
  const orgId = 'org';
  const save = 'saveObjectiveScoreItem';
  const load = 'getObjectiveScoreOptions';
  const upload = 'importObjectiveScores';
  const parse = 'parseObjectiveScoreFile';
  const remove = 'deleteObjectiveScoreItem';

  async function asRole(subjectId) {
    const asAdmin = subjectId === 'grant';
    await admin.query('UPDATE auth_sessions SET context_type=?, context_subject_id=?, role=? WHERE id=?',
      [asAdmin ? 'admin' : 'assignment', subjectId, asAdmin ? 'admin' : 'user', 'session']);
    setUserFixture(!asAdmin);
  }
  async function request(route, body) {
    const response = await post(route, { activityId, ...body });
    const data = await response.json();
    assert(response.status < 500, route + ' ' + JSON.stringify(data));
    return data;
  }
  async function success(route, body) {
    const data = await request(route, body);
    assert.equal(data.status, 'success', route + ' ' + JSON.stringify(data));
    return data;
  }
  async function refused(route, body, reason) {
    const data = await request(route, body);
    assert.notEqual(data.status, 'success', route);
    if (reason) assert.equal(data.reason, reason, route + ' ' + JSON.stringify(data));
    return data;
  }
  async function publishedScores() {
    const result = await publication.calculate(admin, activityId, orgId);
    assert.equal(result.diagnostics.totalRecords, 0);
    return new Map(result.scores);
  }
  async function version() {
    const [rows] = await admin.query('SELECT version FROM cache_domain_versions WHERE org_id=? AND domain=?', [orgId, 'scoring']);
    return rows.length ? Number(rows[0].version) : 0;
  }

  const config = { name: 'objective-a', importerKind: 'assignment', importerId: second,
    scope: 'selected', targetIds: [first, second], weight: 1 };
  const directory = await success(load, {});
  assert(directory.members.some(row => row.assignmentId === second));
  assert(directory.admins.some(row => row.id === 'grant'));
  assert(!/student_?id|fixture/i.test(JSON.stringify(directory)));

  await admin.query('INSERT INTO score_activities(id,name,org_id) VALUES (?,?,?)', ['foreign-activity', 'foreign', 'other']);
  await refused(save, { ...config, activityId: 'foreign-activity', orgId: 'other' });
  assert.equal((await admin.query('SELECT COUNT(*) AS n FROM score_objective_items WHERE org_id=?', ['other']))[0][0].n, 0);
  await admin.query('DELETE FROM score_activities WHERE org_id=? AND id=?', ['other', 'foreign-activity']);
  await refused(save, { ...config, weight: 0 }, 'invalidWeight');
  await refused(save, { ...config, importerId: 'missing' }, 'invalidImporter');
  await refused(save, { ...config, targetIds: [first, 'missing'] }, 'invalidScope');
  const created = await success(save, config);
  const itemId = created.itemId;
  assert(itemId && created.revision > 0);
  await refused(save, { ...config, name: ' objective-a ' }, 'duplicateName');
  await refused(load, { itemId, activityId: otherActivityId });

  const row = (targetId, score, rowNumber = 2) => ({ targetId, score, rowNumber });
  const initial = { itemId, revision: created.revision, rows: [row(first, 60), row(second, 0, 3)], confirm: true };
  await refused(upload, initial, 'forbidden');
  await asRole(first);
  await refused(upload, { ...initial, importerId: second, role: 'admin' }, 'forbidden');
  assert.equal((await success('listObjectiveScoreItems', {})).items.length, 0);
  await asRole(second);
  await refused(save, { ...config, itemId, revision: created.revision }, 'forbidden');
  await refused(remove, { itemId, revision: created.revision }, 'forbidden');
  const listing = await success('listObjectiveScoreItems', {});
  const visible = listing.items.find(item => item.id === itemId);
  assert(visible && visible.canImport && !visible.canManage && visible.importedCount === 0);
  assert.equal(visible.weight, 1);
  const options = await success(load, { itemId });
  assert.deepEqual(options.targets.map(target => target.id).sort(), [first, second].sort());
  assert.equal((options.members || []).length + (options.admins || []).length, 0);
  assert(!/student_?id|fixture/i.test(JSON.stringify(options)));

  // 与两端共用的模板工具生成工作簿。普通成员只能解析自己被指定导入的项目。
  const table = buildRows([first, second].map(id => options.targets.find(target => target.id === id)), copy);
  table[1][2] = '60';
  table[2][2] = '0';
  const file = { itemId, fileName: 'objective.xlsx', fileBase64: (await buildWorkbookBuffer('scores', table)).toString('base64') };
  const parsed = await success(parse, file);
  const sheet = parsed.sheets[0];
  const payload = parseRows([sheet.headers, ...sheet.rows], copy);
  assert.deepEqual(payload.rows, initial.rows);
  const sparse = await buildWorkbookBuffer('scores', [table[0], table[1], [], table[2]]);
  const sparseSheet = (await success(parse, { ...file, fileBase64: sparse.toString('base64') })).sheets[0];
  assert.deepEqual(parseRows([sparseSheet.headers, ...sparseSheet.rows], copy).rows, [row(first, 60), row(second, 0, 4)]);
  const before = await version();
  const preview = await success(upload, { ...initial, rows: payload.rows, confirm: false });
  assert.equal(preview.count, 2);
  assert.equal(preview.overwrittenCount, 0);
  assert.equal(await version(), before);
  const scores = async () => Object.fromEntries((await success(load, { itemId })).targets.map(target => [target.id, target.score]));
  assert.deepEqual(await scores(), { [first]: null, [second]: null });
  const committed = await success(upload, { ...initial, rows: payload.rows });
  assert(committed.revision > initial.revision);
  assert(await version() > before);
  assert.deepEqual(await scores(), { [first]: 60, [second]: 0 });
  assert.equal((await publishedScores()).get(second).finalScore, 0);
  await refused(upload, initial, 'changed');

  const update = { ...initial, revision: committed.revision };
  const committedVersion = await version();
  for (const [invalid, reason] of [[row(second, -1, 9), 'invalidRow'], [row(first, 2, 9), 'duplicateRow'],
    [row('missing', 2, 9), 'outOfScope']]) {
    const failure = await refused(upload, { ...update, rows: [row(first, 12), invalid] }, reason);
    assert.equal(failure.rowNumber, 9);
  }
  // 在隔离库主动阻断项目版本写入。事务失败后，分值、项目版本和缓存版本都应保持原值。
  await admin.query("CREATE TRIGGER fixture_objective_rollback BEFORE UPDATE ON score_objective_items FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='isolated rollback'");
  try {
    const failed = await post(upload, { activityId, ...update, rows: [row(first, 33), row(second, 44, 3)] });
    const result = await failed.json();
    assert.equal(result.status, 'error');
    assert(result.message && !result.message.includes('isolated rollback'));
  } finally {
    await admin.query('DROP TRIGGER fixture_objective_rollback');
  }
  assert.equal(await version(), committedVersion);
  assert.deepEqual(await scores(), { [first]: 60, [second]: 0 });

  table[1][2] = '80';
  table[2][2] = '';
  const replacement = { ...update, rows: parseRows(table, copy).rows };
  assert.deepEqual(replacement.rows, [row(first, 80)]);
  const replacePreview = await success(upload, { ...replacement, confirm: false });
  assert.equal(replacePreview.overwrittenCount, 1);
  // 两次确认基于同一版本，只能有一次成功。
  const concurrent = await Promise.all([request(upload, replacement), request(upload, replacement)]);
  assert.equal(concurrent.filter(data => data.status === 'success').length, 1);
  assert.equal(concurrent.filter(data => data.reason === 'changed').length, 1);
  const revision = concurrent.find(data => data.status === 'success').revision;
  assert.deepEqual(await scores(), { [first]: 80, [second]: 0 });
  const current = (await success('listObjectiveScoreItems', {})).items.find(item => item.id === itemId);
  assert.equal(current.importedCount, 2);
  assert.equal(current.revision, revision);
  const totals = await publishedScores();
  assert.equal(totals.get(first).finalScore, 80);
  assert.equal(totals.get(second).finalScore, 0);

  await asRole('grant');
  const reassigned = { ...config, importerKind: 'admin', importerId: 'grant', weight: 0.25 };
  const changed = await success(save, { ...reassigned, itemId, revision });
  await asRole(second);
  await refused(parse, file, 'forbidden');
  await refused(upload, { ...initial, revision: changed.revision }, 'forbidden');
  await asRole('grant');
  const extra = await success(save, { ...reassigned, name: 'objective-b', targetIds: [first], weight: 2 });
  const missing = await publishedScores();
  assert.equal(missing.get(first).hasFinalScore, false);
  assert.equal(missing.get(first).finalScore, null);
  assert.equal(missing.get(second).finalScore, 0);
  const extraImport = await success(upload, { itemId: extra.itemId, revision: extra.revision, rows: [row(first, 4.5)], confirm: true });
  assert.equal((await publishedScores()).get(first).finalScore, 29);

  const overview = await success('getScoreResults', { dataType: 'overview', nocache: true });
  const firstRow = overview.overviewRows.find(entry => entry.targetId === first);
  assert.equal(firstRow.finalScore, 29);
  assert.equal(firstRow.submittedScorerCount, 0);
  assert.deepEqual(firstRow.objectiveItems.map(entry => entry.contributionScore).sort((a, b) => a - b), [9, 20]);
  assert.equal(overview.stats.recordCount, 0);

  await admin.query('INSERT INTO result_publications(id,activity_id,org_id,is_published) VALUES (?,?,?,?)',
    ['objective-publication', activityId, orgId, 1]);
  const active = { itemId, revision: changed.revision };
  await refused(upload, { ...active, rows: [row(first, 1)], confirm: true }, 'locked');
  await refused(save, { ...reassigned, ...active, weight: 2 }, 'locked');
  await refused(remove, active, 'locked');
  assert.equal((await publishedScores()).get(first).finalScore, 29);
  await admin.query('DELETE FROM result_publications WHERE org_id=? AND activity_id=?', [orgId, activityId]);

  const narrow = { ...reassigned, ...active, targetIds: [first] };
  await refused(save, narrow);
  assert.equal((await scores())[second], 0);
  const shrunk = await success(save, { ...narrow, confirmRemoval: true });
  assert.equal(shrunk.removedCount, 1);
  assert.equal((await scores())[second], null);
  await success(remove, { itemId: extra.itemId, revision: extraImport.revision });
  assert.equal((await publishedScores()).get(first).finalScore, 20);
  await success(remove, { itemId, revision: shrunk.revision });
  assert.equal((await publishedScores()).size, 0);
  assert.equal((await admin.query('SELECT COUNT(*) AS n FROM score_objective_values WHERE org_id=? AND activity_id=?',
    [orgId, activityId]))[0][0].n, 0);

  // 非人员对象独立计算，全部对象范围不能把同组织的有效岗位当成活动对象。
  const objectActivity = 'objective-object-activity';
  const objectId = 'objective-object';
  await admin.query('INSERT INTO score_activities(id,name,org_id,target_kind) VALUES (?,?,?,?)',
    [objectActivity, 'objective-object-test', orgId, 'object']);
  await admin.query('INSERT INTO score_activity_objects(id,org_id,activity_id,name,description) VALUES (?,?,?,?,?)',
    [objectId, orgId, objectActivity, 'object-a', '']);
  const objectItem = await success(save, { ...reassigned, activityId: objectActivity, scope: 'all', targetIds: [] });
  const input = { activityId: objectActivity, itemId: objectItem.itemId, revision: objectItem.revision, confirm: true };
  const objectOptions = await success(load, { activityId: objectActivity, itemId: objectItem.itemId });
  assert.deepEqual(objectOptions.targets.map(target => target.id), [objectId]);
  await refused(upload, { ...input, rows: [row(first, 44)] }, 'outOfScope');
  const objectImport = await success(upload, { ...input, rows: [row(objectId, 44)] });
  const objectScores = new Map((await publication.calculate(admin, objectActivity, orgId)).scores);
  assert.equal(objectScores.size, 1);
  assert.equal(objectScores.get(objectId).finalScore, 11);
  await success(remove, { activityId: objectActivity, itemId: objectItem.itemId, revision: objectImport.revision });
  await admin.query('DELETE FROM score_activity_objects WHERE org_id=? AND activity_id=?', [orgId, objectActivity]);
  await admin.query('DELETE FROM score_activities WHERE org_id=? AND id=?', [orgId, objectActivity]);
  console.log('Objective scoring HTTP and database integration passed.');
};
