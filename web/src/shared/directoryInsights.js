// 由 scripts/sync-shared-modules.js 从唯一源生成，请勿直接修改；修改唯一源后重新运行 node scripts/sync-shared-modules.js --write
'use strict';

// 月视图还有前后两月的补位格。只统计本月，沿用日历已按系统时区切好的日期。
function hasMonthEvents(cells) {
  return cells.some(day => !day.outside && day.items.length);
}

function monthInsights(cells, selection, copy, calendar, buildInsights) {
  const rows = [];
  const names = new Map();
  let start, end;
  for (const day of cells) {
    if (day.outside) continue;
    if (!start) start = day.date;
    end = day.date;
    for (const item of day.items) {
      const source = item.sourceKind;
      names.set(source, calendar[source]);
      rows.push({ date: day.date, instance: item.id + ':' + item.occurrenceDate, source });
    }
  }
  const options = Array.from(names, ([value, label]) => ({ value, label }));
  const labels = copy.calendar;
  const groups = [{ key: 'source', label: labels.source, options }];
  const model = buildInsights({ rows, start, end, distinctKey: 'instance', groups, filters: groups,
    totalLabel: labels.totalLabel, trendLabel: labels.trendLabel }, selection, copy);
  if (model.trend && model.trend.points.reduce((total, point) => total + point.value, 0) > model.total) {
    model.note = labels.multiple;
  }
  return model;
}

function department(item) {
  return item.department || item.departmentName;
}

function identity(item) {
  return item.identityCategoryName || item.identity || item.identityName;
}

function hasMemberGroups(members) {
  return members.some(member => Array.isArray(member.assignments)
    && member.assignments.some(item => department(item) || identity(item)));
}

// 一行只对应同一工作角色，不能用甲部门的身份匹配乙部门。人员键只用于计算，不发往视图。
function memberInsights(members, selection, copy, buildInsights, matches) {
  const rows = [];
  const labels = copy.hr;
  const departments = new Set(), identities = new Set();
  members.forEach((member, index) => {
    const person = member.personId || member.hrId || member.id || index;
    const assignments = member.assignments || [];
    const append = item => {
      const row = { person, department: department(item) || labels.unassigned, identity: identity(item) || labels.unassigned };
      rows.push(row);
      departments.add(row.department);
      identities.add(row.identity);
    };
    if (!assignments.length) append({});
    for (const item of assignments) {
      if (!matches || matches(item)) append(item);
    }
  });
  const groups = [];
  function add(key, values) {
    if (values.size === 0 || (values.size === 1 && values.has(labels.unassigned))) return;
    groups.push({ key, label: labels[key] });
  }
  add('department', departments);
  add('identity', identities);
  const model = buildInsights({ rows, groups, filters: groups, distinctKey: 'person', totalLabel: labels.totalLabel }, selection, copy);
  if (model.comparison.items.reduce((total, item) => total + item.value, 0) > model.total) model.note = labels.multiple;
  return model;
}

const sharedModule = Object.freeze({ hasMonthEvents, monthInsights, hasMemberGroups, memberInsights });

export { hasMonthEvents, monthInsights, hasMemberGroups, memberInsights };
export default sharedModule;
