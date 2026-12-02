'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const root = path.resolve(__dirname, '../..');
const model = require('../../miniprogram/components/personnel-picker/personnelPickerModel');
const clone = value => JSON.parse(JSON.stringify(value));
const candidates = [{ personId: 'p1', name: '同名成员', assignment: {
  assignmentId: 'a1', departmentName: '办公室', identityCategoryName: '负责人', workGroupName: '会议服务组'
} }, { personId: 'p1', name: '同名成员', assignment: {
  assignmentId: 'a2', assignmentLabel: '成员 · 联络部', departmentName: '联络部', identityCategoryName: '成员'
} }];
function evaluate(file, extras, resolver) {
  const absolute = path.join(root, file), localRequire = createRequire(absolute), module = { exports: {} };
  vm.runInNewContext(fs.readFileSync(absolute, 'utf8'), { module, exports: module.exports, console, ...extras,
    require(name) { return resolver(name, localRequire); }
  }, { filename: absolute });
  return module.exports;
}
const presentation = evaluate('miniprogram/subpackages/venue/utils/workContextPresentation.js', {}, (name, load) => name.includes('/locales/') ? load(name) : {});
const normalized = model.normalizeOptions(presentation.decorateApproverCandidates(candidates), 'assignment');
let pickerDefinition;
evaluate('miniprogram/components/personnel-picker/personnel-picker.js', { Component(value) { pickerDefinition = value; } }, (name, load) => {
  if (name.includes('/locales/') || name.endsWith('personnelPickerModel')) return load(name);
  return {};
});
let confirmed;
pickerDefinition.methods.confirmSelection.call({ properties: {}, data: { draftKeys: ['a1', 'a2'], selectedItems: normalized }, triggerEvent(event, detail) { assert.equal(event, 'confirm'); confirmed = detail; } });
let definition;
const calls = [];
evaluate('miniprogram/subpackages/venue/pages/venueBooking/venueBooking.js', { Page(value) { definition = value; } }, (name, load) => {
  if (name.includes('/locales/') || name.endsWith('personnelPickerModel')) return load(name);
  if (name.endsWith('/utils/api')) return { callFunction: async request => { calls.push(clone(request)); return { status: 'success', id: 'booking' }; }, showShortToast() {}, getErrorText() { return ''; } };
  if (name.endsWith('/utils/dateTime')) return { getSystemDate: () => '2026-12-02', getSystemMinuteOfDay: () => 0 };
  return {};
});
const page = { ...definition, data: clone(definition.data), setData(value) { Object.assign(this.data, value); },
  _guardBookingEligibility: () => true, _validateRange: () => '', loadPendingCount() {}, _emitVenueChanged() {} };
async function main() {
  page.confirmFirstApprovers({ detail: confirmed });
  assert.deepEqual(clone(page.data.firstApproverAssignmentIds), ['a1', 'a2']);
  assert.deepEqual(clone(page.data.firstApproverRows).map(row => row.assignmentId), ['a1', 'a2']);
  assert.equal(page.data.firstApproverRows.length, 2);
  assert.match(page.data.firstApproverRows[0].positions[0].label, /办公室/);
  assert.match(page.data.firstApproverRows[0].positions[0].label, /负责人/);
  assert.match(page.data.firstApproverRows[1].positions[0].label, /成员 · 联络部/);
  const before = clone(page.data.firstApproverRows);
  page.closeFirstApproverPicker();
  assert.deepEqual(clone(page.data.firstApproverRows), before);
  Object.assign(page.data, { bookingVenueId: 'venue', bookingStartDate: '2035-10-10', bookingTimeStart: '09:00', bookingTimeEnd: '10:00', bookingTitle: 'Meeting', selectedFlowId: 'flow' });
  await page.submitBooking();
  assert.deepEqual(calls[0].data.firstApproverAssignmentIds, ['a1', 'a2']);
  page.confirmFirstApprovers({ detail: { keys: [], items: [] } });
  assert.equal(page.data.firstApproverRows.length, 0);
  assert.equal(page.data.firstApproverAssignmentIds.length, 0);
  page.confirmFirstApprovers({ detail: { keys: ['a3'], items: [{ name: '结构化岗位', assignmentId: 'a3', identity: '成员', department: '联络部', workGroup: '服务组' }] } });
  assert.deepEqual(clone(page.data.firstApproverRows[0].positions[0]), { label: '', identityCategory: '成员', department: '联络部', workGroup: '服务组' });
  page.data.approvalFlowOptions = [{ id: 'other', name: 'Other flow', allowDesignateFirst: true }];
  page.onBookingFlowSelect({ detail: { value: 0 } });
  assert.equal(page.data.firstApproverRows.length, 0);
  assert.equal(page.data.firstApproverSelections.length, 0);
  assert.equal(page.data.firstApproverAssignmentIds.length, 0);
  console.log('首位审批人真实候选、选择确认、岗位表、取消清空和提交参数检查通过');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
