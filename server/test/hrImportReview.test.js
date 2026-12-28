'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createPage } = require('./hrImportPage.test');
const { buildPlan, assignmentVersion } = require('../src/core/services/hrImportPlan');
const copy = require('../src/locales/zh-CN/hrImport');
const { loopFixture } = require('../../scripts/lib/wxmlLoopFixture');
const event = (dataset, value) => ({ currentTarget: { dataset }, detail: { value } });
const at = event({ index: 0 });

function fixture(studentId = 'test01') {
  const assignment = { id: 'a1', nature: 'staff', department: '甲部', identity: '成员', workGroup: '原组', status: 'active' };
  const member = { name: '示例成员', personId: 'p1', studentId, membershipId: 'm1', personStatus: 'active',
    status: 'active', assignments: [assignment], profile: { f: '原资料' } };
  const context = {
    members: [member], departments: [{ name: '甲部' }, { name: '乙部' }], identities: [{ name: '成员' }],
    fields: [{ id: 'f', type: 'text', label: '补充字段' }], permissions: [],
    workGroups: ['甲部', '乙部'].flatMap(department => ['原组', '同名组', department + '独有'].map(name => ({ name, department })))
  };
  const file = { fileName: 'fixture.xlsx', rowNumbers: [7],
    headers: [copy.name, copy.studentId, copy.assignmentId, copy.assignmentVersion, copy.workGroup, '补充字段'],
    rows: [[member.name, studentId, assignment.id, assignmentVersion(member, assignment), '同名组', '新资料']] };
  const { page } = createPage(async ({ name }) => {
    if (name === 'getHrImportMetadata') return { status: 'success', ...context };
    assert.equal(name, 'getHrImportPreview');
    const row = buildPlan(page.payload(), context).rows[0];
    return { status: 'success', row: { ...row, candidates: [{ assignmentId: 'a1', departmentName: '甲部' }] } };
  }, file);
  page.preview = () => buildPlan(page.payload(), context);
  return page;
}

test('逐行编辑保留规范化前的学号、任职标识、原版本和未修改列的决定', async () => {
  const page = fixture('AbC01');
  await page.chooseFile();
  page.applyAction({ type: 'policy', rowNumber: 7, field: 'a1:workGroup', value: 'replace' });
  const original = page.payload().rows[0].slice();
  await page.openRow(7, 'edit');
  page.editProfile(event({ index: 0 }, '修正资料'));
  const plan = page.saveEditor();
  assert.deepEqual(page.payload().rows[0], original);
  assert.equal(plan.assignments[0].targetId, 'a1');
  assert.equal(plan.assignments[0].next.workGroup, '同名组');
  assert.equal(plan.input.decisions.rows[7].profileValues.f, '修正资料');
});

test('单行明确清空覆盖旧岗位决定，重填后两个字段重新核对，取消不更改已保存决定', async () => {
  const page = fixture();
  await page.chooseFile();
  page.applyAction({ type: 'policy', rowNumber: 7, field: 'a1:workGroup', value: 'replace' });
  await page.openRow(7, 'edit');
  page.clearValue(event({ field: 'workGroup' }));
  page.clearValue(event({ field: 'f' }));
  const cleared = page.saveEditor();
  assert.equal(cleared.assignments[0].next.workGroup, '');
  assert.equal(cleared.people[0].profile.f, '');
  await page.openRow(7, 'edit');
  page.editProfile(event({ index: 0 }, '未保存'));
  page.closeEditor();
  assert.equal(page.payload().decisions.rows[7].policies.f, 'clear');
  await page.openRow(7, 'edit');
  page.editProfile(event({ index: 0 }, '重新填写'));
  page.editValue(event({ field: 'workGroup' }, '甲部独有'));
  const revised = page.saveEditor();
  assert.deepEqual(revised.input.decisions.rows[7].policies, {});
  assert.equal(revised.summary.problemCount, 2);
  assert.equal(revised.summary.canExecute, false);
});

test('明确清空隐藏已有组，撤销该字段后恢复原导入名称和选项位置', async () => {
  const page = fixture();
  await page.chooseFile();
  const group = () => page.data.editorOptions.find(item => item.key === 'workGroup');
  await page.openRow(7, 'edit');
  page.clearValue(event({ field: 'workGroup' }));
  const cleared = page.saveEditor();
  assert.equal(cleared.assignments[0].next.workGroup, '');
  assert.equal(cleared.input.decisions.rows[7].policies.workGroup, 'clear');
  assert.equal(cleared.input.decisions.rows[7].values.workGroup, '同名组');
  const undo = cleared.issues.find(issue => issue.operation === 'clear' && issue.field === 'workGroup').actions[0];
  assert.equal(undo.policyKey, 'a1:workGroup');
  await page.openRow(7, 'edit');
  assert.equal(group().inputValue, '');
  assert.equal(group().selectedIndex, 0);
  page.closeEditor();
  page.applyAction(undo);
  const restored = page.preview();
  assert.ok(!restored.input.decisions.rows[7].policies.workGroup);
  assert.ok(restored.issues.some(issue => issue.field === 'workGroup' && issue.after === '同名组' && issue.blocking));
  await page.openRow(7, 'edit');
  assert.equal(group().inputValue, '同名组');
  assert.equal(group().selectedIndex, 2);
});

test('反复输入只取消对应字段的清空提示，关闭编辑后迟到的输入无效', async () => {
  const page = fixture();
  await page.chooseFile();
  await page.openRow(7, 'edit');
  page.clearValue(event({ field: 'workGroup' }));
  page.clearValue(event({ field: 'f' }));
  assert.ok(page.data.editor.clearNotice.includes(copy.workGroup));
  page.editProfile(event({ index: 0 }, '重新填写'));
  assert.equal(page.data.editor.clearNotice, copy.clear + ' ' + copy.workGroup);
  page.editValue(event({ field: 'workGroup' }, '同名组'));
  assert.equal(page.data.editor.clearNotice, '');
  page.closeEditor();
  page.editValue(event({ field: 'workGroup' }, '延迟回调'));
  page.editProfile(event({ index: 0 }, '延迟回调'));
  assert.equal(page.data.editor, null);
});

test('批量编辑不会用姓名预填部门，空白部门不能进入确认', async () => {
  const page = fixture();
  await page.chooseFile();
  page.data.items = [{ id: 'name-difference', field: 'name', after: '示例成员', rows: [{ selected: true, rowNumber: 7 }] }];
  page.batchIssueRows(event({ index: 0, type: 'edit' }));
  assert.equal(page.data.editor.field, 'department');
  assert.equal(page.data.editor.values.department, '');
  page.saveEditor();
  assert.ok(page.data.editor.error);
  assert.equal(page.data.confirmAction, null);
});

test('批量编辑切列和页面隐藏保留草稿，选组限于原部门，确认仅写当前列', async () => {
  const page = fixture();
  await page.chooseFile();
  page.data.items = [{ id: 'group', field: 'workGroup', scopeDepartment: '甲部', after: '同名组', rows: [{ selected: true, rowNumber: 7 }] }];
  page.batchIssueRows(event({ index: 0, type: 'edit' }));
  page.editValue(event({ field: 'workGroup' }, '甲部独有'));
  page.changeBatchField(event({}, 0));
  page.editValue(event({ field: 'department' }, '乙部'));
  page.onHide();
  page.onShow();
  await new Promise(resolve => setImmediate(resolve));
  page.changeBatchField(event({}, 2));
  assert.equal(page.data.editor.values.workGroup, '甲部独有');
  assert.deepEqual(Array.from(page.data.editorOptions[0].options), [copy.chooseExisting, '原组', '同名组', '甲部独有']);
  page.saveEditor();
  const plan = page.confirmAction();
  assert.deepEqual(plan.input.decisions.rows[7].values, { workGroup: '甲部独有' });
});

test('按人员、变更和排除列表逐行操作跨页可用，旧问题仍须重新检查', async () => {
  for (const view of ['rows', 'changes', 'excluded', 'open']) {
    const rowNumbers = Array.from({ length: 42 }, (_, i) => i + 2);
    const { page } = createPage(async ({ data }) => ({ status: 'success', hasMore: data.offset === 0,
      items: rowNumbers.slice(data.offset, data.offset + 40).map(rowNumber => ({
        rowNumber, name: '示例成员', content: 'raw', actions: view === 'excluded' ? [{ type: 'undo', rowNumber }]
          : [{ type: 'edit', rowNumber }, { type: 'exclude', rowNumbers: [rowNumber] }]
      })) }));
    page._previewId = 'test';
    page.data.view = view;
    page.data.items = [{ id: 'test', issueRef: view === 'open' ? 'test' : '', category: view === 'open' ? 'invalid' : '', rowNumbers }];
    await page.expandIssue(at);
    await page.selectIssueRows(event({ index: 0, mode: 'all' }));
    await page.expandIssue(event({ index: 0, more: true }));
    const item = page.data.items[0];
    assert.equal(item.rows.length, 42);
    assert.ok(item.rows.every(row => row.selected));
    const expected = view === 'open' ? ['refresh'] : view === 'excluded' ? ['undo'] : ['edit', 'exclude'];
    for (const row of item.rows) {
      assert.deepEqual(Array.from(row.actions, action => action.type), expected);
      assert.notEqual(row.content, 'raw');
    }
    if (view !== 'open') {
      page.batchIssueRows(event({ index: 0, type: view === 'excluded' ? 'undo' : 'exclude' }));
      assert.equal(page.data.confirmAction.totalRows, 42);
      page.cancelAction();
      page.toggleIssueRow(event({ index: 0, row: 41 }));
      assert.equal(item.selectedRowCount, 41);
      assert.equal(item.rows[41].selected, false);
    }
  }
});

test('切换到已处理显示已处理数，返回后显示待处理数', async () => {
  const { page } = createPage(async () => ({ status: 'success', items: [], total: 0, hasMore: false }));
  page._previewId = 'test';
  page.data.categories = [{ key: 'value_conflict', count: 1, resolved: 3, summaryText: copy.categoryCount.replace('{0}', '1') }];
  page.changeView(event({ key: 'resolved' }));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(page.data.categories[0].summaryText, copy.categoryCount.replace('{0}', '3'));
  page.changeView(event({ key: 'open' }));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(page.data.categories[0].summaryText, copy.categoryCount.replace('{0}', '1'));
});

test('按人员查看时点击其他问题会切换到待处理分类', async () => {
  const { page } = createPage(async () => ({ status: 'success', items: [], total: 0, hasMore: false }));
  const wxml = fs.readFileSync(path.join(__dirname, '../../miniprogram/subpackages/scoring/pages/hrImport/hrImport.wxml'), 'utf8');
  const { read, inner } = loopFixture(wxml, 'items', 'item.otherCategories');
  page._previewId = 'test';
  page.data.view = 'rows';
  page.changeCategory(event({ key: 'value_conflict', view: inner.includes('data-view=') ? read(inner, 'data-view', 0, 0) : '' }));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(page.data.view, 'open');
  assert.equal(page.data.category, 'value_conflict');
});

test('人数统计与服务端一样按 Unicode 码点判断 32 字上限', async () => {
  const id = 'X' + '𠮷'.repeat(31);
  const { page } = createPage(async () => ({ status: 'success', fields: [] }), {
    fileName: 'unicode.xlsx', headers: [copy.name, copy.studentId], rows: [['A', id], ['A', id.toLowerCase()], ['B', id + '1'], ['B', id + '1']]
  });
  await page.chooseFile();
  const keys = page.importPersonKeys();
  assert.equal(keys.get(2), keys.get(3));
  assert.notEqual(keys.get(4), keys.get(5));
});
