'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const root = path.resolve(__dirname, '../miniprogram/subpackages/venue');
const { prepareVenueBookingDetail } = require(path.join(root, 'utils/venueBookingDetail'));
const { buildFlowTimeline } = require(path.join(root, 'utils/flowTimeline'));
const read = file => fs.readFileSync(path.resolve(root, file), 'utf8');
const pageFile = 'pages/venueApprovalHistoryDetail/venueApprovalHistoryDetail.js';

function openHistory() {
  let page;
  const responses = [];
  const localRequire = createRequire(path.join(root, pageFile));
  vm.runInNewContext(read(pageFile), {
    Page(definition) { page = definition; },
    require(id) {
      if (id.endsWith('/utils/api')) return {
        async callFunction({ name, data }) {
          assert.equal(name, 'getVenueApprovalHistoryDetail');
          assert.equal(data.id, 'booking');
          return responses.shift();
        },
        getErrorText: () => 'unavailable',
        showShortToast() {}
      };
      if (id.endsWith('/utils/orgSession')) return { beginRequest: () => 1, isRequestCurrent: () => true };
      if (id.endsWith('/utils/navigationBarMetrics')) return { getNavigationBarMetrics: () => ({ totalHeight: 64 }) };
      return localRequire(id);
    }
  }, { filename: pageFile });
  page.setData = patch => Object.assign(page.data, patch);
  page.onLoad({ id: 'booking' });
  return { page, responses };
}

const progress = snapshots => ({ flowId: 'one', currentStep: -1, totalSteps: 2, rejectStep: 1,
  isRejected: true, flowSteps: [{ name: 'first' }, { name: 'last' }], snapshots });
const row = { stepIndex: 0, approverName: 'A', approvedAt: '2035-10-09T01:00:00Z', comment: 'Approved' };
const last = { stepIndex: 1, approverName: 'B', comment: 'Conflict' };
const history = snapshots => openHistory().page._prepareDetail({ approvalProgress: progress(snapshots) })._flowTimeline;

test('授权详情只接收本条记录，旧流程按明确的唯一序号恢复姓名、意见与时间', async () => {
  const { page, responses } = openHistory();
  const detail = { id: 'booking', approvalProgress: progress([last, row]) };
  responses.push({ status: 'success', detail }, { status: 'success', detail: { ...detail, id: 'another' } },
    { status: 'forbidden', detail });
  await page.loadDetail();
  const nodes = page.data.detail._flowTimeline;
  assert.deepEqual(nodes.map(node => [node.state, node.approverName, node.comment, node.hasDetails]),
    [['done', 'A', 'Approved', true], ['rejected', 'B', 'Conflict', true]]);
  assert.ok(nodes[0].approvedAtText);
  assert.equal(row.flowId, undefined);
  assert.equal(last.flowId, undefined);
  for (let i = 0; i < 2; i++) {
    await page.loadDetail();
    assert.equal(page.data.detail, null);
    assert.ok(page.data.errorText);
  }
});

test('混合快照只取有明确流程标识的本路线，普通借用详情仍严格匹配', () => {
  const nodes = history([row, { ...last, flowId: 'one' }, { ...last, flowId: 'two', approverName: 'C' }]);
  assert.equal(nodes[0].hasDetails, false);
  assert.equal(nodes[1].approverName, 'B');
  assert.equal(nodes[1].hasDetails, true);
  const normal = prepareVenueBookingDetail({ approvalProgress: progress([row, last]) });
  assert.ok(normal._flowTimeline.every(node => !node.hasDetails));
  assert.equal(history([{ step_index: '0', comment: 'old' }])[0].comment, 'old');
});

test('重复、冲突或非法步骤不可串入旧记录，空节点不显示查看详情', () => {
  for (const snapshots of [[row, row], [row, { ...last, stepIndex: 2 }], [row, { ...last, stepIndex: -1 }],
    [row, { ...last, step_index: 0 }], [row, null], [row, { ...last, stepIndex: '' }],
    [{ ...row, flowId: 'one', flow_id: 'two' }], [{ stepIndex: 0, comment: '  ' }]]) {
    assert.ok(history(snapshots).every(node => !node.hasDetails));
  }
  const pending = buildFlowTimeline({ totalSteps: 2, currentStep: 0, snapshots: [row, last] });
  assert.ok(pending.every(node => !node.hasDetails));
});

test('摘要时间、自动通过与岗位缺失不单独触发展开，保留审批人、真实岗位和意见', () => {
  const make = fields => buildFlowTimeline({ totalSteps: 1, isApproved: true, snapshots: [
    { stepIndex: 0, approvedAt: row.approvedAt, ...fields }
  ] })[0];
  for (const fields of [{}, { automatic: true, approverName: 'A' }, { approverIdentityType: 'user' },
    { approverName: '  ', comment: '\n' }, { approverAssignmentId: 'a' },
    { directApproval: true, approverAssignmentSnapshot: { assignmentLabel: '  ' } }]) {
    const node = make(fields);
    assert.equal(node.hasDetails, false);
    assert.ok(node.meta);
    assert.equal(node.meta, node.approvedAtText);
  }
  for (const fields of [{ approverName: 'A' }, { comment: 'OK' }, { automatic: true, comment: 'Reason' },
    { directApproval: true, approverAssignmentSnapshot: { assignmentLabel: 'Role' } },
    { approverAssignmentSnapshot: { assignmentId: 'a', identityCategoryId: 'r', departmentId: 'd', identityCategoryName: 'Role' } }]) {
    assert.equal(make(fields).hasDetails, true);
  }
});

test('场地各入口使用统一申请和流程标签，待处理与未到达分色，空节点不响应展开', () => {
  const css = read('../../styles/static-badges.wxss');
  const names = {
    danger: ['status-rejected', 'step-rejected'], success: ['status-approved', 'step-done'],
    warning: ['status-pending', 'step-active'], muted: ['status-cancelled', 'step-pending'],
    info: ['status-inUse', 'status-completed']
  };
  for (const [style, aliases] of Object.entries(names)) {
    const rule = css.split('}').find(block => block.includes('.ui-static-badge--' + style + ' {'));
    for (const alias of aliases) assert.ok(rule.includes('.ui-static-badge--' + alias + ','), alias);
  }
  const paths = ['pages/venueApprovalHistory/venueApprovalHistory', 'pages/myVenueBookings/myVenueBookings',
    'pages/venueBooking/venueBooking', 'pages/venueManage/venueManagementContent',
    'components/venueBookingDetail/venueBookingDetail', 'components/pendingApprovals/pendingApprovals'];
  const source = paths.map(file => read(file + '.wxml')).join('\n');
  const count = value => source.split(value).length - 1;
  assert.equal(count('ui-static-badge ui-static-badge--status-'), 8);
  assert.equal(count('<include src="../../templates/approvalFlowNode.wxml" />'), 4);
  const shell = read('templates/approvalFlowNode.wxml');
  assert.equal(shell.split('<include src="./approvalFlowContent.wxml" />').length - 1, 2);
  const detail = read('components/venueBookingDetail/venueBookingDetail.wxml');
  for (const markup of [shell, detail]) {
    assert.equal(markup.split('catchtap="toggleFlowNode"').length - 1, 1);
    assert.ok(markup.includes('<view wx:if="{{node.hasDetails}}" class="{{node.nodeClass}} '));
    assert.ok(markup.includes('<view wx:else class="{{node.nodeClass}}">'));
  }
  for (const markup of [read('templates/approvalFlowContent.wxml'), detail]) {
    assert.ok(markup.includes('ui-static-badge ui-static-badge--step-{{node.state}}'));
    assert.ok(markup.includes('wx:if="{{node.hasDetails}}" class="flow-expand-hint"'));
    assert.ok(markup.includes('wx:if="{{expandedNodeKey === node._key && node.hasDetails}}" class="flow-expand-detail"'));
    assert.ok(markup.includes('{{node.meta}}'));
    assert.ok(!markup.includes('{{node.approvedAtText}}'));
  }
});
