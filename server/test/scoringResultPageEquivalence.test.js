'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { canonicalizeCalculationSnapshot } = require('../src/modules/scoring/utils/calculationSnapshotSchema');

// 只模拟持久层。保留结果路由、答卷校验、模板算分、任职消歧、筛选排序和分页。
const activity = { id: 'page-activity', name: 'Test', target_kind: 'person', org_id: 'org' };
const departments = [{ id: 'd1', name: '一部' }, { id: 'd2', name: '二部' }];
const scorer = { id: 'author', person_id: 'author', assignment_id: 'author', name: '评委', department_id: 'd1', identity_id: 'i' };
const targets = Array.from({ length: 13 }, (_, i) => ({
  id: 'a' + i, assignment_id: 'a' + i, person_id: 'p' + (i === 12 ? 0 : i),
  name: i === 0 || i === 12 ? '同一成员' : '成员' + String(12 - i).padStart(2, '0'),
  department_id: i < 7 ? 'd1' : 'd2', identity_id: 'i'
}));
const participant = row => ({
  participantId: row.id, assignmentId: row.id, personId: row.person_id, subjectKey: 'assignment:' + row.id,
  context: { assignmentId: row.id, name: row.name, departmentId: row.department_id,
    department: departments.find(d => d.id === row.department_id).name, identityCategoryId: 'i', identityCategory: '成员' }
});
const templates = ['A', 'B'].map((id, index) => ({
  templateId: id, templateName: '模板' + id, sortOrder: index + 1, weight: index ? 1 : 0.5,
  questions: [{ id: 'q' + id, questionIndex: 1, globalQuestionIndex: index + 1,
    minValue: 0, maxValue: 10, stepValue: 1, weight: 1, allowUnknown: false }]
}));
const answers = [];
const records = targets.map((target, index) => {
  const id = 'r' + index;
  // 两份单模板答卷属于同一人不同任职，按提交时间一首一尾。中间答卷均含两个模板。
  const parts = target.person_id === 'p0' ? templates.slice(0, 1) : templates;
  const snapshot = canonicalizeCalculationSnapshot({
    version: 7, activityId: activity.id, participantGranularity: 'assignment', templateConfigSignature: id,
    scorer: participant(scorer), target: participant(target),
    rule: { id: 'rule', scorerDepartmentId: 'd1', scorerIdentityCategoryId: 'i', allowSelfAssessment: false },
    clause: { id: 'clause', scopeType: 'all_people', requiredTargets: [] }, templates: parts
  });
  // 多份答卷的 A、B 项加权后同分，原模板顺序必须稳定。
  parts.forEach((part, i) => answers.push({ record_id: id, question_index: part.questions[0].globalQuestionIndex, is_unknown: 0,
    score: i ? 4 : index === 3 ? 10 : index === 9 ? 6 : 8 }));
  return { id, submitted_at: new Date(Date.UTC(2026, 9, index + 1)).toISOString(),
    template_config_signature: id, calculation_context_snapshot: JSON.stringify(snapshot) };
});

function stub(path, exports) {
  const id = require.resolve('../src/' + path);
  require.cache[id] = { id, filename: id, loaded: true, exports };
}
stub('config/db', {});
stub('utils/orgContext', { getCurrentOrgId: async () => activity.org_id });
stub('core/models/systemConfig', { get: async () => ({ timezone: 8 }) });
stub('core/models/department', { getAll: async () => departments });
stub('core/models/identity', { getAll: async () => [{ id: 'i', name: '成员' }] });
stub('core/models/workGroup', { getAll: async () => [] });
stub('modules/scoring/utils/sharedCache', { versionedKey: async key => key });
const source = (path, model) => stub('modules/scoring/models/' + path, model);
source('scoreActivity', { selectedForRequest: async () => activity });
source('scoringTargets', { listTargets: async () => [scorer, ...targets], isObject: () => false });
source('scoreRecord', { getByActivity: async () => records });
source('scoreAnswer', { getCalculationScores: async ids => answers.filter(row => ids.includes(row.record_id)).reverse() });
source('activityUnknownRatioPolicy', { getByActivity: async () => null });
source('rateRule', { getByActivity: async () => [] });
source('clauseTemplateConfig', {
  getActiveWeightMapByActivity: async () => new Map(),
  getByClauseIds: async () => templates.map(item => ({
    clause_id: 'clause', template_id: item.templateId, weight: item.weight, sort_order: item.sortOrder
  }))
});

const router = require('../src/modules/scoring/routes/results');
const handle = router.stack.find(layer => layer.route?.path === '/getScoreResults').route.stack.at(-1).handle;
async function request(input) {
  let result;
  await handle({
    body: { activityId: activity.id, ...input },
    scoringAccess: { record: () => true, records: rows => rows, target: () => true, task: () => true }
  }, { json(value) { result = value; } });
  assert.equal(result.status, 'success', result.message);
  return result;
}

async function comparePages(input) {
  const field = input.dataType === 'records' ? 'recordRows' : 'detailRows';
  const full = await request(input);
  const expected = full[field];
  const combined = [];
  const total = expected.length;
  assert.deepEqual(full.pagination, { offset: 0, nextOffset: total, total, returnedCount: total, hasMore: false });
  for (let offset = 0; offset < total + 5; offset += 5) {
    const page = await request({ ...input, offset, pageSize: 5 });
    const start = Math.min(total, offset), end = Math.min(total, offset + 5);
    assert.deepEqual(page.pagination, { offset: start, nextOffset: end, total, returnedCount: end - start, hasMore: end < total });
    assert.deepEqual(page, { ...full, [field]: expected.slice(start, end), pagination: page.pagination });
    combined.push(...page[field]);
  }
  assert.deepEqual(combined, expected);
  return full;
}

for (const dataType of ['records', 'detail']) {
  const field = dataType === 'records' ? 'recordRows' : 'detailRows';
  test(dataType + ' 按提交时间分页，另一任职在页外时仍标明两项任职', async () => {
    const full = await comparePages({ dataType, sortMode: 'submitted_desc' });
    const rows = full[field];
    assert.equal(rows.length, dataType === 'records' ? 13 : 24);
    assert.equal(full.stats.recordCount, 13);
    assert.deepEqual(rows.map(row => row.recordId), records.slice().reverse().flatMap(row =>
      dataType === 'detail' && !['r0', 'r12'].includes(row.id) ? [row.id, row.id] : [row.id]));
    assert.equal(full.needsAssignmentDisambiguation, true);
    assert.deepEqual([rows[0], rows.at(-1)].map(row => [row.assignmentId, row.needsAssignmentDisambiguation, row.assignmentLabel]),
      [['a12', true, '成员 · 二部'], ['a0', true, '成员 · 一部']]);
    if (dataType === 'records') {
      assert.equal(rows[1].templateSummary, '模板A × 0.5；模板B × 1');
      assert.equal(rows[1].needsAssignmentDisambiguation, undefined);
      assert.equal(rows[1].assignmentLabel, '');
    } else {
      // 明细按展开后的行判定，同一份答卷的两个模板也沿用原有标签。
      assert.equal(rows[1].needsAssignmentDisambiguation, true);
      assert.equal(rows[1].assignmentLabel, '成员 · 二部');
    }
  });

  test(dataType + ' 部门筛选后按姓名分页，保留筛选外任职的消歧及空页统计', async () => {
    const input = { dataType, sortMode: 'name_asc', filters: { department: '一部' } };
    const full = await comparePages(input);
    const rows = full[field];
    assert.equal(rows.length, dataType === 'records' ? 7 : 13);
    assert.equal(full.stats.recordCount, 7);
    assert.deepEqual(full.filterOptions.departments, ['一部']);
    assert.ok(rows.every(row => row.department === '一部'));
    assert.deepEqual(rows.map(row => row.name), rows.map(row => row.name).sort((a, b) => a.localeCompare(b, 'zh-CN')));
    assert.equal(rows.find(row => row.recordId === 'r0').needsAssignmentDisambiguation, true);
    const empty = await comparePages({ ...input, filters: { department: '空部门' } });
    assert.deepEqual(empty[field], []);
    assert.equal(empty.stats.recordCount, 0);
  });
}

test('多模板明细按分数排序，同分同名维持原答卷和模板顺序，跨页不重不漏', async () => {
  const { detailRows } = await comparePages({ dataType: 'detail', sortMode: 'score_desc' });
  assert.deepEqual(detailRows.map(row => row.weightedScore), [5, ...Array(22).fill(4), 3]);
  const tied = detailRows.filter(row => row.weightedScore === 4);
  assert.deepEqual(tied.map(row => row.name), tied.map(row => row.name).sort((a, b) => a.localeCompare(b, 'zh-CN')));
  assert.deepEqual(tied.filter(row => row.name === '同一成员').map(row => row.recordId), ['r0', 'r12']);
  for (const id of ['r1', 'r2', 'r4', 'r5', 'r6', 'r7', 'r8', 'r10', 'r11']) {
    assert.deepEqual(tied.filter(row => row.recordId === id).map(row => row.templateId), ['A', 'B']);
  }
});

test('只为当页组装完整展示行，任职消歧仍统计分页和部门筛选前的可见范围', async t => {
  const participants = require('../src/modules/scoring/services/participants');
  const decorate = t.mock.method(participants, 'decorateAssignmentDisambiguation');
  for (const dataType of ['records', 'detail']) {
    const detail = dataType === 'detail';
    const field = detail ? 'detailRows' : 'recordRows';
    const total = detail ? 13 : 7;
    for (const offset of [0, total - total % 5, total]) {
      decorate.mock.resetCalls();
      const response = await request({ dataType, offset, pageSize: 5, sortMode: 'submitted_desc', filters: { department: '一部' } });
      assert.equal(decorate.mock.callCount(), 1);
      const [display, scope] = decorate.mock.calls[0].arguments;
      assert.equal(display.length, Math.min(5, total - offset));
      const keys = rows => rows.map(row => [row.recordId, row.templateId, row.assignmentId]);
      assert.deepEqual(keys(display), keys(response[field]));
      assert.ok(display.every(row => row.scorerName === scorer.name && (detail ? row.templateName : row.templateSummary)));
      assert.equal(scope.length, detail ? 24 : 13);
      assert.ok(scope.every(({ record }) => !record.answerMap && !record.calculationSnapshot
        && record.templateScores.every(template => !template.questions)),
      '非全评列表完成计分后不再保留逐题资料');
      assert.ok(scope.every(row => !Object.hasOwn(row, 'scorerCategoryLabel') && !Object.hasOwn(row, 'templateSummary')));
      assert.deepEqual(scope.filter(row => row.personId === 'p0').map(row => row.targetId).sort(), ['a0', 'a12']);
      assert.equal(response.needsAssignmentDisambiguation, true);
      if (offset > 0 && offset < total) assert.equal(response[field].at(-1).assignmentLabel, '成员 · 一部');
    }
  }
});

test('要求全评时，筛选外的一份答卷补齐、缺失、再补齐后，已交记录与各模板明细同步生效', async t => {
  // 同一评分人应评六人，前五人在一部，最后一人在二部。每份均使用 A、B 两个模板。
  const requiredTargets = targets.slice(2, 8).map(participant);
  const group = records.slice(2, 8).map(record => {
    const original = JSON.parse(record.calculation_context_snapshot);
    const snapshot = canonicalizeCalculationSnapshot({
      ...original, clause: { ...original.clause, requireAllComplete: true, requiredTargets }
    });
    return { ...record, calculation_context_snapshot: JSON.stringify(snapshot) };
  });
  let submitted;
  t.mock.method(require('../src/modules/scoring/models/scoreRecord'), 'getByActivity', async () => submitted);
  for (const complete of [false, true, false, true]) {
    submitted = complete ? group : group.slice(0, -1);
    for (const dataType of ['records', 'detail']) {
      const field = dataType === 'records' ? 'recordRows' : 'detailRows';
      const full = await comparePages({ dataType, sortMode: 'submitted_desc' });
      assert.equal(full.stats.recordCount, submitted.length);
      assert.equal(full.stats.scoredMembers, complete ? 6 : 0);
      assert.equal(full[field].length, submitted.length * (dataType === 'records' ? 1 : 2));
      assert.ok(full[field].every(row => row.excludedByRequireAll === !complete));

      const filtered = await request({ dataType, filters: { department: '一部' }, pageSize: 5 });
      assert.equal(filtered.stats.recordCount, 5);
      assert.equal(filtered.stats.scoredMembers, complete ? 5 : 0);
      assert.equal(filtered[field].length, 5);
      assert.ok(filtered[field].every(row => row.department === '一部' && row.excludedByRequireAll === !complete));
    }
  }
});

// 每份答卷的名单分别取前两人或前三人。当前人员目录按实际变动单独提供。
for (const scenario of [
  { name: '非全评不为单份答卷或单人列表补查同组记录', sizes: [2], current: 3, all: false, excluded: [false] },
  { name: '原两人已评完后新增一人，旧组仍生效，新答卷不能借用旧组的提交', sizes: [2, 2, 3], current: 3, excluded: [false, false, true] },
  { name: '评分中途新增一人，三份都交了仍不能拼成同一份必评名单', sizes: [2, 3, 3], current: 3, excluded: [true, true, true] },
  { name: '三人全评后有人离任，原三份记录按提交时名单生效', sizes: [3, 3, 3], current: 2, excluded: [false, false, false] }
]) {
  test(scenario.name, async t => {
    const roster = targets.slice(2, 5);
    const submitted = scenario.sizes.map((size, i) => {
      const record = records[2 + i];
      const original = JSON.parse(record.calculation_context_snapshot);
      const snapshot = canonicalizeCalculationSnapshot({
        ...original, clause: { ...original.clause, requireAllComplete: scenario.all !== false,
          requiredTargets: roster.slice(0, size).map(participant) }
      });
      return { ...record, activity_id: activity.id, target_id: roster[i].id, calculation_context_snapshot: JSON.stringify(snapshot) };
    });
    const recordModel = require('../src/modules/scoring/models/scoreRecord');
    const answerModel = require('../src/modules/scoring/models/scoreAnswer');
    t.mock.method(require('../src/modules/scoring/models/scoringTargets'), 'listTargets',
      async () => [scorer, ...roster.slice(0, scenario.current)]);
    t.mock.method(recordModel, 'getByActivity', async () => submitted);
    let reads = 0;
    recordModel.getById = async id => submitted.find(row => row.id === id);
    answerModel.getByRecordId = async id => answers.filter(row => row.record_id === id);
    recordModel.getByTarget = async (_, targetId) => submitted.filter(row => row.target_id === targetId);
    recordModel.getByScorerSubjects = async (keys, activityId) => {
      reads++;
      assert.equal(activityId, activity.id);
      assert.deepEqual(keys, ['assignment:' + scorer.id]);
      return submitted.map(({ id, template_config_signature, calculation_context_snapshot }) => ({
        id, scorer_subject_key: keys[0], template_config_signature, calculation_context_snapshot
      }));
    };
    t.after(() => {
      delete recordModel.getById;
      delete answerModel.getByRecordId;
      delete recordModel.getByTarget;
      delete recordModel.getByScorerSubjects;
    });
    const { recordRows } = await request({ dataType: 'records' });
    const { detailRows } = await request({ dataType: 'detail' });
    assert.equal(reads, 0);
    for (const [i, row] of submitted.entries()) {
      const expected = scenario.excluded[i];
      assert.equal(recordRows.find(item => item.recordId === row.id).excludedByRequireAll, expected);
      assert.deepEqual(detailRows.filter(item => item.recordId === row.id).map(item => item.excludedByRequireAll), [expected, expected]);
      const { recordDetail } = await request({ dataType: 'recordDetail', recordId: row.id });
      assert.equal(recordDetail.excludedByRequireAll, expected);
      assert.equal(reads, scenario.all === false ? 0 : i * 2 + 1);
      const { targetRecordRows } = await request({ dataType: 'targetRecords', targetId: row.target_id });
      assert.deepEqual(targetRecordRows.map(item => [item.recordId, item.excludedByRequireAll, item.status]),
        [[row.id, expected, expected ? 'inactive' : 'completed']]);
      assert.equal(reads, scenario.all === false ? 0 : i * 2 + 2);
    }
  });
}

// 一部的评分人应评二部三人。管理端能看评分人任务，但只能查后两人的答卷。
for (const scenario of [
  { name: '首份不可见且缺少提交资料，后两份暂不生效，明细只导出表头', missingSnapshot: true },
  { name: '首份不可见且缺一道答案，任务仍完成，后两份都生效并可导出', missingAnswer: 'r7' },
  { name: '首份可见答卷缺一道答案，列表跳过该份，任务仍完成，明细导出明确失败', missingAnswer: 'r8' }
]) {
  test(scenario.name, async t => {
    const roster = targets.slice(7, 10);
    const requiredTargets = roster.map(participant);
    const snapshotReads = [];
    const submitted = records.slice(7, 10).map((record, i) => {
      const original = JSON.parse(record.calculation_context_snapshot);
      const snapshot = canonicalizeCalculationSnapshot({
        ...original, clause: { ...original.clause, requireAllComplete: true, requiredTargets }
      });
      const stored = i === 0 && scenario.missingSnapshot ? null : JSON.stringify(snapshot);
      return { ...record, get calculation_context_snapshot() { snapshotReads.push(record.id); return stored; } };
    });
    t.mock.method(require('../src/modules/scoring/models/scoringTargets'), 'listTargets', async () => [scorer, ...roster]);
    t.mock.method(require('../src/modules/scoring/models/rateRule'), 'getByActivity', async () => [{
      id: 'rule', scorer_department_id: 'd1', scorer_identity_id: 'i', allow_self_assessment: 0, is_active: 1
    }]);
    t.mock.method(require('../src/modules/scoring/models/rateRuleClause'), 'getByRuleIds', async () => [{
      id: 'clause', rule_id: 'rule', scope_type: 'all_people', require_all_complete: 1
    }]);
    t.mock.method(require('../src/modules/scoring/models/scoreRecord'), 'getByActivity', async () => submitted);
    const answerReads = [];
    t.mock.method(require('../src/modules/scoring/models/scoreAnswer'), 'getCalculationScores', async ids => {
      answerReads.push([...ids]);
      return answers.filter(a => ids.includes(a.record_id) && !(a.record_id === scenario.missingAnswer && a.question_index === 2));
    });
    const exportDetail = router.stack.find(layer => layer.route?.path === '/exportScoreResults').route.stack.at(-1).handle;
    const scoringAccess = {
      records: rows => rows.filter(row => row.id !== 'r7'),
      target: row => row.id === 'a8' || row.id === 'a9',
      task: () => true
    };
    async function read(dataType, status = 'success') {
      snapshotReads.length = 0;
      answerReads.length = 0;
      const exporting = dataType === 'export';
      const params = exporting ? { reportType: 'detail', format: 'csv', exportEncoding: 'csv-utf8-bom' } : { dataType };
      let result;
      await (exporting ? exportDetail : handle)({ scoringAccess, body: { activityId: activity.id, ...params } },
        { json(value) { result = value; } });
      assert.equal(result.status, status, result.message);
      assert.deepEqual(answerReads, [['r8', 'r9']]);
      assert.deepEqual(snapshotReads.sort(), status === 'success' ? ['r7', 'r8', 'r9'] : ['r8', 'r9']);
      return result;
    }
    const { scorerCompletionRows } = await read('completion');
    assert.deepEqual(scorerCompletionRows.map(row => [row.scorerKey, row.expectedCount, row.submittedCount]),
      [[scorer.id, 3, scenario.missingSnapshot ? 2 : 3]]);
    const visibleAnswerMissing = scenario.missingAnswer === 'r8';
    const { recordRows, stats, skippedRecords } = await read('records');
    assert.deepEqual(recordRows.map(row => row.recordId).sort(), visibleAnswerMissing ? ['r9'] : ['r8', 'r9']);
    assert.equal(stats.scoredMembers, scenario.missingSnapshot ? 0 : recordRows.length);
    assert.ok(recordRows.every(row => row.excludedByRequireAll === Boolean(scenario.missingSnapshot)));
    assert.equal(skippedRecords.totalRecords, 2);
    assert.deepEqual(skippedRecords.samples.map(row => [row.recordId, row.reason]),
      visibleAnswerMissing ? [['r8', 'answer_count_mismatch']] : []);
    if (visibleAnswerMissing) {
      await read('export', 'historical_snapshot_invalid');
      return;
    }
    const { fileContent } = await read('export');
    const lines = fileContent.split('\r\n').slice(1);
    assert.equal(lines.length, scenario.missingSnapshot ? 0 : 4);
    assert.ok(!fileContent.includes(roster[0].name));
    for (const target of roster.slice(1)) {
      assert.equal(lines.filter(line => line.includes(target.name)).length, scenario.missingSnapshot ? 0 : 2);
    }
  });
}

async function compareRelatedBatches(t, rosterSize, expectedReads) {
  const model = require('../src/modules/scoring/models/scoreRecord');
  const roster = Array.from({ length: rosterSize }, (_, i) => canonicalizeCalculationSnapshot({
    target: participant({ ...targets[2], id: 't' + i, person_id: 'p' + i })
  }).target);
  const base = JSON.parse(records[2].calculation_context_snapshot);
  const byScorer = new Map();
  const incomplete = new Set(['s1', 's32', 's33']);
  for (let i = 0; i < 35; i++) {
    const id = 's' + i;
    const author = participant({ ...scorer, id, person_id: id });
    const requiredTargets = roster.slice(0, i === 33 ? rosterSize : 16);
    const snapshot = canonicalizeCalculationSnapshot({
      ...base, scorer: author, target: roster[0],
      clause: { ...base.clause, requireAllComplete: true, requiredTargets }
    });
    const submitted = incomplete.has(id) ? requiredTargets.slice(0, 15) : requiredTargets;
    byScorer.set(author.subjectKey, submitted.map(target => ({
      id: id + '-' + target.participantId, template_config_signature: snapshot.templateConfigSignature,
      calculation_context_snapshot: { ...snapshot, target }
    })));
  }
  const calls = [];
  let unread = 0;
  model.getByTarget = async () => [...byScorer.values()].map(rows => rows[0]);
  model.getByScorerSubjects = async (keys, activityId) => {
    assert.equal(activityId, activity.id);
    assert.equal(unread, 0);
    calls.push(keys);
    const rows = keys.flatMap(key => byScorer.get(key));
    unread += rows.length;
    return rows.map(row => ({
      id: row.id, template_config_signature: row.template_config_signature,
      get calculation_context_snapshot() { unread--; return row.calculation_context_snapshot; }
    }));
  };
  t.after(() => {
    delete model.getByTarget;
    delete model.getByScorerSubjects;
  });
  const { targetRecordRows, stats } = await request({ dataType: 'targetRecords', targetId: 't0' });
  assert.equal(unread, 0);
  assert.deepEqual(calls.map(keys => keys.length), expectedReads);
  assert.deepEqual(calls.flat(), [...byScorer.keys()]);
  assert.equal(stats.recordCount, 35);
  assert.equal(targetRecordRows.length, 35);
  for (const row of targetRecordRows) {
    assert.equal(row.excludedByRequireAll, incomplete.has(row.scorerId));
    assert.equal(row.status, incomplete.has(row.scorerId) ? 'inactive' : 'completed');
  }
}

test('单人查分预计超过 512 份但内容较少时保持一次读取', t => compareRelatedBatches(t, 48, [35]));
test('大组逐批核实，跨批未完成和超过一批的个人名单均保持原判定', t =>
  compareRelatedBatches(t, 700, [32, 1, 1, 1]));
