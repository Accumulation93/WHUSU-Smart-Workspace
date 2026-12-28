'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { describeProfile } = require('../../shared/hrProfileStatusView');
const copy = require('../../shared/locales/zh-CN/home').text;

test('个人资料状态区仅在有可见内容时出现，待审和驳回原因仍须展示', () => {
  const file = require('node:path').resolve(__dirname, '../../miniprogram/subpackages/workspace/pages/home/home.wxml');
  const markup = require('node:fs').readFileSync(file, 'utf8');
  const condition = markup.split('class="profile-status" wx:if="{{')[1].split('}}"')[0];
  const script = new (require('node:vm').Script)(condition);
  const visible = (source, patch = {}) => Boolean(script.runInNewContext({
    hrProfile: { loaded:true, ...source, ...describeProfile(source,copy), ...patch }
  }));
  assert.equal(visible({}), false);
  assert.equal(visible({reviewStatus:'none',isComplete:true}), true);
  assert.equal(visible({isComplete:false}), true);
  assert.equal(visible({reviewStatus:'approved'}), true);
  assert.equal(visible({auditStatus:'pending'}, {statusText:''}), true);
  assert.equal(visible({auditStatus:'rejected',rejectionReason:'Reason'}, {statusText:''}), true);
  assert.equal(visible({auditStatus:'rejected'}, {statusText:''}), false);
  for (const patch of [{loaded:false},{loading:true},{errorText:'Error'},{fieldsNotApplicable:true}]) {
    assert.equal(visible({reviewStatus:'approved',isComplete:true}, patch), false);
  }
});

test('review status is independent of required-field completeness', () => {
  const view = describeProfile({ reviewStatus: 'approved', auditStatus: 'none', isComplete: false, template: { editMode: 'audit' } }, copy);
  assert.equal(view.statusText, copy.profileReviewApproved);
  assert.equal(view.completenessText, copy.profileIncomplete);
  assert.equal(view.editable, true);
});

test('hidden facts stay hidden and unknown modes do not allow editing', () => {
  const hidden = describeProfile({ statusText: 'server display', auditStatusText: 'server display' }, copy);
  assert.equal(hidden.statusText, '');
  assert.equal(hidden.completenessText, '');
  const legacy = describeProfile({ auditStatus: 'none', template: { editMode: 'unrecognized' } }, copy);
  assert.equal(legacy.statusText, copy.profileStatusUnknown);
  assert.equal(legacy.modeText, copy.profileModeUnknown);
  assert.equal(legacy.editable, false);
});
