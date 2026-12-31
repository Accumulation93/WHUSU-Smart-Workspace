const localeCopy = require('../../package-resources/locales/zh-CN/generated/subpackages/venue/pages/venueApprovalHistoryDetail/venueApprovalHistoryDetail');
const { callFunction, getErrorText, showShortToast } = require('../../../../utils/api');
const feedback = require('../../../../locales/zh-CN/requestFeedback');
const orgSession = require('../../../../utils/orgSession');
const { prepareVenueBookingDetail, watchBookingStatuses } = require('../../utils/venueBookingDetail');

const { getNavigationBarMetrics } = require('../../../../utils/navigationBarMetrics');

// 仅此历史详情接口先校验审批关系，再按当前流程筛选快照。其他入口可能携带并行路线，不能按步骤号补配。
function historyProgress(progress) {
  if (!progress || !Array.isArray(progress.snapshots) || !progress.snapshots.length) return progress;
  const snapshots = progress.snapshots;
  const flowId = progress.flowId;
  const total = Number(progress.totalSteps);
  const empty = () => Object.assign({}, progress, { snapshots: [] });
  if (typeof flowId !== 'string' || !flowId.trim() || (progress.currentFlowId && progress.currentFlowId !== flowId)
    || !Number.isSafeInteger(total) || total <= 0) return empty();
  const tagged = snapshots.some(item => item && (item.flowId || item.flow_id));
  const seen = new Set();
  const selected = [];
  for (const item of snapshots) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return empty();
    if (tagged && (item.flowId || item.flow_id) !== flowId) continue;
    if (item.flowId && item.flow_id && item.flowId !== item.flow_id) return empty();
    const raw = item.stepIndex != null ? item.stepIndex : item.step_index;
    const index = Number(raw);
    if ((typeof raw !== 'number' && typeof raw !== 'string') || String(index) !== String(raw)
      || !Number.isSafeInteger(index) || index < 0 || index >= total || seen.has(index)
      || (item.step_index != null && String(item.step_index) !== String(index))) return empty();
    seen.add(index);
    selected.push(Object.assign({}, item, { flowId, stepIndex: index }));
  }
  return Object.assign({}, progress, { snapshots: selected });
}

Page({
  behaviors: [require('../../../../utils/operationEvents').use('loadDetail onLoad')],
  // 顶栏高度：顶栏自绘后 100vh 是整屏高度，横竖屏切换要重算页面容器的补偿高度。
  applyNavigationBarMetrics() {
    this.setData({ navTopPx: getNavigationBarMetrics().totalHeight });
  },

  onResize() {
    this.applyNavigationBarMetrics();
  },

  data: {
    navigationTitle: localeCopy.navigationTitle,
    navTopPx: 0,
    localeCopy,
    bookingId: '',
    detail: null,
    loading: false,
    errorText: ''
  },

  onLoad(options) {
    this.applyNavigationBarMetrics();
    this.setData({ bookingId: String((options && options.id) || '').trim() });
  },

  onHide() {
    if (this._stopBookingStatusClock) this._stopBookingStatusClock();
    orgSession.invalidateRequests(this);
  },
  onUnload() { this.onHide(); },

  onShow() {
    const organizationState = orgSession.consume(this);
    if (organizationState.changed) {
      orgSession.invalidateRequests(this);
      this.setData({ detail: null, errorText: '' });
    }
    this.loadDetail();
  },

  async loadDetail() {
    if (this._stopBookingStatusClock) this._stopBookingStatusClock();
    if (!this.data.bookingId) {
      this.setData({ loading: false, detail: null, errorText: feedback.resourceUnavailable });
      showShortToast(feedback.resourceUnavailable);
      return;
    }
    const request = orgSession.beginRequest(this, 'venueApprovalHistoryDetail');
    this.setData({ loading: true, errorText: '' });
    try {
      const res = await callFunction({
        name: 'getVenueApprovalHistoryDetail',
        data: { id: this.data.bookingId }
      });
      if (!orgSession.isRequestCurrent(this, request)) return;
      if (!res || res.status !== 'success' || !res.detail || res.detail.id !== this.data.bookingId) {
        const message = res && res.status === 'not_found'
          ? feedback.resourceUnavailable
          : getErrorText(res, localeCopy.copy_6425d55335);
        this.setData({ detail: null, errorText: message });
        showShortToast(message);
        return;
      }

      watchBookingStatuses(this, [this._prepareDetail(res.detail)], () => orgSession.isRequestCurrent(this, request),
        ([detail]) => this.setData({ detail }));
    } catch (error) {
      if (orgSession.isRequestCurrent(this, request)) {
        const message = getErrorText(error, localeCopy.copy_6425d55335);
        this.setData({ detail: null, errorText: message });
        showShortToast(message);
      }
    } finally {
      if (orgSession.isRequestCurrent(this, request)) this.setData({ loading: false });
    }
  },

  _prepareDetail(raw) {
    const detail = prepareVenueBookingDetail(Object.assign({}, raw, {
      approvalProgress: historyProgress(raw.approvalProgress)
    }));
    detail._myActionLabel = detail.myActionLabel || (detail.myAction === 'rejected' ? localeCopy.copy_5d5af942c5 : localeCopy.copy_ce171a2581);
    detail._myHandledText = detail.myAction === 'rejected' ? localeCopy.copy_0d62e31a58 : localeCopy.copy_8ef0c52229;
    return detail;
  }
});
