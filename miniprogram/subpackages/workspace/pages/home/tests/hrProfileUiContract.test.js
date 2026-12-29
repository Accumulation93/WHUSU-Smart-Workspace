'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const pageDir = path.resolve(__dirname, '..');
const pageSource = fs.readFileSync(path.join(pageDir, 'home.js'), 'utf8');
const templateSource = fs.readFileSync(path.join(pageDir, 'home.wxml'), 'utf8');
const sharedStyles = fs.readFileSync(
  path.resolve(pageDir, '../../../../subpackages/main/styles/home.wxss'),
  'utf8'
);

test('个人资料的长字段名和选项可换行且不能被类型标签挤出', () => {
  const css = fs.readFileSync(path.join(pageDir, 'home.wxss'), 'utf8');
  const rule = css.match(/\.profile-form \.profile-field-title,\s*\.profile-form \.picker-value\s*\{([^}]+)\}/);
  assert.ok(rule);
  assert.match(rule[1], /min-width:\s*0/);
  assert.match(rule[1], /overflow-wrap:\s*anywhere/);
  assert.match(rule[1], /white-space:\s*normal/);
});

test('管理员填写的字段说明与自动规则提醒分行显示', () => {
  // 说明来自字段自身（field.hint），规则提醒仍由 buildFieldHint 生成，两者互不覆盖。
  assert.match(pageSource, /hintLine: String\(field\.hint \|\| ''\)\.trim\(\)/);
  assert.match(pageSource, /hintText: buildFieldHint\(field\)/);
  assert.match(templateSource, /class="profile-field-hint" wx:if="\{\{item\.hintLine\}\}"/);
  assert.match(templateSource, /class="field-hint" wx:if="\{\{item\.hintText\}\}"/);
  // 外层不能再次裁剪已展开的完整说明。
  const hintRule = sharedStyles.match(/\.profile-field-hint\s*\{([^}]+)\}/);
  assert.ok(hintRule, '缺少填写说明样式');
  assert.doesNotMatch(hintRule[1], /line-clamp|overflow:\s*hidden/);
  assert.match(templateSource, /<field-note text="\{\{item\.hintLine\}\}"/);
  assert.match(hintRule[1], /flex-shrink:\s*0/);
});

test('补充资料加载失败与成功空状态严格分离并提供原地重试', () => {
  assert.match(pageSource, /getErrorText\(result, copy\.text\.profileLoadFailed\)/);
  assert.match(pageSource, /retryUserHrProfile\(\)/);
  assert.match(templateSource, /class="profile-load-error"/);
  assert.match(templateSource, /bindtap="retryUserHrProfile"/);
  assert.match(templateSource, /!hrProfile\.errorText && \(!hrProfile\.template/);
});

test('只读、读取失败和保存期间冻结所有资料输入控件及提交按钮', () => {
  const disabledContract = /disabled="\{\{hrProfile\.saving \|\| hrProfile\.errorText \|\| hrProfile\.template\.editMode === 'readonly'\}\}"/g;
  const matches = templateSource.match(disabledContract) || [];
  // 文本/数字/手机号/邮箱输入、序列与日期选择器、日期时间的日期与时间两个选择器都必须冻结。
  assert.equal(matches.length, 9);
  assert.match(templateSource, /item\.type === 'datetime'[\s\S]*?data-part="date"[\s\S]*?data-part="time"/);
  assert.match(pageSource, /Array\.from\(value\)\.length/);
});

test('无适用补充资料时隐藏补充表单的说明和状态，仍可查看基本资料', () => {
  assert.match(pageSource, /fieldsNotApplicable:\s*result\.profileFieldsNotApplicable === true/);
  assert.match(templateSource, /class="profile-banner" wx:if="[^\"]*!hrProfile\.fieldsNotApplicable/);
  assert.match(templateSource, /class="profile-status" wx:if="[^\"]*!hrProfile\.fieldsNotApplicable/);
  assert.match(templateSource, /class="empty-card profile-empty" wx:if="[^\"]*!hrProfile\.fieldsNotApplicable/);
  assert.match(templateSource, /class="profile-form" wx:if="[^\"]*hrProfile\.template\.fields\.length/);
  assert.match(templateSource, /class="field-grid">[\s\S]*?<view class="info-value">\{\{user\.name\}\}/);
});
