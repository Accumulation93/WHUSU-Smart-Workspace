const appToast = require('../../../../utils/appToast');
const localeCopy = require('../../package-resources/locales/zh-CN/generated/subpackages/scoring/pages/score/score');
const homeCopy = require('../../../../locales/zh-CN/home').text;
const scoringExtension = require('../../package-resources/locales/zh-CN/scoringExtension');
const feedbackCopy = require('../../../../locales/zh-CN/requestFeedback');
const navigationCopy = require('../../../../locales/zh-CN/generated/utils/trustedNavigation');
const navbarCopy = require('../../../../locales/zh-CN/uiNavbar');
const { callFunction, showShortToast } = require('../../../../utils/api');
const orgSession = require('../../../../utils/orgSession');
const authContext = require('../../../../utils/authContext');
const { navigateToTrustedRoute } = require('../../../../utils/trustedNavigation');
const { createScoreSignature, isScoreDraftDirty } = require('./scoreDraftGuard');
const { getNavigationBarMetrics } = require('../../../../utils/navigationBarMetrics');
const { getSystemDate } = require('../../../../utils/dateTime');
const scoreOptionsTool = require('../../package-resources/utils/scoringScoreOptions');

const participantTags = require('../participantTags');
const { scoreFillSummary, unknownLimitReview } = require('../../package-resources/utils/scoreFillSummary');
const { scoreReviewValue, reviewScoreRevision } = require('../../utils/scoreRevisionReview');
const reviewCopy = scoringExtension.scoreReview;

function previousScoringTasks() {
  const pages = typeof getCurrentPages === 'function' ? getCurrentPages() : [];
  const tasks = pages[pages.length - 2];
  return tasks && tasks.route === 'subpackages/workspace/pages/home/home' &&
    tasks.data.managementSubApp === 'scoring' && tasks.data.activeTab === 'scoring' &&
    tasks.data.activeRole === 'user' && orgSession.isCurrent(tasks._orgContextSnapshot) ? tasks : null;
}

function decorateParticipant(item) {
  const row = Object.assign({}, item || {});
  // 姓名下方已经分行列出部门、身份和职能组，补充其余信息即可。
  row.roleTags = participantTags(row, localeCopy).filter(tag => {
    if (tag.kind === 'department') return !row.department;
    if (tag.kind === 'identity') return !row.identity;
    if (tag.kind === 'workGroup') return !row.workGroup;
    return true;
  });
  return row;
}

// 版本递增也可能来自另一个终端。回读必须是同一场评分的完整答案。
function confirmsScoreSubmission(result, payload, questions) {
  const record = result.existingRecord || {};
  const bundle = result.templateBundle || {};
  const target = result.target || {};
  const scorer = result.scorer || {};
  const revision = Number(record.revisionNumber);
  if (result.status !== 'success' || !record.id || !Number.isSafeInteger(revision) ||
      revision <= payload.existingRecordRevision ||
      (payload.existingRecordId && record.id !== payload.existingRecordId) ||
      !payload.activityId || (result.currentActivity || {}).id !== payload.activityId ||
      !payload.targetId || (target.assignmentId || target.objectId || target.id) !== payload.targetId ||
      !(payload.scorerAssignmentId || payload.scorerId) ||
      (scorer.assignmentId || scorer.id) !== (payload.scorerAssignmentId || payload.scorerId) ||
      !payload.templateConfigSignature || (result.rule || {}).templateConfigSignature !== payload.templateConfigSignature ||
      record.templateConfigSignature !== payload.templateConfigSignature ||
      bundle.degraded || !Array.isArray(bundle.questions) ||
      !payload.answers.length || bundle.questions.length !== payload.answers.length) return false;
  return payload.answers.every((answer, index) => {
    const row = bundle.questions[index];
    return row && questions[index] && row.templateId === questions[index].templateId &&
      row.questionIndex === questions[index].index &&
      row.globalQuestionIndex === answer.questionIndex && row.isUnknown === answer.isUnknown &&
      (typeof row.score === 'number' || (typeof row.score === 'string' && row.score.trim() !== '')) &&
      Number(row.score) === answer.score;
  });
}

function isStepAligned(value, startValue, stepValue) {
  if (!Number.isFinite(stepValue) || stepValue <= 0) {
    return true;
  }

  const diff = (value - startValue) / stepValue;
  return Math.abs(diff - Math.round(diff)) < 1e-8;
}

function getQuickScores(minValue, maxValue, startValue, stepValue) {
  // 按原有千分位精度计算合法分值序号，避免逐个累加时漏掉末值。
  const numbers = [minValue, maxValue, startValue, stepValue].map(Number);
  const units = numbers.map(value => Math.round(value * 1000));
  if (units.some((value, i) => !Number.isSafeInteger(value) || Math.abs(numbers[i] - value / 1000) > 1e-8)) return [];
  const [min, max, start, step] = units;
  if (step <= 0 || start > max || min > max) return [];
  const first = start + Math.max(0, Math.ceil((min - start) / step)) * step;
  const intervals = Math.floor((max - first) / step);
  if (!Number.isSafeInteger(intervals) || intervals < 0) return [];
  const last = first + intervals * step;
  const limit = 25;
  if (intervals < limit) {
    return Array.from({ length: intervals + 1 }, (_, i) => String((first + i * step) / 1000));
  }

  // 密集区间保留首尾，中间用十进制常用刻度取最近的合法分值，零分可用时始终保留。
  let tick;
  for (let scale = 1; !tick; scale *= 10) {
    tick = [scale, 2 * scale, 5 * scale].find(size =>
      Math.ceil(last / size) - Math.floor(first / size) - 1 <= limit - 2);
  }
  const values = [first];
  for (let mark = (Math.floor(first / tick) + 1) * tick; mark < last; mark += tick) {
    const value = first + Math.round((mark - first) / step) * step;
    if (value > values[values.length - 1] && value < last) values.push(value);
  }
  values.push(last);
  return values.map(value => String(value / 1000));
}

// “不了解”暂存旧分供取消恢复，任何输入都只能从当前可见分值开始。
function visibleInputScore(question) {
  return question && !question.isUnknown && question.score != null ? String(question.score).trim() : '';
}

function validateQuestion(question) {
  question = question || {};
  if (question.allowUnknown === true && question.isUnknown === true) {
    return { ok: true, errorText: '' };
  }
  let rawScore = String(question.score == null ? '' : question.score).trim();
  if (!rawScore) {
    return { ok: false, errorText: question.isDiscrete ? scoringExtension.scoreOptions.fill.invalid : localeCopy.copy_f35088610d };
  }

  let score = Number(rawScore);
  if (Number.isNaN(score)) {
    return { ok: false, errorText: localeCopy.copy_3e1280ac6e };
  }

  const scoreOptions = scoreOptionsTool.storedScoreOptions(question.scoreOptions);
  if (scoreOptions.length) {
    return scoreOptionsTool.scoreMatchesOptions(score, scoreOptions)
      ? { ok: true, errorText: '' }
      : { ok: false, errorText: scoringExtension.scoreOptions.fill.invalid };
  }

  if (score < Number(question.startValue)) {
    return { ok: false, errorText: localeCopy.copy_2c050ec0b6 };
  }

  if (score < Number(question.minValue) || score > Number(question.maxValue)) {
    return { ok: false, errorText: localeCopy.copy_0e293b9410 };
  }

  if (!isStepAligned(score, Number(question.startValue), Number(question.stepValue))) {
    return { ok: false, errorText: localeCopy.copy_39c11e023a };
  }

  return { ok: true, errorText: '' };
}

function normalizeQuestion(item) {
  item = item || {};
  const scoreOptions = scoreOptionsTool.storedScoreOptions(item.scoreOptions);
  return {
    id: item.id,
    index: Number(item.questionIndex),
    templateId: item.templateId,
    templateName: item.templateName,
    templateWeight: Number(item.templateWeight),
    templateUnknownRatioRules: Array.isArray(item.templateUnknownRatioRules) ? item.templateUnknownRatioRules : [],
    templateSortOrder: Number(item.templateSortOrder),
    showTemplateHeader: !!item.showTemplateHeader,
    question: item.question,
    questionWeight: Number(item.questionWeight || 1),
    allowUnknown: item.allowUnknown === true,
    scoreLabel: item.scoreLabel,
    minValue: Number(item.minValue),
    startValue: Number(item.startValue),
    maxValue: Number(item.maxValue),
    stepValue: Number(item.stepValue),
    scoreOptions,
    isDiscrete: scoreOptions.length > 0,
    score: item.isUnknown !== true && item.score != null ? item.score : '',
    isUnknown: item.isUnknown === true,
    quickScores: scoreOptions.length
      ? scoreOptions.map(scoreOptionsTool.formatScoreNumber)
      : getQuickScores(item.minValue, item.maxValue, item.startValue, item.stepValue),
    errorText: '',
    touched: false
  };
}

function computeSummaries(questionList, readOnly = false) {
  const { groups, total } = scoreFillSummary(questionList, question => ({
    unknown: question.isUnknown === true,
    score: !question.isUnknown && (readOnly || validateQuestion(question).ok) ? question.score : null
  }), localeCopy, scoringExtension.unknownRatio.fill.notScored, readOnly);

  const newList = questionList.slice();
  const templateSummaries = Array.from(groups.values());
  for (const info of templateSummaries) {
    const recordRule = info.unknownRatioRules.find(rule => rule.scopeType === 'record');
    newList[info.lastIndex] = { ...questionList[info.lastIndex],
      showTemplateFooter: true,
      templateFooterAllUnknown: info.allUnknown,
      templateFooterScore: info.totalScore,
      templateFooterMax: info.totalMax,
      templateFooterText: info.text,
      templateFooterNote: info.note,
      templateFooterUnknownCount: info.unknownCount,
      templateFooterUnknownEligibleCount: info.unknownEligibleCount,
      templateFooterUnknownPercent: info.unknownPercent,
      templateFooterUnknownRatioLimit: recordRule ? Number(recordRule.maxPercent) : null
    };
  }
  return {
    questionList: newList, templateSummaries,
    pageTotalText: total.text, pageTotalNote: total.note,
    pageAllUnknown: total.allUnknown, pageTotalScore: total.totalScore, pageTotalMax: total.totalMax
  };
}

// 共用键盘按渲染时的题号处理；实体键与快捷分值校验后会直接调用翻题或退格。
function isCurrentPanelTap(page, event) {
  if (page._pageActive === false || page.data.submitting) return false;
  if (!event) return true;
  const dataset = event.currentTarget && event.currentTarget.dataset;
  return !!dataset && Number(dataset.questionIndex) === page.data.currentQuestionIndex;
}

// 换题总是从题头读起。只有直接操作录分区才跟随输入和错误提示。
function jumpToQuestion(page, index) {
  page.syncCurrentQuestion(index);
  page.scrollToQuestion(index);
}

function turnQuestion(page, event, offset) {
  // 只读和加载状态下不渲染翻题栏，旧按键不能打断阅读或移动下一张表单。
  if (page.data.readOnly || page.data.loading || page.data.loadFailed || !isCurrentPanelTap(page, event)) return;
  const index = page.data.currentQuestionIndex + offset;
  if (index < 0 || index >= page.data.questionList.length) return;
  jumpToQuestion(page, index);
}

function questionViewportTop(pane, sticky, navTopPx) {
  const navBottom = Math.max(pane.top, navTopPx || 0);
  // 吸顶条进场前可能仍在导航后方，按展开后的实际高度预留一次。
  return sticky ? Math.max(navBottom + sticky.height, sticky.bottom) : navBottom;
}

function showReadOnlyNotice(data) {
  if (data.submissionReview) return true;
  if (!data.readOnly) return false;
  showShortToast(data.existingRecordText || localeCopy.historicalReadOnlyTap);
  return true;
}

function showActivityOpenFailure() {
  appToast.showModal({ title: feedbackCopy.incompleteTitle, content: navigationCopy.copy_4becb061c6, showCancel: false });
}

Page({
  behaviors: [require('../../../../utils/operationEvents').use('collapseKeyboard expandKeyboard focusQuestion goToNext goToPrevious loadScoringActivities onDiscreteScoreTap onLoad onQuickScoreTap retryLoadScoreForm submitScore toggleKeyboardMode toggleUnknown')],
  // 顶栏高度：顶栏自绘后 100vh 是整屏高度，横竖屏切换要重算页面容器的补偿高度。
  applyNavigationBarMetrics() {
    this.setData({ navTopPx: getNavigationBarMetrics().totalHeight });
  },

  onResize() {
    this.applyNavigationBarMetrics();
    const scroll = this._questionScroll;
    const index = this.data.currentQuestionIndex;
    if (this.data.readOnly || this.data.loading || !this.data.questionList.length) return;
    // 手动滑动已接管位置；旋转时不能把正在读的题头重新定位到输入区。
    if (scroll && scroll.index !== index) return;
    if (scroll && !scroll.onlyIfCovered) this.scrollToQuestion(index);
    else if (!this.data.submissionReview && !this._manualKeyboardCollapsed) this.scrollToQuestion(index, true);
  },

  data: {
    navigationTitle: localeCopy.navigationTitle,
    navTopPx: 0,
    localeCopy,
    loading: true,
    loadFailed: false,
    loadErrorText: '',
    scorer: null,
    target: null,
    showStickyTarget: false,
    currentActivity: null,
    scoringActivities: [],
    scoringActivitiesLoading: false,
    scoringActivitiesError: '',
    scoringExtension,
    submissionNotice: '',
    scoreDraftDirty: false,
    currentActivityText: localeCopy.copy_400aa44fd7,
    unknownRatioPolicies: [],
    questionList: [],
    questionScrollTop: 0,
    questionSlide: true,
    currentQuestionIndex: 0,
    currentQuestion: null,
    quickScoreRows: [],
    quickScoreDigits: 0,
    keyboardCollapsed: false,
    keyboardMode: 'quick',
    submitting: false,
    submissionReview: '',
    submissionActionText: '',
    existingRecordId: '',
    existingRecordRevision: 0,
    existingRecordText: '',
    readOnly: false,
    degradedHistory: false,
    pageTotalText: '',
    pageTotalNote: '',
    templateSummaries: [],
    pageAllUnknown: false,
    pageTotalScore: 0,
    pageTotalMax: 0,
    physicalInputValue: '',
    physicalInputFocus: false,
    physicalInputSession: 0,
    physicalKeyActive: ''
  },

  syncCurrentQuestion: function (nextIndex) {
    let idx = Number.isInteger(nextIndex) ? nextIndex : this.data.currentQuestionIndex;
    let list = this.data.questionList;
    let q = (list && idx >= 0 && list[idx]) || null;
    const rows = [];
    const scores = (q && q.quickScores) || [];
    const total = scores.length;
    const digits = scores.reduce((max, value) => Math.max(max, String(value).length), 0);
    if (digits >= 4) {
      // 较长分值统一排成一张网格，避免每组五个按键独立换行。
      rows.push(scores);
    } else if (total) {
      const rowCount = Math.ceil(total / 5);
      const baseSize = Math.floor(total / rowCount);
      const remainder = total % rowCount;
      let pos = 0;
      for (let r = 0; r < rowCount; r++) {
        const size = baseSize + (r < remainder ? 1 : 0);
        rows.push(scores.slice(pos, pos + size));
        pos += size;
      }
    }
    // 选择题自动隐藏按键，用户手动收起则跨题保留，直到点击数字分数框或主动展开。
    const manual = this._manualKeyboardCollapsed === true;
    let updates = {
      currentQuestionIndex: idx,
      currentQuestion: manual && q && !q.isDiscrete ? null : q,
      quickScoreRows: rows,
      quickScoreDigits: digits >= 4 ? digits : 0,
      keyboardCollapsed: manual || !!this.data.submissionReview || (q ? q.isDiscrete === true : this.data.keyboardCollapsed)
    };
    if (this._physicalKeyboardEnabled) {
      // 切题、切换“不了解”和重新打开键盘时更换原生输入框。同一题连续键入保持同一控件。
      updates.physicalInputSession = this.data.physicalInputSession + 1;
      this._shiftDown = false;
      updates.physicalInputFocus = this._pageActive !== false && !this.data.readOnly && !updates.keyboardCollapsed && !!q && !q.isDiscrete;
      if (q) {
        const syncedScore = visibleInputScore(q);
        this._physicalBuffer = syncedScore;
        updates.physicalInputValue = syncedScore;
      }
    }
    if (rows.length === 0 && this.data.keyboardMode === 'quick') {
      updates.keyboardMode = 'numpad';
    }
    this.setData(updates);
  },

  collapseKeyboard: function (e) {
    if (!isCurrentPanelTap(this, e) || this.data.keyboardCollapsed) return;
    const hasWarning = this.data.currentQuestion && this.data.currentQuestion.errorText;
    const scroll = this._questionScroll;
    this._manualKeyboardCollapsed = true;
    this._questionScroll = null;
    this.setData({
      keyboardCollapsed: true,
      currentQuestion: null,
      physicalInputFocus: false
    });
    // 折叠后用新高度完成尚未落定的跳题或错误定位。
    if (scroll && scroll.pending && scroll.index === this.data.currentQuestionIndex && (!scroll.onlyIfCovered || hasWarning)) {
      this.scrollToQuestion(scroll.index, scroll.onlyIfCovered);
    }
  },

  expandKeyboard: function (e) {
    if (!isCurrentPanelTap(this, e) || this.data.submissionReview) return;
    if (this.data.keyboardCollapsed && this.data.questionList.length > 0) {
      let idx = this.data.currentQuestionIndex;
      if (idx < 0 || idx >= this.data.questionList.length) {
        idx = 0;
      }
      this._manualKeyboardCollapsed = false;
      this.syncCurrentQuestion(idx);
      this.scrollToQuestion(idx, true);
    }
  },

  toggleKeyboardMode: function (e) {
    if (!isCurrentPanelTap(this, e) || this.data.keyboardCollapsed ||
        (e && e.currentTarget.dataset.mode !== this.data.keyboardMode)) return;
    if (this.data.currentQuestion && this.data.currentQuestion.isDiscrete) return;
    let nextMode = this.data.keyboardMode === 'numpad' ? 'quick' : 'numpad';
    this.setData({ keyboardMode: nextMode });
    this.scrollToQuestion(this.data.currentQuestionIndex, true);
  },

  onLoad: function (options) {
    this.applyNavigationBarMetrics();
    this._pageActive = true;
    this._pageTimers = [];
    orgSession.consume(this);
    let deviceInfo = wx.getDeviceInfo();
    this._physicalKeyboardEnabled = deviceInfo.platform === 'devtools' || deviceInfo.platform === 'mac' || deviceInfo.platform === 'windows';
    this._physicalBuffer = '';
    this._shiftDown = false;
    this._keydownSupported = false;
    this._physicalBlurred = true;
    this._scoreBaselineSignature = '';
    this.targetId = String((options && options.targetId) || '').trim();
    this.activityId = String((options && options.activityId) || '').trim();
    this.loadScoringActivities();
    if (!authContext.hasActiveUserAssignment()) {
      this.setData({
        loading: false,
        loadFailed: true,
        loadErrorText: localeCopy.currentAssignmentRequired
      });
      this._promptWorkContext(localeCopy.currentAssignmentRequired);
      return;
    }
    this.loadScoreForm();
  },

  onShow: function () {
    const returning = this._pageActive === false;
    this._pageActive = true;
    if (!orgSession.consume(this).changed) {
      // 后台丢弃的活动目录独立补读，不能重新请求答卷覆盖本地改分。
      if (returning && this.data.scoringActivitiesLoading) this.loadScoringActivities();
      const scroll = this._questionScroll;
      if (returning && scroll && scroll.pending && scroll.index === this.data.currentQuestionIndex) {
        this.scrollToQuestion(scroll.index, scroll.onlyIfCovered);
      }
      if (returning && this._physicalKeyboardEnabled) wx.nextTick(() => this._ensureInputFocus());
      // 等原生离页保护恢复，只接续结果处理，绝不重发写请求。
      const resume = this._scoreSubmission && this._scoreSubmission.resume;
      if (resume) wx.nextTick(resume);
      if (this._activityOpenFailed) {
        this._activityOpenFailed = false;
        showActivityOpenFailure();
      }
      return;
    }
    this._activityRedirect = null;
    this._activityOpenFailed = false;
    this._scoreSubmission = null;
    orgSession.invalidateRequests(this);
    showShortToast(localeCopy.copy_0f2366ca9b);
    wx.navigateBack({ fail: function () { wx.reLaunch({ url: '/subpackages/main/pages/portal/portal' }); } });
  },

  onHide: function () {
    this._pageActive = false;
    if (this._physicalKeyboardEnabled) {
      this._physicalBlurred = true;
      this._shiftDown = false;
    }
    if (this._physicalKeyboardEnabled || this.data.physicalKeyActive) {
      this.setData({ physicalInputFocus: false, physicalKeyActive: '' });
    }
    // 切后台后旧测量不能再应用。只记住还没完成的那次翻题，手动滚动和已完成的定位不重放。
    const scroll = this._questionScroll;
    this._questionScroll = scroll && scroll.pending ? { ...scroll } : null;
    (this._pageTimers || []).forEach(function (timer) { clearTimeout(timer); });
    this._pageTimers = [];
    if (this._clearKeyTimer) {
      clearTimeout(this._clearKeyTimer);
      this._clearKeyTimer = null;
    }
  },

  onUnload: function () {
    this._pageActive = false;
    this._activityRedirect = null;
    this._activityOpenFailed = false;
    this._scoreSubmission = null;
    this._questionScroll = null;
    orgSession.invalidateRequests(this);
    (this._pageTimers || []).forEach(function (timer) { clearTimeout(timer); });
    this._pageTimers = [];
    if (this._clearKeyTimer) {
      clearTimeout(this._clearKeyTimer);
      this._clearKeyTimer = null;
    }
    if (this._stickyObserver) {
      this._stickyObserver.disconnect();
      this._stickyObserver = null;
    }
    this._disableDraftGuard();
  },

  async loadScoringActivities() {
    const request = orgSession.beginRequest(this, 'scoreActivityDirectory');
    this.setData({ scoringActivitiesLoading: true, scoringActivitiesError: '' });
    try {
      const response = await callFunction({ name: 'listAccessibleScoreActivities', data: {} });
      if (!this._pageActive || !orgSession.isRequestCurrent(this, request)) return;
      if (response.status !== 'success' || !Array.isArray(response.list)) throw new Error('invalid_activity_directory');
      this.setData({ scoringActivities: response.list, scoringActivitiesLoading: false });
    } catch (error) {
      if (this._pageActive && orgSession.isRequestCurrent(this, request)) {
        this.setData({ scoringActivitiesLoading: false, scoringActivitiesError: scoringExtension.activityLoadFailed });
      }
    }
  },

  async onScoringActivityChange(event) {
    if (!this._pageActive || this.data.loading || this.data.submitting || this.data.scoringActivitiesLoading || this._activityRedirect) return;
    const id = event.detail.activityId;
    if (id === this.activityId || !(this.data.scoringActivities || []).some(row => row.id === id)) return;
    const snapshot = orgSession.getSnapshot();
    if (isScoreDraftDirty(this.data.questionList, this._scoreBaselineSignature)) {
      const answer = await new Promise(resolve => appToast.showModal({ title: scoringExtension.switchActivityTitle, content: scoringExtension.switchScoreConfirm, confirmText: scoringExtension.confirmSwitch, cancelText: scoringExtension.cancelSwitch, success: resolve, fail: () => resolve({ confirm: false }) }));
      if (!answer.confirm || !this._pageActive || !orgSession.isCurrent(snapshot)) return;
    }
    this._afterDraftRelease(() => {
      if (!this._pageActive || this._activityRedirect || this.data.submitting || !orgSession.isCurrent(snapshot)) return;
      const attempt = {};
      this._activityRedirect = attempt;
      this._disableDraftGuard();
      const tasks = previousScoringTasks();
      const previousId = tasks && tasks._requestedScoringActivityId;
      // 只在实际离页时放弃答卷。跳转失败后重新挂载离页保护，保留原答案与修订号。
      const fail = () => wx.nextTick(() => {
        if (this._activityRedirect !== attempt || !orgSession.isCurrent(snapshot)) return;
        if (tasks && tasks._requestedScoringActivityId === id) tasks._requestedScoringActivityId = previousId;
        this._activityRedirect = null;
        this._syncDraftGuard(this.data.questionList);
        if (this._pageActive) showActivityOpenFailure();
        else this._activityOpenFailed = true;
      });
      try {
        if (tasks) {
          // 由原名单的 onShow 统一重读新活动及权限，不另开一层名单。
          tasks._requestedScoringActivityId = id;
          wx.navigateBack({ fail });
        } else {
          wx.redirectTo({ url: '/subpackages/workspace/pages/home/home?subApp=scoring&activityId=' + encodeURIComponent(id), fail });
        }
      } catch (_) {
        fail();
      }
    });
  },

  _afterDraftRelease: function (next) {
    if (this._pageActive === false) return;
    const guard = this.data.scoreDraftDirty && this.selectComponent('#score-leave-guard');
    if (guard) guard.release(next);
    else next();
  },

  _enableDraftGuard: function () {
    if (!this.data.scoreDraftDirty) this.setData({ scoreDraftDirty: true });
  },

  _disableDraftGuard: function () {
    if (this.data.scoreDraftDirty) this.setData({ scoreDraftDirty: false });
  },

  _syncDraftGuard: function (questionList) {
    if (this.data.readOnly || !isScoreDraftDirty(questionList, this._scoreBaselineSignature)) {
      this._disableDraftGuard();
      return;
    }
    this._enableDraftGuard();
  },

  _commitCurrentDraft: function () {
    this._scoreBaselineSignature = createScoreSignature(this.data.questionList);
    this._disableDraftGuard();
  },

  _schedule: function (callback, delay) {
    let self = this;
    let timer = setTimeout(function () {
      self._pageTimers = (self._pageTimers || []).filter(function (item) { return item !== timer; });
      if (self._pageActive) callback();
    }, delay);
    this._pageTimers = (this._pageTimers || []).concat(timer);
    return timer;
  },

  _promptWorkContext: function (message) {
    appToast.showModal({
      title: localeCopy.workContextTitle,
      content: message || localeCopy.currentAssignmentRequired,
      confirmText: localeCopy.switchWorkContext,
      cancelText: localeCopy.cancelSwitch,
      success: function (result) {
        if (result.confirm) navigateToTrustedRoute('/subpackages/org/pages/identitySwitch/identitySwitch');
      }
    });
  },

  _isWorkContextError: function (status) {
    return [
      'invalid_scorer',
      'work_context_required',
      'context_mismatch',
      'organization_mismatch',
      'assignment_mismatch',
      'wrong_organization',
      'wrong_assignment'
    ].indexOf(String(status || '')) >= 0;
  },

  onReady: function () {
    this._ensureInputFocus();
  },

  _physicalInputAvailable: function () {
    const data = this.data;
    return this._physicalKeyboardEnabled && this._pageActive && !data.readOnly && !data.submissionReview &&
      !data.loading && !data.loadFailed && !data.keyboardCollapsed && data.currentQuestion && !data.currentQuestion.isDiscrete;
  },

  _isCurrentPhysicalInput: function (e) {
    const dataset = e && e.currentTarget && e.currentTarget.dataset;
    return this._physicalInputAvailable() && this.data.physicalInputFocus && !!dataset &&
      Number(dataset.questionIndex) === this.data.currentQuestionIndex &&
      Number(dataset.inputSession) === this.data.physicalInputSession;
  },

  _acceptPhysicalEvent: function (e) {
    return !this.data.submitting && !this._physicalBlurred && this._isCurrentPhysicalInput(e);
  },

  _ensureInputFocus: function () {
    if (this._physicalInputAvailable() && !this.data.physicalInputFocus) {
      this.setData({ physicalInputFocus: true, physicalInputSession: this.data.physicalInputSession + 1 });
    }
  },

  _setupStickyObserver: function () {
    if (this._stickyObserver) {
      this._stickyObserver.disconnect();
    }
    let self = this;
    this._stickyObserver = this.createIntersectionObserver({ nativeMode: true });
    this._stickyObserver
      .relativeToViewport({ top: -this.data.navTopPx })
      .observe('.target-name-anchor', function (res) {
        const hiddenAbove = res.boundingClientRect && res.boundingClientRect.bottom <= self.data.navTopPx;
        self.setData({ showStickyTarget: !!hiddenAbove });
      });
  },

  loadScoreForm: function () {
    let self = this;
    if (!self.targetId) {
      self.setData({
        loading: false,
        loadFailed: true,
        loadErrorText: localeCopy.copy_bcbd468dfa
      });
      return;
    }

    self.setData({ loading: true, loadFailed: false, loadErrorText: '' });

    callFunction({
      name: 'getScoreFormData',
      data: { targetId: self.targetId, activityId: self.activityId || '' },
      success: function (res) {
        let result = res.result || {};
        if (result.status !== 'success') {
          if (self._isWorkContextError(result.status)) {
            self.setData({
              loading: false,
              loadFailed: true,
              loadErrorText: result.message || localeCopy.currentAssignmentRequired
            });
            self._promptWorkContext(result.message);
            return;
          }
          let loadErrorText = result.status === 'historical_structure_conflict'
            ? localeCopy.historicalDataRecovering
            : (result.message || localeCopy.loadFailedDescription);
          self.setData({ loading: false, loadFailed: true, loadErrorText: loadErrorText });
          return;
        }

        let rawQuestionList = ((result.templateBundle && result.templateBundle.questions) || []).map(function (item) {
          return normalizeQuestion(item);
        });

        self.activityId = result.currentActivity ? result.currentActivity.id : '';
        self.activityName = result.currentActivity ? result.currentActivity.name : '';
        self.templateConfigSignature = result.rule ? result.rule.templateConfigSignature : '';

        let hasExistingRecord = !!result.existingRecord;
        const endDate = String((result.currentActivity || {}).endDate || '').slice(0, 10);
        const ended = result.readOnlyReason === 'activity_ended'
          || (hasExistingRecord && /^\d{4}-\d{2}-\d{2}$/.test(endDate) && getSystemDate() > endDate);
        const readOnly = result.readOnly === true || ended;
        let existingRecordId = hasExistingRecord ? String(result.existingRecord.id || '') : '';
        let existingRecordRevision = hasExistingRecord
          ? Math.max(1, Number(result.existingRecord.revisionNumber || 1))
          : 0;
        let existingRecordText = readOnly
          ? (ended && result.readOnlyReason !== 'historical_snapshot_degraded' ? homeCopy.activityEndedReadOnly : localeCopy.historicalReadOnly)
          : '';

        const degradedHistory = result.readOnlyReason === 'historical_snapshot_degraded'
          || !!(result.templateBundle && result.templateBundle.degraded);
        // 仅保留了历史答案时，接口的占位上下限不是当时的题目满分。
        const summaries = degradedHistory
          ? { ...computeSummaries([], true), questionList: rawQuestionList, pageTotalText: '' }
          : computeSummaries(rawQuestionList, readOnly);
        let questionList = summaries.questionList;
        self._scoreBaselineSignature = createScoreSignature(questionList);
        self._scoreReviewBaseline = hasExistingRecord ? questionList.map(scoreReviewValue) : null;
        self._disableDraftGuard();

        let initialIndex = 0;
        if (!readOnly && questionList.length) {
          let firstEmpty = -1;
          for (let i = 0; i < questionList.length; i++) {
            if (questionList[i].isUnknown !== true
              && (questionList[i].score == null || String(questionList[i].score).trim() === '')) {
              firstEmpty = i;
              break;
            }
          }
          initialIndex = firstEmpty >= 0 ? firstEmpty : 0;
        }

        self.setData({
          scorer: decorateParticipant(result.scorer),
          target: decorateParticipant(result.target),
          currentActivity: result.currentActivity || null,
          currentActivityText: result.currentActivity ? result.currentActivity.name : localeCopy.copy_400aa44fd7,
          questionList: questionList,
          currentQuestionIndex: initialIndex,
          existingRecordId: existingRecordId,
          existingRecordRevision: existingRecordRevision,
          existingRecordText: existingRecordText,
          readOnly: readOnly,
          unknownRatioPolicies: Array.isArray(result.rule && result.rule.unknownRatioPolicies)
            ? result.rule.unknownRatioPolicies
            : [],
          degradedHistory,
          pageTotalText: summaries.pageTotalText,
          pageTotalNote: summaries.pageTotalNote,
          templateSummaries: summaries.templateSummaries,
          pageAllUnknown: summaries.pageAllUnknown,
          pageTotalScore: summaries.pageTotalScore,
          pageTotalMax: summaries.pageTotalMax,
          loading: false,
          loadFailed: false,
          loadErrorText: ''
        });
        if (readOnly) {
          self.setData({ keyboardCollapsed: true, currentQuestion: null, physicalInputFocus: false });
        } else {
          self.syncCurrentQuestion();
        }
        self._setupStickyObserver();
        // 已结束的记录从页首阅读，不能按第一道空题跳过历史说明。
        if (readOnly) return;
        const scrollAtLoad = { index: initialIndex, pending: true };
        self._questionScroll = scrollAtLoad;
        self._schedule(function () {
          if (self._questionScroll !== scrollAtLoad || self.data.currentQuestionIndex !== initialIndex) return;
          self._checkSticky();
          self._ensureInputFocus();
          self.scrollToQuestion(initialIndex);
        }, 350);
      },
      fail: function () {
        self.setData({
          loading: false,
          loadFailed: true,
          loadErrorText: localeCopy.loadFailedDescription
        });
      }
    });
  },

  retryLoadScoreForm: function () {
    // 连点重试或上一个窗口的迟到点击都不能用旧表单覆盖正在编辑的分值。
    if (this._pageActive === false || this.data.loading || !this.data.loadFailed) return;
    this.loadScoreForm();
  },

  updateQuestion: function (index, nextValues) {
    if (this.data.submitting || showReadOnlyNotice(this.data)) return;
    const original = this.data.questionList[index];
    if (!original) return;
    const question = { ...original, ...nextValues };
    if (question.reviewLatest !== undefined) question.reviewConflict = scoreReviewValue(question) !== question.reviewLatest;
    question.errorText = validateQuestion(question).errorText;
    const warningChanged = nextValues && nextValues.score !== undefined && question.errorText &&
      question.errorText !== original.errorText;

    // 题目顺序不变，沿用同一套汇总算法。输入时只下发改动行和模板末行，避免整张答卷反复跨层传输。
    const questions = this.data.questionList.slice();
    questions[index] = question;
    const { questionList, ...data } = computeSummaries(questions);
    data['questionList[' + index + ']'] = questionList[index];
    if (question.isUnknown !== original.isUnknown && this._unknownNoticeTemplates &&
        this._unknownNoticeTemplates.has(question.templateId)) {
      this._unknownNoticeTemplates = null;
      data.submissionNotice = '';
    }
    for (const group of data.templateSummaries) {
      const last = group.lastIndex;
      if (last !== index && (index >= group.firstIndex && index <= last || !questions[last].showTemplateFooter)) {
        data['questionList[' + last + ']'] = questionList[last];
      }
    }
    if (index === this.data.currentQuestionIndex && (this.data.currentQuestion || !this.data.keyboardCollapsed)) {
      data.currentQuestion = questionList[index];
      if (this._physicalKeyboardEnabled) {
        this._physicalBuffer = visibleInputScore(data.currentQuestion);
        data.physicalInputValue = this._physicalBuffer;
      }
    }
    this.setData(data);
    this._syncDraftGuard(questionList);
    // 连续键入或退格时，新出现的提示可能落在按键区下方。同一提示不重复定位。
    if (warningChanged && index === this.data.currentQuestionIndex && !this.data.keyboardCollapsed) {
      this.scrollToQuestion(index, true);
    }
  },

  toggleUnknown: function (e) {
    if (this._pageActive === false || this.data.submitting || showReadOnlyNotice(this.data)) return;
    const { index: rowIndex, wasUnknown } = e.currentTarget.dataset;
    const index = Number(rowIndex);
    const question = this.data.questionList[index];
    if (!question || question.allowUnknown !== true) return;
    const selecting = question.isUnknown !== true;
    if (wasUnknown === selecting) return;
    this.updateQuestion(index, { isUnknown: selecting, touched: true });
    if (selecting && index + 1 < this.data.questionList.length) {
      return jumpToQuestion(this, index + 1);
    }
    this.syncCurrentQuestion(index);
    this.scrollToQuestion(index, true);
  },

  focusQuestion: function (e) {
    if (this._pageActive === false || this.data.submitting || showReadOnlyNotice(this.data)) return;
    let index = Number(e.currentTarget.dataset.index);
    const question = this.data.questionList[index];
    if (!Number.isInteger(index) || !question) return;
    if (!e.currentTarget.dataset.openKeyboard) return jumpToQuestion(this, index);
    if (!question.isDiscrete) this._manualKeyboardCollapsed = false;
    this.syncCurrentQuestion(index);
    this.scrollToQuestion(index, true);
  },

  onKeyboardTap: function (e) {
    if (!isCurrentPanelTap(this, e) || this.data.keyboardCollapsed ||
        this.data.keyboardMode !== 'numpad' || showReadOnlyNotice(this.data)) return;
    if (this.data.currentQuestion && this.data.currentQuestion.isDiscrete) return;
    const rawKey = e.currentTarget.dataset.key;
    const key = rawKey == null ? '' : String(rawKey);
    if (!/^[0-9.-]$/.test(key)) return;

    let index = this.data.currentQuestionIndex;
    let question = this.data.questionList[index];
    if (!question) return;

    let current = visibleInputScore(question);

    if (key === '.') {
      if (current === '' || current === '-') {
        current += '0.';
      } else if (current.indexOf('.') === -1) {
        current = current + '.';
      }
    } else if (key === '-') {
      if (current === '') {
        current = '-';
      } else if (current === '-') {
        current = '';
      } else if (current.charAt(0) === '-') {
        current = current.substring(1);
      } else {
        current = '-' + current;
      }
    } else {
      if (current === '0') {
        current = key;
      } else {
        current = current + key;
      }
    }

    this.flashKey(key);
    this._physicalBuffer = current;
    this.updateQuestion(index, { score: current, isUnknown: false, touched: true });
  },

  onKeyboardBackspace: function (e) {
    if (!isCurrentPanelTap(this, e) || showReadOnlyNotice(this.data)) return;
    if (e && (this.data.keyboardCollapsed || this.data.keyboardMode !== 'numpad')) return;
    let index = this.data.currentQuestionIndex;
    let question = this.data.questionList[index];
    if (!question || question.isDiscrete) return;

    let current = visibleInputScore(question);
    if (current.length > 0) {
      current = current.substring(0, current.length - 1);
    }
    this.flashKey('backspace');
    this._physicalBuffer = current;
    this.updateQuestion(index, { score: current, isUnknown: false, touched: true });
  },

  flashKey: function (key) {
    let self = this;
    if (self._clearKeyTimer) clearTimeout(self._clearKeyTimer);
    self.setData({ physicalKeyActive: key });
    self._clearKeyTimer = setTimeout(function () {
      self.setData({ physicalKeyActive: '' });
      self._clearKeyTimer = null;
    }, 160);
  },

  processPhysicalChar: function (ch) {
    if (this.data.submitting || showReadOnlyNotice(this.data) || !/^[0-9.-]$/.test(ch)) return;
    let index = this.data.currentQuestionIndex;
    let question = this.data.questionList[index];
    if (!question || question.isDiscrete) return;

    let current = visibleInputScore(question);

    if (ch === '.') {
      if (current === '' || current === '-') {
        current += '0.';
      } else if (current.indexOf('.') === -1) {
        current = current + '.';
      }
    } else if (ch === '-') {
      if (current === '') {
        current = '-';
      } else if (current === '-') {
        current = '';
      } else if (current.charAt(0) === '-') {
        current = current.substring(1);
      } else {
        current = '-' + current;
      }
    } else if (/^[0-9]$/.test(ch)) {
      if (current === '0') {
        current = ch;
      } else {
        current = current + ch;
      }
    }

    this.flashKey(ch);
    this.updateQuestion(index, { score: current, isUnknown: false, touched: true });
  },

  onPhysicalInput: function (e) {
    if (!this._acceptPhysicalEvent(e)) return this._physicalBuffer || '';

    const rawValue = e.detail.value == null ? '' : String(e.detail.value);
    const newValue = rawValue.replace(/[^0-9.-]/g, '');
    let oldValue = this._physicalBuffer || '';

    if (newValue === oldValue) return oldValue;

    let minLen = Math.min(oldValue.length, newValue.length);
    let splitPos = 0;
    while (splitPos < minLen && oldValue[splitPos] === newValue[splitPos]) {
      splitPos++;
    }

    let removeCount = oldValue.length - splitPos;

    for (let i = 0; i < removeCount; i++) {
      this.onKeyboardBackspace();
    }

    for (let i = splitPos; i < newValue.length; i++) {
      this.processPhysicalChar(newValue[i]);
    }

    return this._physicalBuffer;
  },

  onPhysicalInputFocus: function (e) {
    if (this._isCurrentPhysicalInput(e)) this._physicalBlurred = false;
  },

  onPhysicalInputBlur: function (e) {
    if (!this._isCurrentPhysicalInput(e)) return;
    const session = this.data.physicalInputSession;
    this._physicalBlurred = true;
    this._shiftDown = false;
    this.setData({ physicalInputFocus: false }, () => wx.nextTick(() => {
      if (this.data.physicalInputSession === session) this._ensureInputFocus();
    }));
  },

  onPhysicalKeyDown: function (e) {
    if (!this._acceptPhysicalEvent(e)) return;
    this._keydownSupported = true;

    let detail = e.detail || {};
    let keyCode = detail.keyCode;
    let key = detail.key || '';
    let shiftHeld = detail.shiftKey || this._shiftDown;
    if ((keyCode === 8 || key === 'Backspace') && this.data.currentQuestion && this.data.currentQuestion.isUnknown) {
      this.onKeyboardBackspace();
      return;
    }

    // Track Shift via keydown (may not fire on all platforms)
    if (keyCode === 16 || key === 'Shift') {
      this._shiftDown = true;
      return;
    }

    // --- Arrow keys ---
    // Arrow Up → previous
    if (keyCode === 38 || key === 'ArrowUp') {
      this.flashKey('prev');
      this.goToPrevious();
      return;
    }
    // Arrow Down → next
    if (keyCode === 40 || key === 'ArrowDown') {
      this.flashKey('next');
      this.goToNext();
      return;
    }

    // --- Enter key ---
    if (keyCode === 13 || key === 'Enter') {
      if (detail.repeat) return;
      if (shiftHeld) {
        this.flashKey('prev');
        this.goToPrevious();
      } else {
        let idx = this.data.currentQuestionIndex;
        let total = this.data.questionList.length;
        if (idx >= total - 1) {
          this.flashKey('submit');
          this.submitScore();
        } else {
          this.flashKey('next');
          this.goToNext();
        }
      }
    }
  },

  onPhysicalKeyUp: function (e) {
    if (!this._isCurrentPhysicalInput(e)) return;
    let detail = e.detail || {};
    if (detail.keyCode === 16 || detail.key === 'Shift') {
      this._shiftDown = false;
    }
  },

  onPhysicalConfirm: function (e) {
    if (!this._acceptPhysicalEvent(e) || this._keydownSupported) return;
    let idx = this.data.currentQuestionIndex;
    let total = this.data.questionList.length;
    if (idx >= total - 1) {
      this.flashKey('submit');
      this.submitScore();
    } else {
      this.flashKey('next');
      this.goToNext();
    }
  },

  onQuickScoreTap: function (e) {
    if (!this._pageActive || this.data.submitting || this.data.keyboardCollapsed || this.data.keyboardMode !== 'quick' ||
        showReadOnlyNotice(this.data) || !this.data.currentQuestion || this.data.currentQuestion.isDiscrete) return;
    if (Number(e.currentTarget.dataset.questionIndex) !== this.data.currentQuestionIndex) return;
    const rawValue = e.currentTarget.dataset.value;
    const value = rawValue == null ? '' : String(rawValue);
    if (!value) return;

    let index = this.data.currentQuestionIndex;
    this._physicalBuffer = value;
    this.updateQuestion(index, { score: value, isUnknown: false, touched: true });
    this.goToNext();
  },

  onDiscreteScoreTap: function (e) {
    if (this._pageActive === false || this.data.submitting || showReadOnlyNotice(this.data)) return;
    const index = Number(e.currentTarget.dataset.index);
    const rawValue = e.currentTarget.dataset.value;
    const value = rawValue == null ? '' : String(rawValue);
    const question = this.data.questionList[index];
    if (!Number.isInteger(index) || !question || !question.isDiscrete || !value) return;
    this.updateQuestion(index, { score: value, isUnknown: false, touched: true });
    this.syncCurrentQuestion(index);
    this.scrollToQuestion(index, true);
  },

  goToPrevious: function (e) {
    turnQuestion(this, e, -1);
  },

  goToNext: function (e) {
    turnQuestion(this, e, 1);
  },

  validateAnswers: function () {
    let nextQuestions = this.data.questionList.slice();
    let answers = [];
    let hasError = false;
    let firstMessage = '';
    let firstInvalidIndex = -1;

    for (let i = 0; i < nextQuestions.length; i++) {
      let item = nextQuestions[i];
      let validation = validateQuestion(item);
      nextQuestions[i] = {
        ...item,
        errorText: validation.errorText,
        touched: true
      };

      if (!validation.ok) {
        hasError = true;
        if (firstInvalidIndex === -1) firstInvalidIndex = i;
        if (!firstMessage) firstMessage = localeCopy.questionError(i + 1, validation.errorText);
        continue;
      }

      answers.push({
        questionIndex: i + 1,
        score: item.isUnknown === true ? 0 : Number(item.score),
        isUnknown: item.isUnknown === true
      });
    }

    const summaries = computeSummaries(nextQuestions);
    nextQuestions = summaries.questionList;
    // 提交仍逐题校验并重算模板小计，只把变化的提示、作答标记和小计传到页面。
    const patch = {};
    for (let i = 0; i < nextQuestions.length; i++) {
      const previous = this.data.questionList[i];
      const next = nextQuestions[i];
      for (const key of Object.keys(next)) {
        if (!Object.is(next[key], previous[key])) patch['questionList[' + i + '].' + key] = next[key];
      }
    }
    if (Object.keys(patch).length) this.setData(patch);

    if (hasError) {
      return { ok: false, message: firstMessage || localeCopy.copy_62b75ea5c2, firstInvalidIndex: firstInvalidIndex };
    }
    for (const template of summaries.templateSummaries) {
      const recordRule = (template.unknownRatioRules || []).find(rule => rule.scopeType === 'record');
      if (!recordRule || template.unknownPercent <= Number(recordRule.maxPercent) + 1e-8) continue;
      const firstUnknownIndex = nextQuestions.findIndex(item => item.templateId === template.templateId && item.isUnknown === true);
      return {
        ok: false,
        message: scoringExtension.unknownRatio.fill.exceeded.record({
          templateName: template.templateName,
          unknownCount: template.unknownCount,
          eligibleCount: template.unknownEligibleCount,
          actualPercent: template.unknownPercent,
          limitPercent: Number(recordRule.maxPercent)
        }),
        firstInvalidIndex: firstUnknownIndex
      };
    }
    return { ok: true, answers: answers };
  },

  submitScore: async function (e) {
    let self = this;
    if (self._activityRedirect || !isCurrentPanelTap(self, e)) return;
    if (e && e.currentTarget.dataset.review && e.currentTarget.dataset.review !== self.data.submissionReview) return;
    if (self.data.submissionReview === 'conflict') {
      const guard = self.data.scoreDraftDirty && self.selectComponent('#score-leave-guard');
      if (guard) guard.askToLeave();
      else if (!self.data.scoreDraftDirty) wx.navigateBack({ fail: () => self.redirectHome() });
      else appToast.showModal({
        content: localeCopy.unsavedScoreLeaveWarning,
        success: answer => {
          if (answer.confirm && self._pageActive) wx.navigateBack({ fail: () => self.redirectHome() });
        }
      });
      return;
    }
    if (self.data.readOnly) {
      appToast.showModal({ title: feedbackCopy.incompleteTitle, content: self.data.existingRecordText || localeCopy.historicalReadOnlyTap, showCancel: false });
      return;
    }
    let validation = self.validateAnswers();
    if (!validation.ok) {
      if (Number.isInteger(validation.firstInvalidIndex) && validation.firstInvalidIndex >= 0) {
        // 错因由下方的提示框说明，不能为了露出题末提示而把题号推到吸顶条后面。
        jumpToQuestion(self, validation.firstInvalidIndex);
      }
      appToast.showToast({ title: validation.message, icon: 'none' });
      return;
    }

    self._unknownNoticeTemplates = null;
    self.setData({ submitting: true, submissionNotice: '' });
    const scorer = self.data.scorer || {};
    const target = self.data.target || {};
    const payload = {
      scorerId: scorer.id || '',
      scorerAssignmentId: scorer.assignmentId || '',
      targetId: target.assignmentId || self.targetId,
      activityId: self.activityId,
      activityName: self.activityName,
      templateConfigSignature: self.templateConfigSignature,
      answers: validation.answers,
      existingRecordId: self.data.existingRecordId || '',
      existingRecordRevision: self.data.existingRecordRevision || 0
    };
    if (payload.existingRecordId) payload.checkRecordRevision = true;
    const questions = self.data.questionList;
    const attempt = { scope: self._activeOrgSnapshot, resume: null };
    self._scoreSubmission = attempt;
    const current = () => self._scoreSubmission === attempt && self._pageActive !== false &&
      (!attempt.scope || orgSession.isCurrent(attempt.scope));

    // 切后台会清理定时器并卸下离页保护。只保留尚未完成的这一步，旧回调不能重复执行。
    function foreground(callback, delay) {
      if (self._scoreSubmission !== attempt) return;
      function run() {
        if (!current() || attempt.resume !== run) return;
        attempt.resume = null;
        callback();
      }
      attempt.resume = run;
      if (self._pageActive === false) return;
      if (delay) self._schedule(run, delay);
      else run();
    }

    function rejectSubmission(content, review, questionIndex = -1) {
      self._scoreSubmission = null;
      const unknown = review === 'unknown';
      const patch = { submitting: false, submissionNotice: content };
      if (review) {
        self._questionScroll = null;
        patch.submissionReview = review;
        patch.submissionActionText = review === 'revision' ? reviewCopy.check :
          unknown ? feedbackCopy.refreshAction : navbarCopy.backAria;
        patch.physicalInputFocus = false;
        patch.keyboardCollapsed = true;
      }
      self.setData(patch);
      const dialog = { title: unknown ? feedbackCopy.unknownTitle : feedbackCopy.incompleteTitle, content, showCancel: false };
      if (questionIndex >= 0) {
        dialog.success = () => {
          const question = self.data.questionList[questionIndex];
          if (self._pageActive === false || self.data.submitting || self.data.readOnly || self._activityRedirect
            || (attempt.scope && !orgSession.isCurrent(attempt.scope))
            || !question || question.id !== questions[questionIndex].id || !question.isUnknown) return;
          jumpToQuestion(self, questionIndex);
        };
      }
      appToast.showModal(dialog);
    }

    function submitted(updated, checked) {
      const title = updated ? localeCopy.scoreUpdated : localeCopy.copy_69df1816f0;
      function stayOnResult() {
        self._scoreSubmission = null;
        self.setData({ submitting: false, readOnly: true, existingRecordText: title, submissionNotice: title, submissionReview: '', submissionActionText: '' });
      }
      function returnToTasks() {
        self.redirectHome(() => foreground(stayOnResult));
      }
      function leave() {
        // 仅将已确认的目标交给直接上级名单。名单恢复时再核对组织、活动和所选行。
        const tasks = previousScoringTasks();
        if (tasks && typeof tasks.rememberScoreSubmission === 'function') {
          tasks.rememberScoreSubmission(payload.activityId, self.targetId, payload.targetId);
        }
        wx.navigateBack({ fail: () => foreground(returnToTasks) });
      }
      function release() {
        const retryRelease = () => {
          if (attempt.resume === retryRelease) foreground(release);
        };
        attempt.resume = retryRelease;
        self._afterDraftRelease(() => {
          if (!current() || attempt.resume !== retryRelease) return;
          attempt.resume = null;
          self._commitCurrentDraft();
          appToast.showToast({ title, icon: 'success' });
          foreground(leave, checked ? 1200 : 0);
        });
      }
      release();
    }

    function reviewLatest(result) {
      if (!result || result.status !== 'success') return rejectSubmission(reviewCopy.failed, 'revision');
      const review = reviewScoreRevision(result, payload, questions, self._scoreReviewBaseline);
      if (!review) return rejectSubmission(reviewCopy.changed, 'conflict');
      const latest = result.templateBundle.questions.map(normalizeQuestion);
      const merged = latest.map((item, i) => {
        const row = review.rows[i];
        if (!row.keepDraft) return item;
        return { ...item, isUnknown: questions[i].isUnknown, score: questions[i].score,
          ...(row.conflict ? { reviewConflict: true, reviewLatest: row.latest } : {}) };
      });
      self._scoreSubmission = null;
      self._scoreBaselineSignature = createScoreSignature(latest);
      self._scoreReviewBaseline = review.rows.map(row => row.latest);
      self.setData({
        ...computeSummaries(merged), existingRecordRevision: review.revision,
        unknownRatioPolicies: result.rule.unknownRatioPolicies || [],
        submissionReview: '', submissionActionText: '', submitting: false,
        scoreDraftDirty: isScoreDraftDirty(merged, self._scoreBaselineSignature)
      });
      jumpToQuestion(self, review.index >= 0 ? review.index : self.data.currentQuestionIndex);
      appToast.showModal({ content: review.index >= 0 ? reviewCopy.ready : reviewCopy.updated, showCancel: false });
    }

    function verify(revision = false) {
      let handled = false;
      function readBack(result) {
        if (handled) return;
        handled = true;
        foreground(() => {
          if (revision) return reviewLatest(result);
          if (confirmsScoreSubmission(result || {}, payload, questions)) submitted(payload.existingRecordRevision > 0, true);
          else rejectSubmission(localeCopy.copy_8831c65b75, 'unknown');
        });
      }
      callFunction({
        name: 'getScoreFormData',
        data: { targetId: payload.targetId, activityId: payload.activityId || '' },
        success: res => readBack(res.result),
        fail: () => readBack(null),
        complete: () => readBack(null)
      });
    }

    // 结果仍未确认时，刷新只核对原答案，不重复写入。
    if (self.data.submissionReview) {
      verify(self.data.submissionReview === 'revision');
      return;
    }
    const conflicts = questions.filter(q => q.reviewConflict).length;
    if (conflicts) {
      self.setData({ physicalInputFocus: false });
      const accepted = await new Promise(resolve => appToast.showModal({
        title: reviewCopy.check, content: reviewCopy.confirm.replace('{count}', String(conflicts)),
        success: answer => resolve(answer.confirm), fail: () => resolve(false)
      }));
      if (!accepted || !current()) {
        if (self._scoreSubmission === attempt) {
          self._scoreSubmission = null;
          self.setData({ submitting: false });
        }
        return;
      }
    }
    let handled = false;
    function response(result, httpStatus) {
      if (handled) return;
      handled = true;
      const conflict = result && (result.status === 'score_revision_conflict' || result.code === 'score_revision_conflict');
      const uncertain = httpStatus
        ? (httpStatus === 408 || httpStatus >= 500)
        : (!result || !result.status || ['error', 'request_in_progress', 'unrecognized_response'].includes(result.status));
      if (!conflict && uncertain) {
        foreground(verify, 500);
        return;
      }
      foreground(() => {
        if (conflict) {
          if (payload.checkRecordRevision) rejectSubmission(reviewCopy.conflict, 'revision');
          else rejectSubmission(feedbackCopy.conflict, 'conflict');
          return;
        }
        if (!httpStatus && result.status === 'success') {
          submitted(result.updated || result.revised, false);
          return;
        }
        if (String(result.code || result.status).startsWith('scoring_location_')) {
          rejectSubmission(feedbackCopy.writeRejected);
          return;
        }
        if (self._isWorkContextError(result.status)) {
          self._scoreSubmission = null;
          self.setData({ submitting: false });
          self._promptWorkContext(result.message);
          return;
        }
        const limit = unknownLimitReview(result, questions, payload.answers, scoringExtension.unknownRatio.fill.exceeded);
        if (!limit) return rejectSubmission(result.message || feedbackCopy.writeRejected);
        // 仅记录本次拒绝所涉及的模板。旧响应无法定位时，不猜测范围或重算跨答卷比例。
        if (limit.index >= 0) {
          const ids = result.scopeType === 'scorer_activity_total'
            ? questions.map(q => q.templateId)
            : Array.isArray(result.selectedTemplateIds) ? result.selectedTemplateIds : [questions[limit.index].templateId];
          self._unknownNoticeTemplates = new Set(ids);
        }
        rejectSubmission(limit.message, '', limit.index);
      });
    }
    callFunction({
      name: 'submitScoreRecord',
      data: payload,
      success: res => response(res.result),
      fail: error => response(error && error.statusCode ? error : null, error && error.statusCode),
      complete: () => response(null)
    });
  },

  redirectHome: function (fail) {
    wx.redirectTo({ url: '/subpackages/workspace/pages/home/home?subApp=scoring&activityId=' + encodeURIComponent(this.activityId || ''), fail });
  },

  onQuestionTouchStart() {
    // 触摸正文时让用户接管滚动，废弃未返回的定位请求和初次延迟定位。
    this._questionScroll = {};
  },

  scrollToQuestion: function (index, onlyIfCovered) {
    if (!this._pageActive || this.data.readOnly || !Number.isInteger(index) || !this.data.questionList[index]) return;
    const request = { index, onlyIfCovered, pending: true };
    this._questionScroll = request;
    const selector = '#question-' + index;
    const current = () => this._pageActive && this._questionScroll === request &&
      this.data.currentQuestionIndex === index && !this.data.loading && !this.data.loadFailed;
    // 先等按键区和题卡完成本轮渲染。快速切题或横竖屏切换时，只应用最后一次测量。
    wx.nextTick(() => {
      if (!current()) return;
      wx.createSelectorQuery()
        .select(selector).boundingClientRect()
        .select(selector + ' .score-display').boundingClientRect()
        .select(selector + ' .unknown-option-row').boundingClientRect()
        .select('.target-sticky').boundingClientRect()
        .select('#score-scroll').boundingClientRect()
        .select('#score-scroll').scrollOffset()
        .select(selector + ' .score-warning').boundingClientRect()
        .select(selector + ' .ui-question-heading').boundingClientRect()
        .exec(([card, display, unknown, sticky, pane, scroll, warning, heading]) => {
          request.pending = false;
          if (!current() || this.data.readOnly || !card || !pane || !scroll) return;
          // 原生返回保护出现时 page 的滚动偏移会归零。定位和偏移始终取自同一题卡区。
          const start = questionViewportTop(pane, sticky, this.data.navTopPx);
          const editing = onlyIfCovered && !this.data.submissionReview;
          // 大字号下若三行刚好放得下，仅收紧滚动预留，让分值和提示同时可见。
          const free = editing && warning && display ? pane.bottom - start - (warning.bottom - display.top) : 0;
          const inset = free >= 2 && free < 16 ? free / 2 : 8;
          const top = start + inset;
          const bottom = pane.bottom - inset;
          const available = bottom - top;
          if (available <= 0) return;
          let delta = card.top - top;
          if (!editing) {
            // 翻题从题号、题名、满分开始读。只在题头仍完整可见时收紧卡片上沿空白。
            const limit = heading ? Math.max(delta, heading.top - top) : delta;
            const row = [warning, unknown, display, heading].find(item => item && item.bottom - bottom <= limit);
            if (row) delta = Math.max(delta, row.bottom - bottom);
          } else {
            // 主动编辑或切键盘时才追踪输入区，已经可见时保持手动滚动位置。
            const fits = card.height <= available;
            const focus = display || card;
            let end = focus.bottom;
            if (display) {
              if (unknown && unknown.bottom - display.top <= available) end = unknown.bottom;
              if (warning && warning.bottom - display.top <= available) end = warning.bottom;
            }
            if (focus.top >= top && end <= bottom) return;
            delta = fits ? delta - (available - card.height) / 2 : Math.max(delta, end - bottom);
          }
          const scrollTop = Math.max(0, scroll.scrollTop + delta);
          if (Math.abs(scrollTop - scroll.scrollTop) < 1) {
            if (!editing) this._checkSticky(request);
            return;
          }
          const apply = () => {
            if (!current()) return;
            this.setData({ questionScrollTop: scrollTop, questionSlide: !editing }, () => {
              if (!current()) return;
              if (editing) return this._checkSticky();
              // 等原生滑动完成再量题头，避免中途纠偏打断滑动。手动接管后不再定位。
              this._schedule(() => {
                if (current()) this._checkSticky(request);
              }, 380);
            });
          };
          // 手动滑走后再次点击同题，须先同步原生实际位置，否则同值绑定不会触发定位。
          if (this.data.questionScrollTop === scrollTop) {
            this.setData({ questionScrollTop: scroll.scrollTop }, apply);
          } else apply();
        });
    });
  },

  _checkSticky: function (jump) {
    const hasTarget = !!(this.data.target && this.data.target.name);
    if (!hasTarget && !jump) return;
    const query = wx.createSelectorQuery().select('.target-name-anchor').boundingClientRect();
    if (jump) {
      query.select('#question-' + jump.index + ' .ui-question-heading').boundingClientRect()
        .select('.target-sticky').boundingClientRect()
        .select('#score-scroll').boundingClientRect()
        .select('#score-scroll').scrollOffset();
    }
    query.exec(([anchor, heading, sticky, pane, scroll]) => {
      if (!this._pageActive || (jump && this._questionScroll !== jump)) return;
      const patch = {};
      if (hasTarget && anchor && this.data.showStickyTarget !== (anchor.bottom <= this.data.navTopPx)) {
        patch.showStickyTarget = anchor.bottom <= this.data.navTopPx;
      }
      // 首次渲染、校验提示插入或吸顶条换行后，以原生滚动结果复核一次。只纠正遮挡，不追着手势滚动。
      if (jump && heading && pane && scroll && this.data.currentQuestionIndex === jump.index) {
        const overlap = questionViewportTop(pane, sticky, this.data.navTopPx) + 8 - heading.top;
        if (overlap > 1 && scroll.scrollTop > 0) {
          patch.questionScrollTop = Math.max(0, scroll.scrollTop - overlap);
          patch.questionSlide = false;
        }
      }
      if (Object.keys(patch).length) this.setData(patch);
    });
  }
});
