'use strict';

const fs = require('node:fs');
const { createRequire } = require('node:module');
const vm = require('node:vm');

// 让键盘 Behavior 从自身目录加载真实焦点处理模块，宿主的键盘事件由各页面测试提供。
module.exports = function dialogKeyboardFixture(filename, wx = {}) {
  const behaviorModule = { exports: {} };
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), {
    module: behaviorModule, require: createRequire(filename), Behavior: value => value, wx
  }, { filename });
  return behaviorModule.exports;
};
