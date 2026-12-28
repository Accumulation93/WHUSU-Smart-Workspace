'use strict';

const appToast=require('../../../../utils/appToast');
const copy=require('../../../../locales/zh-CN/requestFeedback');


const reasons={
forbidden:copy.forbidden,
changed:copy.referenceChanged,
unavailable:copy.resourceUnavailable,
read:copy.readFailed,
rejected:copy.writeRejected,
invalid:copy.invalidInput,
unknown:copy.writeResultUnknown,
natureName:require('../locales/zh-CN/assignmentNatures').nameRequired
};

module.exports=function showActionIssue(reason){
appToast.showModal({
title:reason==='unknown'?copy.unknownTitle:copy.incompleteTitle,
content:Object.prototype.hasOwnProperty.call(reasons,reason)?reasons[reason]:copy.incompleteHelp,
showCancel:false
});
};
