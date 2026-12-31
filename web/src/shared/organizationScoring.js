// 由 scripts/sync-shared-modules.js 从唯一源生成，请勿直接修改；修改唯一源后重新运行 node scripts/sync-shared-modules.js --write
'use strict';

import insights from './workspaceInsights.js';
const statuses = ['open', 'not_started', 'paused', 'ended'];
const kinds = ['person', 'object'];
const count = value => Number.isSafeInteger(value) && value >= 0;

// 入口先由管理授权筛选。目录只代表该角色看得到活动，单场结果仍由服务端逐项核权。
async function loadScoring(read, copy, incomplete, mode = 'enforced') {
  if (mode !== 'enforced' && mode !== 'shadow') throw incomplete;
  const result = mode === 'shadow'
    ? await read('listScoreActivities', {})
    : await read('listAccessibleScoreActivities', { purpose: 'results' });
  if (!result || result.status !== 'success' || result.partial || !Array.isArray(result.list)
    || (result.pagination && (result.pagination.hasMore || result.pagination.total !== result.list.length))) throw incomplete;
  const c = copy.scoring;
  const ids = new Set();
  const names = new Map();
  const activities = result.list.map((row, index) => {
    if (!row || typeof row.id !== 'string' || !row.id.trim() || ids.has(row.id)) throw incomplete;
    ids.add(row.id);
    const name = typeof row.name === 'string' ? row.name.trim() : '';
    const label = name || c.unnamed(index + 1);
    names.set(label, (names.get(label) || 0) + 1);
    return { id: row.id, label, status: statuses.includes(row.activityStatus) ? row.activityStatus : '',
      kind: kinds.includes(row.targetKind) ? row.targetKind : '' };
  });
  // 先留出所有原名，避免重名序号恰好与另一场活动的原名相同。
  const reserved = new Set(names.keys());
  reserved.add(c.directory);
  const suffixes = new Map();
  for (const item of activities) {
    const label = item.label;
    if (names.get(label) === 1 && label !== c.directory) continue;
    let index = suffixes.get(label) || 0;
    do { item.label = c.duplicate(label, ++index); } while (reserved.has(item.label));
    reserved.add(item.label);
    suffixes.set(label, index);
  }
  const n = activities.length;
  // 旧管理目录只给日历字段，不能根据本机时区、当前活动标记或是否暂停推断开放状态。
  const note = n && activities.every(item => item.status)
    ? c.open(activities.filter(item => item.status === 'open').length) : c.basis;
  return { card: { title: c.cardTitle, metric: c.metric(n), label: c.tab(n), note }, activities, result: null };
}

function activityIndex(source, selection) {
  const index = selection && selection.activity;
  return count(index) && index < source.activities.length ? index : -1;
}

function needsResult(source, selection) {
  const index = activityIndex(source, selection);
  return index >= 0 && (!source.result || source.result.index !== index);
}

async function loadResult(source, selection, read, copy, incomplete) {
  if (!needsResult(source, selection)) return source;
  const index = activityIndex(source, selection);
  const activity = source.activities[index];
  // getScoreResults 先统计可见范围，再将 offset 限到总行数。旧分页最小为 5 行，
  // pageSize 为 0 会恢复默认页长。主动请求末页之后的空页，只使用该场汇总。
  const response = await read('getScoreResults', {
    activityId: activity.id, dataType: 'overview', offset: Number.MAX_SAFE_INTEGER, pageSize: 5
  });
  if (!response || response.status !== 'success' || response.partial || response.dataType !== 'overview'
    || !response.activity || response.activity.id !== activity.id || !response.stats || !response.pagination
    || !Array.isArray(response.overviewRows) || response.overviewRows.length
    || (response.skippedRecords && response.skippedRecords.count !== 0)) throw incomplete;
  const { totalMembers: total, scoredMembers: received, recordCount: records } = response.stats;
  const kind = response.activity.targetKind;
  const page = response.pagination;
  if (!kinds.includes(kind) || (activity.kind && kind !== activity.kind)
    || !count(total) || !count(received) || !count(records) || received > total
    || page.total !== total || page.offset !== total || page.nextOffset !== total
    || page.hasMore !== false || page.returnedCount !== 0) throw incomplete;
  // 不保留接口携带的目录选项、诊断样本、答题明细和其他评分人维度的统计。
  return { ...source, result: { index, kind, total, received, records } };
}

function scoringModel(source, selection, copy) {
  const c = copy.scoring;
  const { activities, result } = source;
  const index = activityIndex(source, selection);
  const groups = [];
  if (index < 0 && activities.length) {
    for (const [key, values, labels, label] of [
      ['status', statuses, c.statuses, c.statusLabel], ['kind', kinds, c.kinds, c.kindLabel]
    ]) {
      const available = new Set(activities.map(item => item[key]));
      if (available.has('')) continue;
      const options = values.filter(value => available.has(value)).map(value => ({ value, label: labels[value] }));
      groups.push({ key, label, options });
    }
  }
  const model = insights.buildInsights({ rows: index < 0 ? activities : [], groups, totalLabel: c.activityTotal }, selection, copy);
  model.selection.activity = index;
  model.highlights = [];
  if (activities.length) {
    const options = activities.map((item, value) => ({ value, label: item.label }));
    options.unshift({ value: -1, label: c.directory });
    model.controls.unshift({ key: 'activity', label: c.activity, options, index: index + 1 });
  }
  if (index < 0) {
    model.empty = c.noActivities;
    return model;
  }
  if (!result || result.index !== index) {
    delete model.total;
    delete model.totalLabel;
    return model;
  }
  const object = result.kind === 'object';
  const labels = object ? c.objects : c.people;
  model.total = result.total;
  model.totalLabel = object ? labels.total : labels.totalByRole;
  model.empty = object ? c.noObjects : c.noPeople;
  if (result.total) {
    // 两组共用本场可见被评总数。先舍入一次再取补数，避免两组各自舍入合计超过 100%。
    const received = Math.round(result.received * 10000 / result.total);
    const share = (label, value, points) => {
      const percent = points / 100;
      const text = value && !points ? '<0.01' : value < result.total && points === 10000 ? '>99.99' : percent;
      return { label: label(text), value, percent: typeof text === 'number' ? percent : value * 100 / result.total };
    };
    model.highlights = [{ label: c.records, value: result.records }];
    model.comparison = { label: c.comparison, items: [
      share(c.receivedShare, result.received, received),
      share(c.missingShare, result.total - result.received, 10000 - received)
    ] };
  }
  return model;
}

const sharedModule = Object.freeze({ loadScoring, loadResult, needsResult, scoringModel });

export { loadScoring, loadResult, needsResult, scoringModel };
export default sharedModule;
