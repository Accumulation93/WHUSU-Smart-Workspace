'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function harness(actions) {
  const filename = path.join(__dirname, '../../miniprogram/subpackages/scoring/pages/admin/modules/ruleBehavior.js');
  const calls = [], confirmations = [], issues = [];
  let current = true;
  const context = { module: { exports: {} }, Behavior: value => value,
    wx: { showModal: options => confirmations.push(options), showToast() {}, showLoading() {}, hideLoading() {} },
    require(name) {
      if (name.endsWith('/appToast')) return context.wx;
      if (name.endsWith('/actionFeedback')) return reason => issues.push(reason);
      if (name.endsWith('/orgSession')) return { beginRequest: () => ({}), isRequestCurrent: () => current };
      if (name.endsWith('/workGroupLabels')) return require(path.resolve(path.dirname(filename), name));
      if (name.endsWith('/operationEvents') || name.includes('/locales/') || name.endsWith('/pickerList') || name.endsWith('/scoringObjectChoices')) return require(path.resolve(path.dirname(filename), name));
      if (name === './editorNavigation') return require(path.resolve(path.dirname(filename), name));
      return {};
    }
  };
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), context, { filename });
  const page = { ...context.module.exports.methods,
    data: { authorizationEnforced: true, ruleForm: { id: '' },
      actionCapabilities: Object.fromEntries(actions.map(action => ['scoring.rules.' + action, true])) },
    async callCloud(name, body) { calls.push({ name, body }); return { status: 'success' }; },
    readRules: context.module.exports.methods.loadRuleList,
    async loadRuleList() {}
  };
  return { page, calls, confirmations, issues, invalidate: () => { current = false; } };
}

test('生成规则只写一次，回读失败保留旧列表并明确提示，业务拒绝不显示成功', async () => {
  for (const mode of ['success', 'unreadable', 'forbidden']) {
    const { page, confirmations } = harness(['create']);
    let reads = 0, writes = 0;
    page.data.currentActivityId = 'a';
    page.data.ruleList = [{ id: 'old' }];
    page.loadRuleList = page.readRules;
    page.setLoading = (_, value) => { page.loading = value; };
    page.wait = async () => {};
    page.setData = patch => Object.assign(page.data, patch);
    page.refreshRuleNatureChoices = () => {};
    page.setRuleListState = rows => { page.data.ruleList = rows; };
    page.callCloud = async (name, payload) => {
      assert.equal(payload.activityId, 'a');
      if (name === 'generateRateTargetRules') {
        writes++;
        return mode === 'forbidden' ? { status: 'forbidden', message: 'denied' } : { status: 'success', ruleCount: 1 };
      }
      assert.equal(name, 'listRateRules');
      reads++;
      return mode === 'unreadable' ? { status: 'error' } : { status: 'success', rules: [{ id: 'new' }] };
    };
    await page.generateRuleCategoriesFinal();
    assert.equal(writes, 1);
    assert.equal(reads, mode === 'forbidden' ? 0 : mode === 'success' ? 1 : 3);
    assert.equal(page.loading, false);
    assert.equal(page.data.ruleList[0].id, mode === 'success' ? 'new' : 'old');
    assert.equal(confirmations.length, mode === 'success' ? 0 : 1);
    if (mode === 'unreadable') assert.ok(confirmations[0].title && confirmations[0].content);
    if (mode === 'forbidden') assert.equal(confirmations[0].content, 'denied');
  }
});

test('评分规则只读不能通过事件调用新增、编辑、批量修改、生成或删除', async () => {
  const { page, calls, confirmations, issues } = harness(['read']);
  for (const method of ['saveRule', 'saveRuleCategory', 'applyClausesToSelectedRules',
    'generateRuleCategories', 'generateRuleCategoriesSafe', 'generateRuleCategoriesFinal', 'generateDefaultRules']) {
    await page[method]();
  }
  page.editRule({});
  page.deleteRule({});
  assert.equal(calls.length, 0);
  assert.equal(confirmations.length, 0);
  assert.ok(issues.includes('forbidden'));
});

test('新增和修改权限不互相代替', async () => {
  const create = harness(['create']);
  create.page.data.ruleForm.id = 'existing';
  await create.page.saveRule();
  await create.page.saveRuleCategory();
  await create.page.applyClausesToSelectedRules();
  const update = harness(['update']);
  await update.page.saveRule();
  await update.page.saveRuleCategory();
  await update.page.generateRuleCategoriesFinal();
  assert.equal(create.calls.length + update.calls.length, 0);
});

test('删除确认后重新核对页面与权限，正常删除保留目标并回读', async () => {
  const event = { currentTarget: { dataset: { id: 'rule-1' } } };
  for (const reason of ['page', 'permission', 'cancel', 'success']) {
    const source = harness(['delete']);
    source.page.deleteRule(event);
    assert.equal(source.confirmations.length, 1);
    if (reason === 'page') source.invalidate();
    if (reason === 'permission') source.page.data.actionCapabilities = {};
    await source.confirmations[0].success({ confirm: reason !== 'cancel' });
    assert.equal(source.calls.length, reason === 'success' ? 1 : 0);
    if (reason === 'success') assert.equal(source.calls[0].body.id, 'rule-1');
  }
});
