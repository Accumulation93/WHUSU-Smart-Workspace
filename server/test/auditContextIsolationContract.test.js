'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const workContextView = require('../../miniprogram/subpackages/audit/utils/workContextView');

assert.strictEqual(workContextView.normalizeSnapshot({ role: 'admin', adminGrantId: 'grant' }).isAdministrativeContext, true);
assert.strictEqual(Boolean(workContextView.normalizeSnapshot({ role: 'user' }).isAdministrativeContext), false);
assert.strictEqual(workContextView.normalizeSnapshot({ identity: 'Chair', department: 'Committee' }).assignmentLabel, 'Chair · Committee');
assert.strictEqual(Boolean(workContextView.normalizeSnapshot({ role: 'admin', assignmentId: 'recorded' }).isAdministrativeContext), false);

const routeSource = fs.readFileSync(path.resolve(
  __dirname,
  '../src/modules/audit/routes/auditUser.js'
), 'utf8');
const signatureSource = fs.readFileSync(path.resolve(
  __dirname,
  '../src/modules/audit/routes/auditSignature.js'
), 'utf8');
const adminRouteSource = fs.readFileSync(path.resolve(
  __dirname,
  '../src/modules/audit/routes/auditAdmin.js'
), 'utf8');
const fileSource = fs.readFileSync(path.resolve(
  __dirname,
  '../src/modules/audit/utils/fileSecurity.js'
), 'utf8');
const modelSource = fs.readFileSync(path.resolve(
  __dirname,
  '../src/modules/audit/models/auditSubmission.js'
), 'utf8');

const detailRoute = routeSource.slice(
  routeSource.indexOf('async function readSubmissionDetail('),
  routeSource.indexOf('// ═══════════════════════════════════════════════════\n// Approval Actions')
);
assert(!detailRoute.includes("req.get('X-Role')"),
  '审批详情不得用客户端请求头角色判定管理员权限');
assert(detailRoute.includes('await resolveCurrentActor(req, conn)')
  && detailRoute.split('await readSubmissionDetail(req, conn, orgId, submissionId, authorizationReference)').length === 3,
  '审批详情必须在两次独立读取时都使用认证中间件确认的当前工作角色');
assert(routeSource.includes('submittedAssignmentId: actorContext.assignment.assignment_id'),
  '我的申请和未读游标必须按当前岗位过滤');
assert(modelSource.includes("'$.assignmentId'"),
  '岗位筛选必须兼容不可变提交岗位快照');
assert(fileSource.includes('submissionMatchesSubmitterAssignment')
  && fileSource.includes("event_type IN ('approve', 'reject')")
  && fileSource.includes("assignmentSqlExpression('e', 'handled_step')"),
  '附件访问必须按提交或处理时的具体岗位授权');
assert(!signatureSource.includes("req.get('X-Role')")
  && signatureSource.includes('resolveActorAssignmentForUpdate'),
  '签名管理必须使用当前有效岗位，不能回退到请求头或 openid 映射');
assert(routeSource.includes("['audit', submissionId, currentRound, step.sort_order, 'progress']")
  && routeSource.includes("['audit', submissionId, step.round || 1, step.sort_order, 'rejected']"),
  '通知幂等键必须包含轮次和步骤，重提后同一步通知不得被旧轮次吞掉');
assert(routeSource.includes('flowTemplateModel.getByIdForUpdate(templateId, conn)')
  && adminRouteSource.includes('flowTemplateModel.getByIdForUpdate(id, conn)')
  && adminRouteSource.includes('validateStepShape'),
  '模板保存、发起和编辑必须锁定同一模板版本并严格校验步骤');

// 审批入口只能按“当前待处理步骤是否由当前岗位负责”显示：
// userIsApprover 代表参与过这条申请（含历史处理），不能用来显示通过/驳回。
const detailRouteSource = routeSource.slice(
  routeSource.indexOf("router.post('/getSubmissionDetail'"),
  routeSource.indexOf('// ═══════════════════════════════════════════════════\n// Approval Actions')
);
assert(detailRouteSource.includes('canApproveCurrentStep'),
  '审批详情必须返回当前步骤是否由当前岗位负责的结论');
assert(detailRouteSource.includes('currentPendingStep')
  && detailRouteSource.includes('await checkStepAuthorization(currentPendingStep, submission, detailAssignment, conn)'),
  '当前步骤审批入口必须复用 approveStep 的同一授权判断');
assert(!/canApproveCurrentStep\s*[:=]\s*(isApprover|hasHistoricalApprovalEvent|Boolean\(isApprover\))/.test(detailRouteSource),
  '不得用历史审批身份代替当前步骤授权');

const submissionWxml = fs.readFileSync(path.resolve(
  __dirname,
  '../../miniprogram/subpackages/audit/pages/submissionDetail/submissionDetail.wxml'
), 'utf8');
const submissionJs = fs.readFileSync(path.resolve(
  __dirname,
  '../../miniprogram/subpackages/audit/pages/submissionDetail/submissionDetail.js'
), 'utf8');
assert(!submissionWxml.includes('userIsApprover'),
  '审批页面不得再用 userIsApprover 决定是否显示通过/驳回入口');
assert(submissionWxml.includes("wx:if=\"{{!editMode && submission.status === 'in_progress' && activeApprovalStepId && ((hasActiveAssignment && canApproveCurrentStep) || directStepId)}}\""),
  '普通审批卡必须有当前工作角色的步骤授权，直批单独判断');
assert(submissionWxml.includes("expanded: false, canApprove: !directStepId && hasActiveAssignment && canApproveCurrentStep && node.id === activeApprovalStepId && !editMode && submission.status === 'in_progress'}}")
  && submissionWxml.includes("wx:if=\"{{canApprove && node.flowNodeClass === 'flow-node-active'}}\""),
  '仅在非编辑、审批进行中且当前岗位获准处理的同一活动步骤展示普通审批操作，直批不得复用');
assert(submissionJs.includes('canApproveCurrentStep: Boolean(res.canApproveCurrentStep && this.data.hasActiveAssignment)'),
  '前端必须直接采用服务端返回的当前步骤授权结论');

console.log('审核岗位隔离、角色认证、附件与通知契约测试通过');
