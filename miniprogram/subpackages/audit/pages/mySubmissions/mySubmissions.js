const appToast = require('../../../../utils/appToast');
const localeCopy = require('../../package-resources/locales/zh-CN/generated/subpackages/audit/pages/mySubmissions/mySubmissions');
const { callFunction, getErrorText, showShortToast, formatAuditTime } = require('../../../../utils/api');
const orgSession = require('../../../../utils/orgSession');
const authContext = require('../../../../utils/authContext');
const workContextView = require('../../utils/workContextView');

const { navigateToTrustedRoute, reLaunchTrustedRoute } = require('../../../../utils/trustedNavigation');

const { getNavigationBarMetrics } = require('../../../../utils/navigationBarMetrics');

Page({
  // 顶栏高度：顶栏自绘后 100vh 是整屏高度，横竖屏切换要重算页面容器的补偿高度。
  applyNavigationBarMetrics() {
    this.setData({ navTopPx: getNavigationBarMetrics().totalHeight });
  },

  onResize() {
    this.applyNavigationBarMetrics();
  },

  onLoad() {
    this.applyNavigationBarMetrics();
    this.refreshActiveWorkContext();
  },
  data: {
    navigationTitle: localeCopy.navigationTitle,
    navTopPx: 0,
    localeCopy,
    submissions: [],
    hasUnread: false,
    loadingMore: false,
    statusFilter: '',
    statusFilterIndex: 0,
    loading: false,
    loadError: '',
    activeWorkContext: null,
    hasActiveAssignment: false,
    statusOptions: [localeCopy.copy_31d4595959, localeCopy.copy_f6afc42806, localeCopy.copy_57b008f8c7, localeCopy.copy_0dc99cac16, localeCopy.copy_5d5af942c5, localeCopy.copy_2220286f1c, localeCopy.copy_282e15e226],
    statusValues: ['', 'draft', 'pending', 'in_progress', 'rejected', 'approved', 'withdrawn']
  },

  onShow() {
    this._visible = true;
    const organizationState = orgSession.consume(this);
    if (!organizationState.snapshot.token) return reLaunchTrustedRoute('/subpackages/main/pages/login/login');
    if (organizationState.changed) {
      orgSession.invalidateRequests(this);
      this.setData({ submissions: [], hasUnread: false, statusFilter: '', statusFilterIndex: 0, loading: false, loadError: '' });
    }
    this.refreshActiveWorkContext();
    if (!this.data.hasActiveAssignment) {
      this.setData({ submissions: [], hasUnread: false, loading: false, loadError: '' });
      return;
    }
    this.loadData();
  },

  onHide() {
    this._visible = false;
    this.cancelListLoad();
    orgSession.invalidateRequests(this);
    this.setData({ loading: false });
  },

  onUnload() {
    this.onHide();
  },

  cancelListLoad() {
    if (this._listTimer) clearTimeout(this._listTimer);
    this._listTimer = null;
    if (this._cancelListWait) this._cancelListWait();
    this._cancelListWait = null;
  },

  refreshActiveWorkContext() {
    const snapshot = orgSession.getSnapshot();
    const current = workContextView.normalizeCurrentWorkContext(
      authContext.getWorkContexts(),
      authContext.getSelection(),
      authContext.getRuntimeProfile(snapshot.role) || {}
    );
    this.setData({ activeWorkContext: current, hasActiveAssignment: current.hasAssignment });
  },

  onSystemTimezoneChanged() {
    if (this._visible === false) return;
    this.setData({ submissions: this.data.submissions.map(item => Object.assign({}, item, {
      createdAtText: formatAuditTime(item.createdAt, item.createdAtReviewStatus)
    })) });
  },

  onReachBottom() {
    if (this._visible && this.data.hasActiveAssignment && this._nextOffset && !this.data.loading && !this.data.loadError) return this.loadData(true);
  },

  retryList() {
    if (!this.data.loading) return this.loadData(!!this._nextOffset);
  },

  async loadData(more) {
    this.cancelListLoad();
    const offset = more === true ? this._nextOffset : 0;
    const limit = 50;
    this._nextOffset = offset;
    const request = orgSession.beginRequest(this, 'mySubmissions');
    this._listRequest = request;
    this.setData({ loading: true, loadingMore: !!offset, loadError: '' });
    let changes = {};
    try {
      const deadline = new Promise((resolve, reject) => {
        this._cancelListWait = () => reject({ silent: true });
        this._listTimer = setTimeout(() => reject(new Error(localeCopy.loadFailed)), 20000);
      });
      const res = await Promise.race([callFunction({
        name: 'listMySubmissions',
        data: { status: this.data.statusFilter, limit, offset }
      }), deadline]);
      if (orgSession.isRequestCurrent(this, request)) {
        if (!res || res.status !== 'success' || !Array.isArray(res.submissions)) throw res;
        const submissions = res.submissions.map(item => Object.assign({}, item, {
          createdAtText: formatAuditTime(item.createdAt, item.createdAtReviewStatus)
        }));
        this._nextOffset = submissions.length === limit ? offset + limit : 0;
        if (offset) {
          const known = new Set(this.data.submissions.map(item => item.id));
          let index = this.data.submissions.length;
          for (const item of submissions) {
            if (!known.has(item.id)) changes['submissions[' + index++ + ']'] = item;
          }
        } else {
          changes.submissions = submissions;
        }
        changes.hasUnread = (!!offset && this.data.hasUnread) || submissions.some(item => item.isUnread);
      }
    } catch (e) {
      if (this._visible !== false && orgSession.isRequestCurrent(this, request) && !(e && e.silent)) {
        const loadError = getErrorText(e, localeCopy.loadFailed) || localeCopy.loadFailed;
        const denied = workContextView.isContextFailure(e) || (e && e.statusCode === 403);
        if (denied) this._nextOffset = 0;
        changes = denied ? { loadError, submissions: [], hasUnread: false } : { loadError };
        showShortToast(loadError);
      }
    } finally {
      // 会话变化使响应失效时也要结束本请求的转圈，不能解除更新请求的加载状态。
      if (this._listRequest === request) {
        this.cancelListLoad();
        this._listRequest = null;
        if (this._visible !== false) this.setData(Object.assign(changes, { loading: false, loadingMore: false }));
      }
    }
  },

  onStatusFilterChange(e) {
    const idx = parseInt(e.detail.value);
    this.setData({ statusFilter: this.data.statusValues[idx] || '', statusFilterIndex: idx, submissions: [], hasUnread: false });
    this.loadData();
  },

  viewDetail(e) {
    const id = e.currentTarget.dataset.id;
    navigateToTrustedRoute(`/subpackages/audit/pages/submissionDetail/submissionDetail?id=${id}`);
  },

  goCreate() {
    if (!this.data.hasActiveAssignment) {
      appToast.showModal({
        title: localeCopy.noAssignmentTitle,
        content: localeCopy.noAssignmentActionDescription,
        confirmText: localeCopy.switchWorkContext,
        cancelText: localeCopy.cancel,
        success(result) {
          if (result.confirm) navigateToTrustedRoute('/subpackages/org/pages/identitySwitch/identitySwitch');
        }
      });
      return;
    }
    navigateToTrustedRoute('/subpackages/audit/pages/submissionDetail/submissionDetail?action=create');
  },

  async markAllRead() {
    if (this._visible === false || !this.data.hasActiveAssignment || !this.data.hasUnread || this.data.loadError || this.data.loading) return;
    if (this._markingRead && orgSession.isRequestCurrent(this, this._markingRead)) return;
    const request = orgSession.beginRequest(this, 'markAllSubmissionsRead');
    const current = () => this._visible !== false && orgSession.isRequestCurrent(this, request);
    this._markingRead = request;
    appToast.showLoading({ title: localeCopy.copy_00a471585c });
    try {
      const res = await callFunction({ name: 'markAllSubmissionsRead', data: {} });
      if (!current()) return;
      if (!res || res.status !== 'success') throw res;
      await this.loadData();
    } catch (e) {
      if (current()) showShortToast(getErrorText(e, localeCopy.copy_0531ed9e78));
    } finally {
      if (this._markingRead === request) this._markingRead = null;
      if (current()) appToast.hideLoading();
    }
  }
});
