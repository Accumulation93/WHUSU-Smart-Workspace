'use strict';

const appToast = require('../../../../utils/appToast');
const copy = require('../../../../locales/zh-CN/requestFeedback');

// 仅接受预先审定的原因，不把输入、异常或接口返回的原文传给弹框。
const reasons = {
  forbidden: copy.forbidden,
  changed: copy.referenceChanged,
  unavailable: copy.resourceUnavailable,
  read: copy.readFailed,
  rejected: copy.writeRejected,
  invalid: copy.invalidInput,
  unknown: copy.writeResultUnknown,
  natureName: require('../locales/zh-CN/assignmentNatures').nameRequired
};

module.exports = function showActionIssue(reason) {
  appToast.showModal({
    title: reason === 'unknown' ? copy.unknownTitle : copy.incompleteTitle,
    content: Object.prototype.hasOwnProperty.call(reasons, reason) ? reasons[reason] : copy.incompleteHelp,
    showCancel: false
  });
};
