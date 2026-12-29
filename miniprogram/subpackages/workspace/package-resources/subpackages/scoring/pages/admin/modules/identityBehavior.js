const _0=require('../../../../../../../../utils/appToast');
const _1=require('../../../../../utils/actionFeedback');
const _2=require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/identityBehavior');


const _3=require('./adminUtils');
const{emptyIdentityForm}=_3;
const _4=require('../../../../../../../../utils/orgSession');
const _5=require('../../../../../locales/zh-CN/adminPersonnel');
const{createResultError,getErrorText}=require('../../../../../../../../utils/api');
const relationCopy=require('../../../../../../../../locales/zh-CN/identityNatureRelations');

module.exports=Behavior({
data:{relationCopy,identityRelationEnabled:false,identityNatureOptions:[],identityNatureSelection:{},identityNatureFilter:'',identityVisibleList:[],identityActionNotice:'',identityPreview:null,identityDescriptionChoice:'',identityForceStage:false},
methods:{
onIdentityManagerAction(_6){
const _7=_6.detail||{};
const _8=['retryIdentityList','onIdentityNatureFilter','toggleIdentityNature','onIdentityFieldInput','saveIdentity','startCreateIdentity','editIdentity','deleteIdentity','closeIdentityPreview','chooseIdentityDescription','confirmIdentityPreview'];
if(_8.indexOf(_7.action)<0)return;
return this[_7.action]({currentTarget:{dataset:_7.dataset||{}},detail:{value:_7.value}});
},
_identityNatureNames(ids){return(ids||[]).map(id=>(this.data.identityNatureOptions||[]).find(_9=>_9.id===id)).filter(Boolean).map(_9=>_9.name).join(' · ');},
_refreshIdentityRows(){
const _a=this.data.identityNatureFilter;
const _b=this.data.authorizationEnforced?this.data.managedIdentityList:this.data.identityList;
this.setData({identityVisibleList:(_b||[]).map((row,_c)=>Object.assign({},row,{sourceIndex:_c,natureText:this._identityNatureNames(row.natureIds)||relationCopy.pending})).filter(row=> !_a||(_a==='pending'? !(row.natureIds||[]).length:(row.natureIds||[]).indexOf(_a)>=0))});
},
onIdentityNatureFilter(e){this.setData({identityNatureFilter:e.currentTarget.dataset.id||''});this._refreshIdentityRows();},
toggleIdentityNature(e){
if(this.data.loadingMap.saveIdentity)return;
const id=e.currentTarget.dataset.id;
const _d=(this.data.identityForm.natureIds||[]).slice();
const _c=_d.indexOf(id);
if(_c>=0)_d.splice(_c,1);else _d.push(id);
this.setData({'identityForm.natureIds':_d,identityNatureSelection:_d.reduce((_e,_f)=>{_e[_f]=true;return _e;},{}),identityActionNotice:''});
},
async loadIdentityList(){
const _g=this.data.authorizationEnforced&&this.data.activeTab==='identities';
const _h=_4.beginRequest(this,'identityList');
this.setLoading('identities',true);
try{
const _e=_g?await this.callCloud('listAuthorizedDictionary',{kind:'identity'}):await this.callCloud('listIdentities');
if(!_4.isRequestCurrent(this,_h))return;
if(_e.status!=='success'){
throw createResultError(_e,_5.dictionaryLoadFailed.identities.description);
}
this.setData({
[_g?'managedIdentityList':'identityList']:_g?_e.list||[]:_e.identities||[]
});
if(this.data.activeTab==='identities')this.setData({identityNatureOptions:_e.natureOptions||[],identityRelationEnabled:_e.relationEnabled===true,identityNatureFilter:_e.relationEnabled===true?this.data.identityNatureFilter:''});
this._refreshIdentityRows();
this.setDictionaryLoadSuccess('identities');
}catch(error){
if(!_4.isRequestCurrent(this,_h)||(error&&error.silent))return;
this.setDictionaryLoadFailure(
'identities',
_5.dictionaryLoadFailed.identities.description
);
}finally{
if(_4.isRequestCurrent(this,_h))this.setLoading('identities',false);
}
},

retryIdentityList(){
return this.loadIdentityList();
},

onIdentityFieldInput(e){
const{field}=e.currentTarget.dataset;
const _i=e.detail.value;
const _f=field==='description'?_i:_i.trim();
this.setData({
identityForm:{
...this.data.identityForm,
[field]:_f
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
const _c=Number(e.currentTarget.dataset.index);
const _9=(this.data.authorizationEnforced?this.data.managedIdentityList||[]:this.data.identityList)[_c];
if(this.data.authorizationEnforced&&(!_9|| !_9.canUpdate))return _1('changed');
if(!_9){
return;
}

this.setData({
identityForm:{
id:_9.id,
name:_9.name,
description:_9.description||'',natureIds:(_9.natureIds||[]).slice(),version:_9.version
},
identityNatureSelection:(_9.natureIds||[]).reduce((_e,id)=>{_e[id]=true;return _e;},{}),identityActionNotice:'',
activeTab:'identities'
});
},

async saveIdentity(){
if(!this.data.identityRelationEnabled){this.setData({identityActionNotice:relationCopy.configurationNotEnabled});return;}
const _j=this.data.identityForm;
if(this.data.loadingMap.saveIdentity)return;
if(!_j.id&& !(_j.natureIds||[]).length){this.setData({identityActionNotice:relationCopy.selectNatureRequired});return;}
if(!_j.name){
_0.showToast({
title:_2.copy_f5b2fb24f1,
icon:'none'
});
return;
}

this.setLoading('saveIdentity',true);
const _h=_4.beginRequest(this,'identitySave');
try{
const _e=await this.callCloud('saveIdentity',{
id:_j.id,
name:_j.name,
description:_j.description,natureIds:_j.natureIds,version:_j.version,preview:true
});
if(!_4.isRequestCurrent(this,_h))return;

if(_e.status!=='success'){
_0.showToast({
title:getErrorText(createResultError(_e,_2.copy_215e3c57da)),
icon:'none'
});
return;
}

if(!_e.preview)throw new Error();
this._identityPendingPayload={id:_j.id,name:_j.name,description:_j.description,natureIds:_j.natureIds.slice(),version:_j.version};
const _k=_e.preview;
_k.usages=(_k.usages||[]).map(_9=>Object.assign({},_9,{
hiddenText:_9.hiddenCount>0?relationCopy.hiddenDetailCount(_9.hiddenCount):'',
kind:_9.kind==='audit_history'?'approvals':_9.kind==='stamp_bindings'?'stamps':_9.kind==='copy_drafts'?'copyDrafts':_9.kind
}));
this.setData({identityPreview:Object.assign({},_k,{name:_j.name,natureText:this._identityNatureNames(_k.natureIds),addedText:this._identityNatureNames(_k.addedNatureIds),mergeText:relationCopy.mergeHelp(_j.name),forceText:relationCopy.forceHelp(this._identityNatureNames(_k.removedNatureIds),_j.name),usages:(_k.usages||[]).map(_9=>Object.assign({},_9,{label:({positions:relationCopy.affectedPositions,assignments:relationCopy.affectedPositions,approvals:relationCopy.affectedApprovals,stamps:relationCopy.affectedStamps,copyDrafts:relationCopy.affectedCopyDrafts})[_9.kind]||_5.dictionaryUsageCategories[_9.kind]||relationCopy.affectedRules}))}),identityDescriptionChoice:'',identityForceStage:false,identityActionNotice:''});
}catch(error){
if(!_4.isRequestCurrent(this,_h))return;
_0.showToast({
title:getErrorText(error),
icon:'none'
});
}finally{
if(_4.isRequestCurrent(this,_h))this.setLoading('saveIdentity',false);
}
},
closeIdentityPreview(){if(this.data.loadingMap.saveIdentity)return;this._identityPendingPayload=null;this.setData({identityPreview:null,identityActionNotice:''});},
chooseIdentityDescription(e){if(!this.data.loadingMap.saveIdentity)this.setData({identityDescriptionChoice:e.currentTarget.dataset.choice});},
async confirmIdentityPreview(){
const _k=this.data.identityPreview;
if(!_k||this.data.loadingMap.saveIdentity)return;
if(!this._identityPendingPayload)return _1('changed');
if(_k.descriptionConflict&& !this.data.identityDescriptionChoice){this.setData({identityActionNotice:relationCopy.chooseDescription});return;}
if((_k.removedNatureIds||[]).length&&(_k.usages||[]).some(_9=>Number(_9.count)>0)&& !this.data.identityForceStage){this.setData({identityForceStage:true});return;}
const _h=_4.beginRequest(this,'identitySave');
this.setLoading('saveIdentity',true);
try{
const _e=await this.callCloud('saveIdentity',Object.assign({},this._identityPendingPayload,{impactToken:_k.impactToken,mergeVersion:_k.version,descriptionChoice:this.data.identityDescriptionChoice,forceDetach:this.data.identityForceStage}));
if(!_4.isRequestCurrent(this,_h))return;
if(_e.status!=='success')throw createResultError(_e);
this._identityPendingPayload=null;
this.setData({identityForm:emptyIdentityForm(),identityNatureSelection:{},identityPreview:null,identityActionNotice:''});
await this.loadIdentityList();
if(_4.isRequestCurrent(this,_h))_0.showToast({title:relationCopy.saved,icon:'success'});
}catch(error){if(_4.isRequestCurrent(this,_h))this.setData({identityActionNotice:getErrorText(error)});}
finally{if(_4.isRequestCurrent(this,_h))this.setLoading('saveIdentity',false);}
},

async deleteIdentity(e){
const{id}=e.currentTarget.dataset;
if(!id){
return;
}
const _l=((this.data.authorizationEnforced?this.data.managedIdentityList:this.data.identityList)||[]).find((_9)=>String(_9.id)===String(id));
if(this.data.authorizationEnforced&&(!_l|| !_l.canDelete))return _1('changed');

const _m=await new Promise((_n)=>{
_0.showModal({
title:_2.copy_9167d1395d,
content:[_l&&_l.name,_2.copy_30267845ce].filter(Boolean).join('\n\n'),
confirmText:_2.copy_7f31eec657,
cancelText:_2.copy_4b213fd88a,
success:(res)=>_n(!!res.confirm),
fail:()=>_n(false)
});
});

if(!_m){
return;
}

try{
const _e=await this.callCloud('deleteIdentity',{id});
if(_e.status!=='success'){
if(_e.status==='in_use'&&this.openDictionaryUsageDialog(
_l&&_l.name,
_e.usages
))return;
_0.showToast({
title:getErrorText(createResultError(_e,_2.copy_076bb5d383)),
icon:'none'
});
return;
}

await this.loadIdentityList();
this.updateHrFormOptions();
_0.showToast({
title:_2.copy_e000ed06dd,
icon:'success'
});
}catch(error){
_0.showToast({
title:getErrorText(error),
icon:'none'
});
}
}
}
});
