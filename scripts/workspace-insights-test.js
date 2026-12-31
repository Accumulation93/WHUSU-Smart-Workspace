'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { buildInsights } = require('../shared/workspaceInsights');

const copy = { group: 'Group', range: 'Range', all: 'All' };
const field = key => ({ key, label: key });
const ranges = [7, 30, 0, -7, -30].map(days => ({ days, label: String(days) }));
const dated = {
  anchor: '2027-01-02', ranges, totalLabel: 'Total', trendLabel: 'Trend',
  rows: ['2026-07-20', '2026-12-03', '2026-12-04', '2026-12-26', '2026-12-27', '2026-12-27',
    '2027-01-02', '2027-01-08', '2027-01-09', '2027-01-31', '2027-02-01', '', null, 'invalid']
    .map((date, index) => ({ date, status: index % 2 }))
};

test('近 7/30 天与未来 7/30 天都含锚点，跨年不挤入其他日期，全天补零', () => {
  for (const [range, start, end, count] of [
    [7, '2026-12-27', '2027-01-02', 3],
    [30, '2026-12-04', '2027-01-02', 5],
    [-7, '2027-01-02', '2027-01-08', 2],
    [-30, '2027-01-02', '2027-01-31', 4]
  ]) {
    const { selection, total, trend, controls } = buildInsights(dated, { range }, copy);
    assert.deepEqual(selection, { range });
    assert.equal(total, count);
    assert.equal(controls[0].options[controls[0].index].value, range);
    assert.equal(trend.start, start);
    assert.equal(trend.end, end);
    assert.equal(trend.points.length, Math.abs(range));
    assert.equal(trend.points[0].date, start);
    assert.equal(trend.points.at(-1).date, end);
    assert.equal(trend.points.reduce((n, p) => n + p.value, 0), total);
  }
  const { trend } = buildInsights(dated, {}, copy);
  assert.deepEqual(trend.points.map(p => p.percent), [100, 0, 0, 0, 0, 0, 50]);
  assert.equal(trend.points[0].label, '12-27');
  assert.equal(trend.points.at(-1).label, '01-02');
});

test('不限日期包含历史、未来与未知日期，但趋势只显示明确的日期窗', () => {
  for (const windowDays of [undefined, -7]) {
    const panel = buildInsights({ ...dated, windowDays }, { range: 0 }, copy);
    assert.equal(panel.total, dated.rows.length);
    assert.equal(panel.trend.points.length, windowDays ? 7 : 30);
    assert.equal(panel.trend.points[0].value, 1);
    assert.equal(panel.trend.points.reduce((n, p) => n + p.value, 0), windowDays ? 2 : 5);
  }
});

test('月历使用覆盖日而非原始重复规则日期，跨日各天可见，同日、合计和来源各自去重', () => {
  const rows = [
    ['2024-01-31', 0, 'A'], ['2024-02-01', 1, 'A'], ['2024-02-02', 1, 'A'],
    ['2024-02-02', 1, 'A'], ['2024-02-02', 2, 'B'], ['2024-02-29', 3, 'B'],
    ['2024-03-01', 3, 'B']
  ].map(([date, occurrence, source]) => ({ date, occurrence, source, occurrenceDate: '2023-09-01' }));
  const panel = buildInsights({
    start: '2024-02-01', end: '2024-02-29', rows, distinctKey: 'occurrence',
    trendLabel: 'Days', groups: [field('source')], totalLabel: 'Occurrences'
  }, {}, copy);
  assert.equal(panel.total, 3);
  assert.equal(panel.trend.points.length, 29);
  assert.deepEqual(panel.trend.points.map(p => p.value).filter(Boolean), [1, 2, 1]);
  assert.deepEqual(panel.comparison.items, [
    { label: 'B', value: 2, percent: 100 }, { label: 'A', value: 1, percent: 50 }
  ]);
  assert.equal(panel.controls.length, 0);
  assert.equal(panel.comparison.label, 'source');
});

test('人事联合筛选要求同一条工作记录匹配，同一人每组、合计各计一次，缺字段不补值', () => {
  const rows = [
    { person: 0, dept: 'A', role: ['R', 'R'] }, { person: 0, dept: 'A', role: 'R' },
    { person: 0, dept: 'B', role: 'Q' }, { person: 1, dept: 'A', role: ['R', 'Q'] },
    { person: 2 }
  ].map(row => Object.freeze({ ...row, metadata: 'never-expose' }));
  const source = { rows, groups: [field('dept'), field('role')], filters: [field('dept'), field('role')],
    distinctKey: 'person', totalLabel: 'People' };
  const all = buildInsights(source, null, copy);
  assert.equal(all.total, 3);
  assert.equal(all.trend, null);
  assert.equal(all.controls.length, 3);
  assert.deepEqual(all.comparison.items.map(x => x.value), [2, 1]);
  assert.doesNotMatch(JSON.stringify(all), /person|never-expose/);
  const selected = Object.freeze({ dept: 'A', role: 'Q', group: 'role' });
  const scoped = buildInsights(source, selected, copy);
  assert.equal(scoped.total, 1);
  assert.equal(scoped.comparison.label, 'role');
  assert.deepEqual(scoped.comparison.items.map(x => x.value), [1, 1]);
  assert.equal(buildInsights(source, { dept: 'A', group: 'role' }, copy).total, 2);
});

test('选项用原值而非下标，变更范围时清掉过期选项，显式标签不泄露未声明类别', () => {
  const defs = { ...field('status'), options: [{ value: 1, label: 'Y' }, { value: 0, label: 'N' }] };
  const source = { ...dated, groups: [defs], filters: [defs], rows: [
    ...dated.rows, { date: dated.anchor, status: 'hidden-category' }
  ] };
  const before = buildInsights(source, { status: 0, range: 7 }, copy);
  assert.equal(before.selection.status, 0);
  assert.equal(before.controls[1].index, 2);
  assert.equal(before.total, 2);
  assert.deepEqual(before.comparison.items, [
    { label: 'N', value: 2, percent: 100 }, { label: 'Y', value: 0, percent: 0 }
  ]);
  const after = buildInsights(source, { status: '0', range: -1, group: 'lost', extra: 'private' }, copy);
  assert.deepEqual(after.selection, { status: '', range: 7, group: 'status' });
  assert.equal(after.total, 4);
  assert.doesNotMatch(JSON.stringify(after), /hidden-category|lost|private/);
});

test('单一筛选等同全部时隐藏并清掉原选择，数据恢复后不得沿用隐藏值', () => {
  const source = {
    filters: [field('status')], groups: [field('status')],
    rows: [{ status: 0 }, { status: [0] }, { status: 1 }]
  };
  const initial = buildInsights(source, { status: 0 }, copy);
  assert.equal(initial.total, 2);
  const only = buildInsights({ ...source, rows: source.rows.slice(0, 2) }, initial.selection, copy);
  assert.equal(only.controls.length, 0);
  assert.equal(only.selection.status, '');
  assert.deepEqual(only.comparison.items, [{ label: '0', value: 2, percent: 100 }]);
  const restored = buildInsights(source, only.selection, copy);
  assert.equal(restored.total, 3);
  assert.equal(restored.controls[0].index, 0);
  const partial = buildInsights({ ...source, rows: [{ status: 0 }, {}] }, initial.selection, copy);
  assert.equal(partial.total, 1);
  assert.equal(partial.controls[0].index, 1);
});

test('已取全的空范围显示零，缺少可靠日期的记录不虚构日期', () => {
  const result = buildInsights({ ...dated, rows: [] }, {}, copy);
  assert.equal(result.total, 0);
  assert.ok(result.trend.points.every(p => p.value === 0 && p.percent === 0));
  assert.deepEqual(result.comparison.items, []);
  const unknown = buildInsights({ ...dated, anchor: '', ranges: ranges.slice(0, 1) }, {}, copy);
  assert.equal(unknown.total, 0);
  assert.equal(unknown.trend, null);
});

test('一万条记录按日期与标签交叉统计，分组与每日计数等同逐项筛选，输出不复制原列表', () => {
  const rows = Array.from({ length: 10000 }, (_, i) => ({
    date: '2026-01-' + String(i % 31 + 1).padStart(2, '0'), status: i % 7,
    category: ['A', 'B', 'C', '__proto__', 'constructor'][i % 5], private: 'secret-' + i
  }));
  const result = buildInsights({ start: '2026-01-01', end: '2026-01-31', rows,
    filters: [field('status')], groups: [field('category')], trendLabel: 'Trend', totalLabel: 'Count'
  }, { status: 0 }, copy);
  const expected = rows.filter(row => row.status === 0);
  assert.equal(result.total, expected.length);
  assert.equal(result.comparison.items.length, 5);
  for (const item of result.comparison.items) assert.equal(item.value, expected.filter(row => row.category === item.label).length);
  for (const item of result.trend.points) assert.equal(item.value, expected.filter(row => row.date === item.date).length);
  assert.ok(JSON.stringify(result).length < 4096);
  assert.doesNotMatch(JSON.stringify(result), /secret-/);
});

test('按组合人数统计时，每组和每日独立去重，数量不改变原始行数或控件值', () => {
  const source = {
    rows: [
      { key: 0, count: 3000000, role: 'A', team: 'One', date: '2027-02-01' },
      { key: 0, count: 3000000, role: 'B', team: 'One', date: '2027-02-01' },
      { key: 0, count: 3000000, role: 'B', team: 'Two', date: '2027-02-02' },
      { key: 1, count: 2, role: 'C', team: 'Two', date: '2027-02-02' }
    ],
    start: '2027-02-01', end: '2027-02-03', filters: [field('role')], groups: [field('team')],
    weightKey: 'count', distinctKey: 'key'
  };
  const all = buildInsights(source, {}, copy);
  assert.equal(all.total, 3000002);
  assert.deepEqual(all.comparison.items.map(item => item.value), [3000002, 3000000]);
  assert.deepEqual(all.trend.points.map(item => item.value), [3000000, 3000002, 0]);
  assert.deepEqual(buildInsights(source, { role: 'A' }, copy).comparison.items.map(item => item.value), [3000000, 0]);
  assert.equal(buildInsights({ ...source, weightKey: undefined }, {}, copy).total, 2);
  assert.equal(source.rows.length, 4);
});

test('非法、缺失或冲突的组合人数不能静默计为一人', () => {
  const source = { distinctKey: 'id', weightKey: 'n' };
  for (const rows of [[{ id: 0 }], [{ n: 5 }], [{ id: 0, n: -1 }], [{ id: 0, n: 1.5 }],
    [{ id: 0, n: 2 }, { id: 0, n: 3 }], [{ id: 1, n: Number.MAX_SAFE_INTEGER }, { id: 2, n: 1 }]]) {
    assert.throws(() => buildInsights({ ...source, rows }, {}, copy), RangeError);
  }
  assert.equal(buildInsights({ ...source, rows: [{ id: 0, n: 0 }] }, {}, copy).total, 0);
});

test('微信与网页实际加载的模块在五种日期范围与筛选项变化后输出一致', async () => {
  const mini = require('../miniprogram/utils/workspaceInsights');
  const web = await import('../web/src/shared/workspaceInsights.js');
  const source = { ...dated, filters: [field('status')], groups: [field('status')] };
  for (const { days: range } of ranges) {
    for (const rows of [source.rows, source.rows.filter(row => row.status === 0), []]) {
      const panel = { ...source, rows };
      const selection = { range, status: 0 };
      const expected = buildInsights(panel, selection, copy);
      assert.deepEqual(mini.buildInsights(panel, selection, copy), expected);
      assert.deepEqual(web.buildInsights(panel, selection, copy), expected);
    }
  }
});
