'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const home = require('../miniprogram/locales/zh-CN/home');
const personnel = require('../miniprogram/locales/zh-CN/adminPersonnel');
const feedback = require('../miniprogram/locales/zh-CN/requestFeedback');
const storage = { token: 'local', activeRole: 'user', activeOrgId: 'org-main', activeContextId: 'ctx1', activeOrgVersion: 1 };
const notices = [];
const writes = [];
const delayed = [];
let definition;
let db;
let delayRead;
let reads;
const flush = () => new Promise(resolve => setImmediate(resolve));
const respond = (options, data, statusCode = 200) => options.success({ statusCode, data: structuredClone(data) });

global.wx = {
  getStorageSync: key => storage[key],
  setStorageSync: (key, value) => { storage[key] = value; },
  removeStorageSync: key => { delete storage[key]; },
  nextTick: action => action(),
  setNavigationBarTitle() {},
  pageScrollTo() {},
  request(options) {
    const name = options.url.split('/api/')[1];
    if (name === 'submitUserHrProfile') return writes.push(options);
    if (name === 'getUserHrProfile') {
      reads++;
      return delayRead ? delayed.push(options) : respond(options, db);
    }
    if (name === 'getCurrentAuthorizationAccess') return respond(options, {
      status: 'success', mode: 'enforced', role: 'user', organizationId: storage.activeOrgId,
      contextId: storage.activeContextId, capabilities: [], grantedCapabilities: []
    });
    return respond(options, { status: 'success', devices: [], sessions: [], organization: { name: 'Test' } });
  }
};
global.Page = page => { definition = page; };
const auth = require('../miniprogram/utils/authContext');
auth.getRuntimeProfile = () => ({ id: 'local', contextId: storage.activeContextId, organizationId: storage.activeOrgId });
auth.getActiveWorkContext = () => ({ ...auth.getRuntimeProfile(), role: 'user' });
auth.refreshCatalog = async () => ({ status: 'success' });
auth.updateRuntimeProfile = (_, profile) => profile;
require('../miniprogram/utils/appToast').showToast = options => notices.push(options.title);
require('../miniprogram/utils/deviceMetadataReport').start = () => {};
require('../miniprogram/subpackages/workspace/pages/home/home.js');

async function enter(t, status = 'approved', mode = 'direct') {
  writes.length = notices.length = delayed.length = reads = 0;
  delayRead = false;
  db = {
    status: 'success', profile: { id: 'owner' },
    template: { id: 't', editMode: mode, fields: [
      { id: 'memo', label: 'Memo', type: 'text' },
      { id: 'when', label: 'Meeting', type: 'datetime' },
      { id: 'choice', label: 'Sequence', type: 'sequence', options: ['A', 'B'] },
      { id: 'date', label: 'Date', type: 'date' }
    ] },
    values: { memo: 'old', choice: 'A' }, pendingValues: status === 'pending' ? { memo: 'pending' } : {},
    reviewStatus: status, auditStatus: status, isComplete: true
  };
  const page = {
    ...definition, data: JSON.parse(JSON.stringify(definition.data)),
    setData(patch, callback) {
      for (const [path, value] of Object.entries(patch)) {
        const parts = path.split(/[.\[\]]/).filter(Boolean);
        const key = parts.pop();
        parts.reduce((node, part) => node[part], this.data)[key] = value;
      }
      if (callback) callback.call(this);
    }
  };
  t.after(() => page.onUnload());
  page.onLoad({ subApp: 'hr' });
  page.onShow();
  await flush();
  assert.equal(page.data.activeTab, 'profile');
  assert.equal(page.data.hrProfile.loaded, true);
  return page;
}
const ev = (index, value, part) => ({ currentTarget: { dataset: { index, part } }, detail: { value } });
const values = page => Object.fromEntries(page.data.hrProfile.template.fields.map(field => [field.id, field.value]));
function edit(page, reverse) {
  page.onHrProfileInput(ev(0, 'draft'));
  page.onHrProfileOptionChange(ev(2, '1'));
  page.onHrProfileDateChange(ev(3, '2026-12-30'));
  const date = ev(1, '2026-12-31', 'date');
  const time = ev(1, '16:30', 'time');
  for (const event of reverse ? [time, date] : [date, time]) page.onHrProfileDateTimeChange(event);
}
const expected = { memo: 'draft', when: '2026-12-31T08:30:00Z', choice: 'B', date: '2026-12-30' };
const resume = async page => { page.onHide(); page.onShow(); await flush(); };

for (const status of ['approved', 'rejected', 'pending', 'none']) {
  test('同一会话从后台返回保留四类草稿并重新读取状态 ' + status, async t => {
    const page = await enter(t, status, status === 'approved' ? 'direct' : 'audit');
    if (status === 'pending') assert.equal(values(page).memo, 'pending');
    edit(page, true);
    const initial = reads;
    await resume(page);
    assert.deepEqual(values(page), expected);
    assert.equal(reads, initial + 1);
    assert.deepEqual(notices, []);
  });
}

for (const mode of ['direct', 'audit']) {
  test('双击只提交一次，回执在后台返回，重新打开回读 ' + mode, async t => {
    const page = await enter(t, 'none', mode);
    edit(page, mode === 'audit');
    const submitted = page.submitHrProfile();
    await page.submitHrProfile();
    assert.equal(writes.length, 1);
    assert.equal(page.data.hrProfile.saving, true);
    page.onHrProfileInput(ev(0, 'late'));
    page.onHrProfileOptionChange(ev(2, '0'));
    page.onHrProfileDateChange(ev(3, '2026-11-15'));
    page.onHrProfileDateTimeChange(ev(1, '10:30', 'time'));
    assert.deepEqual(values(page), expected);
    assert.deepEqual(writes[0].data.values, expected);
    page.onHide();
    const initial = reads;
    const audit = mode === 'audit';
    db.reviewStatus = db.auditStatus = audit ? 'pending' : 'approved';
    db[audit ? 'pendingValues' : 'values'] = writes[0].data.values;
    respond(writes[0], { status: 'success', mode });
    await submitted;
    assert.equal(reads, initial);
    page.onShow();
    await flush();
    assert.deepEqual(values(page), expected);
    assert.equal(reads, initial + 1);
    assert.equal(page.data.hrProfile.saving, false);
    assert.equal(page.data.hrProfile.statusText, audit ? home.text.profileReviewPending : home.text.profileReviewApproved);
    assert.deepEqual(notices, []);
  });
}

test('只选时间时阻止丢弃，并且保留到下一次补齐日期', async t => {
  const page = await enter(t);
  page.onHrProfileDateTimeChange(ev(1, '16:30', 'time'));
  await resume(page);
  assert.equal(page.data.hrProfile.template.fields[1].displayTime, '16:30');
  await page.submitHrProfile();
  assert.deepEqual(notices, [home.format.missingProfileDate('Meeting')]);
  assert.equal(writes.length, 0);
  page.onHrProfileDateTimeChange(ev(1, '2026-12-31', 'date'));
  assert.equal(values(page).when, expected.when);
});

test('服务器更新原值或选项后只恢复仍有效的草稿，换岗后清空', async t => {
  const page = await enter(t);
  edit(page);
  db.values.memo = 'from-admin';
  db.template.fields[2].options = ['A', 'C'];
  await resume(page);
  assert.deepEqual(values(page), { ...expected, memo: 'from-admin', choice: 'A' });
  assert.deepEqual(notices, [home.text.profileDraftChanged]);
  page.onHide();
  storage.activeContextId = 'ctx2';
  storage.activeOrgVersion++;
  page.onShow();
  await flush();
  assert.deepEqual(values(page), { memo: 'from-admin', choice: 'A', when: '', date: '' });
});

test('旧读取迟到不覆盖新读取，切换成员后不保留旧草稿', async t => {
  const page = await enter(t);
  edit(page);
  delayRead = true;
  await resume(page);
  delayRead = false;
  db.profile.id = 'owner-2';
  await resume(page);
  respond(delayed[0], { ...db, values: { memo: 'late' } });
  await flush();
  assert.deepEqual(values(page), { memo: 'old', choice: 'A', when: '', date: '' });
});

for (const mode of ['direct', 'audit', undefined]) {
  test('保存成功但读取失败只允许重新加载 ' + mode, async t => {
    const page = await enter(t);
    edit(page);
    const submitted = page.submitHrProfile();
    const success = db;
    db = { status: 'unavailable' };
    respond(writes[0], { status: 'success', mode });
    await submitted;
    await flush();
    assert.ok(page.data.hrProfile.errorText);
    if (mode) assert.equal(page.data.hrProfile.errorText,
      mode === 'direct' ? home.text.profileSavedReadFailed : home.text.profileSubmittedReadFailed);
    else assert.equal(page.data.hrProfile.submissionConfirmed, true);
    await page.submitHrProfile();
    assert.equal(writes.length, 1);
    db = { ...success, values: expected };
    page.retryUserHrProfile();
    await flush();
    assert.deepEqual(values(page), expected);
    assert.equal(page.data.hrProfile.errorText, '');
  });
}

test('空提交可修正，字段变化和结果未知阻止重复写入', async t => {
  const page = await enter(t);
  const first = page.submitHrProfile();
  respond(writes[0], { status: 'invalid_params', code: 'self_profile_empty' });
  await first;
  assert.equal(notices.pop(), personnel.selfProfileEmpty);
  edit(page);
  const second = page.submitHrProfile();
  respond(writes[1], { status: 'forbidden', code: 'self_profile_form_changed' }, 403);
  await second;
  assert.equal(page.data.hrProfile.errorText, personnel.selfProfileFormChanged);
  await page.submitHrProfile();
  assert.equal(writes.length, 2);
  page.retryUserHrProfile();
  await flush();
  assert.deepEqual(values(page), expected);
  const third = page.submitHrProfile();
  writes[2].fail({ errMsg: 'request:fail' });
  await third;
  assert.equal(page.data.hrProfile.errorText, feedback.writeResultUnknown);
  await page.submitHrProfile();
  assert.equal(writes.length, 3);
});

test('管理员只选时间时保留草稿，资料项移除时禁止继续合并', async () => {
  global.Behavior = behavior => behavior;
  notices.length = 0;
  const orgSession = require('../miniprogram/utils/orgSession');
  const behavior = require('../miniprogram/subpackages/scoring/pages/admin/modules/hrInfoBehavior');
  const requests = [];
  const page = {
    ...behavior.methods, _hrPersonDetailRequestId: 1,
    data: {
      authorizationEnforced: true, detailCanManagePeople: true, canGlobalAccountManage: true,
      detailHrId: 'member', showHrPersonDetail: true, detailWritableFieldIds: ['meeting'],
      detailHrValues: {}, detailFieldDateTimes: {},
      detailHrTemplate: { fields: [{ id: 'meeting', label: 'Meeting', type: 'datetime' }] }
    },
    async callCloud(name, payload) {
      requests.push({ name, payload });
      return { status: 'invalid_params', code: 'member_profile_form_changed' };
    },
    setData(patch) {
      for (const [path, value] of Object.entries(patch)) {
        const [key, id] = path.split('.');
        if (id) this.data[key][id] = value;
        else this.data[key] = value;
      }
    }
  };
  const pick = (part, value) => page.onDetailProfileFieldInput({
    currentTarget: { dataset: { field: 'meeting', part } }, detail: { value }
  });
  pick('time', '16:30');
  await page.saveHrPersonDetail();
  assert.equal(notices.pop(), home.format.missingProfileDate('Meeting'));
  assert.deepEqual(requests, []);
  pick('date', '2026-12-31');
  await page.saveHrPersonDetail();
  assert.deepEqual(requests, [{ name: 'saveHrPersonFull', payload: { hrId: 'member', profileValues: { meeting: expected.when } } }]);
  assert.ok(personnel.memberProfileFormChanged);
  assert.equal(notices.pop(), personnel.memberProfileFormChanged);
  page._correctionTarget = {
    hrId: 'member', detailId: 1, organizationId: storage.activeOrgId,
    request: orgSession.beginRequest(page, 'hrPersonCorrection')
  };
  Object.assign(page.data, {
    personCorrectionVisible: true, personCorrectionConfirmed: true,
    personCorrectionPreview: { mergeRequired: true }, personCorrectionProfileValues: { meeting: expected.when }
  });
  await page.confirmPersonCorrection();
  assert.deepEqual(requests.map(entry => entry.name), ['saveHrPersonFull', 'saveHrPersonFull']);
  assert.equal(notices.pop(), personnel.memberProfileFormChanged);
  assert.equal(page.data.savingDetailHr, false);
});

test('成员资料写入中停止十种控件和六处触摸聚焦', () => {
  const source = fs.readFileSync(path.resolve(__dirname, '../miniprogram/subpackages/scoring/pages/admin/adminWorkbenchContent.wxml'), 'utf8');
  const controls = source.split('\n').filter(line =>
    line.includes('="onDetailBasicFieldInput"') || line.includes('="onDetailProfileFieldInput"'));
  assert.equal(controls.length, 10);
  for (const line of controls) {
    const condition = line.includes('onDetailBasicFieldInput') ? '!canGlobalAccountManage' : '!item.writable';
    const disabled = 'disabled="{{' + condition + ' || detailHrReadOnly || savingDetailHr}}"';
    assert.ok(line.includes(' ' + disabled));
    if (line.includes('<input ')) assert.ok(line.includes('data-kb-' + disabled));
  }
});
