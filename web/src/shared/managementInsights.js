// 由 scripts/sync-shared-modules.js 从唯一源生成，请勿直接修改；修改唯一源后重新运行 node scripts/sync-shared-modules.js --write
'use strict';

import accessView from './authorizationAccessView.js';
import insights from './workspaceInsights.js';
import workflow from './workflowBoard.js';
import people from './organizationPeople.js';
import scoring from './organizationScoring.js';
const DAY = 86400000;
const shift = (day, offset) => new Date(Date.parse(day + 'T00:00:00Z') + offset * DAY).toISOString().slice(0, 10);
const incomplete = new Error('incomplete');
const domains = [
  ['people', 'hr.people', 'hr.profile_review', 'hr.people.delete'],
  ['scoring', 'scoring.results'],
  ['audit', 'audit.submissions', 'audit.submissions_delete'],
  ['venue', 'venue.bookings', 'venue.approvals', 'venue.bookings_delete']
];

function granted(access, profile) {
  if (!access || !access.organizationId || !access.contextId) return [];
  return domains.filter(([domain, ...keys]) => {
    if (access.mode === 'enforced') return accessView.hasCapability(access, keys[0] + '.read', true)
      || (domain === 'people' && accessView.hasCapability(access, 'hr.profileReview.read', true));
    if (access.mode !== 'shadow' || access.role !== 'admin' || !profile
      || profile.organizationId !== access.organizationId || profile.authorizationAccessUnavailable) return false;
    return profile.adminLevel === 'super_admin' || (profile.adminLevel === 'admin'
      && keys.some(key => profile.permissions && profile.permissions[key] === true));
  }).map(([domain]) => domain);
}

// 相邻页重读一条，列表发生位移时不把拼接结果当作完整统计。
async function readAudit(fetch, dateOf, start, end, copy) {
  const rows = [];
  const seen = new Set();
  const signature = row => JSON.stringify([row.id, row.createdAt, row.status, row.type]);
  let head;
  let tail;
  let lastDay = end;
  for (let offset = 0; ; offset += 99) {
    const page = await fetch('listAllAuditSubmissions', { limit: 100, offset }, 'submissions');
    if (offset && (!page.length || signature(page[0]) !== tail)) throw incomplete;
    if (!offset && page.length) head = signature(page[0]);
    for (const row of offset ? page.slice(1) : page) {
      const date = dateOf(row.createdAt);
      if (!date || date > lastDay || !row.id || seen.has(row.id)
        || (date >= start && row.createdAtReviewStatus === 'review_required')) throw incomplete;
      seen.add(row.id);
      lastDay = date;
      if (date >= start) rows.push({ date, status: copy.auditStatuses[row.status] || copy.unknown,
        type: row.type === 'template' ? copy.template : row.type === 'ad_hoc' ? copy.adHoc : copy.unknown });
    }
    if (page.length < 100 || lastDay < start) {
      if (offset) {
        const check = await fetch('listAllAuditSubmissions', { limit: 1, offset: 0 }, 'submissions');
        if (!check.length || signature(check[0]) !== head) throw incomplete;
      }
      return rows;
    }
    tail = signature(page[99]);
  }
}

// 管理列表按区间相交返回，统计按借用开始日归属。触及上限后拆开重读。
async function readVenue(fetch, dateOf, start, end, copy) {
  const rows = [];
  const seen = new Set();
  async function load(timeFrom, timeTo) {
    const page = await fetch('listAllVenueBookings', { timeFrom, timeTo }, 'bookings');
    if (page.length >= 200) {
      if (timeFrom === timeTo) throw incomplete;
      const mid = shift(timeFrom, Math.floor((Date.parse(timeTo) - Date.parse(timeFrom)) / (2 * DAY)));
      await load(timeFrom, mid);
      await load(shift(mid, 1), timeTo);
      return;
    }
    for (const row of page) {
      const date = dateOf(row.timeStart);
      if (!date || row.visibility !== 'details' || !row.id || !row.venueId) throw incomplete;
      if (date < timeFrom || date > timeTo) continue;
      if (row.timeStartReviewStatus === 'review_required' || seen.has(row.id)) throw incomplete;
      seen.add(row.id);
      const { venueId, venueName, venueLocation, status } = row;
      rows.push({ date, venueId, venueName, venueLocation, status });
    }
  }
  await load(start, end);
  const labels = workflow.venueLabels(rows, copy);
  return rows.map(row => ({ date: row.date, site: labels.get(String(row.venueId)),
    status: copy.admin.venueStatuses[row.status] || copy.admin.unknown }));
}

function createManagementInsights({ read, dateOf, copy, publish }) {
  const c = copy.admin;
  let scope = '';
  let mode;
  let enabled = [];
  let generation = 0;
  let sources = new Map();
  let errors = [];
  let selection = {};
  let busy = false;
  let anchor;
  let range = 7;
  let resultError = '';
  let retryId = '';

  function emit(model) {
    publish({ visible: !!scope, model, busy, errors: resultError ? errors.concat(resultError) : errors });
  }
  function close() {
    generation++;
    sources.clear();
    errors = [];
    selection = {};
    busy = false;
    range = 7;
    resultError = retryId = '';
    emit(null);
  }
  function setScope(access, profile) {
    const next = granted(access, profile);
    const key = next.length ? JSON.stringify([access.organizationId, access.contextId, access.role,
      access.mode, access.revision, next]) : '';
    if (scope === key) return;
    mode = access && access.mode;
    scope = key;
    enabled = next;
    close();
  }
  function periodModel(key, requested) {
    const audit = key === 'audit';
    const fields = [{ key: 'status', label: audit ? c.status : c.venueStatus },
      audit ? { key: 'type', label: c.type } : { key: 'site', label: c.site }];
    const model = insights.buildInsights({
      rows: sources.get(key).rows, filters: fields, groups: fields, anchor,
      ranges: [{ days: 7, label: copy.days7 }, { days: 30, label: copy.days30 }],
      totalLabel: audit ? c.auditCount : c.venueCount, trendLabel: audit ? c.auditTrend : c.venueTrend
    }, { range, ...requested }, copy);
    range = model.selection.range;
    return model;
  }
  function draw(next) {
    if (!sources.size) {
      emit({ selection: {}, controls: [], domains: [], comparison: { items: [] } });
      return;
    }
    const domain = sources.has(next.domain) ? next.domain : sources.keys().next().value;
    const request = domain === next.domain ? next : {};
    const source = sources.get(domain);
    const model = domain === 'people' ? people.peopleModel(source, request, copy)
      : domain === 'scoring' ? scoring.scoringModel(source, request, copy) : periodModel(domain, request);
    model.selection.domain = domain;
    selection = model.selection;
    const mixed = sources.has('people') || sources.has('scoring');
    model.summary = mixed ? c.scope : c.summary(range);
    const start = shift(anchor, 1 - range);
    model.domains = Array.from(sources, ([key, item]) => {
      if (item.card) return { value: key, ...item.card };
      const n = item.rows.reduce((count, row) => count + (row.date >= start && row.date <= anchor ? 1 : 0), 0);
      const audit = key === 'audit';
      const label = audit ? c.auditTab(n) : c.venueTab(n);
      if (!mixed) return { value: key, label, note: audit ? c.auditBasis : c.venueBasis };
      return { value: key, label, title: c[key], metric: audit ? c.auditMetric(n) : c.venueMetric(n),
        note: audit ? c.auditPeriod(range) : c.venuePeriod(range) };
    });
    emit(model);
  }
  function reader(current) {
    let remaining = 16;
    return async (name, data, field) => {
      if (current !== generation || !remaining--) throw incomplete;
      const result = await read(name, data);
      if (current !== generation || !result || result.status !== 'success') throw new Error('unavailable');
      if (result.partial || (field && !Array.isArray(result[field]))) throw incomplete;
      return field ? result[field] : result;
    };
  }
  async function load(key, current) {
    const fetch = reader(current);
    try {
      if (key === 'people') return await people.loadPeople(fetch, copy, incomplete);
      if (key === 'scoring') return await scoring.loadScoring(fetch, copy, incomplete, mode);
      const from = shift(anchor, -29);
      const rows = key === 'audit' ? await readAudit(fetch, dateOf, from, anchor, c)
        : await readVenue(fetch, dateOf, from, anchor, copy);
      return { rows };
    } catch (error) {
      return { error: c.failure(c[key], error === incomplete ? c.incomplete : c.failed) };
    }
  }
  // 一次只读用户选择的一个活动。等待时若又换选项，只处理最后一次选择。
  async function loadSelected() {
    const current = generation;
    let source = sources.get('scoring');
    while (selection.domain === 'scoring' && scoring.needsResult(source, selection)) {
      const request = selection;
      const activity = source.activities[request.activity];
      busy = true;
      draw(request);
      try {
        const updated = await scoring.loadResult(source, request, reader(current), copy, incomplete);
        if (current !== generation) return;
        if (selection.domain === 'scoring' && selection.activity === request.activity) {
          source = updated;
          sources.set('scoring', updated);
          break;
        }
      } catch (error) {
        if (current !== generation) return;
        if (selection.domain === 'scoring' && selection.activity === request.activity) {
          retryId = activity.id;
          resultError = error === incomplete ? c.resultIncomplete(activity.label) : c.resultFailed(activity.label);
          sources.set('scoring', { ...source, result: null });
          selection = { domain: 'scoring', activity: -1 };
          break;
        }
      }
    }
    busy = false;
    draw(selection);
  }
  async function refresh() {
    if (!scope || busy) return;
    const current = ++generation;
    const previous = sources.get('scoring');
    const selected = selection.domain === 'scoring' && previous && previous.activities[selection.activity];
    const requestedId = retryId || (selected && selected.id);
    busy = true;
    sources.clear();
    errors = [];
    resultError = retryId = '';
    draw({});
    anchor = dateOf(new Date());
    const keys = enabled;
    const loaded = await Promise.all(keys.map(key => load(key, current)));
    if (current !== generation) return;
    loaded.forEach((result, index) => {
      if (result.error) errors.push(result.error);
      else sources.set(keys[index], result);
    });
    // 刷新时目录可能已重排，不能用旧序号打开另一场活动。
    if (requestedId && sources.has('scoring')) {
      const activity = sources.get('scoring').activities.findIndex(item => item.id === requestedId);
      selection = { domain: 'scoring', activity };
      if (activity < 0) resultError = c.resultGone;
      else return loadSelected();
    }
    busy = false;
    draw(selection);
  }
  function change(next) {
    if (!scope) return;
    if (next == null) return close();
    if (!sources.size) return refresh();
    resultError = retryId = '';
    const request = next.domain === selection.domain ? next : { domain: next.domain, range: next.range || range };
    if (request.domain === 'scoring' && sources.has('scoring') && scoring.needsResult(sources.get('scoring'), request)) {
      selection = request;
      if (!busy) return loadSelected();
    }
    draw(request);
  }
  return { change, refresh, setScope, clear: () => setScope(null) };
}

const sharedModule = Object.freeze({ createManagementInsights });

export { createManagementInsights };
export default sharedModule;
