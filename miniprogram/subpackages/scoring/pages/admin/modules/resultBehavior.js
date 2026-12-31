const showActionIssue = require('../../../../../utils/actionFeedback');
const appToast = require('../../../../../utils/appToast');
const scoringExtension = require('../../../../../locales/zh-CN/scoringExtension');
const objectiveCopy = require('../../../../../locales/zh-CN/objectiveScoring');
const localeCopy = require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/resultBehavior');
const adminCopy = require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/admin');
const scoreCopy = require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/score/score');
const { scoreRecordSummary } = require('../../../../../utils/scoreFillSummary');
const { format: localeFormat } = require('../../../../../locales/runtime');
// Behavior: result tab — auto-extracted from admin.js
// Zero functional changes. All methods preserved exactly.
const utils = require('./adminUtils');
const { emptyResultFilters, toNumber, clampNumber, formatScoreFixed3, buildProgressFillStyle, buildResultFilterOptions, getErrorText } = utils;
const { saveAndShareFile } = require('../../../../../utils/tableFile');
const orgSession = require('../../../../../utils/orgSession');
const { namedGroups } = require('../../../../../utils/workGroupScope');
const { groupLabels } = require('../../../../../utils/workGroupLabels');
const pickerCopy = require('../../../../../locales/zh-CN/personnelPicker');
const { roleTags } = require('../../../../../components/personnel-picker/personnelPickerModel');
const { formatAuditTime, formatAuditDetailTime } = require('../../../../../utils/api');
const resultFeedbackCopy = require('../../../../../locales/zh-CN/scoreDashboard');
const operations = require('../../../../../utils/operationEvents');
const { buildScoreDashboard, buildScoreComparisons, dashboardGradient, overviewRowsComplete, rankOverviewRows } = require('../../../../../utils/scoreDashboard');
const requestFeedback = require('../../../../../locales/zh-CN/requestFeedback');
const SORT_FRESH_MS = 5000;

// 只给卡片发送实际展示的字段。客观分明细和历史依据保留到打开单人详情时再读取。
const overviewCardFields = [
  'id', 'targetId', 'name', 'targetAssignmentId', 'assignmentId', 'targetHrId',
  'department', 'identity', 'workGroupLabel', 'groupName', 'sourceTypeLabel',
  'expectedScorerCount', 'submittedScorerCount', 'progressText', 'progressPercentText', 'progressFillStyle',
  'displayRank', 'rankDisplay', 'rankTone', 'hasFinalScore', 'noFinalScoreReason', 'finalScoreDisplay'
];

function overviewCard(row) {
  const card = {};
  for (const field of overviewCardFields) {
    if (row[field] !== undefined) card[field] = row[field];
  }
  return card;
}

// 只在服务端确认查询期间有评分变动时提示重查。撤权仍按权限错误处理。
function scoreResultNotice(error, exporting = false) {
  if (!error) return '';
  if (error.statusCode === 403 || error.status === 'forbidden') return requestFeedback.forbidden;
  if (error.statusCode === 409 && error.status === 'results_changed') return resultFeedbackCopy.resultChanged(exporting);
  return '';
}

function invalidateResultDrill(page) {
  page.targetRecordLoadToken = '';
  page.recordDetailLoadToken = '';
  orgSession.beginRequest(page, 'departmentScorers');
  orgSession.beginRequest(page, 'scorerTargetPopup');
}

function clearResultDrill(page) {
  invalidateResultDrill(page);
  page._currentScorerKey = '';
  page._resultDrillVisit = null;
  return {
    selectedResultTarget: null, targetRecordRows: [], targetRecordLoading: false,
    targetRecordError: '', targetRecordCountText: '', recordDetailPopupVisible: false,
    recordDetail: null, expandedScoreLabelMap: {}, selectedCompletionDepartment: '',
    departmentScorerRows: [], departmentScorerLoading: false, scorerTargetPopupVisible: false,
    scorerTargetPopupTitle: '', scorerTargetPopupLoading: false, scorerTargetPopupRows: []
  };
}

function emptyResultRows(page) {
  page._overview = null;
  page._pendingOverview = null;
  page._scoreResultsLoadedKey = '';
  page._scoreResultsLoadedAt = 0;
  page._scoreComparisons = null;
  page._resultDashboardPanels = null;
  return {
    ...clearResultDrill(page),
    resultDashboard: null, resultOverviewTotal: 0, resultOverviewRenderedCount: 0,
    scoreResultsRaw: { stats: {}, calculationRows: [], detailRows: [], recordRows: [] },
    scoreResultsView: {
      overviewVisibleRows: [], calculationRows: [], detailRows: [], recordRows: [],
      scorerCompletionRows: [], completionBoards: { departments: [] }
    }
  };
}

// 排序不是查询条件。只有同一轮授权、同一活动及相同筛选才能使用已展示的数据。
function resultScope(page, session) {
  const data = page.data;
  return JSON.stringify([
    page._pageVisibilityGeneration, page._authorizationReadGeneration, page._bootstrapKey,
    session.orgId, session.contextId, session.role, session.version,
    data.authorizationEnforced, data.hasPermission, data.canReadScoreResults, data.canReadScoreTasks,
    data.currentActivityId, data.currentActivityTargetKind, data.systemConfig.timezone,
    data.resultFilters.viewMode
  ]);
}

function resultRequestKey(scope, filters) {
  return JSON.stringify([scope, filters.department, filters.identity, filters.workGroup,
    filters.groupName, filters.sourceType]);
}

function currentOverview(page, overview) {
  return overview && page._pageVisible !== false && page.data.activeTab === 'results'
    && page.data.hasPermission && page.data.canReadScoreResults && overview.session.orgId
    && overview.session.contextId && orgSession.isCurrent(overview.session)
    && resultRequestKey(resultScope(page, overview.session), page.data.resultFilters) === overview.key;
}

function invalidateChangedOverview(page, error) {
  if (!error || !(error.statusCode === 403 || error.status === 'forbidden' || error.status === 'results_changed')) return;
  // 子操作被拒绝不代表整个结果页失权。禁止复用本批数据，下次读取由服务端重新核对。
  page._scoreResultsLoadedKey = '';
  page._scoreResultsLoadedAt = 0;
  page._resultChoices = null;
}

function showRevokeRefreshError(error, fallback) {
  appToast.showModal({
    title: localeCopy.copy_d08849e510,
    content: scoreResultNotice(error) || fallback,
    showCancel: false
  });
}

function containsRevokedRecord(page, rows) {
  return page._revokedScoreIds && rows.some(row => page._revokedScoreIds.has(row.recordId));
}

const isAllValue = (value) => !value
  || value === localeCopy.copy_31d4595959
  || value === localeCopy.copy_68f7277730
  || value === localeCopy.copy_55780718f9
  || value === localeCopy.copy_f54076411e
  || value === localeCopy.copy_40fc2b38e6
  || value === localeCopy.copy_03a3d115c7;

function allWorkGroups() {
  return { label: localeCopy.copy_31d4595959, value: localeCopy.copy_31d4595959, departmentName: '' };
}

// 与筛选行共用完整目录区分同名组。历史结果可能有已不在目录里的名称，只补充本批显示。
function resultGroupLabels(page, groups) {
  if (!groups.some(row => row.departmentName && String(row.name || '').includes('·'))) {
    return groups.map(row => row.name || '');
  }
  const directory = page.buildWorkGroupFilterOptions(localeCopy.copy_31d4595959).slice(1)
    .map(row => ({ name: row.label, departmentName: row.departmentName }));
  return groupLabels(groups.concat(directory), pickerCopy.groupWithDepartment).slice(0, groups.length);
}

function departmentScorerRows(page, scorers, groupName) {
  const groupNames = resultGroupLabels(page, scorers.map(item => item.scorerHistoricalAssignmentUnavailable
    ? {} : { name: item.workGroup, departmentName: item.department || groupName }));
  return scorers.map((item, index) => {
    const expectedCount = Math.max(0, Math.floor(toNumber(item.expectedCount, 0)));
    const submittedCount = Math.max(0, Math.floor(toNumber(item.submittedCount, 0)));
    const pendingCount = Math.max(expectedCount - submittedCount, 0);
    return {
      ...item,
      expectedCount,
      submittedCount,
      pendingCount,
      resultTags: item.scorerHistoricalAssignmentUnavailable ? [] : roleTags({
        identityCategoryName: item.identity, workGroupName: groupNames[index]
      }),
      detailText: item.scorerHistoricalAssignmentUnavailable ? localeCopy.historicalAssignmentUnavailable : localeCopy.copy_2b4df49497,
      completionText: `${submittedCount}/${expectedCount}`,
      progressPercentText: `${expectedCount ? Math.round((submittedCount / expectedCount) * 100) : 100}%`,
      progressFillStyle: buildProgressFillStyle(expectedCount ? (submittedCount / expectedCount) * 100 : 100),
      statusText: pendingCount > 0 ? localeCopy.copy_8d112a0e5f : localeCopy.copy_2220286f1c,
      statusClass: pendingCount > 0 ? 'status-pending' : 'status-completed'
    };
  });
}

// 个人记录和部门名单都在原列表之后展开。只移动外层页面，保留列表内部滚动位置。
function resultDrillCurrent(page, visit) {
  return page._resultDrillVisit === visit && page._pageVisible !== false
    && page.data.activeTab === 'results' && page.data.currentActivityId === visit.activityId
    && page._pageVisibilityGeneration === visit.generation && page._tabRun === visit.tabRun;
}

function revealResultDrill(page) {
  if (typeof wx === 'undefined' || !wx.pageScrollTo || !wx.nextTick || !page.createSelectorQuery) return;
  const visit = { activityId: page.data.currentActivityId, generation: page._pageVisibilityGeneration, tabRun: page._tabRun };
  page._resultDrillVisit = visit;
  positionResultDrill(page, visit);
  return visit;
}

// 慢请求返回前只滚到页面当时的底部。名单出现后再检查一次，保留进入前的位置。
function positionResultDrill(page, visit, loaded = false) {
  if (!visit || (loaded && !visit.needsRoom)) return;
  wx.nextTick(() => {
    if (!resultDrillCurrent(page, visit) || visit.closing) return;
    const query = page.createSelectorQuery();
    query.select('.result-drill-header').boundingClientRect();
    query.selectViewport().scrollOffset();
    query.exec(results => {
      if (!resultDrillCurrent(page, visit) || visit.closing || !results || !results[0] || !results[1]) return;
      const header = results[0], scrollTop = Number(results[1].scrollTop);
      if (!Number.isFinite(header.top) || !Number.isFinite(scrollTop)) return;
      const inset = Number(page.data.navTopPx) || 0;
      const info = wx.getWindowInfo && wx.getWindowInfo() || {};
      const bottom = Math.min(info.windowHeight, info.safeArea && info.safeArea.bottom || info.windowHeight);
      // 名单最大高度与 .large-scroll 的 44vh 保持一致，不能只给标题下留一行文字。
      const listHeight = Math.min(info.windowHeight * 0.44, bottom - inset - (header.bottom - header.top));
      if (loaded) {
        if (scrollTop < visit.scrollTop - 1 || scrollTop >= visit.destination - 1) return;
        visit.needsRoom = false;
      } else {
        visit.scrollTop = scrollTop;
      }
      if (header.top >= inset && header.bottom + listHeight <= bottom) return;
      visit.destination = Math.max(0, header.top + scrollTop - inset);
      visit.needsRoom = !loaded && visit.destination > scrollTop &&
        (page.data.targetRecordLoading || page.data.departmentScorerLoading);
      wx.pageScrollTo({ scrollTop: visit.destination, duration: 0 });
    });
  });
}

function returnFromResultDrill(page) {
  const visit = page._resultDrillVisit;
  if (!visit) return;
  visit.closing = true;
  if (!resultDrillCurrent(page, visit) || !Number.isFinite(visit.scrollTop)) {
    page._resultDrillVisit = null;
    return;
  }
  wx.nextTick(() => {
    if (!resultDrillCurrent(page, visit)) return;
    page._resultDrillVisit = null;
    wx.pageScrollTo({ scrollTop: visit.scrollTop, duration: 0 });
  });
}

function colorBar(bar) {
  const point = bar.offset == null ? bar.percent : bar.offset + (Number(bar.value) < 0 ? 0 : bar.percent);
  const colors = dashboardGradient(point, bar.tone);
  return { ...bar, negative: Number(bar.value) < 0, fill: 'linear-gradient(90deg, ' + colors.start + ', ' + colors.end + ')' };
}

function multipleRoles(rows) {
  if (!Array.isArray(rows)) return false;
  const roles = new Map();
  return rows.some(row => {
    if (!row || !row.personId || !row.assignmentId) return false;
    if (roles.has(row.personId)) return roles.get(row.personId) !== row.assignmentId;
    roles.set(row.personId, row.assignmentId);
    return false;
  });
}

module.exports = Behavior({
  behaviors: [require('../../../../../utils/operationEvents').use('closeDepartmentScorers closeScorerTargetPopup closeTargetScoreRecords exportScoreResultsUnified openScoreRecordDetail openScorerTargetPopup openScorerTargetRecordDetail openTargetScoreRecords reloadScoreResults retryTargetScoreRecords toggleDepartmentScorers')],
  data: {
    resultDashboard: null,
    dashboardLabels: {
      scorerTotal: resultFeedbackCopy.scorerTotal, scorerDone: resultFeedbackCopy.scorerDone,
      targetTotal: resultFeedbackCopy.targetTotal, targetScored: resultFeedbackCopy.targetScored,
      scoringCompleted: resultFeedbackCopy.scoringCompleted, multipleRoles: resultFeedbackCopy.multipleRoles,
      dimension: resultFeedbackCopy.comparison.dimensionLabel, metric: resultFeedbackCopy.comparison.metricLabel
    }
  },
  methods: {
    prepareResultDashboard(result, mode) {
      const input = {
        mode, objectMode: this.data.resultTargetKind === 'object', stats: result.stats,
        rows: mode === 'overview' && overviewRowsComplete(result) ? result.overviewRows : [],
        departments: result.completionBoards && result.completionBoards.departments,
        scorerRows: result.scorerCompletionRows
      };
      const panels = buildScoreDashboard(input, resultFeedbackCopy, scoringExtension.unknownRatio);
      for (const panel of panels) {
        if (panel.percent != null) panel.colors = panel.key === 'unknown'
          ? { start: '#60a5fa', end: 'var(--ui-blue-700)' } : dashboardGradient(panel.percent);
        panel.bars = panel.bars.map(colorBar);
        panel.bins = panel.bins.map(colorBar);
      }
      this._scoreComparisons = buildScoreComparisons(input, resultFeedbackCopy);
      if (this._scoreComparisons.length) panels.push(this.comparisonPanel());
      this._resultDashboardPanels = panels;
      const index = panels.findIndex(panel => panel.key === this._resultDashboardKey) + 1;
      this._resultDashboardKey = index ? panels[index - 1].key : '';
      if (!panels.length) return null;
      const scoped = ['department', 'identity', 'workGroup', 'groupName', 'sourceType']
        .some(field => !isAllValue(this.data.resultFilters[field]));
      return {
        label: resultFeedbackCopy.label, index, panel: panels[index - 1] || null,
        scope: scoped ? resultFeedbackCopy.scope : '',
        multiple: multipleRoles(mode === 'completion' ? input.scorerRows : input.rows),
        options: [resultFeedbackCopy.tabs.summary, ...panels.map(panel => panel.label)]
      };
    },

    comparisonPanel() {
      const groups = this._scoreComparisons;
      const dimension = Math.max(0, groups.findIndex(group => group.key === this._comparisonDimension));
      const group = groups[dimension];
      const metric = Math.max(0, group.metrics.findIndex(chart => chart.key === this._comparisonMetric));
      const selected = group.metrics[metric];
      const chart = { ...selected, rows: selected.rows.map(colorBar) };
      this._comparisonDimension = group.key;
      this._comparisonMetric = chart.key;
      return {
        key: 'comparison', label: resultFeedbackCopy.tabs.comparison, dimension, metric, chart,
        dimensions: groups.map(item => item.label), metrics: group.metrics.map(item => item.label)
      };
    },

    onComparisonChange(event) {
      const dashboard = this.data.resultDashboard;
      if (!dashboard || !dashboard.panel || dashboard.panel.key !== 'comparison' || this.data.loadingMap.results) return;
      const index = Number(event.detail.value);
      const field = event.currentTarget.dataset.field;
      if (!Number.isInteger(index) || index < 0 || index === dashboard.panel[field]) return;
      const groups = this._scoreComparisons;
      if (field === 'dimension' && groups[index]) this._comparisonDimension = groups[index].key;
      else if (field === 'metric' && groups[dashboard.panel.dimension].metrics[index]) {
        this._comparisonMetric = groups[dashboard.panel.dimension].metrics[index].key;
      } else return;
      const next = this.comparisonPanel();
      this._resultDashboardPanels[dashboard.index - 1] = next;
      this.setData({ 'resultDashboard.panel': next });
      if (field === 'dimension') operations.dashboard('dimension', this._comparisonDimension);
      else operations.dashboard('metric', this._comparisonMetric);
    },

    onResultDashboardChange(event) {
      const dashboard = this.data.resultDashboard;
      const index = Number(event.detail.value);
      if (!dashboard || !Number.isInteger(index) || index < 0 || index >= dashboard.options.length
        || index === dashboard.index || this.data.loadingMap.results) return;
      this._resultDashboardKey = index ? this._resultDashboardPanels[index - 1].key : '';
      this.setData({
        'resultDashboard.index': index,
        'resultDashboard.panel': this._resultDashboardPanels[index - 1] || null
      });
      operations.dashboard('panel', this._resultDashboardKey || 'summary');
    },

    updateObjectResultOptions(result) {
      const rows = result.overviewRows || [];
      const options = result.filterOptions || {};
      const filters = this.data.resultFilters;
      const targetKind = result.activity && result.activity.targetKind || this.data.currentActivityTargetKind || 'person';
      const object = targetKind === 'object' && filters.viewMode !== 'completion';
      this._personResultSortOptions = this._personResultSortOptions || this.data.resultSortOptions || [];
      const sortOptions = object ? this._personResultSortOptions.slice(0, 2) : this._personResultSortOptions;
      const groups = buildResultFilterOptions(options.objectGroups || Array.from(new Set(rows.map(row => row.groupName))));
      const sources = (options.sourceTypes || Array.from(new Set(rows.map(row => row.sourceType || 'custom')))).filter(Boolean);
      const patch = {
        resultSortOptions: sortOptions, resultTargetKind: targetKind,
        resultObjectGroupOptions: groups,
        resultObjectSourceOptions: buildResultFilterOptions(sources),
        resultObjectSourceLabels: buildResultFilterOptions(sources.map(type => scoringExtension.sourceTypes[type] || scoringExtension.customObjects))
      };
      if (!sortOptions.some(item => item.value === filters.sortMode)) {
        patch['resultFilters.sortMode'] = 'score_desc';
        patch.resultSortLabel = localeCopy.copy_60c630a885;
      }
      // 只有接口明确返回的完整目录才能用于判定失效，不能用当前筛选后的空列表推断。
      const clearGroup = object && Array.isArray(options.objectGroups) && !isAllValue(filters.groupName) && !groups.includes(filters.groupName);
      const clearSource = object && Array.isArray(options.sourceTypes) && !isAllValue(filters.sourceType) && !sources.includes(filters.sourceType);
      if (clearGroup) patch['resultFilters.groupName'] = localeCopy.copy_31d4595959;
      if (clearSource) patch['resultFilters.sourceType'] = localeCopy.copy_31d4595959;
      this.setData(patch);
      return clearGroup || clearSource;
    },
    invalidateScoreResultsCache() {
      this._resultChoices = null;
      this._scoreResultsLoadedKey = '';
      this._scoreResultsLoadedAt = 0;
      this._overview = null;
      this._pendingOverview = null;
      this._resultVersion = (this._resultVersion || 0) + 1;
    },

    clearScoreResultsState(extraState, options = {}) {
      this._resultDashboardKey = '';
      this._comparisonDimension = this._comparisonMetric = '';
      this._resultLoadSeq = Number(this._resultLoadSeq || 0) + 1;
      this.resultLoadToken = this._resultLoadSeq;
      this._overviewVisibleCount = 50;
      this._overviewFilterSignature = '';
      if (!options.keepChoices) this._resultChoices = null;
      if (this._pageVisible === false || !options.keepFilters) this._revokedScoreIds = null;
      this.setData({
        ...emptyResultRows(this),
        ...(this.data.loadingMap ? { 'loadingMap.results': false } : { loadingMap: { results: false } }),
        resultTargetKind: this.data.currentActivityTargetKind || 'person',
        ...(options.keepChoices ? {} : {
          resultObjectGroupOptions: [localeCopy.copy_31d4595959],
          resultObjectSourceOptions: [localeCopy.copy_31d4595959],
          resultObjectSourceLabels: [localeCopy.copy_31d4595959],
          resultFilterOptions: { departments: [localeCopy.copy_31d4595959], identities: [localeCopy.copy_31d4595959], workGroups: [allWorkGroups()] }
        }),
        ...(options.keepFilters ? {} : {
          'resultFilters.department': localeCopy.copy_31d4595959,
          'resultFilters.identity': localeCopy.copy_31d4595959,
          'resultFilters.workGroup': localeCopy.copy_31d4595959,
          'resultFilters.groupName': localeCopy.copy_31d4595959, 'resultFilters.sourceType': localeCopy.copy_31d4595959
        }),
        resultPagination: {
          overview: { page: 0, pageSize: 0, hasMore: true, total: 0 },
          calculation: { page: 0, pageSize: 0, hasMore: true, total: 0 },
          detail: { page: 0, pageSize: 0, hasMore: true, total: 0 },
          completion: { page: 0, pageSize: 0, hasMore: true, total: 0 },
          records: { page: 0, pageSize: 0, hasMore: true, total: 0 }
        },
        ...(extraState || {})
      });
    },

    reloadScoreResults() {
      this.resetCurrentResultRows();
      this.loadScoreResults({ nocache: true });
    },

    async loadScoreResults(options) {
      options = options || {};
      const viewMode = this.data.resultFilters.viewMode || 'overview';
      if (this.data.authorizationEnforced && !(viewMode === 'completion' ? this.data.canReadScoreTasks : this.data.canReadScoreResults)) return;
      const loadToken = (this._resultLoadSeq || 0) + 1;
      this._resultLoadSeq = loadToken;
      this.resultLoadToken = loadToken;
      const activityId = this.data.currentActivityId;
      const requestSnapshot = orgSession.getSnapshot();
      const version = this._resultVersion;
      const startedAt = Date.now();
      const choicesKey = resultScope(this, requestSnapshot);
      if (this._resultChoices && this._resultChoices.key !== choicesKey) this._resultChoices = null;
      let preserveExistingResult = false;
      const tabRun = this._tabRun;
      const requestIsCurrent = () => this.resultLoadToken === loadToken
        && this._pageVisible !== false && this._tabRun === tabRun
        && this._resultVersion === version && resultScope(this, requestSnapshot) === choicesKey
        && orgSession.isCurrent(requestSnapshot);
      const reportFailure = error => {
        const notice = scoreResultNotice(error);
        // 后台刷新期间用户已选择别的顺序，旧列表不能继续作为这次操作的结果。
        if (this._pendingOverview && this._pendingOverview.sortChanged) preserveExistingResult = false;
        if (options.afterRevoke) {
          const keepChoices = notice !== requestFeedback.forbidden;
          this.clearScoreResultsState(null, { keepFilters: keepChoices, keepChoices });
          if (!error || !error.silent) showRevokeRefreshError(error, localeCopy.copy_c59ab1ce4a);
          return;
        }
        if (!preserveExistingResult || notice) this.clearScoreResultsState();
        if (error && (error.silent || error.status === 'activity_not_found')) return;
        if (notice || !preserveExistingResult) {
          appToast.showToast({ title: notice || getErrorText(error, localeCopy.copy_c59ab1ce4a), icon: 'none' });
        }
      };

      if (!activityId) {
        this.clearScoreResultsState();
        this.setLoading('results', false);
        return;
      }
      const readRows = filters => this.callCloud('getScoreResults', {
        activityId,
        timezone: this.data.systemConfig.timezone,
        dataType: viewMode,
        nocache: options.nocache === true,
        filters: {
          department: filters.department, identity: filters.identity, workGroup: filters.workGroup,
          groupName: filters.groupName || localeCopy.copy_31d4595959, sourceType: filters.sourceType || localeCopy.copy_31d4595959
        }
      }, { timeout: 30000 });

      try {
        let unfiltered;
        const filters = this.data.resultFilters;
        this._pendingOverview = viewMode === 'overview'
          ? { session: requestSnapshot, key: resultRequestKey(choicesKey, filters), current: requestIsCurrent }
          : null;
        // 其他页签可能已刷新目录。先核对筛选值再判断是否复用结果，避免界面显示全部却仍按旧条件查询或导出。
        if (![filters.department, filters.identity, filters.workGroup].every(isAllValue)) {
          // 暂离会清掉旧授权的候选。缺少目录时先按本轮权限读取完整选项，不能把空目录当作筛选失效。
          if (!this._resultChoices && (
            (!isAllValue(filters.department) && !(this.data.departmentList || []).length)
            || (!isAllValue(filters.identity) && !(this.data.identityList || []).length)
            || (!isAllValue(filters.workGroup) && !(this.data.workGroupList || []).length)
          )) {
            this.setLoading('results', true);
            unfiltered = await readRows(emptyResultFilters());
            if (!requestIsCurrent()) return;
            if (!unfiltered || unfiltered.status !== 'success') return reportFailure(unfiltered);
            if (unfiltered.activity && unfiltered.activity.id && unfiltered.activity.id !== activityId) return reportFailure();
          }
          const available = this.resultPeopleOptions(unfiltered, choicesKey);
          const reset = {};
          if (!isAllValue(filters.department) && !available.departments.includes(filters.department)) reset.department = localeCopy.copy_31d4595959;
          if (!isAllValue(filters.identity) && !available.identities.includes(filters.identity)) reset.identity = localeCopy.copy_31d4595959;
          if (!isAllValue(filters.workGroup) && (reset.department || isAllValue(filters.department)
            || !available.workGroups.some(item => item.departmentName === filters.department && item.label === filters.workGroup))) {
            reset.workGroup = localeCopy.copy_31d4595959;
          }
          if (unfiltered || Object.keys(reset).length) {
            if (reset.department) available.workGroups = this.buildWorkGroupFilterOptions(reset.department);
            this.setData({ resultFilters: { ...this.data.resultFilters, ...reset }, resultFilterOptions: available });
          }
        }
        const key = resultRequestKey(choicesKey, this.data.resultFilters);
        if (this._pendingOverview) this._pendingOverview.key = key;
        const hasMatchingResult = this._scoreResultsLoadedKey === key
          && (viewMode !== 'overview' || (this._overview && this._overview.complete && orgSession.isCurrent(this._overview.session)));
        const age = Date.now() - Number(this._scoreResultsLoadedAt || 0);
        const loadedRecently = hasMatchingResult
          && age >= 0 && age < 60000;
        if (options.reuseExisting === true && loadedRecently && !options.nocache) {
          this.setData({ resultFilterOptions: this.resultPeopleOptions() });
          return;
        }
        preserveExistingResult = options.reuseExisting === true && hasMatchingResult;
        this.setLoading('results', !preserveExistingResult);

        if (viewMode === 'overview' || viewMode === 'completion') {
          const scoped = this.data.resultFilters;
          const full = [scoped.department, scoped.identity, scoped.workGroup, scoped.groupName, scoped.sourceType].every(isAllValue);
          const result = unfiltered && full ? unfiltered : await readRows(scoped);
          if (!requestIsCurrent()) return;
          if (!result || result.status !== 'success') return reportFailure(result);
          if (result.activity && result.activity.id && result.activity.id !== activityId) return reportFailure();

          if (this.updateObjectResultOptions(result)) {
            // 旧筛选的回包不对应已恢复的控件。只针对失效项重读，沿用现有请求序号保护。
            return this.loadScoreResults({ nocache: true, afterRevoke: options.afterRevoke });
          }
          // 看板明细保留在本页，选中时只发送合并后的行，不透传按规则拆分的原始统计。
          const stats = { ...result.stats };
          delete stats.unknownRatio;
          this._overview = viewMode === 'overview' ? {
            session: requestSnapshot, key, startedAt, loadToken, complete: overviewRowsComplete(result),
            raw: result.overviewRows || [], rows: []
          } : null;
          this.applyScoreResultFilters({
            'scoreResultsRaw.stats': stats,
            resultDashboard: this.prepareResultDashboard(result, viewMode),
            resultFilterOptions: this.resultPeopleOptions(result, choicesKey)
          }, result.completionBoards);
          this._scoreResultsLoadedKey = key;
          this._scoreResultsLoadedAt = Date.now();
          return result;
        }

        const mergedRows = {
          calculationRows: [],
          detailRows: [],
          recordRows: []
        };

        let offset = 0;
        let hasMore = true;
        let latestResult = null;
        let requestCount = 0;
        const maxRequests = 100;
        while (hasMore && requestCount < maxRequests) {
          const result = await this.callCloud('getScoreResults', {
            activityId,
            timezone: this.data.systemConfig.timezone,
            dataType: viewMode,
            offset,
            filters: {
              department: this.data.resultFilters.department,
              identity: this.data.resultFilters.identity,
              workGroup: this.data.resultFilters.workGroup,
              groupName: this.data.resultFilters.groupName || localeCopy.copy_31d4595959, sourceType: this.data.resultFilters.sourceType || localeCopy.copy_31d4595959
            }
          }, { timeout: 30000 });

          if (!requestIsCurrent()) {
            return;
          }

          if (result.status !== 'success') return reportFailure(result);

          // 每一批都带筛选前的对象目录。中途失效时，旧 offset 和已合并的行不能继续使用。
          if (this.updateObjectResultOptions(result)) {
            this.resetCurrentResultRows();
            return this.loadScoreResults({ nocache: true });
          }
          latestResult = result;

          const batchMap = {
            calculation: result.calculationRows || [],
            detail: result.detailRows || [],
            records: result.recordRows || []
          };

          const batchRows = batchMap[viewMode] || [];

          if (viewMode === 'calculation') {
            mergedRows.calculationRows.push(...batchRows);
          } else if (viewMode === 'detail') {
            mergedRows.detailRows.push(...batchRows);
          } else if (viewMode === 'records') {
            mergedRows.recordRows.push(...batchRows);
          }

          const setDataObj = {
            'scoreResultsRaw.stats': result.stats || {},
            resultFilterOptions: this.resultPeopleOptions(result, choicesKey)
          };

          if (viewMode === 'calculation') {
            setDataObj['scoreResultsRaw.calculationRows'] = mergedRows.calculationRows;
          }

          if (viewMode === 'detail') {
            setDataObj['scoreResultsRaw.detailRows'] = mergedRows.detailRows;
          }

          if (viewMode === 'records') {
            setDataObj['scoreResultsRaw.recordRows'] = mergedRows.recordRows;
          }

          this.setData(setDataObj);

          this.applyScoreResultFilters();

          hasMore = !!(result.pagination && result.pagination.hasMore);
          const nextOffset = result.pagination ? Number(result.pagination.nextOffset || 0) : 0;

          if (!batchRows.length || nextOffset <= offset) {
            hasMore = false;
          } else {
            offset = nextOffset;
          }

          requestCount += 1;
        }

        this.setData({
          resultPagination: {
            ...this.data.resultPagination,
            [viewMode]: {
              page: 1,
              pageSize: latestResult && latestResult.pagination ? latestResult.pagination.returnedCount || 0 : 0,
              hasMore: false,
              total: latestResult && latestResult.pagination ? latestResult.pagination.total || 0 : 0
            }
          }
        });
        this._scoreResultsLoadedKey = key;
        this._scoreResultsLoadedAt = Date.now();
      } catch (error) {
        if (requestIsCurrent()) reportFailure(error);
      } finally {
        if (this.resultLoadToken === loadToken) {
          this._pendingOverview = null;
          this.setLoading('results', false);
        }
      }
    },

    async openTargetScoreRecords(e) {
      if (this.data.authorizationEnforced && !this.data.canReadScoreResults) return showActionIssue('forbidden');
      if (this._overview && this._overview.session && !orgSession.isCurrent(this._overview.session)) return showActionIssue('changed');
      const targetId = String(e.currentTarget.dataset.targetId || '').trim();
      const target = this._overview && this._overview.rows.find((item) => String(item.targetId || item.id) === targetId);
      if (!target || !this.data.currentActivityId) {
        return;
      }

      const pending = this.loadTargetScoreRecords(targetId, target);
      const visit = revealResultDrill(this);
      await pending;
      if (this.data.targetRecordRows.length) positionResultDrill(this, visit, true);
    },

    retryTargetScoreRecords() {
      const target = this.data.selectedResultTarget;
      if (!target || this.data.targetRecordLoading || !this.data.targetRecordError) return;
      if (this.data.authorizationEnforced && !this.data.canReadScoreResults) return showActionIssue('forbidden');
      const targetId = String(target.targetId || target.id || '');
      if (targetId && this.data.currentActivityId) return this.loadTargetScoreRecords(targetId, target);
    },

    async loadTargetScoreRecords(targetId, target, options = {}) {
      const organizationSnapshot = orgSession.getSnapshot();
      const activityId = this.data.currentActivityId;
      const requestToken = {};
      this.targetRecordLoadToken = requestToken;
      const current = () => {
        const selected = this.data.selectedResultTarget || {};
        return this._pageVisible !== false && this.targetRecordLoadToken === requestToken && String(selected.targetId || selected.id || '') === targetId
          && orgSession.isCurrent(organizationSnapshot) && this.data.currentActivityId === activityId;
      };
      const fail = error => {
        invalidateChangedOverview(this, error);
        this.setData({
          targetRecordLoading: false, targetRecordRows: [], targetRecordError: scoreResultNotice(error) || localeCopy.copy_6af651c0a8
        });
        if (options.afterRevoke) showRevokeRefreshError(error, localeCopy.copy_6af651c0a8);
      };
      this.setData({
        selectedResultTarget: Object.assign({}, target, { title: adminCopy.targetScoresTitle(target.name) }),
        targetRecordRows: [],
        targetRecordError: '',
        targetRecordCountText: '',
        targetRecordLoading: true
      });

      try {
        const result = await this.callCloud('getScoreResults', {
          activityId,
          timezone: this.data.systemConfig.timezone,
          dataType: 'targetRecords',
          targetId
        });

        if (!current()) return;
        if (!result || result.status !== 'success' || !Array.isArray(result.targetRecordRows)
          || containsRevokedRecord(this, result.targetRecordRows)) return fail(result);

        const groupNames = resultGroupLabels(this, result.targetRecordRows.map(item =>
          item.scorerHistoricalAssignmentUnavailable ? {} : {
            name: item.scorerWorkGroup || item.workGroup, departmentName: item.scorerDepartment
          }));
        const targetRows = result.targetRecordRows.map((item, index) => {
          const recordStatus = item.status === 'inactive' || item.excludedByRequireAll
            ? 'inactive'
            : item.status;
          return {
            ...item,
            submittedAtText: formatAuditTime(item.submittedAt, item.submittedAtReviewStatus),
            status: recordStatus,
            canViewDetail: (recordStatus === 'completed' || recordStatus === 'inactive') && !!item.recordId,
            departmentText: item.scorerHistoricalAssignmentUnavailable
              ? localeCopy.historicalAssignmentUnavailable
              : (item.scorerDepartment || localeCopy.copy_0fe86822a1),
            identityText: item.scorerHistoricalAssignmentUnavailable
              ? ''
              : (item.scorerIdentityCategory || item.scorerIdentity || localeCopy.copy_ad183b164d),
            workGroupText: groupNames[index] || '',
            statusClass: recordStatus === 'completed'
              ? 'status-completed'
              : (recordStatus === 'inactive' ? 'status-inactive' : 'status-pending'),
            scoreTagClass: recordStatus === 'completed'
              ? 'score-tag-completed'
              : (recordStatus === 'inactive' ? 'score-tag-inactive' : 'score-tag-pending')
          };
        });

        this.setData({
          targetRecordLoading: false,
          targetRecordCountText: String(targetRows.length),
          targetRecordRows: targetRows
        });
        return true;
      } catch (error) {
        if (current()) fail(error);
      }
    },

    closeTargetScoreRecords() {
      this.targetRecordLoadToken = '';
      this.setData({
        selectedResultTarget: null,
        targetRecordLoading: false,
        targetRecordError: '',
        targetRecordRows: []
      });
      returnFromResultDrill(this);
    },

    async openScoreRecordDetail(e) {
      if (this.data.authorizationEnforced && !this.data.canReadScoreResults) return showActionIssue('forbidden');
      const recordId = String(e.currentTarget.dataset.recordId || '').trim();
      if (!recordId || !this.data.currentActivityId) {
        return;
      }
      if (this._revokedScoreIds && this._revokedScoreIds.has(recordId)) return showActionIssue('changed');

      const organizationSnapshot = orgSession.getSnapshot();
      const activityId = this.data.currentActivityId;
      // 明细读取由弹窗自身展示进度。关闭时作废请求即可，不能占用写操作的切页锁。
      const requestToken = {};
      this.recordDetailLoadToken = requestToken;
      const current = () => this._pageVisible !== false && this.recordDetailLoadToken === requestToken && this.data.recordDetailPopupVisible
        && orgSession.isCurrent(organizationSnapshot) && this.data.currentActivityId === activityId;
      const showRecordDetailLoadError = error => {
        invalidateChangedOverview(this, error);
        this.closeScoreRecordDetail();
        appToast.showToast({ title: scoreResultNotice(error) || localeCopy.copy_0dce54533e, icon: 'none' });
      };
      this.setData({
        recordDetailPopupVisible: true,
        recordDetail: null
      });
      try {
        const result = await this.callCloud('getScoreResults', {
          activityId,
          timezone: this.data.systemConfig.timezone,
          dataType: 'recordDetail',
          recordId
        });

        if (!current()) return;
        const detail = result && result.status === 'success' && result.recordDetail;
        if (!detail || String(detail.recordId || '') !== recordId || !detail.scorer || !detail.target
          || !Array.isArray(detail.templates) || !detail.templates.length
          || detail.templates.some(template => !template || !Array.isArray(template.questions) || !template.questions.length)) {
          return showRecordDetailLoadError(result);
        }

        // 只有同名时才补上岗位。按记录定位提交时的标签，不用姓名关联历史资料。
        const rows = this.data.targetRecordRows || [];
        const row = rows.find(item => item.recordId === recordId);
        const showRole = row && row.scorerName && rows.some(other =>
          other.scorerKey !== row.scorerKey && other.scorerName === row.scorerName);
        const recordDetail = {
          ...detail,
          scorerRole: showRole ? { department: row.departmentText, identity: row.identityText, workGroup: row.workGroupText } : null,
          submittedAtText: formatAuditDetailTime(detail.submittedAt, detail.submittedAtReviewStatus),
          templates: detail.templates.map((template) => ({
            ...template,
            ...scoreRecordSummary(template, scoreCopy, scoringExtension.unknownRatio.fill.notScored),
            questions: template.questions.map((question) => ({
              ...question,
              expandKey: `${template.templateId}_${question.questionIndex}`,
              hasScoreLabel: !!question.scoreLabel,
              scoreLabelExpanded: false
            }))
          }))
        };

        this.setData({
          recordDetail,
          expandedScoreLabelMap: {}
        });
      } catch (error) {
        if (current()) showRecordDetailLoadError(error);
      }
    },

    closeScoreRecordDetail() {
      this.recordDetailLoadToken = '';
      this.setData({
        recordDetailPopupVisible: false,
        recordDetail: null,
        expandedScoreLabelMap: {}
      });
    },

    toggleScoreLabel(e) {
      const detail = e.detail || {};
      const dataset = e.currentTarget && e.currentTarget.dataset || {};
      const templateIndex = Number(detail.templateIndex === undefined ? dataset.templateIndex : detail.templateIndex);
      const questionIndex = Number(detail.questionIndex === undefined ? dataset.questionIndex : detail.questionIndex);
      const recordDetail = this.data.recordDetail;
      if (!recordDetail || !recordDetail.templates || !recordDetail.templates[templateIndex]) {
        return;
      }

      const templates = recordDetail.templates.map((template, currentTemplateIndex) => {
        if (currentTemplateIndex !== templateIndex) {
          return template;
        }
        return {
          ...template,
          questions: (template.questions || []).map((question, currentQuestionIndex) => {
            if (currentQuestionIndex !== questionIndex) {
              return question;
            }
            return {
              ...question,
              scoreLabelExpanded: !question.scoreLabelExpanded
            };
          })
        };
      });

      this.setData({
        recordDetail: {
          ...recordDetail,
          templates
        }
      });
    },

    resetCurrentResultRows(extra = {}) {
      const viewMode = (extra.resultFilters || this.data.resultFilters).viewMode || 'overview';
      this.setData({
        ...emptyResultRows(this), ...extra,
        resultPagination: {
          ...this.data.resultPagination,
          [viewMode]: { page: 0, pageSize: 0, hasMore: true, total: 0 }
        }
      });
    },

    resultPeopleOptions(result, key) {
      const filters = this.data.resultFilters;
      const full = [filters.department, filters.identity, filters.workGroup].every(isAllValue);
      // 筛选后的响应只含子集。缺少字典时仅使用本活动、本视图的授权结果，不拼接独立维度。
      if (result && (full || !this._resultChoices)) {
        const rows = (filters.viewMode === 'completion' ? result.scorerCompletionRows : result.overviewRows) || [];
        const options = result.filterOptions || {};
        const values = (names, field) => Array.from(new Set((names || []).concat(rows.map(row => row[field]))
          .filter(name => typeof name === 'string' && !isAllValue(name))));
        this._resultChoices = {
          key,
          departments: values(options.departments, 'department'),
          identities: values(options.identities, 'identity'),
          groups: namedGroups(rows.filter(row => !isAllValue(row.department) && !isAllValue(row.workGroup)))
        };
      }
      const available = this._resultChoices || {};
      const names = (list, alternate) => buildResultFilterOptions(list && list.length ? list.map(item => item.name) : alternate);
      return {
        departments: names(this.data.departmentList, available.departments),
        identities: names(this.data.identityList, available.identities),
        workGroups: this.buildWorkGroupFilterOptions()
      };
    },

    buildWorkGroupFilterOptions(department = this.data.resultFilters.department) {
      // 结果接口按部门名和组名筛选，先用授权目录还原归属，避免同名组串选。
      const departments = this.data.departmentList || [];
      const byId = new Map(departments.map(item => [item.id || item._id, item.name]));
      const byCode = new Map(departments.map(item => [item.code, item.name]));
      const names = new Set(departments.map(item => item.name));
      const rows = [];
      if (!departments.length || !(this.data.workGroupList || []).length) {
        for (const group of (this._resultChoices || {}).groups || []) {
          if (departments.length && !names.has(group.departmentName)) continue;
          if (!isAllValue(department) && group.departmentName !== department) continue;
          rows.push({ department: group.departmentName, workGroup: group.label });
        }
      }
      for (const item of this.data.workGroupList || []) {
        const name = item.departmentId ? byId.get(item.departmentId)
          : item.departmentCode ? byCode.get(item.departmentCode) : item.departmentName;
        if (!names.has(name) || isAllValue(name) || isAllValue(item.name)) continue;
        if (!isAllValue(department) && name !== department) continue;
        rows.push({ department: name, workGroup: item.name });
      }
      return [allWorkGroups(), ...namedGroups(rows).map(({ label, departmentName }) => ({ label, departmentName, value: label }))];
    },

    applyScoreResultFilters(extra = {}, boards) {
      const filters = extra.resultFilters || this.data.resultFilters || emptyResultFilters();
      const filterSignature = JSON.stringify([this.data.currentActivityId, filters]);
      if (this._overviewFilterSignature && this._overviewFilterSignature !== filterSignature) {
        this._overviewVisibleCount = 50;
      }
      this._overviewFilterSignature = filterSignature;
      if (!Number.isInteger(this._overviewVisibleCount) || this._overviewVisibleCount < 50) {
        this._overviewVisibleCount = 50;
      }
      const matches = (row) => {
        if (this.data.resultTargetKind === 'object' && filters.viewMode !== 'completion') return (isAllValue(filters.groupName) || row.groupName === filters.groupName) && (isAllValue(filters.sourceType) || (row.sourceType || 'custom') === filters.sourceType);
        if (!isAllValue(filters.department) && row.department !== filters.department) {
          return false;
        }
        if (!isAllValue(filters.identity) && row.identity !== filters.identity) {
          return false;
        }
        if (!isAllValue(filters.workGroup) && (row.workGroup || '') !== filters.workGroup) {
          return false;
        }
        return true;
      };

      const sortRows = (rows, scoreField) => {
        const nextRows = [...rows];
        const sortMode = filters.sortMode;
        nextRows.sort((a, b) => {
          if (sortMode === 'name_asc') {
            return String(a.name || '').localeCompare(String(b.name || ''), 'zh-CN');
          }
          if (sortMode === 'department_asc') {
            const depCompare = String(a.department || '').localeCompare(String(b.department || ''), 'zh-CN');
            return depCompare || String(a.name || '').localeCompare(String(b.name || ''), 'zh-CN');
          }
          if (sortMode === 'workGroup_asc') {
            const groupCompare = String(a.workGroup || '').localeCompare(String(b.workGroup || ''), 'zh-CN');
            return groupCompare || String(a.name || '').localeCompare(String(b.name || ''), 'zh-CN');
          }
          return Number(b[scoreField] || 0) - Number(a[scoreField] || 0);
        });
        return nextRows;
      };

      const overview = filters.viewMode === 'overview' && this._overview;
      const rankedRows = overview ? rankOverviewRows(overview.raw.filter(matches), filters.sortMode, overview.complete) : [];
      const groupNames = this.data.resultTargetKind === 'object' ? [] : resultGroupLabels(this,
        rankedRows.map(row => ({ name: row.workGroup, departmentName: row.department })));
      const overviewRows = rankedRows.map((row, index) => {
        const expected = Math.max(0, Math.floor(toNumber(row.expectedScorerCount, 0)));
        const submitted = Math.max(0, Math.floor(toNumber(row.submittedScorerCount, 0)));
        const safeSubmitted = expected ? Math.min(expected, submitted) : submitted;
        const rate = expected ? (safeSubmitted / expected) * 100 : 100;
        const percent = clampNumber(rate, 0, 100);
        const { hasFinalScore, displayRank: rank } = row;
        let noFinalScoreReason = '';
        if (!hasFinalScore && (row.objectiveItems || []).some(item => item.score == null)) {
          noFinalScoreReason = objectiveCopy.missingResult;
        } else if (!hasFinalScore && row.finalScoreStatus === 'evaluations_incomplete') {
          noFinalScoreReason = scoringExtension.unknownRatio.results.evaluationsIncomplete({
            evaluationCount: Math.max(1, Math.floor(Number(row.missingComponentCount) || 1))
          });
        }
        return {
          ...row,
          workGroupLabel: groupNames[index] || '',
          targetKind: row.targetKind || this.data.resultTargetKind,
          sourceTypeLabel: scoringExtension.sourceTypes[row.sourceType] || scoringExtension.customObjects,
          hasFinalScore,
          noFinalScoreReason,
          finalScoreDisplay: hasFinalScore
            ? formatScoreFixed3(row.finalScore)
            : scoringExtension.unknownRatio.results.noFinalScore,
          rankDisplay: rank
            ? (rank === 1 ? adminCopy.rankMedalGold : (rank === 2 ? adminCopy.rankMedalSilver : (rank === 3 ? adminCopy.rankMedalBronze : rank)))
            : '—',
          rankTone: rank === 1 ? 'gold' : (rank === 2 ? 'silver' : (rank === 3 ? 'bronze' : 'normal')),
          progressText: `${safeSubmitted}/${expected}`,
          progressPercentText: `${Math.round(percent)}%`,
          progressFillStyle: buildProgressFillStyle(percent)
        };
      });
      if (overview) overview.rows = overviewRows;
      const raw = this.data.scoreResultsRaw;
      const calculationRows = filters.viewMode === 'calculation' ? sortRows((raw.calculationRows || []).filter(matches), 'contributionScore') : [];
      const detailRows = filters.viewMode === 'detail' ? sortRows((raw.detailRows || []).filter(matches), 'weightedScore') : [];
      const recordRows = filters.viewMode === 'records' ? sortRows((raw.recordRows || []).filter(matches), 'submittedAt') : [];
      const backendBoards = filters.viewMode === 'completion' && boards && boards.departments || [];
      const completionBoards = backendBoards.map((item) => {
        const percent = item.memberCount
          ? clampNumber((item.completedCount / item.memberCount) * 100, 0, 100)
          : 100;
        return {
          ...item,
          completionRate: Number(percent.toFixed(2)),
          completionText: `${item.completedCount}/${item.memberCount}`,
          progressPercentText: `${Math.round(percent)}%`,
          progressFillStyle: buildProgressFillStyle(percent),
          scorerRows: undefined
        };
      }).sort((a, b) => {
        const rateDiff = Number(b.completionRate || 0) - Number(a.completionRate || 0);
        if (rateDiff !== 0) return rateDiff;
        return String(a.groupName || '').localeCompare(String(b.groupName || ''), 'zh-CN');
      });
      const overviewVisibleRows = overviewRows.slice(0, this._overviewVisibleCount).map(overviewCard);

      this.setData({
        ...extra,
        resultOverviewTotal: overviewRows.length,
        resultOverviewRenderedCount: overviewVisibleRows.length,
        scoreResultsView: {
          linkBatch: overview && overview.loadToken || 0,
          overviewVisibleRows,
          calculationRows,
          detailRows,
          recordRows,
          scorerCompletionRows: [],
          completionBoards: {
            departments: completionBoards
          }
        }
      });
    },

    loadMoreOverviewRows() {
      if (!currentOverview(this, this._overview) || this._pendingOverview) return;
      const rows = this._overview.rows;
      const visibleRows = this.data.scoreResultsView.overviewVisibleRows || [];
      if (visibleRows.length >= rows.length) return;
      this._overviewVisibleCount = Math.min(rows.length, visibleRows.length + 50);
      const patch = { resultOverviewRenderedCount: this._overviewVisibleCount };
      for (let index = visibleRows.length; index < this._overviewVisibleCount; index++) {
        patch[`scoreResultsView.overviewVisibleRows[${index}]`] = overviewCard(rows[index]);
      }
      this.setData(patch);
    },

    async toggleDepartmentScorers(e) {
      const { groupName } = e.currentTarget.dataset;
      if (!groupName || !this.data.currentActivityId) return;

      if (this.data.selectedCompletionDepartment === groupName) {
        this.closeDepartmentScorers();
        return;
      }

      const activityId = this.data.currentActivityId;
      const request = orgSession.beginRequest(this, 'departmentScorers');
      const current = () => this.data.selectedCompletionDepartment === groupName
        && this.data.currentActivityId === activityId && orgSession.isRequestCurrent(this, request);

      this.setData({
        selectedCompletionDepartment: groupName,
        departmentScorerLoading: true,
        departmentScorerRows: []
      });
      const visit = revealResultDrill(this);

      try {
        const result = await this.callCloud('getScoreResults', {
          activityId,
          timezone: this.data.systemConfig.timezone,
          dataType: 'completion',
          departmentName: groupName,
          filters: {
            department: this.data.resultFilters.department,
            identity: this.data.resultFilters.identity,
            workGroup: this.data.resultFilters.workGroup,
              groupName: this.data.resultFilters.groupName || localeCopy.copy_31d4595959, sourceType: this.data.resultFilters.sourceType || localeCopy.copy_31d4595959
          }
        });

        if (!current()) return;

        if (result.status !== 'success') {
          appToast.showToast({ title: scoreResultNotice(result) || localeCopy.copy_e52119b17e, icon: 'none' });
          this.setData({ departmentScorerLoading: false });
          return;
        }

        const rows = departmentScorerRows(this, result.scorerCompletionRows || [], groupName);

        this.setData({
          departmentScorerRows: rows,
          departmentScorerLoading: false
        });
        if (rows.length) positionResultDrill(this, visit, true);
      } catch (error) {
        if (!current()) return;
        appToast.showToast({ title: scoreResultNotice(error) || localeCopy.copy_5b26233f5a, icon: 'none' });
        this.setData({ departmentScorerLoading: false });
      }
    },

    closeDepartmentScorers() {
      orgSession.beginRequest(this, 'departmentScorers');
      if (this.data.scorerTargetPopupVisible) this.closeScorerTargetPopup();
      this.setData({
        selectedCompletionDepartment: '',
        departmentScorerLoading: false,
        departmentScorerRows: []
      });
      returnFromResultDrill(this);
    },

    openScorerTargetPopup(e) {
      return this.loadScorerTargets(e.currentTarget.dataset.scorerKey);
    },

    async loadScorerTargets(scorerKey, afterRevoke = false) {
      if (!scorerKey || !this.data.currentActivityId) return;

      const activityId = this.data.currentActivityId;
      this._currentScorerKey = scorerKey;
      const request = orgSession.beginRequest(this, 'scorerTargetPopup');
      const current = () => this.data.scorerTargetPopupVisible
        && this.data.currentActivityId === activityId && orgSession.isRequestCurrent(this, request);

      const scorerRow = (this.data.departmentScorerRows || []).find((item) => item.scorerKey === scorerKey);
      const scorerName = scorerRow ? scorerRow.scorerName : scorerKey;
      const fail = (error, fallback) => {
        if (!current()) return;
        this.closeScorerTargetPopup();
        if (afterRevoke) showRevokeRefreshError(error, localeCopy.copy_e52119b17e);
        else appToast.showToast({ title: scoreResultNotice(error) || fallback, icon: 'none' });
      };

      this.setData({
        scorerTargetPopupVisible: true,
        scorerTargetPopupTitle: localeFormat(localeCopy.copy_abb0a3f46c, [scorerName]),
        scorerTargetPopupLoading: true,
        scorerTargetPopupRows: []
      });

      try {
        const result = await this.callCloud('getScoreResults', {
          activityId,
          timezone: this.data.systemConfig.timezone,
          dataType: 'scorerTargets',
          scorerKey
        });

        if (!current()) return;

        if (!result || result.status !== 'success' || !Array.isArray(result.scorerTargetRows)
          || containsRevokedRecord(this, result.scorerTargetRows)) {
          return fail(result, localeCopy.copy_e52119b17e);
        }

        const targets = result.scorerTargetRows || [];
        const groupNames = this.data.resultTargetKind === 'object' ? [] : resultGroupLabels(this,
          targets.map(item => item.targetHistoricalAssignmentUnavailable
            ? {} : { name: item.targetWorkGroup, departmentName: item.targetDepartment }));
        const rows = targets.map((item, index) => ({
          ...item,
          resultTags: this.data.resultTargetKind === 'object' || item.targetHistoricalAssignmentUnavailable ? [] : roleTags({
            departmentName: item.targetDepartment, identityCategoryName: item.targetIdentityCategory || item.targetIdentity,
            workGroupName: item.targetWorkGroup
          }).map(tag => tag.kind === 'workGroup' ? { ...tag, text: groupNames[index] } : tag),
          detailText: this.data.resultTargetKind === 'object' ? [item.targetGroupName || item.groupName, scoringExtension.sourceTypes[item.targetSourceType || item.sourceType] || scoringExtension.customObjects].filter(Boolean).join(' / ') : item.targetHistoricalAssignmentUnavailable
            ? localeCopy.historicalAssignmentUnavailable
            : localeCopy.copy_2b4df49497
        }));

        this.setData({
          scorerTargetPopupRows: rows,
          scorerTargetPopupLoading: false
        });
        return true;
      } catch (error) {
        fail(error, localeCopy.copy_f6a9d3621a);
      }
    },

    closeScorerTargetPopup() {
      orgSession.beginRequest(this, 'scorerTargetPopup');
      this._currentScorerKey = '';
      this.setData({
        scorerTargetPopupVisible: false,
        scorerTargetPopupTitle: '',
        scorerTargetPopupLoading: false,
        scorerTargetPopupRows: []
      });
    },

    openScorerTargetRecordDetail(e) {
      const recordId = String(e.currentTarget.dataset.recordId || '').trim();
      if (!recordId || !this.data.scorerTargetPopupVisible || this.data.scorerTargetPopupLoading
        || !this.data.scorerTargetPopupRows.some(row => row.recordId === recordId)) return;
      return this.openScoreRecordDetail(e);
    },

    onResultFilterChange(e) {
      if (this._pageVisible === false || (this.data.activeTab && this.data.activeTab !== 'results')) return;
      const { field } = e.currentTarget.dataset;
      const { value } = e.detail;
      const optionsMap = {
        groupName: this.data.resultObjectGroupOptions, sourceType: this.data.resultObjectSourceOptions,
        department: this.data.resultFilterOptions.departments,
        identity: this.data.resultFilterOptions.identities,
        workGroup: this.data.resultFilterOptions.workGroups,
        viewMode: (this.data.resultViewOptions || []).map((item) => item.label),
        sortMode: (this.data.resultSortOptions || []).map((item) => item.label)
      };
      const rawOptions = optionsMap[field] || [];
      const pickedLabel = rawOptions[Number(value)] || localeCopy.copy_31d4595959;

      const patch = {};
      let nextValue = pickedLabel;
      if (field === 'workGroup') {
        const department = e.currentTarget.dataset.department;
        if (department !== undefined && department !== this.data.resultFilters.department) return;
        const current = this.buildWorkGroupFilterOptions()[Number(value)];
        if (!current || current.label !== pickedLabel.label || current.departmentName !== pickedLabel.departmentName) {
          return showActionIssue('changed');
        }
        nextValue = pickedLabel.label;
      }
      if (field === 'viewMode') {
        nextValue = (this.data.resultViewOptions[Number(value)] || {}).value || 'overview';
        patch.resultViewLabel = (this.data.resultViewOptions[Number(value)] || {}).label || localeCopy.copy_a6f7e5f124;
      }
      if (field === 'sortMode') {
        if (this.data.resultFilters.viewMode === 'completion') return;
        nextValue = (this.data.resultSortOptions[Number(value)] || {}).value || 'score_desc';
        patch.resultSortLabel = (this.data.resultSortOptions[Number(value)] || {}).label || localeCopy.copy_60c630a885;
      }

      const nextFilters = {
        ...this.data.resultFilters,
        [field]: nextValue
      };

      if (field === 'viewMode' && this.data.resultTargetKind === 'object') {
        // 对象分组和来源属于被评对象，部门、身份、职能组属于完成情况中的评分人。
        if (nextValue === 'completion') {
          nextFilters.groupName = nextFilters.sourceType = localeCopy.copy_31d4595959;
        } else {
          nextFilters.department = nextFilters.identity = nextFilters.workGroup = localeCopy.copy_31d4595959;
        }
      }
      if (field === 'department' && nextValue !== this.data.resultFilters.department) {
        nextFilters.workGroup = localeCopy.copy_31d4595959;
      }
      if (field === 'workGroup' && pickedLabel.departmentName) {
        nextFilters.department = pickedLabel.departmentName;
      }

      const resetOverview = nextFilters.viewMode === 'overview'
        && Object.keys(nextFilters).some(key => nextFilters[key] !== this.data.resultFilters[key]);
      patch.resultFilters = nextFilters;
      if (resetOverview) patch.resultOverviewScrollTop = this.data.resultOverviewScrollTop ? 0 : 0.1;
      if (field === 'sortMode' && nextFilters.viewMode === 'overview') {
        // 正在刷新的响应与排序无关。继续等同一批数据，回来时按最新选项展示。
        const pending = this._pendingOverview;
        if (currentOverview(this, pending) && pending.current()) {
          pending.sortChanged = true;
          patch['loadingMap.results'] = true;
          this.setData({ ...clearResultDrill(this), ...patch });
          return;
        }
        // 仅在刚刚读取的完整名单上重排，不续期，也不重新计算看板。
        const overview = this._overview;
        const age = overview && Date.now() - overview.startedAt;
        if (!pending && currentOverview(this, overview) && overview.complete && age >= 0 && age < SORT_FRESH_MS
          && this._scoreResultsLoadedKey === overview.key && this._scoreResultsLoadedAt >= overview.startedAt) {
          this.applyScoreResultFilters({ ...clearResultDrill(this), ...patch });
          return;
        }
      }
      patch['resultFilterOptions.workGroups'] = this.buildWorkGroupFilterOptions(nextFilters.department);
      if (field === 'viewMode') this._resultDashboardKey = '';
      this.resetCurrentResultRows(patch);
      this.loadScoreResults({ append: false });
    },

    exportScoreResultsUnified(e) {
      const report = e.currentTarget.dataset.report;
      if (!this.data.currentActivityId) {
        appToast.showToast({ title: localeCopy.copy_4e36c10a9e, icon: 'none' });
        return;
      }

      const request = orgSession.beginRequest(this, 'scoreResultsExportChoice');
      const activityId = this.data.currentActivityId;
      appToast.showActionSheet({
        itemList: [localeCopy.copy_7ffcbc33aa, localeCopy.copy_5503123f4c],
        success: res => {
          if (!orgSession.isRequestCurrent(this, request) || this.data.currentActivityId !== activityId) return;
          const format = res.tapIndex === 0 ? 'csv' : 'excel';
          this._doExportScoreResults(report, format);
        }
      });
    },

    async _doExportScoreResults(report, format) {
      if (this.data.authorizationEnforced && !(report === 'completion' ? this.data.canExportScoreTasks : this.data.canExportScoreResults)) return showActionIssue('forbidden');
      const request = orgSession.beginRequest(this, 'scoreResultsExport:' + report);
      const activityId = this.data.currentActivityId;
      const current = () => orgSession.isRequestCurrent(this, request) && this.data.currentActivityId === activityId;
      this.setLoading('export_' + report, true);
      try {
        const result = await this.callCloud('exportScoreResults', {
          activityId,
          timezone: this.data.systemConfig.timezone,
          reportType: report,
          format,
          exportEncoding: format === 'csv' ? 'csv-utf8-bom' : 'xlsx-numeric',
          filters: {
            department: this.data.resultFilters.department,
            identity: this.data.resultFilters.identity,
            workGroup: this.data.resultFilters.workGroup,
              groupName: this.data.resultFilters.groupName || localeCopy.copy_31d4595959, sourceType: this.data.resultFilters.sourceType || localeCopy.copy_31d4595959
          }
        });

        if (!current()) return;
        if (result.status === 'too_large') {
          appToast.showModal({
            content: scoringExtension.exportTooLarge({
              rowCount: Math.max(0, Math.floor(Number(result.rowCount) || 0)),
              maxAllowed: Math.max(0, Math.floor(Number(result.maxAllowed) || 0))
            }),
            showCancel: false
          });
          return;
        }
        if (result.status !== 'success' || !result.fileContent || !result.fileName) {
          invalidateChangedOverview(this, result);
          appToast.showToast({ title: scoreResultNotice(result, true) || localeCopy.copy_2b61466286, icon: 'none' });
          return;
        }

        saveAndShareFile(result.fileContent, result.fileName, result.extension || 'csv');
      } catch (error) {
        if (!current() || (error && error.silent)) return;
        invalidateChangedOverview(this, error);
        appToast.showToast({ title: scoreResultNotice(error, true) || localeCopy.copy_2b61466286, icon: 'none' });
      } finally {
        if (orgSession.isRequestCurrent(this, request)) this.setLoading('export_' + report, false);
      }
    },

    async refreshRevokedScore(id) {
      const selected = this.data.selectedResultTarget;
      const targetId = selected && String(selected.targetId || selected.id);
      const department = this.data.selectedCompletionDepartment;
      const scorerKey = this.data.scorerTargetPopupVisible && this._currentScorerKey;
      if (!this._revokedScoreIds) this._revokedScoreIds = new Set();
      this._revokedScoreIds.add(id);
      invalidateResultDrill(this);
      this._scoreResultsLoadedKey = '';
      this._scoreResultsLoadedAt = 0;
      this.setData({
        recordDetailPopupVisible: false, recordDetail: null, expandedScoreLabelMap: {},
        resultDashboard: null, 'scoreResultsRaw.stats': {},
        targetRecordRows: [], targetRecordCountText: '', targetRecordLoading: !!targetId,
        departmentScorerRows: [], departmentScorerLoading: !!department,
        scorerTargetPopupRows: [], scorerTargetPopupLoading: !!scorerKey
      });
      const result = await this.loadScoreResults({ nocache: true, afterRevoke: true });
      if (!result) return;
      const currentTarget = this.data.selectedResultTarget;
      if (targetId && currentTarget && String(currentTarget.targetId || currentTarget.id) === targetId) {
        const target = this._overview && this._overview.rows.find(row => String(row.targetId || row.id) === targetId);
        if (!target) this.closeTargetScoreRecords();
        else return this.loadTargetScoreRecords(targetId, target, { afterRevoke: true });
      }
      if (department && this.data.selectedCompletionDepartment === department) {
        // 主看板已带回同一筛选下的完整名单，沿用部门查询的排序，不再重算一次整场。
        const board = this.data.scoreResultsView.completionBoards.departments.find(row => row.groupName === department);
        const scorers = (result.scorerCompletionRows || []).filter(row => String(row.department || '').trim() === department);
        if (!board || scorers.length < board.memberCount) {
          this.closeDepartmentScorers();
          if (board) {
            showRevokeRefreshError(null, localeCopy.copy_5b26233f5a);
            return;
          }
          return true;
        }
        const rows = departmentScorerRows(this, scorers, department).sort((a, b) =>
          b.pendingCount - a.pendingCount || String(a.scorerName).localeCompare(String(b.scorerName), 'zh-CN'));
        this.setData({ departmentScorerRows: rows, departmentScorerLoading: false });
        if (scorerKey && this.data.scorerTargetPopupVisible && this._currentScorerKey === scorerKey) {
          if (rows.some(row => row.scorerKey === scorerKey)) return this.loadScorerTargets(scorerKey, true);
          this.closeScorerTargetPopup();
        }
      }
      return true;
    },

    async revokeScoreRecord(e) {
      const detail = e.detail || {};
      const dataset = e.currentTarget && e.currentTarget.dataset || {};
      const id = String(detail.id || dataset.id || '').trim();
      const key = 'revoke_' + id;
      if (!id || (this.data.loadingMap || {})[key]) return;
      if (!this.data.canRevokeScoreRecords) return showActionIssue('forbidden');
      const activityId = this.data.currentActivityId;
      const request = orgSession.beginRequest(this, 'scoreRecordRevoke');
      const current = () => this._pageVisible !== false && this.data.activeTab === 'results'
        && this.data.currentActivityId === activityId && orgSession.isRequestCurrent(this, request);
      const viewing = () => this.data.recordDetailPopupVisible && this.data.recordDetail
        && this.data.recordDetail.recordId === id;
      if (!current() || !viewing()) return;
      this.setLoading(key, true);
      let revoked = false;
      try {
        const confirm = await new Promise((resolve) => {
          appToast.showModal({
            title: localeCopy.copy_a000713b84,
            content: localeCopy.copy_7647264e2a,
            confirmText: localeCopy.copy_d6c748ac95,
            cancelText: localeCopy.copy_4b213fd88a,
            success: (res) => resolve(!!res.confirm),
            fail: () => resolve(false)
          });
        });
        if (!confirm || !current() || !viewing()) return;
        if (!this.data.canRevokeScoreRecords) return showActionIssue('forbidden');
        this._scoreResultsLoadedKey = '';
        this._scoreResultsLoadedAt = 0;
        const result = await this.callCloud('revokeScoreRecord', { recordId: id });
        if (!current()) return;
        if (result.status !== 'success') {
          appToast.showToast({ title: result.message || localeCopy.copy_8351ecc192, icon: 'none' });
          return;
        }
        revoked = true;
        const refreshed = await this.refreshRevokedScore(id);
        if (current() && refreshed) appToast.showToast({ title: localeCopy.copy_d08849e510, icon: 'success' });
      } catch (error) {
        if (!current() || error.silent) return;
        if (revoked) {
          this.clearScoreResultsState(null, { keepFilters: true });
          showRevokeRefreshError(error, localeCopy.copy_c59ab1ce4a);
        } else appToast.showToast({ title: localeCopy.copy_8351ecc192, icon: 'none' });
      } finally {
        this.setLoading(key, false);
      }
    }
  }
});
