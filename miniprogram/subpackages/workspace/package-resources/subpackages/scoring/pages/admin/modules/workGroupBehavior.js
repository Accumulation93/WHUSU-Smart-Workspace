const _0=require('../../../../../utils/actionFeedback');
const _1=require('../../../../../../../../utils/appToast');
const _2=require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/workGroupBehavior');


const _3=require('./adminUtils');
const{emptyWorkGroupForm}=_3;
const _4=require('../../../../../../../../utils/orgSession');
const _5=require('../../../../../locales/zh-CN/adminPersonnel');
const{createResultError,getErrorText}=require('../../../../../../../../utils/api');

module.exports=Behavior({
methods:{
async loadWorkGroupList(){
const _6=this.data.authorizationEnforced&&this.data.activeTab==='workGroups';
const _7=_4.beginRequest(this,'workGroupList');
this.setLoading('workGroups',true);
try{
const _8=_6?await this.callCloud('listAuthorizedDictionary',{kind:'work_group'}):await this.callCloud('listWorkGroups');
if(!_4.isRequestCurrent(this,_7))return;
if(_8.status!=='success'){
throw createResultError(_8,_5.dictionaryLoadFailed.workGroups.description);
}
const _9=(_6?_8.list||[]:_8.workGroups||[]).map((_a)=>{
const department=this.data.departmentList.find(d=>(
(_a.departmentId&&d.id===_a.departmentId)||(_a.departmentCode&&d.code===_a.departmentCode)
));
return{
..._a,
departmentCode:_a.departmentCode||(department?department.code:''),
departmentName:_a.departmentName||(department?department.name:'')
};
});
this.setData({
[_6?'managedWorkGroupList':'workGroupList']:_9
});
this.setDictionaryLoadSuccess('workGroups');
}catch(error){
if(!_4.isRequestCurrent(this,_7)||(error&&error.silent))return;
this.setDictionaryLoadFailure(
'workGroups',
_5.dictionaryLoadFailed.workGroups.description
);
}finally{
if(_4.isRequestCurrent(this,_7))this.setLoading('workGroups',false);
}
},

retryWorkGroupList(){
return this.loadWorkGroupList();
},

onWorkGroupFieldInput(e){
const{field}=e.currentTarget.dataset;
const _b=e.detail.value;
const _c=field==='description'?_b:_b.trim();
this.setData({
workGroupForm:{
...this.data.workGroupForm,
[field]:_c
}
});
},

onWorkGroupDepartmentChange(e){
const _d=Number(e.detail.value);
const department=this.data.departmentList[_d];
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
const _d=Number(e.currentTarget.dataset.index);
const _a=(this.data.authorizationEnforced?this.data.managedWorkGroupList||[]:this.data.workGroupList)[_d];
if(this.data.authorizationEnforced&&(!_a|| !_a.canUpdate))return _0('changed');
if(!_a){
return;
}

this.setData({
workGroupForm:{
id:_a.id,
name:_a.name,
departmentId:_a.departmentId,
departmentCode:_a.departmentCode,
departmentName:_a.departmentName,
description:_a.description||''
},
activeTab:'workGroups'
});
},

async saveWorkGroup(){
const _e=this.data.workGroupForm;
if(!_e.name){
_1.showToast({
title:_2.copy_ce1f5597c6,
icon:'none'
});
return;
}

this.setLoading('saveWorkGroup',true);
try{
const _8=await this.callCloud('saveWorkGroup',{
id:_e.id,
name:_e.name,
departmentId:_e.departmentId,
departmentCode:_e.departmentCode,
description:_e.description
});

if(_8.status!=='success'){
_1.showToast({
title:getErrorText(createResultError(_8,_2.copy_215e3c57da)),
icon:'none'
});
return;
}

this.setData({workGroupForm:emptyWorkGroupForm()});
await this.loadWorkGroupList();
this.updateWorkGroupOptions();
_1.showToast({
title:_2.copy_4fdb08add2,
icon:'success'
});
}catch(error){
_1.showToast({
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
const _f=((this.data.authorizationEnforced?this.data.managedWorkGroupList:this.data.workGroupList)||[]).find((_a)=>String(_a.id)===String(id));
if(this.data.authorizationEnforced&&(!_f|| !_f.canDelete))return _0('changed');

const _g=await new Promise((_h)=>{
_1.showModal({
title:_2.copy_2bc5d4cf83,
content:[_f&&_f.name,_2.copy_e9870f418c].filter(Boolean).join('\n\n'),
confirmText:_2.copy_7f31eec657,
cancelText:_2.copy_4b213fd88a,
success:(res)=>_h(!!res.confirm),
fail:()=>_h(false)
});
});

if(!_g){
return;
}

try{
const _8=await this.callCloud('deleteWorkGroup',{id});
if(_8.status!=='success'){
if(_8.status==='in_use'&&this.openDictionaryUsageDialog(
_f&&_f.name,
_8.usages
))return;
_1.showToast({
title:getErrorText(createResultError(_8,_2.copy_076bb5d383)),
icon:'none'
});
return;
}

await this.loadWorkGroupList();
this.updateWorkGroupOptions();
_1.showToast({
title:_2.copy_1d828c61a6,
icon:'success'
});
}catch(error){
_1.showToast({
title:getErrorText(error),
icon:'none'
});
}
},

updateHrFormOptions(){
const departmentOptions=this.data.departmentList.map(_a=>_a.name);
const identityOptions=this.data.identityList.map(_a=>_a.name);

this.setData({
departmentOptions,
identityOptions
});

this.updateWorkGroupOptions();
},

updateWorkGroupOptions(){
const{departmentId,department}=this.data.hrForm;
if(!departmentId&& !department){
this.setData({workGroupOptions:[_2.copy_54e953f1bb]});
return;
}

const _i=this.data.departmentList.find(d=>d.id===departmentId||d.name===department);
if(!_i){
this.setData({workGroupOptions:[_2.copy_54e953f1bb]});
return;
}

const _j=String(_i.id);
const workGroupOptions=[_2.copy_54e953f1bb,...this.data.workGroupList
.filter(wg=>String(wg.departmentId)===_j)
.map(wg=>wg.name)];

this.setData({workGroupOptions});
},

onHrDepartmentChange(e){
const _d=Number(e.detail.value);
const department=this.data.departmentOptions[_d];
const _i=this.data.departmentList[_d]||{};

this.setData({
hrForm:{
...this.data.hrForm,
departmentId:_i.id||'',
department,
workGroupId:'',
workGroup:''
}
});

this.updateWorkGroupOptions();
},

onHrIdentityChange(e){
const _d=Number(e.detail.value);
const identity=this.data.identityOptions[_d];
const _k=this.data.identityList[_d]||{};

this.setData({
hrForm:{
...this.data.hrForm,
identityId:_k.id||'',
identity
}
});
},

onHrWorkGroupChange(e){
const _d=Number(e.detail.value);
if(_d===0){
this.setData({
hrForm:{
...this.data.hrForm,
workGroupId:'',
workGroup:''
}
});
return;
}

const workGroup=this.data.workGroupOptions[_d];
const _i=this.data.departmentList.find(d=>d.id===this.data.hrForm.departmentId||d.name===this.data.hrForm.department)||{};
const _j=String(_i.id);
const _l=this.data.workGroupList.filter(wg=>String(wg.departmentId)===_j);
const _m=_l[_d-1]||{};

this.setData({
hrForm:{
...this.data.hrForm,
workGroupId:_m.id||'',
workGroup
}
});
}
}
});
