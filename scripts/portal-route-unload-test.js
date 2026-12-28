'use strict';
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve('miniprogram');
const calls = [];
const notices = [];
const timers = new Map();
const app = { globalData: { __authSessionSnapshot: { role: 'admin', orgId: 'mock' } } };
let stack = [];
let definition;
let id = 0;
let unbound = 0;
global.wx = {
  getStorageSync() { return null; },
  navigateTo(options) { calls.push(options); },
  offKeyboardHeightChange() { unbound++; },
  request() { throw Error('unexpected request'); }
};
global.Page = x => { definition = x; };
global.Component = x => x;
global.Behavior = x => x;
global.getApp = () => app;
global.getCurrentPages = () => stack;

function page(route) {
  definition = null;
  require(path.resolve(root, route + '.js'));
  assert.ok(definition);
  const def = definition;
  const fields = {}, methods = {};
  function absorb(x) {
    for (const b of x.behaviors || []) absorb(b);
    Object.assign(fields, x.data || {});
    Object.assign(methods, x.methods || {});
  }
  absorb(def);
  return () => ({
    ...def, ...methods, data: JSON.parse(JSON.stringify(fields)), route, captured: [],
    setData(patch, callback) {
      for (const [key, value] of Object.entries(patch)) {
        const parts = key.split('.');
        const tail = parts.pop();
        const target = parts.reduce((p, k) => p[k] || (p[k] = {}), this.data);
        target[tail] = value;
      }
      this.captured.push(patch);
      if (callback) callback.call(this);
    }
  });
}
const org = require(path.resolve(root, 'utils/orgSession'));
require(path.resolve(root, 'utils/appToast')).showToast = o => notices.push(o.title);
const portal = page('subpackages/main/pages/portal/portal')();
portal.runStartupAuthCheck = () => {};
portal.data.filteredPortalCards = [];
portal.data.portalCards = ['scoring', 'venue'].map(key => ({
  key, url: '/subpackages/workspace/pages/home/home?subApp=' + key
}));
stack = [portal];
const tap = (key = 'scoring') => portal.onCardTap({ currentTarget: { dataset: { key } } });
const nativeTimers = { setTimeout, clearTimeout };
global.setTimeout = (fn, ms) => {
  assert.equal(ms, 12000);
  timers.set(++id, fn);
  return id;
};
global.clearTimeout = key => timers.delete(key);
try {
  tap(); tap();
  assert.equal(calls.length, 1);
  tap('venue');
  assert.equal(calls.length, 2);
  calls[1].success({});
  calls[0].fail({});
  assert.equal(notices.length, 1);
  tap();
  assert.equal(calls.length, 3);
  for (const fn of [...timers.values()]) fn();
  assert.equal(notices.length, 2);
  tap();
  assert.equal(calls.length, 4);
  portal.onHide();
  tap();
  assert.equal(calls.length, 4);
  portal.onShow();
  tap();
  calls[3].fail({});
  tap();
  assert.equal(calls.length, 5);
  assert.equal(notices.length, 2);
  calls[4].success({});
  const navigate = wx.navigateTo;
  wx.navigateTo = () => { throw Error('sync'); };
  tap();
  wx.navigateTo = navigate;
  const late = [...timers.values()];
  tap();
  for (const fn of late) fn();
  tap();
  assert.equal(calls.length, 6);
  assert.equal(notices.length, 3);
  portal.onUnload();
  calls[5].fail({});
  assert.equal(notices.length, 3);
  assert.equal(timers.size, 0);
} finally {
  Object.assign(global, nativeTimers);
}

const admin = page('subpackages/workspace/pages/admin/admin');
for (const open of [false, true]) {
  const p = admin();
  stack = [p];
  const request = org.beginRequest(p, 'hrTemplateSave');
  assert.ok(org.isRequestCurrent(p, request));
  if (open) {
    p.data.ruleScorerPicker = true;
    p.data.dialogLockKeys.push('extra.visible');
    p.data.extra = { visible: true, keep: true };
    p.data.dialogKeyboardHeight = 245;
    p.data.loadingMap = { saveProfileTemplate: true, keep: true };
    p._hrTemplateSaveRequest = request;
  }
  p.onUnload();
  assert.ok(!org.isRequestCurrent(p, request));
  assert.equal(p.data.ruleScorerPicker, false);
  assert.equal(p.data.dialogKeyboardHeight, 0);
  if (!open) assert.equal(p.captured.length, 0);
  else {
    assert.equal(p._hrTemplateSaveRequest, null);
    assert.equal(p.data.loadingMap.saveProfileTemplate, false);
    assert.equal(p.data.loadingMap.keep, true);
    assert.deepEqual(p.data.extra, { visible: false, keep: true });
    assert.equal(p.captured.length, 2);
  }
}
const venue = page('subpackages/venue/pages/venueManage/venueManage');
for (const hide of [false, true]) {
  const p = venue();
  stack = [p];
  const request = org.beginRequest(p, 'manageReferences');
  p._dialogKeyboardBound = true;
  p._dialogKeyboardHandler = () => {};
  p.data.activityParticipantPickerVisible = true;
  p.data.pendingDialogVisible = true;
  p.data.hasPermission = true;
  p.data.venues = [{}];
  if (hide) {
    p.onHide();
    assert.equal(p.captured.length, 1);
    p.captured = [];
  }
  p.onUnload();
  assert.equal(p.captured.length, 1);
  assert.equal(p.data.activityParticipantPickerVisible, false);
  assert.equal(p.data.pendingDialogVisible, false);
  assert.equal(p.data.hasPermission, false);
  assert.deepEqual(p.data.venues, []);
  assert.ok(!org.isRequestCurrent(p, request));
  assert.equal(p._dialogKeyboardBound, false);
}
assert.equal(unbound, 2);
console.log('portal route retry, admin and venue unload checks passed');
