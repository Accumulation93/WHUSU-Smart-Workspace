// 由 scripts/sync-shared-modules.js 从唯一源生成，请勿直接修改；修改唯一源后重新运行 node scripts/sync-shared-modules.js --write
'use strict';

import insights from './workspaceInsights.js';
const dimensions = ['department', 'identity', 'team'];

// 一个组合代表一批成员，只按不同的任职展开，绝不按人数复制。
async function loadPeople(read, copy, incomplete) {
  const result = await read('getOrganizationPeopleOverview', {});
  if (!result || result.status !== 'success' || result.partial || result.hasMore || !Array.isArray(result.groups)) {
    throw incomplete;
  }
  const c = copy.hr;
  const rows = [];
  const statuses = new Set();
  const teamDepartments = new Map();
  let total = 0;
  function label(value) {
    if (value == null) return '';
    if (typeof value !== 'string') throw incomplete;
    return value.trim();
  }
  result.groups.forEach((group, batch) => {
    if (!group || !Number.isSafeInteger(group.count) || group.count < 1
      || !Array.isArray(group.assignments)) throw incomplete;
    total += group.count;
    if (!Number.isSafeInteger(total)) throw incomplete;
    const status = group.membershipStatus === 'active' || group.membershipStatus === 'left' ? group.membershipStatus : '';
    statuses.add(status);
    const roles = group.assignments.length ? group.assignments : [{}];
    for (const role of roles) {
      if (!role || typeof role !== 'object' || Array.isArray(role)) throw incomplete;
      const department = label(role.department);
      const identity = label(role.identity);
      const team = label(role.workGroup);
      if (team) {
        if (!teamDepartments.has(team)) teamDepartments.set(team, new Set());
        teamDepartments.get(team).add(department);
      }
      rows.push({ batch, count: group.count, status, department, identity, team });
    }
  });
  if (result.totals && result.totals.total !== total) throw incomplete;
  const groups = dimensions.filter(key => rows.some(row => row[key])).map(key => ({ key, label: c[key] }));
  const hasStatus = statuses.size > 0 && !statuses.has('');
  if (hasStatus) groups.push({ key: 'status', label: c.status, options: ['active', 'left']
    .filter(value => statuses.has(value)).map(value => ({ value, label: c[value] })) });
  for (const row of rows) {
    if (row.team && teamDepartments.get(row.team).size > 1) row.team = c.teamName(row.team, row.department || c.unassigned);
    for (const key of dimensions) if (!row[key]) row[key] = c.unassigned;
  }
  return { rows, groups, hasStatus, card: { title: c.cardTitle, metric: c.metric(total), label: c.tab(total), note: c.basis } };
}

function peopleModel(source, selection, copy) {
  const c = copy.hr;
  const { rows, groups, hasStatus } = source;
  const model = insights.buildInsights({ rows, groups, filters: groups, totalLabel: c.totalLabel,
    distinctKey: 'batch', weightKey: 'count' }, selection, copy);
  const filters = groups.map(group => group.key).filter(key => model.selection[key]);
  const covered = { department: new Set(), identity: new Set(), team: new Set() };
  const counted = new Set();
  let active = 0;
  for (const row of rows) {
    if (!filters.every(key => model.selection[key] === row[key])) continue;
    if (hasStatus && row.status === 'active' && !counted.has(row.batch)) {
      counted.add(row.batch);
      active += row.count;
    }
    for (const key of dimensions) if (row[key] !== c.unassigned) covered[key].add(row[key]);
  }
  const highlights = hasStatus
    ? [{ label: c.activeCount, value: active }, { label: c.leftCount, value: model.total - active }] : [];
  for (const key of ['department', 'team', 'identity']) {
    if (covered[key].size) highlights.push({ label: c[key + 'Count'], value: covered[key].size });
  }
  model.highlights = highlights.length > 1 ? highlights.slice(0, 4) : [];
  if (model.comparison.items.reduce((sum, item) => sum + item.value, 0) > model.total) model.note = c.multiple;
  return model;
}

const sharedModule = Object.freeze({ loadPeople, peopleModel });

export { loadPeople, peopleModel };
export default sharedModule;
