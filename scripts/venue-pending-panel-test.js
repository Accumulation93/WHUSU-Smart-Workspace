'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { createRequire } = require('module');
const root = path.resolve(__dirname, '..');
const filename = path.join(root, 'miniprogram/subpackages/venue/components/pendingApprovals/pendingApprovals.js');
const nativeRequire = createRequire(filename);
const deferred = () => {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
};

async function verifyPendingAccess() {
  const { getErrorText, createResultError } = require('../miniprogram/utils/api');
  const feedback = require('../miniprogram/locales/zh-CN/requestFeedback');
  const calls = [], replies = [], notices = [], requests = [];
  const sessionModule = { exports: {} };
  const sessionFile = nativeRequire.resolve('../../../../utils/orgSession');
  vm.runInNewContext(fs.readFileSync(sessionFile, 'utf8'), {
    module: sessionModule, require: createRequire(sessionFile), wx: { getStorageSync: () => '' }
  }, { filename: sessionFile });
  const session = sessionModule.exports;
  const bus = nativeRequire('../../../../utils/eventBus');
  const changes = [];
  const changed = data => changes.push(data);
  bus.on('venue:changed', changed);

  const report = [];
  let bookingPage;
  for (const [file, load, detail, failure] of [
    [path.join(root, 'miniprogram/subpackages/venue/pages/venueBooking/venueBooking.js'), 'loadPendingData', 'viewApprovalDetail', 'pendingLoadFailed'],
    [filename, 'loadData', 'viewDetail', 'loadFailed']
  ]) {
    const localRequire = createRequire(file);
    let host;
    vm.runInNewContext(fs.readFileSync(file, 'utf8'), {
      Component(value) { host = { ...value.methods, data: value.data, _attached: true, triggerEvent() {} }; },
      Page(value) { host = value; },
      require(request) {
        if (request.endsWith('/utils/api')) return {
          getErrorText, createResultError, showShortToast(message) { notices.push(message); },
          async callFunction(options) {
            calls.push(options.name);
            requests.push(options);
            const value = replies.shift();
            if (value instanceof Error) throw value;
            return value;
          }
        };
        if (request.endsWith('/utils/orgSession')) return session;
        if (request.endsWith('/utils/dialogFocus') || request.endsWith('/utils/dialogKeyboard')) return {};
        return localRequire(request);
      }
    }, { filename: file });
    host._isPageVisible = true;
    host.setData = patch => Object.assign(host.data, patch);
    host.data.activeTab = 'approvals';
    const success = { status: 'success', pending: [{ id: 'b1', status: 'pending', canProcessInCurrentContext: true,
      currentFlowId: 'f1', approvalFlowId: 'f1', approvalTotalSteps: 2, approvalCurrentStep: 0,
      flowSummary: [{ flowId: 'f1', stepIndex: 0, totalSteps: 2, allowDesignateNext: true }] }] };
    const event = { currentTarget: { dataset: { id: 'b1' } } };
    const row = { load };
    replies.push(success, new Error('offline'));
    await host[load]();
    await host[load]();
    row.retained = host.data.pending.length;
    host.openApprove(event);
    row.networkBlocked = !host.data.approvalVisible;
    host.closeApproval();

    replies.push(success, { status: 'forbidden' });
    await host[load]();
    await host[load]();
    host[detail](event);
    row.manualRows = host.data.pending.length;
    row.detailVisible = host.data.approvalVisible;
    host.closeApproval();

    const late = deferred();
    replies.push(success, late.promise, Object.assign(new Error('denied'), { statusCode: 403 }));
    await host[load]();
    host.openApprove(event);
    const opening = host.openNextApproverPicker();
    await host.checkForUpdates();
    late.resolve({ status: 'success', candidates: [{ assignmentId: 'late' }] });
    await opening;
    row.pollBlocked = host.data[failure];
    row.pollRows = host.data.pending.length;
    row.approvalVisible = host.data.approvalVisible;
    row.pickerVisible = host.data.nextApproverPickerVisible;
    row.reason = host.data.pendingErrorText;
    const before = calls.length;
    if (host.data[failure]) await host.submitApproval();
    assert.equal(calls.length, before);
    const oldPoll = deferred();
    replies.push(oldPoll.promise, success);
    const polling = host.checkForUpdates();
    await host[load]();
    oldPoll.resolve({ status: 'forbidden' });
    await polling;
    row.recovered = !host.data[failure] && host.data.pending.length === 1;
    report.push(row);
    host._boundVenueChanged = host._onVenueChanged.bind(host);
    bus.on('venue:changed', host._boundVenueChanged);
    const other = { ...success.pending[0], id: 'b2' };
    const otherEvent = { currentTarget: { dataset: { id: other.id } } };
    const readOnly = { ...success.pending[0], canProcessInCurrentContext: false, currentStepName: '复核' };
    const two = { status: 'success', pending: [readOnly, other] };
    const remaining = { status: 'success', pending: [other] };
    host[detail](event);
    replies.push(two);
    const pollStart = calls.length;
    await host.checkForUpdates();
    assert.equal(calls.length, pollStart + 1, '轮询已读到整份待办，不再二次读取');
    assert.equal(host.data.pending.length, 2);
    assert.equal(host.data.approvalTarget.currentStepName, '复核', '跨岗位可只读查看当前进度');
    replies.push({ status: 'success', pending: [{ ...readOnly, title: '新标题' }, other] });
    await host.checkForUpdates();
    assert.equal(host.data.approvalTarget.title, '新标题', '只读详情展示同一步骤下更新的内容');
    replies.push(remaining);
    await host.checkForUpdates();
    assert.equal(calls.length, pollStart + 3);
    assert.equal(host.data.approvalVisible, false, '撤回后不保留过期详情');
    assert.equal(host.data.approvalTarget, null);

    host.openApprove(otherEvent);
    replies.push(new Error('offline'));
    await host.openNextApproverPicker();
    assert.equal(host.data.nextApproverLoading, false, '请求失败后可重新选择');
    assert.equal(host.data.nextApproverPickerVisible, false);
    const read = deferred();
    replies.push(read.promise);
    const start = calls.length;
    const picker = host.openNextApproverPicker();
    await host.openNextApproverPicker();
    await host.submitApproval();
    assert.deepEqual(calls.slice(start), ['listVenueApproverCandidates']);
    read.resolve({ status: 'success', candidates: [{ assignmentId: 'a1', name: '候选人' }] });
    await picker;
    assert.equal(host.data.nextApproverPickerVisible, true);
    await host.submitApproval();
    assert.equal(calls.length, start + 1, '选择器未确认时不提交');
    host.confirmNextApprovers({ detail: { keys: ['a1'], items: host.data.nextApproverCandidates } });
    host.onApprovalCommentInput({ detail: { value: '原意见' } });
    if (bookingPage) {
      bookingPage.setData({ activeTab: 'management', canSubmitVenueBooking: true, pendingApprovalCount: 7 });
      bookingPage._boundVenueChanged = bookingPage._onVenueChanged.bind(bookingPage);
      bus.on('venue:changed', bookingPage._boundVenueChanged);
    }
    const write = deferred();
    replies.push(write.promise, success);
    const completed = host.submitApproval();
    host.closeApproval();
    host.openReject(event);
    host[detail](otherEvent);
    host.onApprovalCommentInput({ detail: { value: '迟到输入' } });
    await host.submitApproval();
    assert.equal(host.data.approvalTarget.id, other.id);
    assert.equal(host.data.approvalAction, 'approve');
    assert.equal(host.data.approvalComment, '原意见');
    assert.deepEqual(requests.at(-1).data, {
      id: other.id, flowId: 'f1', expectedStepIndex: 0, comment: '原意见', nextApproverAssignmentIds: ['a1']
    });
    const changeStart = changes.length;
    write.resolve({ status: 'success', processedStepCount: 1, bookingStatus: 'approved' });
    await completed;
    assert.deepEqual(calls.slice(start), ['listVenueApproverCandidates', 'approveVenueBookingStep', 'listPendingVenueApprovals']);
    assert.equal(host.data.pending[0].id, 'b1');
    assert.equal(host.data.approvalVisible, false);
    assert.equal(changes.length, changeStart + 1);
    if (bookingPage) {
      assert.equal(bookingPage.data.pendingApprovalCount, 1, '管理页和宿主角标共用审批成功后的待办结果');
      bus.off('venue:changed', bookingPage._boundVenueChanged);
    }
    replies.push(remaining);
    bus.emit('venue:changed', { reason: 'approve', bookingId: other.id });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(host.data.pending[0].id, other.id, '其他页面同一申请的通知仍然生效');

    const hidden = deferred();
    replies.push(hidden.promise);
    host.openApprove(otherEvent);
    const old = host.submitApproval();
    if (host.onHide) host.onHide();
    else host._suspend();
    const hiddenState = [calls.length, notices.length, changes.length, JSON.stringify(host.data)];
    hidden.resolve({ status: 'success', bookingStatus: 'approved' });
    await old;
    assert.deepEqual([calls.length, notices.length, changes.length, JSON.stringify(host.data)], hiddenState,
      '离页后回执不提示、不刷新、不改数据');
    assert.equal(host.data.approvalSubmitting, false);
    assert.equal(host.data.approvalVisible, false);
    host._isPageVisible = true;
    replies.push(success);
    await host[load]();
    host.openReject(event);
    host.onApprovalCommentInput({ detail: { value: '新意见' } });
    assert.equal(host.data.approvalComment, '新意见');
    const lateError = deferred();
    replies.push(lateError.promise);
    const previous = host.submitApproval();
    if (host.onHide) host.onHide();
    else host._suspend();
    host._isPageVisible = true;
    replies.push(remaining);
    await host[load]();
    host.openReject(otherEvent);
    host.onApprovalCommentInput({ detail: { value: '另一单' } });
    const beforeError = notices.length;
    lateError.resolve({ status: 'invalid_state', code: 'venue_approval_changed' });
    await previous;
    assert.equal(notices.length, beforeError);
    assert.equal(host.data.approvalTarget.id, other.id);
    assert.equal(host.data.approvalComment, '另一单');
    const duringWrite = deferred();
    replies.push(duringWrite.promise, { status: 'invalid_state', code: 'venue_approval_changed' }, success);
    const oldRead = host.checkForUpdates();
    await host.submitApproval();
    duringWrite.resolve(remaining);
    await oldRead;
    assert.equal(host.data.pending[0].id, 'b1', '提交前的轮询不得覆盖提交后的回读');
    assert.equal(host.data.approvalSubmitting, false);
    if (host.onHide) bookingPage = host;
  }
  bus.off('venue:changed', changed);
  for (const row of report) {
    assert.equal(row.retained, 1);
    assert.ok(row.networkBlocked);
    assert.equal(row.manualRows, 0);
    assert.equal(row.detailVisible, false);
    assert.ok(row.pollBlocked);
    assert.equal(row.pollRows, 0);
    assert.equal(row.approvalVisible, false);
    assert.equal(row.pickerVisible, false);
    assert.equal(row.reason, feedback.forbidden);
    assert.ok(row.recovered);
  }
}

function harness() {
  let definition;
  const calls = [], timers = new Set(), listeners = new Set(), events = [], replies = [];
  let scope = 1;
  const session = {
    consume() { return { changed: false }; },
    beginRequest(host, channel) {
      host.sequence = host.sequence || {};
      host.sequence[channel] = (host.sequence[channel] || 0) + 1;
      return { scope, channel, sequence: host.sequence[channel], generation: host.generation || 0 };
    },
    isRequestCurrent(host, request) {
      return request.scope === scope && request.generation === (host.generation || 0)
        && request.sequence === host.sequence[request.channel];
    },
    invalidateRequests(host) { host.generation = (host.generation || 0) + 1; }
  };
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), {
    Component(value) { definition = value; },
    setInterval(fn) { timers.add(fn); return fn; }, clearInterval(fn) { timers.delete(fn); },
    setTimeout, clearTimeout,
    require(request) {
      if (request.endsWith('/utils/api')) return {
        callFunction(options) { calls.push(options); return replies.length ? replies.shift() : Promise.resolve({ status: 'success', pending: [] }); },
        getErrorText(error) { return error.message; }, showShortToast() {}
      };
      if (request.endsWith('/utils/orgSession')) return session;
      if (request.endsWith('/utils/eventBus')) return {
        on(name, callback) { listeners.add(callback); }, off(name, callback) { listeners.delete(callback); },
        emit(name) { events.push(name); }
      };
      if (request.endsWith('/utils/dateTime')) return { formatSystemClock() { return '12:00'; } };
      if (request.endsWith('/utils/workContextPresentation')) return {
        decoratePendingBooking(value) { return value; }, decorateApproverCandidates(value) { return value; }, showWorkContextModal() {}
      };
      if (request.endsWith('/utils/trustedNavigation')) return { navigateToTrustedRoute() {} };
      return nativeRequire(request);
    }
  }, { filename });
  const host = Object.assign({}, definition.methods, {
    data: Object.assign(JSON.parse(JSON.stringify(definition.data)), { active: true }),
    triggerEvent(name, detail) { events.push({ name, detail }); },
    setData(patch) {
      Object.assign(this.data, patch);
      if ('approvalVisible' in patch || 'nextApproverPickerVisible' in patch) {
        definition.observers['approvalVisible,nextApproverPickerVisible'].call(this, this.data.approvalVisible, this.data.nextApproverPickerVisible);
      }
    }
  });
  return { host, definition, calls, timers, listeners, events, replies, changeScope() { scope++; } };
}

async function verifyApprovalHistory() {
  const feedback = require('../miniprogram/locales/zh-CN/requestFeedback');
  const { getErrorText } = require('../miniprogram/utils/api');
  const replies = [], calls = [], routes = [], notices = [];
  function openPage(name) {
    const file = path.join(root, 'miniprogram/subpackages/venue/pages', name, name + '.js');
    const localRequire = createRequire(file);
    let page;
    const session = {
      consume() { return { changed: false }; },
      beginRequest(owner) { return owner.version = (owner.version || 0) + 1; },
      isRequestCurrent(owner, version) { return owner.version === version; },
      invalidateRequests(owner) { owner.version = (owner.version || 0) + 1; }
    };
    vm.runInNewContext(fs.readFileSync(file, 'utf8'), {
      Page(value) { page = value; },
      require(request) {
        if (request.endsWith('/utils/api')) return {
          getErrorText, showShortToast(message) { notices.push(message); },
          async callFunction(options) {
            calls.push(options);
            const result = replies.shift();
            if (result instanceof Error) throw result;
            return result;
          }
        };
        if (request.endsWith('/utils/orgSession')) return session;
        if (request.endsWith('/utils/navigationBarMetrics')) return { getNavigationBarMetrics: () => ({ totalHeight: 64 }) };
        if (request.endsWith('/utils/trustedNavigation')) return { navigateToTrustedRoute(url) { routes.push(url); } };
        return localRequire(request);
      }
    }, { filename: file });
    page.setData = patch => Object.assign(page.data, patch);
    return page;
  }

  const history = openPage('venueApprovalHistory');
  const event = { currentTarget: { dataset: { id: 'b1' } } };
  const success = { status: 'success', history: [{ id: 'b1', status: 'approved' }] };
  replies.push(success, { status: 'forbidden' }, new Error('offline'), { status: 'success' }, { status: 'success', history: [] });
  await history.loadData();
  history.viewDetail(event);
  assert.equal(routes.length, 1);
  assert.ok(routes[0].endsWith('/venueApprovalHistoryDetail?id=b1'));
  await history.loadData();
  assert.equal(history.data.errorText, feedback.forbidden);
  assert.equal(history.data.history.length, 0);
  history.viewDetail(event);
  assert.equal(routes.length, 1, '刷新被拒后旧卡片不得再打开详情');
  for (let index = 0; index < 2; index++) {
    await history.loadData();
    assert.equal(history.data.historyLoaded, false);
    assert.ok(history.data.errorText && history.data.retryAction);
  }
  await history.loadData();
  assert.equal(history.data.historyLoaded, true);
  assert.equal(history.data.history.length, 0);
  assert.equal(history.data.errorText, '');
  const late = deferred();
  replies.push(late.promise);
  const pending = history.loadData();
  history.onHide();
  late.resolve(success);
  await pending;
  assert.equal(history.data.history.length, 0);

  const detail = openPage('venueApprovalHistoryDetail');
  const before = calls.length;
  detail.onLoad({});
  detail.onShow();
  assert.equal(detail.data.errorText, feedback.resourceUnavailable);
  assert.equal(calls.length, before);
  detail.onLoad({ id: 'b1' });
  const comment = 'W'.repeat(260);
  replies.push({ status: 'forbidden' }, { status: 'success', detail: {
    id: 'b1', status: 'pending', myAction: 'approved', approvalProgress: {
      flowId: 'f1', currentStep: 1, totalSteps: 2, snapshots: [{ flowId: 'f1', stepIndex: 0, comment }]
    }
  } });
  await detail.loadDetail();
  assert.equal(detail.data.detail, null);
  assert.equal(notices.at(-1), feedback.forbidden);
  await detail.loadDetail();
  assert.equal(calls.at(-1).data.id, 'b1');
  assert.equal(detail.data.errorText, '');
  const steps = detail.data.detail._flowTimeline;
  assert.deepEqual(steps.map(item => item.state), ['done', 'active']);
  assert.equal(steps[0].comment, comment);
}

async function run() {
  await verifyApprovalHistory();
  await verifyPendingAccess();
  const h = harness();
  const delayed = deferred();
  h.replies.push(delayed.promise);
  h.definition.lifetimes.attached.call(h.host);
  h.definition.pageLifetimes.show.call(h.host);
  assert.equal(h.calls.length, 1, '首次挂载及页面显示不得重复加载');
  assert.equal(h.timers.size, 1);
  h.definition.pageLifetimes.hide.call(h.host);
  delayed.resolve({ status: 'success', pending: [{ id: 'late' }] });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(h.host.data.pending.length, 0, '隐藏后迟到列表不得回填');
  assert.equal(h.timers.size, 0);
  assert.equal(h.listeners.size, 0);
  h.definition.pageLifetimes.show.call(h.host);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(h.calls.length, 2, '返回时读取权威目录');
  const candidate = deferred();
  h.replies.push(candidate.promise);
  h.host.setData({ approvalVisible: true, approvalTarget: { id: 'b1', currentFlowId: 'f1' }, approvalAction: 'approve', canDesignateNext: true });
  const opening = h.host.openNextApproverPicker();
  h.host.closeApproval();
  candidate.resolve({ status: 'success', candidates: [{ assignmentId: 'a1' }] });
  await opening;
  assert.equal(h.host.data.nextApproverPickerVisible, false, '关闭详情后候选请求不能重新打开弹窗');
  assert.equal(h.events.filter(e => e.name === 'dialogchange').at(-1).detail.visible, false);

  const write = deferred();
  h.replies.push(write.promise);
  h.host.setData({ approvalVisible: true, approvalTarget: { id: 'b1', canProcessInCurrentContext: true,
    approvalFlowId: 'f1', approvalCurrentStep: 0, currentFlowId: 'f1' }, approvalAction: 'approve', approvalComment: '同意' });
  const submitting = h.host.submitApproval();
  await h.host.submitApproval();
  h.host.closeApproval();
  assert.equal(h.calls.filter(c => c.name === 'approveVenueBookingStep').length, 1, '双击只能提交一次');
  assert.equal(h.host.data.approvalVisible, true, '写入期间不能关闭确认窗口');
  h.definition.pageLifetimes.hide.call(h.host);
  write.resolve({ status: 'success' });
  await submitting;
  assert.equal(h.host.data.approvalVisible, false);
  assert.equal(h.host.data.pending.length, 0);
  assert.equal(h.events.includes('approval:done'), false, '隐藏后的写响应不得操作已离开的界面');
  h.definition.lifetimes.detached.call(h.host);
  assert.equal(h.timers.size, 0);
  assert.equal(h.listeners.size, 0);

  const manageSource = fs.readFileSync(path.join(root, 'miniprogram/subpackages/venue/pages/venueManage/venueManage.js'), 'utf8');
  let page;
  page = require('./lib/loadVenueManagementPage')({ require(request) {
    if (request.endsWith('/dialogKeyboard')) return { dialogKeyboardBehavior: {} };
    return {};
  } });
  const context = { data: { visibleTabs: [{ key: 'pending' }] }, setData(patch) { Object.assign(this.data, patch); } };
  page.switchTab.call(context, { currentTarget: { dataset: { tab: 'pending' } } });
  assert.equal(context.data.activeTab, 'pending', '管理端待办必须留在当前页签');
  page.switchTab.call(context, { currentTarget: { dataset: { tab: 'purposes' } } });
  assert.equal(context.data.activeTab, 'pending', '无授权页签不能进入');
  console.log('场地待办验证通过，覆盖普通页与管理面板的轮询、宿主角标、撤回详情、候选加载重试、重复提交、隐藏和迟到回执。');
}
run().catch(error => { console.error(error); process.exitCode = 1; });
