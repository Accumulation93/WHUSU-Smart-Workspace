'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { buildScoreDashboard, buildScoreComparisons, dashboardGradient, overviewRowsComplete } = require('../shared/scoreDashboard');
const copy = require('../shared/locales/zh-CN/scoreDashboard');
const ratio = require('../shared/locales/zh-CN/scoringExtension').unknownRatio;

test('各档数值颜色与原有评分进度一致，起止色可辨，超出范围不溢出', () => {
  const { getProgressColor } = require('../miniprogram/subpackages/scoring/pages/admin/modules/adminUtils');
  for (const rate of [-10, 0, 0.01, 20, 35, 50, 65, 79.25, 99, 100, 120]) {
    const { start, end } = dashboardGradient(rate);
    assert.equal(end, getProgressColor(rate));
    assert.notEqual(start, end);
  }
});

test('收评和客观录入的颜色只表示状态，人数只决定长度，分布不暗示合格', () => {
  const color = bar => dashboardGradient(bar.percent, bar.tone).end;
  const rows = [row(60, 2, 2, [0, 1]), row(35, 2, 1, [0, null]), row(35, 2, 0, [null, null])];
  const panels = overview(rows);
  for (const key of ['progress', 'objective']) {
    const series = panels.find(p => p.key === key).bars;
    assert.deepEqual(series.map(bar => bar.percent), [33.33, 33.33, 33.33]);
    for (const [i, hue] of [152, 216, 28].entries()) {
      const only = overview([rows[i]]).find(p => p.key === key).bars[i];
      assert.equal(only.percent, 100);
      assert(color(only).startsWith('hsl(' + hue + ','));
      assert.equal(color(only), color(series[i]));
    }
  }
  for (const bar of [...panels[1].bins, ...panels[2].bars]) {
    assert(color(bar).startsWith('hsl(216,'));
  }
});

test('小程序分组对比仅多项显示选择器，单项保留静态原标签', () => {
  const { walkElements } = require('./lib/wxmlElements');
  const path = require('node:path');
  const vm = require('node:vm');
  const source = require('node:fs').readFileSync(path.resolve(__dirname,
    '../miniprogram/subpackages/scoring/pages/admin/adminWorkbenchContent.wxml'), 'utf8');
  const items = [];
  walkElements(source, (node, stack) => {
    const start = stack.findIndex(parent => parent.classes.includes('score-comparison'));
    if (start < 0 || stack.some(parent => parent.name === 'scroll-view')) return;
    if (node.name === 'text' || node.name === 'list-filter-row') items.push([node, stack.slice(start + 1)]);
  });
  for (const dimensions of [[copy.comparison.department], [copy.comparison.department, copy.comparison.identity]]) {
    for (const metrics of [[copy.mean], [copy.mean, copy.progressRate]]) {
      const context = { resultDashboard: { panel: { dimensions, metrics } } };
      const evaluate = value => vm.runInNewContext(value.slice(2, -2), context);
      const visible = item => !item.attrs['wx:if'] || evaluate(item.attrs['wx:if']);
      const rendered = items.filter(([node, parents]) => visible(node) && parents.every(visible)).map(([node]) => {
        if (node.name === 'list-filter-row') return node.attrs['data-field'];
        assert.ok(!node.attrs.bindtap && !node.attrs.catchtap);
        return evaluate(source.slice(node.end, source.indexOf('</text>', node.end)).trim());
      });
      assert.deepEqual(rendered, [dimensions.length === 1 ? dimensions[0] : 'dimension',
        metrics.length === 1 ? metrics[0] : 'metric']);
    }
  }
});

test('只按视图或对比指标重播图形，数字、滚动层与空轨不参与动画', () => {
  const { walkElements } = require('./lib/wxmlElements');
  const vm = require('node:vm');
  const source = require('node:fs').readFileSync(require('node:path').resolve(__dirname,
    '../miniprogram/subpackages/scoring/pages/admin/adminWorkbenchContent.wxml'), 'utf8');
  const marks = {};
  walkElements(source, (node, stack) => {
    if (!stack.some(parent => parent.classes.includes('score-dash'))) return;
    const css = node.attrs.class || '';
    if (!css.includes('ui-metric-')) return;
    const key = css.includes('score-dash-arc') ? 'ring'
      : stack.some(parent => parent.classes.includes('score-comparison')) ? 'comparison' : 'bar';
    assert(css.includes('progress-fill') || key === 'ring');
    assert.equal(node.attrs['wx:key'], '*this');
    marks[key] = node.attrs;
  });
  const motionKey = (key, panel, index = 0) => {
    const attrs = marks[key];
    const list = vm.runInNewContext(attrs['wx:for'].slice(2, -2), { resultDashboard: { panel }, index });
    assert.equal(list.length, 1);
    return list[0];
  };
  for (const shape of ['bar', 'ring']) {
    assert.notEqual(motionKey(shape, { key: 'progress' }), motionKey(shape, { key: 'objective' }));
  }
  assert.equal(new Set([[0, 0], [0, 1], [1, 1]].map(([dimension, metric]) =>
    motionKey('comparison', { dimension, metric }))).size, 3);
  for (const shape of ['bar', 'comparison']) {
    const condition = marks[shape].class.split('{{')[1].split('}}')[0];
    const animate = (percent, index) => vm.runInNewContext(condition, { item: { percent }, index });
    assert.equal(animate(0, 0), '');
    assert.equal(animate(25, 0), 'ui-metric-rise');
    assert.equal(animate(25, 6), '');
  }
});

function row(finalScore, expectedScorerCount = 1, submittedScorerCount = 0, items = []) {
  return {
    finalScore, hasFinalScore: finalScore != null, expectedScorerCount, submittedScorerCount,
    objectiveItems: items.map((score, i) => ({ itemId: String(i), score }))
  };
}

function overview(rows, objectMode = false, overrides = {}) {
  const stats = {
    totalMembers: rows.length,
    recordCount: rows.reduce((sum, item) => sum + item.submittedScorerCount, 0),
    ...overrides
  };
  return buildScoreDashboard({ mode: 'overview', objectMode, stats, rows }, copy, ratio);
}

function completion(departments, totalMembers, completedMembers) {
  return buildScoreDashboard({
    mode: 'completion', stats: { totalMembers, completedMembers }, departments,
    rows: [row(99, 1, 1, [100])]
  }, copy);
}

const keys = panels => panels.map(panel => panel.key);
const values = metrics => metrics.map(item => item.value);

test('只允许完整名单用于排名、统计和本地排序，分页字段可省略但提供后必须一致', () => {
  const result = { overviewRows: [row(10), row(20)], stats: { totalMembers: 2 } };
  const page = { offset: 0, nextOffset: 2, returnedCount: 2, total: 2, hasMore: false };
  assert.equal(overviewRowsComplete(result), true);
  assert.equal(overviewRowsComplete({ ...result, pagination: page }), true);
  assert.equal(overviewRowsComplete({ ...result, stats: {} }), false);
  assert.equal(overviewRowsComplete({ ...result, stats: { totalMembers: 1 } }), false);
  for (const change of [{ hasMore: true }, { total: 3 }, { offset: 1 }, { nextOffset: 1 }, { returnedCount: 1 }]) {
    assert.equal(overviewRowsComplete({ ...result, pagination: { ...page, ...change } }), false);
  }
});

test('按模板累计题次，活动的待交题数不改变问卷总占比，0% 上限与无上限分开', () => {
  const unknownRatio = {
    templates: [
      { templateId: 'a', templateName: 'A', unknownCount: 0, unknownEligibleCount: 20 },
      { templateId: 'b', templateName: 'A', unknownCount: 1, unknownEligibleCount: 4,
        scopes: [{ scopeType: 'record', maxPercent: '0' }], recordsAboveRecordLimit: 1 },
      { templateId: 'a', templateName: 'A', unknownCount: 2, unknownEligibleCount: 6 },
      { templateId: 'c', templateName: 'C', unknownCount: 0, unknownEligibleCount: 0 }
    ],
    policies: [
      { scopeType: 'scorer_activity_total', maxPercent: 15, unknownCount: 9, unknownEligibleCount: 100,
        violatingScorerCount: 2, scorerCount: 8 },
      { scopeType: 'clause_templates', recordsAboveLimit: 3 }
    ]
  };
  const original = structuredClone(unknownRatio);
  const panels = overview([row(42, 1, 1, [0])], true, { unknownRatio });
  assert.deepEqual(keys(panels), ['progress', 'scores', 'records', 'objective', 'unknown']);
  const panel = panels.at(-1);
  assert.equal(panel.value, '10%');
  assert.deepEqual(values(panel.metrics), ['3', '30', '6']);
  assert.deepEqual(values(panel.details), ['9%', '7.69%', '25%']);
  assert.equal(panel.templateCount, 2);
  assert.deepEqual(panel.details.map(item => item.position), [undefined, 1, 2]);
  assert.equal(panel.headline, copy.unknownTemplateTotal);
  assert.deepEqual(panel.details.map(item => item.progressPercent), [9, 7.69, 25]);
  assert.equal(panel.details[0].sample, copy.comparison.ratioSample(2, 8));
  assert.equal(panel.details[0].sampleWarning, true);
  assert.deepEqual(panel.details[1].limits, []);
  assert.deepEqual(panel.details[2].limits, [copy.unknownLimit(ratio.scopes.record, 0)]);
  assert.deepEqual(unknownRatio, original);
});

test('单个可统计模板的主图保留不同范围的上限及同范围不同上限，活动累计与超限人数独立显示', () => {
  const template = { templateId: 'A', templateName: 'Alpha', unknownCount: 1, unknownEligibleCount: 4 };
  const panel = overview([row(72)], false, { unknownRatio: {
    templates: [
      { ...template, scopes: [{ scopeType: 'record', maxPercent: 0 }, { scopeType: 'all_scorers', maxPercent: 20 }] },
      { ...template, scopes: [{ scopeType: 'record', maxPercent: 0 }, { scopeType: 'all_scorers', maxPercent: 30 }] },
      { templateId: 'B', unknownCount: 0, unknownEligibleCount: 0 }
    ],
    policies: [{ scopeType: 'scorer_activity_total', maxPercent: 15, unknownCount: 9, unknownEligibleCount: 100,
      violatingScorerCount: 1, scorerCount: 8 }]
  } }).at(-1);
  assert.equal(panel.headline, 'Alpha');
  assert.equal(panel.templateCount, 1);
  assert.equal(panel.value, '25%');
  assert.deepEqual(values(panel.metrics), ['2', '8', '1']);
  assert.deepEqual(panel.limits, [
    copy.unknownLimit(ratio.scopes.record, 0),
    copy.unknownLimit(ratio.scopes.all_scorers, 20),
    copy.unknownLimit(ratio.scopes.all_scorers, 30)
  ]);
  assert.deepEqual(values(panel.details), ['9%']);
  assert.equal(panel.details[0].sample, copy.comparison.ratioSample(1, 8));
  assert.equal(panel.details[0].sampleWarning, true);
});

test('仅有活动上限时不显示问卷总计，没有可选题时不造百分比，完成情况和残缺名单不显示该页签', () => {
  const unknownRatio = { policies: [{ scopeType: 'scorer_activity_total', maxPercent: 0,
    unknownCount: 0, unknownEligibleCount: 0, scorerCount: 0, violatingScorerCount: 0 }] };
  const panel = overview([row(0)], false, { unknownRatio }).at(-1);
  assert.equal(panel.key, 'unknown');
  assert.equal(panel.percent, null);
  assert.deepEqual(panel.metrics, []);
  assert.equal(panel.details[0].value, copy.missing);
  assert.equal(panel.details[0].sample, '');
  assert.deepEqual(panel.details[0].limits, [ratio.policy.summary.scorerActivityTotal({ maxPercent: 0 })]);
  assert.deepEqual(overview([row(null)], false, { unknownRatio, totalMembers: 2 }), []);
  assert.deepEqual(keys(buildScoreDashboard({ mode: 'completion', stats: { totalMembers: 1,
    completedMembers: 0, unknownRatio }, departments: [{ groupName: 'D', memberCount: 1, completedCount: 0 }]
  }, copy, ratio)), ['scorers']);
  for (const invalid of [null, {}, { templates: [] }, { templates: [
    { templateId: 't', unknownCount: 0, unknownEligibleCount: 0 },
    { templateId: 't', unknownCount: 12, unknownEligibleCount: 10 }
  ] }]) assert.ok(!keys(overview([row(0)], false, { unknownRatio: invalid })).includes('unknown'));
});

test('收评进度按应收份数加权，记录分布按被评岗位分组，同一人不同岗位不合并', () => {
  const rows = [
    { ...row(0, 1, 1), personId: 'p', targetId: 'a' },
    { ...row(null, 7, 5), personId: 'p', targetId: 'b' },
    row(null, 3), row(14, 2, 2), row(89, 4, 4), row(20, 0, 0, [20])
  ];
  const panels = overview(rows, false, { scoredMembers: 3, completedMembers: 42 });
  assert.deepEqual(keys(panels), ['progress', 'scores', 'records', 'objective']);
  const [progress, scores, records] = panels;
  assert.equal(progress.value, '70.59%');
  assert.deepEqual(values(progress.metrics), ['12', '17', '5']);
  assert.deepEqual(values(progress.bars), ['3', '1', '1']);
  assert.deepEqual(progress.bars.map(item => item.percent), [60, 20, 20]);
  assert.deepEqual(values(scores.counts), ['4', '2']);
  assert.equal(scores.percent, null);
  assert.equal(records.value, '12');
  assert.deepEqual(values(records.metrics), ['2', '5', '2']);
  assert.deepEqual(values(records.bars), ['2', '1', '2', '1']);
  assert.equal(records.caption, copy.recordPeople);
});

test('得分分布保留负分、零分和超过百分的分数，分界点不重复，失效记录不参与均值', () => {
  const rows = [-25, 0, 25, 50, 75, 100, 125].map(value => row(value));
  rows.push({ ...row(150), hasFinalScore: false }, row(null));
  const scores = overview(rows)[1];
  assert.equal(scores.value, '50');
  assert.deepEqual(values(scores.metrics), ['125', '50', '-25']);
  assert.deepEqual(values(scores.counts), ['7', '2']);
  assert.deepEqual(values(scores.bins), ['2', '1', '1', '1', '2']);
  const boundaries = [-1.1, -0.9, -0.7, -0.5, -0.3, -0.1].map(value => row(value));
  const decimal = overview(boundaries)[1];
  assert.equal(decimal.value, '-0.6');
  assert.deepEqual(values(decimal.bins), ['1', '1', '1', '1', '2']);
  assert.deepEqual(decimal.bins.map(bin => bin.percent), [50, 50, 50, 50, 100]);
  assert.equal(decimal.bins[0].label, copy.scoreRange({ low: '-1.1', high: '-0.9', last: false }));
  assert.equal(decimal.bins[4].label, copy.scoreRange({ low: '-0.3', high: '-0.1', last: true }));
});

test('分数段容纳千分之一的分差，同分只建一柱，无总分保留缺分数量', () => {
  const narrow = overview([row(21.962), row(21.963)])[1];
  assert.equal(narrow.value, '21.963');
  assert.equal(narrow.metrics[1].value, '21.963');
  assert.equal(new Set(narrow.bins.map(bin => bin.label)).size, 5);
  const zero = overview([row(0), row('0')])[1];
  assert.deepEqual(zero.bins, [{ label: '0', value: '2', percent: 100, tone: 'count' }]);
  const empty = overview([row(null, 1, 1), row(null)])[1];
  assert.deepEqual(values(empty.counts), ['0', '2']);
  assert.equal(empty.value, copy.missing);
  assert.equal(empty.empty, copy.noScores);
  assert.deepEqual(empty.bins, []);
});

test('同名对象按各自结果统计，客观零分有效，缺录留空，无应录项的对象不进入录入率', () => {
  const rows = [row(29, 0, 0, [20, 9]), row(null, 0, 0, [0, null]), row(null, 0, 0, [null]), row(null, 0)]
    .map((item, i) => ({ ...item, targetId: String(i), name: 'A' }));
  const panels = overview(rows, true);
  assert.deepEqual(keys(panels), ['scores', 'objective']);
  assert.equal(panels[0].caption, copy.scoreObjects);
  assert.equal(panels[0].value, '29');
  assert.equal(panels[1].caption, copy.receiptObjects);
  assert.equal(panels[1].percent, 60);
  assert.deepEqual(values(panels[1].metrics), ['3', '5', '2']);
  assert.deepEqual(values(panels[1].bars), ['1', '1', '1']);
  const mixed = overview([...rows, row(70, 1, 1)], true);
  assert.equal(mixed[0].caption, copy.receiptObjects);
  assert.equal(mixed[2].metrics[0].label, copy.recordMeanObjects);
  assert.equal(mixed[2].caption, copy.recordObjects);
});

test('只使用完整的筛选结果，统计包括第 51 行，不复用权限外或缺失的分组', () => {
  const rows = Array.from({ length: 50 }, () => row(null));
  assert.deepEqual(overview(rows, false, { totalMembers: 51 }), []);
  assert.deepEqual(overview([]), []);
  const all = overview([...rows, row(10, 1, 1)]);
  assert.deepEqual(values(all[1].counts), ['1', '50']);
  assert.equal(all[2].value, '1');
  assert.deepEqual(keys(overview([row(10)], false, { recordCount: 19 })), ['progress', 'scores']);
  assert.deepEqual(keys(overview([{ finalScore: 10 }])), ['scores']);
  assert.deepEqual(keys(overview([row(' ', 1, 0, [''])])), ['progress', 'records']);
  assert.deepEqual(buildScoreDashboard({ mode: 'other', stats: { totalMembers: 1 }, rows: [row(1)] }, copy), []);
});

test('评分岗位和任务分开计算，部门按剩余量排序，各取前四，输入顺序不变', () => {
  const departments = [1, 2, 3, 4, 5].map(i => ({
    groupName: String(i), memberCount: 5, completedCount: 5 - i,
    expectedTotal: 20, submittedTotal: i + 10
  }));
  const [scorers, tasks] = completion(departments, 25, 10);
  assert.equal(scorers.percent, 40);
  assert.deepEqual(values(scorers.metrics), ['10', '25', '15']);
  assert.deepEqual(values(scorers.bars), ['5', '4', '3', '2']);
  assert.deepEqual(scorers.bars.map(bar => bar.percent), [100, 80, 60, 40]);
  assert.equal(scorers.caption, copy.scorerDepartments(5));
  assert.equal(tasks.percent, 65);
  assert.deepEqual(values(tasks.metrics), ['65', '100', '35']);
  assert.deepEqual(values(tasks.bars), ['9', '8', '7', '6']);
  assert.equal(tasks.caption, copy.taskDepartments(5));
  for (const panel of [scorers, tasks]) {
    const shades = panel.bars.map(bar => {
      const { start, end } = dashboardGradient(bar.percent, bar.tone);
      assert.match(start, /^hsl\(216, 90%, \d+%\)$/);
      assert.match(end, /^hsl\(216, 90%, \d+%\)$/);
      return [start, end].map(color => Number(color.match(/(\d+)%\)$/)[1]));
    });
    for (let i = 1; i < shades.length; i++) {
      assert.ok(shades[i][0] > shades[i - 1][0] && shades[i][1] > shades[i - 1][1]);
    }
  }
  assert.deepEqual(departments.map(row => row.groupName), ['1', '2', '3', '4', '5']);
});

test('已提交不等于已完成，全部完成时不显示待办部门，未返回任务总数时仅显示岗位', () => {
  const group = { groupName: 'A', memberCount: 1, completedCount: 0, expectedTotal: 3, submittedTotal: 1 };
  const [scorers, tasks] = completion([group], 1, 0);
  assert.equal(scorers.value, '0%');
  assert.equal(tasks.value, '33.33%');
  const finished = completion([{ ...group, completedCount: 1, submittedTotal: 3 }], 1, 1);
  for (const panel of finished) {
    assert.equal(panel.value, '100%');
    assert.deepEqual(panel.bars, []);
    assert.equal(panel.caption, '');
  }
  assert.deepEqual(keys(completion([{ ...group, expectedTotal: undefined }], 1, 0)), ['scorers']);
  assert.deepEqual(completion([group], 2, 0), []);
  assert.deepEqual(completion([], 0, 0), []);
});

function compare(rows, objectMode = false, stats = {}) {
  return buildScoreComparisons({ mode: 'overview', objectMode, rows, stats: {
    totalMembers: rows.length, recordCount: rows.reduce((sum, item) => sum + item.submittedScorerCount, 0), ...stats
  } }, copy);
}

test('调组前的答卷仍计入记录分布与部门比较，不能抵扣当前待评任务', () => {
  const rows = [
    { ...row(80, 1, 0), recordCount: 2, department: 'A' },
    { ...row(70, 1, 1), department: 'B' }
  ];
  const stats = { recordCount: 3 };
  const [progress, scores, records] = overview(rows, false, stats);
  assert.equal(progress.value, '50%');
  assert.equal(scores.value, '75');
  assert.equal(records.value, '3');
  assert.deepEqual(values(records.bars), ['0', '1', '1', '0']);
  const [department] = compare(rows, false, stats);
  const byGroup = key => department.metrics.find(item => item.key === key).rows.map(r => [r.label, r.value]);
  assert.deepEqual(byGroup('progress'), [['B', '100%'], ['A', '0%']]);
  assert.deepEqual(byGroup('records'), [['A', '2'], ['B', '1']]);

  const historical = rows.map(item => ({ ...item, recordCount: 1, expectedScorerCount: 0, submittedScorerCount: 0 }));
  assert.deepEqual(keys(overview(historical, false, { recordCount: 2 })), ['scores', 'records']);
  assert.deepEqual(keys(compare(historical, false, { recordCount: 2 })[0].metrics), ['mean', 'records']);
});

test('部门、同名职能组和身份分别对比，样本随指标变化，正负分数轴以零为起点', () => {
  const a = { department: 'A', workGroup: 'A · Team', identity: 'I', personId: 'p' };
  const b = { department: 'B', workGroup: 'Team', identity: 'II', personId: 'p' };
  const rows = [
    { ...row(-30, 1, 1, [0]), ...a }, { ...row(10, 3, 1, [null, null]), ...a },
    { ...row(null, 2, 0), ...a }, { ...row(30, 2, 0, [1, 2]), ...b },
    { ...row(0, 0, 0), department: 'C', identity: 'II' },
    { ...row(null, 0, 0), department: 'D', identity: 'I' }
  ];
  const groups = compare(rows);
  assert.deepEqual(keys(groups), ['department', 'workGroup', 'identity']);
  assert.deepEqual(keys(groups[0].metrics), ['mean', 'progress', 'records', 'objective']);
  const [mean, progress, records, objective] = groups[0].metrics;
  assert([...mean.rows, ...records.rows].every(item => item.tone === 'count'));
  assert([...progress.rows, ...objective.rows].every(item => !item.tone));
  assert.equal(mean.zero, 25);
  assert.deepEqual(values(mean.rows), ['30', '0', '-10', copy.missing]);
  assert.deepEqual(mean.rows.map(r => [r.offset, r.percent]), [[25, 75], [25, 0], [0, 25], [25, 0]]);
  assert.equal(mean.rows[2].sample, copy.comparison.meanSample(2, false));
  assert.equal(mean.rows[3].sample, '');
  assert.deepEqual(values(progress.rows), ['33.33%', '0%', copy.missing, copy.missing]);
  assert.equal(progress.rows[0].sample, copy.comparison.ratioSample(2, 6));
  assert.equal(records.rows[0].sample, copy.comparison.recordSample(3, false));
  assert.equal(objective.rows[1].sample, copy.comparison.ratioSample(1, 3));
  assert.deepEqual(groups[1].metrics[0].rows.map(r => [r.label, r.subtitle]), [['Team', 'B'], ['Team', 'A']]);
  assert.equal(groups[2].metrics[0].rows[0].value, '15');
});

test('对象分组只按真实分组名比较，没有两组可比样本的指标隐藏', () => {
  const rows = [
    { ...row(-20, 0, 0, [0]), department: 'A', groupName: 'X' },
    { ...row(-10, 0, 0, [null]), department: 'B', groupName: 'Y' },
    { ...row(null, 0, 0, [null]), department: 'C', groupName: '' }
  ];
  const groups = compare(rows, true);
  assert.deepEqual(keys(groups), ['groupName']);
  assert.deepEqual(keys(groups[0].metrics), ['mean', 'objective']);
  const [mean, objective] = groups[0].metrics;
  assert.equal(mean.zero, 100);
  assert.deepEqual(mean.rows.map(r => [r.offset, r.percent]), [[50, 50], [0, 100]]);
  assert.equal(mean.rows[0].sample, copy.comparison.meanSample(1, true));
  assert.deepEqual(values(objective.rows), ['100%', '0%']);
  assert.deepEqual(compare(rows.slice(1), true), []);
  rows[0].objectiveItems = [];
  assert.deepEqual(keys(compare(rows, true)[0].metrics), ['mean']);
  assert.deepEqual(compare(rows, true, { totalMembers: 4 }), []);
});

test('对比计入第 51 行，零条评分保留为零，未返回的数值不补零', () => {
  const rows = Array.from({ length: 50 }, () => ({ ...row(null), department: 'A' }));
  rows.push({ ...row(0), department: 'B' });
  const [dept] = compare(rows);
  assert.deepEqual(keys(dept.metrics), ['progress', 'records']);
  assert.deepEqual(values(dept.metrics[1].rows), ['0', '0']);
  assert.deepEqual(dept.metrics[1].rows.map(r => r.percent), [0, 0]);
  assert.equal(dept.metrics[1].rows[0].sample, copy.comparison.recordSample(50, false));
  rows[0].submittedScorerCount = undefined;
  assert.deepEqual(compare(rows), []);
});

test('部门、岗位和任务按各自分母对比，明细短缺、重复或与部门不符时只保留汇总', () => {
  const departments = [
    { groupName: 'A', memberCount: 2, completedCount: 1, expectedTotal: 6, submittedTotal: 2 },
    { groupName: 'B', memberCount: 1, completedCount: 0, expectedTotal: 3, submittedTotal: 2 }
  ];
  const input = { mode: 'completion', objectMode: true, departments,
    stats: { totalMembers: 3, completedMembers: 1 }, rows: [{ department: 'C' }] };
  const details = [
    { scorerKey: 'a', department: 'A', workGroup: 'T', identity: 'I', expectedCount: 1, submittedCount: 1 },
    { scorerKey: 'b', department: 'A', workGroup: 'U', identity: 'II', expectedCount: 5, submittedCount: 1 },
    { scorerKey: 'c', department: 'B', workGroup: 'T', identity: 'I', expectedCount: 3, submittedCount: 2 }
  ];
  const summary = buildScoreComparisons(input, copy);
  assert.deepEqual(keys(summary), ['department']);
  assert.deepEqual(keys(summary[0].metrics), ['scorers', 'tasks']);
  assert.deepEqual(values(summary[0].metrics[0].rows), ['50%', '0%']);
  assert.deepEqual(values(summary[0].metrics[1].rows), ['66.67%', '33.33%']);
  const panel = scorerRows => buildScoreComparisons({ ...input, scorerRows }, copy);
  const detailed = panel(details);
  assert.deepEqual(keys(detailed), ['department', 'workGroup', 'identity']);
  assert.equal(detailed[1].metrics[0].rows.length, 3);
  assert.deepEqual(values(detailed[2].metrics[1].rows), ['75%', '20%']);
  assert.deepEqual(panel(details.slice(0, 2)), summary);
  assert.deepEqual(panel([details[0], { ...details[1], scorerKey: 'a' }, details[2]]), summary);
  assert.deepEqual(panel([details[0], { ...details[1], submittedCount: 2 }, details[2]]), summary);
  const single = buildScoreComparisons({ ...input, departments: departments.slice(0, 1),
    stats: { totalMembers: 2, completedMembers: 1 }, scorerRows: details.slice(0, 2) }, copy);
  assert.deepEqual(keys(single), ['workGroup', 'identity']);
});
