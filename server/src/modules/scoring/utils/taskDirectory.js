'use strict';

const { fact, assignment } = require('./participantScope');

// 索引持有原目录行。看板和导出使用视图字段，待办使用数据库字段，最终条件和授权仍按原入口检查。
function createTaskDirectory(members) {
  const departments = new Map(), groups = new Map(), identities = new Map();
  const fixed = new WeakMap();
  const empty = [];
  let positions;
  function add(index, key, member) {
    if (!index.has(key)) index.set(key, []);
    index.get(key).push(member);
  }
  for (const member of members) {
    const department = fact(member, 'departmentIds');
    add(departments, department, member);
    add(groups, department + '::' + fact(member, 'workGroupIds'), member);
    add(identities, fact(member, 'identityIds'), member);
  }

  // 固定范围在同一个目录内只筛一次，不复用任何与评分人有关的结果。
  function fixedSelection(clause, values, field) {
    if (!fixed.has(clause)) {
      const ids = new Set(values);
      fixed.set(clause, members.filter(row => ids.has(field ? fact(row, field) : assignment(row))));
    }
    return fixed.get(clause);
  }
  function candidates(scorer, clause) {
    if (clause.scopeType === 'assignments') return fixedSelection(clause, clause.targetAssignmentIds);
    const { departmentIds, workGroupIds, identityIds } = clause.targetCriteria || {};
    if (workGroupIds === 'same') {
      const dept = fact(scorer, 'departmentIds'), group = fact(scorer, 'workGroupIds');
      if (!dept || !group) return empty;
      return groups.get(dept + '::' + group) || empty;
    }
    if (departmentIds === 'same' || departmentIds?.length === 1) {
      const id = departmentIds === 'same' ? fact(scorer, 'departmentIds') : departmentIds[0];
      return workGroupIds?.length === 1
        ? groups.get(id + '::' + workGroupIds[0]) || empty
        : departments.get(id) || empty;
    }
    if (Array.isArray(departmentIds)) return fixedSelection(clause, departmentIds, 'departmentIds');
    if (Array.isArray(workGroupIds)) return fixedSelection(clause, workGroupIds, 'workGroupIds');
    if (identityIds === 'same') return identities.get(fact(scorer, 'identityIds')) || empty;
    if (identityIds?.length === 1) return identities.get(identityIds[0]) || empty;
    return members;
  }

  function forClauses(scorer, clauses) {
    if (!clauses.length) return empty;
    const first = candidates(scorer, clauses[0]);
    if (first === members || clauses.length === 1) return first;
    const buckets = new Set([first]);
    for (let i = 1; i < clauses.length; i++) {
      const next = candidates(scorer, clauses[i]);
      if (next === members) return members;
      buckets.add(next);
    }
    if (buckets.size === 1) return first;
    // 按目录行合并而非按自然人合并，兼任的两份任务仍然独立。
    const union = new Set();
    for (const bucket of buckets) for (const row of bucket) union.add(row);
    if (union.size === members.length) return members;
    if (!positions) positions = new Map(members.map((row, index) => [row, index]));
    return [...union].sort((a, b) => positions.get(a) - positions.get(b));
  }
  return { candidates, forClauses };
}

function comparePendingScorers(a, b) {
  if (a.pendingCount !== b.pendingCount) return b.pendingCount - a.pendingCount;
  return String(a.scorerName).localeCompare(String(b.scorerName), 'zh-CN');
}

module.exports = { createTaskDirectory, comparePendingScorers };
