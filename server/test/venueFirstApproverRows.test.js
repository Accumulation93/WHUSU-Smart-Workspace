'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const root = path.resolve(__dirname, '../..');
const clone = value => JSON.parse(JSON.stringify(value));
const candidates = [{ personId: 'p1', name: '同名成员', assignment: {
  assignmentKind: 'A', assignmentNatureLabel: '专职',
  assignmentId: 'a1', departmentName: '办公室', identityCategoryName: '负责人', workGroupName: '会议服务组'
} }, { personId: 'p1', name: '同名成员', assignment: {
  assignmentKind: 'B', assignmentNatureLabel: '兼职',
  assignmentId: 'a2', assignmentLabel: '成员 · 联络部', departmentName: '联络部', identityCategoryName: '成员'
} }];
function evaluate(file, extras, resolver) {
  const absolute = path.join(root, file), localRequire = createRequire(absolute), module = { exports: {} };
  vm.runInNewContext(fs.readFileSync(absolute, 'utf8'), { module, exports: module.exports, console, ...extras,
    require(name) { return name.endsWith('/operationEvents') ? localRequire(name) : resolver(name, localRequire); }
  }, { filename: absolute });
  return module.exports;
}
const presentation = evaluate('miniprogram/subpackages/venue/utils/workContextPresentation.js', {}, (name, load) => name.includes('/locales/') ? load(name) : {});
let pickerDefinition;
evaluate('miniprogram/components/personnel-picker/personnel-picker.js', { Component(value) { pickerDefinition = value; }, clearTimeout }, (name, load) => {
  if (name.includes('/locales/') || name.endsWith('personnelPickerModel')) return load(name);
  return {};
});
function confirmPicker(options) {
  let result;
  const picker = { ...pickerDefinition.methods, data: clone(pickerDefinition.data),
    properties: { options, selectionLevel: 'assignment', multiple: true, value: ['a1', 'a2'] },
    setData(patch) { Object.assign(this.data, patch); },
    triggerEvent(event, detail) { assert.equal(event, 'confirm'); result = detail; }
  };
  picker._resetDraft();
  picker.confirmSelection();
  assert.deepEqual(clone(result.keys), ['a1', 'a2']);
  return result;
}
const confirmed = confirmPicker(presentation.decorateApproverCandidates(candidates));
let definition;
const calls = [], issues = [];
let activeRole = 'one', deferred, override;
const session = evaluate('miniprogram/utils/orgSession.js', { wx: { getStorageSync: key => key === 'activeContextId' ? activeRole : '' } },
  (name, load) => load(name));
evaluate('miniprogram/subpackages/venue/pages/venueBooking/venueBooking.js', { wx:{nextTick(){}}, Page(value) { definition = value; } }, (name, load) => {
  if (name.endsWith('/utils/orgSession')) return session;
  if (name.includes('/locales/') || name.endsWith('personnelPickerModel') || name.endsWith('/utils/venueApprovalAction')) return load(name);
  if (name.endsWith('/utils/workContextPresentation')) return presentation;
  if (name.endsWith('/utils/actionFeedback')) return reason => issues.push(reason);
  if (name.endsWith('/utils/api')) return { callFunction: async request => { calls.push(clone(request)); if (override) return override(request); return deferred || { status: 'success', id: 'booking', candidates }; }, showShortToast() {}, getErrorText() { return ''; } };
  if (name.endsWith('/utils/appToast')) return { showLoading() {}, hideLoading() {} };
  if (name.endsWith('/utils/dateTime')) return { ...load(name), getSystemDate: () => '2026-12-02', getSystemMinuteOfDay: () => 0 };
  return {};
});
const page = { ...definition, data: clone(definition.data), setData(value) { Object.assign(this.data, value); },
  _guardBookingEligibility: () => true, _validateRange: () => '', loadPendingCount() {}, _emitVenueChanged() {} };
async function verifyPendingPanel() {
  const base = 'miniprogram/subpackages/venue/components/pendingApprovals/pendingApprovals';
  const config = JSON.parse(fs.readFileSync(path.join(root, base + '.json'), 'utf8'));
  const table = config.usingComponents['readonly-person-table'];
  assert.ok(table);
  const markup = fs.readFileSync(path.join(root, base + '.wxml'), 'utf8');
  assert.ok(markup.includes('people="{{nextApproverSelections}}"'));
  assert.ok(markup.includes('catchtap="openNextApproverPicker"'));
  assert.ok(!markup.includes('nextApproverName'));
  const writes = [];
  let panel, roster;
  const options = ['办公室', '联络部'].map((departmentName, index) => ({ name: '同名成员', personId: 'p1',
    assignment: { assignmentId: 'a' + (index + 1), departmentName, assignmentLabel: '成员',
      assignmentNatureLabel: candidates[index].assignment.assignmentNatureLabel,
      identityCategoryName: '成员', workGroupName: '会议服务组' } }));
  evaluate(base + '.js', { Component(value) { panel = { ...value.methods, data: clone(value.data) }; } }, (name, load) => {
    if (name.endsWith('/utils/orgSession')) return session;
    if (name.includes('/locales/') || name.endsWith('/utils/venueApprovalAction')) return load(name);
    if (name.endsWith('/utils/workContextPresentation')) return presentation;
    if (name.endsWith('/utils/dateTime')) return { formatSystemClock: () => '12:00' };
    if (name.endsWith('/utils/eventBus')) return { emit() {} };
    if (name.endsWith('/utils/api')) return { showShortToast() {}, callFunction: async request => {
      if (request.name === 'listVenueApproverCandidates') return { status: 'success', candidates: options };
      writes.push(clone(request)); return { status: 'success' };
    } };
    return {};
  });
  evaluate('miniprogram' + table + '.js', { Component(value) { roster = value; } }, (name, load) => load(name));
  const target = { id: 'pending', approvalFlowId: 'flow', currentFlowId: 'flow', approvalCurrentStep: 0,
    flowSummary: [{ flowId: 'flow', allowDesignateNext: true, stepIndex: 0, totalSteps: 2 }] };
  let reads = 0;
  Object.assign(panel, { _isPageVisible: true, _guardApprovalContext: () => true, setData(patch) { Object.assign(this.data, patch); },
    loadData: async () => { reads++; } });
  panel.setData({ loaded: true, loading: false, pending: [target] });
  panel.openApprove({ currentTarget: { dataset: { id: target.id } } });
  await panel.openNextApproverPicker();
  assert.equal(panel.data.nextApproverPickerVisible, true);
  const selected = confirmPicker(panel.data.nextApproverCandidates);
  panel.confirmNextApprovers({ detail: selected });
  let rows;
  roster.observers['people, historicalPositionText'].call({ setData(patch) { rows = clone(patch.rows); } }, panel.data.nextApproverSelections);
  assert.deepEqual(rows.map(row => row.assignmentId), ['a1', 'a2']);
  for (const [i, row] of rows.entries()) {
    const tags = row.positions[0];
    assert.equal(tags.find(tag => tag.kind === 'nature').text, options[i].assignment.assignmentNatureLabel);
    assert.equal(tags.find(tag => tag.kind === 'department').text, options[i].assignment.departmentName);
    assert.equal(tags.find(tag => tag.kind === 'workGroup').text, '会议服务组');
  }
  await panel.openNextApproverPicker();
  panel.closeNextApproverPicker();
  assert.deepEqual(clone(panel.data.nextApproverAssignmentIds), ['a1', 'a2']);
  panel.confirmNextApprovers({ detail: { keys: [], items: [] } });
  assert.deepEqual(clone(panel.data.nextApproverAssignmentIds), ['a1', 'a2'], '取消后的确认不能清空已选岗位');
  await panel.openNextApproverPicker();
  panel.confirmNextApprovers({ detail: { keys: [], items: [] } });
  assert.equal(panel.data.nextApproverSelections.length, 0);
  assert.equal(panel.data.nextApproverAssignmentIds.length, 0);
  panel.confirmNextApprovers({ detail: selected });
  assert.equal(panel.data.nextApproverAssignmentIds.length, 0, '关闭后重复确认不能回写旧岗位');
  await panel.openNextApproverPicker();
  panel.confirmNextApprovers({ detail: selected });
  await panel.submitApproval();
  assert.equal(reads, 1);
  assert.deepEqual(writes, [{ name: 'approveVenueBookingStep', data: { id: 'pending', comment: '', flowId: 'flow', expectedStepIndex: 0, nextApproverAssignmentIds: ['a1', 'a2'] } }]);
  assert.equal(panel.data.nextApproverSelections.length, 0);
  assert.equal(panel.data.nextApproverAssignmentIds.length, 0);
}
const startForm = host => Object.assign(host.data, {
  bookingVisible: true, bookingVenueId: 'venue', selectedFlowId: 'flow', selectedFlowAllowDesignateFirst: true,
  approvalFlowOptions: [{ id: 'flow', allowDesignateFirst: true }, { id: 'other', allowDesignateFirst: true }]
});
function delayResponse() {
  let release;
  deferred = new Promise(resolve => { release = resolve; });
  return data => { deferred = null; release({ status: 'success', candidates, ...data }); };
}
async function verifyPickerLifecycle() {
  const host = { ...page, data: clone(definition.data), _guardApprovalContext: () => true, _boundVenueChanged() {},
    refreshManagementAccess() {}, _loadUserInfo() {}, _loadWorkContextState() {}, _initWeekStart() {}, loadVenues() {},
    loadPurposes() {}, startPolling() {}, stopPolling() {} };
  session.consume(host);
  startForm(host);
  let release = delayResponse();
  let read = host.openFirstApproverPicker();
  host.onBookingFlowSelect({ detail: { value: 1 } });
  release(); await read;
  assert.equal(host.data.firstApproverPickerVisible, false);
  assert.equal(host.data.approverCandidates.length, 0);
  release = delayResponse(); read = host.openFirstApproverPicker();
  host.closeBooking(); release(); await read;
  assert.equal(host.data.firstApproverPickerVisible, false);
  startForm(host);
  release = delayResponse(); read = host.loadApprovalFlowOptions('venue');
  host.closeBooking(); startForm(host);
  Object.assign(host.data, { bookingVenueId: 'other-venue', selectedFlowId: 'other' });
  release({ flows: [{ id: 'flow' }] }); await read;
  assert.equal(host.data.selectedFlowId, 'other');
  startForm(host);
  await host.openFirstApproverPicker();
  host.confirmFirstApprovers({ detail: confirmPicker(host.data.approverCandidates) });
  host.onBookingFlowSelect({ detail: { value: 0 } });
  assert.deepEqual(clone(host.data.firstApproverAssignmentIds), ['a1', 'a2']);
  await host.openFirstApproverPicker();
  activeRole = 'two'; host.onShow();
  assert.equal(host.data.firstApproverPickerVisible, false);
  assert.equal(host.data.approverCandidates.length, 0);
  assert.equal(host.data.firstApproverRows.length, 0);
  assert.equal(host.data.selectedFlowId, '');
  const target = { id: 'pending', currentFlowId: 'flow',
    flowSummary: [{ flowId: 'flow', allowDesignateNext: true, stepIndex: 0, totalSteps: 2 }] };
  const event = { currentTarget: { dataset: { id: target.id } } };
  Object.assign(host.data, { pending: [target], pendingLoaded: true, loading: false });
  host.openApprove(event);
  const count = calls.length;
  host.data.canDesignateNext = false;
  await host.openNextApproverPicker();
  assert.equal(calls.length, count);
  assert.deepEqual(issues, ['changed']);
  host.data.canDesignateNext = true;
  await host.openNextApproverPicker();
  host.data.canDesignateNext = false;
  host.confirmNextApprovers({ detail: confirmed });
  assert.equal(host.data.nextApproverPickerVisible, false);
  assert.equal(host.data.nextApproverAssignmentIds.length, 0);
  host.confirmNextApprovers({ detail: confirmed });
  assert.deepEqual(issues, ['changed', 'changed']);
  host.data.canDesignateNext = true;
  release = delayResponse(); read = host.openNextApproverPicker();
  host.closeApproval(); host.openReject(event);
  release(); await read;
  assert.equal(host.data.nextApproverPickerVisible, false);
  assert.equal(host.data.canDesignateNext, false);
  host.closeApproval(); host.openApprove(event); await host.openNextApproverPicker();
  assert.equal(host.data.nextApproverPickerVisible, true);
  activeRole = 'three'; host.onShow();
  assert.equal(host.data.nextApproverPickerVisible, false);
  assert.equal(host.data.nextApproverCandidates.length, 0);
}
async function verifyBookingDayChanges() {
  const host = { ...page, data: clone(definition.data), _boundVenueChanged() {},
    refreshManagementAccess() {}, _loadUserInfo() {}, _loadWorkContextState() {}, loadVenues() {},
    loadPurposes() {}, loadTimetable() {}, startPolling() {}, stopPolling() {}, _validateRange: definition._validateRange };
  session.consume(host);
  startForm(host);
  host.setData({ venues:[{id:'venue', name:'Room'}, {id:'next', name:'Next'}], bookingTitle:'Meeting',
    scheduleVisible:true, scheduleWeekStart:'2099-09-07', bookingStartDate:'2099-09-10' });
  await host.openFirstApproverPicker();
  host.confirmFirstApprovers({detail:confirmed});
  const days = [], writes = [];
  const date = value => host.onStartDateChange({detail:{value}});
  const finish = (index, start, dateOverride) => days[index].resolve({status:'success', dailySchedules:[{
    date: dateOverride || days[index].date, openSlots:[{timeStart:start, timeEnd:'21:00'}], activitySlots:[], bookedSlots:[]
  }]});
  const pending = [];
  override = request => {
    if (request.name === 'getVenueSchedule') {
      return new Promise(resolve => days.push({date:request.data.dateFrom, resolve}));
    }
    if (request.name === 'createVenueBooking') {
      writes.push(clone(request.data));
      return new Promise(resolve => pending.push(resolve));
    }
    throw Error(request.name);
  };
  try {
    const first = date('2099-09-11');
    const second = date('2099-09-12');
    finish(1,'16:00'); await second;
    finish(0,'08:00'); await first;
    assert.equal(host.data.bookingStartDate, '2099-09-12');
    assert.equal(host.data.bookingTimeStart, '16:00');
    const older = date('2099-09-13');
    const later = date('2099-09-14');
    finish(2,'08:00'); await older;
    await host.submitBooking();
    assert.equal(writes.length,0);
    finish(3,'17:00'); await later;
    host.onShow();
    assert.equal(host.data.bookingStartDate, '2099-09-14');
    assert.equal(host.data.bookingStartDateDisplay, host.data._dayData.date);
    assert.equal(host.data.scheduleWeekStart, '2099-09-07');
    assert.deepEqual(clone(host.data.firstApproverAssignmentIds), ['a1','a2']);
    assert.equal(host.data.bookingTimeStart,'17:00');
    const old = date('2099-09-15');
    host.closeBooking();
    host.setData({bookingVisible:true,bookingVenueId:'next',bookingTitle:'Next',bookingStartDate:'2099-09-16'});
    const current = host._loadScheduleForDate('2099-09-16','18:00');
    finish(5,'18:00');await current;
    finish(4,'08:00');await old;
    assert.equal(host.data.bookingTimeStart,'18:00');
    assert.equal(host.data._dayData.date,'2099-09-16');
    assert.equal(host.data.firstApproverRows.length,0);
    const malformed = date('2099-09-17');
    finish(6,'10:00','2099-09-18');await malformed;
    assert.equal(issues.pop(),'read');
    assert.equal(host.data._dayData.date,'2099-09-16');
    const submit = host.submitBooking();
    const again = host.submitBooking();
    host.closeBooking();
    assert.equal(host.data.bookingVisible,true);
    assert.equal(writes.length,1);
    assert.equal(writes[0].venueId,'next');
    assert.equal(writes[0].timeStart,'2099-09-16T18:00');
    assert.deepEqual(writes[0].firstApproverAssignmentIds,[]);
    pending[0]({status:'success', id:'new'});
    await Promise.all([submit,again]);
    assert.equal(host.data.bookingVisible,false);
    startForm(host);
    const oldRole=date('2099-09-19');
    activeRole='new-role';
    host.onShow();
    finish(7,'09:00');await oldRole;
    assert.equal(host.data._dayData,null);
    assert.equal(host.data.bookingVisible,false);
  } finally { override=null; calls.length=0; activeRole='one'; }
}

async function verifyFlowRetry() {
  const host={...page,data:clone(definition.data)};
  startForm(host);
  host.setData({bookingTitle:'Meeting',bookingTimeStart:'10:00',bookingTimeEnd:'11:00',bookingStartDate:'2099-09-12'});
  const queue=[];
  override = req => new Promise(resolve=>queue.push({name:req.name,resolve}));
  try {
    const reading=host.loadApprovalFlowOptions('venue');
    assert.equal(host.data.bookingFlowLoading,true);
    await host.submitBooking();
    queue[0].resolve({status:'forbidden'});
    await reading;
    assert.equal(issues.pop(),'read');
    assert.equal(host.data.bookingFlowFailed,true);
    await host.submitBooking();
    assert.equal(issues.pop(),'read');
    assert.equal(queue.length,1);
    const retry=host.retryBookingFlow();
    queue[1].resolve({status:'success',flows:[{id:'next',allowDesignateFirst:true}]});
    await retry;
    assert.equal(host.data.bookingFlowFailed,false);
    assert.equal(host.data.selectedFlowId,'next');
    assert.equal(queue.length,2);
    assert.ok(queue.every(row=>row.name==='getVenueApprovalFlowOptions'));
  } finally { override=null; calls.length=0; activeRole='one'; }
}

async function main() {
  await verifyBookingDayChanges();
  await verifyFlowRetry();
  await verifyPendingPanel();
  startForm(page);
  await page.openFirstApproverPicker();
  const picker = require('../../miniprogram/components/personnel-picker/personnelPickerModel');
  const options = picker.normalizeOptions(page.data.approverCandidates, 'assignment');
  assert.deepEqual(picker.filterOptions(options, { nature: '兼职' }).map(item => item.assignmentId), ['a2']);
  page.confirmFirstApprovers({ detail: confirmPicker(page.data.approverCandidates) });
  assert.deepEqual(clone(page.data.firstApproverAssignmentIds), ['a1', 'a2']);
  assert.deepEqual(clone(page.data.firstApproverRows).map(row => row.assignmentId), ['a1', 'a2']);
  assert.equal(page.data.firstApproverRows.length, 2);
  assert.deepEqual(clone(page.data.firstApproverRows).map(row => row.positions[0].assignmentNatureLabel), ['专职', '兼职']);
  assert.match(page.data.firstApproverRows[0].positions[0].label, /办公室/);
  assert.match(page.data.firstApproverRows[0].positions[0].label, /负责人/);
  assert.match(page.data.firstApproverRows[1].positions[0].label, /成员 · 联络部/);
  const before = clone(page.data.firstApproverRows);
  await page.openFirstApproverPicker();
  page.closeFirstApproverPicker();
  page.confirmFirstApprovers({ detail: { keys: [], items: [] } });
  assert.deepEqual(clone(page.data.firstApproverRows), before);
  Object.assign(page.data, { bookingVenueId: 'venue', bookingStartDate: '2035-10-10', bookingTimeStart: '09:00', bookingTimeEnd: '10:00', bookingTitle: 'Meeting', selectedFlowId: 'flow' });
  await page.submitBooking();
  assert.deepEqual(calls.filter(call => call.name === 'createVenueBooking').map(call => call.data.firstApproverAssignmentIds), [['a1', 'a2']]);
  assert.ok(!JSON.stringify(calls.find(call => call.name === 'createVenueBooking').data).includes('assignmentNatureLabel'));
  startForm(page);
  await page.openFirstApproverPicker();
  page.confirmFirstApprovers({ detail: confirmed });
  await page.openFirstApproverPicker();
  page.confirmFirstApprovers({ detail: { keys: [], items: [] } });
  assert.equal(page.data.firstApproverRows.length, 0);
  assert.equal(page.data.firstApproverAssignmentIds.length, 0);
  await page.openFirstApproverPicker();
  page.confirmFirstApprovers({ detail: { keys: ['a3'], items: [{ name: '结构化岗位', assignmentId: 'a3', identity: '成员', department: '联络部', workGroup: '服务组' }] } });
  assert.deepEqual(clone(page.data.firstApproverRows[0].positions[0]), { label: '', identityCategory: '成员', department: '联络部', workGroup: '服务组' });
  page.data.approvalFlowOptions = [{ id: 'other', name: 'Other flow', allowDesignateFirst: true }];
  page.onBookingFlowSelect({ detail: { value: 0 } });
  assert.equal(page.data.firstApproverRows.length, 0);
  assert.equal(page.data.firstApproverSelections.length, 0);
  assert.equal(page.data.firstApproverAssignmentIds.length, 0);
  let pendingReads = 0;
  Object.assign(page, { _guardApprovalContext: () => true, _buildPendingSignature: () => '', _formatTime: () => '12:00', loadPendingData: async () => { pendingReads++; } });
  const target = { id: 'pending', approvalFlowId: 'flow', currentFlowId: 'flow', approvalCurrentStep: 0,
    flowSummary: [{ flowId: 'flow', allowDesignateNext: true, stepIndex: 0, totalSteps: 2 }] };
  Object.assign(page.data, { loading: false, pendingLoaded: true, pendingLoadFailed: false, pending: [target] });
  page.openApprove({ currentTarget: { dataset: { id: 'pending' } } });
  assert.equal(page.data.canDesignateNext, true);
  assert.equal(page.data.nextApproverRows.length, 0);
  await page.openNextApproverPicker();
  assert.deepEqual(calls[calls.length - 1], { name: 'listVenueApproverCandidates', data: { bookingId: 'pending', flowId: 'flow' } });
  page.confirmNextApprovers({ detail: confirmPicker(page.data.nextApproverCandidates) });
  assert.deepEqual(clone(page.data.nextApproverRows).map(row => row.assignmentId), ['a1', 'a2']);
  assert.deepEqual(clone(page.data.nextApproverRows).map(row => row.positions[0].assignmentNatureLabel), ['专职', '兼职']);
  assert.match(page.data.nextApproverRows[0].positions[0].label, /办公室/);
  assert.match(page.data.nextApproverRows[1].positions[0].label, /成员 · 联络部/);
  const nextBefore = clone(page.data.nextApproverRows);
  await page.openNextApproverPicker();
  page.closeNextApproverPicker();
  page.confirmNextApprovers({ detail: { keys: [], items: [] } });
  assert.deepEqual(clone(page.data.nextApproverRows), nextBefore);
  await page.openNextApproverPicker();
  page.confirmNextApprovers({ detail: { keys: [], items: [] } });
  assert.equal(page.data.nextApproverRows.length, 0);
  assert.equal(page.data.nextApproverAssignmentIds.length, 0);
  await page.openNextApproverPicker();
  page.confirmNextApprovers({ detail: confirmed });
  page.onApprovalCommentInput({ detail: { value: 'Approved' } });
  await page.submitApproval();
  assert.deepEqual(calls[calls.length - 1], { name: 'approveVenueBookingStep', data: { id: 'pending', comment: 'Approved', flowId: 'flow', expectedStepIndex: 0, nextApproverAssignmentIds: ['a1', 'a2'] } });
  assert.equal(pendingReads, 1);
  assert.equal(page.data.pending.length, 0);
  page.data.pending = [target];
  target.flowSummary[0].stepIndex = 1;
  page.openApprove({ currentTarget: { dataset: { id: 'pending' } } });
  assert.equal(page.data.canDesignateNext, false);
  assert.equal(page.data.nextApproverRows.length, 0);
  assert.equal(page.data.nextApproverSelections.length, 0);
  assert.equal(page.data.nextApproverAssignmentIds.length, 0);
  page.openReject({ currentTarget: { dataset: { id: 'pending' } } });
  assert.equal(page.data.approvalAction, 'reject');
  await verifyPickerLifecycle();
  console.log('首位审批人真实候选、选择确认、岗位表、取消清空和提交参数检查通过');
  console.log('下一步审批人真实候选、同人多岗位、取消清空、末步隐藏及审批提交回读检查通过');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
