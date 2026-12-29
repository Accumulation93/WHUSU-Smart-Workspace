const appToast=require('../../../../../../../../utils/appToast');
const _0=require('../../../../../utils/actionFeedback');
const _1=require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/identityBehavior');


const _2=require('./adminUtils');
const{emptyIdentityForm}=_2;
const _3=require('../../../../../../../../utils/orgSession');
const _4=require('../../../../../locales/zh-CN/adminPersonnel');
const{createResultError,getErrorText}=require('../../../../../../../../utils/api');
const relationCopy=require('../../../../../../../../locales/zh-CN/identityNatureRelations');

module.exports=Behavior({
data:{relationCopy,identityRelationEnabled:false,identityNatureOptions:[],identityNatureSelection:{},identityNatureFilter:'',identityVisibleList:[],identityActionNotice:'',identityPreview:null,identityDescriptionChoice:'',identityForceStage:false},
methods:{
onIdentityManagerAction(_5){
const _6=_5.detail||{};
const _7=['retryIdentityList','onIdentityNatureFilter','toggleIdentityNature','onIdentityFieldInput','saveIdentity','startCreateIdentity','editIdentity','deleteIdentity','closeIdentityPreview','chooseIdentityDescription','confirmIdentityPreview'];
if(_7.indexOf(_6.action)<0)return;
return this[_6.action]({currentTarget:{dataset:_6.dataset||{}},detail:{value:_6.value}});
},
_identityNatureNames(ids){return(ids||[]).map(id=>(this.data.identityNatureOptions||[]).find(_8=>_8.id===id)).filter(Boolean).map(_8=>_8.name).join(' · ');},
_refreshIdentityRows(){
const _9=this.data.identityNatureFilter;
const _a=this.data.authorizationEnforced?this.data.managedIdentityList:this.data.identityList;
this.setData({identityVisibleList:(_a||[]).map((row,_b)=>Object.assign({},row,{sourceIndex:_b,natureText:this._identityNatureNames(row.natureIds)||relationCopy.pending})).filter(row=> !_9||(_9==='pending'? !(row.natureIds||[]).length:(row.natureIds||[]).indexOf(_9)>=0))});
},
onIdentityNatureFilter(e){this.setData({identityNatureFilter:e.currentTarget.dataset.id||''});this._refreshIdentityRows();},
toggleIdentityNature(e){
if(this.data.loadingMap.saveIdentity)return;
const id=e.currentTarget.dataset.id;
const _c=(this.data.identityForm.natureIds||[]).slice();
const _b=_c.indexOf(id);
if(_b>=0)_c.splice(_b,1);else _c.push(id);
this.setData({'identityForm.natureIds':_c,identityNatureSelection:_c.reduce((_d,_e)=>{_d[_e]=true;return _d;},{}),identityActionNotice:''});
},
async loadIdentityList(){
const _f=this.data.authorizationEnforced&&this.data.activeTab==='identities';
const _g=_3.beginRequest(this,'identityList');
this.setLoading('identities',true);
try{
const _d=_f?await this.callCloud('listAuthorizedDictionary',{kind:'identity'}):await this.callCloud('listIdentities');
if(!_3.isRequestCurrent(this,_g))return;
if(_d.status!=='success'){
throw createResultError(_d,_4.dictionaryLoadFailed.identities.description);
}
this.setData({
[_f?'managedIdentityList':'identityList']:_f?_d.list||[]:_d.identities||[]
});
if(this.data.activeTab==='identities')this.setData({identityNatureOptions:_d.natureOptions||[],identityRelationEnabled:_d.relationEnabled===true,identityNatureFilter:_d.relationEnabled===true?this.data.identityNatureFilter:''});
this._refreshIdentityRows();
this.setDictionaryLoadSuccess('identities');
}catch(error){
if(!_3.isRequestCurrent(this,_g)||(error&&error.silent))return;
this.setDictionaryLoadFailure(
'identities',
_4.dictionaryLoadFailed.identities.description
);
}finally{
if(_3.isRequestCurrent(this,_g))this.setLoading('identities',false);
}
},

retryIdentityList(){
return this.loadIdentityList();
},

onIdentityFieldInput(e){
const{field}=e.currentTarget.dataset;
const _h=e.detail.value;
const _e=field==='description'?_h:_h.trim();
this.setData({
identityForm:{
...this.data.identityForm,
[field]:_e
}
});
},

startCreateIdentity(){
if(!this.data.identityRelationEnabled)return;
this.setData({
identityForm:emptyIdentityForm(),
identityNatureSelection:{},identityActionNotice:'',identityPreview:null,
activeTab:'identities'
});
},

editIdentity(e){
if(!this.data.identityRelationEnabled)return;
const _b=Number(e.currentTarget.dataset.index);
const _8=(this.data.authorizationEnforced?this.data.managedIdentityList||[]:this.data.identityList)[_b];
if(this.data.authorizationEnforced&&(!_8|| !_8.canUpdate))return _0('changed');
if(!_8){
return;
}

this.setData({
identityForm:{
id:_8.id,
name:_8.name,
description:_8.description||'',natureIds:(_8.natureIds||[]).slice(),version:_8.version
},
identityNatureSelection:(_8.natureIds||[]).reduce((_d,id)=>{_d[id]=true;return _d;},{}),identityActionNotice:'',
activeTab:'identities'
});
},

async saveIdentity(){
if(!this.data.identityRelationEnabled){this.setData({identityActionNotice:relationCopy.configurationNotEnabled});return;}
const _i=this.data.identityForm;
if(this.data.loadingMap.saveIdentity)return;
if(!_i.id&& !(_i.natureIds||[]).length){this.setData({identityActionNotice:relationCopy.selectNatureRequired});return;}
if(!_i.name){
appToast.showToast({
title:_1.copy_f5b2fb24f1,
icon:'none'
});
return;
}

this.setLoading('saveIdentity',true);
const _g=_3.beginRequest(this,'identitySave');
try{
const _d=await this.callCloud('saveIdentity',{
id:_i.id,
name:_i.name,
description:_i.description,natureIds:_i.natureIds,version:_i.version,preview:true
});
if(!_3.isRequestCurrent(this,_g))return;

if(_d.status!=='success'){
appToast.showToast({
title:getErrorText(createResultError(_d,_1.copy_215e3c57da)),
icon:'none'
});
return;
}

if(!_d.preview)throw new Error();
this._identityPendingPayload={id:_i.id,name:_i.name,description:_i.description,natureIds:_i.natureIds.slice(),version:_i.version};
const _j=_d.preview;
_j.usages=(_j.usages||[]).map(_8=>Object.assign({},_8,{
hiddenText:_8.hiddenCount>0?relationCopy.hiddenDetailCount(_8.hiddenCount):'',
kind:_8.kind==='audit_history'?'approvals':_8.kind==='stamp_bindings'?'stamps':_8.kind==='copy_drafts'?'copyDrafts':_8.kind
}));
this.setData({identityPreview:Object.assign({},_j,{name:_i.name,natureText:this._identityNatureNames(_j.natureIds),addedText:this._identityNatureNames(_j.addedNatureIds),mergeText:relationCopy.mergeHelp(_i.name),forceText:relationCopy.forceHelp(this._identityNatureNames(_j.removedNatureIds),_i.name),usages:(_j.usages||[]).map(_8=>Object.assign({},_8,{label:({positions:relationCopy.affectedPositions,assignments:relationCopy.affectedPositions,approvals:relationCopy.affectedApprovals,stamps:relationCopy.affectedStamps,copyDrafts:relationCopy.affectedCopyDrafts})[_8.kind]||_4.dictionaryUsageCategories[_8.kind]||relationCopy.affectedRules}))}),identityDescriptionChoice:'',identityForceStage:false,identityActionNotice:''});
}catch(error){
if(!_3.isRequestCurrent(this,_g))return;
appToast.showToast({
title:getErrorText(error),
icon:'none'
});
}finally{
if(_3.isRequestCurrent(this,_g))this.setLoading('saveIdentity',false);
}
},
closeIdentityPreview(){if(this.data.loadingMap.saveIdentity)return;this._identityPendingPayload=null;this.setData({identityPreview:null,identityActionNotice:''});},
chooseIdentityDescription(e){if(!this.data.loadingMap.saveIdentity)this.setData({identityDescriptionChoice:e.currentTarget.dataset.choice});},
async confirmIdentityPreview(){
const _j=this.data.identityPreview;
if(!_j||this.data.loadingMap.saveIdentity)return;
if(!this._identityPendingPayload)return _0('changed');
if(_j.descriptionConflict&& !this.data.identityDescriptionChoice){this.setData({identityActionNotice:relationCopy.chooseDescription});return;}
if((_j.removedNatureIds||[]).length&&(_j.usages||[]).some(_8=>Number(_8.count)>0)&& !this.data.identityForceStage){this.setData({identityForceStage:true});return;}
const _g=_3.beginRequest(this,'identitySave');
this.setLoading('saveIdentity',true);
try{
const _d=await this.callCloud('saveIdentity',Object.assign({},this._identityPendingPayload,{impactToken:_j.impactToken,mergeVersion:_j.version,descriptionChoice:this.data.identityDescriptionChoice,forceDetach:this.data.identityForceStage}));
if(!_3.isRequestCurrent(this,_g))return;
if(_d.status!=='success')throw createResultError(_d);
this._identityPendingPayload=null;
this.setData({identityForm:emptyIdentityForm(),identityNatureSelection:{},identityPreview:null,identityActionNotice:''});
await this.loadIdentityList();
if(_3.isRequestCurrent(this,_g))appToast.showToast({title:relationCopy.saved,icon:'success'});
}catch(error){if(_3.isRequestCurrent(this,_g))this.setData({identityActionNotice:getErrorText(error)});}
finally{if(_3.isRequestCurrent(this,_g))this.setLoading('saveIdentity',false);}
},

async deleteIdentity(e){
const{id}=e.currentTarget.dataset;
if(!id){
return;
}
const _k=((this.data.authorizationEnforced?this.data.managedIdentityList:this.data.identityList)||[]).find((_8)=>String(_8.id)===String(id));
if(this.data.authorizationEnforced&&(!_k|| !_k.canDelete))return _0('changed');

const _l=await new Promise((_m)=>{
appToast.showModal({
title:_1.copy_9167d1395d,
content:[_k&&_k.name,_1.copy_30267845ce].filter(Boolean).join('\n\n'),
confirmText:_1.copy_7f31eec657,
cancelText:_1.copy_4b213fd88a,
success:(res)=>_m(!!res.confirm),
fail:()=>_m(false)
});
});

if(!_l){
return;
}

try{
const _d=await this.callCloud('deleteIdentity',{id});
if(_d.status!=='success'){
if(_d.status==='in_use'&&this.openDictionaryUsageDialog(
_k&&_k.name,
_d.usages
))return;
appToast.showToast({
title:getErrorText(createResultError(_d,_1.copy_076bb5d383)),
icon:'none'
});
return;
}

await this.loadIdentityList();
this.updateHrFormOptions();
appToast.showToast({
title:_1.copy_e000ed06dd,
icon:'success'
});
}catch(error){
appToast.showToast({
title:getErrorText(error),
icon:'none'
});
}
}
}
});
