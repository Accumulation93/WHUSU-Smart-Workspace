'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { loadScoring, needsResult, loadResult, scoringModel } = require('../shared/organizationScoring');
const copy = require('../shared/locales/zh-CN/workspaceInsights');

const c = copy.scoring;
const incomplete = new Error('incomplete');
const rejected = error => error === incomplete;
const people = { id: 'hidden-a', name: 'Review', targetKind: 'person', activityStatus: 'ended', isCurrent: true };
const objects = { id: 'hidden-b', name: 'Projects', targetKind: 'object', activityStatus: 'open' };
const directory = (list = [people, objects]) => ({ status: 'success', list });
const noRead = () => assert.fail('Unexpected read');

// 实际总览在完成过滤和统计后才分页。空末页不代表总人数为零。
function overview(activity, total = 3, received = 2, records = 3) {
  return {
    status: 'success', activity, dataType: 'overview', overviewRows: [],
    stats: { totalMembers: total, scoredMembers: received, recordCount: records,
      completedMembers: 91, unknownRatio: { templates: [{ templateId: 'hidden-template' }] } },
    filterOptions: { departments: ['hidden-department'] },
    skippedRecords: { count: 0, acceptedCount: records, totalRecords: records, reasons: {}, samples: [] },
    pagination: { offset: total, nextOffset: total, total, returnedCount: 0, hasMore: false }
  };
}

test('首次仅取结果管理目录。活动与类型分组均本地完成，打开首页不触发当前场或多场查分', async () => {
  const calls = [];
  const source = await loadScoring(async (name, body) => {
    calls.push({ name, body });
    return directory([people, objects,
      { ...people, id: 'hidden-c', name: 'C', activityStatus: 'paused' },
      { ...people, id: 'hidden-d', name: 'D', activityStatus: 'not_started' }]);
  }, copy, incomplete, 'enforced');
  assert.deepEqual(calls, [{ name: 'listAccessibleScoreActivities', body: { purpose: 'results' } }]);
  assert.deepEqual(source.card, { title: c.cardTitle, label: c.tab(4), metric: c.metric(4), note: c.open(1) });
  const first = scoringModel(source, {}, copy);
  assert.equal(first.selection.activity, -1);
  assert.equal(first.total, 4);
  assert.equal(first.trend, null);
  assert.deepEqual(first.controls.map(item => item.key), ['activity', 'group']);
  assert.deepEqual(first.controls[0].options.map(item => item.value), [-1, 0, 1, 2, 3]);
  assert.equal(first.comparison.label, c.statusLabel);
  assert.deepEqual(first.comparison.items.map(item => item.value), [1, 1, 1, 1]);
  const model = scoringModel(source, { group: 'kind', activity: -1 }, copy);
  assert.equal(model.comparison.label, c.kindLabel);
  assert.deepEqual(model.comparison.items.map(item => [item.label, item.value]),
    [[c.kinds.person, 3], [c.kinds.object, 1]]);
  assert.doesNotMatch(JSON.stringify(model), /hidden-/);
  for (const activity of [undefined, null, false, '0', -1, 0.5, 4, NaN, 'hidden-b']) {
    assert.equal(needsResult(source, { activity }), false);
    assert.equal(await loadResult(source, { activity }, noRead, copy, incomplete), source);
    assert.equal(scoringModel(source, { activity }, copy).selection.activity, -1);
  }
});

test('同名、保留名称和缺名活动的选择项互不冲突，原有带序号名称保留', async () => {
  const names = ['Review', 'Review', c.duplicate('Review', 1), c.directory, ''];
  const source = await loadScoring(async () => directory(names.map((name, index) =>
    ({ ...people, id: String(index), name }))), copy, incomplete);
  const labels = scoringModel(source, {}, copy).controls[0].options.map(item => item.label);
  assert.deepEqual(labels, [c.directory, c.duplicate('Review', 2), c.duplicate('Review', 3),
    names[2], c.duplicate(c.directory, 1), c.unnamed(5)]);
  assert.equal(new Set(labels).size, labels.length);
});

test('单场只取一次无行总览，只保留按工作角色统计的汇总，未读或换场不沿用旧数', async () => {
  const source = await loadScoring(async () => directory(), copy, incomplete);
  Object.freeze(source);
  const calls = [];
  const read = async (name, body) => {
    calls.push({ name, body });
    return body.activityId === people.id ? overview(people) : overview(objects, 5, 1, 0);
  };
  assert.equal(needsResult(source, { activity: 0 }), true);
  const loaded = await loadResult(source, { activity: 0 }, read, copy, incomplete);
  assert.equal(source.result, null);
  assert.deepEqual(loaded.result, { index: 0, kind: 'person', total: 3, received: 2, records: 3 });
  assert.equal(loaded.card, source.card);
  assert.doesNotMatch(JSON.stringify(loaded), /hidden-template|hidden-department|completedMembers|skippedRecords/);
  const first = scoringModel(loaded, { activity: 0 }, copy);
  assert.equal(first.totalLabel, c.people.totalByRole);
  assert.equal(first.total, 3);
  assert.deepEqual(first.highlights, [{ label: c.records, value: 3 }]);
  assert.deepEqual(first.comparison, { label: c.comparison, items: [
    { label: c.receivedShare(66.67), value: 2, percent: 66.67 },
    { label: c.missingShare(33.33), value: 1, percent: 33.33 }
  ] });
  assert.doesNotMatch(JSON.stringify(first), /hidden-/);
  assert.equal(needsResult(loaded, { activity: 0 }), false);
  assert.equal(await loadResult(loaded, { activity: 0 }, read, copy, incomplete), loaded);
  assert.equal(scoringModel(loaded, { activity: -1 }, copy).total, 2);
  assert.equal(needsResult(loaded, { activity: 1 }), true);
  const pending = scoringModel(loaded, { activity: 1 }, copy);
  assert.equal(pending.total, undefined);
  assert.deepEqual(pending.highlights, []);
  assert.deepEqual(pending.comparison.items, []);
  const second = await loadResult(loaded, { activity: 1 }, read, copy, incomplete);
  const project = scoringModel(second, { activity: 1 }, copy);
  assert.equal(project.totalLabel, c.objects.total);
  assert.deepEqual(project.highlights, [{ label: c.records, value: 0 }]);
  assert.deepEqual(project.comparison.items, [
    { label: c.receivedShare(20), value: 1, percent: 20 },
    { label: c.missingShare(80), value: 4, percent: 80 }
  ]);
  assert.deepEqual(calls, [people, objects].map(item => ({ name: 'getScoreResults',
    body: { activityId: item.id, dataType: 'overview', offset: Number.MAX_SAFE_INTEGER, pageSize: 5 } })));
});

test('收评分布以本场可见被评总数为分母，实际 0 和 100 与舍入接近两端的情况区分', async () => {
  const source = await loadScoring(async () => directory([people]), copy, incomplete);
  for (const [total, received, first, second] of [
    [3, 0, 0, 100], [3, 3, 100, 0], [32, 1, 3.13, 96.87],
    [50000, 1, '<0.01', '>99.99'], [50000, 49999, '>99.99', '<0.01']
  ]) {
    const loaded = await loadResult(source, { activity: 0 }, async () => overview(people, total, received, 0), copy, incomplete);
    const { comparison } = scoringModel(loaded, { activity: 0 }, copy);
    const [a, b] = comparison.items;
    assert.deepEqual([a.label, b.label], [c.receivedShare(first), c.missingShare(second)]);
    assert.deepEqual([a.value, b.value], [received, total - received]);
    assert.ok(Math.abs(a.percent + b.percent - 100) < 1e-8);
    if (typeof first === 'string') assert.ok(a.percent > 0 && a.percent < 100 && b.percent > 0 && b.percent < 100);
  }
});

test('旧管理目录不推断状态和类型，仅在单场响应确认评分对象类型', async () => {
  const source = await loadScoring(async (name, body) => {
    assert.equal(name, 'listScoreActivities');
    assert.deepEqual(body, {});
    return directory([{ id: objects.id, name: objects.name, isCurrent: true, isPaused: false, startDate: '2025-01-01' }]);
  }, copy, incomplete, 'shadow');
  assert.equal(source.card.note, c.basis);
  const model = scoringModel(source, {}, copy);
  assert.equal(model.controls.length, 1);
  assert.equal(model.controls[0].options.length, 2);
  assert.deepEqual(model.comparison.items, []);
  assert.equal(needsResult(source, {}), false);
  const loaded = await loadResult(source, { activity: 0 }, async () => overview(objects, 0, 0, 0), copy, incomplete);
  const selected = scoringModel(loaded, { activity: 0 }, copy);
  assert.equal(selected.total, 0);
  assert.equal(selected.empty, c.noObjects);
  assert.deepEqual(selected.highlights, []);
  assert.deepEqual(selected.comparison.items, []);
});

test('目录空值、目录缺项与拒绝访问分别处理，不能将异常当成零活动', async () => {
  const source = await loadScoring(async () => directory([]), copy, incomplete);
  assert.equal(needsResult(source, { activity: 0 }), false);
  assert.equal(scoringModel(source, {}, copy).empty, c.noActivities);
  assert.equal(scoringModel(source, {}, copy).total, 0);
  await assert.rejects(loadScoring(noRead, copy, incomplete, 'unknown'), rejected);
  for (const result of [null, { status: 'forbidden' }, { ...directory(), partial: true },
    { ...directory(), pagination: { total: 9, hasMore: true } }, directory([people, people]), directory([{}])]) {
    await assert.rejects(loadScoring(async () => result, copy, incomplete), rejected);
  }
});

test('拒绝越场、权限失效、不完整统计、已有跳过条目、意外明细和无法核对的空页', async () => {
  const source = await loadScoring(async () => directory(), copy, incomplete);
  const { pagination, stats } = overview(people);
  for (const override of [
    { status: 'forbidden' }, { partial: true }, { activity: objects }, { activity: { ...people, targetKind: 'object' } },
    { activity: { id: people.id } }, { dataType: 'completion' }, { overviewRows: [{ id: 'unexpected' }] },
    { skippedRecords: { count: 1, samples: [{ name: 'private' }] } }, { stats: {} },
    { stats: { ...stats, scoredMembers: 4 } }, { stats: { ...stats, recordCount: -1 } },
    { stats: { ...stats, totalMembers: '3' } }, { pagination: null },
    ...[{ hasMore: true }, { offset: 0 }, { nextOffset: 2 }, { total: 12 }, { returnedCount: 1 }]
      .map(fields => ({ pagination: { ...pagination, ...fields } }))
  ]) {
    await assert.rejects(loadResult(source, { activity: 0 }, async () => ({ ...overview(people), ...override }),
      copy, incomplete), rejected);
  }
  const forbidden = new Error('forbidden');
  await assert.rejects(loadResult(source, { activity: 0 }, async () => { throw forbidden; }, copy, incomplete),
    error => error === forbidden);
  assert.equal(source.result, null);
});

test('小程序和网页的实际模块、语料与共享源输出相同，切分组及回目录不读取单场', async () => {
  async function sample(api, labels) {
    const calls = [];
    const read = async (name, data) => {
      calls.push({ name, data });
      if (name === 'listAccessibleScoreActivities') return directory();
      assert.equal(name, 'getScoreResults');
      return overview(objects, 24, 13, 18);
    };
    const source = await api.loadScoring(read, labels, incomplete);
    const output = [api.scoringModel(source, {}, labels), api.scoringModel(source, { group: 'kind' }, labels)];
    assert.equal(calls.length, 1);
    const selected = await api.loadResult(source, { activity: 1 }, read, labels, incomplete);
    output.push(api.scoringModel(selected, { activity: 1 }, labels), api.scoringModel(selected, { activity: -1 }, labels));
    assert.equal(calls.length, 2);
    assert.deepEqual(output[2].comparison.items.map(row => row.percent), [54.17, 45.83]);
    return { calls, output };
  }
  const expected = await sample({ loadScoring, loadResult, scoringModel }, copy);
  assert.deepEqual(await sample(require('../miniprogram/utils/organizationScoring'),
    require('../miniprogram/locales/zh-CN/workspaceInsights')), expected);
  assert.deepEqual(await sample(await import('../web/src/shared/organizationScoring.js'),
    (await import('../web/src/locales/zh-CN/shared/workspaceInsights.js')).default), expected);
});
