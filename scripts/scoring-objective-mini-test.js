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
let item;
const event = dataset => ({ currentTarget: { dataset } });
const select = (...keys) => ({ detail: { keys } });

async function callFunction({ name, data }) {
  actions.push({ name, data });
  const success = { status: 'success' };
  if (name === 'listObjectiveScoreItems') {
    if (beforeList) await beforeList();
    if (directoryError) throw new Error();
    return { ...success, activities: [manager], items: item ? [structuredClone(item)] : [] };
  }
  if (name === 'getObjectiveScoreOptions') {
    return { ...success, revision: item ? item.revision : 0, targets: structuredClone(targets), members: people, admins: [{ id: 'admin', name: 'A' }] };
  }
  if (name === 'saveObjectiveScoreItem') {
    item = { ...data, id: 'saved', revision: item ? item.revision + 1 : 1, canDelete: true, canManage: true, canImport: true,
      importerLabel: 'M', targetCount: 3, importedCount: 2 };
    return { ...success, itemId: item.id, revision: item.revision };
  }
  if (name === 'parseObjectiveScoreFile') return { ...success, sheets: [{}, {}] };
  if (name === 'importObjectiveScores') {
    if (rejected) return { status: 'invalid_params', reason: rejected };
    if (timeOut) throw new Error();
    if (data.confirm) {
      for (const { targetId, score } of data.rows) targets.find(row => row.id === targetId).score = score;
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
  getFileSystemManager() { return { readFile({ success }) { success({ data: input }); } }; }
};
function mock(file, exports) {
  const id = require.resolve(file);
  require.cache[id] = { id, filename: id, loaded: true, exports };
}
mock(path.join(root, 'utils/api'), { callFunction });
mock(path.join(root, 'utils/appToast'), { showModal: async options => { dialogs.push(options.content); return { confirm: agree }; } });
mock(path.join(root, 'utils/fileIO'), { inputFile: async () =>
  ({ status: 'success', value: { tempFiles: [{ path: '/fixture', name: fileName }] } }) });
require(path.join(workspace, 'package-resources/components/objective-panel/objective-panel'));
const { buildCsv } = require(path.join(root, 'utils/tableFile'));
page.setData = function(patch) {
  for (const [key, value] of Object.entries(patch)) {
    const parts = key.split('.');
    const last = parts.pop();
    parts.reduce((obj, part) => obj[part], this.data)[last] = value;
  }
};

function checkTabs() {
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
  assert.deepEqual(admin.data.visibleTabs, ['activities', 'templates', 'rules', 'objective', 'results', 'publications']);
  home.switchUserTab(event({ tab: 'objective' }));
  admin.switchTab(event({ tab: 'objective' }));
  assert.equal(home.data.activeTab, 'objective');
  assert.equal(admin.data.activeTab, 'objective');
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
  checkTabs();
  const app = require(path.join(root, 'app.json'));
  const scoring = app.subPackages.find(group => group.name === 'scoring');
  assert(!scoring.pages.includes('pages/objective/objective'));
  for (const host of ['admin', 'home']) {
    const pathBase = path.join(workspace, 'pages', host, host);
    const config = require(pathBase + '.json');
    assert.match(config.usingComponents['objective-panel'], /components\/objective-panel\/objective-panel$/);
    assert(!fs.readFileSync(pathBase + '.wxml', 'utf8').includes('openObjectiveScores'));
  }
  page.data.initialActivityId = 'inaccessible';
  await page.lifetimes.attached.call(page);
  assert.equal(page.data.activity.id, 'act');
  await page.openEditor(event({}));
  assert.equal(page.data.draft.weight, '1');
  page.typeField({ ...event({ field: 'name' }), detail: { value: ' Attendance ' } });
  await page.save();
  assert.equal(dialogs.at(-1), copy.invalidImporter);
  page.openPicker(event({ picker: 'importer' }));
  page.confirmPicker(select('m'));
  await page.save();
  assert.equal(dialogs.at(-1), copy.saved);
  assert.equal(page.data.items[0].name, 'Attendance');
  assert.equal(item.weight, 1);
  assert.equal(item.importerId, 'm');
  assert.equal(item.importerKind, 'assignment');
  assert(events.some(event => event.name === 'scoreschanged'));
  page.data.personal = true;
  item.canImport = false;
  await page.reload();
  assert.equal(page.data.activity, null);
  assert.deepEqual(page.data.items, []);
  item.canImport = true;
  await page.reload();
  assert.equal(page.data.activity.id, item.activityId);
  assert.equal(page.data.activity.canManage, false);
  assert.equal(page.data.items[0].canManage, false);
  assert.equal(page.data.items[0].canImport, true);
  page.data.personal = false;
  await page.reload();
  const existing = event({ id: item.id });
  await page.openScores(existing);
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
  assert.equal(actions.filter(action => action.data.confirm).length, 1);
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
  page.chooseKind(event({ kind: 'admin' }));
  page.openPicker(event({ picker: 'importer' }));
  assert.equal(page.data.pickerLevel, 'person');
  page.confirmPicker(select('admin'));
  page.chooseScope(event({ scope: 'selected' }));
  page.openPicker(event({ picker: 'targets' }));
  page.confirmPicker(select('B'));
  agree = false;
  await page.save();
  assert.equal(dialogs.at(-1), copy.scopeConfirm(item.name, 2));
  assert.equal(item.importerId, 'm');
  agree = true;
  await page.save();
  assert.equal(item.confirmRemoval, true);
  assert.equal(item.importerId, 'admin');
  assert.deepEqual(item.targetIds, ['B']);
  directoryError = true;
  await page.remove(existing);
  assert.equal(dialogs.at(-1), copy.deleteRefreshFailed);
  assert.equal(page.data.failed, true);
  directoryError = false;
  await page.reload();
  assert.equal(page.data.items.length, 0);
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
