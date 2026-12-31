const appToast=require('../../../../../../../../utils/appToast');
const m=require('../../../../../utils/actionFeedback');
const h=require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/identityBehavior');


const t=require('./adminUtils');
const{emptyIdentityForm}=t;
const f=require('../../../../../../../../utils/orgSession');
const n=require('../../../../../locales/zh-CN/adminPersonnel');
const{createResultError,getErrorText}=require('../../../../../../../../utils/api');
const relationCopy=require('../../../../../../../../locales/zh-CN/identityNatureRelations');

module.exports=Behavior({
behaviors:[require('../../../../../../../../utils/operationEvents').use('!_identityNatureNames _refreshIdentityRows loadIdentityList onIdentityFieldInput onIdentityManagerAction')],
data:{relationCopy,identityRelationEnabled:false,identityNatureOptions:[],identityNatureSelection:{},identityNatureFilter:'',identityVisibleList:[],identityActionNotice:'',identityPreview:null,identityDescriptionChoice:'',identityForceStage:false},
methods:{
onIdentityManagerAction(u){
const l=u.detail||{};
const v=['retryIdentityList','onIdentityNatureFilter','toggleIdentityNature','onIdentityFieldInput','saveIdentity','startCreateIdentity','editIdentity','deleteIdentity','closeIdentityPreview','chooseIdentityDescription','confirmIdentityPreview'];
if(v.indexOf(l.action)<0)return;
return this[l.action]({currentTarget:{dataset:l.dataset||{}},detail:{value:l.value}});
},
_identityNatureNames(ids){return(ids||[]).map(id=>(this.data.identityNatureOptions||[]).find(a=>a.id===id)).filter(Boolean).map(a=>a.name).join(' · ');},
_refreshIdentityRows(){
const o=this.data.identityNatureFilter;
const w=this.data.authorizationEnforced?this.data.managedIdentityList:this.data.identityList;
this.setData({identityVisibleList:(w||[]).map((row,i)=>Object.assign({},row,{sourceIndex:i,natureText:this._identityNatureNames(row.natureIds)||relationCopy.pending})).filter(row=> !o||(o==='pending'? !(row.natureIds||[]).length:(row.natureIds||[]).indexOf(o)>=0))});
},
onIdentityNatureFilter(e){this.setData({identityNatureFilter:e.currentTarget.dataset.id||''});this._refreshIdentityRows();},
toggleIdentityNature(e){
if(this.data.loadingMap.saveIdentity)return;
const id=e.currentTarget.dataset.id;
const k=(this.data.identityForm.natureIds||[]).slice();
const i=k.indexOf(id);
if(i>=0)k.splice(i,1);else k.push(id);
this.setData({'identityForm.natureIds':k,identityNatureSelection:k.reduce((b,p)=>{b[p]=true;return b;},{}),identityActionNotice:''});
},
async loadIdentityList(){
const q=this.data.authorizationEnforced&&this.data.activeTab==='identities';
const g=f.beginRequest(this,'identityList');
this.setLoading('identities',true);
try{
const b=q?await this.callCloud('listAuthorizedDictionary',{kind:'identity'}):await this.callCloud('listIdentities');
if(!f.isRequestCurrent(this,g))return;
if(b.status!=='success'){
throw createResultError(b,n.dictionaryLoadFailed.identities.description);
}
this.setData({
[q?'managedIdentityList':'identityList']:q?b.list||[]:b.identities||[]
});
if(this.data.activeTab==='identities')this.setData({identityNatureOptions:b.natureOptions||[],identityRelationEnabled:b.relationEnabled===true,identityNatureFilter:b.relationEnabled===true?this.data.identityNatureFilter:''});
this._refreshIdentityRows();
this.setDictionaryLoadSuccess('identities');
}catch(error){
if(!f.isRequestCurrent(this,g)||(error&&error.silent))return;
this.setDictionaryLoadFailure(
'identities',
n.dictionaryLoadFailed.identities.description
);
}finally{
if(f.isRequestCurrent(this,g))this.setLoading('identities',false);
}
},

retryIdentityList(){
return this.loadIdentityList();
},

onIdentityFieldInput(e){
const{field}=e.currentTarget.dataset;
const r=e.detail.value;
const p=field==='description'?r:r.trim();
this.setData({
identityForm:{
...this.data.identityForm,
[field]:p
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
const i=Number(e.currentTarget.dataset.index);
const a=(this.data.authorizationEnforced?this.data.managedIdentityList||[]:this.data.identityList)[i];
if(this.data.authorizationEnforced&&(!a|| !a.canUpdate))return m('changed');
if(!a){
return;
}

this.setData({
identityForm:{
id:a.id,
name:a.name,
description:a.description||'',natureIds:(a.natureIds||[]).slice(),version:a.version
},
identityNatureSelection:(a.natureIds||[]).reduce((b,id)=>{b[id]=true;return b;},{}),identityActionNotice:'',
activeTab:'identities'
});
},

async saveIdentity(){
if(!this.data.identityRelationEnabled){this.setData({identityActionNotice:relationCopy.configurationNotEnabled});return;}
const c=this.data.identityForm;
if(this.data.loadingMap.saveIdentity)return;
if(!c.id&& !(c.natureIds||[]).length){this.setData({identityActionNotice:relationCopy.selectNatureRequired});return;}
if(!c.name){
appToast.showToast({
title:h.copy_f5b2fb24f1,
icon:'none'
});
return;
}

this.setLoading('saveIdentity',true);
const g=f.beginRequest(this,'identitySave');
try{
const b=await this.callCloud('saveIdentity',{
id:c.id,
name:c.name,
description:c.description,natureIds:c.natureIds,version:c.version,preview:true
});
if(!f.isRequestCurrent(this,g))return;

if(b.status!=='success'){
appToast.showToast({
title:getErrorText(createResultError(b,h.copy_215e3c57da)),
icon:'none'
});
return;
}

if(!b.preview)throw new Error();
this._identityPendingPayload={id:c.id,name:c.name,description:c.description,natureIds:c.natureIds.slice(),version:c.version};
const d=b.preview;
d.usages=(d.usages||[]).map(a=>Object.assign({},a,{
hiddenText:a.hiddenCount>0?relationCopy.hiddenDetailCount(a.hiddenCount):'',
kind:a.kind==='audit_history'?'approvals':a.kind==='stamp_bindings'?'stamps':a.kind==='copy_drafts'?'copyDrafts':a.kind
}));
this.setData({identityPreview:Object.assign({},d,{name:c.name,natureText:this._identityNatureNames(d.natureIds),addedText:this._identityNatureNames(d.addedNatureIds),mergeText:relationCopy.mergeHelp(c.name),forceText:relationCopy.forceHelp(this._identityNatureNames(d.removedNatureIds),c.name),usages:(d.usages||[]).map(a=>Object.assign({},a,{label:({positions:relationCopy.affectedPositions,assignments:relationCopy.affectedPositions,approvals:relationCopy.affectedApprovals,stamps:relationCopy.affectedStamps,copyDrafts:relationCopy.affectedCopyDrafts})[a.kind]||n.dictionaryUsageCategories[a.kind]||relationCopy.affectedRules}))}),identityDescriptionChoice:'',identityForceStage:false,identityActionNotice:''});
}catch(error){
if(!f.isRequestCurrent(this,g))return;
appToast.showToast({
title:getErrorText(error),
icon:'none'
});
}finally{
if(f.isRequestCurrent(this,g))this.setLoading('saveIdentity',false);
}
},
closeIdentityPreview(){if(this.data.loadingMap.saveIdentity)return;this._identityPendingPayload=null;this.setData({identityPreview:null,identityActionNotice:''});},
chooseIdentityDescription(e){if(!this.data.loadingMap.saveIdentity)this.setData({identityDescriptionChoice:e.currentTarget.dataset.choice});},
async confirmIdentityPreview(){
const d=this.data.identityPreview;
if(!d||this.data.loadingMap.saveIdentity)return;
if(!this._identityPendingPayload)return m('changed');
if(d.descriptionConflict&& !this.data.identityDescriptionChoice){this.setData({identityActionNotice:relationCopy.chooseDescription});return;}
if((d.removedNatureIds||[]).length&&(d.usages||[]).some(a=>Number(a.count)>0)&& !this.data.identityForceStage){this.setData({identityForceStage:true});return;}
const g=f.beginRequest(this,'identitySave');
this.setLoading('saveIdentity',true);
try{
const b=await this.callCloud('saveIdentity',Object.assign({},this._identityPendingPayload,{impactToken:d.impactToken,mergeVersion:d.version,descriptionChoice:this.data.identityDescriptionChoice,forceDetach:this.data.identityForceStage}));
if(!f.isRequestCurrent(this,g))return;
if(b.status!=='success')throw createResultError(b);
this._identityPendingPayload=null;
this.setData({identityForm:emptyIdentityForm(),identityNatureSelection:{},identityPreview:null,identityActionNotice:''});
await this.loadIdentityList();
if(f.isRequestCurrent(this,g))appToast.showToast({title:relationCopy.saved,icon:'success'});
}catch(error){if(f.isRequestCurrent(this,g))this.setData({identityActionNotice:getErrorText(error)});}
finally{if(f.isRequestCurrent(this,g))this.setLoading('saveIdentity',false);}
},

async deleteIdentity(e){
const{id}=e.currentTarget.dataset;
if(!id){
return;
}
const j=((this.data.authorizationEnforced?this.data.managedIdentityList:this.data.identityList)||[]).find((a)=>String(a.id)===String(id));
if(this.data.authorizationEnforced&&(!j|| !j.canDelete))return m('changed');

const x=await new Promise((s)=>{
appToast.showModal({
title:h.copy_9167d1395d,
content:[j&&j.name,h.copy_30267845ce].filter(Boolean).join('\n\n'),
confirmText:h.copy_7f31eec657,
cancelText:h.copy_4b213fd88a,
success:(res)=>s(!!res.confirm),
fail:()=>s(false)
});
});

if(!x){
return;
}

try{
const b=await this.callCloud('deleteIdentity',{id});
if(b.status!=='success'){
if(b.status==='in_use'&&this.openDictionaryUsageDialog(
j&&j.name,
b.usages
))return;
appToast.showToast({
title:getErrorText(createResultError(b,h.copy_076bb5d383)),
icon:'none'
});
return;
}

await this.loadIdentityList();
this.updateHrFormOptions();
appToast.showToast({
title:h.copy_e000ed06dd,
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
