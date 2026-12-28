const appToast=require('../../../../utils/appToast');
const orgSession=require('../../../../utils/orgSession');
const{navigateToTrustedRoute}=require('../../../../utils/trustedNavigation');
const copy=require('../locales/zh-CN/signingEvidence');
const SLOT='__auditVerificationReport';

function open(result){
const app=getApp();
if(!app.globalData)app.globalData={};

app.globalData[SLOT]={json:JSON.stringify(result),snapshot:orgSession.getSnapshot(),expires:Date.now()+60000};
navigateToTrustedRoute('/subpackages/audit/pages/verificationReport/verificationReport',{
fail:function(){delete app.globalData[SLOT];appToast.showToast({title:copy.reportOpenFailed,icon:'none'});}
});
}
function take(){
const app=getApp();
const value=app.globalData&&app.globalData[SLOT];
if(app.globalData)delete app.globalData[SLOT];
if(!value||value.expires<Date.now()|| !orgSession.isCurrent(value.snapshot))return null;
return value;
}
module.exports={open,take};
