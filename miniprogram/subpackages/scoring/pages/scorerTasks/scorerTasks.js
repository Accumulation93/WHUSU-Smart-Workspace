const { pageKeyboardBehavior } = require('../../../../utils/pageKeyboard');
const appToast = require('../../../../utils/appToast');
const showActionIssue = require('../../package-resources/utils/actionFeedback');
const workGroupScope = require('../../package-resources/utils/workGroupScope');
const localeCopy = require('../../package-resources/locales/zh-CN/generated/subpackages/scoring/pages/scorerTasks/scorerTasks');
const { format: localeFormat } = require('../../package-resources/locales/runtime');
const { callFunction, showShortToast, getErrorText } = require('../../../../utils/api');
const { saveAndShareFile } = require('../../package-resources/utils/tableFile');
const orgSession = require('../../../../utils/orgSession');
const { getNavigationBarMetrics } = require('../../../../utils/navigationBarMetrics');
const scoringExtension = require('../../package-resources/locales/zh-CN/scoringExtension');
const resultFeedbackCopy = require('../../package-resources/locales/zh-CN/scoreDashboard');

function buildOptions(values = []) {
  return [localeCopy.copy_31d4595959, ...values.filter(Boolean)];
}

const all = localeCopy.copy_31d4595959;

function emptyFilterOptions() {
  return { departments: [all], identities: [all], workGroups: [{ label: all, departmentName: '' }] };
}

function resetTaskSelection(page) {
  page._taskWorkGroups = [];
  return {
    filterOptions: emptyFilterOptions(), workGroupIndex: 0, keyword: '',
    filters: { department: all, identity: all, workGroup: all },
    stats: { totalPendingScorers: 0 }, scorerRows: [], pendingPopupList: []
  };
}

function requestFilters(data, keyword) {
  const selected = data.filterOptions.workGroups[data.workGroupIndex];
  return { ...data.filters, department: data.filters.department === all && selected.departmentName || data.filters.department, keyword };
}

function cancelKeywordSearch(page) {
  if (page._keywordTimer == null) return;
  clearTimeout(page._keywordTimer);
  page._keywordTimer = null;
}

function exportQuery(page) {
  const query = page._taskQuery;
  const { tasksReady, activityId, activityLoading, activityBusy } = page.data;
  return tasksReady && !activityLoading && !activityBusy && query && query.activityId === activityId
    && orgSession.isCurrent(query.snapshot) ? query : null;
}

function reportReadFailure(error) {
  if (error && error.statusCode === 409 && error.status === 'results_changed') {
    appToast.showModal({ content: resultFeedbackCopy.resultChanged(), showCancel: false });
    return;
  }
  const denied = error && (error.status === 'forbidden' || error.statusCode === 403);
  showActionIssue(denied ? 'forbidden' : 'read');
}

// 人员任务接口只在人员目录中计算待评对象。对象活动复用考核结果的任务授权和完成情况。
function objectTaskBatch(result, activityId, keyword) {
  if (result.status !== 'success') return result;
  if (!result.activity || result.activity.id !== activityId || result.activity.targetKind !== 'object'
    || !Array.isArray(result.scorerCompletionRows) || result.partial || (result.pagination && result.pagination.hasMore)) throw new Error();
  const query = keyword.toLowerCase();
  const scorers = result.scorerCompletionRows.filter(row => row.pendingCount > 0
    && (!query || [row.scorerName, row.department, row.identity, row.workGroup].join(' ').toLowerCase().includes(query)));
  return {
    status: 'success', activityName: result.activity.name, scorers,
    stats: { totalPendingScorers: scorers.length },
    filterOptions: {
      departments: Array.from(new Set(scorers.map(row => row.department))).sort(),
      identities: Array.from(new Set(scorers.map(row => row.identity))).sort()
    }
  };
}

function readPendingTargets(result, activityId, targetKind) {
  if (result.status !== 'success') throw result;
  const rows = result.scorerTargetRows;
  if (!result.activity || result.activity.id !== activityId || result.activity.targetKind !== targetKind
    || result.partial || (result.pagination && result.pagination.hasMore) || !Array.isArray(rows) || !rows.length) throw new Error();
  const pending = [];
  for (const item of rows) {
    if (item.status === 'submitted' || item.status === 'inactive') continue;
    if (item.status !== 'pending' || item.targetKind !== targetKind || !item.targetId || !item.targetName) throw new Error();
    pending.push(targetKind === 'object'
      ? { id: item.targetId, name: item.targetName, groupName: item.targetGroupName || '' }
      : { name: item.targetName, targetAssignmentId: item.targetId, department: item.targetDepartment,
        identity: item.targetIdentity, workGroup: item.targetWorkGroup });
  }
  return pending;
}

function formatActivityName(name) {
  return String(name || '').trim();
}

function toNumber(value, fallback = 0) {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function clampNumber(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

const participantTags = require('../participantTags');

// ── Progress bar colour: 0–100 HSL lookup (red → orange → yellow → green, always bright) ──
function getProgressColor(ratePercent) {
  const t = clampNumber(toNumber(ratePercent, 0), 0, 100) / 100;

  // Hue: 0° red → 30° orange → 55° golden-yellow → 140° green
  let hue;
  if (t < 0.35)       hue = (t / 0.35) * 30;
  else if (t < 0.65)  hue = 30 + ((t - 0.35) / 0.30) * 25;
  else                hue = 55 + ((t - 0.65) / 0.35) * 85;

  // Saturation: high throughout (80–95%), peaking in the middle
  const sat = 85 + Math.sin(t * Math.PI) * 10;

  // Lightness: bright range (48–58%), peaking at golden-yellow
  const light = 50 + Math.sin(t * Math.PI) * 8;

  return `hsl(${Math.round(hue)}, ${Math.round(sat)}%, ${Math.round(light)}%)`;
}

function buildProgressFillStyle(ratePercent) {
  const percent = clampNumber(toNumber(ratePercent, 0), 0, 100);
  const color = getProgressColor(percent);
  return `width: ${percent}%; background: linear-gradient(90deg, rgba(255,255,255,0.30), ${color});`;
}

function normalizeScorerRows(rows = []) {
  return rows.map((row) => {
    const expected = Math.max(0, Math.floor(toNumber(row.expectedCount, 0)));
    const submitted = Math.max(0, Math.floor(toNumber(row.submittedCount, 0)));
    const safeSubmitted = expected ? Math.min(expected, submitted) : submitted;
    const percent = expected
      ? clampNumber((safeSubmitted / expected) * 100, 0, 100)
      : 100;

    return {
      ...row,
      assignmentId: row.assignmentId || '',
      roleTags: participantTags(row, localeCopy),
      expectedCount: expected,
      submittedCount: safeSubmitted,
      progressText: `${safeSubmitted}/${expected}`,
      progressPercentText: `${Math.round(percent)}%`,
      progressFillStyle: buildProgressFillStyle(percent)
    };
  });
}

Page({
  behaviors: [require('../../../../utils/operationEvents').use('closePendingPopup exportCurrentViewUnified loadActivities loadData onKeywordConfirm onLoad openPendingPopup'), pageKeyboardBehavior],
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
    scoringExtension,
    activities: [],
    activityLoading: false,
    activityError: '',
    targetKind: 'person',
    activityBusy: false,
    activityId: '',
    activityName: '',
    loading: false,
    tasksReady: false,
    keyword: '',
    filterOptions: emptyFilterOptions(),
    workGroupIndex: 0,
    filters: {
      department: localeCopy.copy_31d4595959,
      identity: localeCopy.copy_31d4595959,
      workGroup: localeCopy.copy_31d4595959
    },
    stats: {
      totalPendingScorers: 0
    },
    scorerRows: [],
    pendingPopupVisible: false,
    pendingPopupTitle: '',
    pendingPopupLoading: false,
    pendingPopupList: [],
    exportLoadingMap: {}
  },

  onLoad(options) {
    this.applyNavigationBarMetrics();
    const activityId = decodeURIComponent(options.activityId || '');
    const activityName = formatActivityName(decodeURIComponent(options.activityName || ''));
    this.setData({
      activityId,
      activityName
    });
    this.loadActivities();
  },

  async loadActivities() {
    cancelKeywordSearch(this);
    orgSession.beginRequest(this, 'scorerTasks');
    const request = orgSession.beginRequest(this, 'taskActivities');
    this.setData({ activityLoading: true, activityError: '', loading: false, tasksReady: false });
    try {
      const result = await this.callCloud('listAccessibleScoreActivities', { purpose: 'tasks' });
      if (!orgSession.isRequestCurrent(this, request)) return;
      if (result.status !== 'success' || !Array.isArray(result.list)) throw new Error();
      const selected = this.data.activityId ? result.list.find(item => item.id === this.data.activityId) : result.list.find(item => item.isCurrent) || result.list[0];
      const targetKind = selected && selected.targetKind || 'person';
      const changed = !selected || this.data.activityId !== selected.id || this.data.targetKind !== targetKind;
      this.setData({
        ...(changed ? resetTaskSelection(this) : { scorerRows: [] }),
        activities: result.list, activityId: selected ? selected.id : '', activityName: selected ? selected.name : '',
        targetKind, activityError: !selected && this.data.activityId ? scoringExtension.activityUnavailable : ''
      });
      if (selected) await this.loadData();
    } catch (_) {
      if (orgSession.isRequestCurrent(this, request)) this.setData({
        ...resetTaskSelection(this), activities: [], activityId: '', activityName: '',
        targetKind: 'person', activityError: scoringExtension.activityLoadFailed
      });
    } finally {
      if (orgSession.isRequestCurrent(this, request)) this.setData({ activityLoading: false });
    }
  },

  onActivityChange(e) {
    if (this.data.activityLoading || this.data.loading || this.data.activityBusy || this.data.pendingPopupVisible) return;
    const selected = this.data.activities.find(item => item.id === e.detail.activityId);
    if (!selected || selected.id === this.data.activityId) return;
    orgSession.invalidateRequests(this);
    this.setData({ ...resetTaskSelection(this), activityId: selected.id,
      activityName: selected.name, targetKind: selected.targetKind || 'person', activityError: '' });
    this.loadData();
  },

  onShow() {
    const organizationState = orgSession.consume(this);
    if (!organizationState.changed) {
      const resume = this._resumeTasks;
      this._resumeTasks = '';
      if (resume === 'activities') this.loadActivities();
      else if (resume === 'list') this.loadData();
      return;
    }
    orgSession.invalidateRequests(this);
    showShortToast(localeCopy.copy_7f63d5ff75);
    wx.navigateBack({
      fail: () => wx.reLaunch({ url: '/subpackages/main/pages/portal/portal' })
    });
  },

  onHide() {
    cancelKeywordSearch(this);
    this._resumeTasks = this.data.activityLoading ? 'activities' : this.data.loading ? 'list' : '';
    orgSession.invalidateRequests(this);
    this.setData({ loading: false, activityLoading: false, pendingPopupVisible: false,
      pendingPopupLoading: false, pendingPopupList: [], pendingPopupTitle: '', activityBusy: false, exportLoadingMap: {} });
  },

  onUnload() {
    cancelKeywordSearch(this);
    orgSession.invalidateRequests(this);
  },

  callCloud(name, data = {}) {
    return callFunction({ name, data });
  },

  setExportLoading(key, value) {
    const next = Object.assign({}, this.data.exportLoadingMap, { [key]: value });
    this.setData({
      activityBusy: Object.values(next).some(Boolean),
      exportLoadingMap: {
        ...this.data.exportLoadingMap,
        [key]: value
      }
    });
  },

  async loadData(search) {
    cancelKeywordSearch(this);
    if (!this.data.activityId) {
      appToast.showToast({
        title: localeCopy.copy_c0d3210812,
        icon: 'none'
      });
      return;
    }
  
    const request = orgSession.beginRequest(this, 'scorerTasks');
    const activityId = this.data.activityId;
    const keyword = typeof search === 'string' ? search : this.data.keyword;
    const filters = requestFilters(this.data, keyword);
    const unfiltered = filters.department === all && filters.identity === all && filters.workGroup === all && !filters.keyword;
  
    this.setData({
      keyword,
      loading: true,
      tasksReady: false,
      scorerRows: []
    });
  
    try {
      let offset = 0;
      let hasMore = true;
      let requestCount = 0;
      const maxRequests = 100;
      const mergedRows = [];
      let latestResult = null;
  
      while (hasMore && requestCount < maxRequests) {
        const result = this.data.targetKind === 'object'
          ? objectTaskBatch(await this.callCloud('getScoreResults', { activityId, dataType: 'completion', filters }), activityId, filters.keyword)
          : await this.callCloud('getScorerTaskStatus', { activityId, offset, filters });
  
        if (!orgSession.isRequestCurrent(this, request)) {
          return;
        }
  
        if (result.status !== 'success') throw result;
        if (result.partial || !Array.isArray(result.scorers)) throw new Error();
  
        latestResult = result;
  
        const batchRows = result.scorers;
        mergedRows.push(...batchRows);
  
        hasMore = !!(result.pagination && result.pagination.hasMore);
  
        const nextOffset = result.pagination ? Number(result.pagination.nextOffset || 0) : 0;
  
        if (hasMore && (!batchRows.length || nextOffset !== mergedRows.length)) throw new Error();
        offset = nextOffset;
  
        requestCount += 1;
  
      }
      const total = latestResult.pagination && latestResult.pagination.total;
      if (hasMore || (total != null && Number(total) !== mergedRows.length)) throw new Error();
      const patch = {
        tasksReady: true,
        loading: false,
        activityName: formatActivityName(latestResult.activityName) || this.data.activityName,
        stats: latestResult.stats || { totalPendingScorers: mergedRows.length },
        scorerRows: normalizeScorerRows(mergedRows)
      };
      // 接口返回当前条件的子集，仅无筛选请求可重建完整候选。
      if (unfiltered) {
        const available = latestResult.filterOptions || {};
        this._taskWorkGroups = workGroupScope.namedGroups(mergedRows);
        patch.filterOptions = { departments: buildOptions(available.departments), identities: buildOptions(available.identities),
          workGroups: workGroupScope.scopedFilter(this._taskWorkGroups, all, null, all).options };
      }
      // 导出只使用完整读完的这批名单的查询条件，包括同名职能组对应的部门。
      this._taskQuery = { activityId, filters, snapshot: request.snapshot };
      this.setData(patch);
    } catch (error) {
      if (orgSession.isRequestCurrent(this, request)) {
        this.setData({ loading: false });
        reportReadFailure(error);
      }
    }
  },

  onFilterChange(e) {
    const { field, department } = e.currentTarget.dataset;
    if (field === 'workGroup' && department !== undefined && department !== this.data.filters.department) return;
    const valueIndex = Number(e.detail.value);
    const optionMap = {
      department: this.data.filterOptions.departments,
      identity: this.data.filterOptions.identities,
      workGroup: this.data.filterOptions.workGroups
    };
    const picked = (optionMap[field] || [])[valueIndex];
    if (!picked) return;
    if (field === 'department') {
      const selected = this.data.filterOptions.workGroups[this.data.workGroupIndex];
      const filter = workGroupScope.scopedFilter(this._taskWorkGroups || [], picked, selected, all);
      this.setData({ 'filters.department': picked, 'filters.workGroup': filter.selected.label,
        workGroupIndex: filter.index, 'filterOptions.workGroups': filter.options });
    } else if (field === 'workGroup') {
      if (!picked.label) return;
      this.setData({ 'filters.workGroup': picked.label, workGroupIndex: valueIndex });
    } else this.setData({ 'filters.identity': picked });
    this.loadData();
  },

  onKeywordInput(e) {
    const keyword = String(e.detail.value || '').trim();
    if (keyword === this.data.keyword || !this.data.activityId || this.data.activityLoading) return;
    if (!keyword) return this.loadData('');

    // 输入时就停用上一批，防止等待搜索期间旧请求续页或恢复导出。
    cancelKeywordSearch(this);
    const request = orgSession.beginRequest(this, 'scorerTasks');
    this.setData({ keyword, loading: true, tasksReady: false, scorerRows: [] });
    this._keywordTimer = setTimeout(() => {
      this._keywordTimer = null;
      if (orgSession.isRequestCurrent(this, request)) this.loadData();
    }, 250);
  },

  onKeywordConfirm(e) {
    if (!this.data.activityId || this.data.activityLoading) return;
    const keyword = e && e.detail ? String(e.detail.value || '').trim() : this.data.keyword;
    if (keyword === this.data.keyword && this._keywordTimer == null && (this.data.loading || this.data.tasksReady)) return;
    return this.loadData(keyword);
  },

  async openPendingPopup(e) {
    const index = Number(e.currentTarget.dataset.index);
    const row = this.data.scorerRows[index];
    const activityId = this.data.activityId;
    const scorerKey = e.currentTarget.dataset.scorerKey;
    if (!activityId || !row || !row.scorerKey || (scorerKey && row.scorerKey !== scorerKey)) return;

    const request = orgSession.beginRequest(this, 'scorerTaskPopup');

    this.setData({
      pendingPopupVisible: true,
      pendingPopupTitle: localeFormat(localeCopy.copy_c523dc2ef9, [row.scorerName]),
      pendingPopupLoading: true,
      pendingPopupList: []
    });

    try {
      const result = await this.callCloud('getScoreResults', {
        activityId, dataType: 'scorerTargets', scorerKey: row.scorerKey
      });

      if (!orgSession.isRequestCurrent(this, request) || this.data.activityId !== activityId) return;
      const pendingPopupList = readPendingTargets(result, activityId, this.data.targetKind);
      this.setData({ pendingPopupList, pendingPopupLoading: false });
    } catch (error) {
      if (!orgSession.isRequestCurrent(this, request) || this.data.activityId !== activityId) return;
      this.closePendingPopup();
      reportReadFailure(error);
    }
  },

  closePendingPopup() {
    orgSession.beginRequest(this, 'scorerTaskPopup');
    this.setData({
      pendingPopupVisible: false,
      pendingPopupTitle: '',
      pendingPopupLoading: false,
      pendingPopupList: []
    });
  },

  noop() {},

  exportCurrentViewUnified(e) {
    const query = exportQuery(this);
    if (!query) return;
    const reportType = e.currentTarget.dataset.report;
    const request = orgSession.beginRequest(this, 'scorerTaskExportChoice');
    const _this = this;
    appToast.showActionSheet({
      itemList: [localeCopy.copy_7ffcbc33aa, localeCopy.copy_5503123f4c],
      success: function (res) {
        if (!orgSession.isRequestCurrent(_this, request) || exportQuery(_this) !== query) return;
        const format = res.tapIndex === 0 ? 'csv' : 'excel';
        _this._doExportCurrentView(reportType, format);
      }
    });
  },

  async _doExportCurrentView(reportType, format) {
    const query = exportQuery(this);
    if (!query) return;
    const request = orgSession.beginRequest(this, 'scorerTaskExport:' + reportType);
    this.setExportLoading(reportType, true);

    try {
      const result = await this.callCloud('exportScorerTaskStatus', {
        activityId: query.activityId,
        filters: query.filters,
        reportType,
        format,
        exportEncoding: format === 'csv' ? 'csv-utf8-bom' : 'xlsx-numeric'
      });

      if (!orgSession.isRequestCurrent(this, request)) return;
      if (result.status !== 'success' || !result.fileContent) {
        appToast.showToast({
          title: result.message || localeCopy.copy_2b61466286,
          icon: 'none'
        });
        return;
      }

      saveAndShareFile(result.fileContent, result.fileName || localeCopy.copy_47d48f32f4, result.extension || 'csv');
    } catch (error) {
      if (orgSession.isRequestCurrent(this, request)) {
        if (error && error.statusCode === 409 && error.status === 'results_changed') {
          appToast.showModal({ content: resultFeedbackCopy.resultChanged(true), showCancel: false });
        } else {
          showShortToast(getErrorText(error, localeCopy.copy_2b61466286));
        }
      }
    } finally {
      if (orgSession.isRequestCurrent(this, request)) this.setExportLoading(reportType, false);
    }
  }
});
