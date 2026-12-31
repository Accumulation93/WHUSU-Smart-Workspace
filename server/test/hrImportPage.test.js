'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { loopFixture } = require('../../scripts/lib/wxmlLoopFixture');
const copy = require('../src/locales/zh-CN/hrImport');
const feedback = require('../../miniprogram/locales/zh-CN/requestFeedback');
const source = fs.readFileSync(path.join(__dirname, '../../miniprogram/subpackages/scoring/pages/hrImport/hrImport.js'), 'utf8');
function dictionaryFacts(rowNumber, name) {
  return { category:'dictionary', reason:'newDictionary', field:'workGroup', after:'新名称', rowNumbers:[rowNumber],
    presentationFacts:{columns:[{field:'workGroup',index:3,header:'职能组'}],people:[{rowNumber,name}],beforeKind:'noRegisteredValue'} };
}

function createPage(call, file) {
  let definition;
  let sessionCurrent = true;
  const session = { beginRequest: () => ({ snapshot: {} }), isRequestCurrent: () => sessionCurrent, isCurrent: () => sessionCurrent,
    consume: () => ({ changed: false }), invalidateRequests: () => {} };
  const files = { chooseTableFile: async () => file, saveAndShareFile: async () => {} };
  const scrolls = [], dialogs = [];
  const wx = { pageScrollTo(value) { scrolls.push(value); }, createSelectorQuery() {
    const query = { select() { return query; }, boundingClientRect() { return query; }, selectViewport() { return query; }, scrollOffset() { return query; },
      exec(done) { done([{ top: 340 }, { scrollTop: 610 }]); } }; return query;
  } };
  const format = (value, args) => value.replace(/\{(\d+)\}/g, (_, index) => String(args[index]));
  const imports = {
    '../../../../utils/operationEvents': require('../../miniprogram/utils/operationEvents'),
    '../../../../utils/pageKeyboard': require('../../miniprogram/utils/pageKeyboard'),
    '../../../../utils/appToast': { showModal: value => dialogs.push(value) },
    '../../../../locales/zh-CN/requestFeedback': feedback,
    '../../package-resources/locales/zh-CN/hrImport': copy, '../../package-resources/locales/runtime': { format },
    '../../../../utils/api': { ...require('../../miniprogram/utils/api'), callFunction: call }, '../../package-resources/utils/tableFile': { chooseTableFile: (...args) => files.chooseTableFile(...args), saveAndShareFile: (...args) => files.saveAndShareFile(...args) },
    '../../package-resources/utils/hrImportIssueView': require('../../shared/hrImportIssueView'),
    '../../../../utils/orgSession': session, '../../../../utils/eventBus': { emit() {} },
    '../../../../utils/messageQueries': { invalidate() {} },
    '../../../../utils/navigationBarMetrics': { getNavigationBarMetrics: () => ({ totalHeight: 88 }) }
  };
  vm.runInNewContext(source, { require: name => { assert(imports[name], name); return imports[name]; }, Page: value => { definition = value; }, wx, setTimeout, clearTimeout });
  const page = Object.assign({}, definition, { data: JSON.parse(JSON.stringify(definition.data)) });
  page.setData = (changes, done) => {
    Object.entries(changes).forEach(([key, value]) => {
      const parts = key.replace(/\[(\d+)\]/g, '.$1').split('.'); let target = page.data;
      for (const part of parts.slice(0, -1)) target = target[part];
      target[parts[parts.length - 1]] = value;
    });
    if (done) done();
  };
  page.onLoad();
  return { page, session, files, scrolls, dialogs, changeSession: () => { sessionCurrent = false; } };
}

async function main() {
  const wxml = fs.readFileSync(path.join(__dirname, '../../miniprogram/subpackages/scoring/pages/hrImport/hrImport.wxml'), 'utf8');
  for (const expression of wxml.matchAll(/\{\{[\s\S]*?\}\}/g)) {
    assert(!expression[0].includes('&amp;'), '微信表达式使用原始运算符，不能使用 HTML 转义');
  }
  const calls = [];
  const file = { fileName: 'test.xlsx', headers: [copy.name, copy.studentId, copy.workGroup], rows: [['测试甲', '001', '组甲']] };
  const badDirectory = [{ status: 'success' }, { status: 'success', fields: [], natures: [null] }];
  const recovery = createPage(async () => badDirectory.shift() || { status: 'success', fields: [] }, file);
  await recovery.page.loadMetadata();
  assert.ok(copy.initialLoadFailed.includes(copy.chooseFile));
  assert.equal(recovery.dialogs[0].content, copy.initialLoadFailed);
  assert.equal(recovery.page.data.metadataError, copy.initialLoadFailed);
  assert.equal(recovery.page._metadata, undefined);
  await recovery.page.chooseFile();
  assert.equal(recovery.page._mappingOptions, undefined);
  assert.equal(recovery.page.data.stage, 'file');
  assert.equal(recovery.dialogs.length, 2);
  await recovery.page.chooseFile();
  assert.equal(recovery.page.data.metadataError, '');
  assert.equal(recovery.page.data.stage, 'mapping');
  const withDraft = createPage(async () => ({ status: 'success' }), file);
  withDraft.page._file = file;
  withDraft.page.data.stage = 'mapping';
  await withDraft.page.loadMetadata();
  assert.equal(withDraft.page.data.metadataError, copy.errorDetails);
  assert.equal(withDraft.page._file, file);
  const cancelled = createPage(async () => { throw { status: 'request_cancelled' }; }, file);
  await cancelled.page.loadMetadata();
  assert.equal(cancelled.dialogs.length, 0);
  const staleDirectory = createPage(async () => ({ status: 'success' }), file);
  const requestMetadata = staleDirectory.page.loadMetadata();
  staleDirectory.changeSession();
  await requestMetadata;
  assert.equal(staleDirectory.dialogs.length, 0);
  const state = createPage(async ({ name, data }) => {
    calls.push({ name, data });
    if (name === 'getHrImportMetadata') return { status: 'success', fields: [], departments: [], identities: [], workGroups: [] };
    return { status: 'success' };
  }, file);
  await state.page.loadMetadata(); await state.page.chooseFile();
  const payload = JSON.parse(JSON.stringify(state.page.payload()));
  assert.deepEqual(payload.basicMapping, { name: 0, studentId: 1, workGroup: 2 });
  assert.deepEqual(payload.rows, file.rows); assert.equal(payload.schemaVersion, 2);
  state.page.applyAction({ type: 'policy', rowNumber: 2, field: 'a1:workGroup', value: 'replace' });
  assert.equal(state.page.payload().decisions.rows[2].policies['a1:workGroup'], 'replace');
  state.page.applyAction({ type: 'undo', rowNumbers: [2] }); assert.equal(state.page.payload().decisions.rows[2], undefined);
  console.log('PASS 真实页面构建三列请求、确认替换和撤销');
  for (const group of ['职能组（全称）', '工作分工（职能组）', ' 工作分工(职能组) ']) {
    const aliases = createPage(async () => ({ status: 'success', fields: [] }), {
      fileName: 'aliases.xlsx', headers: ['姓名', '学号', '身份', group], rows: [['测试甲', '001', '身份甲', '组甲']]
    });
    await aliases.page.chooseFile();
    assert.deepEqual(JSON.parse(JSON.stringify(aliases.page.payload().basicMapping)), { name: 0, studentId: 1, identity: 2, workGroup: 3 });
    aliases.page.scrollToSection('#import-issue-list');
    assert.equal(aliases.scrolls[0].scrollTop, 862);
    aliases.changeSession(); aliases.page._active = false; aliases.page.scrollToSection('#import-issue-list');
    assert.equal(aliases.scrolls.length, 1);
  }
  const oldHeaders = ['岗位性质', '岗位识别码'];
  assert.notEqual(copy.nature, oldHeaders[0]);
  assert.notEqual(copy.assignmentId, oldHeaders[1]);
  for (const headers of [[copy.nature, copy.assignmentId], oldHeaders]) {
    const roles = createPage(async () => ({ status: 'success', fields: [] }), {
      fileName: 'roles.xlsx', headers: [copy.name, copy.studentId, ...headers], rows: [['测试甲', '001', '分类甲', 'a-1']]
    });
    await roles.page.chooseFile();
    assert.deepEqual(JSON.parse(JSON.stringify(roles.page.payload().basicMapping)),
      { name: 0, studentId: 1, nature: 2, assignmentId: 3 });
  }
  assert(wxml.includes('id="import-issue-list"'));
  const styles = fs.readFileSync(path.join(__dirname, '../../miniprogram/subpackages/scoring/pages/hrImport/hrImport.wxss'), 'utf8');
  assert(wxml.includes('class="import-split-row ui-choice-row selection-option-card '));
  assert(wxml.includes('class="import-actions import-selection-actions"'));
  assert.match(styles, /\.import-selection-actions\s*\{[^}]*grid-template-columns:\s*repeat\(3,\s*minmax\(0,\s*1fr\)\)/);
  assert.match(styles, /\.import-actions\s*>\s*button:only-child\s*\{[^}]*grid-column:\s*1\s*\/\s*-1/);
  assert(wxml.includes('wx:if="{{item.showComparison}}"'));
  console.log('PASS 表头别名匹配、按标题实测位置扣除导航栏滚动及离页拦截');

  const categories = createPage(async () => ({ status: 'success', items: [], total: 0, hasMore: false }));
  categories.page._previewId = 'preview';
  categories.page.data.listTitle = '首个类别';
  const initialCategory = categories.page.data.category;
  categories.page.switchList({ category: 'dictionary' });
  await new Promise(resolve => setImmediate(resolve));
  categories.page.switchList({ category: initialCategory });
  assert.equal(categories.page.data.listTitle, '首个类别');
  assert.equal(categories.scrolls.length, 2);

  state.files.chooseTableFile = async () => { state.page.onHide(); return file; };
  await state.page.chooseFile(); assert.equal(state.page.data.stage, 'mapping'); assert.equal(state.page.data.busy, false);
  state.page._active = true;
  const changed = createPage(async () => ({ status: 'success', fields: [] }), file);
  await changed.page.loadMetadata(); changed.files.chooseTableFile = async () => { changed.changeSession(); return file; };
  await changed.page.chooseFile(); assert.equal(changed.page._file, undefined);
  console.log('PASS 文件选择临时隐藏可返回，工作角色变化丢弃结果');

  state.page.data.items = [
    { id: 'one', blocking: true, category: 'value_conflict', actions: [{ type: 'policy', value: 'keep', rowNumber: 2, field: 'workGroup' }] },
    { id: 'two', blocking: true, category: 'ambiguous', actions: [{ type: 'select', rowNumber: 3 }] }
  ];
  state.page.toggleProblem({ currentTarget: { dataset: { index: 0 } } });
  state.page.toggleProblem({ currentTarget: { dataset: { index: 1 } } });
  assert.equal(state.page.data.selectedCount, 2);
  state.page.batchAction({ currentTarget: { dataset: { type: 'keep' } } });
  assert.equal(state.page._pendingActions.length, 1); assert.equal(state.page._pendingActions[0].rowNumber, 2);
  console.log('PASS 同类批量操作排除不适用问题');

  state.page.applyAction({ type: 'dictionary', value: 'group-key', rowNumbers: [2, 3] });
  state.page.applyAction({ type: 'undo', dictionaryKey: 'group-key', rowNumbers: [2] });
  assert.equal(state.page._decisions.rows[2].dictionaryApprovals['group-key'], false);
  assert.equal(state.page._decisions.rows[3].dictionaryApprovals['group-key'], true);
  assert.equal(state.page._decisions.dictionaries.length, 0);
  const edit = createPage(async () => ({ status: 'success', fields: [] }), file);
  await edit.page.chooseFile(); edit.page.preview = () => {};
  edit.page._editingRow = { studentId: '001', candidates: [{ assignmentId: 'a1' }] };
  edit.page._decisions.sources = { '001:f1': 2, 'other:f1': 8 };
  edit.page.data.editor = { rowNumber: 2, values: { name: '更正姓名', studentId: '009', workGroup: '组甲' }, profile: [] };
  edit.page.saveEditor();
  assert.equal(edit.page.payload().rows[0][0], '更正姓名'); assert.equal(edit.page.payload().rows[0][1], '009');
  assert.equal(edit.page._decisions.sources['other:f1'], 8); assert.equal(edit.page._decisions.sources['001:f1'], undefined);
  edit.page.applyAction({ type: 'undo', rowNumber: 2 });
  assert.equal(edit.page.payload().rows[0][0], '测试甲'); assert.equal(edit.page.payload().rows[0][1], '001');
  console.log('PASS 分行确认和撤销互不影响，身份更正重新匹配并可恢复原表');
  edit.page._metadata = { departments: [{ name: '部门甲' }], identities: [{ name: '成员' }], workGroups: [{ name: '本部门组', department: '部门甲' }, { name: '其他组', department: '部门乙' }] };
  edit.page.data.editor = { group: true, field: 'workGroup', rowNumbers: [2, 3], values: { department: '部门甲', workGroup: '错别字' } };
  edit.page.editValue({ currentTarget: { dataset: { field: 'workGroup' } }, detail: { value: '改字' } });
  assert.equal(edit.page.data.editorOptions.length, 1);
  assert.deepEqual(Array.from(edit.page.data.editorOptions[0].options), [copy.chooseExisting, '本部门组']);
  edit.page.chooseExisting({ currentTarget: { dataset: { field: 'workGroup' } }, detail: { value: 1 } });
  edit.page._decisions.rows[3] = { values: { identity: '不改的身份' } };
  edit.page.saveEditor();
  assert.equal(edit.page._pendingActions[0].type, 'editValues');
  edit.page.confirmAction();
  assert.equal(edit.page._decisions.rows[2].values.workGroup, '本部门组');
  assert.equal(edit.page._decisions.rows[3].values.workGroup, '本部门组');
  assert.equal(edit.page._decisions.rows[3].values.identity, '不改的身份');
  console.log('PASS 统一改名仅修改对应列，已有职能组选择限定本部门且首项可选');
  const expanded = createPage(async ({ data }) => {
    assert.equal(data.issueId, 'group-issue');
    return { status: 'success', items: [{ ...dictionaryFacts(3,'测试乙'), rowNumber: 3, name: '测试乙', actions: [{ type: 'dictionary', value: 'key', rowNumbers: [3] }] }], hasMore: false };
  });
  expanded.page._previewId = 'preview'; expanded.page.data.items = [{ id: 'group-issue', rowNumbers: [2, 3] }];
  await expanded.page.expandIssue({ currentTarget: { dataset: { index: 0 } } });
  expanded.page.performRowAction({ currentTarget: { dataset: { index: 0, row: 0, action: 0 } } });
  assert.deepEqual(JSON.parse(JSON.stringify(expanded.page._pendingActions[0].rowNumbers)), [3]);
  assert(expanded.page.data.confirmAction.text.includes('测试乙'));
  console.log('PASS 展开按钮真实请求与单行按钮仅提交该行确认');
  const batch = createPage(async () => ({ status: 'success', fields: [] }), file);
  const { inner, read } = loopFixture(wxml, 'items', 'item.rowBatchOptions');
  const batchOption = { type: 'dictionary' };
  batch.page.data.items = [2, 4].map(rowNumber => ({
    id: 'group-' + rowNumber, rowBatchOptions: [batchOption], rowNumbers: [rowNumber],
    rows: [{ rowNumber, selected: true, actions: [{ type: 'dictionary', rowNumbers: [rowNumber] }] }]
  }));
  let actionRows;
  batch.page.askActions = actions => { actionRows = actions.flatMap(action => action.rowNumbers); };
  batch.page.batchIssueRows({ currentTarget: { dataset: {
    index: read(inner, 'data-index', 1, 0), type: read(inner, 'data-type', 1, 0, { batchOption })
  } } });
  assert.deepEqual(actionRows, [4], '点击第二组第一个批量操作只应确认第二组所选行');
  const scopeRows = Array.from({ length: 45 }, (_, index) => ['人员' + index, String(100 + index), '原名称']);
  let detailCalls = 0;
  const subset = createPage(async ({ name, data }) => {
    if (name === 'getHrImportMetadata') return { status: 'success', fields: [] };
    detailCalls += 1;
    const entries = scopeRows.slice(data.offset, data.offset + 40).map((row, index) => {
      const rowNumber = data.offset + index + 2;
      return { ...dictionaryFacts(rowNumber,row[0]), rowNumber, name: row[0], actions: [{ type: 'dictionary', value: 'k', rowNumbers: [rowNumber] }, { type: 'edit', rowNumber }, { type: 'exclude', rowNumbers: [rowNumber] }] };
    });
    return { status: 'success', items: entries, hasMore: data.offset + entries.length < 45 };
  }, { fileName: 'subset.xlsx', headers: ['姓名', '学号', '职能组'], rows: scopeRows });
  await subset.page.chooseFile(); subset.page._previewId = 'preview'; subset.page.preview = () => {};
  subset.page.data.items = [{ id: 'issue', issueRef: 'issue', rowNumbers: scopeRows.map((_, index) => index + 2), field: 'workGroup', after: '新名称' }];
  const indexEvent = { currentTarget: { dataset: { index: 0 } } };
  await subset.page.expandIssue(indexEvent);
  [0, 2].forEach(row => subset.page.toggleIssueRow({ currentTarget: { dataset: { index: 0, row } } }));
  subset.page.batchIssueRows({ currentTarget: { dataset: { index: 0, type: 'dictionary' } } });
  assert.deepEqual(JSON.parse(JSON.stringify(subset.page._pendingActions.map(action => action.rowNumbers))), [[2], [4]]);
  assert.equal(subset.page.data.confirmAction.totalRows, 2); assert(subset.page.data.confirmAction.scope[1].includes('人员2'));
  subset.page.cancelAction(); await subset.page.expandIssue(indexEvent); await subset.page.expandIssue(indexEvent);
  assert.equal(detailCalls, 1); assert.equal(subset.page.data.items[0].selectedRowCount, 2);
  await subset.page.expandIssue({ currentTarget: { dataset: { index: 0, more: true } } });
  assert.equal(subset.page.data.items[0].rows.length, 45); assert.equal(subset.page.data.items[0].selectedRowCount, 2);
  subset.page.toggleIssueRow({ currentTarget: { dataset: { index: 0, row: 44 } } });
  subset.page.batchIssueRows({ currentTarget: { dataset: { index: 0, type: 'edit' } } });
  subset.page.saveEditor(); assert.equal(subset.page.data.confirmAction.totalRows, 3);
  subset.page.confirmAction();
  assert.equal(subset.page._decisions.rows[46].values.workGroup, '新名称');
  assert.equal(subset.page._decisions.rows[3], undefined); assert.equal(subset.page._decisions.rows[45], undefined);
  subset.page.askActions([{ type: 'exclude', rowNumbers: scopeRows.map((_, index) => index + 2) }], copy.excludeRelated);
  assert.equal(subset.page.data.confirmAction.scope.length, 40); subset.page.moreActionScope();
  assert.equal(subset.page.data.confirmAction.scope.length, 45); assert.equal(subset.page.data.confirmAction.scopeMore, false);
  console.log('PASS 部分勾选跨分页保持，确认名单完整且批量修改不影响未选行');
  subset.page.cancelAction();
  subset.page.data.editor = { group: true, rowNumbers: [2, 4], field: 'department', fieldLabel: copy.department, values: { department: '' } };
  subset.page.saveEditor(); assert(subset.page.data.editor.error); assert.equal(subset.page._pendingActions, null);
  subset.page.data.editor = { group: true, rowNumbers: [2], field: 'workGroup', fieldLabel: copy.workGroup, values: { workGroup: '' } };
  subset.page.saveEditor(); assert.equal(subset.page._pendingActions[0].clear, true);
  subset.page.confirmAction(); assert.equal(subset.page._decisions.rows[2].policies.workGroup, 'clear');
  subset.page.askActions([{ type: 'exclude', rowNumbers: [2] }], copy.excludeRelated);
  subset.page.resetSession(); assert.equal(subset.page.data.confirmAction, null); assert.equal(subset.page._pendingScope, null);
  console.log('PASS 必填列不允许批量清空，可选列明确确认清空，角色变化清除确认名单');

  const groupRows = Array.from({ length: 85 }, (_, index) => ['同名人员', String(1000 + Math.floor(index / 2)), '组甲']);
  let groupCalls = 0; let failGroup = false;
  const whole = createPage(async ({ name, data }) => {
    if (name === 'getHrImportMetadata') return { status: 'success', fields: [] };
    groupCalls += 1;
    if (failGroup) throw new Error('测试读取失败');
    return { status: 'success', items: groupRows.slice(data.offset, data.offset + 40).map((row, offset) => ({
      ...dictionaryFacts(data.offset + offset + 2, row[0]),
      rowNumber: data.offset + offset + 2, name: row[0], actions: [{ type: 'edit', rowNumber: data.offset + offset + 2 }, { type: 'exclude', rowNumbers: [data.offset + offset + 2] }]
    })), hasMore: data.offset + 40 < groupRows.length };
  }, { fileName: 'whole.xlsx', headers: ['姓名', '学号', '职能组'], rows: groupRows });
  await whole.page.chooseFile(); whole.page._previewId = 'whole'; whole.page.preview = () => {};
  whole.page.data.items = [{ id: 'whole-issue', rowNumbers: groupRows.map((_, index) => index + 2) }];
  await whole.page.expandIssue(indexEvent);
  whole.page.toggleIssueRow({ currentTarget: { dataset: { index: 0, row: 0 } } });
  const groupEvent = mode => ({ currentTarget: { dataset: { index: 0, mode } } });
  failGroup = true; await whole.page.selectIssueRows(groupEvent('all'));
  assert.equal(whole.page.data.items[0].selectedRowCount, 1); assert.equal(whole.page._completeIssueRows.size, 0);
  failGroup = false; await whole.page.selectIssueRows(groupEvent('all'));
  assert.equal(whole.page.data.items[0].rows.length, 40); assert.equal(whole.page.data.items[0].selectedRowCount, 85);
  assert.equal(whole.page.data.items[0].selectedRowText, '已选 43 人，共 85 行');
  whole.page.batchIssueRows({ currentTarget: { dataset: { index: 0, type: 'exclude' } } });
  assert.equal(whole.page._pendingActions.length, 85); assert.equal(whole.page.data.confirmAction.totalRows, 85);
  whole.page.cancelAction();
  const beforeCache = groupCalls;
  await whole.page.expandIssue({ currentTarget: { dataset: { index: 0, more: true } } });
  assert.equal(groupCalls, beforeCache); assert(whole.page.data.items[0].rows.every(row => row.selected));
  whole.page.toggleIssueRow({ currentTarget: { dataset: { index: 0, row: 0 } } });
  await whole.page.selectIssueRows(groupEvent('invert'));
  assert.equal(whole.page.data.items[0].selectedRowText, '已选 1 人，共 1 行');
  assert.equal(whole.page.data.items[0].rows[0].selected, true);
  await whole.page.selectIssueRows(groupEvent('none'));
  assert.equal(whole.page.data.items[0].selectedRowText, '已选 0 人，共 0 行');
  await whole.page.selectIssueRows(groupEvent('invert'));
  assert.equal(whole.page.data.items[0].selectedRowCount, 85); assert.equal(groupCalls, beforeCache);
  whole.page.resetSession(); assert.equal(whole.page._completeIssueRows.size, 0);
  console.log('PASS 全组选中85行含未加载页，43人去重，反选取消缓存及失败保留原选择');

  const headings = createPage(async ({ name }) => name === 'getHrImportMetadata' ? { status: 'success', fields: [] } : {
    status: 'success', total: 1, hasMore: false, items: [{ ...dictionaryFacts(2,'第一个人'), id: 'group', name: '第一个人', category: 'dictionary', categoryTitle: 'untrusted title', fieldLabel: copy.workGroup,
      rowNumbers: [2, 3, 4], message: '具体问题', actions: [] }]
  }, { fileName: 'headings.xlsx', headers: ['姓名', '学号'], rows: [['第一个人', '001'], ['第一个人', '001'], ['第二个人', '002']] });
  await headings.page.chooseFile(); headings.page._previewId = 'headings'; await headings.page.loadItems(false);
  assert.equal(headings.page.data.items[0].cardTitle, '职能组未登记');
  assert.equal(headings.page.data.items[0].scopeText, '涉及 2 人，共 3 行');
  assert(!headings.page.data.items[0].cardTitle.includes('第一个人'));
  console.log('PASS 多人问题按字段和问题命名，人数行数准确，不用首人姓名冒充组标题');

  let releasePreview; let releaseItems;
  const waiting = createPage(async ({ name }) => {
    if (name === 'getHrImportMetadata') return { status: 'success', fields: [] };
    if (name === 'previewHrTableImport') return new Promise(resolve => { releasePreview = resolve; });
    return new Promise(resolve => { releaseItems = resolve; });
  }, file);
  await waiting.page.chooseFile();
  const changes = []; const update = waiting.page.setData;
  waiting.page.setData = (patch, done) => { changes.push(patch); update(patch, done); };
  const checking = waiting.page.preview();
  assert.equal(waiting.page.data.busy, true); assert.equal(waiting.page.data.busyText, copy.checking);
  await Promise.resolve(); await Promise.resolve();
  releasePreview({ status: 'success', previewId: 'waiting', categories: [], summary: { canExecute: true, problemCount: 0, problemRowCount: 0, resolvedCount: 0 } });
  for (let i = 0; i < 6; i++) await Promise.resolve();
  assert.equal(waiting.page.data.busy, true); assert.equal(waiting.page.data.busyText, copy.loading);
  assert(!changes.some(patch => patch.busy === false), '检查与列表回读之间不得提前关闭加载');
  releaseItems({ status: 'success', items: [], total: 0, hasMore: false }); await checking;
  assert.equal(waiting.page.data.busy, false);
  waiting.page._pendingActions = [{ type: 'exclude', rowNumbers: [2] }];
  const processing = waiting.page.confirmAction(); assert.equal(waiting.page.data.busy, true); assert.equal(waiting.page.data.busyText, copy.processing);
  await Promise.resolve(); await Promise.resolve();
  releasePreview({ status: 'invalid_import', message: '测试检查失败' }); await processing;
  assert.equal(waiting.page.data.busy, false); assert.equal(waiting.page.data.error, copy.errorDetails);
  const hidden = waiting.page.preview(); waiting.page.onHide(); await hidden;
  assert.equal(waiting.page.data.busy, false); assert.equal(waiting.page.data.metadataLoading, false);
  assert(wxml.includes('<app-toast loading="{{busy || metadataLoading}}"'));
  console.log('PASS 检查立即反馈、单人处理提示、列表回读不断档及失败离页清理');

  let submissions = 0;
  const requests = [];
  const retry = createPage(async ({ name, data }) => {
    if (name === 'getHrImportResult') return { status: 'import_not_found', message: copy.notFound };
    if (name === 'importHrTable') { requests.push(data.requestId); submissions += 1; if (submissions === 1) throw new Error('timeout'); }
    return { status: 'success' };
  });
  retry.page._previewId = 'preview'; retry.page.data.canExecute = true;
  await retry.page.execute(); assert.equal(retry.page.data.completed, false); assert(retry.page.data.requestId);
  await retry.page.execute(); assert.equal(requests[0], requests[1]); assert.equal(retry.page.data.completed, true);
  console.log('PASS 超时保留原请求，重试不产生新批次');
  const naturePage = createPage(async () => ({ status: 'success', fields: [],
    natures: [{ id: 'staff', name: '本会岗位' }, { id: 'college', name: '院会岗位' }] }), file);
  await naturePage.page.loadMetadata(); await naturePage.page.chooseFile();
  naturePage.page.onNatureChange({ detail: { value: 2 } });
  assert.equal(naturePage.page.payload().defaultNature, 'college');
  assert.equal(naturePage.page.data.natureOptions[0], copy.chooseNature);
  assert.equal(naturePage.page.data.rowNatureOptions[0], copy.choose);
  assert.ok(wxml.includes('range="{{rowNatureOptions}}" value="{{editor.natureIndex}}"'));
  assert.ok(wxml.includes('{{rowNatureOptions[editor.natureIndex]}}'));
  assert.equal(naturePage.page.data.natureOptions[2], '院会岗位');
  await naturePage.page.loadMetadata();
  assert.equal(naturePage.page.payload().defaultNature, 'college');
  naturePage.page.data.editor = { values: {} };
  naturePage.page.editNature({ detail: { value: 2 } });
  assert.equal(naturePage.page.data.editor.values.nature, 'college');
  naturePage.page.resetSession();
  assert.equal(naturePage.page.data.natureValues.length, 1);
  assert.deepEqual(Array.from(naturePage.page.data.rowNatureOptions), [copy.choose]);
  console.log('PASS 组织岗位性质用于默认值及逐行修改，刷新保留选择、角色重置清理选项');
  {
    const row = { rowNumber: 7, name: '示例', candidates: [
      { assignmentId: 'a', assignmentNature: 'office' }, { assignmentId: 'b', assignmentNature: 'team' },
      { assignmentId: 'c', assignmentNature: 'retired' }, { assignmentId: 'd', assignmentNature: '' },
      { assignmentId: 'e', assignmentNature: 'team', assignmentNatureName: '已核定' }
    ], decision: { assignmentIds: ['a'] } };
    const metadata = { status: 'success', fields: [], natures: [{ id: 'team', name: '兼职' }, { id: 'office', name: '专职' }] };
    const { page } = createPage(async ({ name }) => name === 'getHrImportMetadata' ? metadata : { status: 'success', row }, file);
    await page.loadMetadata();
    await page.openRow(7, 'select');
    assert.deepEqual(Array.from(page.data.pickerOptions, item => item.assignmentNatureLabel), ['专职', '兼职', '', '', '已核定']);
    assert.deepEqual(Array.from(page.data.pickerValue), ['a']);
    assert.equal(row.candidates[0].assignmentNatureLabel, undefined);
    page.preview = () => {};
    page.confirmPicker({ detail: { keys: ['b'] } });
    assert.deepEqual(JSON.parse(JSON.stringify(page._decisions.rows[7])), { mode: 'update', assignmentIds: ['b'] });
    page.resetSession();
    await page.openRow(7, 'select');
    assert.equal(page.data.pickerOptions[0].assignmentNatureLabel, '');
  }
  {
    const row = { rowNumber: 7, name: '示例', values: { department: '甲部', workGroup: '原表文字' }, candidates: [], decision: {} };
    const sample = { fileName: 'test.xlsx', headers: [copy.department, copy.workGroup], rows: [['甲部', '原表文字']], rowNumbers: [7] };
    const metadata = { status: 'success', fields: [], departments: [{ name: '甲部' }, { name: '乙部' }],
      workGroups: ['甲部', '乙部'].flatMap(department => ['同名组', department + '专属组'].map(name => ({ name, department }))) };
    const { page } = createPage(async ({ name }) => name === 'getHrImportMetadata' ? metadata : { status: 'success', row }, sample);
    await page.loadMetadata();
    await page.chooseFile();
    const previewed = [];
    page.preview = async () => { previewed.push(JSON.parse(JSON.stringify(page.payload().decisions.rows[7]))); };
    const event = (field, value) => ({ currentTarget: { dataset: { field } }, detail: { value } });
    const choose = (field, index) => page.chooseExisting(event(field, String(index)));
    const groups = () => page.data.editorOptions.find(item => item.key === 'workGroup');
    await page.openRow(7, 'edit');
    assert.deepEqual(Array.from(page.data.editorOptions, item => item.hasChoices), [true, false, true]);
    assert.equal(page.editorOptions({ department: '未建组' }).find(item => item.key === 'workGroup').hasChoices, false);
    choose('workGroup', 1);
    choose('department', 2);
    assert.deepEqual(Array.from(groups().options), [copy.chooseExisting, '同名组', '乙部专属组']);
    assert.equal(page.data.editor.groupWarning, '');
    assert.equal(groups().selectedIndex, 0);
    assert.ok(page.data.editor.workGroupMismatch);
    assert.equal(page.data.editor.values.workGroup, '同名组');
    page.saveEditor();
    assert.equal(previewed.length, 0);
    choose('workGroup', 1);
    await page.saveEditor();
    assert.equal(previewed[0].values.department, '乙部');
    assert.equal(previewed[0].values.workGroup, '同名组');
    await page.openRow(7, 'edit');
    choose('workGroup', 2);
    choose('department', 2);
    assert.ok(page.data.editor.workGroupMismatch);
    choose('department', 1);
    assert.ok(!page.data.editor.workGroupMismatch);
    assert.equal(groups().selectedIndex, 2);
    choose('department', 2);
    page.clearValue(event('workGroup'));
    await page.saveEditor();
    assert.equal(previewed[1].policies.workGroup, 'clear');
    await page.openRow(7, 'edit');
    choose('department', 2);
    assert.equal(page.data.editor.values.workGroup, '原表文字');
    assert.ok(!page.data.editor.workGroupMismatch);
    page.editValue(event('workGroup', '手填新组'));
    choose('department', 1);
    await page.saveEditor();
    assert.equal(previewed[2].values.workGroup, '手填新组');
    assert.ok(!previewed[2].policies.workGroup);
    await page.openRow(7, 'edit');
    choose('workGroup', 1);
    page.clearValue(event('workGroup'));
    assert.equal(groups().inputValue, '');
    assert.equal(page.data.editor.values.workGroup, '同名组');
    assert.equal(groups().selectedIndex, 0);
    choose('department', 2);
    assert.equal(groups().inputValue, '');
    assert.equal(groups().selectedIndex, 0);
    assert.equal(page.data.editor.clearNotice, copy.clear + ' ' + copy.workGroup);
    page.closeEditor();
    assert.deepEqual(JSON.parse(JSON.stringify(page.payload().decisions.rows[7])), previewed[2]);
    await page.openRow(7, 'edit');
    assert.equal(page.data.editor.values.workGroup, '原表文字');
    page.clearValue(event('workGroup'));
    choose('workGroup', 2);
    assert.equal(page.data.editor.clearNotice, '');
    await page.saveEditor();
    assert.equal(previewed[3].values.workGroup, '甲部专属组');
    assert.ok(!previewed[3].policies.workGroup);
    const names = wxml.indexOf('wx:for="{{editorOptions}}" wx:key="key"');
    const profile = wxml.indexOf('wx:for="{{editor.profile}}"');
    assert.ok(names >= 0 && profile > names);
    assert.equal(wxml.split('bindchange="chooseExisting"').length, 2);
    const fields = wxml.slice(names, profile);
    assert.ok(fields.includes('value="{{item.inputValue}}" data-field="{{item.key}}" bindinput="editValue"'));
    assert.ok(fields.includes('wx:if="{{item.hasChoices}}" range="{{item.options}}"'));
    assert.ok(fields.includes('data-field="{{item.key}}" bindchange="chooseExisting"'));
    assert.ok(wxml.includes('{{copy.wrongGroup}}') && wxml.includes('busy || editor.workGroupMismatch'));
    const style = fs.readFileSync(path.join(__dirname, '../../miniprogram/subpackages/scoring/pages/hrImport/hrImport.wxss'), 'utf8');
    assert.match(style, /\.import-field \.import-label,\s*\.import-field \.picker-display\s*\{[^}]*overflow-wrap:\s*anywhere;/);
    console.log('PASS 逐行选组后切换部门须核对同名组，原表和手填新名称保留');
  }
  {
    const row = { rowNumber: 7, name: '示例', values: { department: '甲部', nature: 'a' }, decision: {}, candidates: [] };
    const sample = { headers: [copy.department, copy.workGroup], rows: [['甲部', '']], rowNumbers: [7], fileName: 'test.xlsx' };
    const a = { id: 'a', name: '常设' }, b = { id: 'b', name: '临时' };
    const group = { id: 'g', name: '同名组', department: '甲部' };
    const metadata = { status: 'success', fields: [], natures: [a, b], workGroups: [group] };
    const { page } = createPage(async ({ name }) => name === 'getHrImportMetadata' ? metadata : { status: 'success', row }, sample);
    await page.loadMetadata();
    await page.chooseFile();
    const previews = [];
    page.preview = async () => previews.push(page.payload().decisions.rows[7].values);
    const choice = (field, value) => ({ currentTarget: { dataset: { field, dictionaryVersion: page.data.dictionaryVersion, department: '甲部' } }, detail: { value } });
    const reopen = async () => { page.onHide(); page.onShow(); await new Promise(resolve => setImmediate(resolve)); };
    const groups = () => page.data.editorOptions.find(item => item.key === 'workGroup');
    await page.openRow(7, 'edit');
    const previous = choice('workGroup', 1);
    page.chooseExisting(previous);
    metadata.natures = [b, a];
    metadata.workGroups = [{ ...group, department: '乙部' }, { ...group, id: 'g2' }];
    await reopen();
    assert.equal(page.data.natureOptions[page.data.editor.natureIndex], a.name);
    assert.equal(page.data.editor.values.nature, a.id);
    assert.equal(groups().selectedIndex, 0);
    page.chooseExisting(previous);
    page.editNature(previous);
    assert.equal(page.data.editor.values.nature, a.id);
    assert.ok(page.data.editor.workGroupMismatch);
    assert.equal(page.data.editor.groupWarning, feedback.referenceChanged);
    assert.ok(wxml.includes("item.key === 'workGroup' && editor.groupWarning"));
    assert.ok(wxml.includes('editor.workGroupMismatch && !editor.groupWarning'));
    page.saveEditor();
    assert.equal(previews.length, 0);
    page.clearValue(choice('workGroup'));
    assert.equal(page.data.editor.groupWarning, '');
    assert.equal(page.data.editor.workGroupMismatch, false);
    assert.equal(groups().inputValue, '');
    page.closeEditor();
    await page.openRow(7, 'edit');
    assert.equal(page.data.editor.workGroupCleared, false);
    page.chooseExisting(choice('workGroup', 1));
    metadata.workGroups = [{ ...group, id: 'g3' }];
    await reopen();
    assert.equal(page.data.editor.groupWarning, feedback.referenceChanged);
    page.chooseExisting(choice('workGroup', 1));
    assert.equal(page.data.editor.workGroupMismatch, false);
    assert.equal(page.data.editor.groupWarning, '');
    metadata.natures = [b];
    await reopen();
    assert.ok(page.data.editor.natureError.includes(a.name));
    assert.equal(page.data.rowNatureOptions[page.data.editor.natureIndex], copy.choose);
    page.saveEditor();
    assert.equal(previews.length, 0);
    metadata.natures = [b, { ...a, id: 'new' }];
    await reopen();
    assert.equal(page.data.editor.natureError, feedback.referenceChanged);
    page.editNature(choice('nature', 2));
    assert.equal(page.data.rowNatureOptions[page.data.editor.natureIndex], a.name);
    await page.saveEditor();
    assert.equal(previews[0].nature, 'new');
    assert.equal(previews[0].workGroup, group.name);
    page.data.items = [{ id: 'group', field: 'workGroup', scopeDepartment: '甲部', after: '', rows: [{ selected: true, rowNumber: 7 }] }];
    page.batchIssueRows({ currentTarget: { dataset: { index: 0, type: 'edit' } } });
    page.chooseExisting(choice('workGroup', 1));
    metadata.workGroups = [];
    await reopen();
    assert.ok(page.data.editor.groupWarning);
    assert.equal(groups().hasChoices, false);
    page.editValue(choice('workGroup', '手填新组'));
    assert.equal(page.data.editor.workGroupMismatch, false);
    assert.equal(groups().inputValue, '手填新组');
    console.log('PASS 导入纠错重开按标识保留性质与选组，失效需重选，批量仍能手填新名称');
  }
  console.log('HR import page runtime tests passed without browser or Node binary globals');
}
if (require.main === module) main().catch(error => { console.error(error); process.exitCode = 1; });
module.exports = { createPage };
