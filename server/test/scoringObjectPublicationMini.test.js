'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const file = path.resolve(__dirname, '../../miniprogram/subpackages/workspace/pages/home/home.js');
function fixture() {
  let definition;
  const calls = [];
  const context = { Page(value) { definition = value; }, getApp: () => ({}), wx: { showToast() {} }, require(name) {
    if (name.endsWith('/appToast')) return context.wx;
    if (name.endsWith('/actionFeedback')) return require('../../miniprogram/utils/actionFeedback');
    if (name.endsWith('/workGroupScope')) return require(path.resolve(path.dirname(file), name));
    if (name.endsWith('/api')) return { async callFunction(request) { calls.push(request); return { status: 'success' }; } };
    if (name.endsWith('/orgSession')) return { beginRequest: () => ({}), isRequestCurrent: () => true };
    if (name.endsWith('/scoringPublicationView')) return require('../../shared/scoringPublicationView');
    if (name.endsWith('/scoringPublicationStats')) return require(path.resolve(path.dirname(file), name));
    if (name.endsWith('/operationEvents') || name.includes('/locales/')) return require(path.resolve(path.dirname(file), name));
    return {};
  } };
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), context);
  const page = { ...definition, data: JSON.parse(JSON.stringify(definition.data)), _publicationGroupPages: {},
    setData(patch) { Object.assign(this.data, patch); } };
  return { page, calls };
}
test('native publication renders and filters objects while preserving person mode', () => {
  const { page } = fixture();
  page.showResultBatch({ targetKind: 'object', groups: [{ clauseId: 'c', scopeType: 'all_objects', displayMode: 'score', memberCount: 2,
    members: [{ targetKind: 'object', objectId: 'o1', name: 'A', groupName: 'G', description: 'First', finalScore: '90.000' },
      { targetKind: 'object', objectId: 'o2', name: 'B', groupName: 'H', description: 'Second', finalScore: '80.000' }] }] }, true);
  assert.equal(page.data.publicationTargetKind, 'object');
  assert.deepEqual(Array.from(page.data.resultObjectGroups), ['G', 'H']);
  assert.equal(page.data.filteredGroups[0].members[0].resultKey, 'o1');
  page.onResultFilterObjectGroup({ currentTarget: { dataset: { value: 'H' } } });
  assert.equal(page.data.filteredGroups[0].members[0].objectId, 'o2');
  assert.equal(page.data.filteredStatsData.count, 1);
  page.onResultFilterClear();
  assert.equal(page.data.filteredGroups[0].members.length, 2);
  page.showResultBatch({ targetKind: 'person', groups: [] }, true);
  assert.equal(page.data.publicationTargetKind, 'person');
});
test('public summary filters assignments independently of repeated scope rows and restores after clearing', () => {
  const { page } = fixture();
  const rows = ['100.000', '20.000'].map((finalScore, i) => ({
    assignmentId: 'a' + i, personId: 'person', name: 'Member', finalScore,
    displayFacts: { identityCategoryName: i ? 'Trainee' : 'Committee' }
  }));
  const groups = [
    { clauseId: 'd', scopeType: 'same_department_all', displayMode: 'score', memberCount: 2, members: rows },
    { clauseId: 's', scopeType: 'own_results', displayMode: 'score', memberCount: 1, members: rows.slice(0, 1) }
  ];
  const expected = { count: 2, maxScore: '100.0', avgScore: '60.0' };
  const legacy = { total: 3, offset: 0, next: null, stats: { count: 3, maxScore: '100.0', avgScore: '73.3' } };
  for (const pagination of [undefined, legacy, { ...legacy, stats: { ...legacy.stats, unique: expected } }]) {
    page.showResultBatch({ groups, page: pagination }, true);
    assert.equal(page.data.publicationMemberCount, 2);
    assert.deepEqual(page.data.filteredStatsData, expected);
    assert.deepEqual(Array.from(page.data.filteredGroups, group => group.memberCount), [2, 1]);
    page.onResultFilterIdentity({ currentTarget: { dataset: { value: 'Committee' } } });
    assert.deepEqual(Array.from(page.data.filteredGroups, group => group.memberCount), [1, 1]);
    assert.deepEqual(page.data.filteredStatsData, { count: 1, maxScore: '100.0', avgScore: '100.0' });
    page.showResultBatch({ groups, page: pagination }, true, true);
    assert.equal(page.data.filteredStatsData.count, 1);
    page.onResultFilterClear();
    assert.deepEqual(page.data.filteredStatsData, expected);
  }
});

test('native grade filters count objects once and do not add overlapping grade labels together', () => {
  const { page } = fixture();
  const object = (objectId, gradeName) => ({ objectId, name: 'Object', displayFacts: { gradeName } });
  for (const ownGrade of ['Excellent', 'Pass']) {
    const groups = [
      { clauseId: 'all', scopeType: 'all_objects', displayMode: 'grade', members: [object('1', 'Excellent'), object('2', '')] },
      { clauseId: 'some', scopeType: 'specific_objects', displayMode: 'grade', members: [object('1', ownGrade)] }
    ];
    page.showResultBatch({ targetKind: 'object', groups }, true);
    const distribution = page.data.gradeDistribution;
    assert.equal(page.data.publicationMemberCount, 2);
    assert.equal(distribution.length, ownGrade === 'Pass' ? 3 : 2);
    assert.ok(distribution.every(row => row.count === 1 && row.overlaps === (ownGrade === 'Pass')));
    page.onResultFilterGrade({ currentTarget: { dataset: { value: ownGrade } } });
    assert.deepEqual(page.data.filteredStatsData, { count: 1, maxScore: '--', avgScore: '--' });
    assert.equal(page.data.filteredGroups.length, ownGrade === 'Pass' ? 1 : 2);
    page.onResultFilterClear();
    assert.equal(page.data.filteredStatsData.count, 2);
  }
});

test('native object award selector submits object ids and keeps person assignment payload', async () => {
  const { page, calls } = fixture();
  page.data.publicationActivity = { id: 'activity' };
  page.refreshMeritAfterSave = async () => {};
  const object = { targetKind: 'object', objectId: 'o1', id: 'o1', name: 'A', clauseIds: ['c'] };
  page.showMeritList({ targetKind: 'object', publicationId: 'p', canDesignate: true,
    clauses: [{ id: 'c', ruleId: 'r', scopeType: 'all_objects', quotaLimit: 1 }], designationCandidates: [object], meritList: [] });
  page.openUserDesignation({ currentTarget: { dataset: { groupKey: 'c' } } });
  await page.confirmSharedUserDesignation({ detail: { ids: ['o1'] } });
  assert.deepEqual(Array.from(calls[0].data.designationObjectIds), ['o1']);
  assert.equal(calls[0].data.designationAssignmentIds, undefined);
  page.showMeritList({ targetKind: 'person', publicationId: 'p', canDesignate: true,
    clauses: [{ id: 'c2', ruleId: 'r2', targetIdentityId: 'i', quotaLimit: 1 }],
    designationCandidates: [{ id: 'a1', assignmentId: 'a1', name: 'P', clauseIds: ['c2'] }], meritList: [] });
  page.openUserDesignation({ currentTarget: { dataset: { groupKey: 'c2' } } });
  await page.confirmSharedUserDesignation({ detail: { keys: ['a1'] } });
  assert.deepEqual(Array.from(calls[1].data.designationAssignmentIds), ['a1']);
  assert.equal(calls[1].data.designationObjectIds, undefined);
});
test('publication retry reuses selected activity directory instead of latest publication', () => {
  const { page } = fixture();
  let reloads = 0;
  page.loadScoringActivities = () => { reloads++; };
  page.loadLatestPublishedActivity();
  page.retryPublication();
  assert.equal(reloads, 2);
});
