const _0=require('../../../../../utils/actionFeedback');
const appToast=require('../../../../../../../../utils/appToast');
const _1=require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/departmentBehavior');


const _2=require('./adminUtils');
const{emptyDepartmentForm}=_2;
const _3=require('../../../../../../../../utils/orgSession');
const _4=require('../../../../../locales/zh-CN/adminPersonnel');
const{createResultError,getErrorText}=require('../../../../../../../../utils/api');

module.exports=Behavior({
methods:{
async loadDepartmentList(_5){
const _6=this.data.authorizationEnforced&&this.data.activeTab==='departments'&&_5!==true;
const _7=_3.beginRequest(this,'departmentList');
this.setLoading('departments',true);
try{
const _8=_6?await this.callCloud('listAuthorizedDictionary',{kind:'department'}):await this.callCloud('listDepartments');
if(!_3.isRequestCurrent(this,_7))return;
if(_8.status!=='success'){
throw createResultError(_8,_4.dictionaryLoadFailed.departments.description);
}
this.setData({
[_6?'managedDepartmentList':'departmentList']:_6?_8.list||[]:_8.departments||[]
});
this.setDictionaryLoadSuccess('departments');
}catch(error){
if(!_3.isRequestCurrent(this,_7)||(error&&error.silent))return;
this.setDictionaryLoadFailure(
'departments',
_4.dictionaryLoadFailed.departments.description
);
}finally{
if(_3.isRequestCurrent(this,_7))this.setLoading('departments',false);
}
},

retryDepartmentList(){
return this.loadDepartmentList();
},

onDepartmentFieldInput(e){
const{field}=e.currentTarget.dataset;
const _9=e.detail.value;
const _a=field==='description'?_9:_9.trim();
this.setData({
departmentForm:{
...this.data.departmentForm,
[field]:_a
}
});
},

startCreateDepartment(){
this.setData({
departmentForm:emptyDepartmentForm(),
activeTab:'departments'
});
},

editDepartment(e){
const _b=Number(e.currentTarget.dataset.index);
const _c=(this.data.authorizationEnforced?this.data.managedDepartmentList||[]:this.data.departmentList)[_b];
if(this.data.authorizationEnforced&&(!_c|| !_c.canUpdate))return _0('changed');
if(!_c){
return;
}

this.setData({
departmentForm:{
id:_c.id,
name:_c.name,
description:_c.description||''
},
activeTab:'departments'
});
},

async saveDepartment(){
const _d=this.data.departmentForm;
if(!_d.name){
appToast.showToast({
title:_1.copy_2531b7527d,
icon:'none'
});
return;
}

this.setLoading('saveDepartment',true);
try{
const _8=await this.callCloud('saveDepartment',{
id:_d.id,
name:_d.name,
description:_d.description
});

if(_8.status!=='success'){
appToast.showToast({
title:getErrorText(createResultError(_8,_1.copy_215e3c57da)),
icon:'none'
});
return;
}

this.setData({departmentForm:emptyDepartmentForm()});
await this.loadDepartmentList();
await this.loadWorkGroupList();
this.updateHrFormOptions();
appToast.showToast({
title:_1.copy_89017791b3,
icon:'success'
});
}catch(error){
appToast.showToast({
title:getErrorText(error),
icon:'none'
});
}finally{
this.setLoading('saveDepartment',false);
}
},

async deleteDepartment(e){
const{id}=e.currentTarget.dataset;
if(!id){
return;
}
const _e=((this.data.authorizationEnforced?this.data.managedDepartmentList:this.data.departmentList)||[]).find((_c)=>String(_c.id)===String(id));
if(this.data.authorizationEnforced&&(!_e|| !_e.canDelete))return _0('changed');

const _f=await new Promise((_g)=>{
appToast.showModal({
title:_1.copy_21cc5de126,
content:[_e&&_e.name,_1.copy_8fe7c4c171].filter(Boolean).join('\n\n'),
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
const _8=await this.callCloud('deleteDepartment',{id});
if(_8.status!=='success'){
if(_8.status==='in_use'&&this.openDictionaryUsageDialog(
_e&&_e.name,
_8.usages
))return;
appToast.showToast({
title:getErrorText(createResultError(_8,_1.copy_076bb5d383)),
icon:'none'
});
return;
}

await this.loadDepartmentList();
await this.loadWorkGroupList();
this.updateHrFormOptions();
appToast.showToast({
title:_1.copy_e7dcd6f241,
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
