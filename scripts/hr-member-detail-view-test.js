'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

global.wx = { getStorageSync: () => '' };
global.Behavior = definition => definition;
const dateTime = require('../miniprogram/utils/dateTime');
const admin = require('../miniprogram/locales/zh-CN/generated/subpackages/scoring/pages/admin/admin');
const behavior = require('../miniprogram/subpackages/scoring/pages/admin/modules/hrInfoBehavior');
const governance = require('../miniprogram/subpackages/scoring/pages/admin/modules/authPersonnelBehavior');
const profiles = require('../miniprogram/subpackages/scoring/pages/admin/modules/hrProfileMigrationBehavior');
const orgSession = require('../miniprogram/utils/orgSession');
const appToast = require('../miniprogram/utils/appToast');
const template = fs.readFileSync(path.resolve(__dirname, '../miniprogram/subpackages/scoring/pages/admin/adminWorkbenchContent.wxml'), 'utf8');
const { normalizeDateTimeValue } = require('../server/src/utils/dateValue');

function host(values, fields, pendingValues = {}) {
  const writes = [];
  const stored = { ...values };
  return {
    ...governance.methods, ...behavior.methods, writes,
    data: { canBrowseHrInfo: true, authorizationEnforced: true, localeCopy: admin },
    setData(patch) {
      for (const [key, value] of Object.entries(patch)) {
        const parts = key.split('.');
        const last = parts.pop();
        parts.reduce((obj, item) => obj[item], this.data)[last] = value;
      }
    },
    async callCloud(route, args) {
      assert.equal(args.hrId, 'example-member');
      if (route === 'getHrPersonDetail') {
        return {
          status: 'success', profile: {}, template: { fields }, values: { ...stored }, pendingValues: { ...pendingValues },
          writableFieldIds: fields.filter(field => !field.locked).map(field => field.id)
        };
      }
      assert.equal(route, 'saveHrPersonFull');
      writes.push(args.profileValues);
      Object.assign(stored, args.profileValues);
      return { status: 'success' };
    },
    loadPersonIdentities() {}, loadHrProfileAdminData() {}, loadHrList() {},
    open() { return this.openHrPersonDetail({ currentTarget: { dataset: { hrId: 'example-member' } } }); },
    input(field, value, part) { this.onDetailProfileFieldInput({ currentTarget: { dataset: { field, part, memberSession: this.data.memberPassphraseSession } }, detail: { value } }); }
  };
}

for (const [offset, day, time] of [[-12,'2026-12-31','06:27'], [0,'2026-12-31','18:27'], [8,'2027-01-01','02:27'], [12,'2027-01-01','06:27']]) {
  test('成员日期时间按系统时区显示，改其他项后原值精确到秒并可回读 UTC' + offset, async () => {
    dateTime.setSystemTimezoneConfig(offset);
    const current = '2026-12-31T18:27:53Z';
    const page = host({ instant: current, note: 'A', locked: 'A' }, [
      { id:'instant', type:'datetime' }, { id:'note', type:'text' }, { id:'locked', type:'text', locked:true }
    ], { instant: '2026-12-31T18:38:03Z' });
    await page.open();
    const picker = page.data.detailFieldDateTimes.instant;
    assert.deepEqual(picker, { date:day, time, text:day+' '+time });
    const rows = page.data.detailHrComparisonRows;
    assert.equal(rows[0].effectiveValue, day+' '+time);
    assert.equal(rows[0].pendingValue, day+' '+time.slice(0,3)+'38');
    assert.equal(rows[0].changed, true);
    page.input('note', 'B');
    await page.saveHrPersonDetail();
    assert.deepEqual(page.writes, [{ instant:current, note:'B' }]);
    assert.equal(normalizeDateTimeValue(page.writes[0].instant), current);
    await page.open();
    assert.equal(page.data.detailHrValues.instant, current);
    assert.equal(page.data.detailHrValues.note, 'B');
    page.input('instant', time, 'time');
    assert.equal(page.data.detailHrValues.instant, current);
    page.input('instant', time.slice(0,3)+'41', 'time');
    await page.saveHrPersonDetail();
    assert.equal(page.writes[1].instant, '2026-12-31T18:41:00Z');
    await page.open();
    assert.equal(page.data.detailFieldDateTimes.instant.time, time.slice(0,3)+'41');
  });
}

test('文本、数字和序列中的日期样式不被改写，日期只改变展示格式，空待审值沿用原提示', async () => {
  dateTime.setSystemTimezoneConfig(8);
  const original = { code:'20261224', n:'20261225', choice:'2026-12-24', day:'2026-12-31', empty:'' };
  const page = host(original, [
    { id:'code', type:'text' }, { id:'n', type:'number' },
    { id:'choice', type:'sequence', options:['A','2026-12-24'] },
    { id:'day', type:'date' }, { id:'empty', type:'datetime' }
  ], { code:'20261225', day:'2027-01-01', empty:'' });
  await page.open();
  assert.deepEqual(page.data.detailHrValues, original);
  assert.equal(page.data.detailFieldValues.choice, 1);
  assert.equal(page.data.detailFieldDates.day, original.day);
  assert.equal(page.data.detailFieldDateTexts.day, '2026.12.31');
  assert.ok(template.includes('{{detailFieldDateTexts[item.id] || localeCopy.copy_9d1ff80fae}}'));
  assert.deepEqual(page.data.detailHrComparisonRows.map(row=>row.pendingValue), ['20261225','2027.01.01',admin.hrProfileNoValue]);
  assert.equal(page.data.detailHrPendingValues.day,'2027-01-01');
  page.input('day','2027-01-02');
  assert.equal(page.data.detailFieldDateTexts.day, '2027.01.02');
  await page.saveHrPersonDetail();
  assert.deepEqual(page.writes,[{ ...original,day:'2027-01-02' }]);
  await page.open();
  assert.equal(page.data.detailFieldDateTexts.day, '2027.01.02');
});

function memberEditor() {
  const page = host({}, []);
  const requests = [];
  page.loadPersonIdentities = behavior.methods.loadPersonIdentities;
  page.setLoading = (key,value) => { page.data.loadingMap = { [key]:value }; };
  page.callCloud = async (route,args) => {
    if (route === 'getHrPersonDetail') return {status:'success',profile:{name:'模拟成员'},values:{note:'原始资料'},
      template:{fields:[{id:'note',label:'补充资料'}]},writableFieldIds:['note']};
    if (route === 'listPersonIdentities') return { status:'success', organizations:[{
      organizationId:'org',hrId:args.hrId + '-local',canEditAssignments:true,canAddAssignment:true,assignments:[],
      dictionaries:{departments:[{id:'d',name:'部门'}],workGroups:[{id:'g',name:'组',departmentId:'d'}],
        assignmentNatures:[{id:'n',name:'性质'}],identities:[{id:'i',name:'身份',natureIds:['n']}]}
    }] };
    requests.push({route,args});
    return {status:page.rejected ? 'denied' : 'success'};
  };
  const open = hrId => page.openHrPersonDetail({currentTarget:{dataset:{hrId}}});
  const choose = (kind,index) => page['onMembershipAssignment'+kind+'Change']({
    currentTarget:{dataset:{assignmentSession:page.data.assignmentPickerSession}},detail:{value:String(index)}
  });
  function add() {
    page.startCreateMembershipAssignment({currentTarget:{dataset:{orgIndex:0}}});
    choose('Kind',0); choose('Identity',0); choose('Department',0); choose('WorkGroup',1);
  }
  return {page,requests,open,add};
}

function profileReader(t) {
  const { page, open } = memberEditor();
  Object.assign(page, profiles.methods);
  page.data.isSuperAdmin = true;
  const calls = [], dialogs = [];
  t.mock.method(appToast, 'showModal', options => dialogs.push(options));
  const read = page.callCloud;
  page.callCloud = async (name, args) => {
    if (name === 'getPersonOrgProfiles') {
      return new Promise((resolve, reject) => calls.push({ personId: args.personId, resolve, reject }));
    }
    const result = await read(name, args);
    if (name === 'getHrPersonDetail') {
      result.profile = { name: args.hrId, personId: 'person-' + args.hrId };
      result.values.note = 'local-' + args.hrId;
    }
    return result;
  };
  async function reply(index, value, personId = calls[index].personId) {
    const call = calls[index];
    if (value === 'error') call.resolve({ status: 'error' });
    else if (value === 'offline') call.reject(new Error('offline'));
    else call.resolve({
      status: 'success', personId,
      groups: [
        { orgId: 'local', orgName: 'org-' + value, isCurrent: true, fields: [] },
        { orgId: 'other', orgName: 'other', isCurrent: false, fields: [{ id: 'note', value, pendingValue: value }] }
      ]
    });
    await new Promise(resolve => setImmediate(resolve));
  }
  return {page, open, calls, dialogs, reply};
}

test('不同组织的生效与待审核日期时间使用同一系统时区，日期、文本、编号保持各自类型', async t => {
  const { page, open, calls } = profileReader(t);
  const read = page.callCloud;
  const instant = '2026-12-31T16:45:30.000Z';
  const fields = [
    {id: 'when', type: 'datetime', value: instant, pendingValue: instant},
    {id: 'day', type: 'date', value: '2026-12-31', pendingValue: '2027-01-01'},
    {id: 'note', type: 'text', value: '2026-12-31', pendingValue: '20261231'},
    {id: 'num', type: 'number', value: '20261231', pendingValue: '0'},
    {id: 'opt', type: 'sequence', value: '2026-12-31', pendingValue: ''}
  ];
  page.callCloud = async (name, args) => {
    const result = await read(name, args);
    if (name === 'getHrPersonDetail') {
      result.template.fields = fields;
      result.values = {when:instant};
    }
    return result;
  };
  for (const [offset, expected] of [[-12,'2026-12-31 04:45'], [0,'2026-12-31 16:45'], [8,'2027-01-01 00:45'], [12,'2027-01-01 04:45']]) {
    dateTime.setSystemTimezoneConfig(offset);
    await open('a');
    calls.at(-1).resolve({status:'success',personId:'person-a',groups:[{orgId:'other',fields}]});
    await new Promise(resolve => setImmediate(resolve));
    const other = page.data.otherOrgProfileGroups[0].fields;
    assert.equal(page.data.detailFieldDateTimes.when.text, expected);
    assert.equal(page.data.detailHrValues.when, instant);
    assert.deepEqual(other.map(field => [field.value, field.pendingValue]), [
      [expected,expected], ['2026.12.31','2027.01.01'], ['2026-12-31','20261231'], ['20261231','0'], ['2026-12-31','']
    ]);
    assert.equal(fields[0].value, instant);
  }
});

test('成员详情关闭、切人、读取失败均不保留上一位成员的跨组织资料，重试仅重读该成员', async t => {
  const {page, open, calls, dialogs, reply} = profileReader(t);
  const data = page.data;
  await open('a');
  await reply(0, 'first');
  page.toggleOrgProfileGroup({currentTarget:{dataset:{org:'current'}}});
  page.toggleOrgProfileGroup({currentTarget:{dataset:{index:0}}});
  assert.equal(data.otherOrgProfileGroups[0].expanded, true);
  page.closeHrPersonDetail();
  assert.deepEqual(data.otherOrgProfileGroups, []);
  assert.deepEqual(data.personOrgProfiles, []);
  assert.equal(data.personOrgProfilesPersonId, '');
  assert.equal(data.currentOrgName, '');
  assert.equal(data.orgProfileCurrentExpanded, true);
  const opening = open('b');
  assert.equal(data.detailHrValues._name, undefined);
  await opening;
  assert.equal(data.detailHrValues.note, 'local-b');
  assert.equal(data.personOrgProfilesLoading, true);
  assert.deepEqual(data.otherOrgProfileGroups, []);
  await reply(1, 'error');
  assert.equal(data.personOrgProfilesLoading, false);
  assert.deepEqual(data.otherOrgProfileGroups, []);
  assert.equal(data.detailHrValues.note, 'local-b');
  dialogs[0].success({confirm:true});
  assert.equal(calls[2].personId, 'person-b');
  await reply(2, 'second');
  assert.equal(data.otherOrgProfileGroups[0].fields[0].value, 'second');
  assert.equal(data.otherOrgProfileGroups[0].expanded, false);
  await open('c');
  assert.deepEqual(data.otherOrgProfileGroups, []);
  await reply(3, 'offline');
  assert.equal(data.personOrgProfilesLoading, false);
  await open('d');
  dialogs[1].success({confirm:true});
  assert.equal(calls.length, 5);
  await reply(4, 'wrong', 'person-c');
  assert.deepEqual(data.otherOrgProfileGroups, []);
  assert.equal(data.personOrgProfilesLoading, false);
  dialogs[2].success({confirm:false});
  assert.equal(calls.length, 5);
});

test('换人和同人重开后，旧请求不结束加载、不覆盖新内容、不提示旧错误', async t => {
  const {page, open, dialogs, reply} = profileReader(t);
  await open('a');
  page.closeHrPersonDetail();
  await open('b');
  page.closeHrPersonDetail();
  await open('b');
  await reply(1, 'old-b');
  assert.equal(page.data.personOrgProfilesLoading, true);
  assert.deepEqual(page.data.otherOrgProfileGroups, []);
  await reply(2, 'new-b');
  await reply(0, 'old-a');
  assert.equal(page.data.otherOrgProfileGroups[0].fields[0].value, 'new-b');
  assert.equal(page.data.currentOrgName, 'org-new-b');
  await open('a');
  page.closeHrPersonDetail();
  await reply(3, 'offline');
  assert.equal(page.data.personOrgProfilesLoading, false);
  assert.deepEqual(page.data.otherOrgProfileGroups, []);
  assert.equal(dialogs.length, 0);
});

test('切换工作角色、隐藏、撤权和同一详情重新查询后，过期响应不写入资料', async t => {
  const {page, open, calls, dialogs, reply} = profileReader(t);
  let contextId = 'a';
  t.mock.method(global.wx, 'getStorageSync', key => key === 'activeContextId' ? contextId : '');
  await open('a');
  contextId = 'b';
  await reply(0, 'old-context');
  assert.deepEqual(page.data.otherOrgProfileGroups, []);
  await open('b');
  page._pageVisible = false;
  await reply(1, 'hidden');
  assert.deepEqual(page.data.otherOrgProfileGroups, []);
  page._pageVisible = true;
  await open('c');
  page.data.isSuperAdmin = false;
  await reply(2, 'forbidden');
  assert.deepEqual(page.data.otherOrgProfileGroups, []);
  await open('d');
  assert.equal(calls.length, 3);
  page.data.isSuperAdmin = true;
  await open('d');
  page.openPersonOrgProfiles();
  await reply(3, 'offline');
  assert.equal(page.data.personOrgProfilesLoading, true);
  await reply(4, 'current');
  assert.equal(page.data.otherOrgProfileGroups[0].fields[0].value, 'current');
  const opening = open('e');
  orgSession.invalidateRequests(page);
  await opening;
  assert.equal(calls.length, 5);
  assert.deepEqual(page.data.otherOrgProfileGroups, []);
  assert.equal(dialogs.length, 0);
});

test('暂离时关闭尚未加载的详情，已编辑的资料保留，恢复权限后仅重新读取其他组织资料', async t => {
  const {page, open, calls, reply} = profileReader(t);
  const changePermission = (allowed, superAdmin) => {
    page._pageVisible = allowed;
    Object.assign(page.data, {hasPermission: allowed, isSuperAdmin: superAdmin});
    const observe = behavior.observers['hasPermission,isSuperAdmin,canBrowseHrInfo'];
    observe.call(page, allowed, superAdmin, true);
  };
  const opening = open('a');
  changePermission(false, false);
  await opening;
  assert.equal(page.data.showHrPersonDetail, false);
  assert.equal(page.data.loadingDetailHr, false);
  changePermission(true, true);
  assert.equal(calls.length, 0);
  await open('b');
  await reply(0, 'first');
  page.input('note', 'draft');
  changePermission(false, false);
  assert.deepEqual(page.data.otherOrgProfileGroups, []);
  changePermission(true, false);
  assert.equal(calls.length, 1);
  changePermission(true, true);
  assert.equal(calls.length, 2);
  assert.equal(calls[1].personId, 'person-b');
  await reply(1, 'second');
  assert.equal(page.data.otherOrgProfileGroups[0].fields[0].value, 'second');
  assert.equal(page.data.detailHrValues.note, 'draft');
});

test('任职草稿不随资料保存或切换成员带入下一人，保存必须属于本次组织内的成员', async () => {
  const {page,requests,open,add} = memberEditor();
  await open('a'); add();
  const old = page.data.membershipAssignmentForm;
  await page.saveHrPersonDetail();
  assert.ok(page.data.showHrPersonDetail && page.data.membershipAssignmentFormVisible);
  assert.equal(requests.length,0);
  await open('b');
  assert.ok(!page.data.membershipAssignmentFormVisible);
  add();
  page.data.membershipAssignmentForm = old;
  await page.saveMembershipAssignment();
  assert.equal(requests.length,0);
  page.cancelMembershipAssignmentEdit(); add();
  await page.saveMembershipAssignment();
  assert.deepEqual(requests,[{route:'saveMembershipAssignment',args:{
    id:'',hrId:'b-local',organizationId:'org',assignmentKind:'n',identityId:'i',departmentId:'d',workGroupId:'g'
  }}]);
});

test('任职保存失败保留草稿，取消与成功只收起任职并回到原位置，其他资料可独立保存', async () => {
  const {page,requests,open,add} = memberEditor();
  await open('a');
  page.input('note','待保存资料');
  page.onHrMemberBodyScroll({detail:{scrollTop:327}});
  add();
  page.onHrMemberBodyScroll({detail:{scrollTop:945}});
  page.rejected=true;
  await page.saveMembershipAssignment();
  assert.ok(page.data.showHrPersonDetail && page.data.membershipAssignmentFormVisible);
  assert.equal(page.data.membershipAssignmentForm.workGroupId,'g');
  page.cancelMembershipAssignmentEdit();
  assert.ok(page.data.showHrPersonDetail && !page.data.membershipAssignmentFormVisible);
  assert.equal(page.data.dialogFieldScroll.member,327);
  assert.equal(page.data.detailHrValues.note,'待保存资料');
  page.onHrMemberBodyScroll({detail:{scrollTop:412}});
  add();
  page.onHrMemberBodyScroll({detail:{scrollTop:956}});
  page.rejected=false;
  await page.saveMembershipAssignment();
  assert.ok(page.data.showHrPersonDetail && !page.data.membershipAssignmentFormVisible);
  assert.equal(page.data.dialogFieldScroll.member,412);
  assert.equal(page.data.detailHrValues.note,'待保存资料');
  await page.saveHrPersonDetail();
  assert.deepEqual(requests[2],{route:'saveHrPersonFull',args:{hrId:'a',profileValues:{note:'待保存资料'}}});
  assert.equal(page.data.showHrPersonDetail,false);
  const footer = template.indexOf('class="button-row detail-buttons ui-dialog-footer"');
  const saveAssignment = template.indexOf('catchtap="saveMembershipAssignment"');
  const saveProfile = template.indexOf('catchtap="saveHrPersonDetail"');
  assert.ok(footer > 0 && footer < saveAssignment && saveAssignment < saveProfile);
  assert.ok(template.slice(footer,saveAssignment).includes('membershipAssignmentFormVisible && !detailHrReadOnly'));
  assert.ok(template.slice(saveAssignment,saveProfile).includes('wx:else'));
  assert.equal(template.split('catchtap="cancelMembershipAssignmentEdit"').length,2);
});

// 同一页面可以直接切换成员。预览、确认与后续资料保存都必须属于原来那次详情。
function correctionFixture() {
  const {page,open,add} = memberEditor();
  const original = page.callCloud;
  const calls = [], stored = new Map();
  page.data.canGlobalAccountManage = true;
  page.data.currentOrganizationId = 'org';
  let wait;
  page.callCloud = async (route,args) => {
    if (route === 'getHrPersonDetail') {
      const detail = await original(route,args);
      const person = stored.get(args.hrId);
      if (person) {
        detail.profile.name = person.name;
        detail.values = person.profileValues;
      }
      return detail;
    }
    if (route === 'listPersonIdentities') return original(route,args);
    calls.push([route,args]);
    if (wait && wait.route === route) {
      const {promise} = wait;
      wait = null;
      return promise;
    }
    if (route === 'previewPersonIdentityCorrection') return preview(args.hrId);
    if (route === 'saveHrPersonFull') stored.set(args.hrId, args);
    return {status:'success'};
  };
  function preview(id, mergeRequired=false) {
    return {status:'success',preview:{
      personId:'person-' + id, version:1, current:{name:'模拟成员',studentId:''},
      proposed:{name:id+'-edit',studentId:''}, mergeRequired,
      conflictPerson:mergeRequired ? {personId:'other-'+id,version:2} : null
    }};
  }
  function hold(route) {
    let resolve, reject;
    const promise = new Promise((ok,failed) => {resolve=ok; reject=failed;});
    wait = {route,promise};
    return {resolve,reject};
  }
  function save() {
    const id = page.data.detailHrId;
    page.data.detailHrValues._name = id+'-edit';
    page.input('note',id+'-note');
    return page.saveHrPersonDetail();
  }
  function event() {
    return {currentTarget:{dataset:{correctionSession:page.data.personCorrectionSession}},detail:{value:['confirmed']}};
  }
  async function confirm(e=event()) {
    page.onPersonCorrectionConfirmChange(e);
    await page.confirmPersonCorrection(e);
  }
  return {page, open, add, preview, hold, save, confirm, event, calls};
}

test('更正预览迟到，不得在新成员的任职窗口提交上一个人的资料', async () => {
  const {page,open,add,preview,hold,save,confirm,calls} = correctionFixture();
  await open('a');
  const gate = hold('previewPersonIdentityCorrection');
  const saving = save();
  page.closeHrPersonDetail();
  await open('b'); add();
  gate.resolve(preview('a')); await saving;
  if (page.data.personCorrectionVisible) await confirm();
  assert.deepEqual(calls.map(([route])=>route), ['previewPersonIdentityCorrection']);
  assert.equal(page.data.detailHrId,'b');
  assert.equal(page.data.membershipAssignmentFormVisible,true);
  assert.equal(page.data.personCorrectionVisible,false);
  assert.equal(page.data.personCorrectionPreview,null);
  assert.deepEqual(page.data.personCorrectionProfileValues,{});
});

for (const late of ['resolve','reject']) {
  test('同人关闭后重开，前次预览不会覆盖新请求或释放新忙态 ' + late, async () => {
    const {page,open,preview,hold,save,confirm,calls} = correctionFixture();
    await open('a');
    const first = hold('previewPersonIdentityCorrection');
    const a = save(); page.closeHrPersonDetail();
    await open('a');
    const second = hold('previewPersonIdentityCorrection');
    const b = save();
    if (late === 'resolve') first.resolve(preview('obsolete')); else first.reject(new Error('offline'));
    await a;
    assert.equal(page.data.savingDetailHr,true);
    assert.equal(page.data.personCorrectionVisible,false);
    second.resolve(preview('a')); await b;
    assert.equal(page.data.personCorrectionPreview.personId,'person-a');
    assert.equal(page.data.savingDetailHr,false);
    await confirm();
    assert.deepEqual(calls.slice(2), [
      ['applyPersonIdentityCorrection',{hrId:'a',organizationId:'org',name:'a-edit',studentId:'',version:1}],
      ['saveHrPersonFull',{hrId:'a',name:'a-edit',studentId:'',profileValues:{note:'a-note'}}]
    ]);
    assert.equal(page.data.showHrPersonDetail,false);
    assert.equal(page.data.savingDetailHr,false);
    await open('a');
    assert.equal(page.data.detailHrValues._name,'a-edit');
    assert.equal(page.data.detailHrValues.note,'a-note');
  });
}

test('取消和重开预览后，旧勾选、关闭和确认均不能作用于新成员', async () => {
  const {page,open,event,save,confirm,calls} = correctionFixture();
  await open('a'); await save();
  const old = event();
  page.closePersonCorrection(old);
  await save(); await confirm(old);
  assert.equal(page.data.personCorrectionConfirmed,false);
  assert.equal(calls.length,2);
  await open('b');
  assert.equal(page.data.personCorrectionVisible,false);
  await save(); page.closePersonCorrection(old);
  assert.equal(page.data.personCorrectionVisible,true);
  await confirm(old);
  assert.equal(calls.length,3);
  assert.equal(page.data.personCorrectionConfirmed,false);
  await confirm();
  assert.equal(calls.at(-1)[1].hrId,'b');
});

for (const route of ['applyPersonIdentityCorrection','mergePersons','saveHrPersonFull']) {
  test('切人后旧写入不得继续保存其他资料、合并人员或关闭新窗口 ' + route, async () => {
    const {page,open,preview,hold,save,confirm,calls} = correctionFixture();
    await open('a');
    const load = hold('previewPersonIdentityCorrection');
    const start = save();
    load.resolve(preview('a', route !== 'applyPersonIdentityCorrection'));
    await start;
    const job = hold(route);
    const result = confirm();
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(calls.at(-1)[0],route);
    await open('b');
    const gate = hold('previewPersonIdentityCorrection');
    const next = save();
    const count = calls.length;
    job.resolve({status:'success'}); await result;
    assert.equal(calls.length,count);
    assert.equal(page.data.savingDetailHr,true);
    assert.equal(page.data.showHrPersonDetail,true);
    assert.equal(page.data.detailHrId,'b');
    gate.resolve(preview('b')); await next;
    assert.equal(page.data.personCorrectionPreview.personId,'person-b');
  });
}

test('组织变化或权限撤回后确认不会发出更正请求', async () => {
  for (const change of ['org','permission','invalidated']) {
    const {page,open,save,confirm,calls} = correctionFixture();
    await open('a'); await save();
    if (change === 'org') page.data.currentOrganizationId = 'another';
    if (change === 'permission') page.data.detailCanManagePeople = false;
    if (change === 'invalidated') require('../miniprogram/utils/orgSession').invalidateRequests(page);
    await confirm();
    assert.equal(calls.length,1,change);
  }
});

test('更正后写入资料的回调晚于新详情请求，不能解除新窗口忙态', async () => {
  const {page,open,hold,save,confirm,calls,preview} = correctionFixture();
  await open('a'); await save();
  const gate = hold('saveHrPersonFull');
  const result = confirm();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(calls.at(-1)[0],'saveHrPersonFull');
  await open('a');
  const second = hold('previewPersonIdentityCorrection');
  const next = save();
  gate.resolve({status:'success'}); await result;
  assert.equal(page.data.savingDetailHr,true);
  assert.equal(page.data.showHrPersonDetail,true);
  second.resolve(preview('a')); await next;
  assert.equal(page.data.personCorrectionVisible,true);
});

test('合并资料先保存，失败不合并，重新确认只发一次合并并读回名单', async () => {
  const {page,open,preview,hold,save,confirm,calls} = correctionFixture();
  const reads = [];
  page.loadHrList = () => reads.push('list');
  page.loadHrProfileAdminData = () => reads.push('profiles');
  await open('a');
  const ready = hold('previewPersonIdentityCorrection');
  const start = save();
  ready.resolve(preview('a',true)); await start;
  const failure = hold('saveHrPersonFull');
  const attempt = confirm();
  failure.resolve({status:'error'}); await attempt;
  assert.equal(calls.length,2);
  assert.equal(page.data.personCorrectionVisible,true);
  assert.equal(page.data.savingDetailHr,false);
  const retry = confirm();
  await confirm();
  await retry;
  assert.deepEqual(calls.slice(2),[
    ['saveHrPersonFull',{hrId:'a',name:'模拟成员',studentId:'',profileValues:{note:'a-note'}}],
    ['mergePersons',{sourcePersonId:'person-a',targetPersonId:'other-a',sourceVersion:1,targetVersion:2,organizationId:'org',confirmed:true}]
  ]);
  assert.equal(page.data.showHrPersonDetail,false);
  assert.equal(page.data.personCorrectionVisible,false);
  assert.equal(page.data.savingDetailHr,false);
  assert.deepEqual(reads,['list','profiles']);
});
