'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// 真实页面的动态 endpoint 与载荷，通过 JSON 边界进入真实路由及隔离 MySQL。
module.exports = async function submissionVenueMatrix({ call, venueId }) {
  const filename = path.resolve(__dirname, '../../../miniprogram/subpackages/venue/pages/venueManage/venueManage.js');
  let definition;
  let response;
  let endpoint;
  let requests = 0;
  definition = require('../../../scripts/lib/loadVenueManagementPage')({
    wx: { showModal(options) { options.success({ confirm: true }); } },
    require(name) {
      if (name.endsWith('/api')) return { showShortToast() {}, getErrorText: error => error.message,
        async callFunction(options) { requests++; endpoint = options.name; response = await call(endpoint, JSON.parse(JSON.stringify(options.data))); return response; } };
      if (name.includes('/locales/')) return require(path.resolve(path.dirname(filename), name));
      if (name.endsWith('/orgSession')) return {
        beginRequest(owner) { return { owner }; },
        isRequestCurrent(owner, request) { return request.owner === owner; }
      };
      return {};
    }
  });
  const page = {
    // 此矩阵继续验证旧授权的时间规则提交，不赋予参会名单写入资格。
    data: { rulesVisible: true, ruleEditorVisible: false, ruleEditorRevision: 0, ruleSaving: false,
      rulesVenueId: venueId, ruleEditId: '', bookingRules: [], approvalFlows: [],
      authorizationEnforced: false, activityParticipantState: 'unused', activityParticipantCanEdit: false },
    setData(patch) { Object.assign(this.data, patch); },
    refreshRules: definition.refreshRules,
    async loadOpenRules() {}, async loadActivityRules() {}, async loadApprovalFlow() {}, async loadBookingRules() {}
  };
  async function saveInEditor() {
    const before = requests;
    response = undefined;
    endpoint = '';
    const previous = page.data.ruleEditorRevision;
    const event = revision => ({ currentTarget: { dataset: { ruleRevision: revision } } });
    assert.equal(page.data.ruleEditorVisible, false);
    await definition.saveRule.call(page, event(previous));
    assert.equal(requests, before, '关闭后不能提交');
    page.setData({ ruleEditorVisible: true, ruleEditorRevision: previous + 1 });
    await definition.saveRule.call(page, event(previous));
    assert.equal(requests, before, '重新打开后忽略上一轮的保存事件');
    await definition.saveRule.call(page, event(page.data.ruleEditorRevision));
    assert.equal(requests, before + 1, '仅本轮编辑器可以发起一次保存');
    assert.ok(response, endpoint + ' 未收到响应');
    assert.equal(response.status, 'success', endpoint + ': ' + response.message);
    assert.equal(page.data.ruleEditorVisible, false);
    assert.equal(page.data.ruleSaving, false);
  }
  for (const type of ['open', 'activity', 'booking']) {
    page.data.ruleEditorType = type;
    page.data.ruleEditId = '';
    page.data.ruleForm = { name: '隔离规则', cycleType: 'weekly', cycleValues: [1, 3], timeStart: '09:00', timeEnd: '18:00', ruleType: 'admin' };
    await saveInEditor();
    const id = response.id;
    const suffix = type === 'open' ? 'Open' : type === 'activity' ? 'Activity' : 'Booking';
    assert.ok((await call('listVenue' + suffix + 'Rules', { venueId })).rules.some(item => item.id === id));
    page.data.ruleEditId = id;
    page.data.ruleForm.timeStart = '10:00';
    await saveInEditor();
    assert.equal(response.id, id);
    response = undefined;
    await definition.deleteRule.call(page, { currentTarget: { dataset: { type, id } } });
    assert.equal(response.status, 'success', endpoint + ': ' + response.message);
    assert.equal((await call('listVenue' + suffix + 'Rules', { venueId })).rules.length, 0);
    console.log('真实页面动态提交通过：' + suffix + 'Rule 新增/编辑/读取/删除');
  }
  page.data.ruleEditorType = 'booking';
  page.data.ruleEditId = '';
  page.data.ruleForm = { ruleType: 'flow', _flowSteps: [{ name: '部门审批', rules: [{ departmentScope: 'all', identityScope: 'all', workGroupScope: 'all' }] }, { name: '管理确认', rules: [] }] };
  page.data.allowUserSelectFlow = true;
  page.data.allowDesignateFirstFlow = true;
  page.data.allowDesignateNextFlow = false;
  const ids = [];
  for (let i = 0; i < 3; i++) {
    page.data.selectedFlowId = '';
    page.data.selectedFlowName = '隔离流程' + i;
    await saveInEditor();
    ids.push(response.flowId);
  }
  assert.equal(new Set(ids).size, 3);
  page.data.selectedFlowId = ids[1];
  page.data.selectedFlowName = '仅编辑第二条';
  await saveInEditor();
  assert.equal(response.flowId, ids[1]);
  const list = await call('listVenueApprovalFlows', { venueId });
  assert.equal(list.flows.length, 3);
  assert.equal(list.flows.find(item => item.id === ids[0]).name, '隔离流程0');
  assert.equal(list.flows.find(item => item.id === ids[1]).name, '仅编辑第二条');
  assert.ok(list.flows.every(item => item.steps.length === 2));
  for (const id of ids) assert.equal((await call('deleteVenueApprovalFlow', { venueId, flowId: id })).status, 'success');
  assert.equal((await call('listVenueApprovalFlows', { venueId })).flows.length, 0);
  console.log('真实页面动态提交通过：三条用户审批流程连续新增/独立编辑/完整步骤回读/逐条删除');
};
