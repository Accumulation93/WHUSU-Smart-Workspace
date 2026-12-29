'use strict';

const _0=require('../../../../../utils/actionFeedback');
const stampCopy=require('../../../../../locales/zh-CN/stampAuthorization');
const _1=require('../../../../../../../../utils/orgSession');
const{getErrorText,createResultError}=require('../../../../../../../../utils/api');

module.exports=Behavior({
data:{
stampCopy,stampLoadError:'',stampGrantVisible:false,stampGrantId:'',stampGrantContext:'',
stampGrantOptions:[],stampGrantValue:[],stampGrantLoading:false,stampGrantSaving:false,stampGrantError:''
},
methods:{
openStampGrants:function(_2){
if(this.data.stampGrantSaving||this.data.stampLoadError)return;
const id=_2.currentTarget.dataset.id;
const _3=(this.data.stamps||[]).find(_4=>_4.id===id);
if(!this.canEditStampGrants(_3))return _0('changed');
const _5=_3.assignedPeople;
this.setData({
stampGrantVisible:true,stampGrantId:id,
stampGrantContext:stampCopy.editorContext(_3.name)+'\n'+stampCopy.scope
+(_5.some(_4=> !_4.available)?'\n'+stampCopy.invalidRemoved:''),
stampGrantValue:_5.filter(_4=>_4.available).map(_4=>_4.assignmentId),
stampGrantOptions:[],stampGrantError:''
});
this.loadStampGrantCandidates();
},
canEditStampGrants:function(_3){
const _6=this.data.actionCapabilities||{};
return!!_3&&Array.isArray(_3.assignedPeople)&&(!this.data.authorizationEnforced
||(_6['audit.stamps.update']===true&&_6['audit.stampCandidates.read']===true));
},
loadStampGrantCandidates:async function(){
if(!this.data.stampGrantVisible)return;
const stampId=this.data.stampGrantId;
const _7=_1.beginRequest(this,'stampGrantCandidates');
this.setData({stampGrantLoading:true,stampGrantError:''});
try{
const _8=await this.callCloud('listStampCandidates',{});
if(!_1.isRequestCurrent(this,_7)|| !this.data.stampGrantVisible||this.data.stampGrantId!==stampId)return;
if(_8.status!=='success')throw createResultError(_8,stampCopy.candidatesFailed);
this.setData({stampGrantOptions:_8.candidates||[],stampGrantLoading:false});
}catch(error){
if(!_1.isRequestCurrent(this,_7)|| !this.data.stampGrantVisible||this.data.stampGrantId!==stampId)return;
this.setData({stampGrantLoading:false,stampGrantError:getErrorText(error,stampCopy.candidatesFailed)});
}
},
closeStampGrants:function(){
if(this.data.stampGrantSaving)return;
_1.beginRequest(this,'stampGrantCandidates');
this.setData({stampGrantVisible:false,stampGrantId:'',stampGrantOptions:[],stampGrantValue:[],stampGrantError:''});
},
confirmStampGrants:async function(_2){
if(!this.data.stampGrantVisible||this.data.stampGrantLoading||this.data.stampGrantSaving||this.data.stampGrantError)return;
const stampId=this.data.stampGrantId;
if(!this.canEditStampGrants((this.data.stamps||[]).find(_4=>_4.id===stampId)))return _0('changed');
const assignmentIds=_2.detail&&_2.detail.keys;
if(!Array.isArray(assignmentIds))return _0('invalid');
const _7=_1.beginRequest(this,'stampGrantSave');
this.setData({stampGrantSaving:true});
try{
const _8=await this.callCloud('saveStampGrants',{stampId,assignmentIds});
if(!_1.isRequestCurrent(this,_7))return;
if(_8.status!=='success')throw createResultError(_8);
this.setData({stampGrantSaving:false});
this.closeStampGrants();
await this.loadStamps(stampCopy.saved);
}catch(error){
if(!_1.isRequestCurrent(this,_7))return;
this.setData({stampGrantSaving:false,stampGrantError:getErrorText(error,stampCopy.saveFailed)});
}
}
}
});
