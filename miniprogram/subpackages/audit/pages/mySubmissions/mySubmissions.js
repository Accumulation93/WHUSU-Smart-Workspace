const appToast = require('../../../../utils/appToast');
const localeCopy = require('../../package-resources/locales/zh-CN/generated/subpackages/audit/pages/mySubmissions/mySubmissions');
const { callFunction, getErrorText, showShortToast, formatAuditTime } = require('../../../../utils/api');
const orgSession = require('../../../../utils/orgSession');
const authContext = require('../../../../utils/authContext');
const eventBus = require('../../../../utils/eventBus');
const workContextView = require('../../utils/workContextView');

const { navigateToTrustedRoute, reLaunchTrustedRoute } = require('../../../../utils/trustedNavigation');

const { getNavigationBarMetrics } = require('../../../../utils/navigationBarMetrics');

function confirmsRow(item, read) {
  return item.isUnread && read && item.id === read.id && item.status === read.status
    && item.currentStepIndex === read.currentStepIndex && item.updatedAt === read.updatedAt;
}

Page({
  behaviors: [require('../../../../utils/operationEvents').use('goCreate loadData markAllRead onLoad onReachBottom retryList viewDetail')],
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
    const restore = !organizationState.changed && this._detailReturn;
    this._detailReturn = null;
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
    if (!this._readListener) this._readListener = this.onSubmissionRead.bind(this);
    eventBus.on('audit:submissionRead', this._readListener);
    return this.loadData(false, restore);
  },

  onSubmissionRead(read) {
    if (!this._visible || !this.data.hasActiveAssignment || !orgSession.isCurrent(this._activeOrgSnapshot)) return;
    // 列表查询可能比回执更早开始、更晚返回。只合并本次在途读取，今后刷新仍以服务端为准。
    if (this._listRequest) this._listRequest.reads.set(read.id, read);
    const rows = this.data.submissions;
    const index = rows.findIndex(item => confirmsRow(item, read));
    if (index < 0) return;
    this.setData({
      ['submissions[' + index + '].isUnread']: false,
      hasUnread: rows.some((row, i) => i !== index && row.isUnread)
    });
  },

  onHide() {
    this._visible = false;
    if (this._readListener) eventBus.off('audit:submissionRead', this._readListener);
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
    if (!this.data.loading) return this.loadData(!!this._nextOffset, this._retryReturn);
  },

  async loadData(more, restore) {
    this.cancelListLoad();
    this._retryReturn = null;
    const offset = more === true ? this._nextOffset : 0;
    const status = this.data.statusFilter;
    const pageSize = 50;
    this._nextOffset = offset;
    const request = orgSession.beginRequest(this, 'mySubmissions');
    request.reads = new Map();
    this._listRequest = request;
    const start = { loading: true, loadingMore: !!offset, loadError: '' };
    if (restore) Object.assign(start, { submissions: [], hasUnread: false });
    this.setData(start);
    let changes = {};
    try {
      const deadline = new Promise((resolve, reject) => {
        this._cancelListWait = () => reject({ silent: true });
        this._listTimer = setTimeout(() => reject(new Error(localeCopy.loadFailed)), 20000);
      });
      // 按状态翻页时多看下一条。若前面的申请已办结，原偏移会跳过仍在审核的申请。
      // 详情返回只保留原页数和定位信息，连同前面的页一起重新读取。
      const end = restore ? Math.ceil(restore.count / pageSize) * pageSize : offset + pageSize;
      const peek = status || restore;
      let append = !!offset;
      let cursor = offset;
      let expected = append && status && this._nextSubmissionId;
      const rows = [];
      while (cursor < end) {
        const take = Math.min(99, end - cursor); // 接口最多返回 100 条，预留一条核对下页。
        const res = await Promise.race([callFunction({
          name: 'listMySubmissions',
          data: { status, limit: peek ? take + 1 : take, offset: cursor }
        }), deadline]);
        if (!orgSession.isRequestCurrent(this, request)) return;
        if (!res || res.status !== 'success' || !Array.isArray(res.submissions)) throw res;
        const batch = res.submissions;
        if (expected && (!batch[0] || batch[0].id !== expected)) {
          // 只重读一次，连续变化时保留原页和重试入口，不把两个时点的结果拼起来。
          if (!append) throw new Error(localeCopy.loadFailed);
          append = false;
          expected = '';
          cursor = 0;
          continue;
        }
        rows.push(...batch.slice(0, take));
        expected = batch[take] && batch[take].id;
        cursor += take;
        if (!expected) break;
      }
      const submissions = rows.map(item => Object.assign({}, item, {
        isUnread: confirmsRow(item, request.reads.get(item.id)) ? false : item.isUnread,
        createdAtText: formatAuditTime(item.createdAt, item.createdAtReviewStatus)
      }));
      this._nextSubmissionId = expected;
      this._nextOffset = (peek ? expected : submissions.length === pageSize) ? cursor : 0;
      if (append) {
        const known = new Set(this.data.submissions.map(item => item.id));
        let index = this.data.submissions.length;
        for (const item of submissions) {
          if (!known.has(item.id)) changes['submissions[' + index++ + ']'] = item;
        }
      } else {
        changes.submissions = submissions;
      }
      changes.hasUnread = (append && this.data.hasUnread) || submissions.some(item => item.isUnread);
    } catch (e) {
      if (this._visible !== false && orgSession.isRequestCurrent(this, request) && !(e && e.silent)) {
        const loadError = getErrorText(e, localeCopy.loadFailed) || localeCopy.loadFailed;
        const denied = workContextView.isContextFailure(e) || (e && e.statusCode === 403);
        if (denied) this._nextOffset = 0;
        else if (restore) this._retryReturn = restore;
        changes = denied ? { loadError, submissions: [], hasUnread: false } : { loadError };
        showShortToast(loadError);
      }
    } finally {
      // 会话变化使响应失效时也要结束本请求的转圈，不能解除更新请求的加载状态。
      if (this._listRequest === request) {
        this.cancelListLoad();
        this._listRequest = null;
        if (this._visible !== false) this.setData(Object.assign(changes, { loading: false, loadingMore: false }), () => {
          if (!restore || !orgSession.isRequestCurrent(this, request) || !changes.submissions || !changes.submissions.length) return;
          const found = changes.submissions.findIndex(item => item.id === restore.id);
          const index = found >= 0 ? found : Math.min(restore.index, changes.submissions.length - 1);
          wx.pageScrollTo({ selector: '#my-submission-' + index, offsetTop: -this.data.navTopPx, duration: 0 });
        });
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
    const index = this.data.submissions.findIndex(item => item.id === id);
    const count = this.data.submissions.length;
    navigateToTrustedRoute(`/subpackages/audit/pages/submissionDetail/submissionDetail?id=${id}`, {
      success: () => { if (index >= 0) this._detailReturn = { id, index, count }; }
    });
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
