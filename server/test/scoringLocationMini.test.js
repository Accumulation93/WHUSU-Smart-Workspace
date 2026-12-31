'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '../../miniprogram');
test('发布包无位置权限和位置调用，包括生成的分包脚本', () => {
  const app = JSON.parse(fs.readFileSync(path.join(root, 'app.json'), 'utf8'));
  const methods = /\b(?:getLocation|chooseLocation|getFuzzyLocation|openLocation|choosePoi|startLocationUpdate(?:Background)?|stopLocationUpdate|onLocationChange|offLocationChange|onLocationChangeError|offLocationChangeError|createMapContext)\b/;
  assert.doesNotMatch(JSON.stringify(app.permission || {}), /scope\.userLocation/);
  assert.doesNotMatch(JSON.stringify(app.requiredPrivateInfos || []), methods);
  assert.ok(!(app.requiredBackgroundModes || []).includes('location'));
  for (const file of fs.readdirSync(root, {recursive: true})) {
    if (!/\.(?:js|wxs|wxml)$/.test(file)) continue;
    const source = fs.readFileSync(path.join(root, file), 'utf8');
    assert.doesNotMatch(source, methods, file);
    assert.doesNotMatch(source, /scope\.userLocation|<map\b/, file);
  }
});

test('旧活动提交和重试不读取位置，不提交坐标，拒绝时保留答案', async () => {
  const filename = path.join(root, 'subpackages/scoring/pages/score/score.js');
  const feedback = require('../../miniprogram/locales/zh-CN/requestFeedback');
  const requests = [];
  let page, returned = 0;
  const messages = [];
  const wx = {
    get getLocation() { assert.fail('unexpected location request'); },
    get chooseLocation() { assert.fail('unexpected place selection'); },
    showToast() {},
    showModal(options) { messages.push(options.content); },
    navigateBack() { returned++; }
  };
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), {
    wx, Page(value) { page = value; },
    require(name) {
      if (name.endsWith('/appToast')) return wx;
      if (name.endsWith('/actionFeedback')) return require('../../miniprogram/utils/actionFeedback');
      if (name.endsWith('/api')) return {
        callFunction(options) {
          assert.equal(options.name, 'submitScoreRecord');
          requests.push(structuredClone(options.data));
          options.success({result:{status:requests.length === 1 ? 'scoring_location_required' : 'success'}});
        }
      };
      if (name.endsWith('/home')) return {text:{}};
      if (name.endsWith('/operationEvents') || name.includes('/locales/') || name.endsWith('/scoringScoreOptions') || name.endsWith('/scoreFillSummary')) return require(path.resolve(path.dirname(filename),name));
      return {};
    }
  }, {filename});
  Object.assign(page, {
    activityId:'activity', targetId:'target', setData(patch){Object.assign(this.data, patch);},
    _commitCurrentDraft() { this.committed = true; }
  });
  Object.assign(page.data, {
    currentActivity:{locationPolicy:{enabled:true,latitude:30,longitude:114}},
    scorer:{assignmentId:'scorer'}, target:{assignmentId:'target'},
    questionList:[{templateId:'template',questionIndex:1,minValue:0,maxValue:10,startValue:0,stepValue:1,score:'8'}]
  });
  await page.submitScore();
  assert.equal(page.data.submissionNotice, feedback.writeRejected);
  assert.deepEqual(messages, [feedback.writeRejected]);
  assert.equal(page.data.questionList[0].score, '8');
  assert.equal(page.data.submitting,false);
  assert.equal(returned,0);
  assert.ok(!page.committed);
  await page.submitScore();
  assert.equal(requests.length,2);
  for (const body of requests) {
    assert.equal(Object.hasOwn(body,'location'),false);
    assert.deepEqual(body.answers,[{questionIndex:1,score:8,isUnknown:false}]);
  }
  assert.equal(returned,1);
  assert.ok(page.committed);
});
