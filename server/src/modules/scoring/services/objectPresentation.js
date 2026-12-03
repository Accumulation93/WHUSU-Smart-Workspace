'use strict';

const { safeString } = require('../../../utils/helpers');
function isObject(row) { return !!row && (row.targetKind === 'object' || row.target_kind === 'object'); }

function project(row) {
  const source = row || {};
  const objectId = safeString(source.objectId || source.object_id || source.id);
  return { id: objectId, objectId, targetKind: 'object', name: safeString(source.name),
    description: safeString(source.description), groupName: safeString(source.groupName || source.group_name),
    sourceType: safeString(source.sourceType || source.source_type) || 'custom',
    sourceId: safeString(source.sourceId || source.source_id) };
}

function list(value) {
  if (Array.isArray(value)) return value;
  try { const parsed = JSON.parse(value); return Array.isArray(parsed) ? parsed : []; } catch (_) { return []; }
}

function clause(row) {
  return { scopeType: row.scopeType || row.scope_type,
    objectIds: list(row.objectIds === undefined ? row.object_ids : row.objectIds),
    groupNames: list(row.groupNames === undefined ? row.group_names : row.groupNames) };
}

function matches(row, target) {
  if (!isObject(target)) return false;
  const scope = clause(row);
  if (scope.scopeType === 'all_objects') return true;
  if (scope.scopeType === 'specific_objects') return scope.objectIds.includes(target.objectId || target.id);
  if (scope.scopeType === 'object_groups') return scope.groupNames.includes(target.groupName || '');
  return false;
}
function matchesFilters(row, filters, isAll) {
  const group = safeString(filters.groupName), source = safeString(filters.sourceType);
  return (isAll(group) || safeString(row.groupName ?? row.targetGroupName) === group)
    && (isAll(source) || (safeString(row.sourceType ?? row.targetSourceType) || 'custom') === source);
}
function filterOptions(rows) {
  return { objectGroups: [...new Set(rows.map(row => safeString(row.groupName ?? row.targetGroupName)).filter(Boolean))].sort(),
    sourceTypes: [...new Set(rows.map(row => safeString(row.sourceType ?? row.targetSourceType) || 'custom'))].sort() };
}
module.exports = { isObject, project, list, clause, matches, matchesFilters, filterOptions };
