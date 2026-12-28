'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
global.Behavior = definition => definition;
global.wx = { getStorageSync: () => '' };
const appToast = require('../miniprogram/utils/appToast');
const auth = require('../miniprogram/subpackages/scoring/pages/admin/modules/authPersonnelBehavior');
const profiles = require('../miniprogram/subpackages/scoring/pages/admin/modules/hrInfoBehavior');
const messages = require('../miniprogram/locales/zh-CN/authorization').unified;
const content = fs.readFileSync(path.resolve(__dirname, '../miniprogram/subpackages/scoring/pages/admin/adminWorkbenchContent.wxml'), 'utf8');

function passphraseInput(page, value) {
  const dataset = { passphraseSession: page.data.memberPassphraseSession };
  return { currentTarget: { id: 'member-passphrase', dataset }, detail: { value } };
}

function fixture(t, draft) {
  const page = {
    ...auth.methods, ...profiles.methods,
    _hrPersonDetailRequestId: 3,
    data: { ...auth.data, showHrPersonDetail:true, detailHrId:'sample', detailHrGovernance:{ personId:'local' },
      detailHrSecurity:{ personId:'local', passphraseSet:false }, detailCanManagePeople:true, authorizationEnforced:true,
      canGlobalAccountManage:true, dialogKeyboardHeight:260 },
    setData(patch) { Object.assign(this.data, patch); },
    callCloud() { assert.fail('不能发起资料写入'); }
  };
  const closures = [];
  const host = {
    render(payload) { this.dialog = payload && payload.dialog; },
    async dismiss() { appToast.answerDialog(this, this.dialog.id, 'confirm'); await Promise.resolve(); }
  };
  global.getCurrentPages = () => [page];
  appToast.registerInstance(host);
  wx.hideKeyboard = options => { closures.push(options.complete); };
  wx.request = () => assert.fail('未明确确认不能发请求');
  t.after(() => {
    auth.pageLifetimes.hide.call(page);
    appToast.unregisterInstance(host);
    delete global.getCurrentPages;
  });
  page.toggleDetailPassphraseForm();
  page.onDetailPassphraseInput(passphraseInput(page, draft));
  return {page, host, closures};
}

test('口令确认等待收键盘时，底部保存资料不能再弹出草稿提示', async t => {
  const { page, host, closures } = fixture(t,'local-fixture-value');
  page.saveDetailMemberPassphrase();
  await page.saveHrPersonDetail();
  closures.forEach(finish=>finish());
  assert.ok(page.data.authMemberConfirmVisible);
  assert.ok(!host.dialog);
  assert.equal(closures.length,1);
  page.closeAuthMemberConfirm();
  assert.equal(page.data.detailHrPassphraseInput,'local-fixture-value');
});

test('口令错误弹框显示前后拒绝迟到输入，关闭后仍可修改和再次确认', async t => {
  const { page, host, closures } = fixture(t,'x');
  page.saveDetailMemberPassphrase();
  page.onDetailPassphraseInput(passphraseInput(page, 'late-input'));
  closures.shift()();
  assert.equal(host.dialog.content,messages.passphraseLengthInvalid);
  page.onDetailPassphraseInput(passphraseInput(page, 'late-visible-input'));
  assert.equal(page.data.detailHrPassphraseInput,'x');
  assert.equal(page.data.detailPassphraseError,messages.passphraseLengthInvalid);
  assert.ok(content.split('\n').find(line=>line.includes('id="member-passphrase"')).includes('memberPassphraseNoticeVisible'));
  page.toggleDetailPassphraseForm();
  assert.ok(page.data.showDetailPassphraseForm);
  await host.dismiss();
  page.onDetailPassphraseInput(passphraseInput(page, 'new-fixture-value'));
  assert.equal(page.data.detailHrPassphraseInput,'new-fixture-value');
  page.saveDetailMemberPassphrase();
  closures.shift()();
  assert.ok(page.data.authMemberConfirmVisible);
});

test('底栏先发起草稿提示，迟到的保存口令点击不能在提示下再开确认', async t => {
  const { page, host, closures } = fixture(t,'local-fixture-value');
  await page.saveHrPersonDetail();
  page.saveDetailMemberPassphrase();
  closures.forEach(finish=>finish());
  assert.equal(host.dialog.content,messages.passphraseDraftHelp);
  assert.equal(page.data.authMemberConfirmVisible,false);
  await host.dismiss();
  assert.equal(page.data.authMemberConfirmVisible,false);
  page.toggleDetailPassphraseForm();
  assert.equal(page.data.showDetailPassphraseForm,false);
});

test('成员口令在确认、提示和提交中移除原生输入，取消恢复草稿，成功后清空', async t => {
  const lines = content.split('\n');
  const index = lines.findIndex(line => line.includes('id="member-passphrase"'));
  assert.ok(index >= 0);
  assert.ok(lines[index].includes('data-passphrase-session="{{memberPassphraseSession}}"'));
  assert.ok(lines[index].includes("wx:if=\"{{!authMemberConfirmVisible && !showAuthRecoveryDialog && !profileRejectVisible && !memberPassphraseNoticeVisible && authActionLoadingKey !== 'member-passphrase-save'}}\""));
  assert.ok(lines[index].includes('password="{{true}}"') && lines[index].includes('value="{{detailHrPassphraseInput}}"'));
  assert.equal(lines[index + 1].trim(), '<view wx:else class="field-input" aria-hidden="true"></view>');

  const draft = 'fixture-member-draft';
  const { page, closures } = fixture(t, draft);
  const stale = passphraseInput(page, 'fixture-delayed');
  const calls = [];
  let complete;
  wx.request = ({ url, success }) => {
    if (url.endsWith('/security')) {
      calls.push('read');
      return success({ statusCode: 200, data: { status: 'success', accountExists: true, passphraseSet: true } });
    }
    assert.ok(url.endsWith('/passphrase'));
    calls.push('write');
    complete = () => success({ statusCode: 200, data: { status: 'success', passphraseSet: true } });
  };
  page.saveDetailMemberPassphrase();
  assert.ok(!page.data.authMemberConfirmVisible);
  closures.shift()();
  assert.ok(page.data.authMemberConfirmVisible);
  page.closeAuthMemberConfirm();
  assert.ok(page.data.showDetailPassphraseForm && page.data.detailHrPassphraseInput === draft);
  assert.deepEqual(calls, []);
  page.saveDetailMemberPassphrase();
  closures.shift()();
  const pending = page.confirmAuthMemberAction();
  assert.equal(page.data.authActionLoadingKey, 'member-passphrase-save');
  assert.deepEqual(calls, ['write']);
  complete();
  await pending;
  assert.deepEqual(calls, ['write', 'read']);
  assert.ok(!page.data.showDetailPassphraseForm && !page.data.detailHrPassphraseInput);
  page.toggleDetailPassphraseForm();
  page.onDetailPassphraseInput(stale);
  assert.ok(page.data.showDetailPassphraseForm && !page.data.detailHrPassphraseInput);
});

test('连续两次保存和取消后，只保留确认前的草稿，旧输入不能覆盖', t => {
  const draft = 'fixture-current-member';
  const { page, closures } = fixture(t, draft);
  const stale = passphraseInput(page, 'fixture-delayed');
  page.saveDetailMemberPassphrase();
  page.saveDetailMemberPassphrase();
  assert.equal(closures.length, 1);
  const complete = closures.shift();
  complete();
  page.closeAuthMemberConfirm();
  page.closeAuthMemberConfirm();
  complete();
  page.confirmAuthMemberAction();
  assert.ok(!page.data.authMemberConfirmVisible && !page.data.authActionLoadingKey);
  assert.ok(page.data.detailHrPassphraseInput === draft);
  page.onDetailPassphraseInput(stale);
  assert.ok(page.data.detailHrPassphraseInput === draft);
});

test('取消后立即切换成员，再打开口令时拒绝上一成员迟到的输入', async t => {
  const { page, closures } = fixture(t, 'fixture-current-member');
  const stale = passphraseInput(page, 'fixture-delayed');
  page.saveDetailMemberPassphrase();
  closures.shift()();
  page.closeAuthMemberConfirm();
  page.closeHrPersonDetail();
  page.data.canReadAuthGovernance = true;
  page._hrProfileRawRows = [{ id: 'second', name: 'B', personId: 'next' }];
  wx.request = ({ url, data, success }) => {
    assert.ok(url.endsWith('/security') && data.personId === 'next');
    success({ statusCode: 200, data: { status: 'success', accountExists: true, passphraseSet: false } });
  };
  await page.openHrPersonDetail({ currentTarget: { dataset: { hrId: 'second' } } });
  assert.equal(page.data.detailHrId, 'second');
  assert.equal(page.data.detailHrSecurity.personId, 'next');
  page.toggleDetailPassphraseForm();
  assert.ok(page.data.showDetailPassphraseForm && !page.data.detailHrPassphraseInput);
  page.onDetailPassphraseInput(stale);
  assert.ok(!page.data.detailHrPassphraseInput);
  const next = passphraseInput(page, 'fixture-next-member');
  page.onDetailPassphraseInput(next);
  assert.ok(page.data.detailHrPassphraseInput === next.detail.value);
});

test('错误弹框关闭后拒绝旧输入，允许当前输入框改正草稿', async t => {
  const { page, closures, host } = fixture(t, 'x');
  const stale = passphraseInput(page, 'fixture-delayed');
  page.saveDetailMemberPassphrase();
  closures.shift()();
  assert.ok(host.dialog);
  await host.dismiss();
  assert.ok(!page.data.memberPassphraseNoticeVisible);
  page.onDetailPassphraseInput(stale);
  assert.ok(page.data.detailHrPassphraseInput === 'x' && page.data.detailPassphraseError);
  const next = passphraseInput(page, 'fixture-corrected');
  page.onDetailPassphraseInput(next);
  assert.ok(page.data.detailHrPassphraseInput === next.detail.value && !page.data.detailPassphraseError);
});

function memberActionFixture(t) {
  const state = fixture(t, 'fixture-member-draft');
  const { page } = state;
  const row = Object.assign(page.data.detailHrGovernance, {
    id: 'sample', name: '模拟成员', accountId: 'account', auth: { pendingRecoveryId: 'pending' },
    canRevokeVerification: true, canRevokeRecovery: true, canUnbindWechat: true
  });
  page._hrProfileRawRows = [row];
  page.data.detailHrSecurity.devices = [{ _rowKey: 'device', sessionId: 'session' }];
  Object.assign(page.data, { canRecoverAccounts: true, canVerifyIdentity: true, canReadAuthGovernance: true });
  return state;
}

test('成员详情其他账号确认先收键盘，取消后只接收新输入，快速点击不能换掉先前确认', async t => {
  const { page, closures } = memberActionFixture(t);
  const event = { currentTarget: { dataset: { hrId: 'sample', id: 'local', rowKey: 'device' } } };
  const actions = ['requestAuthAccountFreeze','requestHrWechatUnbind','requestMemberDeviceRevoke',
    'revokeHrMemberVerificationCode','revokeHrMemberRecoveryCode','openAuthRecoveryDialog'];
  for (const method of actions) {
    const stale = passphraseInput(page, 'late-event');
    const draft = page.data.detailHrPassphraseInput;
    if (method === 'openAuthRecoveryDialog') event.currentTarget.dataset.id = 'pending';
    page._dialogFocus = { id: 'member-passphrase', timers: [] };
    page[method](event);
    assert.ok(!page._dialogFocus && !page.data.authMemberConfirmVisible && !page.data.showAuthRecoveryDialog, method);
    page.saveDetailMemberPassphrase();
    assert.equal(closures.length, 1);
    closures.shift()();
    assert.ok(page.data.authMemberConfirmVisible || page.data.showAuthRecoveryDialog, method);
    page.onDetailPassphraseInput(stale);
    if (page.data.showAuthRecoveryDialog) page.closeAuthRecoveryDialog();
    else page.closeAuthMemberConfirm();
    page.onDetailPassphraseInput(stale);
    assert.ok(page.data.detailHrPassphraseInput === draft);
    page.onDetailPassphraseInput(passphraseInput(page, 'fixture-next-draft'));
    assert.ok(page.data.detailHrPassphraseInput === 'fixture-next-draft');
  }
  event.currentTarget.dataset.id = 'local';
  page.saveDetailMemberPassphrase();
  page.requestAuthAccountFreeze(event);
  closures.shift()();
  assert.equal(page.data.authMemberConfirmAction, 'passphrase-save');
  page.closeAuthMemberConfirm();
});

test('成员详情重新打开与切人后忽略旧姓名和资料输入，二层确认期间下层输入不能修改已核对的值', async t => {
  const {page, closures} = memberActionFixture(t);
  const raw = (field, value) => ({currentTarget:{dataset:{field,memberSession:page.data.memberPassphraseSession}},detail:{value}});
  const oldName = raw('_name', '上一窗口');
  const oldExtra = raw('phone', 'old');
  page.data.detailHrValues = { _name: '模拟成员', phone: 'draft' };
  page.data.detailWritableFieldIds = ['phone'];
  const fire = () => { page.onDetailBasicFieldInput(oldName); page.onDetailProfileFieldInput(oldExtra); };
  page.saveDetailMemberPassphrase();
  fire(); closures.shift()(); fire();
  page.closeAuthMemberConfirm(); fire();
  assert.ok(!page.data['detailHrValues._name'] && !page.data['detailHrValues.phone']);
  page._hrProfileRawRows.push({id:'other',name:'模拟乙',personId:'someone'});
  page.loadDetailHrSecurity = async () => {};
  for(const hrId of ['sample','other']){
    const late = raw('_name', '旧值');
    page.closeHrPersonDetail();
    await page.openHrPersonDetail({currentTarget:{dataset:{hrId}}});
    page.onDetailBasicFieldInput(late);
    assert.ok(!page.data['detailHrValues._name']);
    page.onDetailBasicFieldInput(raw('_name','本次修改'));
    assert.equal(page.data['detailHrValues._name'],'本次修改');
    delete page.data['detailHrValues._name'];
  }
  const fields = content.split('\n').filter(line=>line.includes('="onDetailBasicFieldInput"') || line.includes('="onDetailProfileFieldInput"'));
  assert.ok(fields.length >= 10 && fields.every(line=>line.includes('data-member-session="{{memberPassphraseSession}}"')));
});

test('成员键盘回调在同人重开后失效，批量撤销仍保留原确认名单', async t => {
  const {page,closures} = memberActionFixture(t);
  const event = {currentTarget:{dataset:{hrId:'sample',id:'local'}}};
  page.requestAuthAccountFreeze(event);
  page.closeHrPersonDetail();
  page.loadDetailHrSecurity = async () => {};
  await page.openHrPersonDetail(event);
  page.toggleDetailPassphraseForm();
  assert.ok(page.data.showDetailPassphraseForm && !page.data.detailHrPassphraseInput);
  closures.shift()();
  assert.ok(!page.data.authMemberConfirmVisible);
  page.closeHrPersonDetail();
  page._openCredentialRevokeConfirm('verification', page._hrProfileRawRows, true);
  closures.shift()();
  let invoked = 0;
  page._revokeHrVerificationTargets = (targets, batch) => {
    assert.ok(batch && Object.isFrozen(targets));
    assert.equal(targets[0].personId,'local');
    invoked++;
  };
  page.confirmAuthMemberAction();
  page.confirmAuthMemberAction();
  assert.equal(invoked,1);
});

test('资料驳回先收起底层键盘，取消后不接收上一窗口的原因或口令事件', async t => {
  const { page, closures } = memberActionFixture(t);
  Object.assign(page.data,{canReviewHrProfile:true,detailCanReviewProfiles:true,loadingMap:{}});
  const event = value => ({currentTarget:{dataset:{rejectSession:page.data.profileRejectSession}},detail:{value}});
  const draft = page.data.detailHrPassphraseInput;
  const stale = passphraseInput(page,'old-event');
  page._dialogFocus={id:'member-passphrase',body:'member',timers:[]};
  page.rejectDetailHrProfile();
  assert.ok(!page._dialogFocus && !page.data.profileRejectVisible);
  page.saveDetailMemberPassphrase();
  assert.equal(closures.length,1);
  closures.shift()();
  assert.ok(page.data.profileRejectVisible && !page.data.authMemberConfirmVisible);
  page.onDetailPassphraseInput(passphraseInput(page,'late-event'));
  assert.ok(page.data.detailHrPassphraseInput === draft);
  const old = event('旧原因');
  page.onProfileRejectReasonInput(old);
  assert.equal(page.data.profileRejectReason,'旧原因');
  page.closeProfileRejectDialog();
  page.onProfileRejectReasonInput(old);
  page.onDetailPassphraseInput(stale);
  assert.ok(!page.data.profileRejectReason && page.data.detailHrPassphraseInput === draft);
  page.rejectDetailHrProfile(); closures.shift()();
  page.onProfileRejectReasonInput(old);
  assert.equal(page.data.profileRejectReason,'');
  page.onProfileRejectReasonInput(event('本次原因'));
  const calls=[];
  page.setLoading=(key,value)=>{page.data.loadingMap[key]=value;};
  page.callCloud=async(route,args)=>{calls.push({route,args});return {status:'success'};};
  page.loadHrProfileAdminData=async()=>{};
  await Promise.all([page.confirmProfileRejection(),page.confirmProfileRejection()]);
  assert.deepEqual(calls,[{route:'reviewHrProfileChange',args:{hrId:'sample',studentId:'',action:'reject',reason:'本次原因'}}]);
  assert.ok(!page.data.profileRejectVisible && !page.data.showHrPersonDetail);
  assert.ok(content.includes('data-reject-session="{{profileRejectSession}}"'));
});

test('资料驳回收键盘期间关闭成员详情，过期回调不能复开；列表入口保留原行为', t => {
  const {page,closures}=memberActionFixture(t);
  Object.assign(page.data,{canReviewHrProfile:true,detailCanReviewProfiles:true,loadingMap:{}});
  page.rejectDetailHrProfile();
  page.closeHrPersonDetail();
  closures.shift()();
  assert.ok(!page.data.profileRejectVisible);
  page.openProfileRejectDialog('','sample');
  assert.ok(page.data.profileRejectVisible);
  page.closeProfileRejectDialog();
  assert.ok(!page.data.profileRejectVisible);
});
