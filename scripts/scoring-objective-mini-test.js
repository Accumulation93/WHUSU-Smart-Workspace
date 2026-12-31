'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const root = path.resolve(__dirname, '../miniprogram');
const workspace = path.join(root, 'subpackages/workspace');
const fs = require('node:fs');
const events = [];
const copy = require('../shared/locales/zh-CN/objectiveScoring');
const { buildRows, parseRows } = require('../shared/objectiveScoreTable');
const actions = [];
const dialogs = [];
const redirects = [];
let page;
let agree = true;
let input = '';
let download;
let fileName = 'fixture.csv';
let rejected;
let directoryError = false;
let timeOut = false;
let role = 'A';
let beforeList;
let beforeOptions;
const manager = { id: 'act', canManage: true, targetKind: 'assignment' };
const people = [{ id: 'm', assignmentId: 'm', name: 'M', label: 'M · D · G · Team',
  department: 'D', workGroup: 'D · G · Team', identity: 'I', assignmentNatureLabel: 'N' }];
const expectedTags = [{ kind: 'nature', text: 'N' }, { kind: 'department', text: 'D' },
  { kind: 'workGroup', text: 'G · Team' }, { kind: 'identity', text: 'I' }];
const fixtureCode = index => 'RABCDEF12345678' + index.toString(16).toUpperCase().padStart(2, '0');
const targets = ['A', 'B', 'C'].map((id, index) => ({
  id, assignmentId: id, name: 'N-' + id, label: 'N-' + id, matchCode: fixtureCode(index), score: [60, 33, null][index]
}));
const questions = [[], [0, 40, 50]].map((scoreOptions, i) => ({
  question: 'Q' + i, weight: 1, minValue: 0, maxValue: 50, stepValue: 1, startValue: 0, scoreOptions
}));
const templates = [{ id: 'templateA', name: 'A', signature: 'a', questions },
  { id: 'templateB', name: 'B', signature: 'b', questions: questions.slice(0, 1) }];
let siblings = [];
let item;
const event = dataset => ({ currentTarget: { dataset } });
const entryEvent = (dataset, value) => ({
  ...event({ ...dataset, entrySession: page.data.manual.entrySession }), detail: { value }
});
const select = (...keys) => ({ detail: { keys } });

async function callFunction({ name, data }) {
  actions.push({ name, data });
  const success = { status: 'success' };
  if (name === 'listObjectiveScoreItems') {
    if (beforeList) await beforeList();
    if (directoryError) throw new Error();
    return { ...success, activities: [manager], items: item ? structuredClone([item, ...siblings]) : [] };
  }
  if (name === 'getObjectiveScoreOptions') {
    if (beforeOptions) await beforeOptions();
    return { ...success, revision: item ? item.revision : 0, templates, targets: structuredClone(targets), members: people, admins: [{ id: 'admin', name: 'A' }] };
  }
  if (name === 'saveObjectiveScoreItem') {
    const template = templates.find(t => t.id === data.templateId);
    item = { ...item, ...data, ...(template ? { questions: template.questions } : {}),
      categoryId: data.categoryId || 'category', id: 'saved', revision: item ? item.revision + 1 : 1, canDelete: true, canManage: true, canImport: true,
      importerLabel: 'M', targetCount: 3, importedCount: 2 };
    return { ...success, itemId: item.id, revision: item.revision };
  }
  if (name === 'parseObjectiveScoreFile') return { ...success, sheets: [{}, {}] };
  if (name === 'importObjectiveScores') {
    if (rejected) return { status: 'invalid_params', reason: rejected, questionIndex: 1, rowNumber: 2 };
    if (timeOut) throw new Error();
    if (data.confirm) {
      for (const { targetId, score, answers } of data.rows) {
        Object.assign(targets.find(row => row.id === targetId), { score, answers });
      }
      item.revision++;
    }
    return { ...success, itemId: item.id, revision: item.revision, count: data.rows.length, overwrittenCount: 1 };
  }
  if (name === 'deleteObjectiveScoreItem') {
    item = null;
    return { ...success, itemId: data.itemId };
  }
  throw new Error(name);
}

global.Component = config => {
  page = { ...config, ...config.methods, triggerEvent(name, detail) { events.push({ name, detail }); } };
};
global.wx = {
  env: { USER_DATA_PATH: '/fixture' },
  getStorageSync(key) { return key === 'token' ? role : ''; },
  pageScrollTo() {},
  redirectTo({ url }) { redirects.push(url); },
  hideKeyboard({ complete }) { complete(); },
  chooseMessageFile({ success }) { success({ tempFiles: [{ path: '/fixture', name: fileName }] }); },
  getFileSystemManager() {
    return {
      readFile({ success }) { success({ data: input }); },
      writeFile({ filePath, data, encoding, success }) { download = { filePath, data, encoding }; success({}); }
    };
  },
  shareFileMessage({ filePath, success }) { download.shared = filePath; success({}); }
};
function mock(file, exports) {
  const id = require.resolve(file);
  require.cache[id] = { id, filename: id, loaded: true, exports };
}
mock(path.join(root, 'utils/api'), { callFunction });
mock(path.join(root, 'utils/appToast'), {
  showActionSheet: async () => ({ tapIndex: 0 }),
  showModal: async options => { dialogs.push(options.content); return { confirm: agree }; }
});
require(path.join(workspace, 'package-resources/components/objective-panel/objective-panel'));
const { buildCsv, parseCsvContent } = require(path.join(root, 'utils/tableFile'));
page.setData = function(patch, done) {
  for (const [key, value] of Object.entries(patch)) {
    const parts = key.replace(/\[(\d+)\]/g, '.$1').split('.');
    const last = parts.pop();
    parts.reduce((obj, part) => obj[part], this.data)[last] = value;
  }
  if (done) done();
};

async function checkTabs() {
  let home;
  global.Page = config => { home = config; };
  global.Behavior = config => config;
  require(path.join(workspace, 'pages/home/home'));
  const definition = require(path.join(workspace, 'package-resources/subpackages/scoring/pages/admin/adminWorkbenchBehavior'));
  const admin = { ...definition.methods, data: {}, setData: page.setData };
  home.setData = page.setData;
  home.applySubAppFilter();
  home.rebuildUserTabs();
  assert.deepEqual(home.data.userTabs.map(tab => tab.key), ['scoring']);
  home.updateObjectiveAccess(true);
  assert.deepEqual(home.data.userTabs.map(tab => tab.key), ['scoring', 'objective']);
  assert.equal(home.data.userTabs[1].label, copy.title);
  admin.applySubAppFilter({ adminLevel: 'super_admin', permissionKeys: [] });
  assert.deepEqual(admin.data.visibleTabs, ['activities', 'templates', 'rules', 'results', 'publications']);
  home.switchUserTab(event({ tab: 'objective' }));
  assert.equal(admin.data.subjectiveAvailable, true);
  assert.equal(admin.onRuleModeChange, undefined);
  for (const key of admin.data.visibleTabs) assert(definition.data.tabLabels[key]);
  const pending = [];
  const reads = [];
  const slow = { ...admin, data: { ...admin.data, activeTab: 'activities', currentActivityId: 'one', authorizationEnforced: true,
    departmentList: [{}], identityList: [{}], activitySourceLoading: true,
    loadingMap: { activities: true, templates: true, rules: true, publications: true, results: true,
      workGroups: true, departments: true, identities: true } },
    loadActivityList() { return new Promise(resolve => pending.push(resolve)); },
    loadTemplateList() { return new Promise(resolve => pending.push(resolve)); },
    loadPublicationActivityOptions() {},
    loadRuleList() { reads.push('rules'); },
    loadScoreResults() { reads.push('results'); }
  };
  for (const tab of ['templates', 'rules', 'results', 'publications', 'activities', 'rules']) {
    slow.switchTab(event({ tab }));
    assert.equal(slow.data.activeTab, tab);
  }
  for (const key of ['saveActivity', 'saveRule', 'batchSaveRules', 'saveTemplate', 'revoke_1']) {
    slow.data.loadingMap[key] = true;
    slow.switchTab(event({ tab: 'activities' }));
    assert.equal(slow.data.activeTab, 'rules');
    slow.data.loadingMap[key] = false;
  }
  slow.switchTab(event({ tab: 'hrInfo' }));
  assert.equal(slow.data.activeTab, 'rules');
  pending.reverse().forEach(resolve => resolve());
  await Promise.resolve();
  assert.deepEqual(reads, ['rules']);
  admin.data.activeTab = 'rules';
  admin.data.currentActivityId = 'act';
  Object.assign(admin.data, { objectiveCategories: [], objectiveReady: false, objectiveByRule: {},
    objectiveBusy: false, objectivePickerVisible: false, objectiveEditing: false });
  const inactive = { detail: { visible: false, busy: false, editing: false } };
  const empty = { detail: { activityId: 'act', ready: false, groups: [], assignments: {} } };
  const rejectNested = () => assert.fail('initial state must not trigger a nested update');
  admin.setData = home.setData = rejectNested;
  admin.onObjectiveCategories(empty);
  admin.onObjectiveStateChange(inactive);
  home.onObjectiveStateChange(inactive);
  admin.setData = home.setData = page.setData;
  admin.data.objectiveByRule = { stale: [{ id: 'old' }] };
  admin.onObjectiveCategories(empty);
  assert.deepEqual(admin.data.objectiveByRule, {});
  home.onObjectiveStateChange({ detail: { visible: true } });
  assert.equal(home.data.objectivePickerVisible, true);
  home.onObjectiveStateChange(inactive);
  assert.equal(home.data.objectivePickerVisible, false);
  admin.onObjectiveCategories({ detail: { activityId: 'act', groups: [{ key: 'cat' }], ready: true } });
  admin.onObjectiveCategories({ detail: { activityId: 'old', groups: [], ready: true } });
  assert.deepEqual(admin.data.objectiveCategories, [{ key: 'cat' }]);
  admin.onObjectiveStateChange({ detail: { busy: false, editing: true } });
  assert.equal(admin.data.objectiveEditing, true);
  admin.onObjectiveStateChange({ detail: { busy: false, editing: false } });
  assert.equal(admin.data.objectiveEditing, false);
  admin.applySubAppFilter({ adminLevel: 'admin', permissions: { 'scoring.results': true } });
  assert.deepEqual(admin.data.visibleTabs, ['results']);
  assert.equal(admin.data.subjectiveAvailable, false);
  admin.switchTab(event({ tab: 'rules' }));
  assert.equal(home.data.activeTab, 'objective');
  assert.equal(admin.data.activeTab, 'results');
  assert.equal(actions.length, 0);
  for (const entry of [home, admin]) {
    entry._subApp = 'hr';
    entry.applySubAppFilter({ adminLevel: 'super_admin', permissionKeys: [] });
  }
  home.rebuildUserTabs();
  assert(!home.data.userTabs.some(tab => tab.key === 'objective'));
  assert(!admin.data.visibleTabs.includes('objective'));
  home._subApp = 'scoring';
  home.applySubAppFilter();
  home.rebuildUserTabs();
  home.selectComponent = selector => selector === '#objective-panel' ? page : null;
  return home;
}

function checkPublishedGrades(home) {
  const member = (id, departmentName, gradeName) => ({
    assignmentId: id, name: id, displayFacts: { departmentName, workGroupName: 'Studio', gradeName }
  });
  const members = [member('A', 'One', 'Excellent'.repeat(10)), member('B', 'Two', 'Good'), member('C', 'Two', '')];
  const group = { clauseId: 'grades', displayMode: 'grade', memberCount: 3, members };
  home._publicationGroupPages = {};
  home.showResultBatch({ groups: [group] }, true);
  assert.equal(home.data.displayMode, 'grade');
  assert.deepEqual(home.data.gradeDistribution.map(row => row.count), [1, 1, 1]);
  const unrated = home.data.gradeDistribution[2].grade;
  const selectGrade = value => home.onResultFilterGrade(event({ value }));
  const results = () => home.data.filteredGroups[0].members.map(row => row.name);
  for (const flag of ['publicationResultsPending', 'publicationResultsFailed']) {
    home.setData({ [flag]: true });
    selectGrade('Good');
    assert.equal(home.data.resultFilterGrade, '');
    home.setData({ [flag]: false });
  }
  selectGrade('Good');
  assert.deepEqual(results(), ['B']);
  assert.equal(home.data.gradeDistribution.length, 3);
  selectGrade(unrated);
  assert.deepEqual(results(), ['C']);
  assert.deepEqual(home.data.filteredStatsData, { count: 1, maxScore: '--', avgScore: '--' });
  home.onResultFilterClear();
  home.onResultFilterDepartment(event({ value: 'Two' }));
  home.onResultFilterWorkGroup(event({ value: 'Studio', department: 'One' }));
  assert.deepEqual(results(), ['B', 'C']);
  home.onResultFilterWorkGroup(event({ value: 'Studio', department: 'Two' }));
  home.onResultFilterDepartment(event({ value: 'One' }));
  assert.equal(home.data.resultFilterWorkGroup, '');
  assert.deepEqual(results(), ['A']);
  home.showResultBatch({ groups: [group, { clauseId: 'scores', displayMode: 'score',
    members: [{ name: 'Delta', finalScore: '0.000' }] }] }, true);
  assert.equal(home.data.displayMode, 'score');
  home.onResultSearchInput({ detail: { value: 'C' } });
  assert.equal(home.data.filteredStatsData.maxScore, '--');
  home.onResultSearchInput({ detail: { value: 'Delta' } });
  assert.equal(home.data.filteredStatsData.maxScore, '0.0');
  home.showResultBatch({ displayMode: 'grade', results: members }, true);
  assert.equal(home.data.displayMode, 'grade');
  selectGrade('Good');
  assert.deepEqual(home.data.filteredResults.map(row => row.name), ['B']);
}

async function checkDeparture(home, message) {
  home.setData({ activeTab: 'objective' });
  const switchTab = () => home.switchUserTab(event({ tab: 'scoring' }));
  const before = actions.length;
  const pending = page.data.preview || page.data.manual;
  const count = dialogs.length;
  agree = false;
  await Promise.all([switchTab(), switchTab()]);
  assert.equal(dialogs.length, count + 1);
  assert.equal(dialogs.at(-1), message);
  assert.equal(home.data.activeTab, 'objective');
  const previous = redirects.length;
  await home.goPortal();
  assert.equal(redirects.length, previous);
  assert.equal(page.data.preview || page.data.manual, pending);
  agree = true;
  const leaving = switchTab();
  page.pageLifetimes.hide.call(page);
  page.pageLifetimes.show.call(page);
  await leaving;
  assert.equal(home.data.activeTab, 'objective');
  await home.goPortal();
  assert.equal(redirects.length, previous + 1);
  await switchTab();
  assert.equal(home.data.activeTab, 'scoring');
  assert.equal(actions.length, before);
}

const peopleColumns = [copy.memberName, copy.department, copy.workGroup, copy.identity, copy.workNature, copy.description, copy.matchCode];

async function downloadTable() {
  download = null;
  await page.download();
  assert.ok(download && download.shared === download.filePath);
  assert.match(download.filePath, /\.csv$/);
  assert.equal(download.encoding, 'base64');
  const csv = Buffer.from(download.data, 'base64').toString('utf8');
  assert.doesNotMatch(csv, /private-|T-|studentId|student_id/);
  const { headers, rows } = parseCsvContent(csv, { preserveExtraColumns: true });
  return [headers, ...rows];
}

async function checkManualReturn(body) {
  const savedItem = item;
  const savedTargets = targets.slice();
  const listed = Array.from({ length: 90 }, (_, index) => ({
    id: 'R' + index, name: 'Same', department: index < 5 ? 'Other' : 'Dept',
    matchCode: fixtureCode(index), score: 12, answers: [12]
  }));
  const id = listed[40].id;
  const selectors = [];
  let measure;
  const host = { ...body, data: { activeTab: 'objective' }, selectComponent: () => page,
    createSelectorQuery: () => ({
      select(selector) { selectors.push(selector); return this; },
      boundingClientRect() {}, scrollOffset() {}, fields() {}, exec(callback) { measure = callback; }
    })
  };
  try {
    targets.splice(0, targets.length, ...listed);
    item = { ...savedItem, ruleId: 'derived', questions: questions.slice(0, 1), scope: 'selected',
      targetIds: listed.map(row => row.id), targetCount: listed.length, canManage: false };
    await page.reload();
    await page.openScores(event({ id: item.id }));
    page.searchScores({ detail: { value: 'Dept' } });
    assert.equal(page.data.scoreRows.length, 60);
    assert.equal(page.data.scoreRows[35].id, id);
    const priorDialogs = dialogs.length;
    page.openEntry(event({ id }));
    page.answer(entryEvent({ index: 0 }, '13'));
    page.answer(entryEvent({ index: 0 }, '12.0'));
    await page.closeEntry(entryEvent());
    assert.equal(dialogs.length, priorDialogs);
    assert.deepEqual(events.at(-1), { name: 'entryreturn', detail: { id, index: 35 } });
    host.onObjectiveEntryReturn(events.at(-1));
    assert(selectors.includes('#objective-panel >>> #objective-score-row-35'));
    measure([{ top: 80, bottom: 780 }, { scrollTop: 100 }, { top: 1060, bottom: 1240 },
      { position: 'sticky', height: 64, top: '16px' }]);
    assert.equal(host.data.objectiveScrollTop, 780);
    page.openEntry(event({ id }));
    page.answer(entryEvent({ index: 0 }, '39'));
    const closed = page.closeEntry(entryEvent());
    page.pageLifetimes.hide.call(page);
    page.pageLifetimes.show.call(page);
    await closed;
    assert.equal(page.data.manual.questions[0].value, '39');
    // 同名者重排到筛选结果第 71 行，重读后必须展示对应的第二页。
    beforeList = () => { beforeList = null; targets.splice(75, 0, targets.splice(40, 1)[0]); };
    await page.saveEntry(entryEvent());
    assert.equal(page.data.search, 'Dept');
    assert.equal(page.data.scoreRows.length, 85);
    assert.equal(page.data.scoreRows[70].id, id);
    assert.equal(page.data.scoreRows[70].score, 39);
    assert.deepEqual(events.at(-1), { name: 'entryreturn', detail: { id, index: 70 } });
    host.onObjectiveEntryReturn(events.at(-1));
    assert(selectors.includes('#objective-panel >>> #objective-score-row-70'));
    page.searchScores({ detail: { value: 'Other' } });
    measure([{ top: 80, bottom: 780 }, { scrollTop: 0 }, { top: 8000, bottom: 8180 }]);
    assert.equal(host.data.objectiveScrollTop, 780);
  } finally {
    beforeList = null;
    item = savedItem;
    targets.splice(0, targets.length, ...savedTargets);
    await page.reload();
  }
}

async function checkAdminReturn() {
  const savedItem = item;
  const savedTargets = structuredClone(targets);
  const definition = require(path.join(workspace, 'package-resources/subpackages/scoring/pages/admin/adminWorkbenchBehavior'));
  const admin = { ...definition.methods, selectComponent: () => page, data: {
    hasPermission: true, activeTab: 'rules', currentActivityId: 'act', objectiveReady: true,
    loadingMap: {}, objectiveEditing: true, ruleForm: { name: 'Existing draft' }
  } };
  const form = admin.data.ruleForm;
  const scroll = wx.pageScrollTo;
  const info = wx.getWindowInfo;
  const moves = [];
  let measured;
  wx.pageScrollTo = options => moves.push(options);
  wx.getWindowInfo = () => ({ windowHeight: 844, statusBarHeight: 20 });
  page.createSelectorQuery = () => ({
    select(selector) { assert.equal(selector, '#objective-score-row-2'); return this; },
    selectViewport() { return this; }, boundingClientRect() {}, scrollOffset() {},
    exec(callback) { measured = callback; }
  });
  try {
    for (const kind of ['personal', 'derived', 'legacy']) {
      page.data.personal = kind === 'personal';
      page.data.combined = !page.data.personal;
      item = { ...savedItem, questions: questions.slice(0, 1), ruleId: kind === 'legacy' ? '' : 'derived' };
      await page.reload();
      const open = event({ action: 'scores', id: item.id });
      if (page.data.personal) await page.openScores(open);
      else await admin.objectiveRuleAction(open);
      for (const save of [false, true]) {
        page.openEntry(event({ id: targets[2].id }));
        moves.length = 0;
        if (save) {
          page.answer(entryEvent({ index: 0 }, '19'));
          await page.saveEntry(entryEvent());
          assert.equal(page.data.scoreRows[2].score, 19);
        } else await page.closeEntry(entryEvent());
        const returned = events.at(-1);
        assert.deepEqual(returned, { name: 'entryreturn', detail: { id: targets[2].id, index: 2 } });
        const outside = [{ top: 1600, bottom: 1740 }, { scrollTop: 120 }];
        admin.onObjectiveEntryReturn(returned);
        measured(outside);
        assert.deepEqual(moves, [{ scrollTop: 1656, duration: 200 }]);
        admin.onObjectiveEntryReturn(returned);
        measured([{ top: 100, bottom: 240 }, { scrollTop: 120 }]);
        admin.onObjectiveEntryReturn(returned);
        admin.data.hasPermission = false;
        measured(outside);
        admin.data.hasPermission = true;
        measured = null;
        page.data.selectedItem.canImport = false;
        admin.onObjectiveEntryReturn(returned);
        page.data.selectedItem.canImport = true;
        admin.onObjectiveEntryReturn({ detail: { ...returned.detail, index: 99 } });
        admin.data.objectiveEditing = false;
        admin.onObjectiveEntryReturn(returned);
        admin.data.objectiveEditing = true;
        assert.equal(measured, null);
        assert.equal(moves.length, 1);
        assert.equal(admin.data.ruleForm, form);
        assert.equal(form.name, 'Existing draft');
      }
    }
  } finally {
    wx.pageScrollTo = scroll;
    wx.getWindowInfo = info;
    delete page.createSelectorQuery;
    page.data.combined = false;
    page.data.personal = true;
    item = savedItem;
    targets.splice(0, targets.length, ...savedTargets);
    await page.reload();
  }
}

async function checkCrossedEntries() {
  const savedItem = item;
  const savedTargets = targets.slice();
  const otherSave = (i, score) => {
    Object.assign(targets[i], { score, answers: [score] });
    item.revision++;
  };
  try {
    for (const kind of ['assignment', 'object']) {
      manager.targetKind = kind;
      for (const manual of [true, false]) {
        item = { ...savedItem, revision: 1, ruleId: 'derived', questions: questions.slice(0, 1),
          targetIds: targets.map(row => row.id), scope: 'selected', canManage: false };
        targets.splice(0, targets.length, ...savedTargets.map(row => ({ ...row, score: null, answers: null })));
        await page.reload();
        otherSave(0, 1);
        await page.openScores(event({ id: item.id }));
        assert.equal(page.data.selectedItem.revision, 2);
        otherSave(0, 2);
        const [header, , second] = await downloadTable();
        assert.equal(page.data.selectedItem.revision, 3);
        if (manual) {
          page.openEntry(event({ id: targets[1].id }));
          page.answer(entryEvent({ index: 0 }, '39'));
        } else {
          second[second.length - 1] = '39';
          input = buildCsv(header, [second]);
          await page.chooseFile();
          assert(page.data.preview);
        }
        const submit = () => manual ? page.saveEntry(entryEvent()) : page.confirmImport();
        const inputScore = () => manual ? page.data.manual.questions[0].value : page.data.scoreRows[0].incoming;
        // 先后两人改了第 1、3 行，第二次修改夹在读取分数和读取名单之间。
        otherSave(0, 22);
        rejected = 'changed';
        beforeList = () => { beforeList = null; otherSave(2, 11); };
        const start = actions.length;
        await submit();
        assert.deepEqual(actions.slice(start).map(row => row.name),
          ['importObjectiveScores', 'getObjectiveScoreOptions', 'listObjectiveScoreItems', 'getObjectiveScoreOptions']);
        assert.equal(page.data.selectedItem.revision, 5);
        assert.equal(inputScore(), manual ? '39' : 39);
        assert.deepEqual(page._options.targets.map(row => row.score), [22, null, 11]);
        // 持续交错时最多读四次，下一次点击仍先只读复核。再次确认后才允许写。
        otherSave(0, 20);
        beforeList = () => otherSave(2, 10);
        beforeOptions = () => otherSave(0, 21);
        const retry = actions.length;
        await submit();
        assert.deepEqual(actions.slice(retry).map(row => row.name), ['importObjectiveScores',
          'getObjectiveScoreOptions', 'listObjectiveScoreItems', 'getObjectiveScoreOptions', 'listObjectiveScoreItems']);
        assert.equal(dialogs.at(-1), copy.refreshUnstable);
        assert.equal(inputScore(), manual ? '39' : 39);
        beforeList = beforeOptions = rejected = null;
        const resume = actions.length;
        await submit();
        assert.deepEqual(actions.slice(resume).map(row => row.name), ['getObjectiveScoreOptions', 'listObjectiveScoreItems']);
        assert.equal(dialogs.at(-1), manual ? copy.entryRefreshed : copy.previewRefreshed);
        assert.equal(inputScore(), manual ? '39' : 39);
        assert.equal(targets[1].score, null);
        beforeList = () => { beforeList = null; otherSave(0, 23); };
        await submit();
        assert.equal(actions.slice(resume).filter(row => row.data.confirm).length, 1);
        assert.deepEqual(page.data.scoreRows.map(row => row.score), [23, 39, 10]);
        assert.equal(page.data.selectedItem.revision, item.revision);
      }
    }
  } finally {
    beforeList = beforeOptions = rejected = null;
    manager.targetKind = 'assignment';
    item = savedItem;
    targets.splice(0, targets.length, ...savedTargets);
    await page.reload();
  }
}

async function checkConcurrentEntries() {
  const savedItem = item;
  const savedTargets = targets.slice();
  const rows = savedTargets.map(row => ({ ...row, score: null, answers: null }));
  const open = async () => {
    await page.reload();
    await page.openScores(event({ id: item.id }));
  };
  const enter = () => {
    page.openEntry(event({ id: rows[1].id }));
    page.answer(entryEvent({ index: 0 }, '39'));
  };
  const update = (row, value) => {
    item.revision++;
    Object.assign(row, { score: value, answers: [value] });
    rejected = 'changed';
  };
  try {
    targets.splice(0, targets.length, ...rows);
    item = { ...savedItem, ruleId: 'derived', revision: 1, scope: 'selected', targetIds: rows.map(row => row.id),
      questions: questions.slice(0, 1), targetCount: rows.length, canManage: false };
    await open();
    enter();
    update(rows[0], 22);
    const before = actions.length;
    await page.saveEntry(entryEvent());
    assert.deepEqual(actions.slice(before).map(row => row.name),
      ['importObjectiveScores', 'getObjectiveScoreOptions', 'listObjectiveScoreItems']);
    assert.equal(dialogs.at(-1), copy.entryRefreshed);
    assert.equal(page.data.manual.questions[0].value, '39');
    assert.equal(page.data.manual.dirty, true);
    assert.equal(rows[1].score, null);
    update(rows[1], 20);
    await page.saveEntry(entryEvent());
    assert.equal(page.data.manual.currentScore, 20);
    assert.equal(page.data.manual.questions[0].value, '39');
    rejected = null;
    await page.saveEntry(entryEvent());
    assert.equal(actions.filter(row => row.data.confirm).at(-1).data.revision, 3);
    assert.deepEqual(rows.map(row => row.score), [22, 39, null]);

    const [header, , second, third] = await downloadTable();
    second[second.length - 1] = '41';
    third[third.length - 1] = '0';
    input = buildCsv(header, [second, third]);
    await page.chooseFile();
    update(rows[2], 5);
    const start = actions.length;
    await page.confirmImport();
    assert.equal(actions.slice(start).filter(row => row.name === 'importObjectiveScores').length, 1);
    assert.equal(dialogs.at(-1), copy.previewRefreshed);
    assert.equal(page.data.preview.text, copy.importConfirm(item.name, 2, 2));
    assert.deepEqual(page.data.scoreRows.map(row => [row.score, row.incoming]), [[39, 41], [5, 0]]);
    assert.deepEqual(rows.map(row => row.score), [22, 39, 5]);
    rejected = null;
    await page.confirmImport();
    assert.deepEqual(rows.map(row => row.score), [22, 41, 0]);

    for (const change of [() => { rows[1].matchCode = fixtureCode(99); },
      () => { item.questions = [{ ...questions[0], maxValue: 60 }]; }, () => { item.canImport = false; }]) {
      await open();
      enter();
      update(rows[0], 10);
      change();
      await page.saveEntry(entryEvent());
      assert.equal(page.data.manual, null);
      assert.equal(page.data.selectedItem, null);
      assert.equal(page._options, null);
      assert.equal(page.data.failed, true);
      assert.equal(rows[1].score, 41);
    }
  } finally {
    rejected = null;
    item = savedItem;
    targets.splice(0, targets.length, ...savedTargets);
    await page.reload();
  }
}

async function checkObjectiveFiles() {
  const savedTargets = targets.slice();
  const savedItem = item;
  const single = questions.slice(0, 1);
  const fields = ['name', 'department', 'workGroup', 'identity', 'assignmentNatureLabel', 'description', 'matchCode'];
  // 首尾两名人员所有可见资料相同，只有服务端匹配码能区分。内部标识不得进入下载文件。
  const base = { name: 'M', department: 'D', workGroup: 'G', identity: 'I', assignmentNatureLabel: 'N',
    description: 'Alpha, "beta"', personId: 'private-person', studentId: 'private-student', label: 'private-label', assignmentLabel: 'private-role' };
  const members = [{}, { department: 'D1' }, { workGroup: 'G2' }, { identity: 'I3' }, { assignmentNatureLabel: 'N4' }, {}]
    .map((patch, i) => ({ ...base, ...patch, id: 'private-' + i, assignmentId: 'private-' + i, matchCode: fixtureCode(10 + i) }));
  const show = async (kind, rows) => {
    manager.targetKind = kind;
    targets.splice(0, targets.length, ...rows);
    await page.reload();
    await page.openScores(event({ id: item.id }));
  };
  const refuse = async (header, rows, reason) => {
    const before = actions.length;
    const prior = dialogs.length;
    input = buildCsv(header, rows);
    await page.chooseFile();
    assert.equal(page.data.preview, null);
    assert.equal(dialogs.length, prior + 1);
    assert.equal(dialogs.at(-1), reason);
    assert.ok(actions.slice(before).every(action => action.name === 'getObjectiveScoreOptions'));
  };
  try {
    // 等人数互换、打开后再调入、身份改名，均不改变规则版本。
    const moved = [members[0], members[1], members[2]];
    const ids = moved.map(row => row.id);
    item = { ...savedItem, ruleId: 'mixed', scope: 'selected', scopeField: 'identity', scopeLabel: 'I',
      name: 'Exam', questions: single, targetIds: ids.slice(0, 2), targetCount: 2, canManage: false };
    await page.reload();
    item.targetIds = [ids[0], ids[2]];
    targets.splice(0, targets.length, moved[0], moved[2]);
    const before = actions.length;
    await page.openScores(event({ id: item.id }));
    assert.deepEqual(actions.slice(before).map(row => row.name), ['getObjectiveScoreOptions', 'listObjectiveScoreItems']);
    assert.deepEqual(page.data.scoreRows.map(row => row.id), item.targetIds);
    assert.equal(page.data.selectedItem.displayName, copy.scopedName(item.name, 'I'));
    item.targetIds = ids;
    item.targetCount = 3;
    targets.splice(1, 0, moved[1]);
    const [currentHeader, ...currentRows] = await downloadTable();
    assert.deepEqual(currentRows.map(row => row.at(-2)), targets.map(row => row.matchCode));
    assert(download.filePath.includes(copy.templateName(item.name, 'I').slice(0, -4)));
    assert.equal(page.data.scoreRows.length, 3);
    const unchanged = actions.length;
    const first = currentRows[0];
    first[first.length - 1] = '5';
    input = buildCsv(currentHeader, [first]);
    await page.chooseFile();
    assert.deepEqual(actions.slice(unchanged).map(row => row.name), ['getObjectiveScoreOptions', 'importObjectiveScores']);
    assert.equal(page.data.preview.text, copy.importConfirm(copy.scopedName(item.name, 'I'), 1, 1));
    page.discardPreview();
    item.scopeLabel = 'Officer';
    targets.splice(0, targets.length, ...moved.map(row => ({ ...row, identity: item.scopeLabel })));
    await downloadTable();
    assert(download.filePath.includes(copy.templateName(item.name, item.scopeLabel).slice(0, -4)));
    assert.equal(page.data.selectedItem.displayName, copy.scopedName(item.name, item.scopeLabel));
    item.canImport = false;
    targets.pop();
    download = null;
    await page.download();
    assert.equal(download, null);
    assert.equal(dialogs.at(-1), copy.changed);
    item = { ...savedItem, targetIds: [ids[1]], scope: 'selected' };
    await show('assignment', moved);
    assert.deepEqual(page.data.scoreRows.map(row => row.id), [ids[1]]);
    item = { ...savedItem, questions: single, targetIds: [], scope: 'all' };
    await show('assignment', members);
    assert.deepEqual(page.data.scoreRows.map(row => row.label), members.map(row => row.name));
    for (const hint of [copy.fileHint, copy.singleScoreHint]) assert.ok(!hint.includes(copy.matchCode));
    const [header, ...rows] = await downloadTable();
    assert.deepEqual(header, [...peopleColumns, 'Q0']);
    assert.deepEqual(rows, members.map(row => [...fields.map(field => row[field]), '']));
    assert.deepEqual(rows[0].slice(0, -2), rows[5].slice(0, -2));
    assert.notEqual(rows[0].at(-2), rows[5].at(-2));
    const order = [5, 1, 3, 0, 2, 4];
    const reordered = order.map(i => [...rows[i].slice(0, -1), String(i)]);
    const expected = order.map((i, index) => ({
      targetId: members[i].id, matchCode: members[i].matchCode, answers: [i], score: i, rowNumber: index + 2
    }));
    assert.deepEqual(parseRows([header, ...reordered], copy, single, members).rows, expected);
    targets.reverse();
    input = buildCsv(header, reordered);
    await page.chooseFile();
    assert.deepEqual(actions.at(-1).data.rows, expected);
    assert.equal(actions.at(-1).data.confirm, false);
    assert.deepEqual(page.data.scoreRows.map(row => row.id), expected.map(row => row.targetId));
    assert.deepEqual(page.data.scoreRows.map(row => row.label), order.map(i => members[i].name));
    await page.confirmImport();
    const confirmed = actions.filter(action => action.name === 'importObjectiveScores').at(-1).data;
    assert.equal(confirmed.confirm, true);
    assert.deepEqual(confirmed.rows, expected);
    assert.deepEqual(members.map(row => row.score), [0, 1, 2, 3, 4, 5]);
    assert.deepEqual(page.data.scoreRows.map(row => [row.id, row.score]), targets.map(row => [row.id, row.score]));
    page.openEntry(event({ id: members[5].id }));
    assert.equal(page.data.manual.label, 'M');
    page.answer(entryEvent({ index: 0 }, '8'));
    agree = false;
    await page.saveEntry(entryEvent());
    agree = true;
    assert.equal(dialogs.at(-1), copy.manualConfirm('M', true));
    assert.equal(members[5].score, 5);
    await page.closeEntry(entryEvent());

    // 旧模板即使编号仍然有效，也必须拒绝，不能猜测姓名或顺序。
    await refuse(['对象编号', '对象说明', copy.questionHeader(1, 'Q0')], [['T-' + members[0].id, 'M', '5']], copy.invalidTable);
    const differentRole = [...reordered[0].slice(0, -2), members[1].matchCode, '5'];
    await refuse(header, [reordered[2], differentRole], copy.outOfScope(3));
    await refuse(header, [reordered[1], ['Changed', ...reordered[0].slice(1)]], copy.outOfScope(3));
    targets.push({ ...members[5], id: 'private-clone', assignmentId: 'private-clone' });
    await refuse(header, [reordered[1], reordered[0]], copy.ambiguousRow(3));
    assert.throws(() => buildRows(targets, copy, single), { message: copy.missingMatchCode });
    targets.pop();
    // 下载后从目录移除一名同名同岗人员，不得将原分数转给另一名。
    targets.shift();
    await refuse(header, [reordered[1], reordered[0]], copy.outOfScope(3));
    await show('assignment', [{ ...members[0], name: '  ' }]);
    download = null;
    await page.download();
    assert.equal(download, null);
    assert.equal(dialogs.at(-1), copy.missingName);
    assert.throws(() => buildRows(targets, copy, single), { message: copy.missingName });
    await show('assignment', [{ ...members[0], matchCode: undefined }]);
    download = null;
    await page.download();
    assert.equal(download, null);
    assert.equal(dialogs.at(-1), copy.missingMatchCode);
    assert.throws(() => buildRows(targets, copy, single), { message: copy.missingMatchCode });

    const objects = ['East', 'West', 'West'].map((groupName, i) => ({
      id: 'private-object-' + i, objectId: 'private-object-' + i, name: 'Room', groupName, label: 'private-label',
      matchCode: fixtureCode(20 + i), sourceType: i ? '' : 'hr.workGroups', description: i ? '' : 'Main room'
    }));
    await show('object', objects);
    page.searchScores({ detail: { value: 'main' } });
    assert.equal(page.data.scoreRows.length, 1);
    const entry = page.data.scoreRows[0];
    assert.equal(entry.label, 'Room');
    assert.equal(entry.description, 'Main room');
    assert.deepEqual(entry.tags, [
      { kind: 'identity', text: copy.sourceTypes['hr.workGroups'] }, { kind: 'workGroup', text: 'East' }
    ]);
    page.openEntry(event({ id: entry.id }));
    assert.equal(page.data.manual.label, entry.label);
    assert.equal(page.data.manual.description, entry.description);
    assert.deepEqual(page.data.manual.tags, entry.tags);
    page.closeEntry(entryEvent());
    page.searchScores({ detail: { value: '' } });
    const [objectHeader, east, west, twin] = await downloadTable();
    assert.deepEqual(objectHeader, [copy.entryName, copy.entryType, copy.groupName, copy.description, copy.matchCode, 'Q0']);
    assert.deepEqual(east, ['Room', copy.sourceTypes['hr.workGroups'], 'East', 'Main room', objects[0].matchCode, '']);
    assert.deepEqual(west, ['Room', copy.customEntry, 'West', '', objects[1].matchCode, '']);
    west[5] = '0';
    twin[5] = '4';
    input = buildCsv(objectHeader, [twin, east, west]);
    await page.chooseFile();
    assert.deepEqual(actions.at(-1).data.rows, [
      { targetId: objects[2].id, matchCode: objects[2].matchCode, answers: [4], score: 4, rowNumber: 2 },
      { targetId: objects[1].id, matchCode: objects[1].matchCode, answers: [0], score: 0, rowNumber: 4 }
    ]);
    page.discardPreview();
    await refuse(objectHeader, [['Room', copy.customEntry, 'North', '', objects[1].matchCode, '1']], copy.outOfScope(2));
  } finally {
    item = savedItem;
    manager.targetKind = 'assignment';
    targets.splice(0, targets.length, ...savedTargets);
    await page.reload();
  }
}

async function main() {
  const home = await checkTabs();
  const workbench = fs.readFileSync(path.join(workspace, 'pages/home/home.wxml'), 'utf8');
  const start = workbench.indexOf('<scroll-view id="objective-scroll"');
  const scroller = workbench.slice(start, workbench.indexOf('</scroll-view>', start));
  for (const expected of ['height: calc(100vh - {{navTopPx}}px)', 'scroll-y', 'bindscrolltolower="onReachBottom"',
    'scroll-into-view="{{objectiveScrollAnchor}}"', 'id="objective-top"', 'bindrequesttop="onObjectiveScrollTop"',
    'id="objective-panel"', 'is="workspaceHeading"', 'is="workspaceFooter"']) assert(scroller.includes(expected), expected);
  const anchors = [];
  const body = { ...home, data: { activeTab: 'objective' }, setData(patch, done) {
    Object.assign(this.data, patch);
    anchors.push(patch.objectiveScrollAnchor);
    if (done) done();
  } };
  body.data.objectiveScrollTop = 806;
  body.onObjectiveScrollTop();
  assert.equal(body.data.objectiveScrollTop, 0);
  body.onObjectiveScrollTop();
  body.data.activeTab = 'scoring';
  body.onObjectiveScrollTop();
  assert.deepEqual(anchors, ['objective-top', '', 'objective-top', '']);
  checkPublishedGrades(home);
  const app = require(path.join(root, 'app.json'));
  const scoring = app.subPackages.find(group => group.name === 'scoring');
  assert(!scoring.pages.includes('pages/objective/objective'));
  for (const host of ['admin', 'home']) {
    const pathBase = path.join(workspace, 'pages', host, host);
    const config = require(pathBase + '.json');
    assert.match(config.usingComponents['objective-panel'], /components\/objective-panel\/objective-panel$/);
    assert(!fs.readFileSync(pathBase + '.wxml', 'utf8').includes('openObjectiveScores'));
  }
  const template = fs.readFileSync(path.join(root, 'subpackages/scoring/pages/admin/adminWorkbenchContent.wxml'), 'utf8');
  const component = fs.readFileSync(path.join(root, 'components/objective-panel/objective-panel.wxml'), 'utf8');
  assert(scroller.includes('bindentryreturn="onObjectiveEntryReturn"'));
  assert(component.includes('id="objective-score-row-{{index}}"'));
  const adminPanels = template.split('\n').filter(line => line.includes('<objective-panel '));
  assert.equal(adminPanels.length, 2);
  assert(adminPanels.every(line => line.includes('bindentryreturn="onObjectiveEntryReturn"')));
  assert.ok(component.includes("activity.targetKind === 'assignment' ? peopleSearch : objectSearch"));
  assert.equal(page.data.peopleSearch, require('../shared/locales/zh-CN/personnelPicker').searchPlaceholder);
  assert.equal(page.data.objectSearch, copy.entrySearch);
  assert.equal(page.data.noMatchingObjects, copy.noMatchingEntries);
  for (const source of [component, template]) assert(source.includes('class="ui-role-tag ui-role-tag-{{tag.kind}}"'));
  assert(component.includes('wx:for="{{manual.tags}}"'));
  assert(template.includes('wx:for="{{category.labels}}" wx:key="key"'));
  assert(component.includes('<draft-leave-guard active="{{!!(personal && (preview || manual.dirty))}}" wx:if="{{personal}}"'));
  const choice = component.slice(component.indexOf('wx:for="{{question.scoreChoices}}"'), component.indexOf('{{option}}</button>'));
  assert(component.includes('wx:for="{{manual.questions}}" wx:for-item="question"'));
  const note = 'selectedItem.questions[question.index].scoreLabel';
  assert(component.includes('wx:if="{{' + note + '}}">{{' + note + '}}</view>'));
  assert(component.includes('wx:for="{{[manual.entrySession]}}" wx:for-item="entrySession" wx:key="*this"'));
  const entryActions = component.split('\n').filter(line => /bind(input|tap)="(answer|saveEntry|closeEntry)"/.test(line));
  assert.equal(entryActions.length, 5);
  for (const line of entryActions) assert(line.includes('data-entry-session="{{entrySession}}"'));
  assert(component.includes('wx:if="{{question.hasOptions}}" aria-role="radiogroup" aria-label="{{question.title}}"'));
  const rangeLine = component.split('\n').find(line => line.includes('{{question.range}}'));
  assert(rangeLine && rangeLine.includes('wx:if="{{!question.hasOptions}}"'));
  for (const key of ['item', 'question']) {
    assert.ok(component.includes('wx:if="{{' + key + '.rawTitle}}" class="ui-static-badge ui-static-badge--index"'));
    assert.ok(component.includes('{{' + key + '.rawTitle || ' + key + '.title}}'));
  }
  assert.ok(template.includes('ui-static-badge ui-static-badge--score" wx:if="{{!item.scoreOptions.length}}"'));
  assert(choice.includes("ui-choice ui-motion-button {{question.value === option ? 'is-selected' : ''}}"));
  assert(choice.includes('aria-role="radio"') && choice.includes('aria-checked="{{question.value === option}}"'));
  for (const attr of ['disabled="{{busy}}"', 'data-index="{{question.index}}"', 'data-value="{{option}}"', 'bindtap="answer"']) assert(choice.includes(attr));
  assert(!component.includes('objective-on'));
  assert(!template.includes('objectiveMode'));
  assert(!component.includes('switchMode'));
  assert(!component.includes('bindchange="selectMode"'));
  assert.equal(template.split('catchtap="onTemplateModeChange"').length - 1, 2);
  assert(template.includes("template.mode === 'objective'"));
  assert(template.includes('objectiveByRule['));
  const editor = template.indexOf('id="scoring-rule-editor"');
  const selector = template.indexOf('bindchange="selectManagedActivity"', editor);
  const field = template.indexOf('combined="{{true}}"', selector);
  assert(editor > 0 && selector > editor && field > selector && field < template.indexOf('bindchange="onRuleScorerSelection"'));
  const startList = template.indexOf('wx:for="{{ruleListView}}"');
  const objectiveList = template.indexOf('wx:for="{{objectiveCategories}}"');
  assert(startList > 0 && objectiveList > startList && objectiveList < template.indexOf('</scroll-view>', startList));
  assert(!template.slice(objectiveList, template.indexOf('</scroll-view>', objectiveList)).includes('toggleRuleSelection'));
  page.data.initialActivityId = '';
  page.data.combined = true;
  await page.lifetimes.attached.call(page);
  assert.equal(actions.length, 0);
  page.data.initialActivityId = 'inaccessible';
  await page.observers.initialActivityId.call(page, 'inaccessible');
  assert.equal(page.data.activity, null);
  page.data.initialActivityId = 'act';
  await page.observers.initialActivityId.call(page, 'act');
  assert.equal(actions.at(-1).data.activityId, 'act');
  assert.equal(page.data.activity.id, 'act');
  item = { activityId: 'act', id: 'saved', categoryId: 'legacy', categoryName: 'Original', name: 'Before', revision: 0,
    targetIds: [], scope: 'all', weight: 1, canManage: true, canDelete: true, canImport: true, importers: [] };
  siblings = [{ ...item, id: 'mixed', name: 'Q1', ruleId: 'mixedRule', clauseId: 'clause', canManage: false }];
  const refreshing = page.reload();
  page.observers['picker,busy,editing,selectedItem'].call(page, '', true, false, null);
  assert.equal(events.at(-1).detail.busy, false);
  await refreshing;
  const directory = events.filter(row => row.name === 'categories').at(-1).detail;
  assert.equal(directory.groups.length, 1);
  assert.equal(directory.groups[0].rules.length, 1);
  assert.equal(directory.assignments['rule:mixedRule'][0].id, 'mixed');
  const previewRule = (changes, personal = true) => {
    const row = { ...siblings[0], templateName: 'Q1', targetCount: 0, importedCount: 0, ...changes };
    row.progress = copy.progress(row.importedCount, row.targetCount);
    return page.itemsFor.call({ data: { personal, combined: !personal }, _items: [row] }, manager).groups[0].rules[0];
  };
  assert.equal(previewRule({}).templateName, '');
  assert.equal(previewRule({}).progress, '');
  assert.equal(previewRule({ templateName: 'Q2' }).templateName, 'Q2');
  assert.equal(previewRule({ ruleId: '' }).templateName, 'Q1');
  assert.equal(previewRule({ targetCount: 2 }).progress, copy.progress(0, 2));
  assert.equal(previewRule({ importedCount: 1 }).progress, copy.progress(1, 0));
  const managedRule = previewRule({ ruleId: '' }, false);
  assert.equal(managedRule.templateName, 'Q1');
  assert.equal(managedRule.progress, copy.progress(0, 0));
  assert(component.includes('wx:if="{{item.progress}}"'));
  const listed = page._items[0];
  listed.importers = [{ ...people[0], kind: 'assignment' }, { kind: 'admin', id: 'm', name: 'A' },
    { kind: 'assignment', id: 'legacy', label: 'Legacy · Name' }];
  assert.deepEqual(page.itemsFor(manager).groups[0].labels, [
    { key: 'assignment:m', label: 'M', tags: expectedTags }, { key: 'admin:m', label: 'A', tags: [] },
    { key: 'assignment:legacy', label: 'Legacy · Name', tags: [] }
  ]);
  listed.importers = [];
  await page.openEditor(event({ id: 'mixed' }));
  assert.equal(dialogs.at(-1), copy.forbidden);
  siblings = [];
  await page.openEditor(event({ id: item.id }));
  assert(page.data.editing);
  assert.equal(page.data.draft.weight, '1');
  page.typeField({ ...event({ field: 'categoryName' }), detail: { value: '' } });
  page.typeField({ ...event({ field: 'name' }), detail: { value: ' Attendance ' } });
  agree = false;
  assert.equal(await page.leaveEditor(), false);
  assert.equal(page.data.draft.name, ' Attendance ');
  agree = true;
  await page.save();
  assert.equal(dialogs.at(-1), copy.invalidCategory);
  page.typeField({ ...event({ field: 'categoryName' }), detail: { value: ' Staff ' } });
  await page.save();
  assert.equal(dialogs.at(-1), copy.invalidImporter);
  page.openPicker(event({ picker: 'assignment' }));
  page.confirmPicker(select('m'));
  assert.deepEqual(page.data.importerLabels, [{ key: 'assignment:m', label: 'M', tags: expectedTags }]);
  page.openPicker(event({ picker: 'admin' }));
  page.confirmPicker(select('admin'));
  assert.deepEqual(page.data.importerLabels.map(row => row.label), ['M', 'A']);
  page.openPicker(event({ picker: 'admin' }));
  page.confirmPicker(select());
  assert.deepEqual(page.data.importerLabels[0].tags, expectedTags);
  page.selectTemplate({ detail: { value: 0 } });
  assert.equal(page.data.questionViews.length, 2);
  assert.equal(page.data.questionViews[0].rawTitle, 'Q0');
  assert.equal(page.data.questionViews[0].title, copy.questionHeader(1, 'Q0'));
  const beforeSave = dialogs.length;
  await page.save();
  assert.equal(dialogs.length, beforeSave + 1);
  assert.equal(dialogs.at(-1), copy.confirmReset('Before', 2));
  const created = events.filter(event => event.name === 'categories').at(-1).detail;
  assert.equal(created.ready, true);
  assert.equal(created.groups[0].rules[0].name, 'Attendance');
  assert.equal(created.groups[0].rules[0].tags[0].label, copy.allTargets);
  assert.equal(page.data.editing, false);
  assert.equal(page.data.groups.length, 0);
  assert.equal(item.weight, 1);
  assert.deepEqual(item.importers, [{ kind: 'assignment', id: 'm' }]);
  assert.equal(item.categoryName, 'Staff');
  assert.equal(item.templateSignature, 'a');
  assert(!('questions' in actions.find(row => row.name === 'saveObjectiveScoreItem').data));
  assert(events.some(event => event.name === 'scoreschanged'));
  page.data.combined = false;
  page.data.personal = true;
  item.canImport = false;
  await page.reload();
  assert.equal(page.data.activity, null);
  assert.deepEqual(page.data.groups, []);
  item.canImport = true;
  await page.reload();
  assert.equal(page.data.activity.id, item.activityId);
  assert.equal(page.data.activity.canManage, false);
  assert.equal(page.data.groups[0].rules[0].canManage, false);
  assert.equal(page.data.groups[0].rules[0].canImport, true);
  assert.deepEqual(page.data.groups[0].labels, []);
  const rootScroll = wx.pageScrollTo;
  wx.pageScrollTo = () => assert.fail('Draft must not rely on page scrolling');
  await page.openScores(event({ id: item.id }));
  const topCount = () => events.filter(row => row.name === 'requesttop').length;
  const beforeOpen = topCount();
  page.openEntry(event({ id: 'A' }));
  assert.equal(topCount(), beforeOpen + 1);
  page.answer(entryEvent({ index: 0 }, '0'));
  assert.equal(page.data.manual.dirty, true);
  assert.equal(topCount(), beforeOpen + 1);
  agree = false;
  const beforeDiscard = dialogs.length;
  await Promise.all([page.closeEntry(entryEvent()), page.closeEntry(entryEvent())]);
  assert.equal(dialogs.length, beforeDiscard + 1);
  assert.equal(dialogs.at(-1), copy.discardConfirm);
  assert.equal(page.data.manual.questions[0].value, '0');
  agree = true;
  await page.closeEntry(entryEvent());
  assert.equal(page.data.manual, null);
  assert.deepEqual(events.at(-1), { name: 'entryreturn', detail: { index: 0, id: 'A' } });
  page._displayRows = Array.from({ length: 123 }, (_, i) => ({ id: String(i) }));
  page.setData({ preview: { text: 'preview' }, scoreRows: page._displayRows.slice(0, 60) });
  body.data.activeTab = 'objective';
  body.onReachBottom();
  body.onReachBottom();
  assert.equal(page.data.scoreRows.length, 123);
  assert.equal(page.data.scoreRows.at(-1).id, '122');
  assert.equal(topCount(), beforeOpen + 1);
  await checkManualReturn(body);
  wx.pageScrollTo = rootScroll;
  await checkAdminReturn();
  page.data.personal = false;
  await checkConcurrentEntries();
  await checkCrossedEntries();
  await checkObjectiveFiles();
  targets[0].description = 'Unique Note';
  Object.assign(targets[0], { name: 'A', department: 'D', work_group: 'D · G · Team', identity: 'I', assignmentNatureLabel: 'N' });
  targets[1].name = 'InternalName';
  delete targets[1].label;
  const existing = event({ id: item.id });
  const initial = structuredClone(targets);
  const raw = 'D · G · Team';
  const group = require('../shared/locales/zh-CN/personnelPicker').groupWithDepartment('G · Team', '');
  for (const [index, workGroup] of [raw, 'G · Team'].entries()) {
    Object.assign(targets[index], { name: 'A', department: 'D', identity: 'I', workGroup,
      label: ['A', 'I', 'D', workGroup].join(' · '),
      assignmentLabel: ['I', 'D', workGroup, index ? 'Reserve' : 'Primary'].join(' · ') });
  }
  await page.openScores(existing);
  const roleLabel = (row, kind) => row.tags.find(tag => tag.kind === kind).text;
  assert.deepEqual(page.data.scoreRows.slice(0, 2).map(row => roleLabel(row, 'workGroup')), [group, 'G · Team']);
  for (const value of [raw, 'primary']) {
    page.searchScores({ detail: { value } });
    assert.deepEqual(page.data.scoreRows.map(row => row.id), ['A']);
    assert.equal(roleLabel(page.data.scoreRows[0], 'workGroup'), group);
  }
  page.openEntry(event({ id: 'A' }));
  assert.equal(roleLabel(page.data.manual, 'role'), 'Primary');
  assert.equal(roleLabel(page.data.manual, 'workGroup'), group);
  page.closeEntry(entryEvent());
  targets.splice(0, targets.length, ...initial);
  const targetTags = [...expectedTags, { kind: 'role', text: 'N-A' }];
  await page.openScores(existing);
  page.openEntry(event({ id: 'A' }));
  assert.deepEqual(page.data.manual.tags, targetTags);
  assert.equal(page.data.manual.title, copy.manualTitle('A'));
  page.closeEntry(entryEvent());
  const search = value => page.searchScores({ detail: { value } });
  const retained = { ...targets[0], identity: '', identityCategory: 'ArchivedRole' };
  assert.equal(page.filteredScores([retained], ' archivedrole ').scoreRows[0].id, retained.id);
  search('G · Team');
  assert.deepEqual(page.data.scoreRows, [{ id: 'A', label: 'A', score: 60, tags: targetTags }]);
  search('InternalName');
  assert.deepEqual(page.data.scoreRows.map(target => target.id), ['B']);
  page.openEntry(event({ id: 'B' }));
  assert.equal(page.data.manual.label, 'InternalName');
  assert.equal(page.data.manual.title, copy.manualTitle('InternalName'));
  page.closeEntry(entryEvent());
  search(' N-C ');
  assert.deepEqual(page.data.scoreRows.map(target => target.id), ['C']);
  search('NOT-PRESENT');
  assert.equal(page.data.scoreRows.length, 0);
  search('unique note');
  assert.deepEqual(page.data.scoreRows.map(target => target.id), ['A']);
  const originalQuestions = page.data.selectedItem.questions;
  const repeated = Array.from({ length: 14 }, () => ({ ...originalQuestions[1], scoreOptions: [0, 5, 0] }));
  repeated[12].question = '';
  page.setData({ 'selectedItem.questions': repeated });
  page.openEntry(event({ id: 'A' }));
  const rendered = JSON.parse(JSON.stringify(page.data.manual.questions));
  assert.equal(rendered.length, 14);
  assert.equal(rendered[12].rawTitle, '');
  assert.equal(rendered[12].title, copy.questionNumber(13));
  assert.equal(rendered[13].rawTitle, originalQuestions[1].question);
  assert.equal(rendered[13].title, copy.questionHeader(14, originalQuestions[1].question));
  for (const question of rendered) {
    assert.equal(question.hasOptions, true);
    assert.deepEqual(question.scoreChoices, ['0', '5']);
    assert.equal(question.range, copy.questionOptions([0, 5]));
  }
  page.answer(entryEvent({ index: 0, value: '0' }));
  page.answer(entryEvent({ index: 13, value: '5' }));
  assert.equal(page.data.manual.questions[0].value, '0');
  assert.equal(page.data.manual.questions[13].value, '5');
  assert.deepEqual(repeated[0].scoreOptions, [0, 5, 0]);
  const oldChoice = entryEvent({ index: 13, value: '0' });
  await page.closeEntry(entryEvent());
  page.openEntry(event({ id: 'B' }));
  page.answer(entryEvent({ index: 13, value: '5' }));
  page.answer(oldChoice);
  assert.equal(page.data.manual.questions[13].value, '5');
  await page.closeEntry(entryEvent());
  page.setData({ 'selectedItem.questions': Array.from({ length: 14 }, () => originalQuestions[0]) });
  page.openEntry(event({ id: 'A' }));
  const oldInput = entryEvent({ index: 13 }, '9');
  const oldAction = entryEvent();
  page.closeEntry(entryEvent());
  page.openEntry(event({ id: 'B' }));
  const previousVisit = entryEvent({ index: 13 }, '8');
  page.closeEntry(entryEvent());
  page.openEntry(event({ id: 'B' }));
  page.answer(oldInput);
  page.answer(previousVisit);
  assert.equal(page.data.manual.dirty, false);
  page.answer(entryEvent({ index: 13 }, '7'));
  const beforeHide = entryEvent({ index: 13 }, '6');
  page.pageLifetimes.hide.call(page);
  page.answer(entryEvent({ index: 13 }, '3'));
  page.pageLifetimes.show.call(page);
  page.answer(beforeHide);
  page.answer(oldInput);
  page.openEntry(event({ id: 'A' }));
  const counts = [actions.length, dialogs.length];
  await page.saveEntry(oldAction);
  page.closeEntry(oldAction);
  assert.deepEqual([actions.length, dialogs.length], counts);
  assert.equal(page.data.manual.id, 'B');
  assert.equal(page.data.manual.questions[13].value, '7');
  page.answer(entryEvent({ index: 13 }, '4'));
  assert.equal(page.data.manual.questions[13].value, '4');
  for (let index = 0; index < 13; index++) page.answer(entryEvent({ index }, '1'));
  const beforeCancel = entryEvent({ index: 13 }, '9');
  const previousSave = entryEvent();
  const initialActions = actions.length;
  agree = false;
  const cancelled = page.saveEntry(previousSave);
  await page.saveEntry(previousSave);
  await cancelled;
  assert.equal(actions.length, initialActions + 1);
  assert.equal(actions.at(-1).data.rows[0].answers[13], 4);
  assert.equal(actions.at(-1).data.confirm, false);
  page.answer(entryEvent({ index: 13 }, '7'));
  page.answer(beforeCancel);
  await page.saveEntry(previousSave);
  assert.equal(actions.length, initialActions + 1);
  assert.equal(page.data.manual.questions[13].value, '7');
  agree = true;
  for (const phase of ['hidden', 'returned', 'confirmed']) {
    const before = [actions.length, dialogs.length];
    const saving = page.saveEntry(entryEvent());
    if (phase === 'confirmed') await Promise.resolve();
    page.pageLifetimes.hide.call(page);
    if (phase !== 'hidden') page.pageLifetimes.show.call(page);
    await saving;
    if (phase === 'hidden') page.pageLifetimes.show.call(page);
    assert.equal(dialogs.length, before[1] + (phase === 'confirmed' ? 1 : 0), phase);
    assert.equal(actions.length, before[0] + 1, phase);
    assert.equal(actions.at(-1).data.confirm, false);
    assert.equal(page.data.busy, false);
    assert.equal(page.data.manual.questions[13].value, '7');
    assert.equal(page.data.manual.dirty, true);
  }
  await page.closeEntry(entryEvent());
  page.setData({ 'selectedItem.questions': originalQuestions });
  page.openEntry(event({ id: 'A' }));
  assert.equal(page.data.manual.questions[0].hasOptions, false);
  assert.deepEqual(page.data.manual.questions[0].scoreChoices, []);
  assert.deepEqual(page.data.manual.questions[1].scoreChoices, ['0', '40', '50']);
  const first = value => page.answer(entryEvent({ index: 0 }, value));
  const second = value => page.answer(entryEvent({ index: 1, value }));
  first('30');
  assert.equal(page.data.manual.dirty, true);
  await checkDeparture(home, copy.discardConfirm);
  await page.saveEntry(entryEvent());
  assert.equal(dialogs.at(-1), copy.invalidAnswer(2, 'Q1'));
  assert.equal(page.data.manual.invalidIndex, 1);
  const entryError = events.filter(event => event.name === 'entryerror').at(-1);
  assert.deepEqual(entryError.detail, { index: 1, session: page.data.manual.entrySession });
  body.data.activeTab = 'objective';
  body.selectComponent = id => id === '#objective-panel' ? page : null;
  let measure;
  const selections = [];
  body.createSelectorQuery = () => ({
    select(selector) { selections.push(selector); return this; },
    boundingClientRect() {}, scrollOffset() {}, exec(callback) { measure = callback; }
  });
  const locate = (top = -1100) => measure([{ top: 86, bottom: 844 }, { scrollTop: 2000 }, { top, bottom: top + 180 }]);
  body.onObjectiveEntryError(entryError);
  assert.deepEqual(selections, ['#objective-scroll', '#objective-scroll', '#objective-panel >>> #objective-answer-1']);
  locate();
  assert.equal(body.data.objectiveScrollTop, 806);
  body.onObjectiveEntryError(entryError);
  locate();
  assert.equal(body.data.objectiveScrollTop, 806.1);
  body.onObjectiveEntryError(entryError);
  locate(90);
  assert.equal(body.data.objectiveScrollTop, 806.1);
  body.onObjectiveEntryError(entryError);
  second(0);
  assert.equal(page.data.manual.invalidIndex, -1);
  locate(-400);
  assert.equal(body.data.objectiveScrollTop, 806.1);
  assert.equal(page.data.manual.questions[1].value, '0');
  page.setData({ busy: true });
  second(40);
  assert.equal(page.data.manual.questions[1].value, '0');
  page.setData({ busy: false });
  second(50);
  rejected = 'invalidAnswers';
  await page.saveEntry(entryEvent());
  assert.equal(dialogs.at(-1), copy.invalidAnswer(1, 'Q0'));
  rejected = 'outOfScope';
  await page.saveEntry(entryEvent());
  assert.equal(dialogs.at(-1), copy.changed);
  rejected = null;
  agree = false;
  await page.saveEntry(entryEvent());
  assert.equal(dialogs.at(-1), copy.manualConfirm('A', true));
  assert.equal(targets[0].score, 60);
  agree = true;
  await page.saveEntry(entryEvent());
  assert.equal(dialogs.at(-1), copy.manualConfirm('A', true));
  assert.equal(targets[0].score, 80);
  assert.deepEqual(targets[0].answers, [30, 50]);
  assert.equal(page.data.search, 'unique note');
  assert.equal(page.data.scoreRows.length, 1);
  search('');
  const [multiHeader, ...multiRows] = await downloadTable();
  assert.deepEqual(multiHeader, [...peopleColumns, copy.questionHeader(1, 'Q0'), copy.questionHeader(2, 'Q1')]);
  multiRows[0].splice(peopleColumns.length, 2, '30', '40');
  multiRows[1][peopleColumns.length] = '0';
  input = buildCsv(multiHeader, multiRows);
  await page.chooseFile();
  assert.equal(dialogs.at(-1), copy.invalidAnswers(3, 2));
  multiRows[1][peopleColumns.length] = '';
  input = buildCsv(multiHeader, multiRows);
  await page.chooseFile();
  assert.equal(page.data.scoreRows[0].incoming, 70);
  assert.deepEqual(page.data.scoreRows[0].tags, targetTags);
  const multiConfirm = page.data.preview.text;
  await page.confirmImport();
  assert.equal(dialogs.at(-1), multiConfirm);
  assert.equal(targets[0].score, 70);
  assert.equal(targets[1].score, 33);
  page.openEntry(event({ id: 'A' }));
  assert.deepEqual(page.data.manual.questions.map(q => q.value), ['30', '40']);
  second(0);
  assert.equal(page.data.manual.dirty, true);
  second(40);
  first('30.0');
  assert.equal(page.data.manual.dirty, false);
  second(0);
  await page.saveEntry(entryEvent());
  assert.equal(targets[0].score, 30);
  page.cancel();
  await page.openEditor(existing);
  assert.deepEqual(page.data.importerLabels, [{ key: 'assignment:m', label: 'M', tags: expectedTags }]);
  page.chooseTemplate(event({ id: templates[1].id }));
  agree = false;
  await page.save();
  assert.equal(dialogs.at(-1), copy.confirmReset(item.name, 2));
  assert.equal(item.templateSignature, 'a');
  page.cancel();
  agree = true;
  siblings = [{ ...item, id: 'two', name: 'Two' }];
  await page.reload();
  assert.equal(page.data.groups.length, 1);
  assert.equal(page.data.groups[0].rules.length, 2);
  await page.openEditor(event({ parent: item.id }));
  assert.equal(page.data.draft.categoryRevision, item.revision);
  assert.equal(page.data.draft.categoryItemId, item.id);
  page.typeField({ ...event({ field: 'name' }), detail: { value: 'Third' } });
  await page.save();
  assert.equal(dialogs.at(-1), copy.invalidTemplate);
  page.chooseTemplate(event({ id: templates[1].id }));
  const original = item;
  await page.save();
  const added = actions.filter(row => row.name === 'saveObjectiveScoreItem').at(-1).data;
  assert.equal(added.categoryItemId, original.id);
  assert.equal(added.categoryId, original.categoryId);
  assert(!('importers' in added));
  assert(!('categoryName' in added));

  siblings = [];
  item = { ...original, categoryId: '', questions: [], templateId: '', templateSignature: '', revision: 1 };
  targets[0].score = 60;
  targets[0].answers = null;
  await page.reload();
  await page.openScores(existing);
  page.openEntry(event({ id: 'C' }));
  await page.saveEntry(entryEvent());
  assert.equal(dialogs.at(-1), copy.invalidScore);
  const oldTotal = entryEvent({}, '12');
  page.closeEntry(entryEvent());
  page.openEntry(event({ id: 'C' }));
  page.answer(entryEvent({}, '0'));
  page.answer(oldTotal);
  assert.equal(page.data.manual.score, '0');
  assert.equal(page.data.manual.dirty, true);
  rejected = 'invalidRow';
  await page.saveEntry(entryEvent());
  assert.equal(dialogs.at(-1), copy.invalidScore);
  rejected = null;
  await page.closeEntry(entryEvent());
  const priorWrites = actions.filter(action => action.data.confirm).length;
  const [headers, ...rows] = await downloadTable();
  assert.deepEqual(headers, [...peopleColumns, copy.score]);
  rows[0][peopleColumns.length] = '80';
  rows[2][peopleColumns.length] = '0';
  const invalid = buildCsv(headers, [rows[0], [], [...rows[2], '99']]);
  assert.equal(parseCsvContent(invalid).rows[1].length, headers.length);
  input = invalid;
  const preflight = actions.length;
  await page.chooseFile();
  assert.equal(dialogs.at(-1), copy.invalidRow(4));
  assert.equal(page.data.preview, null);
  assert.ok(actions.slice(preflight).every(action => action.name === 'getObjectiveScoreOptions'));
  input = buildCsv(headers, rows);
  await page.chooseFile();
  assert.equal(page.data.preview.text, copy.importConfirm(item.name, 2, 1));
  await checkDeparture(home, copy.discardPreviewConfirm);
  const preview = actions.at(-1).data;
  assert.equal(preview.confirm, false);
  assert.deepEqual(preview.rows, [
    { targetId: 'A', matchCode: targets[0].matchCode, score: 80, rowNumber: 2 },
    { targetId: 'C', matchCode: targets[2].matchCode, score: 0, rowNumber: 4 }
  ]);
  agree = false;
  await page.confirmImport();
  assert.equal(targets[0].score, 60);
  agree = true;
  const confirmText = page.data.preview.text;
  const beforeConfirm = dialogs.length;
  await Promise.all([page.confirmImport(), page.confirmImport()]);
  assert.equal(actions.filter(action => action.data.confirm).length, priorWrites + 1);
  assert.equal(dialogs.length, beforeConfirm + 1);
  assert.equal(dialogs.at(-1), confirmText);
  assert.deepEqual(page.data.scoreRows.map(row => row.score), [80, 33, 0]);
  assert.equal(page.data.preview, null);
  assert.equal(page.data.selectedItem.revision, 2);
  page.pageLifetimes.hide.call(page);
  page.pageLifetimes.show.call(page);
  assert.equal(page.data.selectedItem.revision, 2);
  const beforeInvalid = actions.length;
  input = buildCsv(headers, [rows[0], [], rows[0]]);
  await page.chooseFile();
  assert.equal(dialogs.at(-1), copy.duplicateRow(4));
  input = buildCsv(headers, [rows[0], ['X', '', '', '', '', '', fixtureCode(50), '4']]);
  await page.chooseFile();
  assert.equal(dialogs.at(-1), copy.outOfScope(3));
  assert.ok(actions.slice(beforeInvalid).every(action => action.name === 'getObjectiveScoreOptions'));
  fileName = 'fixture.xlsx';
  await page.chooseFile();
  assert.equal(actions.at(-1).name, 'parseObjectiveScoreFile');
  assert.equal(dialogs.at(-1), copy.singleSheet);
  fileName = 'fixture.csv';
  input = buildCsv(headers, rows);
  await page.chooseFile();
  rejected = 'changed';
  await page.confirmImport();
  assert.equal(page.data.preview, null);
  assert.equal(dialogs.at(-1), copy.changed);
  rejected = null;
  await page.reload();
  await page.openScores(existing);
  await page.chooseFile();
  timeOut = true;
  await page.confirmImport();
  assert.equal(dialogs.at(-1), copy.importUnknown);
  assert.equal(page.data.preview, null);
  timeOut = false;
  await page.reload();
  await page.openEditor(existing);
  page.openPicker(event({ picker: 'admin' }));
  assert.equal(page.data.pickerLevel, 'person');
  page.confirmPicker(select('admin'));
  page.selectScope({ detail: { value: 1 } });
  page.openPicker(event({ picker: 'targets' }));
  page.confirmPicker(select('B'));
  agree = false;
  await page.save();
  assert.equal(dialogs.at(-1), copy.scopeConfirm(item.name, 2));
  assert.deepEqual(item.importers, [{ kind: 'assignment', id: 'm' }]);
  agree = true;
  await page.save();
  assert.equal(item.confirmRemoval, true);
  assert.deepEqual(item.importers, [{ kind: 'assignment', id: 'm' }, { kind: 'admin', id: 'admin' }]);
  assert.deepEqual(item.targetIds, ['B']);
  const itemName = item.name;
  directoryError = true;
  await page.remove(existing);
  assert.equal(dialogs.at(-1), copy.deleteRefreshFailed);
  assert.equal(dialogs.at(-2), copy.deleteLastConfirm(itemName, 'Staff'));
  assert.equal(actions.find(row => row.name === 'deleteObjectiveScoreItem').data.confirmLast, true);
  assert.equal(page.data.failed, true);
  directoryError = false;
  await page.reload();
  assert.equal(page.data.groups.length, 0);
  assert.equal(actions.filter(action => action.name === 'deleteObjectiveScoreItem').length, 1);
  beforeList = () => { role = 'B'; };
  page.data.activity = null;
  await page.reload();
  assert.equal(page.data.activity, null);
  page.lifetimes.detached.call(page);
  assert.deepEqual(events.at(-1), { name: 'statechange', detail: { visible: false, busy: false } });
  beforeList = null;
  siblings = [];
  item = { activityId: 'act', id: 'history', name: 'A', canImport: true, targetCount: 0, recordedCount: 1 };
  const initialCalls = actions.length;
  await home.loadObjectiveAccess();
  assert.equal(home.data.objectiveAvailable, true);
  home.data.activeTab = 'objective';
  // 上一条测试的旧实例在等待角色失效的请求，首次挂载使用全新面板状态。
  page.data.busy = false;
  page.data.personal = true;
  page.data.combined = false;
  global.getCurrentPages = () => [home];
  try {
    await page.lifetimes.attached.call(page);
    assert.equal(page.data.groups[0].rules[0].id, 'history');
    assert.equal(actions.length - initialCalls, 1, '首次点击直接接收同一页面的个人目录');
    assert.equal(home.takeObjectiveDirectory(), null);
    await page.reload();
    assert.equal(actions.length - initialCalls, 2, '刷新必须重新获取目录');
    item.recordedCount = 0;
    await page.reload();
    assert.equal(page.data.groups.length, 0);
    const status = events.filter(entry => entry.name === 'directorychange').at(-1);
    home.onObjectiveDirectoryChange(status);
    assert.equal(home.data.objectiveAvailable, false);
    assert.notEqual(home.data.activeTab, 'objective');
  } finally {
    page.lifetimes.detached.call(page);
    delete global.getCurrentPages;
  }
  console.log('Objective scoring mini-program tab regression passed.');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
