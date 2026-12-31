'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const feedback = require('../miniprogram/locales/zh-CN/requestFeedback');
const venue = require('../miniprogram/locales/zh-CN/generated/subpackages/venue/pages/venueBooking/venueBooking');
const appToast = require('../miniprogram/utils/appToast');
const session = require('../miniprogram/utils/orgSession');
const dialogs = [];
const requests = [];
const statuses = [];
let nextAnswer;
let keyboardHidden;
let reply;
let definition;
global.Page = page => { definition = page; };
global.Behavior = value => value;
global.wx = {
  getStorageSync: () => '',
  hideKeyboard({ complete }) { keyboardHidden = true; complete(); },
  request(options) {
    requests.push(options);
    reply(options);
  }
};
require('../miniprogram/subpackages/venue/pages/venueBooking/venueBooking');
const bookingPage = definition;
require('../miniprogram/subpackages/main/pages/portal/portal');
const portalPage = definition;
require('../miniprogram/subpackages/org/pages/adminPermissions/adminPermissions');
const permissionsPage = definition;
require('../miniprogram/subpackages/scoring/pages/scorerTasks/scorerTasks');
const scorerTasksPage = definition;
const admin = require('../miniprogram/subpackages/scoring/pages/admin/modules/adminManagementBehavior').methods;
const host = {
  render(state) {
    if (state && state.dialog) {
      const message = state.dialog;
      dialogs.push({ ...message, keyboardHidden });
      keyboardHidden = false;
      appToast.answerDialog(this, message.id, message.cancel ? nextAnswer : 'confirm');
    } else if (state) statuses.push(state);
  }
};
test.beforeEach(() => {
  requests.length = dialogs.length = statuses.length = 0;
  keyboardHidden = false;
  nextAnswer = 'confirm';
  reply = ({ success }) => success({ statusCode: 200, data: { status: 'invalid_params' } });
  appToast.registerInstance(host);
});
test.afterEach(() => appToast.unregisterInstance(host));

function booking() {
  return {
    ...bookingPage,
    data: {
      canSubmitVenueBooking: true, bookingVisible: true, bookingVenueId: 'v1', bookingStartDate: '2099-09-09',
      bookingTimeStart: '11:00', bookingTimeEnd: '12:00', bookingTitle: 'fixture', bookingDesc: '',
      _dayData: { openSlots: [{ timeStart: '08:00', timeEnd: '18:00' }] },
      loading: false, myBookingsLoaded: true, myBookings: [{ id: 'b1', displayStatus: 'pending' }]
    },
    setData(values) { Object.assign(this.data, values); },
    _emitVenueChanged() {},
    loadPendingCount() {}
  };
}

function expectMessage(title, content) {
  const message = dialogs.at(-1);
  assert.equal(message.cancel, false);
  assert.equal(message.keyboardHidden, true);
  assert.equal(message.title, title);
  assert.equal(message.content, content);
}

test('仅账号目录读取失败、超时和无权各提示一次，手动重读后恢复目录', async () => {
  const directory = require('../miniprogram/subpackages/scoring/pages/admin/modules/hrInfoBehavior');
  const accounts = require('../miniprogram/subpackages/scoring/pages/admin/modules/authPersonnelBehavior');
  const page = {
    ...directory.methods, ...accounts.methods, _pageVisible: true,
    data: { canReadAuthGovernance: true, activeTab: 'hrInfo', hrInfoMode: 'profiles' },
    setData(values) { Object.assign(this.data, values); },
    setLoading(key, value) { this.data.loadingMap[key] = value; }
  };
  const failures = [
    [({ fail }) => fail({ errMsg: 'request:fail disconnected' }), feedback.readFailed],
    [({ fail }) => fail({ errMsg: 'request:fail timeout' }), feedback.readTimeout],
    [({ success }) => success({ statusCode: 200, data: { status: 'error', message: 'private' } }), feedback.readFailed],
    [({ success }) => success({ statusCode: 403, data: { status: 'forbidden' } }), feedback.forbidden]
  ];
  for (const [respond, expected] of failures) {
    const before = requests.length;
    reply = respond;
    await page.loadHrGovernanceDirectory();
    expectMessage('', expected);
    assert.equal(dialogs.length, before + 1);
    assert.equal(requests.length, before + 1);
    assert.equal(page.data.loadingMap.profile, false);
    assert.equal(page.data.hrDirectoryComplete, false);
  }
  reply = ({ success }) => success({ statusCode: 200, data: {
    status: 'success', rows: [{ id: 'member', name: 'Member', auth: { status: 'verified' } }]
  } });
  await page.loadHrGovernanceDirectory();
  assert.equal(dialogs.length, failures.length);
  assert.equal(requests.length, failures.length + 1);
  assert.ok(requests.every(item => item.url.endsWith('/listHrGovernance')));
  assert.equal(page.data.hrDirectoryComplete, true);
  assert.deepEqual(page.data.hrProfileRows.map(row => row.id), ['member']);
});

test('人事目录与确认前检查只读，实际写入和留存导入预览的结果不明不能催促重发', async () => {
  const api = require('../miniprogram/utils/api');
  const reads = ['listHrInfo', 'listHrGovernance', 'previewHrMemberDeletion', 'previewPersonIdentityCorrection'];
  const writes = ['previewHrTableImport', 'applyPersonIdentityCorrection', 'mergePersons',
    'saveHrPersonFull', 'deleteHrMembershipPermanently', 'deletePersonPermanently'];
  for (const reason of ['disconnected', 'timeout']) {
    reply = ({ fail }) => fail({ errMsg: 'request:fail ' + reason });
    for (const name of [...reads, ...writes]) {
      const expected = reads.includes(name) ? (reason === 'timeout' ? feedback.readTimeout : feedback.readFailed) : feedback.writeResultUnknown;
      await assert.rejects(api.callFunction({ name }), error => api.getErrorText(error) === expected, name);
    }
  }
  assert.equal(requests.length, 2 * (reads.length + writes.length));
});

test('权限变化提示后不写入，不把输入带进弹框', async () => {
  const page = { data: { canWriteAdmins: true, authorizationEnforced: true, adminForm: { id: 'stale', name: 'private' } } };
  await admin.saveAdmin.call(page);
  expectMessage(feedback.incompleteTitle, feedback.forbidden);
  assert.equal(requests.length, 0);
});

test('管理员权限详情读取超时与保存超时分别弹框，保留编辑且不重复写入', async () => {
  const page = {
    ...permissionsPage, _active: true, data: { ...permissionsPage.data, loading: false },
    setData(values) { Object.assign(this.data, values); }
  };
  const tap = { currentTarget: { dataset: { id: 'a' } } };
  const timeout = ({ fail }) => fail({ errMsg: 'request:fail timeout private' });
  reply = timeout;
  await page.openAdmin(tap);
  expectMessage('', feedback.readTimeout);
  assert.equal(page.data.openingId, '');
  assert.equal(page.data.editorVisible, false);
  reply = ({ success }) => success({ statusCode: 200, data: {
    status: 'success', admin: { id: 'a' },
    groups: [{ key: 'hr', permissions: [{ key: 'hr.people', granted: false, editable: true }] }]
  } });
  await page.openAdmin(tap);
  page.onPermissionChange({ currentTarget: { dataset: { groupIndex: 0, permissionIndex: 0 } }, detail: { value: true } });
  reply = timeout;
  await page.savePermissions();
  expectMessage('', feedback.writeResultUnknown);
  assert.equal(dialogs.length, 2);
  assert.equal(requests.length, 3);
  assert.ok(requests[2].url.endsWith('/saveAdminPermissions'));
  assert.deepEqual(requests[2].data, { adminId: 'a', permissions: { 'hr.people': true } });
  assert.equal(page.data.saving, false);
  assert.equal(page.data.editorVisible, true);
  assert.equal(page.data.permissionGroups[0].permissions[0].granted, true);
});

test('评分明细异常只弹一次，重新打开时区分当前记录的时间复核标志', async () => {
  const { methods } = require('../miniprogram/subpackages/scoring/pages/admin/modules/resultBehavior');
  const copy = require('../miniprogram/locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/resultBehavior');
  const time = require('../miniprogram/locales/zh-CN/time');
  const { recordDetail } = require('./scoring-result-detail-test').fixture();
  const page = {
    ...methods,
    data: { currentActivityId: 'activity', systemConfig: { timezone: 'Asia/Shanghai' } },
    setData(values) { Object.assign(this.data, values); },
    async callCloud() { throw new Error('offline private'); }
  };
  const open = () => page.openScoreRecordDetail({ currentTarget: { dataset: { recordId: recordDetail.recordId } } });
  await open();
  expectMessage('', copy.copy_0dce54533e);
  assert.equal(page.data.recordDetailPopupVisible, false);
  assert.equal(page.data.recordDetail, null);
  const late = open();
  page.closeScoreRecordDetail();
  await late;
  for (const status of ['review_required', '']) {
    page.callCloud = async () => ({ status: 'success', recordDetail: { ...recordDetail, submittedAtReviewStatus: status } });
    await open();
    const label = status ? ' · ' + time.historicalTimezoneReviewRequired : '';
    assert.equal(page.data.recordDetail.submittedAtText, '2026-12-01 10:41' + label);
    page.closeScoreRecordDetail();
  }
  assert.equal(dialogs.length, 1);
});

function resultPage() {
  const { emptyResultFilters } = require('../miniprogram/subpackages/scoring/pages/admin/modules/adminUtils');
  return {
    ...require('../miniprogram/subpackages/scoring/pages/admin/adminWorkbenchBehavior').methods,
    ...require('../miniprogram/subpackages/scoring/pages/admin/modules/sharedApi').methods,
    ...require('../miniprogram/subpackages/scoring/pages/admin/modules/resultBehavior').methods,
    _pageVisible: true, unbindDialogKeyboard() {}, releaseDialogScrollLock() {},
    data: { scoringWorkspace: true, currentActivityId: 'activity', activeTab: 'results', systemConfig: { timezone: 8 },
      resultFilters: emptyResultFilters(), resultSortOptions: [{ value: 'score_desc' }],
      scoreResultsRaw: {}, scoreResultsView: {}, loadingMap: {} },
    setLoading(key, value) { this.data.loadingMap[key] = value; },
    setData(values) {
      for (const [key, value] of Object.entries(values)) {
        const parts = key.split('.');
        const last = parts.pop();
        parts.reduce((obj, child) => obj[child], this.data)[last] = value;
      }
    }
  };
}

test('评分结果变动与撤权使用各自的提示，查询、展开和导出只发一次请求', async () => {
  const copy = require('../miniprogram/locales/zh-CN/scoreDashboard');
  const event = dataset => ({ currentTarget: { dataset } });
  for (const [statusCode, status] of [[409, 'results_changed'], [403, 'forbidden']]) {
    const page = resultPage();
    const expected = statusCode === 403 ? feedback.forbidden : copy.resultChanged();
    const exported = statusCode === 403 ? feedback.forbidden : copy.resultChanged(true);
    reply = ({ success }) => success({ statusCode, data: { status, message: 'private' } });
    for (const run of [
      () => page.loadScoreResults(),
      () => page.openScoreRecordDetail(event({ recordId: 'one' })),
      () => page.toggleDepartmentScorers(event({ groupName: 'D' })),
      () => page.openScorerTargetPopup(event({ scorerKey: 'k' })),
      () => { page.data.resultFilters.viewMode = 'completion'; return page.loadScoreResults(); }
    ]) {
      const count = requests.length;
      const start = dialogs.length;
      await run();
      assert.equal(requests.length, count + 1);
      assert.equal(dialogs.length, start + 1);
      expectMessage('', expected);
    }
    const count = requests.length;
    const start = dialogs.length;
    await page.loadTargetScoreRecords('t', { id: 't', name: 'T' });
    assert.equal(page.data.targetRecordError, expected);
    assert.equal(dialogs.length, start);
    await page._doExportScoreResults('overview', 'excel');
    assert.equal(requests.length, count + 2);
    assert.equal(dialogs.length, start + 1);
    expectMessage('', exported);
    assert.equal(page.data.loadingMap.export_overview, false);
  }
});

test('评分变动只识别对应的 409，旧页签和旧导出的错误不干扰新界面', async () => {
  const page = resultPage();
  reply = ({ success }) => success({ statusCode: 409, data: { status: 'other' } });
  await page.loadScoreResults();
  expectMessage('', feedback.readFailed);
  let finish;
  reply = ({ success }) => { finish = success; };
  const reading = page.loadScoreResults();
  page._tabRun = 1;
  finish({ statusCode: 403, data: { status: 'forbidden' } });
  await reading;
  const exporting = page._doExportScoreResults('completion', 'csv');
  session.invalidateRequests(page);
  finish({ statusCode: 409, data: { status: 'results_changed' } });
  await exporting;
  assert.equal(dialogs.length, 1);
  assert.equal(requests.length, 3);
});

test('评分工作台隐藏或卸载后，旧详情读取失败不打扰返回后的页面', async () => {
  for (const hide of ['workbenchHide', 'workbenchUnload']) {
    const page = resultPage();
    let finish;
    reply = ({ success }) => { finish = success; };
    const reading = page.openScoreRecordDetail({ currentTarget: { dataset: { recordId: 'old' } } });
    assert.equal(page.data.recordDetailPopupVisible, true);
    page[hide]();
    if (hide === 'workbenchHide') page._pageVisible = true;
    finish({ statusCode: 403, data: { status: 'forbidden' } });
    await reading;
    assert.equal(dialogs.length, 0);
    if (hide === 'workbenchHide') assert.equal(page.data.recordDetailPopupVisible, false);
  }
});

test('暂离前选择的格式不触发新导出，旧导出也不能解除新导出的等待状态', async t => {
  const page = resultPage();
  let choose;
  t.mock.method(appToast, 'showActionSheet', options => { choose = options.success; });
  const pending = [];
  reply = ({ success }) => pending.push(success);
  page.exportScoreResultsUnified({ currentTarget: { dataset: { report: 'detail' } } });
  page.workbenchHide();
  page._pageVisible = true;
  choose({ tapIndex: 0 });
  assert.equal(requests.length, 0);
  const first = page._doExportScoreResults('detail', 'csv');
  page.workbenchHide();
  assert.equal(page.data.loadingMap.export_detail, false);
  page._pageVisible = true;
  const second = page._doExportScoreResults('detail', 'csv');
  pending[0]({ statusCode: 403, data: { status: 'forbidden' } });
  await first;
  assert.equal(page.data.loadingMap.export_detail, true);
  assert.equal(dialogs.length, 0);
  pending[1]({ statusCode: 403, data: { status: 'forbidden' } });
  await second;
  assert.equal(page.data.loadingMap.export_detail, false);
  assert.equal(dialogs.length, 1);
  expectMessage('', feedback.forbidden);
});

test('结果专用权限暂离后只用重新读取的候选，旧部门不能用于新查询', async () => {
  const page = resultPage();
  const all = page.data.resultFilters.department;
  page.data.authorizationEnforced = true;
  page.data.canReadScoreResults = true;
  reply = ({ success }) => success({ statusCode: 200, data: {
    status: 'success', overviewRows: [{ id: 'old', department: 'D' }]
  } });
  await page.loadScoreResults();
  assert.deepEqual(page.data.resultFilterOptions.departments, [all, 'D']);
  page.data.resultFilters.department = 'D';
  page.workbenchHide();
  page._pageVisible = true;
  page.data.hasPermission = true;
  reply = ({ success }) => success({ statusCode: 200, data: {
    status: 'success', overviewRows: [{ id: 'new', department: 'E' }]
  } });
  await page.loadScoreResults({ reuseExisting: true });
  assert.equal(requests.length, 2);
  assert.equal(requests[1].data.filters.department, all);
  assert.deepEqual(page.data.resultFilterOptions.departments, [all, 'E']);
  assert.deepEqual(page.data.scoreResultsView.overviewVisibleRows.map(row => row.id), ['new']);
});

test('导出交给系统预览后清空私有结果，保留活动和筛选，重新授权后可再次查询', async t => {
  const page = resultPage();
  const original = global.wx;
  t.after(() => { global.wx = original; });
  let preview, written;
  global.wx = {
    ...original, env: { USER_DATA_PATH: '/simulation' },
    getFileSystemManager: () => ({
      writeFile(options) { written = options.data; options.success(); },
      readdir({ success }) { success({ files: [] }); },
      mkdir({ success }) { success(); },
      copyFile({ success }) { success(); }
    }),
    openDocument(options) { preview = options; page.workbenchHide(); options.success({}); }
  };
  t.mock.method(appToast, 'showActionSheet', async () => ({ tapIndex: 0 }));
  Object.assign(page.data, {
    hasPermission: true, departmentList: [{ name: 'D' }], selectedResultTarget: { id: 'old' },
    targetRecordRows: [{ recordId: 'old' }], recordDetail: { recordId: 'old' }, recordDetailPopupVisible: true,
    selectedCompletionDepartment: 'D', departmentScorerRows: [{ id: 'old' }], scorerTargetPopupVisible: true,
    scorerTargetPopupRows: [{ id: 'old' }], scoreResultsView: { overviewVisibleRows: [{ id: 'old' }] }
  });
  page._overview = { raw: [{ id: 'old' }], rows: [{ id: 'old' }] };
  page.data.resultFilters.department = 'D';
  reply = ({ success }) => success({ statusCode: 200, data: {
    status: 'success', fileName: 'test', fileContent: 'YQ==', extension: 'xlsx'
  } });
  await page._doExportScoreResults('overview', 'excel');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(written, 'YQ==');
  assert.equal(preview.fileType, 'xlsx');
  assert.equal(page.data.hasPermission, false);
  assert.equal(page.data.recordDetail, null);
  assert.equal(page.data.recordDetailPopupVisible, false);
  assert.equal(page.data.selectedResultTarget, null);
  assert.equal(page.data.scorerTargetPopupVisible, false);
  for (const rows of [page.data.targetRecordRows, page.data.departmentScorerRows, page.data.scorerTargetPopupRows,
    page.data.scoreResultsView.overviewVisibleRows]) assert.deepEqual(rows, []);
  assert.equal(page._overview, null);
  assert.equal(page.data.currentActivityId, 'activity');
  assert.equal(page.data.resultFilters.department, 'D');
  assert.equal(page.data.loadingMap.export_overview, false);
  page._pageVisible = true;
  page.data.hasPermission = true;
  reply = ({ success }) => success({ statusCode: 200, data: {
    status: 'success', overviewRows: [{ id: 'new', department: 'D' }]
  } });
  await page.loadScoreResults({ reuseExisting: true });
  assert.equal(requests.length, 2);
  assert.equal(requests[1].data.filters.department, 'D');
  assert.deepEqual(page.data.scoreResultsView.overviewVisibleRows.map(row => row.id), ['new']);
  assert.equal(dialogs.length, 0);
});

test('独立任务页的人员、对象、未评名单和导出分别提示重新查询或导出', async () => {
  const copy = require('../miniprogram/locales/zh-CN/scoreDashboard');
  const page = { ...scorerTasksPage, data: { ...scorerTasksPage.data, activityId: 'a' },
    setData(values) { Object.assign(this.data, values); } };
  reply = ({ success }) => success({ statusCode: 409, data: { status: 'results_changed' } });
  await page.loadData();
  page.data.targetKind = 'object';
  await page.loadData();
  page.data.scorerRows = [{ scorerKey: 'k', scorerName: 'A' }];
  await page.openPendingPopup({ currentTarget: { dataset: { index: 0 } } });
  await page._doExportCurrentView('summary', 'excel');
  assert.equal(requests.length, 3);
  reply = ({ success }) => success({ statusCode: 200, data: {
    status: 'success', activity: { id: 'a', targetKind: 'object' },
    scorerCompletionRows: [{ scorerKey: 'k', scorerName: 'A', pendingCount: 1, expectedCount: 1 }]
  } });
  await page.loadData();
  assert.equal(page.data.tasksReady, true);
  reply = ({ success }) => success({ statusCode: 409, data: { status: 'results_changed' } });
  await page._doExportCurrentView('summary', 'excel');
  assert.deepEqual(dialogs.map(dialog => dialog.content), [
    copy.resultChanged(), copy.resultChanged(), copy.resultChanged(), copy.resultChanged(true)
  ]);
  assert.equal(requests.length, 5);
  assert.equal(page.data.loading, false);
  assert.equal(page.data.activityBusy, false);
  assert.equal(page.data.pendingPopupVisible, false);
});

test('借用申请只返回状态码仍提示具体原因，修正后能重提并读取刚写入的记录', async () => {
  const page = booking();
  await page.submitBooking();
  expectMessage(feedback.incompleteTitle, feedback.invalidInput);
  assert.equal(page.data.bookingVisible, true);
  assert.equal(page.data.loading, false);
  assert.equal(requests[0].data.timeStart, '2099-09-09T11:00');
  let stored;
  reply = ({ url, data, success }) => {
    if (url.endsWith('/createVenueBooking')) {
      stored = { ...data, id: 'b2' };
      success({ statusCode: 200, data: { status: 'success', id: stored.id } });
    } else if (url.endsWith('/listMyVenueBookings')) {
      success({ statusCode: 200, data: { status: 'success', bookings: [stored] } });
    }
  };
  page.data.bookingTitle = 'corrected';
  await page.submitBooking();
  assert.equal(page.data.bookingVisible, false);
  assert.equal(statuses.at(-1).state, 'success');
  await page.loadMyBookings();
  assert.equal(page.data.myBookings[0].title, 'corrected');
  assert.equal(requests.length, 3);
});

test('借用超时明确告知结果未知，保留草稿，不显示原始错误，不自动重放', async () => {
  const page = booking();
  reply = ({ fail }) => fail({ errMsg: 'request:fail timeout private' });
  await page.submitBooking();
  expectMessage(feedback.unknownTitle, feedback.writeResultUnknown);
  assert.equal(requests.length, 1);
  assert.equal(page.data.bookingVisible, true);
  assert.equal(page.data.bookingTitle, 'fixture');
});

test('用户取消确认或页面失效，禁止操作和迟到提示', async () => {
  const page = booking();
  nextAnswer = 'cancel';
  await page.cancelMyBooking({ currentTarget: { dataset: { id: 'b1' } } });
  assert.equal(requests.length, 0);
  assert.equal(dialogs.length, 1);
  let pending;
  reply = options => { pending = options; };
  const saving = page.submitBooking();
  session.invalidateRequests(page);
  pending.success({ statusCode: 200, data: { status: 'invalid_params' } });
  await saving;
  assert.equal(dialogs.length, 1);
});

test('取消借用和提前结束即使没有协议消息也明确提示', async () => {
  const page = booking();
  reply = ({ success }) => success({ statusCode: 200, data: { status: 'booking_conflict' } });
  for (const [method, content] of [['cancelMyBooking', venue.copy_301f0250ef], ['endMyBooking', venue.copy_0531ed9e78]]) {
    page.data.myBookings[0].displayStatus = method === 'cancelMyBooking' ? 'pending' : 'inUse';
    await page[method]({ currentTarget: { dataset: { id: 'b1' } } });
    await new Promise(resolve => setImmediate(resolve));
    expectMessage(feedback.incompleteTitle, content);
  }
  assert.equal(dialogs.length, 4);
});

test('门户删除未获通过时恢复未读数和通知，重新拉取列表并提示', async () => {
  let reads = 0;
  const page = {
    ...portalPage,
    data: { notificationCount: 1, notifications: [{ id: 'n1', isRead: false, organizationId: 'org' }] },
    setData(values) { Object.assign(this.data, values); },
    loadMessageOverview() { reads++; }
  };
  await page.deleteNotification({ currentTarget: { dataset: { id: 'n1' } } });
  expectMessage(feedback.incompleteTitle, feedback.invalidInput);
  assert.equal(page.data.notificationCount, 1);
  assert.equal(page.data.notifications.length, 1);
  assert.equal(reads, 1);
});

test('借用列表拒绝时保留旧记录，迟到的读取失败不打扰新页面', async () => {
  const page = booking();
  await page.loadMyBookings();
  expectMessage(feedback.incompleteTitle, feedback.readFailed);
  assert.equal(page.data.myBookings[0].id, 'b1');
  assert.equal(page.data.loading, false);
  let pending;
  reply = options => { pending = options; };
  const loading = page.loadMyBookings();
  session.invalidateRequests(page);
  pending.fail({ errMsg: 'request:fail private' });
  await loading;
  assert.equal(dialogs.length, 1);
  await page.cancelMyBooking({ currentTarget: { dataset: { id: 'missing' } } });
  expectMessage(feedback.incompleteTitle, feedback.referenceChanged);
  assert.equal(requests.length, 2);
});

test('旧版场地规则的参考目录只保留读取成功的候选，启用新权限时不发起该预取', async () => {
  const methods = require('../miniprogram/subpackages/venue/pages/venueManage/venueManagementBehavior').methods;
  const page = { ...methods, data: { authorizationEnforced: true }, setData(values) { Object.assign(this.data, values); } };
  await page.loadReferenceData();
  assert.equal(requests.length, 0);
  assert.equal(dialogs.length, 0);
  page.data.authorizationEnforced = false;
  reply = ({ success, url }) => success({ statusCode: 200, data: url.endsWith('/listIdentities')
    ? { status: 'success', identities: [{ id: 'identity' }] } : { status: 'invalid_params' } });
  await page.loadReferenceData();
  expectMessage(feedback.incompleteTitle, feedback.readFailed);
  assert.equal(page.data.allIdentities[0].id, 'identity');
  assert.deepEqual(page.data.allHrPersons, []);
});

test('日程规则失效与拒绝分别提示，保留草稿，修正后保存及重新读取', async () => {
  let component;
  global.Component = definition => { component = definition; };
  require('../miniprogram/subpackages/workspace/components/calendar-rules/calendar-rules');
  delete global.Component;
  const page = { ...component.methods, _visible: true, data: { ...component.data }, setData(values) { Object.assign(this.data, values); } };
  const stale = { currentTarget: { dataset: { id: 'missing' } } };
  page.create();
  expectMessage(feedback.incompleteTitle, feedback.forbidden);
  page.duplicate(stale);
  expectMessage(feedback.incompleteTitle, feedback.referenceChanged);
  assert.equal(requests.length, 0);
  page.data.canCreate = true;
  page.create();
  page.data.draft.name = 'fixture';
  const calendar = require('../miniprogram/locales/zh-CN/calendar');
  await page.save();
  expectMessage(calendar.audience, calendar.participantPeopleEmpty);
  assert.equal(requests.length, 0);
  assert.equal(page.data.draft.name, 'fixture');
  page.data.draft.audience[0].personIds = ['member-a'];
  await page.save();
  expectMessage(feedback.incompleteTitle, feedback.invalidInput);
  assert.equal(page.data.draft.name, 'fixture');
  assert.equal(page.data.busy, false);
  let saved;
  reply = ({ url, data, success }) => {
    if (url.endsWith('/saveCalendarRule')) {
      saved = { ...data, id: 'rule', version: 1 };
      success({ statusCode: 200, data: { status: 'success' } });
    } else {
      assert.ok(url.endsWith('/getCalendarRules'));
      success({ statusCode: 200, data: { status: 'success', rules: [saved] } });
    }
  };
  page.data.draft.name = 'revised';
  await page.save();
  assert.equal(page.data.draft, null);
  assert.equal(page.data.rules[0].name, 'revised');
  assert.equal(requests.length, 3);
});

test('场地管理入口拒绝访问明确提示，加载失败可手动重试，普通浏览与过期读取不打扰', async t => {
  const previous = wx.getStorageSync;
  t.after(() => { wx.getStorageSync = previous; });
  wx.getStorageSync = key => ({ activeOrgId: 'org', activeContextId: 'role', activeRole: 'user' })[key] || '';
  const page = booking();
  page.data.activeTab = 'browse';
  page._isPageVisible = true;
  const auth = grants => ({ statusCode: 200, data: {
    status: 'success', mode: 'enforced', organizationId: 'org', contextId: 'role', role: 'user',
    capabilities: grants, grantedCapabilities: grants
  } });
  reply = ({ success }) => success(auth([]));
  await page.refreshManagementAccess();
  assert.equal(dialogs.length, 0);
  page._openManagementArea = true;
  await page.refreshManagementAccess();
  assert.equal(dialogs.length, 1);
  expectMessage(feedback.incompleteTitle, feedback.forbidden);
  assert.equal(page.data.activeTab, 'browse');
  assert.equal(page.data.managementAvailable, false);
  let reads = 0;
  page._openManagementArea = true;
  reply = ({ success }) => success(++reads === 1 ? { statusCode: 200, data: { status: 'error' } } : auth(['venue.bookings.read']));
  await page.refreshManagementAccess();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(dialogs.at(-1).confirmText, feedback.retryAction);
  assert.equal(dialogs.at(-1).keyboardHidden, true);
  assert.equal(reads, 2);
  assert.equal(page.data.activeTab, 'management');
  reply = ({ success }) => success({ statusCode: 403, data: { status: 'permission_denied' } });
  await page.refreshManagementAccess();
  expectMessage(feedback.incompleteTitle, feedback.forbidden);
  assert.equal(page.data.activeTab, 'browse');
  let pending;
  reply = options => { pending = options; };
  page._openManagementArea = true;
  const previousAccess = page.refreshManagementAccess();
  const older = pending;
  const latest = page.refreshManagementAccess();
  pending.success(auth(['venue.bookings.read']));
  await latest;
  older.fail({ errMsg: 'request:fail late' });
  await previousAccess;
  assert.equal(page.data.activeTab, 'management');
  const loading = page.loadVenues();
  session.invalidateRequests(page);
  pending.fail({ errMsg: 'request:fail late' });
  await loading;
  assert.equal(dialogs.length, 3);
  nextAnswer = 'cancel';
  const requested = requests.length;
  reply = ({ success }) => success({ statusCode: 200, data: { status: 'error' } });
  await page.refreshManagementAccess();
  assert.equal(dialogs.length, 4);
  assert.equal(requests.length, requested + 1);
  assert.equal(page.data.activeTab, 'browse');
});

test('场地页我的借用在读错时不报空、不点旧行，权限拒绝清空缓存，重试后只展示当前可用操作', async () => {
  const page = booking();
  page.data.activeTab = 'bookings';
  const event = { currentTarget: { dataset: { id: 'b1' } } };
  const load = async payload => {
    reply = ({ success }) => success({ statusCode: 200, data: payload });
    await page.loadMyBookings();
  };
  await load({ status: 'success', bookings: [{ id: 'b1' }, { id: 'b1' }] });
  assert.equal(page.data.myBookingsLoaded, false);
  assert.ok(page.data.myBookingsError);
  assert.equal(page.data.myBookingsLoading, false);
  page.viewMyBookingDetail(event);
  assert.ok(!page.data.bookingDetailVisible);
  await page.endMyBooking(event);
  await page.cancelMyBooking(event);
  assert.equal(requests.length, 1);
  await load({ status: 'forbidden' });
  expectMessage(feedback.incompleteTitle, feedback.forbidden);
  assert.equal(page.data.myBookings.length, 0);
  await load({ status: 'success', bookings: [] });
  assert.equal(page.data.myBookingsLoaded, true);
  assert.equal(page.data.myBookingsError, '');
  await load({ status: 'success', bookings: [{ id: 'b1', status: 'pending', canCancel: false, canEnd: false }] });
  page.viewMyBookingDetail(event);
  assert.equal(page.data.bookingDetail.id, 'b1');
  await page.cancelMyBooking(event);
  await page.endMyBooking(event);
  assert.equal(requests.length, 4);
  await load({ status: 'success', bookings: [] });
  assert.equal(page.data.bookingDetail, null);
  assert.equal(page.data.bookingDetailVisible, false);
});
