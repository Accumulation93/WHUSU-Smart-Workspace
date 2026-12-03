'use strict';

const assert = require('node:assert/strict');
const subjects = require('../src/modules/scoring/services/publicationAssignments');
const presentation = require('../src/modules/scoring/services/objectPresentation');
const viewer = { id: 'assignment-1', assignment_id: 'assignment-1', person_id: 'person-1' };
const objects = [
  { id: 'activity-object-1', objectId: 'activity-object-1', targetKind: 'object', name: 'A', groupName: 'G', sourceType: 'venue', sourceId: 'source-1' },
  { id: 'activity-object-2', objectId: 'activity-object-2', targetKind: 'object', name: 'B', groupName: 'H', sourceType: 'department', sourceId: 'source-1' }
];
const all = { id: 'clause-all', scope_type: 'all_objects' };
const selected = { id: 'clause-selected', scope_type: 'specific_objects', object_ids: '["activity-object-1"]' };
assert.equal(subjects.matchesMeritClause(objects[0], all, viewer), true);
assert.equal(subjects.matchesMeritClause(objects[1], selected, viewer), false);
assert.equal(subjects.matchesMeritClause(objects[0], { scope_type: 'object_groups', group_names: '["G"]' }, viewer), true);
assert.equal(subjects.matchesMeritClause(objects[0], { scope_type: 'all_people' }, viewer), false);
assert.equal(subjects.matchesMeritClause(viewer, all, viewer), false);
assert.equal(subjects.assignmentIdOf(objects[0]), '');
const candidates = subjects.buildDesignationCandidates(objects, [all, selected], viewer, {}, new Set(['activity-object-1']));
assert.equal(candidates.rows.length, 2);
assert.equal(candidates.needsAssignmentDisambiguation, false);
assert.deepEqual(candidates.rows[0].clauseIds, ['clause-all', 'clause-selected']);
assert.equal(candidates.rows[0].isSelected, true);
assert.equal(candidates.rows[0].targetAssignmentId, undefined);
assert.equal(candidates.rows[0].personId, undefined);
assert.equal(subjects.validateDesignationTargets(['activity-object-1'], objects, [selected], viewer).ok, true);
assert.equal(subjects.validateDesignationTargets(['activity-object-2'], objects, [selected], viewer).ok, false);
assert.equal(subjects.validateDesignationTargets(['source-1'], objects, [all], viewer).ok, false);
const frozen = subjects.buildDesignationPresentation({ id: 'designation', clause_id: 'clause-all', target_object_id: objects[0].id,
  target_context_snapshot: JSON.stringify(objects[0]) });
assert.equal(frozen.name, 'A');
assert.equal(frozen.targetObjectId, objects[0].id);
assert.equal(frozen.sourceType, 'venue');
assert.equal(frozen.targetAssignmentId, undefined);
assert.equal(presentation.project(objects[1]).sourceType, 'department');
assert.equal(presentation.matches({ scope_type: 'specific_objects', object_ids: '{"bad":true}' }, objects[0]), false);
console.log('scoringObjectPublication: 20 assertions passed');
