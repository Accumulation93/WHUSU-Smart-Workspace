const _0=require('../../../../../utils/actionFeedback');
const _1=require('../../../../../../../../utils/appToast');
const _2=require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/departmentBehavior');


const _3=require('./adminUtils');
const{emptyDepartmentForm}=_3;
const _4=require('../../../../../../../../utils/orgSession');
const _5=require('../../../../../locales/zh-CN/adminPersonnel');
const{createResultError,getErrorText}=require('../../../../../../../../utils/api');

module.exports=Behavior({
methods:{
async loadDepartmentList(_6){
const _7=this.data.authorizationEnforced&&this.data.activeTab==='departments'&&_6!==true;
const _8=_4.beginRequest(this,'departmentList');
this.setLoading('departments',true);
try{
const _9=_7?await this.callCloud('listAuthorizedDictionary',{kind:'department'}):await this.callCloud('listDepartments');
if(!_4.isRequestCurrent(this,_8))return;
if(_9.status!=='success'){
throw createResultError(_9,_5.dictionaryLoadFailed.departments.description);
}
this.setData({
[_7?'managedDepartmentList':'departmentList']:_7?_9.list||[]:_9.departments||[]
});
this.setDictionaryLoadSuccess('departments');
}catch(error){
if(!_4.isRequestCurrent(this,_8)||(error&&error.silent))return;
this.setDictionaryLoadFailure(
'departments',
_5.dictionaryLoadFailed.departments.description
);
}finally{
if(_4.isRequestCurrent(this,_8))this.setLoading('departments',false);
}
},

retryDepartmentList(){
return this.loadDepartmentList();
},

onDepartmentFieldInput(e){
const{field}=e.currentTarget.dataset;
const _a=e.detail.value;
const _b=field==='description'?_a:_a.trim();
this.setData({
departmentForm:{
...this.data.departmentForm,
[field]:_b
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
const _c=Number(e.currentTarget.dataset.index);
const _d=(this.data.authorizationEnforced?this.data.managedDepartmentList||[]:this.data.departmentList)[_c];
if(this.data.authorizationEnforced&&(!_d|| !_d.canUpdate))return _0('changed');
if(!_d){
return;
}

this.setData({
departmentForm:{
id:_d.id,
name:_d.name,
description:_d.description||''
},
activeTab:'departments'
});
},

async saveDepartment(){
const _e=this.data.departmentForm;
if(!_e.name){
_1.showToast({
title:_2.copy_2531b7527d,
icon:'none'
});
return;
}

this.setLoading('saveDepartment',true);
try{
const _9=await this.callCloud('saveDepartment',{
id:_e.id,
name:_e.name,
description:_e.description
});

if(_9.status!=='success'){
_1.showToast({
title:getErrorText(createResultError(_9,_2.copy_215e3c57da)),
icon:'none'
});
return;
}

this.setData({departmentForm:emptyDepartmentForm()});
await this.loadDepartmentList();
await this.loadWorkGroupList();
this.updateHrFormOptions();
_1.showToast({
title:_2.copy_89017791b3,
icon:'success'
});
}catch(error){
_1.showToast({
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
const _f=((this.data.authorizationEnforced?this.data.managedDepartmentList:this.data.departmentList)||[]).find((_d)=>String(_d.id)===String(id));
if(this.data.authorizationEnforced&&(!_f|| !_f.canDelete))return _0('changed');

const _g=await new Promise((_h)=>{
_1.showModal({
title:_2.copy_21cc5de126,
content:[_f&&_f.name,_2.copy_8fe7c4c171].filter(Boolean).join('\n\n'),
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
const _9=await this.callCloud('deleteDepartment',{id});
if(_9.status!=='success'){
if(_9.status==='in_use'&&this.openDictionaryUsageDialog(
_f&&_f.name,
_9.usages
))return;
_1.showToast({
title:getErrorText(createResultError(_9,_2.copy_076bb5d383)),
icon:'none'
});
return;
}

await this.loadDepartmentList();
await this.loadWorkGroupList();
this.updateHrFormOptions();
_1.showToast({
title:_2.copy_e7dcd6f241,
icon:'success'
});
}catch(error){
_1.showToast({
title:getErrorText(error),
icon:'none'
});
}
}
}
});
