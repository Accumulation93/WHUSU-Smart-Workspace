const feedbackCopy = require('../../../../locales/zh-CN/requestFeedback');
const localeCopy = require('../../package-resources/locales/zh-CN/generated/subpackages/audit/pages/myApprovalHistory/myApprovalHistory');
const { callFunction, getErrorText, showShortToast, formatAuditTime } = require('../../../../utils/api');
const orgSession = require('../../../../utils/orgSession');
const workContextView = require('../../utils/workContextView');
const { roleTags } = require('../../package-resources/components/personnel-picker/personnelPickerModel');

const { navigateToTrustedRoute, reLaunchTrustedRoute } = require('../../../../utils/trustedNavigation');

const { getNavigationBarMetrics } = require('../../../../utils/navigationBarMetrics');

// 只使用审批当时的岗位。无法用原字段无损还原的旧记录继续整句展示。
function historicalTags(step, view) {
  const snapshot = step.operatorContextSnapshot;
  if (!snapshot || typeof snapshot !== 'object' || !view.assignmentId || step.operatorAssignmentId !== view.assignmentId
    || (step.operatorPersonId && snapshot.personId && step.operatorPersonId !== snapshot.personId)) return [];
  const fields = [view.identityCategory, view.department, view.workGroup];
  if (fields.some(value => !value || value.trim() !== value) || fields.join(' · ') !== snapshot.assignmentLabel) return [];
  const tags = roleTags({ identityCategoryName: view.identityCategory, departmentName: view.department, workGroupName: view.workGroup });
  if (!tags.some(tag => tag.kind === 'workGroup' && tag.text === view.workGroup)) return [];
  return [{ kind: 'identity', text: localeCopy.processedWithAssignment(view.identityCategory) },
    ...tags.filter(tag => tag.kind !== 'identity')];
}

function historicalAssignments(steps) {
  const unique = new Map();
  let missing = false;
  for (const step of steps) {
    const view = workContextView.normalizeSnapshot(step.operatorContextSnapshot);
    if (!view.assignmentLabel) {
      if (!view.isAdministrativeContext) missing = true;
      continue;
    }
    const text = localeCopy.processedWithAssignment(view.assignmentLabel);
    const tags = historicalTags(step, view);
    const key = tags.length ? JSON.stringify(tags.map(tag => tag.text)) : text;
    if (!unique.has(key)) unique.set(key, { key: unique.size, text, tags });
  }
  return { handledAssignments: Array.from(unique.values()), hasLegacyAssignmentSnapshot: !unique.size && missing };
}

Page({
  behaviors: [require('../../../../utils/operationEvents').use('loadData onLoad onReachBottom retryList viewDetail')],
  // 顶栏高度：顶栏自绘后 100vh 是整屏高度，横竖屏切换要重算页面容器的补偿高度。
  applyNavigationBarMetrics() {
    this.setData({ navTopPx: getNavigationBarMetrics().totalHeight });
  },

  onResize() {
    this.applyNavigationBarMetrics();
  },

  onLoad() {
    this.applyNavigationBarMetrics();
  },
  data: {
    navigationTitle: localeCopy.navigationTitle,
    navTopPx: 0,
    localeCopy,
    items: [],
    loadingMore: false,
    loadError: '',
    retryText: feedbackCopy.retryAction,
    loading: false
  },

  onShow() {
    this._visible = true;
    const organizationState = orgSession.consume(this);
    if (!organizationState.snapshot.token) return reLaunchTrustedRoute('/subpackages/main/pages/login/login');
    if (organizationState.changed) {
      orgSession.invalidateRequests(this);
      this.setData({ items: [], loading: false, loadError: '' });
    }
    this.loadData();
  },

  onHide() {
    this._visible = false;
    orgSession.invalidateRequests(this);
    if (this.data.loading) this.setData({ loading: false });
  },

  onUnload() {
    orgSession.invalidateRequests(this);
  },

  onReachBottom() {
    if (this._visible && this._nextOffset && !this.data.loading && !this.data.loadError) return this.loadData(true);
  },

  retryList() {
    if (!this.data.loading) return this.loadData(!!this._nextOffset);
  },

  async loadData(more) {
    const request = orgSession.beginRequest(this, 'approvalHistory');
    const offset = more === true ? this._nextOffset : 0;
    const limit = 100;
    this._nextOffset = offset;
    this.setData({ loading: true, loadingMore: !!offset, loadError: '' });
    let changes = {};
    try {
      const res = await callFunction({
        name: 'listMyApprovalHistory',
        data: { limit, offset }
      });
      if (!orgSession.isRequestCurrent(this, request)) return;
      if (res && res.status === 'success' && Array.isArray(res.items)) {
        const items = res.items.map(function(item) {
          return Object.assign({}, item, historicalAssignments(item.mySteps || []), {
            createdAtText: formatAuditTime(item.createdAt, item.createdAtReviewStatus),
            updatedAtText: formatAuditTime(item.updatedAt, item.updatedAtReviewStatus),
            myLastActionAtText: formatAuditTime(item.myLastActionAt, item.myLastActionAtReviewStatus)
          });
        });
        this._nextOffset = items.length === limit ? offset + limit : 0;
        if (offset) {
          const known = new Set(this.data.items.map(item => item.id));
          let index = this.data.items.length;
          for (const item of items) {
            if (!known.has(item.id)) changes['items[' + index++ + ']'] = item;
          }
        } else {
          changes.items = items;
        }
      } else {
        throw res;
      }
    } catch (e) {
      if (!orgSession.isRequestCurrent(this, request)) return;
      const loadError = getErrorText(e, feedbackCopy.readFailed) || feedbackCopy.readFailed;
      const denied = workContextView.isContextFailure(e) || (e && e.statusCode === 403);
      if (denied) this._nextOffset = 0;
      changes = denied || !offset ? { items: [], loadError } : { loadError };
      showShortToast(loadError);
    } finally {
      if (orgSession.isRequestCurrent(this, request)) this.setData(Object.assign(changes, { loading: false, loadingMore: false }));
    }
  },

  viewDetail(e) {
    const id = e.currentTarget.dataset.id;
    navigateToTrustedRoute(`/subpackages/audit/pages/submissionDetail/submissionDetail?id=${id}`);
  },

});
