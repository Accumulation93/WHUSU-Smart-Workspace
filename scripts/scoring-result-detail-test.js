'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const admin = path.resolve(__dirname, '../miniprogram/subpackages/scoring/pages/admin');
const dialog = 'components/scoreRecordDetailDialog/scoreRecordDetailDialog';

// 仅使用虚构数据。列表接口没有分数和答案，进入某条记录后才获取逐题明细。
function fixture() {
  const copy = require('../server/src/locales/zh-CN/modules/scoring');
  const pending = require(path.resolve(admin, '../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/resultBehavior')).copy_8d112a0e5f;
  const target = { id: 'target-a', name: '测试成员', rankDisplay: '1', hasFinalScore: true, finalScoreDisplay: '86.500' };
  const completed = {
    targetId: target.id, scorerKey: 'a', scorerName: '林小雨', scorerDepartment: '文化活动部',
    scorerIdentity: '负责人', scorerWorkGroup: '策划组', submittedAt: '2026-12-01T10:41:00+08:00',
    recordId: 'record-a', status: 'completed', statusText: copy.statusCompleted
  };
  const targetRecordRows = [
    completed,
    { ...completed, scorerKey: 'b', scorerName: '江一帆', scorerDepartment: '志愿服务与社会实践部',
      scorerWorkGroup: '校内志愿服务协调组', recordId: 'record-b', status: 'inactive',
      statusText: copy.statusInactive, excludedByRequireAll: true },
    { ...completed, scorerKey: 'c', scorerName: '杨春晓', scorerWorkGroup: '', recordId: '', status: 'pending',
      statusText: pending, submittedAt: null }
  ];
  const question = {
    questionIndex: 1, question: '能否按计划完成本月任务，并及时向协作成员反馈进展？',
    score: 8, maxValue: 10, weight: 1, scoreLabel: '按时完成任务，并主动反馈进展。', isUnknown: false
  };
  const template = {
    templateId: 't1', templateName: '日常工作与团队协作', score: 8, weight: 0.6, weightedScore: 4.8,
    unknownCount: 1, unknownEligibleCount: 3, unknownPercent: 33.333,
    unknownRatioRules: [{ scopeType: 'record', maxPercent: 50 }],
    questions: [
      question,
      { ...question, questionIndex: 2, question: '活动结束后是否及时整理材料？', score: 0, scoreLabel: '' },
      { ...question, questionIndex: 3, question: '是否主动承担跨组协调工作？', score: 0, isUnknown: true, scoreLabel: '' }
    ]
  };
  const recordDetail = {
    recordId: completed.recordId, submittedAt: completed.submittedAt, scorer: { name: completed.scorerName },
    target: { id: target.id, name: target.name },
    templates: [template, { ...template, templateId: 't2', templateName: '活动执行', weight: 0.4,
      weightedScore: 3.2, unknownRatioRules: [], unknownCount: 0, unknownEligibleCount: 0, unknownPercent: 0,
      questions: [{ ...question, question: '是否及时核对现场物资？' }] }]
  };
  return { target, targetRecordRows, recordDetail };
}

async function checkDrillDown() {
  global.wx = { getStorageSync() {}, removeStorageSync() {}, showToast(options) { assert.fail(options.title); } };
  global.Behavior = options => options;
  let component;
  global.Component = options => { component = options.methods; };
  require(path.join(admin, dialog));
  const { methods } = require(path.join(admin, 'modules/resultBehavior'));
  const { target, targetRecordRows, recordDetail } = fixture();
  const requests = [];
  const page = {
    ...methods,
    data: {
      currentActivityId: 'activity', systemConfig: { timezone: 'Asia/Shanghai' },
      scoreResultsView: { overviewRows: [target] }, authorizationEnforced: true, canReadScoreResults: true
    },
    setData(patch) { Object.assign(this.data, patch); },
    setLoading() {},
    async callCloud(name, params) {
      requests.push([name, params.dataType, params.targetId || params.recordId]);
      return params.dataType === 'targetRecords' ? { status: 'success', targetRecordRows } : { status: 'success', recordDetail };
    }
  };
  const event = dataset => ({ currentTarget: { dataset } });
  await page.openTargetScoreRecords(event({ targetId: target.id }));
  const rows = page.data.targetRecordRows;
  assert.deepEqual(rows.map(row => [row.statusClass, row.canViewDetail]), [
    ['status-completed', true], ['status-inactive', true], ['status-pending', false]
  ]);
  assert.equal(rows[1].workGroupText, targetRecordRows[1].scorerWorkGroup);
  assert.ok(rows[0].submittedAtText);
  await page.openScoreRecordDetail(event(rows[2]));
  page.data.canReadScoreResults = false;
  await page.openScoreRecordDetail(event(rows[0]));
  page.data.canReadScoreResults = true;
  await page.openScoreRecordDetail(event(rows[0]));
  assert.deepEqual(requests, [['getScoreResults', 'targetRecords', target.id], ['getScoreResults', 'recordDetail', 'record-a']]);
  const questions = index => page.data.recordDetail.templates[index].questions;
  assert.deepEqual(questions(0).map(q => [q.score, q.isUnknown, q.hasScoreLabel]), [
    [8, false, true], [0, false, false], [0, true, false]
  ]);
  assert.equal(page.data.recordDetail.templates[0].unknownPercent, 33.333);
  const toggle = () => component.emitToggleScoreLabel.call({
    triggerEvent(type, detail) {
      assert.equal(type, 'togglescorelabel');
      page.toggleScoreLabel({ detail });
    }
  }, event({ templateIndex: 1, questionIndex: 0 }));
  toggle();
  assert.equal(questions(0)[0].scoreLabelExpanded, false);
  assert.equal(questions(1)[0].scoreLabelExpanded, true);
  toggle();
  assert.equal(questions(1)[0].scoreLabelExpanded, false);
  recordDetail.recordId = rows[1].recordId;
  recordDetail.excludedByRequireAll = rows[1].excludedByRequireAll;
  await page.openScoreRecordDetail(event(rows[1]));
  assert.equal(page.data.recordDetail.excludedByRequireAll, true);
  // 在加载过程中退出，迟到的明细不应遮挡原列表。
  const late = page.openScoreRecordDetail(event(rows[1]));
  page.closeScoreRecordDetail();
  await late;
  assert.equal(page.data.recordDetailPopupVisible, false);
  assert.equal(page.data.recordDetail, null);
  assert.equal(page.data.targetRecordRows.length, 3);
  page.closeTargetScoreRecords();
  assert.deepEqual(page.data.targetRecordRows, []);

  // 读取失败不能冒充无人评分。授权失效时不允许通过重试再次读取。
  const load = () => page.openTargetScoreRecords(event({ targetId: target.id }));
  const successful = page.callCloud;
  for (const failure of [
    async () => ({ status: 'error' }),
    async () => ({ status: 'success' }),
    async () => { throw new Error('offline'); }
  ]) {
    page.callCloud = failure;
    await load();
    assert.ok(page.data.targetRecordError);
    assert.equal(page.data.targetRecordLoading, false);
    assert.equal(page.data.targetRecordCountText, '');
    page.callCloud = successful;
    page.data.canReadScoreResults = false;
    const before = requests.length;
    await page.retryTargetScoreRecords();
    assert.equal(requests.length, before);
    page.data.canReadScoreResults = true;
    await Promise.all([page.retryTargetScoreRecords(), page.retryTargetScoreRecords()]);
    assert.equal(requests.length, before + 1);
    assert.deepEqual(requests.at(-1), ['getScoreResults', 'targetRecords', target.id]);
    assert.equal(page.data.targetRecordError, '');
    assert.equal(page.data.targetRecordCountText, '3');
  }
  page.callCloud = async () => ({ status: 'success', targetRecordRows: [] });
  await load();
  assert.equal(page.data.targetRecordError, '');
  assert.equal(page.data.targetRecordCountText, '0');
  page.callCloud = async () => { throw new Error('offline'); };
  const lateFailure = load();
  page.closeTargetScoreRecords();
  await lateFailure;
  assert.equal(page.data.targetRecordError, '');
  assert.equal(page.data.selectedResultTarget, null);
}

function declarations(styles, selector) {
  const rules = styles.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g);
  return Array.from(rules)
    .filter(rule => rule[1].split(',').some(item => item.trim().endsWith(selector)))
    .map(rule => rule[2]).join('\n');
}

function checkPresentation() {
  const read = file => fs.readFileSync(path.join(admin, file), 'utf8');
  const list = read('adminWorkbenchContent.wxml');
  const detail = read(dialog + '.wxml');
  const listStyles = read('adminWorkbenchStyles.wxss');
  const detailStyles = read(dialog + '.wxss');
  assert.ok(list.includes('bindtap="openTargetScoreRecords"'));
  assert.ok(list.includes('catchtap="retryTargetScoreRecords"'));
  assert.ok(list.includes('bindtap="openScoreRecordDetail"'));
  assert.ok(list.includes("item.canViewDetail ? item.recordId : ''"));
  assert.ok(list.includes("item.canViewDetail ? 'ui-press-card' : 'none'"));
  assert.ok(list.includes('bindtogglescorelabel="toggleScoreLabel"'));
  assert.ok(detail.includes('catchtap="emitToggleScoreLabel"'));
  assert.ok(detail.includes('wx:if="{{canRevoke}}"'));
  assert.ok(detail.includes('recordDetail.excludedByRequireAll'));
  assert.ok(detail.includes('wx:if="{{question.isUnknown}}"'));
  assert.ok(detail.includes('unknownSelected}}</view>'));
  assert.ok(detail.includes('{{question.score}} / {{question.maxValue}}'));
  assert.doesNotMatch(list + detail, /scorerStudentId|recordDetail\.(?:scorer|target)\.studentId/);
  // 工作台与组件有不同的样式边界，明细不能只依赖宿主页面的通用样式。
  assert.ok(list.includes('score-review-list'));
  for (const name of ['scorer-result-card', 'scorer-inline-status', 'result-meta-chip']) {
    assert.ok(list.includes(name), name);
    assert.match(declarations(listStyles, '.' + name), /border-radius:/, name + ' 缺少卡片或标签圆角');
  }
  for (const name of ['scorer-result-card', 'result-meta-chip-dept', 'result-meta-chip-identity', 'result-meta-chip-workgroup']) {
    assert.match(declarations(listStyles, '.' + name), /background:.*gradient/, name + ' 缺少渐变背景');
  }
  for (const name of ['detail-summary-card', 'question-card', 'detail-question', 'score-tag', 'score-label-toggle']) {
    assert.ok(detail.includes(name), name);
    assert.match(declarations(detailStyles, '.' + name), /border-radius:/, name + ' 缺少组件内圆角');
  }
  for (const name of ['detail-summary-card', 'question-card', 'detail-question', 'score-tag-template', 'score-tag-unknown']) {
    assert.match(declarations(detailStyles, '.' + name), /background:/, name + ' 缺少组件内背景');
  }
}

module.exports = { fixture };

if (require.main === module) {
  checkDrillDown().then(() => {
    checkPresentation();
    console.log('评分明细测试通过，覆盖 3 种评分状态、2 个模板、零分与不了解、说明展开、权限、3 种失败重试、空名单和迟到响应。');
  }).catch(error => { console.error(error); process.exitCode = 1; });
}
