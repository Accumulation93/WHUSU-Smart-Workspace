// 由 scripts/sync-shared-modules.js 从唯一源生成，请勿直接修改；修改唯一源后重新运行 node scripts/sync-shared-modules.js --write
'use strict';

import groupNames from './workGroupLabels.js';
function numeric(value) {
  if (typeof value === 'number') return value;
  return typeof value === 'string' && value.trim() ? Number(value) : NaN;
}

function count(value) {
  const number = numeric(value);
  return Number.isSafeInteger(number) && number >= 0 ? number : NaN;
}

function percentage(value, total) {
  return Math.round(value * 10000 / total) / 100;
}

function metric(label, value) {
  return { label, value: String(value) };
}

function bars(labels, values, base) {
  return labels.map((label, i) => ({
    label, value: String(values[i]), percent: percentage(values[i], base)
  }));
}

function panel(copy, key, headline, value, fields) {
  return {
    key, label: copy.tabs[key], headline, value: String(value), percent: null,
    metrics: [], caption: '', bars: [], bins: [], counts: [], empty: '', ...fields
  };
}

function ratePanel(copy, key, headline, labels, done, total, caption, columns) {
  const percent = percentage(done, total);
  return panel(copy, key, headline, percent + '%', {
    percent, caption, bars: columns,
    metrics: [metric(labels[0], done), metric(labels[1], total), metric(labels[2], total - done)]
  });
}

function objectiveCounts(row) {
  if (!Array.isArray(row.objectiveItems)) return null;
  let done = 0;
  for (const item of row.objectiveItems) {
    if (!item) return null;
    if (item.score === null) continue;
    if (!Number.isFinite(numeric(item.score))) return null;
    done++;
  }
  return [done, row.objectiveItems.length];
}

function receiptPanel(rows, copy, objectMode, objective) {
  let done = 0;
  let total = 0;
  let targets = 0;
  const groups = [0, 0, 0];
  for (const row of rows) {
    const pair = objective ? objectiveCounts(row)
      : [count(row.submittedScorerCount), count(row.expectedScorerCount)];
    if (!pair || !(pair[0] <= pair[1])) return null;
    if (!pair[1]) continue;
    done += pair[0];
    total += pair[1];
    targets++;
    groups[pair[0] === pair[1] ? 0 : pair[0] ? 1 : 2]++;
  }
  if (!total) return null;
  const caption = objectMode ? copy.receiptObjects : copy.receiptPeople;
  return objective
    ? ratePanel(copy, 'objective', copy.objectiveRate, [copy.entered, copy.required, copy.unentered],
      done, total, caption, bars([copy.objectiveFull, copy.objectivePartial, copy.objectiveNone], groups, targets))
    : ratePanel(copy, 'progress', copy.progressRate, [copy.received, copy.expected, copy.pending],
      done, total, caption, bars([copy.full, copy.partial, copy.none], groups, targets));
}

// The API rounds totals to thousandths. Integer arithmetic keeps exact bin boundaries
// even for narrow ranges such as 0.001 to 0.002 and negative scores.
function scoreBins(scores, copy) {
  const start = scores[0];
  const span = scores[scores.length - 1] - start;
  const size = span ? 5 : 1;
  const values = Array(size).fill(0);
  for (const score of scores) {
    const index = span ? Math.min(size - 1, Math.floor((score - start) * size / span)) : 0;
    values[index]++;
  }
  const edge = i => String((start * size + span * i) / (size * 1000));
  const labels = values.map((_, i) => copy.scoreRange({
    low: edge(i), high: edge(i + 1), last: i === size - 1
  }));
  return bars(labels, values, Math.max(...values));
}

function scoreUnits(row) {
  if (row.hasFinalScore === false || (row.finalScore === null && row.hasFinalScore !== true)) return null;
  const score = Math.round(numeric(row.finalScore) * 1000);
  return Number.isSafeInteger(score) ? score : NaN;
}

// Check the server response before local filters and visible-row windows are applied.
function overviewRowsComplete(result) {
  const size = (result.overviewRows || []).length;
  const page = result.pagination || {};
  return !page.hasMore && !(page.offset > 0) && !(page.total > size)
    && !(result.stats && result.stats.totalMembers > size);
}

function rankOverviewRows(rows, sortMode, complete = true) {
  const list = rows.map(row => {
    const score = numeric(row.finalScore);
    const hasFinalScore = row.hasFinalScore !== false && Number.isFinite(score);
    return { ...row, hasFinalScore, finalScore: hasFinalScore ? score : null, displayRank: 0 };
  });
  // Keep the server's tie order. Only a scored row in a complete list receives a place.
  list.sort((a, b) => Number(b.hasFinalScore) - Number(a.hasFinalScore) || b.finalScore - a.finalScore);
  if (complete) list.forEach((row, i) => { if (row.hasFinalScore) row.displayRank = i + 1; });
  const field = { name_asc: 'name', department_asc: 'department', workGroup_asc: 'workGroup' }[sortMode];
  if (field) {
    const compare = (a, b) => String(a || '').localeCompare(String(b || ''), 'zh-CN');
    list.sort((a, b) => compare(a[field], b[field]) || compare(a.name, b.name));
  }
  return list;
}

function scorePanel(rows, copy, objectMode) {
  const scores = [];
  let sum = 0;
  for (const row of rows) {
    const score = scoreUnits(row);
    if (score === null) continue;
    if (!Number.isFinite(score)) return null;
    scores.push(score);
    sum += score;
  }
  const n = scores.length;
  const counts = [metric(copy.withScore, n), metric(copy.withoutScore, rows.length - n)];
  if (!n) return panel(copy, 'scores', copy.mean, copy.missing, { counts, empty: copy.noScores });
  scores.sort((a, b) => a - b);
  const middle = Math.floor(n / 2);
  const median = n % 2 ? scores[middle] : Math.round((scores[middle - 1] + scores[middle]) / 2);
  return panel(copy, 'scores', copy.mean, Math.round(sum / n) / 1000, {
    metrics: [metric(copy.max, scores[n - 1] / 1000), metric(copy.median, median / 1000),
      metric(copy.min, scores[0] / 1000)],
    caption: objectMode ? copy.scoreObjects : copy.scorePeople,
    bins: scoreBins(scores, copy), counts
  });
}

function subjectiveRecordCount(row) {
  // Historical submissions remain in the record distribution after a group change.
  return count(row.recordCount === undefined ? row.submittedScorerCount : row.recordCount);
}

function recordPanel(rows, stats, copy, objectMode) {
  let total = 0;
  let max = 0;
  const values = [0, 0, 0, 0];
  for (const row of rows) {
    const records = subjectiveRecordCount(row);
    if (!Number.isFinite(records)) return null;
    total += records;
    max = Math.max(max, records);
    values[records < 2 ? records : records < 5 ? 2 : 3]++;
  }
  if (total !== count(stats.recordCount)) return null;
  const bands = copy.bands;
  return panel(copy, 'records', copy.recordTotal, total, {
    metrics: [
      metric(objectMode ? copy.recordMeanObjects : copy.recordMeanPeople, Math.round(total * 1000 / rows.length) / 1000),
      metric(objectMode ? copy.recordMaxObjects : copy.recordMaxPeople, max),
      metric(objectMode ? copy.recordNoneObjects : copy.recordNonePeople, values[0])
    ],
    caption: objectMode ? copy.recordObjects : copy.recordPeople,
    bars: bars([bands.none, bands.one, bands.few, bands.many], values, rows.length)
  });
}

function completionPanel(departments, copy, tasks) {
  const pending = [];
  let done = 0;
  let total = 0;
  for (const row of departments) {
    const submitted = count(tasks ? row.submittedTotal : row.completedCount);
    const expected = count(tasks ? row.expectedTotal : row.memberCount);
    if (!(submitted <= expected)) return null;
    done += submitted;
    total += expected;
    if (expected > submitted) pending.push({ label: row.groupName, value: expected - submitted });
  }
  if (!total) return null;
  pending.sort((a, b) => b.value - a.value || a.label.localeCompare(b.label, 'zh-CN'));
  const columns = pending.slice(0, 4).map(row => ({
    label: row.label, value: String(row.value), percent: percentage(row.value, pending[0].value)
  }));
  const caption = tasks ? copy.taskDepartments : copy.scorerDepartments;
  return ratePanel(copy, tasks ? 'tasks' : 'scorers', tasks ? copy.taskRate : copy.scorerRate,
    tasks ? [copy.taskDone, copy.taskTotal, copy.taskPending] : [copy.scorerDone, copy.scorerTotal, copy.scorerPending],
    done, total, pending.length ? caption(pending.length) : '', columns);
}

function completeRows(input) {
  const { mode, stats, rows, departments } = input || {};
  if (!stats || !(count(stats.totalMembers) > 0)) return [];
  if (mode === 'completion') {
    if (!Array.isArray(departments) || departments.some(row => !row || typeof row.groupName !== 'string' || !row.groupName)
      || departments.reduce((sum, row) => sum + count(row.memberCount), 0) !== count(stats.totalMembers)
      || departments.reduce((sum, row) => sum + count(row.completedCount), 0) !== count(stats.completedMembers)) return [];
    return departments;
  }
  if (mode !== 'overview' || !Array.isArray(rows) || rows.length !== count(stats.totalMembers)
    || rows.some(row => !row)) return [];
  return rows;
}

function buildScoreDashboard(input, copy) {
  const rows = completeRows(input);
  if (!rows.length) return [];
  const { mode, objectMode, stats } = input;
  if (mode === 'completion') {
    return [completionPanel(rows, copy, false), completionPanel(rows, copy, true)].filter(Boolean);
  }
  const panels = [receiptPanel(rows, copy, objectMode, false), scorePanel(rows, copy, objectMode)];
  if (panels[0] || count(stats.recordCount) > 0) panels.push(recordPanel(rows, stats, copy, objectMode));
  panels.push(receiptPanel(rows, copy, objectMode, true));
  return panels.filter(Boolean);
}

function compareGroups(groups, key, label, copy, objectMode) {
  const mean = key === 'mean';
  const rate = !mean && key !== 'records';
  let low = 0, high = rate ? 100 : 0, samples = 0;
  const rows = [];
  for (const group of groups) {
    const [sum, n] = group[key];
    if (!Number.isFinite(sum + n)) return null;
    let value = null, sample = '';
    if (n) {
      samples++;
      value = rate ? percentage(sum, n) : mean ? Math.round(sum / n) / 1000 : sum;
      sample = rate ? copy.comparison.ratioSample(sum, n)
        : mean ? copy.comparison.meanSample(n, objectMode) : copy.comparison.recordSample(n, objectMode);
      low = Math.min(low, value);
      high = Math.max(high, value);
    }
    rows.push({ key: group.key, label: group.label, subtitle: group.subtitle, value, sample });
  }
  if (samples < 2) return null;
  rows.sort((a, b) => (a.value == null) - (b.value == null) || b.value - a.value
    || a.label.localeCompare(b.label, 'zh-CN') || a.subtitle.localeCompare(b.subtitle, 'zh-CN'));
  const zero = percentage(0 - low, high - low || 1);
  for (const row of rows) {
    const end = percentage((row.value || 0) - low, high - low || 1);
    row.offset = Math.min(zero, end);
    row.percent = Math.round(Math.abs(end - zero) * 100) / 100;
    row.value = row.value == null ? copy.missing : String(row.value) + (rate ? '%' : '');
  }
  return { key, label, zero, rows };
}

function pair(done, total) {
  const n = count(total);
  const value = count(done);
  return [value <= n ? value : NaN, n];
}

// Only the full task response has one row per scoring assignment. A department
// drill-down or a partial response must never become the comparison universe.
function verifiedScorers(details, departments) {
  if (!Array.isArray(details) || !details.length) return null;
  const remaining = new Map(departments.map(row => [row.groupName,
    [count(row.memberCount), count(row.completedCount), count(row.expectedTotal), count(row.submittedTotal)]]));
  const keys = new Set();
  const rows = [];
  for (const row of details) {
    const totals = row && remaining.get(row.department);
    if (!totals || !row.scorerKey || keys.has(row.scorerKey)) return null;
    keys.add(row.scorerKey);
    const [done, total] = pair(row.submittedCount, row.expectedCount);
    if (!total || !Number.isFinite(done)) return null;
    const completed = done === total ? 1 : 0;
    totals[0]--;
    totals[1] -= completed;
    totals[2] -= total;
    totals[3] -= done;
    rows.push({ ...row, groupName: row.department, memberCount: 1, completedCount: completed,
      expectedTotal: total, submittedTotal: done });
  }
  for (const totals of remaining.values()) if (totals.some(n => n !== 0)) return null;
  return rows;
}

function buildScoreComparisons(input, copy) {
  const source = completeRows(input);
  if (!source.length) return [];
  const { mode, objectMode, stats } = input;
  const completion = mode === 'completion';
  const details = completion && verifiedScorers(input.scorerRows, source);
  const rows = details || source;
  if (rows.length < 2) return [];
  const fields = completion && !details ? ['department']
    : objectMode && !completion ? ['groupName'] : ['department', 'workGroup', 'identity'];
  const labels = completion ? { scorers: copy.scorerRate, tasks: copy.taskRate }
    : { mean: copy.mean, progress: copy.progressRate, records: copy.recordTotal, objective: copy.objectiveRate };
  const facts = rows.map(row => {
    if (completion) return {
      scorers: pair(row.completedCount, row.memberCount), tasks: pair(row.submittedTotal, row.expectedTotal)
    };
    const score = scoreUnits(row);
    const progress = pair(row.submittedScorerCount, row.expectedScorerCount);
    return {
      mean: score === null ? [0, 0] : [score, 1], progress, records: [subjectiveRecordCount(row), 1],
      objective: objectiveCounts(row) || [NaN, NaN]
    };
  });
  if (!completion && (facts.reduce((sum, item) => sum + item.records[0], 0) !== count(stats.recordCount)
    || (!count(stats.recordCount) && !facts.some(item => item.progress[1] > 0)))) delete labels.records;
  const metrics = Object.keys(labels);
  const dimensions = [];
  for (const field of fields) {
    const groups = new Map();
    const work = field === 'workGroup';
    rows.forEach((row, i) => {
      const department = completion && field === 'department';
      const name = String(department ? row.groupName : row[field] || '').trim();
      const subtitle = work ? String(row.department || '').trim() : '';
      if (!name || (work && !subtitle)) return;
      const id = JSON.stringify([work && (row.departmentId || subtitle), department ? name : row[field + 'Id'] || name]);
      if (!groups.has(id)) {
        const group = { key: String(groups.size), label: name, subtitle };
        for (const key of metrics) group[key] = [0, 0];
        groups.set(id, group);
      }
      const group = groups.get(id);
      for (const key of metrics) {
        group[key][0] += facts[i][key][0];
        group[key][1] += facts[i][key][1];
      }
    });
    if (groups.size < 2) continue;
    const list = Array.from(groups.values());
    if (work) {
      const names = new Set(list.map(group => JSON.stringify([group.subtitle, group.label])));
      for (const group of list) {
        const short = groupNames.shortGroupName(group.label, group.subtitle);
        if (!names.has(JSON.stringify([group.subtitle, short]))) group.label = short;
      }
    }
    const charts = metrics.map(key => compareGroups(list, key, labels[key], copy, objectMode)).filter(Boolean);
    if (charts.length) dimensions.push({ key: field, label: copy.comparison[field], metrics: charts });
  }
  return dimensions;
}

// Match the existing scoring progress scale at 0, 35, 65 and 100 percent.
function dashboardGradient(percent) {
  const t = Math.max(0, Math.min(100, Number(percent) || 0)) / 100;
  const hue = Math.round(t < 0.35 ? t / 0.35 * 30
    : t < 0.65 ? 30 + (t - 0.35) / 0.30 * 25 : 55 + (t - 0.65) / 0.35 * 85);
  const peak = Math.sin(t * Math.PI);
  const base = 'hsl(' + hue + ', ' + Math.round(85 + peak * 10) + '%, ';
  return { start: base + '78%)', end: base + Math.round(50 + peak * 8) + '%)' };
}

const sharedModule = Object.freeze({ buildScoreDashboard, buildScoreComparisons, dashboardGradient, overviewRowsComplete, rankOverviewRows });

export { buildScoreDashboard, buildScoreComparisons, dashboardGradient, overviewRowsComplete, rankOverviewRows };
export default sharedModule;
