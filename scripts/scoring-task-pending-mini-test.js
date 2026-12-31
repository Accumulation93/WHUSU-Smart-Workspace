'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');

const file = path.resolve(__dirname, '../miniprogram/subpackages/scoring/pages/scorerTasks/scorerTasks.js');
const pageRequire = createRequire(file);
const tap = (dataset, value) => ({ currentTarget: { dataset }, detail: { value } });
const row = index => ({ scorerKey: 'k' + index, scorerName: 'A', department: index === 50 ? 'E' : 'D',
  workGroup: 'M', identity: 'R', assignmentId: 'k' + index, pendingCount: 1, expectedCount: 3, submittedCount: 2 });
const person = targetId => ({ status: 'pending', targetKind: 'person', targetId, targetName: 'A',
  targetDepartment: 'D', targetIdentity: 'R', targetWorkGroup: 'M' });
const details = (...scorerTargetRows) => ({ status: 'success', activity: { id: 'a', targetKind: 'person' }, scorerTargetRows });

function fixture() {
  let definition;
  const messages = [];
  const sheets = [];
  const files = [];
  const snapshot = { orgId: 'org', contextId: 'ctx', role: 'user' };
  const session = {};
  vm.runInNewContext(fs.readFileSync(path.resolve(__dirname, '../miniprogram/utils/orgSession.js'), 'utf8'), {
    module: session, require() { return {}; }, getApp: () => ({ globalData: { __authSessionSnapshot: snapshot } })
  });
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), {
    Page(value) { definition = value; },
    setTimeout, clearTimeout,
    require(id) {
      if (id.endsWith('/operationEvents')) return require('../miniprogram/utils/operationEvents');
      if (id.endsWith('/orgSession')) return session.exports;
      if (id.endsWith('/appToast')) return { showActionSheet: options => sheets.push(options) };
      if (id.endsWith('/tableFile')) return { saveAndShareFile: (...args) => files.push(args) };
      if (id.endsWith('/actionFeedback')) return reason => messages.push(reason);
      if (id.endsWith('/participantTags') || id.endsWith('/workGroupScope') || id.includes('/locales/')) return pageRequire(id);
      return {};
    }
  });
  const page = { ...definition, messages, snapshot, sheets, files, setData(patch) {
    for (const [key, value] of Object.entries(patch)) {
      const parts = key.split('.');
      const last = parts.pop();
      parts.reduce((obj, part) => obj[part], this.data)[last] = value;
    }
  } };
  Object.assign(page.data, { activityId: 'a', scorerRows: [row(0), row(1)] });
  return page;
}

test('进度条宽度含边框，平板进度栏和轨道不随屏宽放大', async () => {
  const page = fixture();
  page.callCloud = async () => ({ status: 'success', scorers: [row(0), { ...row(1), submittedCount: 6 }] });
  await page.loadData();
  const [partial, full] = page.data.scorerRows;
  assert.equal(partial.progressPercentText, '67%');
  assert.equal(full.progressText, '3/3');
  assert.match(full.progressFillStyle, /^width:\s*100%;/);
  const styles = fs.readFileSync(path.join(path.dirname(file), 'scorerTasks.wxss'), 'utf8');
  assert.match(styles, /\.progress-track\s*\{[^}]*box-sizing:\s*border-box/);
  assert.match(styles, /@media\s*\(min-width:\s*520px\)\s*\{[^@]*\.task-table \.task-col-progress\s*\{[^}]*min-width:\s*\d+px/);
  assert.match(styles, /@media\s*\(min-width:\s*520px\)\s*\{[^@]*\.task-table \.progress-track\s*\{[^}]*height:\s*\d+px/);
});

test('任务岗位分色显示且不拼接、历史缺失时不展示现任岗位', async () => {
  const page = fixture();
  page.callCloud = async () => ({
    status: 'success', scorers: [
      { ...row(0), assignmentLabel: 'R · D · M', assignmentKind: 'staff', needsAssignmentDisambiguation: true },
      { ...row(1), workGroup: 'D · M', assignmentLabel: { assignmentNatureName: 'N' } },
      { ...row(2), historicalAssignmentUnavailable: true }
    ]
  });
  await page.loadData();
  const [one, two, missing] = page.data.scorerRows;
  assert.deepEqual(one.roleTags.map(tag => tag.kind), ['nature', 'department', 'workGroup', 'identity']);
  assert.deepEqual(one.roleTags.slice(1).map(tag => tag.text), ['D', 'M', 'R']);
  assert.deepEqual(two.roleTags.map(tag => tag.text), ['N', 'D', 'M', 'R']);
  assert.deepEqual(missing.roleTags.map(tag => tag.kind), ['role']);
  assert.equal(missing.roleTags[0].text, page.data.localeCopy.historicalAssignmentUnavailable);
});

test('跨两页查同名末项，清空和更换部门后按原组归属筛选，忽略过期组事件', async () => {
  const page = fixture();
  const calls = [];
  page.callCloud = async (name, body) => {
    calls.push({ name, ...body });
    if (name === 'getScoreResults') return details(person('t1'), { status: 'inactive' }, { status: 'submitted' }, person('t2'));
    const scorers = body.offset ? [row(50)] : Array.from({ length: 50 }, (_, i) => row(i));
    return { status: 'success', scorers, pagination: { hasMore: !body.offset, nextOffset: body.offset + 50, total: 51 },
      filterOptions: { departments: ['D', 'E'], identities: ['R'] } };
  };
  await page.loadData();
  assert.deepEqual(calls.map(call => call.offset), [0, 50]);
  assert.equal(page.data.scorerRows.length, 51);
  assert.equal(page.data.filterOptions.workGroups.length, 3);
  await page.openPendingPopup(tap({ index: '50', scorerKey: 'k50' }));
  assert.deepEqual(calls.at(-1), { name: 'getScoreResults', activityId: 'a', dataType: 'scorerTargets', scorerKey: 'k50' });
  assert.deepEqual(Array.from(page.data.pendingPopupList, item => item.targetAssignmentId), ['t1', 't2']);
  assert.equal(page.data.pendingPopupList[1].workGroup, 'M');
  page.closePendingPopup();
  let pending;
  const load = page.loadData.bind(page);
  page.loadData = () => (pending = load());
  const choose = async (field, value, department) => { page.onFilterChange(tap({field, department}, value)); await pending; };
  await choose('department', '2');
  await choose('workGroup', '1', 'E');
  await choose('department', '0');
  assert.equal(calls.at(-1).filters.department, 'E');
  await choose('department', '1');
  assert.equal(page.data.workGroupIndex, 0);
  const count = calls.length;
  await choose('workGroup', '1', 'E');
  await page.openPendingPopup(tap({ index: '50', scorerKey: 'k0' }));
  assert.equal(calls.length, count);
});

test('对象活动按授权完成情况列出未完成人员，打开后只显示未评对象', async () => {
  const page = fixture();
  page.data.targetKind = 'object';
  const activity = { id: 'a', targetKind: 'object' };
  page.callCloud = async (name, body) => {
    assert.equal(name, 'getScoreResults');
    if (body.dataType === 'completion') return { status: 'success', activity,
      scorerCompletionRows: [row(0), { ...row(1), pendingCount: 0 }] };
    return { status: 'success', activity, scorerTargetRows: [
      { targetKind: 'object', targetId: 'o', targetName: 'Name', targetGroupName: 'G', status: 'pending' }, { status: 'submitted' }
    ] };
  };
  await page.loadData();
  assert.equal(page.data.stats.totalPendingScorers, 1);
  await page.openPendingPopup(tap({ index: '0', scorerKey: 'k0' }));
  assert.deepEqual(JSON.parse(JSON.stringify(page.data.pendingPopupList)), [{ id: 'o', name: 'Name', groupName: 'G' }]);
});

test('关闭后切换同名评分人和切换角色均不接受迟到的未评名单', async () => {
  const page = fixture();
  let finish;
  page.callCloud = () => new Promise(resolve => { finish = resolve; });
  const old = page.openPendingPopup(tap({ index: 0 }));
  page.closePendingPopup();
  const first = finish;
  const recent = page.openPendingPopup(tap({ index: 1 }));
  finish(details(person('recent')));
  await recent;
  first(details(person('old')));
  await old;
  assert.equal(page.data.pendingPopupList[0].targetAssignmentId, 'recent');
  const changed = page.openPendingPopup(tap({ index: 0 }));
  page.snapshot.contextId = 'new';
  finish(details(person('old')));
  await changed;
  assert.equal(page.data.pendingPopupList.length, 0);
});

test('权限不足、网络失败和不完整回包不显示全部完成，已提交目标才可显示完成', async () => {
  const page = fixture();
  for (const item of [{status:'forbidden'}, {statusCode:403}, new Error(), details(), details({status:'unknown'}),
    {status:'success',scorers:[row(0)]}, {...details(person('t')), partial:true}, {...details(person('t')), activity:{id:'other'}}]) {
    page.callCloud = async () => { if (item instanceof Error || item.statusCode) throw item; return item; };
    await page.openPendingPopup(tap({ index: 0 }));
    assert.equal(page.data.pendingPopupVisible, false);
    assert.equal(page.data.pendingPopupLoading, false);
  }
  assert.deepEqual(page.messages, ['forbidden','forbidden','read','read','read','read','read','read']);
  page.callCloud = async () => details({ status:'submitted' });
  await page.openPendingPopup(tap({ index: 0 }));
  assert.equal(page.data.pendingPopupVisible, true);
  assert.equal(page.data.pendingPopupList.length, 0);
});

test('分页停滞和结果短缺时不显示不完整名单，页面隐藏后不续读', async () => {
  const page = fixture();
  for (const pagination of [{hasMore:true,nextOffset:0},{hasMore:false,total:2}]) {
    page.callCloud = async () => ({ status:'success',scorers:[row(0)],pagination });
    await page.loadData();
    assert.equal(page.data.tasksReady, false);
    assert.equal(page.data.loading, false);
  }
  assert.deepEqual(page.messages, ['read', 'read']);
  let finish, count = 0;
  page.callCloud = () => new Promise(resolve => { count++; finish = resolve; });
  const old = page.loadData();
  page.onHide();
  finish({status:'success',scorers:[row(0)],pagination:{hasMore:true,nextOffset:1}});
  await old;
  assert.equal(count, 1);
  const load = page.loadData.bind(page);
  let next;
  page.loadData = () => (next = load());
  page.onShow();
  finish({status:'success',scorers:[row(1)]});
  await next;
  assert.equal(page.data.scorerRows[0].scorerKey, 'k1');
});

test('目录读取失败后重试至另一类活动，清除上一活动的岗位筛选、搜索和旧计数', async () => {
  const page = fixture();
  const all = page.data.filters.department;
  const calls = [];
  let phase = 0;
  page.callCloud = async (name, body) => {
    if (name === 'listAccessibleScoreActivities') {
      if (phase === 1) throw new Error('offline');
      return {status:'success',list:[{id:phase ? 'b' : 'a', name:'A', targetKind:phase ? 'object':'person', isCurrent:true}]};
    }
    calls.push({name,...body});
    if (name === 'getScoreResults') {
      return {status:'success',activity:{id:'b',targetKind:'object'},scorerCompletionRows:[{...row(1),department:'F',workGroup:'W'}]};
    }
    return {status:'success',scorers:[row(1),row(50)],filterOptions:{departments:['D','E'],identities:['R']}};
  };
  await page.loadActivities();
  let pending;
  const load = page.loadData.bind(page);
  page.loadData = () => (pending = load());
  page.onKeywordInput({detail:{value:'A'}});
  page.onFilterChange(tap({field:'identity'},'1'));
  await pending;
  page.onFilterChange(tap({field:'workGroup',department:all},'2'));
  await pending;
  await page.loadActivities();
  assert.equal(calls.at(-1).filters.department, 'E');
  assert.equal(calls.at(-1).filters.keyword, 'A');
  phase = 1;
  await page.loadActivities();
  assert.equal(page.data.scorerRows.length, 0);
  assert.equal(page.data.stats.totalPendingScorers, 0);
  assert.equal(page.data.filterOptions.workGroups.length, 1);
  phase = 2;
  await page.loadActivities();
  assert.equal(calls.at(-1).activityId, 'b');
  const {department,identity,workGroup,keyword} = calls.at(-1).filters;
  assert.deepEqual([department,identity,workGroup,keyword], [all,all,all,'']);
  assert.deepEqual(Array.from(page.data.filterOptions.workGroups, item => item.label), [all,'W']);
  assert.equal(page.data.workGroupIndex, 0);
  assert.equal(page.data.scorerRows.length, 1);
});

const flush = () => new Promise(resolve => setImmediate(resolve));
const input = (page, value) => page.onKeywordInput(tap({}, value));
const exportMenu = (page, report = 'summary') => page.exportCurrentViewUnified(tap({ report }));
const batch = scorers => ({ status: 'success', scorers, filterOptions: { departments: ['D','E'], identities: ['R'] } });

test('评分人任务清空搜索立即重读两页，返回前不可导出，导出结果与当前 54 人一致', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const page = fixture();
  const rows = Array.from({length: 54}, (_, i) => ({ ...row(i), scorerName: i ? 'B' + i : 'A' }));
  const calls = [];
  let complete;
  page.callCloud = async (name, body) => {
    calls.push({ name, ...body });
    const found = rows.filter(r => r.scorerName.includes(body.filters.keyword));
    if (name === 'exportScorerTaskStatus') return { status: 'success', fileContent: found.map(r => r.scorerKey).join(',') };
    if (body.offset) await new Promise(resolve => { complete = resolve; });
    return { ...batch(found.slice(body.offset, body.offset + 50)), pagination: {
      hasMore: body.offset + 50 < found.length, total: found.length, nextOffset: body.offset + 50
    } };
  };
  input(page, 'A');
  exportMenu(page);
  assert.equal(page.sheets.length, 0);
  page.onKeywordConfirm(tap({}, 'A'));
  await flush();
  t.mock.timers.tick(1000);
  assert.equal(calls.length, 1);
  assert.equal(page.data.scorerRows.length, 1);
  exportMenu(page);
  const previous = page.sheets.shift();
  input(page, '');
  assert.equal(calls.length, 2);
  assert.equal(page.data.tasksReady, false);
  assert.equal(page.data.scorerRows.length, 0);
  await flush();
  assert.deepEqual(calls.map(c => c.offset), [0, 0, 50]);
  exportMenu(page);
  await page._doExportCurrentView('detail', 'csv');
  assert.equal(page.sheets.length, 0);
  complete();
  await flush();
  assert.equal(page.data.scorerRows.length, 54);
  previous.success({ tapIndex: 1 });
  assert.equal(calls.length, 3);
  exportMenu(page);
  page.sheets.shift().success({ tapIndex: 0 });
  await flush();
  assert.equal(calls.length, 4);
  assert.equal(calls[3].name, 'exportScorerTaskStatus');
  assert.equal(calls[3].filters.keyword, '');
  assert.equal(page.files[0][0], page.data.scorerRows.map(r => r.scorerKey).join(','));
});

test('连续输入只查询最后一次，旧页请求在防抖期返回不改名单、不再取续页', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const page = fixture();
  const queries = [];
  let finishOld;
  page.callCloud = async (name, body) => {
    queries.push(body.filters.keyword);
    if (queries.length === 1) return new Promise(resolve => { finishOld = resolve; });
    return batch([{ ...row(2), scorerName: body.filters.keyword }]);
  };
  const old = page.loadData();
  input(page, 'X');
  input(page, 'XY');
  input(page, 'XYZ');
  finishOld({ ...batch([row(0)]), pagination: {hasMore: true, nextOffset: 1, total: 2} });
  await old;
  assert.deepEqual(queries, ['']);
  exportMenu(page);
  assert.equal(page.sheets.length, 0);
  t.mock.timers.tick(1000);
  await flush();
  page.onKeywordConfirm(tap({}, 'XYZ'));
  assert.deepEqual(queries, ['', 'XYZ']);
  assert.equal(page.data.scorerRows[0].scorerName, 'XYZ');
});

test('粘贴后切同名职能组立刻按所属部门查询，迟到旧回包不使导出条件回退', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const page = fixture();
  const calls = [];
  let stale;
  page.callCloud = async (name, body) => {
    calls.push({ name, ...body });
    if (name === 'exportScorerTaskStatus') return { status:'success', fileContent:body.filters.department };
    if (calls.length === 1) return batch([row(1), row(50)]);
    if (calls.length === 2) return new Promise(resolve => { stale = resolve; });
    return batch([row(50)]);
  };
  await page.loadData();
  const all = page.data.filters.department;
  input(page, 'A');
  page.onFilterChange(tap({field: 'workGroup', department: all}, '1'));
  page.onFilterChange(tap({field: 'workGroup', department: all}, '2'));
  await flush();
  stale(batch([row(1)]));
  t.mock.timers.tick(1000);
  await flush();
  assert.equal(calls.length, 3);
  assert.equal(page.data.scorerRows[0].department, 'E');
  exportMenu(page, 'detail');
  page.sheets.shift().success({ tapIndex: 1 });
  await flush();
  assert.equal(calls[3].reportType, 'detail');
  assert.equal(calls[3].format, 'excel');
  assert.deepEqual({ ...calls[3].filters }, { identity: all, department: 'E', workGroup: 'M', keyword: 'A' });
  assert.equal(page.files[0][0], 'E');
});

test('对象任务查询失败不能导出，重试零条允许导出表头，切活动后旧表单不可复用', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const page = fixture();
  page.data.targetKind = 'object';
  page.data.activities = [{id: 'b', targetKind: 'person'}];
  const calls = [];
  const activity = { id: 'a', targetKind: 'object' };
  page.callCloud = async (name, body) => {
    calls.push({ name, ...body });
    if (name === 'exportScorerTaskStatus') return { status: 'success', fileContent: 'header' };
    if (name === 'getScorerTaskStatus') return batch([row(0)]);
    if (calls.length === 2) throw new Error('offline');
    return { status: 'success', activity, scorerCompletionRows: [row(0)] };
  };
  await page.loadData();
  input(page, 'Nobody');
  t.mock.timers.tick(1000);
  await flush();
  assert.deepEqual(page.messages, ['read']);
  assert.equal(page.data.loading, false);
  exportMenu(page);
  assert.equal(page.sheets.length, 0);
  await page.loadData();
  assert.equal(page.data.scorerRows.length, 0);
  exportMenu(page);
  page.sheets.shift().success({tapIndex: 0});
  await flush();
  assert.equal(calls[3].filters.keyword, 'Nobody');
  assert.equal(page.files[0][0], 'header');
  exportMenu(page);
  page.onActivityChange({ detail: { activityId: 'b' } });
  await flush();
  page.sheets.shift().success({tapIndex: 0});
  assert.equal(calls.length, 5);
  assert.equal(calls.at(-1).activityId, 'b');
  assert.equal(calls.at(-1).filters.keyword, '');
});

test('评分任务搜索切后台停止计时，返回仅恢复一次，卸载后不再请求', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const page = fixture();
  const queries = [];
  page.callCloud = async (name, body) => {
    queries.push(body.filters.keyword);
    return batch([row(1)]);
  };
  page.onShow();
  input(page, 'A');
  page.onHide();
  t.mock.timers.tick(1000);
  assert.equal(queries.length, 0);
  page.onShow();
  await flush();
  assert.deepEqual(queries, ['A']);
  input(page, 'B');
  page.onUnload();
  t.mock.timers.tick(1000);
  assert.deepEqual(queries, ['A']);
});
