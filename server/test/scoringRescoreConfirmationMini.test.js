'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const extension = require('../../miniprogram/locales/zh-CN/scoringExtension');

let behavior = null;
let modalOptions = null;
let modalConfirm = false;
global.Behavior = definition => { behavior = definition; return definition; };
global.wx = { getStorageSync() {} };
const appToast = require('../../miniprogram/utils/appToast');
Object.assign(appToast, {
  hideLoading() {},
  showModal(options) {
    modalOptions = options;
    options.success({ confirm: modalConfirm, cancel: !modalConfirm });
  }
});
require('../../miniprogram/subpackages/scoring/pages/admin/modules/ruleBehavior');
delete global.Behavior;

const calls = [];
const impact = {
  ruleCount: 2,
  recordCount: 17,
  scorerCount: 4,
  targetCount: 9,
  rescoreToken: 'rescore-token'
};
const page = {
  data: { currentActivityId: 'activity-a', authorizationEnforced: true,
    actionCapabilities: { 'scoring.rules.update': true } },
  async callCloud(name, payload) {
    calls.push({ name, payload });
    if (payload.confirmRescore !== true) return { status: 'rescore_required', impact };
    return { status: 'success', count: 2, ids: ['r1', 'r2'] };
  }
};
const request = { rules: ['r1', 'r2'].map(id => ({ id, activityId: page.data.currentActivityId })) };

(async () => {
  modalConfirm = false;
  const cancelled = await behavior.methods.callRuleSaveWithRescore.call(page, 'batchSaveRateRules', request);
  assert.equal(cancelled, null, '取消重新评分警告后不能继续保存规则');
  assert.equal(calls.length, 1);
  assert.equal(modalOptions.title, extension.rescoreRequiredTitle);
  assert.equal(modalOptions.content, extension.rescoreRequiredBody(impact));
  assert.equal(modalOptions.confirmText, extension.rescoreRequiredConfirm);
  assert(modalOptions.confirmText.length <= 4);

  calls.length = 0;
  modalConfirm = true;
  const saved = await behavior.methods.callRuleSaveWithRescore.call(page, 'batchSaveRateRules', request);
  assert.equal(saved.status, 'success');
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[1].payload, {
    ...request,
    confirmRescore: true,
    rescoreToken: 'rescore-token'
  }, '确认后必须携带当前影响清单的确认标识重新提交');

  calls.length = 0;
  appToast.showModal = options => {
    require('../../miniprogram/utils/orgSession').invalidateRequests(page);
    options.success({ confirm: true });
  };
  assert.equal(await behavior.methods.callRuleSaveWithRescore.call(page, 'batchSaveRateRules', request), null);
  assert.equal(calls.length, 1, '切换工作角色后不能继续提交旧的确认');
  const templateSource = fs.readFileSync(path.resolve(__dirname,
    '../../miniprogram/subpackages/scoring/pages/admin/modules/templateBehavior.js'), 'utf8');
  assert(templateSource.includes("result.status !== 'rescore_required'")
    && templateSource.includes('extension.rescoreRequiredBody(impact)')
    && templateSource.includes('confirmRescore: true')
    && templateSource.includes('rescoreToken: impact.rescoreToken'),
  '小程序模板保存必须在题目作废前显示精确影响并二次确认');

  console.log('评分模板与规则重新评分警告、取消和确认参数测试通过');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
