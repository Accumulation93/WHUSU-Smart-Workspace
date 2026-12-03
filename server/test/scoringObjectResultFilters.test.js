'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { matchesFilters, filterOptions } = require('../src/modules/scoring/services/objectPresentation');
const isAll = value => !value || value === '全部';
test('对象分组与来源同时筛选，历史明细使用其冻结字段', () => {
  const current = { groupName: 'G', sourceType: 'venue.resources' };
  const historical = { targetGroupName: 'G', targetSourceType: 'venue.resources' };
  for (const row of [current, historical]) {
    assert.equal(matchesFilters(row, { groupName: 'G', sourceType: 'venue.resources' }, isAll), true);
    assert.equal(matchesFilters(row, { groupName: 'H', sourceType: 'venue.resources' }, isAll), false);
    assert.equal(matchesFilters(row, { groupName: 'G', sourceType: 'custom' }, isAll), false);
    assert.equal(matchesFilters(row, { groupName: '全部', sourceType: '全部' }, isAll), true);
  }
  assert.equal(matchesFilters({ groupName: '' }, { sourceType: 'custom' }, isAll), true);
  assert.deepEqual(filterOptions([current, historical, { groupName: 'H', sourceType: 'custom' }]), { objectGroups: ['G', 'H'], sourceTypes: ['custom', 'venue.resources'] });
});
