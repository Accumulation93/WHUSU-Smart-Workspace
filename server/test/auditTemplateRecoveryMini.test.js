'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const { createRequire } = require('node:module');

const file = path.resolve(__dirname, '../../miniprogram/subpackages/audit/pages/submissionDetail/submissionDetail.js');
const local = createRequire(file);
const tick = () => new Promise(resolve => setImmediate(resolve));
const tap = dataset => ({ currentTarget: { dataset } });
const list = 'listAvailableFlowTemplates';
const preview = 'previewTemplateSteps';
const catalog = { status: 'success', templates: [{ id: 'A', stepCount: 1 }, { id: 'B', stepCount: 1 }] };
const steps = name => ({ status: 'success', steps: [
  { stepIndex: 1, name, actionType: 'pass', allowApproverDesignation: true }
] });

function mount(approvers = []) {
  const session = { role: 'user', token: 'current', contextId: 'c1', orgId: 'org', version: 1 };
  const scope = { exports: {} };
  vm.runInNewContext(fs.readFileSync(local.resolve('../../../../utils/orgSession'), 'utf8'), {
    module: scope, require() { return {}; }, getApp: () => ({ globalData: { __authSessionSnapshot: session } })
  });
  const selection = { contextId: 'c1', organizationId: 'org' };
  const calls = [], notices = [], reads = [];
  let page;
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), {
    Page(value) { page = value; },
    wx: { navigateBack() { calls.push('back'); } },
    require(id) {
      if (id.endsWith('/orgSession')) return scope.exports;
      if (id.endsWith('/authContext')) return {
        getSelection: () => selection, getRuntimeProfile: () => null,
        getWorkContexts: () => [{ ...selection, assignmentId: 'a1' }]
      };
      if (id.endsWith('/api')) return {
        getErrorText: local(id).getErrorText, showShortToast: value => notices.push(value),
        async callFunction({ name, data }) {
          calls.push(name);
          if (name === 'listEligibleApprovers') return { status: 'success', approvers };
          if (name !== list && name !== preview) return { status: 'success' };
          return new Promise((resolve, reject) => reads.push({ name, data, resolve, reject }));
        }
      };
      return local(id);
    }
  }, { filename: file });
  Object.assign(page, {
    bindDialogKeyboard() {}, unbindDialogKeyboard() {}, releaseDialogScrollLock() {}, applyNavigationBarMetrics() {},
    setData(delta, done) { Object.assign(this.data, delta); if (done) done(); }
  });
  page.onLoad({ action: 'create' });
  page.onShow();
  return { session, page, calls, notices, reads };
}

test('审核指定同一人的不同工作角色时，选择器按性质筛选，确认保留名称，提交只带人员和角色编号', async () => {
  const { page, reads } = mount([{ id: 'person', name: 'Pat', eligibleAssignments: [
    { assignmentId: 'full', assignmentNature: 'A', assignmentNatureLabel: '专职', department: '办公室' },
    { assignmentId: 'part', assignmentNature: 'B', assignmentNatureLabel: '兼职', department: '办公室' }
  ] }]);
  reads[0].resolve(catalog);
  await tick();
  page.onTemplateSelect(tap({ id: 'A' }));
  reads[1].resolve(steps('Review'));
  await tick();
  await page.openTemplateStepPersonPicker(tap({ stepIndex: 1 }));
  const picker = require('../../miniprogram/components/personnel-picker/personnelPickerModel');
  const options = picker.normalizeOptions(page.data.personPickerEligibleList, 'assignment');
  const filtered = picker.filterOptions(options, { nature: '兼职' });
  assert.deepEqual(filtered.map(item => item.assignmentId), ['part']);
  page.confirmSharedPersonPicker({ detail: { keys: ['part'], items: filtered } });
  const selected = page.data.templatePreviewSteps[0].selection.assignmentViews[0];
  assert.deepEqual(Array.from(selected.roleTags, tag => tag.text), ['兼职', '办公室']);
  const payload = page.templateOverridesForWrite(page.data.templateStepOverrides);
  assert.deepEqual(JSON.parse(JSON.stringify(payload)), [{ stepIndex: 1, personHrIds: ['person'], assignmentIds: ['part'] }]);
});

test('新建申请后台错过模板，回前台只补读一次。预览仍在请求时不用补读，选人和草稿保留', async () => {
  const { page, calls, reads, notices } = mount();
  await tick();
  page.onTitleInput({ detail: { value: 'Draft' } });
  page.onDescInput({ detail: { value: 'Memo' } });
  page.onHide();
  reads[0].resolve(catalog);
  await tick();
  assert.equal(page.data.flowTemplates.length, 0);
  page.onShow();
  page.onHide();
  page.onShow();
  assert.deepEqual(reads.map(r => r.name), [list, list]);
  reads[1].resolve(catalog);
  await tick();
  assert.equal(page.data.flowTemplates.length, 2);
  page.onTemplateSelect(tap({ id: 'A' }));
  page.onHide();
  page.onShow();
  reads[2].resolve(steps('Review'));
  await tick();
  page.data.templateOverrideStepIndex = 1;
  page.data.personPickerSelectedList = [{ id: 'p', name: 'Pat', assignmentId: 'role' }];
  page.confirmTemplateStepPersonPicker();
  page.onHide();
  page.onShow();
  for (const mode of ['ad_hoc', 'template']) page.onCreateModeChange(tap({ mode }));
  await tick();
  assert.equal(page.data.createTitle, 'Draft');
  assert.equal(page.data.createDesc, 'Memo');
  assert.equal(page.data.templatePreviewSteps[0].selection.assignmentViews[0].assignmentId, 'role');
  assert.deepEqual(calls, [list, 'listDepartments', 'listIdentities', 'listWorkGroups', list, preview]);
  assert.deepEqual(notices, []);
});

test('后台预览完成后只恢复当前模板，旧模板迟到不覆盖，当前步骤仍可指定审核人', async () => {
  const { page, reads, notices } = mount();
  reads[0].resolve(catalog);
  await tick();
  page.onTemplateSelect(tap({ id: 'A' }));
  page.onTemplateSelect(tap({ id: 'B' }));
  page.onHide();
  reads[2].resolve(steps('B'));
  reads[1].resolve(steps('A'));
  await tick();
  assert.equal(page.data.templatePreviewSteps.length, 0);
  page.onShow();
  assert.equal(reads[3].data.templateId, 'B');
  reads[3].resolve(steps('B'));
  await tick();
  assert.equal(page.data.templatePreviewSteps[0].name, 'B');
  assert.equal(page.data.templateStepOverrides[0].stepIndex, 1);
  assert.deepEqual(notices, []);
});

test('模板清单失败后点模板模式手动重试，连点不重复请求。恢复中选新模板后舍弃旧结果', async () => {
  const { page, reads, notices } = mount();
  reads[0].reject(new Error('offline'));
  await tick();
  assert.equal(notices.length, 1);
  page.onCreateModeChange(tap({ mode: 'template' }));
  page.onCreateModeChange(tap({ mode: 'template' }));
  assert.equal(reads.length, 2);
  reads[1].resolve(catalog);
  await tick();
  page.onTemplateSelect(tap({ id: 'A' }));
  page.onHide();
  reads[2].resolve(steps('A'));
  await tick();
  page.onShow();
  assert.equal(reads[3].data.templateId, 'A');
  page.onTemplateSelect(tap({ id: 'B' }));
  reads[4].resolve(steps('B'));
  await tick();
  reads[3].resolve(steps('A'));
  await tick();
  assert.equal(page.data.selectedTemplateId, 'B');
  assert.equal(page.data.templatePreviewSteps[0].name, 'B');
  assert.equal(notices.length, 1);
});

test('返回时已切换自定义流程，等用户切回模板再恢复。补读失败给出提示，再点模板可以重试', async () => {
  const { page, reads, notices } = mount();
  reads[0].resolve(catalog);
  await tick();
  page.onTemplateSelect(tap({ id: 'A' }));
  page.onCreateModeChange(tap({ mode: 'ad_hoc' }));
  page.onHide();
  reads[1].reject(new Error('offline'));
  await tick();
  page.onShow();
  assert.equal(reads.length, 2);
  assert.deepEqual(notices, []);
  page.onCreateModeChange(tap({ mode: 'template' }));
  reads[2].resolve({ status: 'error' });
  await tick();
  assert.equal(notices.length, 1);
  page.onHide();
  page.onShow();
  assert.equal(reads.length, 3);
  page.onCreateModeChange(tap({ mode: 'template' }));
  reads[3].resolve(steps('Review'));
  await tick();
  assert.equal(page.data.templatePreviewSteps[0].name, 'Review');
});

test('修改申请后台预览失败，保留已指定的审核人和修改内容，取消修改后忽略迟到结果', async () => {
  const { page, reads, notices } = mount();
  reads[0].resolve(catalog);
  await tick();
  Object.assign(page.data, {
    action: 'view', canUpdateSubmission: true, allDepartments: [{}],
    submission: { status: 'withdrawn', type: 'template', templateId: 'A' },
    steps: [{ sortOrder: 1, allowApproverDesignation: true,
      stepConditionsJson: JSON.stringify([{ designationOverride: true, assignmentIds: 'role', personHrIds: 'p' }]) }]
  });
  page.enterEditMode();
  page.onEditTitleInput({ detail: { value: 'Revised' } });
  page.onHide();
  reads[1].reject(new Error('offline'));
  await tick();
  page.onShow();
  reads[2].resolve(steps('Review'));
  await tick();
  assert.equal(page.data.editTitle, 'Revised');
  assert.equal(page.data.templateStepOverrides[0].assignmentIds[0], 'role');
  assert.equal(page.data.templatePreviewSteps[0].name, 'Review');
  page.onEditTypeChange(tap({ type: 'template' }));
  page.cancelEdit();
  page.onHide();
  reads[3].resolve(steps('Cancelled'));
  await tick();
  page.onShow();
  assert.equal(page.data.templatePreviewSteps.length, 0);
  assert.equal(reads.length, 4);
  assert.deepEqual(notices, []);
});

test('换工作角色或离页后不恢复原请求，模板目录确实为空时不反复加载', async () => {
  for (const action of ['switch', 'leave', 'empty']) {
    const { page, reads, session, calls } = mount();
    await tick();
    if (action !== 'empty') page.onHide();
    if (action === 'leave') page.onUnload();
    reads[0].resolve(action === 'empty' ? { status: 'success', templates: [] } : catalog);
    await tick();
    if (action === 'switch') session.contextId = 'c2';
    if (action === 'empty') page.onHide();
    if (action !== 'leave') page.onShow();
    if (action === 'switch') assert.equal(calls.at(-1), 'back');
    if (action === 'empty') page.onCreateModeChange(tap({ mode: 'template' }));
    assert.equal(reads.length, 1);
    assert.equal(page.data.flowTemplates.length, 0);
  }
});
