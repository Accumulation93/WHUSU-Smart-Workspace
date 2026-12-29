const assert = require('assert');
const Module = require('module');
const path = require('path');

const ROOT = path.resolve(__dirname, '../..');
const changedText = require('../../shared/locales/zh-CN/approvalDirect').directApproveChanged;

function loadVenuePage(relativePath, responseFor) {
  const calls = [];
  const events = [];
  let pageDefinition = null;
  const originalLoad = Module._load;
  const originalPage = global.Page;
  const originalComponent = global.Component;
  const originalBehavior = global.Behavior;

  const apiStub = {
    async callFunction(options) {
      calls.push(options);
      if (responseFor) return responseFor(options);
      if (options.name === 'approveVenueBookingStep') {
        return {
          status: 'success',
          approvalProgress: { currentStep: 1, totalSteps: 2, isApproved: false }
        };
      }
      return { status: 'success' };
    },
    getErrorText(error, fallback) {
      return fallback || String(error && error.message || '');
    },
    showShortToast(payload) { events.push({ name: 'message', payload }); }
  };

  Module._load = function(request, parent, isMain) {
    if (request.endsWith('/appToast')) return global.wx;
    if (request.endsWith('/actionFeedback')) return reason => events.push({ name: 'issue', payload: reason });
    if (request.endsWith('/utils/api')) return apiStub;
    if (request.endsWith('/utils/flowTimeline')) {
      return { buildFlowTimeline: function() { return []; } };
    }
    if (request.endsWith('/utils/eventBus')) {
      return {
        emit(name, payload) { events.push({ name, payload }); },
        on() {},
        off() {}
      };
    }
    if (request.endsWith('/utils/orgSession')) {
      return {
        beginRequest() { return {}; },
        isRequestCurrent() { return true; },
        consume() { return { changed: false }; },
        invalidateRequests() {}
      };
    }
    if (request.endsWith('/utils/adminPermissions')) return {};
    if (request.endsWith('/utils/venueRuleDisplay')) {
      return { buildBookingRuleDisplayList: function() { return []; } };
    }
    if (request.endsWith('/utils/trustedNavigation')) {
      return { navigateToTrustedRoute() {} };
    }
    if (request.endsWith('/utils/venueBookingDetail')) {
      return {
        computeDisplayStatus(item) { return item && item.status || ''; },
        prepareVenueBookingDetail(item) { return item || {}; }
      };
    }
    if (request.endsWith('/utils/dateTime')) {
      return {
        getSystemDate() { return '2026-08-30'; },
        getSystemMinuteOfDay() { return 0; },
        getSystemWeekStart() { return '2026-08-24'; },
        addDateDays(value) { return value; },
        formatSystemClock() { return '20:00'; },
        systemDateTimeToTimestamp() { return Date.now() + 3600000; }
      };
    }
    if (request.endsWith('/utils/workContextPresentation')) {
      return {
        decoratePendingBooking(item) { return item || {}; },
        decorateApproverCandidates(items) { return items || []; },
        activeUserHasAssignment() { return true; },
        showWorkContextModal() {}
      };
    }
    return originalLoad.call(this, request, parent, isMain);
  };

  global.Page = function(definition) {
    const methods = {}, data = {};
    const collect = item => { for (const behavior of item.behaviors || []) collect(behavior); Object.assign(methods, item.methods || {}); Object.assign(data, item.data || {}); };
    collect(definition);
    pageDefinition = Object.assign(methods, definition, { data });
  };
  global.Behavior = definition => definition;
  global.Component = function(definition) {
    pageDefinition = Object.assign({ data: definition.data }, definition.methods);
  };

  const absolutePath = path.resolve(ROOT, relativePath);
  delete require.cache[require.resolve(absolutePath)];
  if (relativePath.endsWith('/venueManage.js')) delete require.cache[require.resolve(path.join(path.dirname(absolutePath), 'venueManagementBehavior.js'))];
  try {
    require(absolutePath);
  } finally {
    Module._load = originalLoad;
    global.Page = originalPage;
    global.Component = originalComponent;
    global.Behavior = originalBehavior;
  }

  assert.ok(pageDefinition, relativePath + ' 必须注册页面或组件');
  return { pageDefinition, calls, events };
}

function createPageContext(definition, data, overrides) {
  const context = Object.assign({}, definition, overrides || {});
  context.data = Object.assign({}, definition.data || {}, data || {});
  context.setData = function(patch) {
    Object.assign(context.data, patch || {});
  };
  return context;
}

async function assertPendingPageRoute(pagePath, methodName, target, action, expectedEndpoint) {
  const loaded = loadVenuePage(pagePath);
  const context = createPageContext(loaded.pageDefinition, {
    pending: [target],
    approvalTarget: target,
    approvalAction: action,
    approvalComment: '测试意见',
    approvalSubmitting: false,
    loaded: true,
    pendingLoaded: true,
    nextApproverAssignmentIds: ['selected-assignment'],
    lastPendingCount: 1,
    lastPendingSignature: ''
  }, {
    _isPageVisible: true,
    _guardApprovalContext() { return true; },
    _scheduleApprovalSync() {},
    _formatTime() { return '20:00'; }
  });

  await context[methodName]();

  const approvalCalls = loaded.calls.filter(function(call) { return call.name === expectedEndpoint; });
  assert.strictEqual(approvalCalls.length, 1, pagePath + ' 应只提交一次审批请求');
  assert.strictEqual(approvalCalls[0].name, expectedEndpoint, pagePath + ' 应按记录类型选择接口');
  assert.strictEqual(approvalCalls[0].data.id, target.id);
  assert.deepEqual(approvalCalls[0].data.nextApproverAssignmentIds || [], action === 'approve' ? ['selected-assignment'] : []);
  assert.strictEqual(approvalCalls[0].data.expectedStepIndex, expectedEndpoint.endsWith('Step') ? target.approvalCurrentStep : undefined);
  if (expectedEndpoint.endsWith('Step')) assert.equal(approvalCalls[0].data.flowId, target.currentFlowId || target.approvalFlowId);
  assert.ok(loaded.calls.some(function(call) { return call.name === 'listPendingVenueApprovals'; }),
    pagePath + ' 审批成功后必须重新读取权威待办');
  assert.strictEqual(context.data.approvalSubmitting, false, pagePath + ' 完成后必须复位提交状态');
}

async function assertManagePageRoute(target, action, expectedEndpoint) {
  const loaded = loadVenuePage('miniprogram/subpackages/venue/pages/venueManage/venueManage.js');
  const context = createPageContext(loaded.pageDefinition, {
    bookings: [target],
    approvalPopupVisible: true,
    approvalPopupId: target.id,
    approvalPopupAction: action,
    approvalPopupComment: '测试意见',
    approvalPopupTarget: target,
    loading: false,
    scheduleVisible: false
  }, {
    loadBookingsData() {},
    loadVenueTimetable() {}
  });

  await context.submitApprovalAction();

  assert.strictEqual(loaded.calls.length, 1, '管理端应只提交一次审批请求');
  assert.strictEqual(loaded.calls[0].name, expectedEndpoint, '管理端应按记录类型选择接口');
  assert.strictEqual(loaded.calls[0].data.id, target.id);
  if (expectedEndpoint.endsWith('Step')) {
    assert.equal(loaded.calls[0].data.expectedStepIndex, target.approvalProgress.currentStep);
    assert.equal(loaded.calls[0].data.flowId, target.approvalProgress.flowId);
  }
  assert.strictEqual(context.data.loading, false, '管理端完成后必须复位 loading');
}

async function assertStaleApproval(pagePath, target, loadMethod) {
  const management = !loadMethod;
  for (const result of [
    { status: 'success', bookingStatus: 'cancelled', idempotent: true },
    { status: 'invalid_state', code: 'venue_approval_changed', bookingStatus: 'pending' }
  ]) {
    const loaded = loadVenuePage(pagePath, async ({ name }) => name === 'listPendingVenueApprovals'
      ? { status: 'success', pending: [] } : result);
    const context = createPageContext(loaded.pageDefinition, {
      approvalVisible: true, approvalTarget: target, approvalAction: 'approve', pending: [target],
      pendingLoaded: true, loaded: true, approvalPopupVisible: true, approvalPopupId: target.id,
      approvalPopupTarget: target, approvalPopupAction: 'approve', bookings: [target]
    }, { _isPageVisible: true, _guardApprovalContext() { return true; }, _formatTime() { return '20:00'; },
      loadBookingsData(label) { assert.equal(label, undefined); this.reloaded = true; } });
    if (management) await context.submitApprovalAction();
    else await context.submitApproval();
    assert.equal(loaded.calls.filter(item => item.name === 'approveVenueBookingStep').length, 1);
    assert.equal(context.data[management ? 'approvalPopupVisible' : 'approvalVisible'], false);
    assert(management ? context.reloaded : loaded.calls.some(item => item.name === 'listPendingVenueApprovals'));
    assert.deepEqual(loaded.events, [{ name: 'message', payload: changedText }], '旧窗不可提示审批成功或通知操作完成');
  }
  if (management) return;
  for (const pending of [[], [{ ...target, approvalCurrentStep: 1 }], [{ ...target, currentFlowId: 'another-flow' }]]) {
    const loaded = loadVenuePage(pagePath, async () => ({ status: 'success', pending }));
    const context = createPageContext(loaded.pageDefinition, {
      approvalVisible: true, approvalTarget: target, approvalAction: 'reject', pending: [target],
      pendingLoaded: true, loaded: true, nextApproverPickerVisible: true
    }, { _isPageVisible: true, _guardApprovalContext() { return true; }, _formatTime() { return '20:00'; } });
    await context[loadMethod]();
    assert.equal(context.data.approvalVisible, false);
    assert.equal(context.data.nextApproverPickerVisible, false);
    await context.submitApproval();
    assert.deepEqual(loaded.calls.map(item => item.name), ['listPendingVenueApprovals']);
    assert.deepEqual(loaded.events, [{ name: 'message', payload: changedText }]);
  }
}

async function assertPendingReadFailure(pagePath, loadMethod, failedKey, loadedKey) {
  let fails = true;
  const loaded = loadVenuePage(pagePath, async () => {
    if (fails) throw new Error('network unavailable');
    return { status: 'success', pending: [] };
  });
  const target = { id: 'existing-booking' };
  const context = createPageContext(loaded.pageDefinition, {
    pending: [target], approvalTarget: target, approvalAction: 'approve',
    [loadedKey]: true
  }, { _isPageVisible: true, _guardApprovalContext() { return true; }, _formatTime() { return '20:00'; } });
  await context[loadMethod]();
  assert.strictEqual(context.data[failedKey], true);
  assert.deepStrictEqual(context.data.pending, [target], '读取失败不得删除已读事项');
  const callsBefore = loaded.calls.length;
  await context.submitApproval();
  assert.strictEqual(loaded.calls.length, callsBefore, '读取失败后不可用旧事项提交审批');
  fails = false;
  await context[loadMethod]();
  assert.strictEqual(context.data[failedKey], false);
  assert.strictEqual(context.data[loadedKey], true);
  assert.deepStrictEqual(context.data.pending, [], '只有读取成功为空才清空事项');
}

async function assertIndependentFlowDrafts() {
  const loaded = loadVenuePage('miniprogram/subpackages/venue/pages/venueManage/venueManage.js');
  const context = createPageContext(loaded.pageDefinition, {
    rulesVenueId: 'venue-1',
    bookingRules: [],
    approvalFlows: [
      { id: 'flow-1', name: '流程一', steps: [{ name: '一审', rules: [] }] },
      { id: 'flow-2', name: '流程二', steps: [{ name: '二审', rules: [] }, { name: '三审', rules: [] }] }
    ],
    bookingWindow: null
  }, {
    _scheduleRuleEditorViewportSync() {},
    loadFlowReferenceData() {},
    loadOpenRules() {},
    loadActivityRules() {},
    loadApprovalFlow() {},
    loadBookingRules() {}
  });

  context.addApprovalFlow();
  assert.strictEqual(context.data.selectedFlowId, '', '新增流程必须使用空 ID 草稿');
  assert.deepStrictEqual(context.data.ruleForm._flowSteps, [], '新增流程不得继承已有步骤');
  assert.strictEqual(context.data.allowUserSelectFlow, false);
  assert.strictEqual(context.data.allowDesignateFirstFlow, false);
  assert.strictEqual(context.data.allowDesignateNextFlow, false);

  context.openApprovalFlowStepEditor({ currentTarget: { dataset: { id: 'flow-2' } } });
  assert.strictEqual(context.data.selectedFlowId, 'flow-2', '编辑必须携带当前卡片真实 flowId');
  assert.strictEqual(context.data.ruleForm._flowSteps.length, 2, '编辑不同流程不得串用第一条流程步骤');

  await context.saveRule();
  const saveCall = loaded.calls.find(function(call) { return call.name === 'saveVenueApprovalWholeFlow'; });
  assert.ok(saveCall, '流程编辑必须使用整流原子保存接口');
  assert.strictEqual(saveCall.data.flowId, 'flow-2', '保存时必须精确提交当前编辑流程 ID');
}

async function assertFieldLimitedFlowsAndPublicSchedulingCandidates() {
  const loaded = loadVenuePage('miniprogram/subpackages/venue/pages/venueManage/venueManage.js', async ({ name }) => {
    if (name === 'listVenues') return { status: 'success', venues: [], configurationVenues: [{ id: 'config-room', name: 'Config room' }] };
    if (name === 'listVenuesForBooking') return { status: 'success', venues: [{ id: 'public-room', name: 'Public room', description: 'Public metadata' }] };
    if (name === 'listVenueApprovalFlows') return { status: 'success', flows: [{ id: 'limited', name: 'Visible flow' }] };
    return { status: 'success' };
  });
  const context = createPageContext(loaded.pageDefinition, { authorizationEnforced: true,
    actionCapabilities: { 'venue.bookings.createApproved': true, 'venue.approvals.read': true, 'venue.approvals.update': true },
    rulesVenueId: 'config-room' }, { async loadVenueTimetable() {} });
  await context.loadVenues();
  assert.deepStrictEqual(context.data.additionalVenues, [
    { id: 'config-room', name: 'Config room', configuration: true },
    { id: 'public-room', name: 'Public room', schedule: true }
  ]);
  await context.openVenueSchedule({ currentTarget: { dataset: { id: 'public-room' } } });
  assert.equal(context.data.scheduleVenueName, 'Public room');
  await context.loadApprovalFlow();
  assert.equal(context.data.approvalFlows[0].readableSteps, false);
  assert.equal(context.data.approvalFlows[0].completeMetadata, false);
  context.openApprovalFlowStepEditor({ currentTarget: { dataset: { id: 'limited' } } });
  assert.equal(context.data.ruleEditorVisible, false);
}

async function run() {
  const originalWx = global.wx;
  global.wx = {
    setNavigationBarTitle() {},
    getStorageSync() { return ''; },
    stopPullDownRefresh() {},
    showLoading() {},
    hideLoading() {}
  };

  try {
    const flatFlow = {
      id: 'flow-flat',
      approvalFlowId: 'flow-1',
      approvalCurrentStep: 0,
      approvalTotalSteps: 2
    };
    const flatLegacy = {
      id: 'legacy-flat',
      approvalFlowId: '',
      approvalCurrentStep: null,
      approvalTotalSteps: 0
    };
    const flatWithoutStepMarker = {
      id: 'legacy-flat-with-summary',
      approvalFlowId: 'flow-without-step',
      approvalCurrentStep: null,
      approvalTotalSteps: 2,
      flowSummary: [{ active: true }]
    };
    const nestedFlow = {
      id: 'flow-nested',
      approvalProgress: { flowId: 'flow-2', currentStep: 0, totalSteps: 2 }
    };
    const nestedLegacy = { id: 'legacy-nested', approvalProgress: null };
    const nestedWithoutFlowMarker = {
      id: 'legacy-nested-with-total',
      approvalProgress: { flowId: '', currentStep: 0, totalSteps: 2 }
    };

    const pendingPages = [
      ['miniprogram/subpackages/venue/components/pendingApprovals/pendingApprovals.js', 'submitApproval'],
      ['miniprogram/subpackages/venue/pages/venueBooking/venueBooking.js', 'submitApproval']
    ];
    for (const [pagePath, methodName] of pendingPages) {
      await assertPendingPageRoute(pagePath, methodName, flatFlow, 'approve', 'approveVenueBookingStep');
      await assertPendingPageRoute(pagePath, methodName, flatFlow, 'reject', 'rejectVenueBookingStep');
      await assertPendingPageRoute(pagePath, methodName, flatLegacy, 'approve', 'approveVenueBooking');
      await assertPendingPageRoute(pagePath, methodName, flatLegacy, 'reject', 'rejectVenueBooking');
      await assertPendingPageRoute(pagePath, methodName, flatWithoutStepMarker, 'approve', 'approveVenueBooking');
    }

    await assertManagePageRoute(nestedFlow, 'approve', 'approveVenueBookingStep');
    await assertManagePageRoute(nestedFlow, 'reject', 'rejectVenueBookingStep');
    await assertManagePageRoute(nestedLegacy, 'approve', 'approveVenueBooking');
    await assertManagePageRoute(nestedLegacy, 'reject', 'rejectVenueBooking');
    await assertManagePageRoute(nestedWithoutFlowMarker, 'approve', 'approveVenueBooking');
    await assertStaleApproval(pendingPages[0][0], flatFlow, 'loadData');
    await assertStaleApproval(pendingPages[1][0], flatFlow, 'loadPendingData');
    await assertStaleApproval('miniprogram/subpackages/venue/pages/venueManage/venueManage.js', nestedFlow);
    await assertIndependentFlowDrafts();
    await assertFieldLimitedFlowsAndPublicSchedulingCandidates();
    await assertPendingReadFailure('miniprogram/subpackages/venue/components/pendingApprovals/pendingApprovals.js', 'loadData', 'loadFailed', 'loaded');
    await assertPendingReadFailure('miniprogram/subpackages/venue/pages/venueBooking/venueBooking.js', 'loadPendingData', 'pendingLoadFailed', 'pendingLoaded');

    console.log('场地历史非流程与流程审批分流测试通过');
  } finally {
    global.wx = originalWx;
  }
}

run().catch(function(error) {
  console.error(error);
  process.exitCode = 1;
});
