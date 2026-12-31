'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
function setup() {
  const file = path.resolve(__dirname, '../../miniprogram/subpackages/scoring/pages/admin/modules/publicationBehavior.js');
  const calls = [], dialogs = [], snapshot = {};
  const context = { module: { exports: {} }, Behavior: value => value, wx: { showToast() {}, showModal(value) { dialogs.push(value); value.success({ confirm: false }); } }, require(name) {
    if (name.endsWith('/appToast')) return context.wx;
    if (name.endsWith('/actionFeedback')) return require('../../miniprogram/utils/actionFeedback');
    if (name.endsWith('/orgSession')) return { isCurrent: () => true, getSnapshot: () => snapshot };
    if (name.endsWith('/operationEvents') || name.includes('/locales/') || name.endsWith('/pickerList') || name.endsWith('/scoringObjectChoices')) return require(path.resolve(path.dirname(file), name));
    if (name === './editorNavigation' || name === './adminUtils') return require(path.resolve(path.dirname(file), name));
    return {};
  } };
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), context);
  const page = { ...context.module.exports.methods, data: { ...context.module.exports.data, isSuperAdmin: true,
    publicationTargetKind: 'object', publicationForm: { id: 'pub', activityId: 'activity', isPublished: true }, publicationNatures: [{ id: 'staff', name: 'Staff' }], identityList: [],
    publicationObjectCandidates: [{ id: 'a', name: 'Alpha', groupName: 'G' }, { id: 'b', name: 'Beta', groupName: 'H' }], publicationObjectGroups: ['G', 'H'], loadingMap: {},
    pubViewRuleForm: { publicationId: 'pub', natureIds: ['staff'], granteeDepartmentId: 'd', granteeIdentityId: 'i', clauses: [] },
    pubMeritRuleForm: { publicationId: 'pub', natureIds: ['staff'], granteeDepartmentId: 'd', granteeIdentityId: 'i', clauses: [] } }, _publicationLoadedActivity: 'activity',
    setData(patch, next) { for (const [key, value] of Object.entries(patch)) { const keys = key.split('.'); let cursor = this.data; for (const part of keys.slice(0, -1)) cursor = cursor[part] || (cursor[part] = {}); cursor[keys.at(-1)] = value; } if (next) next(); },
    setLoading(key, value) { this.data.loadingMap[key] = value; }, async callCloud(name, data) { calls.push({ name, data }); return { status: 'success' }; },
    loadPublicationData(id) { calls.push({ read: id }); }, startNewPubViewRule() {}, startNewPubMeritRule() {} };
  return { page, calls, dialogs };
}
test('object publication clauses preserve groups and IDs, do not demand target personnel natures', async () => {
  const { page, calls } = setup();
  page.openPubViewClauseEditor();
  assert.equal(page.data.pubViewRuleForm.clauseScopeType, 'all_objects');
  page.data.pubViewRuleForm.clauseScopeType = 'specific_objects';
  page.openPublicationObjectPicker({ currentTarget: { dataset: { form: 'pubViewRuleForm' } } });
  page.confirmPublicationObjectPicker({ detail: { ids: ['a'] } });
  assert.equal(page.data.showDesignationPicker, false);
  page.addPubViewClause();
  assert.equal(page.data.pubViewRuleForm.clauses[0].natureIds, null);
  await page.savePubViewRule();
  assert.equal(calls[0].name, 'savePubViewRule');
  assert.deepEqual(Array.from(calls[0].data.clauses[0].objectIds), ['a']);
  assert.equal(calls[1].read, 'activity');
  page.openPubMeritClauseEditor();
  page.data.pubMeritRuleForm.clauseScopeType = 'object_groups';
  page.openPublicationObjectPicker({ currentTarget: { dataset: { form: 'pubMeritRuleForm' } } });
  assert.equal(page.data.publicationObjectPickerMode, 'groups');
  page.confirmPublicationObjectPicker({ detail: { ids: [page.data.publicationObjectPickerOptions[0].id] } });
  assert.equal(page.data.pubMeritRuleForm.clauseGroupSummary, 'G');
  page.addPubMeritClause();
  await page.savePubMeritRule();
  assert.deepEqual(Array.from(calls[2].data.clauses[0].groupNames), ['G']);
  assert.equal(calls[2].data.clauses[0].targetIdentityId, '');
  assert.equal(calls[3].read, 'activity');
});
for (const part of ['View', 'Merit']) {
  test('object group ' + part + ' preserves legacy choices, isolates cancel, clears only on confirm and saves raw names', async () => {
    const { page, calls } = setup();
    const name = 'pub' + part + 'RuleForm';
    const data = page.data;
    data.publicationObjectGroups.push('', 'G');
    const open = () => page.openPublicationObjectPicker({currentTarget: {dataset: {form: name}}});
    const confirm = ids => page.confirmPublicationObjectPicker({detail: {ids}});
    page['openPub' + part + 'ClauseEditor']();
    data[name].clauseScopeType = 'object_groups';
    data[name].clauseGroupNames = ['G', 'old'];
    open();
    assert.deepEqual(Array.from(data.publicationObjectPickerOptions, item => item.name), ['G', 'H', 'old']);
    assert.equal(data.publicationObjectPickerOptions[2].removeOnly, true);
    assert.equal(data.publicationObjectPickerValue.length, 2);
    page.closeDesignationPicker();
    confirm([]);
    assert.deepEqual(Array.from(data[name].clauseGroupNames), ['G', 'old']);
    open();
    confirm([]);
    assert.equal(data[name].clauseGroupNames.length, 0);
    page['addPub' + part + 'Clause']();
    assert.equal(data[name].clauses.length, 0);
    open();
    confirm(data.publicationObjectPickerOptions.map(item => item.id));
    assert.equal(data[name].clauseGroupSummary, require('../../miniprogram/locales/zh-CN/personnelPicker').selectedCount(2));
    page['addPub' + part + 'Clause']();
    page['editPub' + part + 'Clause']({currentTarget: {dataset: {index: 0}}});
    open();
    assert.equal(data.publicationObjectPickerValue.length, 2);
    page.closeDesignationPicker();
    page['addPub' + part + 'Clause']();
    await page['savePub' + part + 'Rule']();
    assert.deepEqual(Array.from(calls[0].data.clauses[0].groupNames), ['G', 'H']);
    assert.deepEqual(Array.from(calls[0].data.clauses[0].objectIds), []);
  });
}
test('object designation uses object IDs, denied scope and cancel preserve writes', async () => {
  const { page, calls } = setup();
  page.data.pubMeritRuleList = [{ clauses: [{ id: 'clause', scopeType: 'all_objects', quotaLimit: 1 }] }];
  await page.openDesignationPicker({ currentTarget: { dataset: { clauseId: 'clause', pubId: 'pub' } } });
  assert.deepEqual(calls.shift(), { read: 'activity' });
  assert.equal(page.data.showDesignationPicker, true);
  await page.confirmPublicationObjectPicker({ detail: { ids: ['a', 'b'] } });
  assert.equal(calls.length, 0);
  page.confirmPublicationObjectPicker({ detail: { ids: ['a'] } });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls[0].name, 'saveMeritListDesignations');
  assert.deepEqual(Array.from(calls[0].data.designationObjectIds), ['a']);
  assert.equal(Object.hasOwn(calls[0].data, 'designationAssignmentIds'), false);
  assert.equal(calls[1].read, 'activity');
  page.openPubViewClauseEditor(); page.data.pubViewRuleForm.clauseScopeType = 'specific_objects'; page.addPubViewClause();
  assert.equal(page.data.pubViewRuleForm.clauses.length, 0);
  page.data.authorizationEnforced = true; page.data.actionCapabilities = { 'scoring.publications.update': true }; page.data.publicationAccess = { update: false };
  await page.openDesignationPicker({ currentTarget: { dataset: { clauseId: 'clause', pubId: 'pub' } } });
  await page.confirmPublicationObjectPicker({ detail: { ids: ['b'] } });
  assert.equal(calls.length, 2);
});
test('publication activity switch cancels without clearing an unsaved object rule', async () => {
  const { page, calls, dialogs } = setup();
  page.data.publicationActivityOptions = [{ id: 'second', name: 'Second', targetKind: 'person' }];
  page._publicationDraftSignature = 'original';
  await page.onPublicationActivityChange({ detail: { value: 0 } });
  assert.equal(dialogs.length, 1); assert.equal(calls.length, 0); assert.equal(page.data.publicationForm.activityId, 'activity');
});
