'use strict';

const { safeString } = require('../../../utils/helpers');

function parseContextSnapshot(value) {
  if (!value) return {};
  if (typeof value === 'object') return value;
  try { return JSON.parse(value) || {}; } catch (_) { return {}; }
}

function hasAssignmentSnapshot(snapshot) {
  return Boolean(
    safeString(snapshot.assignmentId)
    || safeString(snapshot.assignmentNature)
    || safeString(snapshot.departmentId)
    || safeString(snapshot.department)
    || safeString(snapshot.identityCategoryId)
    || safeString(snapshot.identityCategory)
    || safeString(snapshot.workGroupId)
    || safeString(snapshot.workGroup)
    || safeString(snapshot.assignmentLabel)
  );
}

module.exports = { parseContextSnapshot, hasAssignmentSnapshot };
