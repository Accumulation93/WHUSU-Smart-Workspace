'use strict';

const g=require('../../../../../utils/actionFeedback');
const stampCopy=require('../../../../../locales/zh-CN/stampAuthorization');
const b=require('../../../../../../../../utils/orgSession');
const{getErrorText,createResultError}=require('../../../../../../../../utils/api');

module.exports=Behavior({
behaviors:[require('../../../../../../../../utils/operationEvents').use('openStampGrants')],
data:{
stampCopy,stampLoadError:'',stampGrantVisible:false,stampGrantId:'',stampGrantContext:'',
stampGrantOptions:[],stampGrantValue:[],stampGrantLoading:false,stampGrantSaving:false,stampGrantError:''
},
methods:{
openStampGrants:function(f){
if(this.data.stampGrantSaving||this.data.stampLoadError)return;
const id=f.currentTarget.dataset.id;
const c=(this.data.stamps||[]).find(a=>a.id===id);
if(!this.canEditStampGrants(c))return g('changed');
const h=c.assignedPeople;
this.setData({
stampGrantVisible:true,stampGrantId:id,
stampGrantContext:stampCopy.editorContext(c.name)+'\n'+stampCopy.scope
+(h.some(a=> !a.available)?'\n'+stampCopy.invalidRemoved:''),
stampGrantValue:h.filter(a=>a.available).map(a=>a.assignmentId),
stampGrantOptions:[],stampGrantError:''
});
this.loadStampGrantCandidates();
},
canEditStampGrants:function(c){
const i=this.data.actionCapabilities||{};
return!!c&&Array.isArray(c.assignedPeople)&&(!this.data.authorizationEnforced
||(i['audit.stamps.update']===true&&i['audit.stampCandidates.read']===true));
},
loadStampGrantCandidates:async function(){
if(!this.data.stampGrantVisible)return;
const stampId=this.data.stampGrantId;
const e=b.beginRequest(this,'stampGrantCandidates');
this.setData({stampGrantLoading:true,stampGrantError:''});
try{
const d=await this.callCloud('listStampCandidates',{});
if(!b.isRequestCurrent(this,e)|| !this.data.stampGrantVisible||this.data.stampGrantId!==stampId)return;
if(d.status!=='success')throw createResultError(d,stampCopy.candidatesFailed);
this.setData({stampGrantOptions:d.candidates||[],stampGrantLoading:false});
}catch(error){
if(!b.isRequestCurrent(this,e)|| !this.data.stampGrantVisible||this.data.stampGrantId!==stampId)return;
this.setData({stampGrantLoading:false,stampGrantError:getErrorText(error,stampCopy.candidatesFailed)});
}
},
closeStampGrants:function(){
if(this.data.stampGrantSaving)return;
b.beginRequest(this,'stampGrantCandidates');
this.setData({stampGrantVisible:false,stampGrantId:'',stampGrantOptions:[],stampGrantValue:[],stampGrantError:''});
},
confirmStampGrants:async function(f){
if(!this.data.stampGrantVisible||this.data.stampGrantLoading||this.data.stampGrantSaving||this.data.stampGrantError)return;
const stampId=this.data.stampGrantId;
if(!this.canEditStampGrants((this.data.stamps||[]).find(a=>a.id===stampId)))return g('changed');
const assignmentIds=f.detail&&f.detail.keys;
if(!Array.isArray(assignmentIds))return g('invalid');
const e=b.beginRequest(this,'stampGrantSave');
this.setData({stampGrantSaving:true});
try{
const d=await this.callCloud('saveStampGrants',{stampId,assignmentIds});
if(!b.isRequestCurrent(this,e))return;
if(d.status!=='success')throw createResultError(d);
this.setData({stampGrantSaving:false});
this.closeStampGrants();
await this.loadStamps(stampCopy.saved);
}catch(error){
if(!b.isRequestCurrent(this,e))return;
this.setData({stampGrantSaving:false,stampGrantError:getErrorText(error,stampCopy.saveFailed)});
}
}
}
});
