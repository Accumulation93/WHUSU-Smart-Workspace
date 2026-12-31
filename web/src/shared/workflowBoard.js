// 由 scripts/sync-shared-modules.js 从唯一源生成，请勿直接修改；修改唯一源后重新运行 node scripts/sync-shared-modules.js --write
'use strict';

// 只接收两个不分页的完整列表。标题只带数字和标签，不把申请或人员信息传给组件。
const ACTIVE_STATUSES = ['inUse', 'approved', 'pending'];

function auditActionLabels(pending, signing) {
  return Object.assign(Object.create(null), {
    pass: pending.reviewOnly, sign: pending.copy_49cbf30d6b, estamp: pending.copy_7e6630535d,
    both: pending.copy_a63d02480e, either: signing.either
  });
}

function venueStatusLabels(detail) {
  return Object.assign(Object.create(null), {
    inUse: detail.copy_ad310c8780, approved: detail.copy_ce171a2581, pending: detail.copy_8f73640107,
    completed: detail.copy_2220286f1c, rejected: detail.copy_5d5af942c5, cancelled: detail.copy_fd4601c1f9,
    other: detail.copy_4cfdf3f638
  });
}

function buildAuditBoard(rows, copy, pending) {
  if (!Array.isArray(rows) || !rows.length) return null;
  let repeated = 0;
  for (const row of rows) {
    const round = Number(row.round);
    if (Number.isInteger(round) && round > 1) repeated++;
  }
  const board = { layout: 'compact', title: pending.copy_5aaf844f1e, value: rows.length, items: [] };
  if (repeated) board.note = copy.resubmitted(repeated);
  return board;
}

function buildVenueBoard(rows, copy, labels, statusOf = row => row.displayStatus) {
  if (!Array.isArray(rows) || !rows.length) return null;
  const counts = { inUse: 0, approved: 0, pending: 0 };
  for (const row of rows) {
    const status = statusOf(row);
    if (Object.prototype.hasOwnProperty.call(counts, status)) counts[status]++;
  }
  // 已结束、已驳回、已取消及状态未确认的记录仍计入总数，原列表逐条显示状态。
  const items = ACTIVE_STATUSES.filter(key => counts[key]).map(key => ({ key, label: labels[key], value: counts[key] }));
  return { layout: 'compact', title: copy.title, value: rows.length, items };
}

function insightSource(rows, copy, anchor, labels, groups) {
  const ranges = [
    { days: 0, label: copy.allTime },
    { days: 7, label: copy.days7 },
    { days: 30, label: copy.days30 }
  ];
  return { rows, anchor, filters: groups, groups, ranges, totalLabel: labels.total, trendLabel: labels.trend };
}

// 这一轮的审批步骤一起创建，不能将创建日期当作实际收到待办的日期。
function pendingInsightSource(rows, copy, formatDate, actions, other) {
  const labels = copy.audit;
  const facts = rows.map(row => {
    const round = Number(row.round);
    return {
      date: row.createdAtReviewStatus === 'review_required' ? '' : formatDate(row.createdAt),
      action: actions[row.actionType] || other,
      round: round === 1 ? labels.first : Number.isInteger(round) && round > 1 ? labels.repeated : labels.unknownRound
    };
  });
  return insightSource(facts, copy, formatDate(Date.now()), labels, [
    { key: 'action', label: labels.action }, { key: 'round', label: labels.round }
  ]);
}

// 同一场地的多次借用共用一个标签。相同名称优先补位置，仍相同才加序号。
function venueLabels(rows, copy) {
  const sites = new Map();
  const names = new Map();
  for (const row of rows) {
    if (row.venueId == null || !String(row.venueId).trim()) continue;
    const id = String(row.venueId);
    if (sites.has(id)) continue;
    const name = String(row.venueName || '').trim() || copy.venue.unknownSite;
    sites.set(id, { name, location: String(row.venueLocation || '').trim() });
    names.set(name, (names.get(name) || 0) + 1);
  }
  const grouped = new Map();
  for (const [id, site] of sites) {
    const label = names.get(site.name) > 1 && site.location ? copy.siteAt(site.name, site.location) : site.name;
    if (!grouped.has(label)) grouped.set(label, []);
    grouped.get(label).push(id);
  }
  const labels = new Map();
  const reserved = new Set(grouped.keys());
  for (const [label, ids] of grouped) {
    if (ids.length === 1) {
      labels.set(ids[0], label);
      continue;
    }
    let index = 0;
    for (const id of ids.sort()) {
      let next = copy.siteIndex(label, ++index);
      while (reserved.has(next)) next = copy.siteIndex(label, ++index);
      reserved.add(next);
      labels.set(id, next);
    }
  }
  return labels;
}

function bookingInsightSource(rows, copy, formatDate, statuses, statusOf = row => row.displayStatus) {
  const labels = copy.venue;
  const sites = venueLabels(rows, copy);
  const facts = rows.map(row => {
    const review = row.fullTimeStart ? row.fullTimeStartReviewStatus : row.timeStartReviewStatus;
    return {
      date: review === 'review_required' ? '' : formatDate(row.fullTimeStart || row.timeStart),
      status: statuses[statusOf(row)] || statuses.other,
      site: sites.get(String(row.venueId)) || String(row.venueName || '').trim() || labels.unknownSite
    };
  });
  const now = Date.now();
  const source = insightSource(facts, copy, formatDate(now), labels, [
    { key: 'status', label: labels.status }, { key: 'site', label: labels.site }
  ]);
  source.ranges.push({ days: -7, label: labels.next7 }, { days: -30, label: labels.next30 });
  // 不限日期仍保留全部记录。近期有未来借用时，图表优先展示接下来 30 天。
  const end = formatDate(now + 29 * 86400000);
  if (facts.some(row => row.date > source.anchor && row.date <= end)) source.windowDays = -30;
  return source;
}

const sharedModule = Object.freeze({ auditActionLabels, venueStatusLabels, buildAuditBoard, buildVenueBoard, pendingInsightSource, bookingInsightSource, venueLabels });

export { auditActionLabels, venueStatusLabels, buildAuditBoard, buildVenueBoard, pendingInsightSource, bookingInsightSource, venueLabels };
export default sharedModule;
