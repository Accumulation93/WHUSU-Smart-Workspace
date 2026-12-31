'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

function read(relativePath) {
  return fs.readFileSync(path.resolve(__dirname, '..', relativePath), 'utf8');
}

const scoringRoute = read('src/modules/scoring/routes/scoring.js');
const targetRoute = scoringRoute.slice(
  scoringRoute.indexOf("router.post('/getRateTargets'"),
  scoringRoute.indexOf("router.post('/getScoreFormData'")
);
assert.match(targetRoute, /resolveCurrentActor\(req\)/,
  '评分目标必须使用服务端解析的当前工作角色');
assert.doesNotMatch(targetRoute, /X-Role|req\.get\(/,
  '评分目标不得信任客户端角色头');
assert.match(scoringRoute, /getSystemDate\(now, config && config\.timezone\)/,
  '评分活动开放日期必须按系统配置时区判断');

const activityRoute = read('src/modules/scoring/routes/activities.js');
assert.match(activityRoute, /formatDateOnly\(startDate\)/);
assert.match(activityRoute, /formatDateOnly\(endDate\)/,
  '活动保存必须拒绝不存在的日历日期');

const publicationRoute = read('src/modules/scoring/routes/publications.js');
assert.match(publicationRoute, /publicationViewRuleHasMeritRule/,
  '查看规则删除必须保护评优规则依赖');
assert.match(publicationRoute, /assertDesignationTargetsAvailable/,
  '评优名单保存必须拒绝抢占其他条款的既有指定');
assert.match(publicationRoute, /summary\.historicalTargets/,
  '公开结果必须用历史岗位摘要补齐结果');
assert.match(read('src/modules/scoring/services/publicationSummary.js'), /resolveHistoricalParticipant\(record, 'target', \[\]\)/,
  '公开结果必须合并历史被评分岗位快照');
assert.match(publicationRoute, /assignmentCandidates/,
  '公示管理接口必须直接提供评分岗位候选');

const publicationBehavior = read('../miniprogram/subpackages/scoring/pages/admin/modules/publicationBehavior.js');
const designationPicker = publicationBehavior.slice(
  publicationBehavior.indexOf('async openDesignationPicker'),
  publicationBehavior.indexOf('closeDesignationPicker()')
);
assert.doesNotMatch(designationPicker, /listHrInfo/,
  '评优候选不得依赖人事管理接口权限');
assert.match(designationPicker, /publicationAssignmentCandidates/);

const adminPage = read('../miniprogram/subpackages/scoring/pages/admin/adminWorkbenchBehavior.js');
const publicationTab = adminPage.slice(
  adminPage.lastIndexOf("if (tab === 'publications')"),
  adminPage.indexOf('// ── Audit tabs ──', adminPage.lastIndexOf("if (tab === 'publications')"))
);
assert.match(publicationTab, /this\.loadPublicationActivityOptions\(\)/,
  '重新进入结果公示必须走保留有效历史活动选择的候选加载入口');

require('node:test').test('只读评分显示原因，触屏与物理键盘同时触发只提交一次', async () => {
  const filename = path.resolve(__dirname, '../../miniprogram/subpackages/scoring/pages/score/score.js');
  const requests = [], messages = [];
  let page;
  require('node:vm').runInNewContext(fs.readFileSync(filename, 'utf8'), {
    Page(value) { page = value; },
    require(name) {
      if (name.endsWith('/appToast')) return { showModal: options => messages.push(options) };
      if (name.endsWith('/api')) return { callFunction: options => { requests.push(options); } };
      if (name.endsWith('/operationEvents') || name.includes('/locales/') || name.endsWith('/scoringScoreOptions') || name.endsWith('/scoreFillSummary')) return require(path.resolve(path.dirname(filename), name));
      return {};
    }
  }, { filename });
  page.setData = patch => Object.assign(page.data, patch);
  Object.assign(page.data, {
    readOnly: true, existingRecordText: 'readonly', submitting: false,
    scorer: { assignmentId: 'scorer' }, target: { assignmentId: 'target' },
    questionList: [{ templateId: 'template', questionIndex: 1, minValue: 0, maxValue: 10, startValue: 0, stepValue: 1, score: '8' }]
  });
  await page.submitScore();
  assert.strictEqual(requests.length, 0);
  assert.strictEqual(messages.length, 1);
  assert.strictEqual(messages[0].content, 'readonly');
  assert.strictEqual(messages[0].showCancel, false);
  page.data.readOnly = false;
  await Promise.all([page.submitScore(), page.submitScore()]);
  assert.strictEqual(requests.length, 1);
  assert.strictEqual(requests[0].name, 'submitScoreRecord');
  assert.strictEqual(page.data.submitting, true);
});

// 执行同一入口的真实选择行为，避免重新绑定已搬迁实现中的局部变量。
require('../../miniprogram/subpackages/scoring/pages/admin/tests/publicationStateContract.test.js');

console.log('评分全功能业务审计关键契约测试通过');
