const _0=require('../../../../../utils/actionFeedback');
const appToast=require('../../../../../../../../utils/appToast');
const _1=require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/workGroupBehavior');


const _2=require('./adminUtils');
const{emptyWorkGroupForm}=_2;
const _3=require('../../../../../../../../utils/orgSession');
const _4=require('../../../../../locales/zh-CN/adminPersonnel');
const{createResultError,getErrorText}=require('../../../../../../../../utils/api');

module.exports=Behavior({
methods:{
async loadWorkGroupList(){
const _5=this.data.authorizationEnforced&&this.data.activeTab==='workGroups';
const _6=_3.beginRequest(this,'workGroupList');
this.setLoading('workGroups',true);
try{
const _7=_5?await this.callCloud('listAuthorizedDictionary',{kind:'work_group'}):await this.callCloud('listWorkGroups');
if(!_3.isRequestCurrent(this,_6))return;
if(_7.status!=='success'){
throw createResultError(_7,_4.dictionaryLoadFailed.workGroups.description);
}
const _8=(_5?_7.list||[]:_7.workGroups||[]).map((_9)=>{
const department=this.data.departmentList.find(d=>(
(_9.departmentId&&d.id===_9.departmentId)||(_9.departmentCode&&d.code===_9.departmentCode)
));
return{
..._9,
departmentCode:_9.departmentCode||(department?department.code:''),
departmentName:_9.departmentName||(department?department.name:'')
};
});
this.setData({
[_5?'managedWorkGroupList':'workGroupList']:_8
});
this.setDictionaryLoadSuccess('workGroups');
}catch(error){
if(!_3.isRequestCurrent(this,_6)||(error&&error.silent))return;
this.setDictionaryLoadFailure(
'workGroups',
_4.dictionaryLoadFailed.workGroups.description
);
}finally{
if(_3.isRequestCurrent(this,_6))this.setLoading('workGroups',false);
}
},

retryWorkGroupList(){
return this.loadWorkGroupList();
},

onWorkGroupFieldInput(e){
const{field}=e.currentTarget.dataset;
const _a=e.detail.value;
const _b=field==='description'?_a:_a.trim();
this.setData({
workGroupForm:{
...this.data.workGroupForm,
[field]:_b
}
});
},

onWorkGroupDepartmentChange(e){
const _c=Number(e.detail.value);
const department=this.data.departmentList[_c];
if(!department){
return;
}

this.setData({
workGroupForm:{
...this.data.workGroupForm,
departmentId:department.id,
departmentCode:department.code,
departmentName:department.name
}
});
},

startCreateWorkGroup(){
this.setData({
workGroupForm:emptyWorkGroupForm(),
activeTab:'workGroups'
});
},

editWorkGroup(e){
const _c=Number(e.currentTarget.dataset.index);
const _9=(this.data.authorizationEnforced?this.data.managedWorkGroupList||[]:this.data.workGroupList)[_c];
if(this.data.authorizationEnforced&&(!_9|| !_9.canUpdate))return _0('changed');
if(!_9){
return;
}

this.setData({
workGroupForm:{
id:_9.id,
name:_9.name,
departmentId:_9.departmentId,
departmentCode:_9.departmentCode,
departmentName:_9.departmentName,
description:_9.description||''
},
activeTab:'workGroups'
});
},

async saveWorkGroup(){
const _d=this.data.workGroupForm;
if(!_d.name){
appToast.showToast({
title:_1.copy_ce1f5597c6,
icon:'none'
});
return;
}

this.setLoading('saveWorkGroup',true);
try{
const _7=await this.callCloud('saveWorkGroup',{
id:_d.id,
name:_d.name,
departmentId:_d.departmentId,
departmentCode:_d.departmentCode,
description:_d.description
});

if(_7.status!=='success'){
appToast.showToast({
title:getErrorText(createResultError(_7,_1.copy_215e3c57da)),
icon:'none'
});
return;
}

this.setData({workGroupForm:emptyWorkGroupForm()});
await this.loadWorkGroupList();
this.updateWorkGroupOptions();
appToast.showToast({
title:_1.copy_4fdb08add2,
icon:'success'
});
}catch(error){
appToast.showToast({
title:getErrorText(error),
icon:'none'
});
}finally{
this.setLoading('saveWorkGroup',false);
}
},

async deleteWorkGroup(e){
const{id}=e.currentTarget.dataset;
if(!id){
return;
}
const _e=((this.data.authorizationEnforced?this.data.managedWorkGroupList:this.data.workGroupList)||[]).find((_9)=>String(_9.id)===String(id));
if(this.data.authorizationEnforced&&(!_e|| !_e.canDelete))return _0('changed');

const _f=await new Promise((_g)=>{
appToast.showModal({
title:_1.copy_2bc5d4cf83,
content:[_e&&_e.name,_1.copy_e9870f418c].filter(Boolean).join('\n\n'),
confirmText:_1.copy_7f31eec657,
cancelText:_1.copy_4b213fd88a,
success:(res)=>_g(!!res.confirm),
fail:()=>_g(false)
});
});

if(!_f){
return;
}

try{
const _7=await this.callCloud('deleteWorkGroup',{id});
if(_7.status!=='success'){
if(_7.status==='in_use'&&this.openDictionaryUsageDialog(
_e&&_e.name,
_7.usages
))return;
appToast.showToast({
title:getErrorText(createResultError(_7,_1.copy_076bb5d383)),
icon:'none'
});
return;
}

await this.loadWorkGroupList();
this.updateWorkGroupOptions();
appToast.showToast({
title:_1.copy_1d828c61a6,
icon:'success'
});
}catch(error){
appToast.showToast({
title:getErrorText(error),
icon:'none'
});
}
},

updateHrFormOptions(){
const departmentOptions=this.data.departmentList.map(_9=>_9.name);
const identityOptions=this.data.identityList.map(_9=>_9.name);

this.setData({
departmentOptions,
identityOptions
});

this.updateWorkGroupOptions();
},

updateWorkGroupOptions(){
const{departmentId,department}=this.data.hrForm;
if(!departmentId&& !department){
this.setData({workGroupOptions:[_1.copy_54e953f1bb]});
return;
}

const _h=this.data.departmentList.find(d=>d.id===departmentId||d.name===department);
if(!_h){
this.setData({workGroupOptions:[_1.copy_54e953f1bb]});
return;
}

const _i=String(_h.id);
const workGroupOptions=[_1.copy_54e953f1bb,...this.data.workGroupList
.filter(wg=>String(wg.departmentId)===_i)
.map(wg=>wg.name)];

this.setData({workGroupOptions});
},

onHrDepartmentChange(e){
const _c=Number(e.detail.value);
const department=this.data.departmentOptions[_c];
const _h=this.data.departmentList[_c]||{};

this.setData({
hrForm:{
...this.data.hrForm,
departmentId:_h.id||'',
department,
workGroupId:'',
workGroup:''
}
});

this.updateWorkGroupOptions();
},

onHrIdentityChange(e){
const _c=Number(e.detail.value);
const identity=this.data.identityOptions[_c];
const _j=this.data.identityList[_c]||{};

this.setData({
hrForm:{
...this.data.hrForm,
identityId:_j.id||'',
identity
}
});
},

onHrWorkGroupChange(e){
const _c=Number(e.detail.value);
if(_c===0){
this.setData({
hrForm:{
...this.data.hrForm,
workGroupId:'',
workGroup:''
}
});
return;
}

const workGroup=this.data.workGroupOptions[_c];
const _h=this.data.departmentList.find(d=>d.id===this.data.hrForm.departmentId||d.name===this.data.hrForm.department)||{};
const _i=String(_h.id);
const _k=this.data.workGroupList.filter(wg=>String(wg.departmentId)===_i);
const _l=_k[_c-1]||{};

this.setData({
hrForm:{
...this.data.hrForm,
workGroupId:_l.id||'',
workGroup
}
});
}
}
});
