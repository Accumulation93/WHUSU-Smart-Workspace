'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const admin = path.resolve(__dirname, '../miniprogram/subpackages/scoring/pages/admin');
const scoreCopy = require('../miniprogram/locales/zh-CN/generated/subpackages/scoring/pages/score/score');
const { notScored } = require('../miniprogram/locales/zh-CN/scoringExtension').unknownRatio.fill;
const ratio = (value, max) => scoreCopy.scoreRatio.replace('{value}', value).replace('{max}', max);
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
  const workbench = require(path.join(admin, 'adminWorkbenchBehavior')).methods;
  const copy = require(path.resolve(admin, '../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/resultBehavior'));
  const { target, targetRecordRows, recordDetail } = fixture();
  const requests = [];
  const page = {
    ...methods,
    _overview: { rows: [target] },
    data: {
      currentActivityId: 'activity', systemConfig: { timezone: 'Asia/Shanghai' },
      activeTab: 'results', scoringWorkspace: true, loadingMap: {},
      scoreResultsView: { overviewVisibleRows: [target] }, authorizationEnforced: true, canReadScoreResults: true
    },
    setData(patch) { Object.assign(this.data, patch); },
    setLoading: workbench.setLoading,
    scoringOperationPending: workbench.scoringOperationPending,
    switchTab: workbench.switchTab,
    loadActivityList() {},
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
  await page.openTargetScoreRecords(event({ targetId: target.id }));
  await page.openScoreRecordDetail(event(rows[0]));
  page.data.canReadScoreResults = true;
  await page.openScoreRecordDetail(event(rows[0]));
  assert.deepEqual(requests, [['getScoreResults', 'targetRecords', target.id], ['getScoreResults', 'recordDetail', 'record-a']]);
  const questions = index => page.data.recordDetail.templates[index].questions;
  assert.deepEqual(questions(0).map(q => [q.score, q.isUnknown, q.hasScoreLabel]), [
    [8, false, true], [0, false, false], [0, true, false]
  ]);
  assert.equal(page.data.recordDetail.templates[0].unknownPercent, 33.333);
  assert.equal(page.data.recordDetail.templates[0].allUnknown, false);
  assert.deepEqual(page.data.recordDetail.templates.map(item => [item.scoreText, item.scoreNote, item.weight]), [
    [ratio(8, 20), scoreCopy.unknownCountNote(1), 0.6],
    [ratio(8, 10), '', 0.4]
  ]);
  assert.equal(page.data.recordDetail.scorerRole, null);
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
  rows[1].scorerName = rows[0].scorerName;
  await page.openScoreRecordDetail(event(rows[1]));
  assert.equal(page.data.recordDetail.excludedByRequireAll, true);
  assert.deepEqual(page.data.recordDetail.scorerRole, {
    department: rows[1].scorerDepartment, workGroup: rows[1].scorerWorkGroup, identity: rows[1].scorerIdentity
  });
  // 在加载过程中退出，迟到的明细不应遮挡原列表。
  const late = page.openScoreRecordDetail(event(rows[1]));
  page.closeScoreRecordDetail();
  await late;
  assert.equal(page.data.recordDetailPopupVisible, false);
  assert.equal(page.data.recordDetail, null);
  assert.equal(page.data.targetRecordRows.length, 3);
  page.switchTab(event({ tab: 'activities' }));
  assert.equal(page.data.activeTab, 'activities');
  page.data.activeTab = 'results';
  const read = page.callCloud;
  const template = recordDetail.templates[0];
  const answer = { ...template.questions[2], allowUnknown: true };
  const zero = { ...answer, isUnknown: false };
  const templateWith = (questions, unknownCount) => ({
    ...template, score: 0, weightedScore: 0, unknownCount, unknownEligibleCount: questions.length, questions
  });
  const open = () => page.openScoreRecordDetail(event(rows[1]));
  const showTemplate = value => async () => ({ status: 'success', recordDetail: { ...recordDetail, templates: [value] } });
  const zeroOnly = scoreCopy.scoreValue.replace('{value}', 0);
  for (const [questions, count, expected, text, noteCount] of [
    [[answer], 1, true, notScored, 1],
    [[zero], 0, false, ratio(0, 10), 0],
    [[answer, zero], 1, false, ratio(0, 10), 1],
    [[answer], 0, false, zeroOnly, 0],
    [[{ ...zero, maxValue: null }], 0, false, zeroOnly, 0],
    [[{ ...zero, weight: 0.75 }, { ...zero, maxValue: 15, weight: 0.5 }, answer], 1, false, ratio(0, 15), 1]
  ]) {
    page.callCloud = showTemplate(templateWith(questions, count));
    await open();
    const shown = page.data.recordDetail.templates[0];
    assert.equal(shown.allUnknown, expected);
    assert.deepEqual([shown.score, shown.weight, shown.scoreText, shown.scoreNote],
      [0, template.weight, text, scoreCopy.unknownCountNote(noteCount)]);
    page.closeScoreRecordDetail();
  }
  // 明细失败时留在原名单并允许再次点击。不能展示错行数据或透传原始错误。
  const toast = require(path.resolve(admin, '../../../../utils/appToast'));
  const savedToast = toast.showToast;
  const messages = [];
  toast.showToast = options => messages.push(options.title);
  try {
    for (const failure of [
      async () => ({ status: 'success' }),
      async () => ({ status: 'success', recordDetail: { ...recordDetail, recordId: 'other' } }),
      showTemplate(templateWith([], 0)),
      async () => ({ status: 'error', message: 'internal_error' }),
      async () => { throw new Error('offline'); }
    ]) {
      page.callCloud = failure;
      await open();
      assert.equal(page.data.recordDetailPopupVisible, false);
      assert.equal(page.data.recordDetail, null);
      assert.equal(page.data.targetRecordRows, rows);
      assert.deepEqual(messages.splice(0), [copy.copy_0dce54533e]);
      page.callCloud = read;
      await open();
      assert.equal(page.data.recordDetail.recordId, rows[1].recordId);
      page.closeScoreRecordDetail();
    }
    page.callCloud = async () => { throw new Error('late'); };
    const stale = open();
    page.closeScoreRecordDetail();
    page.callCloud = read;
    await Promise.all([stale, open()]);
    assert.deepEqual(messages, []);
    assert.equal(page.data.recordDetailPopupVisible, true);
    page.closeScoreRecordDetail();
  } finally {
    toast.showToast = savedToast;
    page.callCloud = read;
  }
  page.callCloud = async () => ({ status: 'success', targetRecordRows: [
    { ...rows[1], historicalOnly: true, scorerHistoricalAssignmentUnavailable: true }
  ] });
  await page.openTargetScoreRecords(event({ targetId: target.id }));
  const historical = page.data.targetRecordRows[0];
  assert.deepEqual([historical.canViewDetail, historical.departmentText, historical.identityText, historical.workGroupText],
    [true, copy.historicalAssignmentUnavailable, '', '']);
  page.callCloud = read;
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
  page.callCloud = successful;
  await checkResultNavigation(page, event, target);
  await checkResultContext();
  await checkResultGroupTitles(methods, event);
}

async function checkResultGroupTitles(methods, event) {
  const picker = require('../miniprogram/locales/zh-CN/personnelPicker');
  const departmentList = [{ id: 'a', name: '甲部' }, { id: 'b', name: '乙部' }];
  const workGroupList = ['甲部 · 综合组', '综合组', '研讨 · 交流组', '甲部 · 研讨 · 交流组',
    '乙部 · 交流组', '甲部工作组 · 第三队', '甲部 · 甲部 · 展览', '乙部 · 综合组']
    .map((name, index) => ({ id: 'g' + index, name, departmentId: index === 7 ? 'b' : 'a' }));
  const rows = workGroupList.map(({ id, name, departmentId }) => ({
    id, department: departmentList.find(d => d.id === departmentId).name,
    workGroup: name, identity: '学员', finalScore: 80
  }));
  const labels = [picker.groupWithDepartment('综合组', ''), '综合组', '研讨 · 交流组',
    picker.groupWithDepartment('研讨 · 交流组', ''), '乙部 · 交流组', '甲部工作组 · 第三队', '甲部 · 展览', '综合组'];
  const page = {
    ...methods, _overview: { raw: rows, complete: true }, data: {
      currentActivityId: 'a', resultTargetKind: 'person', systemConfig: {}, departmentList, workGroupList,
      resultFilters: require(path.join(admin, 'modules/adminUtils')).emptyResultFilters(),
      scoreResultsRaw: {}
    },
    setData(patch) { Object.assign(this.data, patch); },
    async callCloud() {
      return {
        status: 'success',
        // 部门标题是旧响应中仅有的部门信息，单独返回一行时仍需与完整目录同名消歧。
        scorerCompletionRows: [{ scorerKey: 's', workGroup: rows[0].workGroup, identity: '学员' }],
        scorerTargetRows: rows.map(r => ({ targetDepartment: r.department, targetWorkGroup: r.workGroup, targetIdentity: r.identity })),
        targetRecordRows: rows.map(r => ({ scorerDepartment: r.department, scorerWorkGroup: r.workGroup }))
      };
    }
  };
  const data = page.data;
  const group = row => row.resultTags.find(tag => tag.kind === 'workGroup').text;
  page.applyScoreResultFilters();
  assert.deepEqual(data.scoreResultsView.overviewVisibleRows.map(row => row.workGroupLabel), labels);
  await page.toggleDepartmentScorers(event({ groupName: '甲部' }));
  assert.deepEqual(data.departmentScorerRows[0].resultTags.map(tag => tag.text), [labels[0], '学员']);
  await page.openScorerTargetPopup(event({ scorerKey: 's' }));
  assert.deepEqual(data.scorerTargetPopupRows.map(group), labels);
  assert.deepEqual(data.scorerTargetPopupRows[7].resultTags.map(tag => tag.text), ['乙部', '综合组', '学员']);
  await page.loadTargetScoreRecords('a', { id: 'a', name: '成员' });
  assert.deepEqual(data.targetRecordRows.map(row => row.workGroupText), labels);
  data.resultFilters.department = '甲部';
  data.resultFilters.workGroup = '甲部 · 综合组';
  page.applyScoreResultFilters();
  assert.deepEqual(data.scoreResultsView.overviewVisibleRows.map(row => row.id), ['g0']);
  assert.equal(data.scoreResultsView.overviewVisibleRows[0].workGroupLabel, labels[0]);
  assert.equal(page._overview.raw[0].workGroup, '甲部 · 综合组');
}

async function checkResultNavigation(page, event, target) {
  const previous = global.wx;
  const moves = [], ticks = [], queries = [];
  let y = 510, headerTop = 1020;
  global.wx = {
    ...previous,
    getWindowInfo: () => ({windowHeight:650}),
    pageScrollTo: step => { moves.push(step.scrollTop); y = step.scrollTop; },
    nextTick: callback => ticks.push(callback)
  };
  page.createSelectorQuery = () => ({
    select(selector) { assert.equal(selector, '.result-drill-header'); return this; },
    boundingClientRect() { return this; },
    selectViewport() { return this; },
    scrollOffset() { return this; },
    exec(done) { queries.push(() => done([{top:headerTop,bottom:headerTop+42},{scrollTop:y}])); }
  });
  const data = page.data;
  const read = page.callCloud;
  Object.assign(data, { navTopPx:60, selectedCompletionDepartment:'', resultFilters:{}, activeTab:'results' });
  const open = () => page.openTargetScoreRecords(event({targetId:target.id}));
  const flush = () => {
    while (ticks.length) ticks.shift()();
    while (queries.length) queries.shift()();
  };
  try {
    await open();
    flush();
    assert.deepEqual(moves,[1470]);
    page.closeTargetScoreRecords();
    flush();
    assert.deepEqual(moves,[1470,510]);
    await open();
    flush();
    page.closeTargetScoreRecords();
    await open();
    flush();
    assert.equal(y, 2430, '上一次关闭后的定位不能覆盖新打开的记录');
    page.closeTargetScoreRecords();
    flush();
    const count = moves.length;
    await open();
    while (ticks.length) ticks.shift()();
    page.closeTargetScoreRecords();
    flush();
    assert.equal(moves.length,count);
    await open();
    data.activeTab = 'templates';
    flush();
    assert.equal(moves.length,count);
    page.closeTargetScoreRecords();
    data.activeTab = 'results';
    y = 810;
    page.callCloud = async (name, params) => params.dataType === 'completion'
      ? {status:'success',scorerCompletionRows:[{scorerKey:'s1', scorerName:'A', identity:'Role', workGroup:'Team'}]}
      : {status:'success',scorerTargetRows:[
        {targetId:'1',targetDepartment:'D',targetIdentity:'Member',targetWorkGroup:'D · Team'},
        {targetId:'2',targetHistoricalAssignmentUnavailable:true,targetDepartment:'Old'}
      ]};
    await page.toggleDepartmentScorers(event({groupName:'D'}));
    flush();
    assert.equal(y,1770);
    assert.deepEqual(Array.from(page.data.departmentScorerRows[0].resultTags,t=>t.text),['Team','Role']);
    await page.openScorerTargetPopup(event({scorerKey:'s1'}));
    assert.deepEqual(Array.from(page.data.scorerTargetPopupRows[0].resultTags,t=>t.text),['D','Team','Member']);
    assert.equal(page.data.scorerTargetPopupRows[1].resultTags.length,0);
    assert.ok(page.data.scorerTargetPopupRows[1].detailText);
    page.closeScorerTargetPopup();
    page.closeDepartmentScorers();
    flush();
    assert.equal(y,810);
    await page.toggleDepartmentScorers(event({groupName:'D'}));
    page._pageVisibilityGeneration = 1;
    flush();
    assert.equal(y,810);
    page.closeDepartmentScorers();
    flush();
    headerTop = 130;
    await open();
    flush();
    assert.equal(y,810, '详情首行已可见时保持原位置');
    page.closeTargetScoreRecords();
    flush();
    // 仅标题和一行文字能放下时，长部门、多个标签与提交时间仍在屏外。
    headerTop = 525;
    await open();
    flush();
    assert.equal(y,1275, '标题可见但评分人卡未露全，应展示名单');
    page.closeTargetScoreRecords();
    flush();
    assert.equal(y,810, '收起名单后必须回到刚才选中的人');
    const original = page.callCloud;
    let finish;
    page.callCloud = () => new Promise(resolve => { finish = resolve; });
    const slow = page.toggleDepartmentScorers(event({groupName:'D'}));
    flush();
    y = 910;
    headerTop = 425;
    finish({status:'success',scorerCompletionRows:[{scorerKey:'s'}]});
    await slow;
    flush();
    assert.equal(y,1275, '慢请求加载完成后，原页面空间不够的部分仍应滚进视野');
    page.closeDepartmentScorers();
    flush();
    assert.equal(y,810, '二次定位不能覆盖原位置');
    page.callCloud = original;
    headerTop = 525;
    await page.toggleDepartmentScorers(event({groupName:'D'}));
    flush();
    assert.equal(y,1275, '部门名单也应能看到实际内容');
    page.closeDepartmentScorers();
    flush();
    assert.equal(y,810);
  } finally {
    global.wx = previous;
    page.callCloud = read;
    delete page.createSelectorQuery;
  }
}

async function checkResultContext() {
  const previous = global.wx;
  const moves = [], ticks = [];
  let y = 468;
  global.wx = {
    ...previous,
    getWindowInfo: () => ({ windowHeight: 844 }),
    pageScrollTo: ({ scrollTop }) => { y = scrollTop; moves.push(y); },
    nextTick: fn => ticks.push(fn)
  };
  try {
    const { methods: adminMethods } = require(path.join(admin, 'adminWorkbenchBehavior'));
    const { emptyResultFilters } = require(path.join(admin, 'modules/adminUtils'));
    const event = (dataset, value) => ({ currentTarget: { dataset }, detail: { value } });
    const flush = () => { while (ticks.length) ticks.shift()(); };
    let activities = [{ id: 'A', name: 'A' }, { id: 'B', name: 'B' }];
    const page = {
      ...require(path.join(admin, 'modules/activityBehavior')).methods,
      ...require(path.join(admin, 'modules/resultBehavior')).methods,
      switchTab: adminMethods.switchTab, scoringOperationPending: adminMethods.scoringOperationPending,
      data: {
        currentActivityId: 'A', currentActivityTargetKind: 'person', systemConfig: { timezone: 'Asia/Shanghai' },
        activeTab: 'results', scoringWorkspace: true, loadingMap: {}, scoreResultsRaw: {}, scoreResultsView: {},
        resultFilters: emptyResultFilters(), resultSortOptions: [{ value: 'score_desc' }, { value: 'name_asc' }]
      },
      setLoading(k, value) { this.data.loadingMap[k] = value; },
      setData(patch) {
        for (const [key, value] of Object.entries(patch)) {
          const parts = key.split('.'), last = parts.pop();
          parts.reduce((obj, k) => obj[k], this.data)[last] = value;
        }
      },
      createSelectorQuery() {
        return {
          select() { return this; }, boundingClientRect() { return this; }, selectViewport() { return this; },
          scrollOffset() { return this; },
          exec(fn) { fn([{ top: 890, bottom: 922 }, { scrollTop: y }]); }
        };
      },
      async callCloud(name, params) {
        if (name !== 'getScoreResults') return { status: 'success', list: activities };
        if (params.dataType === 'targetRecords') return { status: 'success', targetRecordRows: [{ scorerKey: 's' }] };
        return { status: 'success', overviewRows: [{ id: params.activityId, name: params.activityId, department: 'D' }] };
      }
    };
    const load = page.loadScoreResults.bind(page);
    page.loadScoreResults = options => (page.pending = load(options));
    const open = () => page.openTargetScoreRecords(event({ targetId: page.data.currentActivityId }));
    const roundTrip = async () => {
      page.switchTab(event({ tab: 'activities' }));
      await Promise.resolve();
      page.switchTab(event({ tab: 'results' }));
      await new Promise(resolve => setImmediate(resolve));
      await page.pending;
    };
    await page.loadScoreResults();
    await open();
    flush();
    assert.equal(moves.length, 1);
    await roundTrip();
    y = 620;
    page.closeTargetScoreRecords();
    flush();
    assert.equal(y, 620, '跨页签收起时不能跳到上一次的页面位置');
    await open();
    await roundTrip();
    flush();
    assert.equal(y, 620, '切回页签不能执行上次展开时排队的定位');
    for (const field of ['sortMode', 'department']) {
      await open();
      page.onResultFilterChange(event({ field }, '1'));
      await page.pending;
      flush();
      assert.equal(y, 620);
      assert.equal(page.data.selectedResultTarget, null);
    }
    await open();
    activities = activities.slice(1);
    await roundTrip();
    flush();
    assert.equal(page.data.currentActivityId, 'B');
    assert.equal(page.data.scoreResultsView.overviewVisibleRows[0].id, 'B');
    assert.equal(page.data.selectedResultTarget, null, '活动目录自动改选时不能展示前一活动的评分记录');
    assert.deepEqual(page.data.targetRecordRows, []);
    assert.equal(page.data.resultFilters.department, emptyResultFilters().department);
    assert.equal(y, 620);
    page.data.resultFilters.viewMode = 'completion';
    let finish;
    page.callCloud = () => new Promise(resolve => { finish = resolve; });
    const pending = page.toggleDepartmentScorers(event({ groupName: 'D' }));
    page.resetCurrentResultRows();
    finish({ status: 'success', scorerCompletionRows: [{ scorerKey: 's' }] });
    await pending;
    flush();
    assert.deepEqual(page.data.departmentScorerRows, [], '旧部门名单不应回写已清空的结果');
    assert.equal(y, 620);
    page.data.departmentScorerRows = [{ scorerKey: 's', scorerName: 'S' }];
    const popup = page.openScorerTargetPopup(event({ scorerKey: 's' }));
    page.clearScoreResultsState();
    finish({ status: 'success', scorerTargetRows: [{ targetId: 'a' }] });
    await popup;
    assert.deepEqual(page.data.scorerTargetPopupRows, [], '旧评分对象不能回写已清空的弹窗');
  } finally {
    global.wx = previous;
  }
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
  const targetLabel = "{{resultTargetKind === 'object' ? scoringExtension.targets : localeCopy.copy_00ed459adb}}";
  assert.equal(list.split(targetLabel).length - 1, 2);
  assert.ok(list.includes('class="progress-row" wx:if="{{item.expectedScorerCount > 0 || item.submittedScorerCount > 0}}"'));
  assert.ok(list.includes('!selectedResultTarget.objectiveItems.length && !targetRecordLoading && !targetRecordError'));
  assert.ok(list.includes('selectedResultTarget.objectiveItems.length && (targetRecordError || (!targetRecordLoading && targetRecordRows.length))'));
  assert.ok(list.includes('!targetRecordRows.length && !selectedResultTarget.objectiveItems.length'));
  assert.ok(list.includes('catchtap="retryTargetScoreRecords"'));
  assert.ok(list.includes('bindtap="openScoreRecordDetail"'));
  assert.ok(list.includes("item.canViewDetail ? item.recordId : ''"));
  assert.ok(list.includes("item.canViewDetail ? 'ui-press-card' : 'none'"));
  assert.ok(list.includes('bindtogglescorelabel="toggleScoreLabel"'));
  assert.ok(detail.includes('catchtap="emitToggleScoreLabel"'));
  assert.ok(detail.includes('wx:if="{{canRevoke}}"'));
  assert.ok(detail.includes('recordDetail.excludedByRequireAll'));
  assert.ok(detail.includes('recordDetail.scorerRole.workGroup'));
  assert.ok(detail.includes('wx:if="{{question.isUnknown}}"'));
  assert.ok(detail.includes('{{item.scoreText}}'));
  assert.ok(detail.includes('wx:if="{{item.scoreNote}}"'));
  assert.ok(detail.includes('{{item.weight}}'));
  assert.doesNotMatch(detail, /item\.weightedScore|copy_01fb465b6e|item\.unknownPercent|item\.unknownEligibleCount/);
  assert.ok(detail.includes('ui-dialog-shell--grid-body'));
  assert.ok(detail.includes('ui-dialog-scroll--natural'));
  assert.match(declarations(detailStyles, '.score-label-toggle'), /min-height:\s*max\(32px, var\(--ui-compact-height\)\)/);
  assert.match(declarations(detailStyles, '.detail-template-scores .score-tag'), /flex:\s*1 0 auto/);
  assert.ok(detail.includes('unknownSelected}}</view>'));
  assert.ok(detail.includes('{{question.score}} / {{question.maxValue}}'));
  assert.doesNotMatch(list + detail, /scorerStudentId|recordDetail\.(?:scorer|target)\.studentId/);
  // 工作台与组件有不同的样式边界，明细不能只依赖宿主页面的通用样式。
  assert.ok(list.includes('score-review-list'));
  assert.equal(list.split('wx:for="{{item.resultTags}}"').length - 1, 2);
  assert.equal(list.split('list-card result-drill-panel').length - 1, 2);
  for (const selector of ['.list-card', '.result-drill-panel']) {
    assert.doesNotMatch(declarations(listStyles, selector), /animation(?:-name)?:\s*(?!\s*none)\S/);
  }
  assert.ok(list.includes('wx:if="{{item.hasFinalScore}}" class="score-label"'));
  assert.match(declarations(listStyles, '.large-scroll'), /max-height:\s*44vh/);
  const selector = '.result-table.ui-data-grid--complex > .result-table-head.ui-data-row--header';
  const header = listStyles.indexOf(selector);
  assert.ok(header >= 0);
  assert.ok(listStyles.slice(listStyles.lastIndexOf('@media',header), header).includes('(max-width: 519px)'));
  assert.match(declarations(listStyles, selector), /display:\s*none/);
  for (const name of ['scorer-result-card', 'scorer-inline-status', 'result-meta-chip']) {
    assert.ok(list.includes(name), name);
    assert.match(declarations(listStyles, '.' + name), /border-radius:/, name + ' 缺少卡片或标签圆角');
  }
  for (const name of ['scorer-result-card', 'result-meta-chip-dept', 'result-meta-chip-identity', 'result-meta-chip-workgroup']) {
    assert.match(declarations(listStyles, '.' + name), /background:.*gradient/, name + ' 缺少渐变背景');
  }
  for (const name of ['detail-summary-card', 'question-card', 'detail-question', 'score-tag']) {
    assert.ok(detail.includes(name), name);
    assert.match(declarations(detailStyles, '.' + name), /border-radius:/, name + ' 缺少组件内圆角');
  }
  // 明细卡片保留自身外观，展开分值说明的按钮从全局组件库获得圆角和外观。
  assert.ok(detail.includes('class="score-label-toggle ui-motion-chip ui-action-quiet"'));
  assert.match(read(dialog + '.js'), /styleIsolation:\s*['"]apply-shared['"]/);
  assert.match(read('../../../../app.wxss'), /@import\s+['"]\.\/styles\/actions\.wxss['"]/);
  const toggleAction = declarations(read('../../../../styles/actions.wxss'), '.ui-action-quiet');
  assert.match(toggleAction, /border-radius:\s*var\(--ui-compact-radius\)/);
  assert.match(toggleAction, /background:\s*var\(--ui-action-secondary-fill\)/);
  assert.match(toggleAction, /border:\s*1rpx solid var\(--ui-action-secondary-line\)/);
  assert.match(toggleAction, /box-shadow:\s*none;/);
  assert.doesNotMatch(declarations(detailStyles, '.score-label-toggle'), /(?:border-radius|background(?:-color)?|box-shadow|color|font-weight)\s*:/);
  assert.ok(detail.includes('question-score-corner ui-static-badge ui-static-badge--score'));
  assert.ok(detail.includes('question-score-corner ui-static-badge ui-static-badge--warning'));
  for (const name of ['detail-summary-card', 'question-card', 'detail-question', 'score-tag-template', 'detail-exclusion-note']) {
    assert.match(declarations(detailStyles, '.' + name), /background:/, name + ' 缺少组件内背景');
  }
}

module.exports = { fixture };

if (require.main === module) {
  checkDrillDown().then(() => {
    checkPresentation();
    console.log('评分明细测试通过，覆盖 3 种评分状态、历史工作角色缺失、2 个模板、零分与部分或全部不了解、说明展开、权限、3 种名单与 5 种明细失败重试、空名单和加载中关闭后切页。');
  }).catch(error => { console.error(error); process.exitCode = 1; });
}
