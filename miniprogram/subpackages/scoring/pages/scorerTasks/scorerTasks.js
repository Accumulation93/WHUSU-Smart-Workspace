const appToast = require('../../../../utils/appToast');
const localeCopy = require('../../package-resources/locales/zh-CN/generated/subpackages/scoring/pages/scorerTasks/scorerTasks');
const { format: localeFormat } = require('../../package-resources/locales/runtime');
const { callFunction, showShortToast, getErrorText } = require('../../../../utils/api');
const { saveAndShareFile } = require('../../package-resources/utils/tableFile');
const orgSession = require('../../../../utils/orgSession');
const { getNavigationBarMetrics } = require('../../../../utils/navigationBarMetrics');
const scoringExtension = require('../../package-resources/locales/zh-CN/scoringExtension');

function buildOptions(values = []) {
  return [localeCopy.copy_31d4595959, ...values.filter(Boolean)];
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

function assignmentNatureText(value) {
  if (value === 'staff') return localeCopy.assignmentNatureStaff;
  if (value === 'liaison') return localeCopy.assignmentNatureLiaison;
  if (value === 'other') return localeCopy.assignmentNatureOther;
  return String(value || '').trim();
}

function buildAssignmentChip(row) {
  const item = row || {};
  if (item.historicalAssignmentUnavailable) return localeCopy.historicalAssignmentUnavailable;
  const assignmentLabel = typeof item.assignmentLabel === 'string'
    ? item.assignmentLabel.trim()
    : '';
  return [
    assignmentNatureText(item.assignmentNature),
    assignmentLabel
  ].filter(Boolean).join(' · ');
}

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
      _showAssignmentChip: Boolean(row.historicalAssignmentUnavailable || (row.needsAssignmentDisambiguation && row.assignmentId)),
      _assignmentChipText: row.historicalAssignmentUnavailable || (row.needsAssignmentDisambiguation && row.assignmentId)
        ? buildAssignmentChip(row)
        : '',
      expectedCount: expected,
      submittedCount: safeSubmitted,
      progressText: `${safeSubmitted}/${expected}`,
      progressPercentText: `${Math.round(percent)}%`,
      progressFillStyle: buildProgressFillStyle(percent)
    };
  });
}

Page({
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
    keyword: '',
    filterOptions: {
      departments: [localeCopy.copy_31d4595959],
      identities: [localeCopy.copy_31d4595959],
      workGroups: [localeCopy.copy_31d4595959]
    },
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
    const request = orgSession.beginRequest(this, 'taskActivities');
    this.setData({ activityLoading: true, activityError: '' });
    try {
      const result = await this.callCloud('listAccessibleScoreActivities', { purpose: 'tasks' });
      if (!orgSession.isRequestCurrent(this, request)) return;
      if (result.status !== 'success' || !Array.isArray(result.list)) throw new Error();
      const selected = this.data.activityId ? result.list.find(item => item.id === this.data.activityId) : result.list.find(item => item.isCurrent) || result.list[0];
      this.setData({ activities: result.list, activityId: selected ? selected.id : '', activityName: selected ? selected.name : '', targetKind: selected ? selected.targetKind || 'person' : 'person', scorerRows: [], activityError: !selected && this.data.activityId ? scoringExtension.activityUnavailable : '' });
      if (selected) await this.loadData();
    } catch (_) {
      if (orgSession.isRequestCurrent(this, request)) this.setData({ activities: [], scorerRows: [], activityId: '', activityError: scoringExtension.activityLoadFailed });
    } finally {
      if (orgSession.isRequestCurrent(this, request)) this.setData({ activityLoading: false });
    }
  },

  onActivityChange(e) {
    if (this.data.activityLoading || this.data.loading || this.data.activityBusy || this.data.pendingPopupVisible) return;
    const selected = this.data.activities.find(item => item.id === e.detail.activityId);
    if (!selected || selected.id === this.data.activityId) return;
    orgSession.invalidateRequests(this);
    this.setData({ activityId: selected.id, activityName: selected.name, targetKind: selected.targetKind || 'person', scorerRows: [], pendingPopupList: [], stats: { totalPendingScorers: 0 }, keyword: '', filters: { department: localeCopy.copy_31d4595959, identity: localeCopy.copy_31d4595959, workGroup: localeCopy.copy_31d4595959 } });
    this.loadData();
  },

  onShow() {
    const organizationState = orgSession.consume(this);
    if (!this.data.activityId || !organizationState.changed) return;
    orgSession.invalidateRequests(this);
    showShortToast(localeCopy.copy_7f63d5ff75);
    wx.navigateBack({
      fail: () => wx.reLaunch({ url: '/subpackages/main/pages/portal/portal' })
    });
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

  async loadData() {
    if (!this.data.activityId) {
      appToast.showToast({
        title: localeCopy.copy_c0d3210812,
        icon: 'none'
      });
      return;
    }
  
    const request = orgSession.beginRequest(this, 'scorerTasks');
    const activityId = this.data.activityId;
  
    this.setData({
      loading: true,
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
        const result = await this.callCloud('getScorerTaskStatus', {
          activityId,
          offset,
          filters: {
            department: this.data.filters.department,
            identity: this.data.filters.identity,
            workGroup: this.data.filters.workGroup,
            keyword: this.data.keyword
          }
        });
  
        if (!orgSession.isRequestCurrent(this, request)) {
          return;
        }
  
        if (result.status !== 'success') {
          appToast.showToast({
            title: result.message || localeCopy.copy_e52119b17e,
            icon: 'none'
          });
          return;
        }
  
        latestResult = result;
  
        const batchRows = result.scorers || [];
        mergedRows.push(...batchRows);
  
        this.setData({
          activityName: formatActivityName(result.activityName) || this.data.activityName,
          stats: result.stats || { totalPendingScorers: 0 },
          scorerRows: normalizeScorerRows(mergedRows),
          filterOptions: {
            departments: buildOptions((result.filterOptions && result.filterOptions.departments) || []),
            identities: buildOptions((result.filterOptions && result.filterOptions.identities) || []),
            workGroups: buildOptions((result.filterOptions && result.filterOptions.workGroups) || [])
          }
        });
  
        hasMore = !!(result.pagination && result.pagination.hasMore);
  
        const nextOffset = result.pagination ? Number(result.pagination.nextOffset || 0) : 0;
  
        if (!batchRows.length || nextOffset <= offset) {
          hasMore = false;
        } else {
          offset = nextOffset;
        }
  
        requestCount += 1;
  
      }
    } catch (error) {
      if (orgSession.isRequestCurrent(this, request)) {
        showShortToast(getErrorText(error, localeCopy.copy_e52119b17e));
      }
    } finally {
      if (orgSession.isRequestCurrent(this, request)) {
        this.setData({ loading: false });
      }
    }
  },

  onFilterChange(e) {
    const { field } = e.currentTarget.dataset;
    const valueIndex = Number(e.detail.value);
    const optionMap = {
      department: this.data.filterOptions.departments,
      identity: this.data.filterOptions.identities,
      workGroup: this.data.filterOptions.workGroups
    };
    const picked = (optionMap[field] || [])[valueIndex] || localeCopy.copy_31d4595959;
    this.setData({
      filters: {
        ...this.data.filters,
        [field]: picked
      }
    });
    this.loadData();
  },

  onKeywordInput(e) {
    this.setData({
      keyword: String(e.detail.value || '').trim()
    });
  },

  onKeywordConfirm() {
    this.loadData();
  },

  async openPendingPopup(e) {
    const index = Number(e.currentTarget.dataset.index);
    const row = this.data.scorerRows[index];
    if (!row) {
      return;
    }

    const request = orgSession.beginRequest(this, 'scorerTaskPopup');

    this.setData({
      pendingPopupVisible: true,
      pendingPopupTitle: localeFormat(localeCopy.copy_c523dc2ef9, [row.scorerName]),
      pendingPopupLoading: true,
      pendingPopupList: []
    });

    try {
      const result = await this.callCloud('getScorerTaskStatus', {
        activityId: this.data.activityId,
        scorerKey: row.assignmentId || row.scorerKey,
        assignmentId: row.assignmentId || ''
      });

      if (!orgSession.isRequestCurrent(this, request)) {
        return;
      }

      if (result.status === 'success' && result.scorer) {
        this.setData({
          pendingPopupList: result.scorer.pendingList || [],
          pendingPopupLoading: false
        });
      } else {
        appToast.showToast({ title: result.message || localeCopy.copy_e52119b17e, icon: 'none' });
        this.setData({ pendingPopupLoading: false });
      }
    } catch (error) {
      if (orgSession.isRequestCurrent(this, request)) {
        showShortToast(getErrorText(error, localeCopy.copy_e52119b17e));
        this.setData({ pendingPopupLoading: false });
      }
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
    if (this.data.activityBusy || !this.data.activityId) return;
    const reportType = e.currentTarget.dataset.report;
    const activityId = this.data.activityId;
    const request = orgSession.beginRequest(this, 'scorerTaskExportChoice');
    const _this = this;
    appToast.showActionSheet({
      itemList: [localeCopy.copy_7ffcbc33aa, localeCopy.copy_5503123f4c],
      success: function (res) {
        if (!orgSession.isRequestCurrent(_this, request) || _this.data.activityId !== activityId || _this.data.activityBusy) return;
        const format = res.tapIndex === 0 ? 'csv' : 'excel';
        _this._doExportCurrentView(reportType, format);
      }
    });
  },

  async _doExportCurrentView(reportType, format) {
    const request = orgSession.beginRequest(this, 'scorerTaskExport:' + reportType);
    this.setExportLoading(reportType, true);

    try {
      const result = await this.callCloud('exportScorerTaskStatus', {
        activityId: this.data.activityId,
        filters: {
          department: this.data.filters.department,
          identity: this.data.filters.identity,
          workGroup: this.data.filters.workGroup,
          keyword: this.data.keyword
        },
        reportType,
        format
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
        showShortToast(getErrorText(error, localeCopy.copy_2b61466286));
      }
    } finally {
      if (orgSession.isRequestCurrent(this, request)) this.setExportLoading(reportType, false);
    }
  }
});
