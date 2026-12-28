const assert = require('assert');
process.env.DB_USER = process.env.DB_USER || 'test';
process.env.DB_PASSWORD = process.env.DB_PASSWORD || 'test';
const { buildFlowTimeline } = require('../../miniprogram/subpackages/venue/utils/flowTimeline');
const { prepareVenueBookingDetail } = require('../../miniprogram/subpackages/venue/utils/venueBookingDetail');
const { formatDetailTime } = require('../../miniprogram/utils/dateTime');
const { snapshotsForFlow } = require('../src/modules/venue/services/venueApprovalMultiFlow');

const snapshots = [
  { flowId: 'flow-a', stepIndex: 0, stepName: '初审', automatic: false, approverName: '甲' },
  { flowId: 'flow-a', stepIndex: 1, stepName: '复核', automatic: true, approverName: '甲' },
  { flowId: 'flow-b', stepIndex: 3, stepName: '其他路线', automatic: false, approverName: '乙' }
];

const timeline = buildFlowTimeline({
  flowId: 'flow-a',
  totalSteps: 2,
  currentStep: 2,
  isApproved: true,
  isRejected: false,
  flowSteps: [{ name: '初审' }, { name: '复核' }],
  snapshots
});

const historicalRole = {
  assignmentId: 'a', departmentId: 'd', identityCategoryId: 'i',
  identityCategoryName: 'Reviewer', departmentName: 'Planning', workGroupName: 'Planning',
  assignmentLabel: 'Reviewer · Planning · Planning'
};
function roleNode(role, extra = {}) {
  return buildFlowTimeline({ totalSteps: 1, isApproved: true, snapshots: [{
    stepIndex: 0, approverAssignmentId: 'a', approverAssignmentSnapshot: role, ...extra
  }] })[0];
}
const roleTags = [
  { kind: 'department', text: 'Planning' },
  { kind: 'workGroup', text: 'Planning' },
  { kind: 'identity', text: 'Reviewer' }
];
assert.deepStrictEqual(roleNode(historicalRole).approverAssignmentTags, roleTags);
assert.deepStrictEqual(roleNode(historicalRole, { directApproval: true }).approverAssignmentTags, roleTags);
assert.deepStrictEqual(roleNode({ ...historicalRole, assignmentLabel: '' }).approverAssignmentTags, roleTags);
assert.strictEqual(roleNode(historicalRole, { automatic: true }).approverAssignmentText, '');
assert.deepStrictEqual(roleNode(historicalRole, { automatic: true }).approverAssignmentTags, []);
assert.deepStrictEqual(roleNode(historicalRole, { approverAssignmentId: 'other' }).approverAssignmentTags, []);
assert.deepStrictEqual(roleNode({ ...historicalRole, departmentId: '' }).approverAssignmentTags, []);
assert.deepStrictEqual(roleNode({ ...historicalRole, workGroupName: '', workGroupId: 'removed',
  assignmentLabel: 'Reviewer · Planning' }).approverAssignmentTags, []);
const customLabel = 'Reviewer · Planning · Planning · Legacy role';
const customNode = roleNode({ ...historicalRole, assignmentLabel: customLabel });
assert.deepStrictEqual(customNode.approverAssignmentTags, []);
assert.strictEqual(customNode.approverAssignmentText, customLabel);
const partialDirect = roleNode({ assignmentLabel: customLabel }, { directApproval: true });
assert.deepStrictEqual(partialDirect.approverAssignmentTags, []);
assert.strictEqual(partialDirect.approverAssignmentText, customLabel);

assert.strictEqual(timeline.length, 2);
assert.strictEqual(timeline[0].approverName, '甲');
assert.strictEqual(timeline[1].isAutomatic, true);
assert.strictEqual(timeline[1].label, '自动通过');
assert.ok(timeline.every(function(item) { return item.approverName !== '乙'; }),
  '其他并行路线相同步骤序号不得覆盖当前路线');

const detail = prepareVenueBookingDetail({
  status: 'pending',
  approvalProgress: {
    flowId: 'flow-a',
    totalSteps: 5,
    currentStep: 2,
    isApproved: false,
    isRejected: false,
    flowSteps: [{ name: '一' }, { name: '二' }, { name: '三' }, { name: '四' }, { name: '五' }],
    snapshots
  }
});
assert.strictEqual(detail.approvalProgress.currentStep, 2,
  '其他路线的高步骤序号不得抬高当前路线进度');
assert.strictEqual(detail._flowTimeline[2].label, '待处理');
assert.strictEqual(detail._flowTimeline[2].meta, '', '待处理标签下不能重复等待审批');
assert.strictEqual(detail._flowTimeline[3].meta, '');

const firstAt = '2035-10-09T01:00:00Z';
const rejectedAt = '2035-10-09T02:00:00Z';
function rejectionTimeline(approvedAt) {
  return prepareVenueBookingDetail({
    status: 'rejected',
    approvalProgress: {
      flowId: 'flow-a', totalSteps: 3, currentStep: -1, isRejected: true, rejectStep: 1,
      snapshots: [
        { flowId: 'flow-a', stepIndex: 0, approvedAt: firstAt },
        { flowId: 'flow-a', stepIndex: 1, approvedAt, comment: '时间冲突', approverName: '丙',
          approverAssignmentId: 'a', approverAssignmentSnapshot: historicalRole },
        { flowId: 'flow-b', stepIndex: 1, approvedAt: firstAt, approverName: '乙' }
      ]
    }
  })._flowTimeline;
}
const rejected = rejectionTimeline(rejectedAt);
assert.deepStrictEqual(rejected.map(node => node.label), ['已通过', '已驳回', '未到达']);
assert.deepStrictEqual(rejected.map(node => node.meta), [formatDetailTime(firstAt), formatDetailTime(rejectedAt), '']);
assert.ok(rejected[1].meta);
assert.strictEqual(rejected[1].approvedAtText, rejected[1].meta);
assert.strictEqual(rejected[1].approverName, '丙');
assert.strictEqual(rejected[1].comment, '时间冲突');
assert.deepStrictEqual(rejected[1].approverAssignmentTags, roleTags);
for (const time of [undefined, '', 'not-a-date']) {
  const withoutTime = rejectionTimeline(time)[1];
  assert.strictEqual(withoutTime.label, '已驳回');
  assert.strictEqual(withoutTime.meta, '', '缺少有效处理时间时不再显示同义副行，也不能套用其他路线时间');
}

assert.deepStrictEqual(
  snapshotsForFlow(snapshots, 'flow-a').map(function(item) { return item.stepName; }),
  ['初审', '复核'],
  '详情接口不得把其他可选路线的处理记录混入当前路线'
);
assert.deepStrictEqual(
  snapshotsForFlow([{ stepIndex: 0, stepName: '旧版初审' }], 'flow-a').map(function(item) { return item.stepName; }),
  ['旧版初审'],
  '没有流程标识的单路线历史记录仍应正常展示'
);

console.log('场地审批时间轴流程隔离与自动通过展示测试通过');
