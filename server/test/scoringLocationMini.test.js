'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function fixture() {
  let options, timeout, clears = 0;
  const module = { exports: {} };
  vm.runInNewContext(fs.readFileSync(path.resolve(__dirname, '../../miniprogram/utils/scoringLocation.js'), 'utf8'), {
    module, wx: { getLocation(value) { options = value; } },
    setTimeout(callback) { timeout = callback; return 1; }, clearTimeout() { clears++; }
  });
  return { request: module.exports.requestScoringLocation, get options() { return options; }, expire() { timeout(); }, get clears() { return clears; } };
}

test('微信定位使用新鲜 WGS84 坐标，并清除超时任务', async () => {
  const f = fixture(), pending = f.request();
  assert.equal(f.options.type, 'wgs84');
  assert.equal(f.options.isHighAccuracy, true);
  f.options.success({ latitude: 30, longitude: 114, horizontalAccuracy: 8 });
  const location = await pending;
  assert.equal(location.latitude, 30); assert.equal(location.longitude, 114); assert.equal(location.accuracy, 8);
  assert(Number.isFinite(Date.parse(location.capturedAt))); assert.equal(f.clears, 1);
});

test('定位拒绝、不可用和超时分别失败，迟到回调不重新完成', async () => {
  for (const [message, code] of [['auth deny', 'location_denied'], ['privacy permission denied', 'location_denied'], ['timeout', 'location_timeout'], ['unknown', 'location_unavailable']]) {
    const f = fixture(), pending = f.request();
    f.options.fail({ errMsg: message });
    await assert.rejects(pending, { code }); assert.equal(f.clears, 1);
  }
  const f = fixture(), pending = f.request(); f.expire();
  await assert.rejects(pending, { code: 'location_timeout' });
  f.options.success({ latitude: 30, longitude: 114, accuracy: 8 });
  assert.equal(f.clears, 1);
});

test('定位结果不完整时不提交伪造坐标', async () => {
  for (const value of [{latitude: null, longitude: 114, accuracy: 8}, {latitude: 30, longitude: 114}, {latitude: 30, longitude: 114, accuracy: -1}]) {
    const f = fixture(), pending = f.request(); f.options.success(value);
    await assert.rejects(pending, { code: 'location_unavailable' });
  }
});
