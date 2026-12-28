'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { admin, workbench, empty } = require('./lib/adminWorkbenchFixture');
const activity = require(path.join(admin, 'modules/activityBehavior'));
const rule = require(path.join(admin, 'modules/ruleBehavior'));

test('评分管理各页使用自身的授权目录，首次进入和返回不额外读取人事资料', async () => {
  for (const [key, expected] of [
    ['activities', ['loadActivityList']],
    ['templates', ['loadActivityList', 'loadTemplateList']],
    ['rules', ['loadActivityList', 'loadRuleList']],
    ['results', ['loadActivityList', 'loadScoreResults']],
    ['tasks', ['loadActivityList', 'loadScoreResults']],
    ['publications', ['loadPublicationActivityOptions']]
  ]) {
    const { page, calls } = workbench('scoring', ['scoring.' + key + '.read'], empty, true);
    for (let visit = 0; visit < 2; visit++) {
      calls.length = 0;
      await page.workbenchShow();
      assert.deepEqual(calls, expected, key);
      page.workbenchHide();
    }
  }
});

test('切到规则时用本次活动的候选替换旧值，部门或身份为空也不请求额外目录', async () => {
  const { page, data, calls } = workbench('scoring', ['scoring.activities.read', 'scoring.rules.read'], empty, true);
  Object.assign(page, activity.methods, rule.methods);
  page.setLoading = (key, value) => { data.loadingMap[key] = value; };
  const candidates = {
    departments: [{ id: 'd', name: 'department' }],
    workGroups: [{ id: 'g', name: 'group', departmentId: 'd' }],
    identities: [{ id: 'i', name: 'identity' }],
    templates: [{ id: 't', name: 'template' }]
  };
  page.callCloud = async (name, body) => {
    calls.push(name);
    if (name === 'listRateRules' && body.activityId === 'a') {
      return { status: 'success', rules: [], configurationCandidates: candidates };
    }
    return { status: 'success', list: [{ id: 'a', name: 'activity' }] };
  };
  await page.bootstrapPage();
  assert.equal(data.activeTab, 'activities');
  data.departmentList = [];
  data.identityList = [];
  calls.length = 0;
  page.switchTab({ currentTarget: { dataset: { tab: 'rules' } } });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(calls, ['listAccessibleScoreActivities', 'listRateRules']);
  assert.equal(data.departmentList[0].id, 'd');
  assert.equal(data.identityList[0].id, 'i');
  assert.equal(data.ruleWorkGroups[0].departmentName, 'department');
  assert.equal(data.ruleTemplateList[0].id, 't');
});
