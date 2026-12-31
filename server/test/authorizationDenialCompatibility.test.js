'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { apiResponse } = require('../src/middleware/apiResponse');
const { protocolResponse } = require('../src/utils/publicMessage');
const feedback = require('../../shared/locales/zh-CN/requestFeedback');
const authorizationCopy = require('../../shared/locales/zh-CN/authorization');

// 隔离数据库和微信传输，保留实际路由、协议转换、请求封装及页面回调。
const db = require.resolve('../src/config/db');
const previousDb = require.cache[db];
require.cache[db] = { loaded: true, exports: { withTransaction: work => work({}) } };
const authorization = require('../src/core/routes/authorization');
const inspection = require('../src/core/services/authorizationInspection');
const calendar = require('../src/core/routes/calendar');
const calendarModel = require('../src/core/models/calendar');
if (previousDb) require.cache[db] = previousDb;
else delete require.cache[db];

let definition;
global.Page = value => { definition = value; };
global.wx = { getStorageSync() {}, setStorageSync() {} };
require('../../miniprogram/subpackages/org/pages/authorization/authorization');
const authorizationPage = definition;
require('../../miniprogram/subpackages/workspace/pages/calendar/calendar');
const calendarPage = definition;
const context = { role: 'admin', contextId: 'ctx', organizationId: 'org', personId: 'person' };
const session = { role: 'admin', orgId: 'org', contextId: 'ctx', authState: { context } };
global.getApp = () => ({ globalData: { __authSessionSnapshot: session } });

function fixture(t, source, router, legacy) {
  const notices = [];
  const replies = [];
  t.mock.method(require('../../miniprogram/utils/appToast'), 'showModal', ({ content }) => notices.push(content));
  global.wx.request = options => {
    const url = '/' + options.url.split('/').pop();
    const req = { url, method: 'POST', body: options.data, authContext: context,
      authAccount: { id: 'account', personId: context.personId }, authSession: { id: 'session' },
      get: name => options.header[name] };
    const res = {
      statusCode: 200, status(code) { this.statusCode = code; return this; }, setHeader() {},
      json(body) {
        const data = legacy ? protocolResponse(body, req.get('X-Response-Format')) : body;
        replies.push([url, this.statusCode, data.status, data.code]);
        options.success({ statusCode: this.statusCode, data, header: {} });
      }
    };
    if (!legacy) apiResponse(req, res, () => {});
    router(req, res, error => assert.fail(error || url));
  };
  const page = { ...source, data: JSON.parse(JSON.stringify(source.data)), _active: true, _visible: true,
    setData(patch) { Object.assign(this.data, patch); } };
  return { page, notices, replies };
}

function denied() {
  throw Object.assign(new Error('denied'), { code: 'authorization_forbidden' });
}

for (const legacy of [true, false]) {
  const protocol = legacy ? '原响应' : '统一响应';
  for (const method of ['openInspection', 'inspect']) {
    test(protocol + '下 ' + method + ' 区分撤权和读取失败，不展示无权读取的内容', async t => {
      const { page, notices, replies } = fixture(t, authorizationPage, authorization, legacy);
      const candidates = method === 'openInspection';
      const service = candidates ? 'inspectableCandidates' : 'inspect';
      const url = candidates ? '/getAuthorizationCandidates' : '/getEffectiveAuthorization';
      const read = t.mock.method(inspection, service, denied);
      Object.assign(page.data, { ready: true, canInspectOthers: true, effective: [{}], effectiveGroups: [{}] });
      const invoke = () => candidates ? page.openInspection({ currentTarget: { dataset: { role: 'user' } } }) : page.inspect();
      await invoke();
      assert.deepEqual(replies[0], legacy ? [url, 403, 'authorization_forbidden', undefined]
        : [url, 403, 'forbidden', 'authorization_forbidden']);
      assert.deepEqual(notices, [feedback.forbidden]);
      assert.equal(page.data.candidateLoading, false);
      assert.equal(page.data.inspecting, false);
      assert.equal(page.data.picker, '');
      assert.deepEqual(page.data.pickerOptions, []);
      if (!candidates) {
        assert.deepEqual(page.data.effective, []);
        assert.deepEqual(page.data.effectiveGroups, []);
        assert.equal(page.data.inspectionLoaded, false);
      }
      read.mock.mockImplementation(() => { throw new Error('unavailable'); });
      await invoke();
      assert.equal(replies[1][1], 500);
      assert.deepEqual(notices, [feedback.forbidden, feedback.readFailed]);
      assert.equal(page.data.candidateLoading, false);
      assert.equal(page.data.inspecting, false);
    });
  }

  test(protocol + '下日历刷新时权限已撤销，清除原日程和管理入口', async t => {
    const { page, replies } = fixture(t, calendarPage, calendar, legacy);
    Object.assign(page.data, { activeTab: 'calendar', mode: 'list', selected: '2026-12-03', managed: true });
    const config = t.mock.method(calendarModel, 'configuration', () => ({
      permissions: { rules: true, manage: true }, timezoneOffset: 480
    }));
    t.mock.method(calendarModel, 'list', () => ({
      items: [{ id: 'event', title: 'event', occurrenceDate: page.data.selected, allDay: true }]
    }));
    await page.load();
    assert.equal(page.data.visibleItems.length, 1);
    assert.equal(page.data.metadata.permissions.rules, true);
    config.mock.mockImplementation(denied);
    await page.load();
    assert.deepEqual(replies.at(-1), ['/getCalendarConfiguration', 403, 'forbidden', legacy ? undefined : 'authorization_forbidden']);
    assert.equal(page.data.notice, legacy ? feedback.forbidden : authorizationCopy.forbidden);
    assert.equal(page.data.loading, false);
    assert.equal(page.data.listReady, false);
    assert.equal(page.data.managed, false);
    assert.deepEqual(page.data.metadata.permissions, {});
    assert.deepEqual(page.data.visibleItems, []);
    assert.deepEqual(page._items, []);
  });
}
