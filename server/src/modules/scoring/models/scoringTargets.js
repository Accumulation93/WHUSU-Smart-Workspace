'use strict';
const pool = require('../../../config/db');
const participants = require('../services/participants');
const extension = require('./activityExtension');
function isObject(row) { return row && (row.targetKind === 'object' || row.target_kind === 'object'); }
async function listTargets(orgId, activity, connection = pool) {
  if (activity.target_kind !== 'object') return participants.listParticipants(orgId,'assignment',connection);
  const rows = await extension.objects(connection,orgId,activity.id);
  return require('./scoringObjectRegistry').decorateTargets(connection,orgId,rows);
}
async function resolveTarget(orgId, activity, targetId, connection = pool) {
  if (activity.target_kind !== 'object') return participants.resolveParticipant(orgId,targetId,'assignment');
  return (await listTargets(orgId,activity,connection)).find(row => row.id === targetId && row.isAvailable !== false) || null;
}
function matchesObjectClause(clause,target) {
  if (!isObject(target)) return false;
  if (clause.scopeType === 'all_objects') return true;
  if (clause.scopeType === 'specific_objects') return (clause.objectIds||[]).includes(target.objectId||target.id);
  if (clause.scopeType === 'object_groups') return (clause.groupNames||[]).includes(target.groupName||'');
  return false;
}
module.exports = {isObject,listTargets,resolveTarget,matchesObjectClause};
