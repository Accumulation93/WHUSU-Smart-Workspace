'use strict';

const { createHash } = require('node:crypto');

function digest(fields) {
  return createHash('sha256').update(JSON.stringify(fields)).digest('hex');
}

function validEditCheck({ editVersion, editRequestId }) {
  if (editVersion === undefined) return editRequestId === undefined;
  return typeof editVersion === 'string' && /^[0-9a-f]{64}$/.test(editVersion)
    && (editRequestId === undefined
      || (typeof editRequestId === 'string' && /^[A-Za-z0-9_-]{16,96}$/.test(editRequestId)));
}

// 仅改附件或修订步骤时，申请主表的更新时间可能完全不变。步骤每次编辑
// 都用新编号；按编号固定顺序，避免详情和加锁查询的不同排序影响版本。
function submissionEditVersion(submission, steps, files) {
  const ordered = rows => rows.sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
  return digest([
    submission.org_id, submission.id, submission.status, submission.current_step_index,
    submission.title, submission.description, submission.type, submission.template_id,
    ordered(steps.map(step => [step.id, step.round, step.sort_order, step.status,
      step.template_step_id, step.step_name, step.action_type, step.allow_approver_designation])),
    ordered(files.map(file => [file.id, file.revision_round, file.sort_order, file.file_hash]))
  ]);
}

// 一次修改和它的事件在同一事务提交。回读时只核对原版本下那一次提交，
// 不借用另一设备的成功结果，也不把客户端提供的编号直接写入事件表。
function editEventId(submission, { editVersion, editRequestId }) {
  return digest(['audit-edit', submission.org_id, submission.id, editVersion, editRequestId]);
}

module.exports = { validEditCheck, submissionEditVersion, editEventId };
