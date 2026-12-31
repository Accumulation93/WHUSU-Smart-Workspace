'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const { dialogFields } = require('./dialog-fields');
const { walkElements } = require('./lib/wxmlElements');

const root = path.join(__dirname, '../miniprogram/subpackages/main/pages');
const read = (page, ext) => fs.readFileSync(path.join(root, page, page + '.' + ext), 'utf8');
const login = read('login', 'wxml');
const style = read('login', 'wxss');
const portal = read('portal', 'wxml');

assert.ok(login.startsWith('<page-meta page-style="{{(showLoginSheet ? \'overflow: hidden;\''));
assert.ok(login.includes('class="field-picker-value">{{organizationName || copy.chooseOrganization}}'));
assert.ok(login.includes('{{copy.closeWithIcon}}<ui-icon name="x"'), '登录抽屉关闭按钮应使用关闭图标');
const loginFields = dialogFields(login);
assert.equal(loginFields.length, 6);
const loginBody = loginFields[0].body;
assert.equal(loginBody.attrs.bindtouchstart, 'onDialogFieldTouchStart');
assert.equal(loginBody.attrs.bindtouchend, 'onDialogFieldTouchEnd');
assert.equal(loginBody.attrs.bindtouchcancel, 'onDialogFieldTouchCancel');
assert.equal(loginBody.attrs.bindtap, 'onDialogFieldTap');
for (const { attrs, body, ancestors } of loginFields) {
  const group = attrs['data-kb-group'];
  assert.ok(group && ancestors.some(node => node.attrs.id === group), attrs.id + ' 应定位到所在的表单组');
  assert.equal(body.attrs.id, 'kb-login');
  assert.equal(body, loginBody);
  assert.equal(attrs.focus, "{{dialogTouchFocusId === '" + attrs.id + "'}}");
  assert.equal(attrs['hold-keyboard'], undefined);
  assert.equal(attrs['data-kb'], 'login');
  assert.equal(attrs['adjust-position'], '{{false}}');
  assert.equal(attrs.bindfocus, 'onDialogFieldFocus');
  assert.equal(attrs.bindblur, 'onDialogFieldBlur');
  assert.equal(attrs.bindkeyboardheightchange, 'onDialogKeyboardHeightChange');
}
assert.match(style, /\.field-picker-value\s*\{[^}]*min-width:\s*0;[^}]*overflow-wrap:\s*anywhere;/);
assert.match(style, /\.field-picker-arrow\s*\{[^}]*flex:\s*none;/);
assert.match(style, /\.sheet-typing\.ui-sheet-overlay\s*\{[^}]*--ui-dialog-top-reserve:[^}]*--ui-navbar-height/);
assert.match(style, /\.sheet-typing \.sheet-panel\s*\{[^}]*--ui-dialog-body-reserve:\s*0px;[^}]*bottom:\s*var\(--ui-dialog-bottom-reserve\)/);
const messageRetries = new Map();
walkElements(portal, (node, parents) => {
  if (node.attrs.bindtap === 'retryMessageOverview' && parents.at(-1).classes.includes('message-preview-scroll')) {
    messageRetries.set(node.attrs['wx:elif'], node);
  }
  if (['openMessageCenter', 'markAllNotificationsRead'].includes(node.attrs.bindtap)) {
    assert.ok(node.classes.includes('ui-action-link'), node.attrs.bindtap);
  }
});
for (const key of ['todo', 'notification']) {
  assert.ok(portal.includes('wx:if="{{' + key + 'Loading}}"><app-loading /></view>'));
  const retry = messageRetries.get('{{' + key + 'Error}}');
  assert.equal(retry.name, 'button', key);
  assert.ok(retry.classes.includes('secondary-btn') && retry.classes.includes('ui-motion-button'), key);
  assert.equal(retry.attrs['hover-class'], 'ui-press-button');
}
assert.match(read('portal', 'wxss'), /\.message-preview-scroll \.secondary-btn \+ \.portal-message-row\s*\{\s*margin-top:\s*var\(--ui-action-gap\)/);
for (const cl of ['card portal-services-card', 'actions']) {
  assert.ok(portal.includes('class="' + cl + '" wx:if="{{portalAuthState !== \'unavailable\'}}"'));
}

// 只调用前端状态切换。页面隐藏经实际 Behavior 释放背景锁，回到同一抽屉保留草稿。
const local = createRequire(path.join(root, 'login/login.js'));
let definition;
let hideCalls = 0;
vm.runInNewContext(read('login', 'js'), {
  Page(value) { definition = value; },
  wx: { hideKeyboard() { hideCalls++; } },
  require(name) {
    if (name.endsWith('/operationEvents')) return require('../miniprogram/utils/operationEvents');
    if (name.endsWith('/main') || name.endsWith('/dialogKeyboard') || name.endsWith('/dialogFocus')) return local(name);
    return {};
  }
});
const behavior = definition.behaviors.find(item => item.methods && item.methods.unbindDialogKeyboard);
const page = Object.assign({}, definition, behavior.methods, {
  data: Object.assign({}, behavior.data, definition.data),
  bindDialogKeyboard() {},
  setData(patch) { Object.assign(this.data, patch); }
});
assert.equal(page.data.showLoginSheet, false);
page.data.loading = true;
page.openPasswordLogin();
assert.equal(page.data.stage, 'login');
page.data.loading = false;
page.openPasswordLogin();
assert.equal(page.data.showLoginSheet, true);
page.data.passwordStudentId = 'example';
page.data.dialogKeyboardHeight = 298;
page.onHide();
assert.equal(page.data.showLoginSheet, false);
assert.equal(page.data.dialogKeyboardHeight, 0);
page.onShow();
assert.equal(page.data.showLoginSheet, true);
assert.equal(page.data.passwordStudentId, 'example');
page.data.dialogFieldScroll.login = 126;
page.data.dialogKeyboardHeight = 324;
page.data.dialogTouchFocusId = 'field-login-3';
page._dialogTouch = { id: 'field-login-3' };
page._dialogFocus = { body: 'login', id: 'field-login-3', timers: [] };
page.closeSheet();
assert.equal(page.data.showLoginSheet, false);
assert.equal(page.data.stage, 'login');
assert.equal(hideCalls, 1);
assert.equal(page._dialogFocus, null);
assert.equal(page._dialogTouch, null);
assert.equal(page.data.dialogTouchFocusId, '');
assert.equal(page.data.dialogFieldScroll.login, 0);
assert.equal(page.data.dialogKeyboardHeight, 0);
page.openPasswordLogin();
assert.equal(page.data.dialogFieldScroll.login, 0);
page.closeSheet();
page.data.stage = 'claim';
page.data.dialogFieldScroll.login = 92;
page.data.dialogTouchFocusId = 'field-login-1';
page._dialogBlur = { body: 'login', id: 'field-login-1', timers: [] };
page.data.loading = true;
page.switchToRecovery();
assert.equal(page.data.stage, 'claim');
assert.equal(page.data.dialogFieldScroll.login, 92);
assert.equal(page._dialogBlur.id, 'field-login-1');
page.data.loading = false;
page.switchToRecovery();
assert.equal(page.data.stage, 'recovery');
assert.equal(page._dialogBlur, null);
assert.equal(page.data.dialogTouchFocusId, '');
assert.equal(page.data.dialogFieldScroll.login, 0);
page.data.loading = true;
page.switchToClaim();
assert.equal(page.data.stage, 'recovery');
console.log('登录抽屉与门户状态检查通过。');
