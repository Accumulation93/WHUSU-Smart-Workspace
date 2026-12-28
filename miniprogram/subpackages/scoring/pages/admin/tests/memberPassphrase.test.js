'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const messages = require('../../../../../locales/zh-CN/authorization').unified;
global.Behavior = definition => definition;
const notices = [];
let keyboardHidden = false;
global.wx = {
  getStorageSync: () => '', showToast() {},
  hideKeyboard({ complete } = {}) { keyboardHidden = true; if (complete) complete(); },
  showModal() { assert.fail('口令流程不能使用微信原生弹框'); }
};
const appToast = require('../../../../../utils/appToast');
appToast.registerInstance({
  render(payload) {
    if (!payload || !payload.dialog) return;
    const { id, title, content, confirmText, cancel } = payload.dialog;
    notices.push({ title, content, confirmText, showCancel: cancel, keyboardHidden });
    keyboardHidden = false;
    appToast.answerDialog(this, id, 'confirm');
  }
});
const behavior = require('../modules/authPersonnelBehavior');
const hr = require('../modules/hrInfoBehavior');
const orgSession = require('../../../../../utils/orgSession');

function expectNotice(content, title = messages.passphraseNotSaved) {
  assert.ok(title && content && messages.passphraseDismiss);
  assert.deepEqual(notices.splice(0), [{ title, content, confirmText: messages.passphraseDismiss, showCancel: false, keyboardHidden: true }]);
}

function memberPage() {
  notices.length = 0;
  keyboardHidden = false;
  const row = { id: 'hr', name: '测试成员', personId: 'person', auth: { status: 'pending_verification' } };
  return Object.assign({
    _hrProfileRawRows: [row], _hrProfileFilteredRows: [row], _hrPersonDetailRequestId: 1,
    data: { ...behavior.data, detailHrId: row.id, detailHrGovernance: row, showHrPersonDetail: true,
      canGlobalAccountManage: true, hrProfileRows: [row] },
    setData(patch) {
      for (const [key, value] of Object.entries(patch)) {
        const parts = key.split(/[.\[\]]/).filter(Boolean);
        const last = parts.pop();
        parts.reduce((target, part) => target[part], this.data)[last] = value;
      }
    }
  }, behavior.methods, hr.methods);
}

test('解冻确认标题与按钮完整，口令清除时账号变化必须提示并终止', async () => {
  const page = memberPage();
  const admin = require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/admin');
  page.requestAuthAccountFreeze({ currentTarget: { dataset: { id: 'person', hrId: 'hr', frozen: true } } });
  assert.ok(admin.copy_b059d32042);
  assert.equal(page.data.authMemberConfirmTitle, admin.copy_b059d32042);
  assert.equal(page.data.authMemberConfirmActionLabel, admin.copy_b059d32042);
  page.closeAuthMemberConfirm();
  page.data.detailHrSecurity = { personId: 'person', passphraseSet: true };
  page.requestMemberPassphraseClear();
  assert.equal(page.data.authMemberConfirmVisible, true);
  page.data.detailHrSecurity.personId = 'other';
  wx.request = () => assert.fail('成员不匹配不应清除口令');
  await page.confirmAuthMemberAction();
  assert.equal(notices.length, 1);
  assert.equal(notices[0].content, require('../../../../../locales/zh-CN/requestFeedback').referenceChanged);
});

function passphraseInput(page, value) {
  const dataset = { passphraseSession: page.data.memberPassphraseSession };
  return { currentTarget: { id: 'member-passphrase', dataset }, detail: { value } };
}

function editMember(value) {
  const page = memberPage();
  Object.assign(page.data, {
    authorizationEnforced: true, detailCanManagePeople: true, detailHrValues: { phone: '123' },
    detailWritableFieldIds: ['phone'], detailHrSecurity: { personId: 'person', passphraseSet: false }
  });
  page.toggleDetailPassphraseForm();
  page.onDetailPassphraseInput(passphraseInput(page, value));
  return page;
}

test('未绑定微信的成员初设、重置和清除按同一人回读，过期的初设确认不能覆盖新口令', async () => {
  const page = memberPage();
  const sequence = [];
  let configured = false;
  wx.request = ({ url, data, success }) => {
    assert.equal(data.personId, 'person');
    const reply = (result, statusCode = 200) => success({ statusCode, data: result });
    if (url.endsWith('/security')) {
      sequence.push('read');
      return reply({ status: 'success', accountExists: configured, passphraseSet: configured, bindingStatus: 'unbound' });
    }
    if (url.endsWith('/passphrase/revoke')) {
      sequence.push('revoke');
      configured = false;
      return reply({ status: 'success' });
    }
    assert.ok(url.endsWith('/passphrase'));
    sequence.push(data.expectedPassphraseSet);
    if (configured !== data.expectedPassphraseSet) return reply({ status: 'passphrase_status_changed' }, 409);
    configured = true;
    return reply({ status: 'success', passphraseSet: true, accountInitialized: !data.expectedPassphraseSet, accountId: 'account' });
  };
  await page.loadDetailHrSecurity('person');
  function prepare() {
    if (!page.data.showDetailPassphraseForm) page.toggleDetailPassphraseForm();
    page.onDetailPassphraseInput(passphraseInput(page, 'test-fixture-only'));
    page.saveDetailMemberPassphrase();
  }
  prepare();
  assert.equal(page.data.authMemberConfirmMessage, messages.setPassphraseConfirmation);
  page.closeAuthMemberConfirm();
  assert.deepEqual(sequence, ['read']);
  prepare();
  await page.confirmAuthMemberAction();
  assert.equal(page._hrProfileRawRows[0].accountId, 'account');
  assert.equal(page.data.hrProfileRows[0].auth.status, 'verified');
  assert.equal(page.data.detailHrSecurity.passphraseSet, true);
  prepare();
  assert.equal(page.data.authMemberConfirmMessage, messages.resetPassphraseConfirmation);
  await page.confirmAuthMemberAction();
  page.requestMemberPassphraseClear();
  await page.confirmAuthMemberAction();
  assert.equal(page.data.detailHrSecurity.passphraseSet, false);
  assert.equal(page._hrProfileRawRows[0].auth.hasPassphrase, false);
  prepare();
  configured = true;
  await page.confirmAuthMemberAction();
  expectNotice(messages.passphraseChangedHelp);
  assert.equal(page.data.detailHrSecurity.passphraseSet, true);
  assert.equal(page.data.detailHrPassphraseInput, '');
  assert.deepEqual(sequence, ['read', false, 'read', true, 'read', 'revoke', 'read', false, 'read']);
});

test('空口令和字符数不合格时收起键盘并弹框，草稿保留，不发请求', () => {
  wx.request = () => assert.fail('本地校验失败不能提交');
  for (const value of ['', '   ', 'short', '  ' + 'a'.repeat(11), 'a'.repeat(129)]) {
    const page = editMember(value);
    page.saveDetailMemberPassphrase();
    const message = value.trim() ? messages.passphraseLengthInvalid : messages.passphraseEmpty;
    expectNotice(message);
    assert.equal(page.data.detailPassphraseError, message);
    assert.equal(page.data.detailHrPassphraseInput, value);
    assert.equal(page.data.authMemberConfirmVisible, false);
  }
});

test('有口令草稿时底部保存资料被拦截，取消编辑后只提交资料', async () => {
  const page = editMember('fixture-value');
  const calls = [];
  page.callCloud = async (name, payload) => { calls.push([name, payload]); return { status: 'success' }; };
  page.loadHrProfileAdminData = page.loadHrList = () => {};
  await page.saveHrPersonDetail();
  expectNotice(messages.passphraseDraftHelp, messages.passphraseDraftTitle);
  assert.equal(page.data.showHrPersonDetail, true);
  assert.equal(page.data.detailHrPassphraseInput, 'fixture-value');
  assert.deepEqual(calls, []);
  page.toggleDetailPassphraseForm();
  const saving = page.saveHrPersonDetail();
  page.toggleDetailPassphraseForm();
  assert.equal(page.data.showDetailPassphraseForm, false);
  await saving;
  assert.deepEqual(calls, [['saveHrPersonFull', { hrId: 'hr', profileValues: { phone: '123' } }]]);
  assert.equal(page.data.showHrPersonDetail, false);
  assert.equal(page.data.savingDetailHr, false);
});

test('编辑姓名或学号后撤权，不丢弃身份修改并伪报资料已保存，纠错确认也重新检查权限', async () => {
  const page = editMember('');
  const feedback = require('../../../../../locales/zh-CN/requestFeedback');
  page.data.canGlobalAccountManage = false;
  page.data.detailHrProfile = { name: 'A', studentId: '123' };
  page.data.detailHrValues = { _name: 'B', _studentId: '123', phone: '123' };
  const calls = [];
  page.callCloud = async name => { calls.push(name); return { status: 'success' }; };
  await page.saveHrPersonDetail();
  page.data.personCorrectionPreview = { mergeRequired: true };
  page.data.personCorrectionConfirmed = true;
  await page.confirmPersonCorrection();
  assert.deepEqual(calls, []);
  assert.equal(page.data.detailHrValues._name, 'B');
  assert.equal(page.data.showHrPersonDetail, true);
  assert.deepEqual(notices.map(n => [n.title, n.content]), Array(2).fill([feedback.incompleteTitle, feedback.forbidden]));
});

test('业务拒绝逐项说明原因，超时或不完整响应不声称成功或失败，不重放口令，不显示原始异常', async () => {
  for (const [status, statusCode, message, keep] of [
    ['weak_passphrase', 400, messages.passphraseWeakHelp, true],
    ['passphrase_length_invalid', 400, messages.passphraseLengthInvalid, true],
    ['method_disabled', 403, messages.passphraseDisabledHelp],
    ['member_not_found', 404, messages.passphraseMemberUnavailable],
    ['permission_denied', 403, messages.passphraseForbidden],
    ['permission_denied', 200, messages.passphraseForbidden],
    ['passphrase_status_changed', 409, messages.passphraseChangedHelp],
    ['timeout'], ['success', 200], ['error', 500]
  ]) {
    const page = editMember('local-fixture-value');
    const calls = [];
    wx.request = ({ url, success, fail }) => {
      if (url.endsWith('/security')) {
        calls.push('read');
        return success({ statusCode: 200, data: { status: 'success', passphraseSet: true } });
      }
      calls.push('save');
      if (status === 'timeout') return fail({ errMsg: 'request:fail timeout' });
      success({ statusCode, data: { status, message: 'local-fixture-value' } });
    };
    page.saveDetailMemberPassphrase();
    await page.confirmAuthMemberAction();
    if (message) expectNotice(message);
    else expectNotice(messages.passphraseUnknownHelp, messages.passphraseResultUnknown);
    assert.equal(page.data.detailHrPassphraseInput, keep ? 'local-fixture-value' : '');
    assert.equal(page.data.showDetailPassphraseForm, !!keep);
    assert.equal(page.data.authActionLoadingKey, '');
    assert.deepEqual(calls, keep ? ['save'] : ['save', 'read']);
  }
});

test('保存成功但回读失败时说明无需重写，资料保存与口令写入互斥', async () => {
  const page = editMember('local-fixture-value');
  let finish;
  page.callCloud = () => assert.fail('口令保存期间不能提交资料');
  wx.request = ({ url, success }) => {
    if (url.endsWith('/security')) return success({ statusCode: 500, data: { status: 'error' } });
    finish = () => success({ statusCode: 200, data: { status: 'success', passphraseSet: true } });
  };
  page.saveDetailMemberPassphrase();
  const pending = page.confirmAuthMemberAction();
  await page.saveHrPersonDetail();
  finish();
  await pending;
  expectNotice(messages.passphraseSavedReadFailed, messages.passphraseSaved);
  assert.equal(page.data.detailHrSecurityFailed, true);
  assert.equal(page.data.showHrPersonDetail, true);
});

test('确认时撤权弹框，切换人员或离页后旧保存失败不会弹框', async () => {
  const page = editMember('local-fixture-value');
  page.saveDetailMemberPassphrase();
  page.data.canGlobalAccountManage = false;
  await page.confirmAuthMemberAction();
  expectNotice(messages.passphraseForbidden);
  for (const leave of [p => { p._hrPersonDetailRequestId++; }, p => orgSession.invalidateRequests(p)]) {
    const original = editMember('local-fixture-value');
    let finish;
    wx.request = ({ fail }) => { finish = () => fail({ errMsg: 'request:fail timeout' }); };
    original.saveDetailMemberPassphrase();
    const pending = original.confirmAuthMemberAction();
    leave(original);
    finish();
    await pending;
    assert.deepEqual(notices, []);
  }
});

test('不将缺失状态当作未设置，旧请求不能覆盖重读或切人后的结果', async () => {
  const page = memberPage();
  const pending = [];
  wx.request = ({ success }) => pending.push(status => success({ statusCode: 200, data: { status: 'success', passphraseSet: status } }));
  const older = page.loadDetailHrSecurity('person');
  const newer = page.loadDetailHrSecurity('person');
  pending[1](null);
  await newer;
  assert.equal(page.data.detailHrSecurityFailed, true);
  assert.equal(page.data.detailHrSecurity, null);
  const retry = page.retryDetailHrSecurity();
  pending[2](true);
  await retry;
  pending[0](false);
  await older;
  assert.equal(page.data.detailHrSecurity.passphraseSet, true);
  page.onDetailPassphraseInput(passphraseInput(page, 'test-fixture-only'));
  page.saveDetailMemberPassphrase();
  page._hrPersonDetailRequestId++;
  page.data.detailHrGovernance = { personId: 'other' };
  await page.confirmAuthMemberAction();
  assert.equal(pending.length, 3);
});

test('只授权重置的岗位可确认并回读，撤销权限后不能继续提交', async () => {
  const page = memberPage();
  page.data.canGlobalAccountManage = false;
  page.data.authorizationEnforced = true;
  page.data.detailHrGovernance.accountOperations = { resetPassphrase: true, read: false };
  const calls = [];
  let granted = true;
  wx.request = ({ url, data, success }) => {
    const read = url.endsWith('/security');
    calls.push(read ? 'read' : data.expectedPassphraseSet);
    success({ statusCode: 200, data: { status: 'success', accountExists: true, passphraseSet: true,
      accountOperations: { resetPassphrase: granted, read: !granted } } });
  };
  await page.loadDetailHrSecurity('person');
  assert.equal(page.canOperateHrAccount('resetPassphrase'), true);
  for (const other of ['freeze', 'read', 'revokePassphrase', 'revokeSession']) {
    assert.equal(page.canOperateHrAccount(other), false);
  }
  page.toggleDetailPassphraseForm();
  page.onDetailPassphraseInput(passphraseInput(page, 'isolated-reset-only'));
  page.saveDetailMemberPassphrase();
  assert.equal(page.data.authMemberConfirmMessage, messages.resetPassphraseConfirmation);
  await page.confirmAuthMemberAction();
  assert.deepEqual(calls, ['read', true, 'read']);
  granted = false;
  await page.loadDetailHrSecurity('person');
  page.toggleDetailPassphraseForm();
  assert.equal(page.data.showDetailPassphraseForm, false);
  assert.equal(page.canOperateHrAccount('resetPassphrase'), false);
});

test('口令初设、重置和停用等待收键盘，取消及离页不发请求', () => {
  const original = wx.hideKeyboard;
  wx.request = () => assert.fail('未确认时不能发请求');
  try {
    for (const action of ['set', 'reset', 'clear']) {
      const page = editMember('local-fixture-value');
      page.data.detailHrSecurity.passphraseSet = action !== 'set';
      if (action === 'clear') page.toggleDetailPassphraseForm();
      page.data.dialogKeyboardHeight = 260;
      let finish;
      wx.hideKeyboard = (options = {}) => { finish = options.complete; };
      const open = () => action === 'clear' ? page.requestMemberPassphraseClear() : page.saveDetailMemberPassphrase();
      open();
      assert.equal(page.data.authMemberConfirmVisible, false, action);
      assert.equal(typeof finish, 'function', action);
      const first = finish;
      open();
      assert.equal(finish, first);
      if (action !== 'clear') {
        page.onDetailPassphraseInput(passphraseInput(page, 'late-fixture-value'));
        assert.equal(page.data.detailHrPassphraseInput, 'local-fixture-value');
      }
      finish();
      assert.equal(page.data.authMemberConfirmVisible, true);
      page.closeAuthMemberConfirm();
      finish();
      assert.equal(page.data.authMemberConfirmVisible, false);
      open();
      orgSession.invalidateRequests(page);
      finish();
      assert.equal(page.data.authMemberConfirmVisible, false);
    }
  } finally {
    wx.hideKeyboard = original;
  }
});

test('确认期间迟到的输入事件不能更改已检查的口令，取消后仍能编辑', () => {
  const page = editMember('local-fixture-value');
  page.saveDetailMemberPassphrase();
  assert.equal(page.data.authMemberConfirmVisible, true);
  page.onDetailPassphraseInput(passphraseInput(page, 'x'));
  assert.equal(page.data.detailHrPassphraseInput, 'local-fixture-value');
  page.closeAuthMemberConfirm();
  page.onDetailPassphraseInput(passphraseInput(page, 'edited-fixture-value'));
  assert.equal(page.data.detailHrPassphraseInput, 'edited-fixture-value');
});

test('保存和停用口令的旧确认不能跨页面隐藏或同人重开继续提交', async () => {
  for (const action of ['clear', 'save']) {
    for (const leave of [page => orgSession.invalidateRequests(page), page => page._hrPersonDetailRequestId++]) {
      const page = action === 'save' ? editMember('local-fixture-value') : memberPage();
      page.data.detailHrSecurity = { personId: 'person', passphraseSet: true };
      let requests = 0;
      wx.request = ({ fail }) => { requests++; fail({ errMsg: 'request:fail timeout' }); };
      if (action === 'save') page.saveDetailMemberPassphrase();
      else page.requestMemberPassphraseClear();
      assert.equal(page.data.authMemberConfirmVisible, true);
      leave(page);
      await page.confirmAuthMemberAction();
      assert.equal(requests, 0);
    }
  }
});

test('停用超时后迟到的确认事件不会重发，只有一次写入和一次回读', async () => {
  const page = memberPage();
  page.data.detailHrSecurity = { personId: 'person', passphraseSet: true };
  const calls = [];
  wx.request = ({ url, fail, success }) => {
    if (url.endsWith('/security')) {
      calls.push('read');
      return success({ statusCode: 200, data: { status: 'success', passphraseSet: true } });
    }
    calls.push('clear');
    fail({ errMsg: 'request:fail timeout' });
  };
  page.requestMemberPassphraseClear();
  await page.confirmAuthMemberAction();
  await page.confirmAuthMemberAction();
  assert.deepEqual(calls, ['clear', 'read']);
  assert.equal(notices.length, 1);
  assert.equal(notices[0].content, require('../../../../../locales/zh-CN/requestFeedback').writeResultUnknown);
});

test('离页后停用口令的迟到失败不弹框、不回读、不解除新操作的忙碌状态', async () => {
  const page = memberPage();
  page.data.detailHrSecurity = { personId: 'person', passphraseSet: true };
  let finish;
  let reads = 0;
  wx.request = ({ url, fail, success }) => {
    if (url.endsWith('/security')) {
      reads++;
      return success({ statusCode: 200, data: { status: 'success', passphraseSet: true } });
    }
    finish = () => fail({ errMsg: 'request:fail timeout' });
  };
  page.requestMemberPassphraseClear();
  const pending = page.confirmAuthMemberAction();
  orgSession.invalidateRequests(page);
  page.data.authActionLoadingKey = 'fixture-new-action';
  finish();
  await pending;
  assert.deepEqual([notices.length, reads, page.data.authActionLoadingKey], [0, 0, 'fixture-new-action']);
});
