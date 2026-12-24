'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const root = path.resolve(__dirname, '../miniprogram');
const workspace = path.join(root, 'subpackages/workspace');
const fs = require('node:fs');
const events = [];
const copy = require('../shared/locales/zh-CN/objectiveScoring');
const { buildRows } = require('../shared/objectiveScoreTable');
const actions = [];
const dialogs = [];
let page;
let agree = true;
let input = '';
let fileName = 'fixture.csv';
let rejected;
let directoryError = false;
let timeOut = false;
let role = 'A';
let beforeList;
const manager = { id: 'act', canManage: true, targetKind: 'assignment' };
const people = [{ id: 'm', assignmentId: 'm', name: 'M' }];
const targets = ['A', 'B', 'C'].map((id, index) => ({ id, assignmentId: id, label: 'N-' + id, score: [60, 33, null][index] }));
const questions = [[], [0, 40, 50]].map((scoreOptions, i) => ({
  question: 'Q' + i, weight: 1, minValue: 0, maxValue: 50, stepValue: 1, startValue: 0, scoreOptions
}));
const templates = [{ id: 'templateA', name: 'A', signature: 'a', questions },
  { id: 'templateB', name: 'B', signature: 'b', questions: questions.slice(0, 1) }];
let siblings = [];
let item;
const event = dataset => ({ currentTarget: { dataset } });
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
  getStorageSync(key) { return key === 'token' ? role : ''; },
  pageScrollTo() {},
  hideKeyboard({ complete }) { complete(); },
  chooseMessageFile({ success }) { success({ tempFiles: [{ path: '/fixture', name: fileName }] }); },
  getFileSystemManager() { return { readFile({ success }) { success({ data: input }); } }; }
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
const { buildCsv } = require(path.join(root, 'utils/tableFile'));
page.setData = function(patch) {
  for (const [key, value] of Object.entries(patch)) {
    const parts = key.replace(/\[(\d+)\]/g, '.$1').split('.');
    const last = parts.pop();
    parts.reduce((obj, part) => obj[part], this.data)[last] = value;
  }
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
  const slow = { ...admin, data: { ...admin.data, activeTab: 'activities', currentActivityId: 'one',
    departmentList: [{}], identityList: [{}], activitySourceLoading: true,
    loadingMap: { activities: true, templates: true, rules: true, publications: true, results: true,
      workGroups: true, departments: true, identities: true } },
    loadActivityList() { return new Promise(resolve => pending.push(resolve)); },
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
  admin.onObjectiveCategories({ detail: { activityId: 'act', groups: [{ key: 'cat' }], ready: true } });
  admin.onObjectiveCategories({ detail: { activityId: 'old', groups: [], ready: true } });
  assert.deepEqual(admin.data.objectiveCategories, [{ key: 'cat' }]);
  admin.onObjectiveStateChange({ detail: { busy: false, editing: true } });
  assert.equal(admin.data.objectiveEditing, true);
  admin.onObjectiveStateChange({ detail: { busy: false, editing: false } });
  assert.equal(admin.data.objectiveEditing, false);
  admin.applySubAppFilter({ adminLevel: 'admin', permissions: { 'scoring.results': true } });
  assert.deepEqual(admin.data.visibleTabs, ['rules', 'results']);
  assert.equal(admin.data.subjectiveAvailable, false);
  admin.switchTab(event({ tab: 'rules' }));
  assert.equal(home.data.activeTab, 'objective');
  assert.equal(admin.data.activeTab, 'rules');
  assert.equal(actions.length, 0);
  for (const entry of [home, admin]) {
    entry._subApp = 'hr';
    entry.applySubAppFilter({ adminLevel: 'super_admin', permissionKeys: [] });
  }
  home.rebuildUserTabs();
  assert(!home.data.userTabs.some(tab => tab.key === 'objective'));
  assert(!admin.data.visibleTabs.includes('objective'));
}

async function main() {
  await checkTabs();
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
  page.selectTemplate({ detail: { value: 0 } });
  assert.equal(page.data.questionViews.length, 2);
  await page.save();
  assert.equal(dialogs.at(-1), copy.saved);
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
  page.data.personal = false;
  await page.reload();
  targets[0].description = 'Unique Note';
  targets[1].name = 'InternalName';
  const existing = event({ id: item.id });
  await page.openScores(existing);
  page.openEntry(event({ id: 'A' }));
  page.closeEntry();
  const search = value => page.searchScores({ detail: { value } });
  search('InternalName');
  assert.deepEqual(page.data.scoreRows.map(target => target.id), ['B']);
  search(' N-C ');
  assert.deepEqual(page.data.scoreRows.map(target => target.id), ['C']);
  search('NOT-PRESENT');
  assert.equal(page.data.scoreRows.length, 0);
  search('unique note');
  assert.deepEqual(page.data.scoreRows.map(target => target.id), ['A']);
  page.openEntry(event({ id: 'A' }));
  const first = value => page.answer({ ...event({ index: 0 }), detail: { value } });
  const second = value => page.answer(event({ index: 1, value }));
  first('30');
  await page.saveEntry();
  assert.equal(dialogs.at(-1), copy.invalidAnswer(2, 'Q1'));
  second(50);
  rejected = 'invalidAnswers';
  await page.saveEntry();
  assert.equal(dialogs.at(-1), copy.invalidAnswer(1, 'Q0'));
  rejected = 'outOfScope';
  await page.saveEntry();
  assert.equal(dialogs.at(-1), copy.changed);
  rejected = null;
  agree = false;
  await page.saveEntry();
  assert.equal(dialogs.at(-1), copy.manualConfirm('N-A', true));
  assert.equal(targets[0].score, 60);
  agree = true;
  await page.saveEntry();
  assert.equal(dialogs.at(-1), copy.entrySaved);
  assert.equal(targets[0].score, 80);
  assert.deepEqual(targets[0].answers, [30, 50]);
  assert.equal(page.data.search, 'unique note');
  assert.equal(page.data.scoreRows.length, 1);
  search('');
  const [multiHeader, ...multiRows] = buildRows(targets, copy, questions);
  input = buildCsv(multiHeader, [['T-A', 'A', '30', '40'], ['T-B', 'B', '0', '']]);
  await page.chooseFile();
  assert.equal(dialogs.at(-1), copy.invalidAnswers(3, 2));
  multiRows[0].splice(2, 2, '30', '40');
  input = buildCsv(multiHeader, multiRows);
  await page.chooseFile();
  assert.equal(page.data.scoreRows[0].incoming, 70);
  await page.confirmImport();
  assert.equal(dialogs.at(-1), copy.imported);
  assert.equal(targets[0].score, 70);
  assert.equal(targets[1].score, 33);
  page.openEntry(event({ id: 'A' }));
  assert.deepEqual(page.data.manual.questions.map(q => q.value), ['30', '40']);
  second(0);
  await page.saveEntry();
  assert.equal(targets[0].score, 30);
  page.cancel();
  await page.openEditor(existing);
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
  await page.saveEntry();
  assert.equal(dialogs.at(-1), copy.invalidScore);
  page.answer({ ...event({}), detail: { value: '0' } });
  rejected = 'invalidRow';
  await page.saveEntry();
  assert.equal(dialogs.at(-1), copy.invalidScore);
  rejected = null;
  page.closeEntry();
  const priorWrites = actions.filter(action => action.data.confirm).length;
  const [headers, ...rows] = buildRows(targets, copy);
  rows[0][2] = '80';
  rows[2][2] = '0';
  input = buildCsv(headers, rows);
  await page.chooseFile();
  assert.equal(page.data.preview.text, copy.importConfirm(item.name, 2, 1));
  const preview = actions.at(-1).data;
  assert.equal(preview.confirm, false);
  assert.deepEqual(preview.rows, [{ targetId: 'A', score: 80, rowNumber: 2 }, { targetId: 'C', score: 0, rowNumber: 4 }]);
  agree = false;
  await page.confirmImport();
  assert.equal(targets[0].score, 60);
  agree = true;
  await Promise.all([page.confirmImport(), page.confirmImport()]);
  assert.equal(actions.filter(action => action.data.confirm).length, priorWrites + 1);
  assert.equal(dialogs.at(-1), copy.imported);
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
  input = buildCsv(headers, [rows[0], ['T-X', 'X', '4']]);
  await page.chooseFile();
  assert.equal(dialogs.at(-1), copy.outOfScope(3));
  assert.equal(actions.length, beforeInvalid);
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
  console.log('Objective scoring mini-program tab regression passed.');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
