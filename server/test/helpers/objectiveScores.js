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

  // 同一个人兼两个岗位。故意按相反的顺序匹配名册，验证姓名相同也能按工作性质回到正确岗位。
  const ordered = [first, second].map(id => options.targets.find(target => target.id === id));
  const directoryForImport = [...ordered].reverse();
  const memberColumns = [copy.memberName, copy.department, copy.workGroup, copy.identity, copy.workNature,
    copy.description, copy.matchCode];
  assert.equal(directory.targets.some(t => Object.hasOwn(t, 'matchCode')), false);
  for (const target of ordered) assert.match(target.matchCode, /^R[0-9A-F]{16}$/);
  assert.notEqual(ordered[0].matchCode, ordered[1].matchCode);
  const matched = initial.rows.map((value, i) => ({ ...value, matchCode: ordered[i].matchCode }));
  const scoreColumn = memberColumns.length;
  const table = buildRows(ordered, copy);
  assert.deepEqual(table[0], [...memberColumns, copy.score]);
  assert.deepEqual(table[1].slice(0, 4), table[2].slice(0, 4));
  assert.notEqual(table[1][4], table[2][4]);
  assert.doesNotMatch(JSON.stringify(table), /assignment|fixture|student_?id|membership|T-/i);
  table[1][scoreColumn] = '60';
  table[2][scoreColumn] = '0';
  const file = { itemId, fileName: 'objective.xlsx', fileBase64: (await buildWorkbookBuffer('scores', table)).toString('base64') };
  const parsed = await success(parse, file);
  const sheet = parsed.sheets[0];
  assert.deepEqual([sheet.headers, ...sheet.rows], table);
  const payload = parseRows([sheet.headers, ...sheet.rows], copy, [], directoryForImport);
  assert.equal(payload.error, '');
  assert.deepEqual(payload.rows, matched);
  const removedRole = parseRows(table, copy, [], [ordered[0]]);
  assert.deepEqual(removedRole, { rows: [], error: copy.outOfScope(3) });
  const sparse = await buildWorkbookBuffer('scores', [table[0], table[1], [], table[2]]);
  const sparseSheet = (await success(parse, { ...file, fileBase64: sparse.toString('base64') })).sheets[0];
  assert.deepEqual(parseRows([sparseSheet.headers, ...sparseSheet.rows], copy, [], directoryForImport).rows,
    [matched[0], { ...matched[1], rowNumber: 4 }]);
  const before = await version();
  const preview = await success(upload, { ...initial, rows: payload.rows, confirm: false });
  assert.equal(preview.count, 2);
  assert.equal(preview.overwrittenCount, 0);
  assert.equal(await version(), before);
  const scores = async () => Object.fromEntries((await success(load, { itemId })).targets.map(target => [target.id, target.score]));
  for (const confirm of [false, true]) {
    for (const bad of [initial.rows[1], { ...matched[1], matchCode: matched[0].matchCode }, { ...matched[1], matchCode: '' }]) {
      const rejected = await refused(upload, { ...initial, confirm, rows: [matched[0], bad] }, 'changed');
      assert.equal(rejected.rowNumber, 3);
    }
  }
  assert.equal(await version(), before);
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

  table[1][scoreColumn] = '80';
  table[2][scoreColumn] = '';
  const replacement = { ...update, rows: parseRows(table, copy, [], directoryForImport).rows };
  assert.deepEqual(replacement.rows, [{ ...matched[0], score: 80 }]);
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

  // 同一录入人类别下两条规则，按真实模板题目校验；两个录入身份共享最终值。
  await verifyRuleEntries();
  async function verifyRuleEntries() {
    const questionSet = [
      { question: 'entry-one', minValue: 0, startValue: 0, maxValue: 50, stepValue: 0.5, weight: 2 },
      { question: 'entry-two', scoreOptions: [0, 5, 8], weight: 0.5 }
    ];
    const template = await success('saveScoreTemplate', { name: 'entry-template', questions: questionSet });
    const choice = (await success(load, {})).templates.find(value => value.id === template.id);
    assert.equal(choice.questions.length, 2);
    const entry = { ...config, name: 'entry-rule', categoryName: 'entry-category',
      importers: [{ kind: 'assignment', id: second }, { kind: 'admin', id: 'grant' }],
      templateId: choice.id, templateSignature: choice.signature, weight: 0.25 };
    await refused(save, { ...entry, templateSignature: 'stale' }, 'changed');
    await refused(save, { ...entry, templateId: 'missing' }, 'invalidTemplate');
    await refused(save, { ...entry, questions: [] }, 'invalidTemplate');
    await refused(save, { ...entry, importers: [...entry.importers, entry.importers[0]] }, 'invalidImporter');
    const primary = await success(save, entry);
    const managed = (await success('listObjectiveScoreItems', {})).items.find(item => item.id === primary.itemId);
    assert(managed.canManage);
    const [job, adminEntry] = managed.importers;
    assert.deepEqual(Object.keys(job).sort(), ['assignmentNatureLabel', 'department', 'id', 'identity', 'kind', 'label', 'name', 'workGroup']);
    assert.deepEqual(Object.keys(adminEntry).sort(), ['id', 'kind', 'label', 'name']);
    assert.equal(job.name, directory.members.find(row => row.assignmentId === second).name);
    assert.equal(adminEntry.name, directory.admins.find(row => row.id === 'grant').name);
    const ref = { itemId: primary.itemId, revision: primary.revision };
    await refused(save, { ...entry, name: 'entry-other' }, 'duplicateCategory');
    const next = { name: 'entry-rule2', categoryId: primary.categoryId, categoryItemId: ref.itemId,
      categoryRevision: ref.revision, scope: 'selected', targetIds: [first],
      templateId: choice.id, templateSignature: choice.signature, weight: 0.5 };
    const sibling = await success(save, next);
    assert.equal(sibling.categoryId, primary.categoryId);
    await refused('deleteScoreTemplate', { id: choice.id });
    await asRole(first);
    await refused(load, ref, 'forbidden');
    await asRole(second);
    const tasks = (await success('listObjectiveScoreItems', {})).items;
    assert.equal(tasks.length, 2);
    assert(tasks.every(task => task.categoryId === primary.categoryId && task.canImport && task.templateSignature === choice.signature));
    for (const row of tasks[0].importers) assert.deepEqual(Object.keys(row).sort(), ['id', 'kind', 'label']);
    const targets = (await success(load, ref)).targets;
    const sheetRows = buildRows([first, second].map(id => targets.find(t => t.id === id)), copy, choice.questions);
    assert.deepEqual(sheetRows[0], [...memberColumns, copy.questionHeader(1, 'entry-one'), copy.questionHeader(2, 'entry-two')]);
    sheetRows[1].splice(scoreColumn, 2, '38', '8');
    sheetRows[2].splice(scoreColumn, 2, '0', '0');
    const fileData = await success(parse, { ...ref, fileName: 'entry.xlsx',
      fileBase64: (await buildWorkbookBuffer('entry', sheetRows)).toString('base64') });
    const imported = parseRows([fileData.sheets[0].headers, ...fileData.sheets[0].rows], copy, choice.questions, targets);
    assert.deepEqual(imported.rows, [
      { ...row(first, 80), answers: [38, 8], matchCode: targets.find(t => t.id === first).matchCode },
      { ...row(second, 0, 3), answers: [0, 0], matchCode: targets.find(t => t.id === second).matchCode }
    ]);
    const batch = { ...ref, rows: imported.rows, confirm: true };
    const invalid = answers => ({ ...batch, rows: [batch.rows[0], { ...batch.rows[1], answers }] });
    for (const answers of [[1], [1.1, 8], [0, 4], ['', 5], [50, 8, 5]]) {
      await refused(upload, invalid(answers), 'invalidAnswers');
    }
    assert.equal((await success(upload, { ...batch, confirm: false })).overwrittenCount, 0);
    assert((await success(load, ref)).targets.every(t => t.score === null));
    const initialBatch = await success(upload, batch);
    await asRole('grant');
    const sameTarget = (await success(load, ref)).targets.find(t => t.id === first);
    assert.equal(sameTarget.matchCode, imported.rows[0].matchCode);
    const answer = { ...ref, revision: initialBatch.revision, confirm: true,
      rows: [{ targetId: first, score: 999, answers: [33, 8] }] };
    const written = await success(upload, answer);
    assert.equal(written.overwrittenCount, 1);
    await refused(upload, batch, 'changed');
    const current = (await success(load, ref)).targets;
    assert.equal(current.find(t => t.id === first).score, 70);
    assert.deepEqual(current.find(t => t.id === first).answers, [33, 8]);
    assert.equal(current.find(t => t.id === second).score, 0);
    const siblingRef = { itemId: sibling.itemId, revision: sibling.revision };
    const otherRule = (await success(load, siblingRef)).targets.find(t => t.id === first);
    assert.notEqual(otherRule.matchCode, sameTarget.matchCode);
    await refused(upload, { ...siblingRef, rows: [imported.rows[0]], confirm: true }, 'changed');
    await success(upload, { ...siblingRef, rows: [{ targetId: first, answers: [8, 8] }], confirm: true });
    const totals = await publishedScores();
    assert.equal(totals.get(first).finalScore, 27.5);
    assert.equal(totals.get(second).finalScore, 0);
    const renaming = { ...entry, ...ref, revision: written.revision, categoryId: primary.categoryId,
      categoryName: 'updated', weight: 0.5, importers: [entry.importers[1]] };
    await success(save, renaming);
    assert.equal((await publishedScores()).get(first).finalScore, 45);
    await asRole(second);
    await refused(load, siblingRef, 'forbidden');
    await asRole('grant');
    const shared = (await success('listObjectiveScoreItems', {})).items;
    assert(shared.length === 2 && shared.every(item => item.categoryName === 'updated' && item.importers.length === 1));
    const edit = { id: choice.id, name: choice.name, questions: [{ ...questionSet[0], weight: 1 }, questionSet[1]] };
    await admin.query('INSERT INTO result_publications(id,activity_id,org_id,is_published) VALUES (?,?,?,?)',
      ['objective-publication', activityId, orgId, 1]);
    assert.equal((await request('saveScoreTemplate', edit)).code, 'objective_template_locked');
    await admin.query('DELETE FROM result_publications WHERE org_id=? AND activity_id=?', [orgId, activityId]);
    const impact = await request('saveScoreTemplate', edit);
    assert.equal(impact.status, 'rescore_required');
    assert.equal(impact.impact.objectiveCount, 3);
    assert.equal((await publishedScores()).get(first).finalScore, 45);
    const latest = shared.find(t => t.id === primary.itemId);
    await success(upload, { ...answer, revision: latest.revision });
    const approve = { ...edit, confirmRescore: true, rescoreToken: impact.impact.rescoreToken };
    const conflict = await request('saveScoreTemplate', approve);
    assert.equal(conflict.status, 'rescore_required');
    assert.equal((await success('saveScoreTemplate', { ...approve, rescoreToken: conflict.impact.rescoreToken })).invalidatedRecordCount, 3);
    const empty = (await success('listObjectiveScoreItems', {})).items;
    assert(empty.every(item => item.importedCount === 0 && item.questions[0].weight === 1));
    await success(remove, { itemId: empty[0].id, revision: empty[0].revision, confirmLast: false });
    const last = { itemId: empty[1].id, revision: empty[1].revision };
    await refused(remove, { ...last, confirmLast: false }, 'changed');
    await success(remove, { ...last, confirmLast: true });
    await verifyMixedTemplates(choice, questionSet);
    await success('deleteScoreTemplate', { id: choice.id });
  }

  async function verifyMixedTemplates(choice, questions) {
    const subject = await success('saveScoreTemplate', { name: 'mixed-subjective', questions });
    const configs = [
      { templateId: subject.id, weight: 1, sortOrder: 1, mode: 'subjective', calculationMethod: 'weighted_average' },
      { templateId: choice.id, weight: 0.5, sortOrder: 2, mode: 'objective', calculationMethod: 'weighted_average' }
    ];
    const form = { activityId, scorerSelection: 'assignments', scorerAssignmentIds: [first, second],
      allowSelfAssessment: true, clauses: [{ scopeType: 'all_people', requireAllComplete: false, templateConfigs: configs }] };
    const saved = await success('saveRateRule', form);
    form.id = saved.id;
    const read = async () => (await success('listRateRules', {})).rules.find(rule => rule.id === saved.id);
    assert.deepEqual((await read()).clauses[0].templateConfigs.map(c => c.mode), ['subjective', 'objective']);
    const [rows] = await admin.query(`SELECT c.template_id FROM clause_template_configs c
      JOIN rate_rule_clauses r ON c.clause_id=r.id AND c.org_id=r.org_id WHERE r.rule_id=? AND r.org_id=?`, [saved.id, orgId]);
    assert.deepEqual(rows.map(row => row.template_id), [subject.id]);
    const task = async () => (await success('listObjectiveScoreItems', {})).items.find(item => item.ruleId === saved.id);
    await asRole(first);
    const item = await task();
    assert(item && item.canImport && !item.canManage);
    const entry = { itemId: item.id, revision: item.revision, confirm: true };
    await refused(save, entry, 'forbidden');
    await refused(remove, entry, 'forbidden');
    const value = (targetId, amount) => ({ targetId, answers: [amount, 8] });
    await refused(upload, { ...entry, rows: [value(first, 5), value('foreign', 5)] }, 'outOfScope');
    const initialTargets = (await success(load, entry)).targets;
    assert(initialTargets.every(t => t.score === null));
    const mixedRows = [value(first, 8), value(second, 16)].map(v =>
      ({ ...v, matchCode: initialTargets.find(t => t.id === v.targetId).matchCode }));
    await success(upload, { ...entry, rows: mixedRows });
    await asRole(second);
    const shared = await task();
    assert.equal(shared.id, item.id);
    assert.equal((await success(load, entry)).targets.find(t => t.id === first).matchCode, mixedRows[0].matchCode);
    assert.equal((await success(upload, { ...entry, revision: shared.revision, rows: [value(first, 18)] })).overwrittenCount, 1);
    const targets = (await success(load, entry)).targets;
    assert.doesNotMatch(JSON.stringify(targets), /student_?id|legacy_hr_id|membership_id|person_id/i);
    assert(targets.every(row => row.name && row.label.includes(row.name) && row.assignmentId === row.id));
    assert.equal(targets.find(t => t.id === first).score, 22);
    assert.equal(targets.find(t => t.id === second).score, 20);
    await asRole('grant');
    configs[1].weight = 2;
    await success('saveRateRule', form);
    const plan = await require('../../src/modules/scoring/models/objectiveScorePlan').load(admin, orgId, activityId);
    assert.equal(plan[0].id, item.id);
    assert.equal(plan[0].name, choice.name);
    assert.equal(plan[0].scores.get(first) * plan[0].weight, 44);
    assert(plan[0].targetIds.has(first));
    // 两个角色属于同一账号。仅第一个岗位同时满足身份和岗位性质要求。
    const [[prior]] = await admin.query('SELECT visibility_json FROM score_activities WHERE org_id=? AND id=?', [orgId, activityId]);
    const setVisibility = policy => admin.query('UPDATE score_activities SET visibility_json=? WHERE org_id=? AND id=?',
      [policy == null || typeof policy === 'string' ? policy : JSON.stringify(policy), orgId, activityId]);
    try {
      await setVisibility({ mode: 'specified', assignmentIds: [], conditionGroups: [
        { identityCategoryIds: ['identity'], natureIds: ['staff'], departmentIds: ['department'] }
      ] });
      await asRole(first);
      const current = await task();
      assert(current && current.canImport);
      const input = { ...entry, revision: current.revision, rows: [value(first, 17)] };
      assert.equal((await success(upload, { ...input, confirm: false })).overwrittenCount, 1);
      const imported = await success(upload, input);
      assert.equal((await success(load, entry)).targets.find(t => t.id === first).score, 21);
      await asRole(second);
      assert.equal(await task(), undefined);
      await refused(load, entry, 'forbidden');
      await refused(upload, { ...input, revision: imported.revision, rows: [value(first, 10)] }, 'forbidden');
      const filtered = await require('../../src/modules/scoring/models/objectiveScorePlan').load(admin, orgId, activityId);
      assert(filtered[0].targetIds.has(first));
      assert.equal(filtered[0].scores.get(first) * filtered[0].weight, 42);
      // 此条款同时要求主观评分，只有客观分不能生成完整总分。
      assert.deepEqual((await publishedScores()).get(first), { finalScore: null, hasFinalScore: false });
    } finally {
      await setVisibility(prior.visibility_json);
      await asRole('grant');
    }
    await refused('deleteRateRule', { id: saved.id });
    configs[1].mode = 'unknown';
    await refused('saveRateRule', form);
    configs[1].mode = 'subjective';
    const result = await request('saveRateRule', form);
    assert.equal(result.status, 'rescore_required');
    assert.equal(result.impact.objectiveCount, 2);
    assert.equal((await read()).clauses[0].templateConfigs[1].mode, 'objective');
    await success('saveRateRule', { ...form, confirmRescore: true, rescoreToken: result.impact.rescoreToken });
    assert.equal((await read()).clauses[0].templateConfigs[1].mode, 'subjective');
    assert.equal((await require('../../src/modules/scoring/models/objectiveScorePlan').load(admin, orgId, activityId)).length, 0);
    await success('deleteRateRule', { id: saved.id });
    await success('deleteScoreTemplate', { id: subject.id });
  }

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
  const objectTable = buildRows(objectOptions.targets, copy, [], 'object');
  const objectCode = objectOptions.targets[0].matchCode;
  assert.match(objectCode, /^R[0-9A-F]{16}$/);
  assert.deepEqual(objectTable, [[copy.entryName, copy.entryType, copy.groupName, copy.description, copy.matchCode, copy.score],
    ['object-a', copy.customEntry, '', '', objectCode, '']]);
  objectTable[1][5] = '44';
  const objectFile = await success(parse, { ...input, fileName: 'entry.xlsx',
    fileBase64: (await buildWorkbookBuffer('entry', objectTable)).toString('base64') });
  const [objectSheet] = objectFile.sheets;
  const objectRows = parseRows([objectSheet.headers, ...objectSheet.rows], copy, [], objectOptions.targets, 'object');
  assert.deepEqual(objectRows.rows, [{ ...row(objectId, 44), matchCode: objectCode }]);
  await success(upload, { ...input, rows: objectRows.rows, confirm: false });
  const describe = description => admin.query(
    'UPDATE score_activity_objects SET description=? WHERE org_id=? AND activity_id=? AND id=?',
    [description, orgId, objectActivity, objectId]);
  await describe('Updated');
  try {
    await refused(upload, { ...input, rows: objectRows.rows }, 'changed');
    assert.equal((await success(load, input)).targets[0].score, null);
  } finally {
    await describe('');
  }
  const objectImport = await success(upload, { ...input, rows: objectRows.rows });
  assert.equal((await success(load, input)).targets[0].score, 44);
  const objectScores = new Map((await publication.calculate(admin, objectActivity, orgId)).scores);
  assert.equal(objectScores.size, 1);
  assert.equal(objectScores.get(objectId).finalScore, 11);
  await success(remove, { activityId: objectActivity, itemId: objectItem.itemId, revision: objectImport.revision });
  await admin.query('DELETE FROM score_activity_objects WHERE org_id=? AND activity_id=?', [orgId, objectActivity]);
  await admin.query('DELETE FROM score_activities WHERE org_id=? AND id=?', [orgId, objectActivity]);
  console.log('Objective scoring HTTP and database integration passed.');
};
