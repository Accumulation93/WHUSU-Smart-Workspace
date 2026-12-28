'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { publicationObjects, objectChoiceFilters } = require('../../shared/scoringObjectChoices');
const extension = require('../../shared/locales/zh-CN/scoringExtension');
const ui = require('../../shared/locales/zh-CN/personnelPicker');

const departments = [{ id: 'd1', name: 'Alpha' }];
const source = Object.freeze({ id: 'obj-9', name: 'Team', sourceType: 'hr.workGroups', sourceId: 'g1', groupName: 'A' });
const custom = Object.freeze({ id: 'obj-3', name: 'Team', sourceType: 'custom', groupName: 'B' });
const assignment = { workGroupId: 'g1', departmentId: 'd1' };

test('one source department does not hide custom objects or replace the scoring object ID', async () => {
  const { activeFilters, matchesFilters } = await import('../../web/src/runtime/objectPickerFilters.js');
  const rows = publicationObjects({
    objectCandidates: [source, custom], assignmentCandidates: [assignment, { ...assignment }],
    configurationCandidates: { departments }
  });
  assert.deepEqual(rows, [{ ...source, departmentId: 'd1', departmentName: 'Alpha' }, custom]);
  for (const directory of [undefined, departments]) {
    const filters = objectChoiceFilters(rows, ui.department, extension, directory);
    assert.deepEqual(filters.map(filter => filter.key), ['departmentId', 'groupName']);
    assert.deepEqual(filters[0].options, departments);
    assert.equal(Object.hasOwn(filters[0], 'defaultId'), false);
    const visible = values => rows.filter(row => matchesFilters(row, activeFilters(filters, new Map(values)))).map(row => row.id);
    assert.deepEqual(visible([]), ['obj-9', 'obj-3']);
    assert.deepEqual(visible([['departmentId', 'd1']]), ['obj-9']);
    assert.deepEqual(visible([['departmentId', 'd1'], ['groupName', 'B']]), []);
    assert.deepEqual(visible([['departmentId', ''], ['groupName', 'B']]), ['obj-3']);
  }
});

test('missing, unavailable and ambiguous sources retain original objects without an inferred department', () => {
  const catalog = { departments, assignments: [assignment], objects: [source, custom] };
  const read = overrides => publicationObjects({ configurationCandidates: catalog, ...overrides });
  assert.equal(read({})[0].departmentId, 'd1');
  assert.deepEqual(read({ objectCandidates: [] }), []);
  for (const assignmentCandidates of [[], [assignment, { ...assignment, departmentId: 'missing' }],
    [{ ...assignment, departmentId: 'missing' }, assignment]]) {
    assert.deepEqual(read({ assignmentCandidates }), [source, custom]);
  }
  const objects = [{ ...source, isAvailable: false }, { ...source, id: 'lost', sourceId: '' }, custom];
  const rows = read({ objectCandidates: objects });
  assert.deepEqual(rows, objects);
  assert.equal(objectChoiceFilters(rows, ui.department, extension), undefined);
  assert.deepEqual(publicationObjects({}), []);
});

test('only an explicit department restriction sets the default and filters match scalar, array and numeric IDs', async () => {
  const { workGroupFilters, activeFilters, matchesFilters } = await import('../../web/src/runtime/objectPickerFilters.js');
  const options = [{ id: 0, name: 'Alpha' }];
  for (const ids of [undefined, [], [''], ['0', '1']]) {
    assert.equal(Object.hasOwn(workGroupFilters(options, ids)[0], 'defaultId'), false);
  }
  const filters = workGroupFilters(options, [0]);
  assert.equal(filters[0].defaultId, 0);
  for (const value of ['0', 0]) {
    const active = activeFilters(filters, new Map([['departmentId', value]]));
    assert.equal(matchesFilters({ departmentId: 0 }, active), true);
    assert.equal(matchesFilters({ departmentId: [7, '0'] }, active), true);
    assert.equal(matchesFilters({ departmentId: [7, 1] }, active), false);
    assert.equal(matchesFilters({}, active), false);
  }
  assert.deepEqual(activeFilters(filters, new Map([['departmentId', '']])), []);
});
