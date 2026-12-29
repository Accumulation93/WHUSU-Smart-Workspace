'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const storage = {
  activeOrgId: 'org-1',
  activeRole: 'user',
  activeContextId: 'context-assignment',
  activeOrgVersion: 1,
  authContexts: [{
    contextId: 'context-assignment',
    organizationId: 'org-1',
    role: 'user',
    assignmentId: 'assignment-1'
  }],
  roleProfiles: {
    user: { assignmentId: '' }
  }
};

global.wx = {
  getStorageSync(key) { return storage[key]; },
  setStorageSync(key, value) { storage[key] = value; },
  removeStorageSync(key) { delete storage[key]; }
};

const authContext = require('../miniprogram/utils/authContext');
assert.strictEqual(authContext.getActiveWorkContext().assignmentId, 'assignment-1');
assert.strictEqual(authContext.hasActiveUserAssignment(), true, '评分准入必须读取当前工作上下文，而不是易被覆盖的展示资料');

storage.authContexts[0].assignmentId = '';
storage.roleProfiles.user.assignmentId = 'stale-assignment';
assert.strictEqual(authContext.hasActiveUserAssignment(), false, '无岗位上下文不得被旧 roleProfiles 误授权');

const root = path.resolve(__dirname, '..');
const homeSource = fs.readFileSync(path.join(root, 'miniprogram/subpackages/workspace/pages/home/home.js'), 'utf8');
const scoreSource = fs.readFileSync(path.join(root, 'miniprogram/subpackages/scoring/pages/score/score.js'), 'utf8');
const scoreTemplateSource = fs.readFileSync(path.join(root, 'miniprogram/subpackages/scoring/pages/score/score.wxml'), 'utf8');
const scoreStyleSource = fs.readFileSync(path.join(root, 'miniprogram/subpackages/scoring/pages/score/score.wxss'), 'utf8');
const refreshStart = homeSource.indexOf('refreshUserFromCloud()');
const refreshEnd = homeSource.indexOf('\n  refreshCurrentUser()', refreshStart);
const refreshSource = homeSource.slice(refreshStart, refreshEnd);
const selectStart = homeSource.indexOf('selectTarget(e)');
const selectEnd = homeSource.indexOf('\n  goLogin()', selectStart);
const selectSource = homeSource.slice(selectStart, selectEnd);

assert(refreshSource.includes('authContext.refreshCatalog()'));
assert(!refreshSource.includes("name: 'activateOrganization'"), '工作台不得再用旧 hr_info 组织资料覆盖当前岗位上下文');
assert(!selectSource.includes("name: 'getScoreFormData'"), '目标点击只负责导航，表单页统一加载一次权威数据');
assert(scoreSource.includes('authContext.hasActiveUserAssignment()'));
assert(!scoreSource.includes("wx.getStorageSync('roleProfiles')"));
const loadStart = scoreSource.indexOf('loadScoreForm: function ()');
const loadEnd = scoreSource.indexOf('\n  updateQuestion:', loadStart);
const loadSource = scoreSource.slice(loadStart, loadEnd);
assert(loadSource.includes('retryLoadScoreForm'));
assert(loadSource.includes('loadErrorText'));
assert(!loadSource.includes('self.redirectHome()'), '评分表加载失败必须留在当前页面提供原地重试，禁止自动退出');

const syncStart = scoreSource.indexOf('syncCurrentQuestion: function (nextIndex)');
const syncEnd = scoreSource.indexOf('\n  collapseKeyboard:', syncStart);
const syncSource = scoreSource.slice(syncStart, syncEnd);
assert(syncSource.includes('currentQuestionIndex: idx'));
assert(syncSource.includes('currentQuestion: manual && q && !q.isDiscrete ? null : q'));
assert(syncSource.includes('keyboardCollapsed: manual || !!this.data.submissionReview || (q ? q.isDiscrete === true : this.data.keyboardCollapsed)'), '选题、当前题与键盘展开状态必须在一次 setData 中原子同步，离散题保持选项态并收起数字键盘');

const focusStart = scoreSource.indexOf('focusQuestion: function (e)');
const focusEnd = scoreSource.indexOf('\n  onKeyboardTap:', focusStart);
const focusSource = scoreSource.slice(focusStart, focusEnd);
assert(focusSource.includes('this.syncCurrentQuestion(index)'));

// 活动结束与历史题目不完整是两个不同的只读原因。点击时须沿用本页的实际提示。
const requireScore = require('node:module').createRequire(path.join(root, 'miniprogram/subpackages/scoring/pages/score/score.js'));
const activityEnded = requireScore('../../../../locales/zh-CN/home').text.activityEndedReadOnly;
const notices = [];
let page, form;
require('node:vm').runInNewContext(scoreSource, {
  Page(definition) { page = definition; },
  require(id) {
    if (!id.endsWith('/api')) return requireScore(id);
    return {
      showShortToast(text) { notices.push(text); },
      callFunction({ name, success }) {
        assert.strictEqual(name, 'getScoreFormData');
        success({ result: form });
      }
    };
  }
});
page.setData = patch => Object.assign(page.data, patch);
page._setupStickyObserver = () => {};
page.targetId = 'target';
const tap = dataset => ({ currentTarget: { dataset } });
for (const [reason, expected] of [
  ['activity_ended', activityEnded],
  ['historical_snapshot_degraded', page.data.localeCopy.historicalReadOnly]
]) {
  const degraded = reason === 'historical_snapshot_degraded';
  form = {
    status: 'success', readOnly: true, readOnlyReason: reason, existingRecord: { id: 'saved' },
    currentActivity: { id: 'act', endDate: '2024-01-03' },
    templateBundle: { degraded, questions: [
      { templateId: 't', questionIndex: 1, allowUnknown: true, score: '8', minValue: 0, maxValue: 10, startValue: 0, stepValue: 1 },
      { templateId: 't', questionIndex: 2, scoreOptions: degraded ? [] : [0, 5, 10], score: '5' }
    ] }
  };
  page.loadScoreForm();
  assert.strictEqual(page.data.existingRecordText, expected);
  page.focusQuestion(tap({ index: 0 }));
  page.focusQuestion(tap({ index: 0, openKeyboard: true }));
  if (!degraded) page.onDiscreteScoreTap(tap({ index: 1, value: '10' }));
  // 只读时不渲染“不了解”，迟到的旧点击也不能改分。
  page.toggleUnknown(tap({ index: 0 }));
  assert.deepStrictEqual(notices.splice(0), Array(degraded ? 3 : 4).fill(expected), reason);
  assert.deepStrictEqual(Array.from(page.data.questionList, q => q.score), ['8', '5']);
  assert.strictEqual(page.data.questionList[0].isUnknown, false);
}

assert(scoreTemplateSource.includes('class="ui-static-badge ui-static-badge--muted" wx:if="{{readOnly}}">{{localeCopy.historicalReadOnlyShort}}'));
assert(scoreTemplateSource.includes('class="ui-question-heading"'));
assert(scoreTemplateSource.includes('class="ui-static-badge ui-static-badge--index">{{index + 1}}'));
assert(scoreTemplateSource.includes('class="question-title ui-question-title">{{item.question}}'));
assert(scoreTemplateSource.includes('wx:if="{{!degradedHistory}}" class="ui-static-badge ui-static-badge--score">{{fmt.one(localeCopy.scoreValue, item.maxValue)}}'));
const globalStyles = fs.readFileSync(path.join(root, 'miniprogram/app.wxss'), 'utf8');
assert(globalStyles.includes("@import './styles/static-badges.wxss';"));
const sharedStyles = fs.readFileSync(path.join(root, 'miniprogram/styles/static-badges.wxss'), 'utf8');
const badge = sharedStyles.match(/\.ui-static-badge\s*\{([^}]+)\}/)[1];
for (const rule of ['display: inline-flex', 'flex: none', 'align-items: center', 'justify-content: center',
  'min-height: var(--ui-badge-min-height)', 'padding: var(--ui-badge-padding-y) var(--ui-badge-padding-x)',
  'line-height: 1.3', 'white-space: nowrap']) assert(badge.includes(rule), rule);
assert(!/(?:^|;)\s*height\s*:/.test(badge), '静态标记须随字体自然增高');
assert(!scoreStyleSource.includes('.ui-static-badge'), '评分页不得重复设置标记的尺寸');
assert(/\.ui-question-heading\s*\{[^}]*flex-wrap:\s*wrap;[^}]*align-items:\s*center;/.test(sharedStyles));
assert(/\.ui-question-title\s*\{[^}]*min-width:\s*0;[^}]*overflow-wrap:\s*anywhere;/.test(sharedStyles));
assert(scoreTemplateSource.includes('<text class="template-footer-label">{{localeCopy.copy_3e5a801039}}</text>'), '题目卡小计不得重复长模板名挤压分值');
assert(scoreStyleSource.includes('font-size: var(--ui-type-body);'));
assert(!/\.summary-total-score\s*\{[^}]*font-size:\s*var\(--ui-type-page\)/s.test(scoreStyleSource), '总分不应使用页面标题字号');
assert(!/\.question-title,\s*\n\s*\.template-title/s.test(scoreStyleSource), 'Pad 不得把题目标题提升为分区标题字号');

console.log('评分页工作上下文、稳定键盘、只读反馈与紧凑排版契约测试通过');
