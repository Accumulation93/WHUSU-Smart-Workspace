const j=require('../../../../../utils/actionFeedback');
const appToast=require('../../../../../../../../utils/appToast');
const b=require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/departmentBehavior');


const n=require('./adminUtils');
const{emptyDepartmentForm}=n;
const f=require('../../../../../../../../utils/orgSession');
const k=require('../../../../../locales/zh-CN/adminPersonnel');
const{createResultError,getErrorText}=require('../../../../../../../../utils/api');

module.exports=Behavior({
behaviors:[require('../../../../../../../../utils/operationEvents').use('!loadDepartmentList onDepartmentFieldInput retryDepartmentList')],
methods:{
async loadDepartmentList(o){
const h=this.data.authorizationEnforced&&this.data.activeTab==='departments'&&o!==true;
const i=f.beginRequest(this,'departmentList');
this.setLoading('departments',true);
try{
const a=h?await this.callCloud('listAuthorizedDictionary',{kind:'department'}):await this.callCloud('listDepartments');
if(!f.isRequestCurrent(this,i))return;
if(a.status!=='success'){
throw createResultError(a,k.dictionaryLoadFailed.departments.description);
}
this.setData({
[h?'managedDepartmentList':'departmentList']:h?a.list||[]:a.departments||[]
});
this.setDictionaryLoadSuccess('departments');
}catch(error){
if(!f.isRequestCurrent(this,i)||(error&&error.silent))return;
this.setDictionaryLoadFailure(
'departments',
k.dictionaryLoadFailed.departments.description
);
}finally{
if(f.isRequestCurrent(this,i))this.setLoading('departments',false);
}
},

retryDepartmentList(){
return this.loadDepartmentList();
},

onDepartmentFieldInput(e){
const{field}=e.currentTarget.dataset;
const l=e.detail.value;
const p=field==='description'?l:l.trim();
this.setData({
departmentForm:{
...this.data.departmentForm,
[field]:p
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
const q=Number(e.currentTarget.dataset.index);
const c=(this.data.authorizationEnforced?this.data.managedDepartmentList||[]:this.data.departmentList)[q];
if(this.data.authorizationEnforced&&(!c|| !c.canUpdate))return j('changed');
if(!c){
return;
}

this.setData({
departmentForm:{
id:c.id,
name:c.name,
description:c.description||''
},
activeTab:'departments'
});
},

async saveDepartment(){
const g=this.data.departmentForm;
if(!g.name){
appToast.showToast({
title:b.copy_2531b7527d,
icon:'none'
});
return;
}

this.setLoading('saveDepartment',true);
try{
const a=await this.callCloud('saveDepartment',{
id:g.id,
name:g.name,
description:g.description
});

if(a.status!=='success'){
appToast.showToast({
title:getErrorText(createResultError(a,b.copy_215e3c57da)),
icon:'none'
});
return;
}

this.setData({departmentForm:emptyDepartmentForm()});
await this.loadDepartmentList();
await this.loadWorkGroupList();
this.updateHrFormOptions();
appToast.showToast({
title:b.copy_89017791b3,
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
const d=((this.data.authorizationEnforced?this.data.managedDepartmentList:this.data.departmentList)||[]).find((c)=>String(c.id)===String(id));
if(this.data.authorizationEnforced&&(!d|| !d.canDelete))return j('changed');

const r=await new Promise((m)=>{
appToast.showModal({
title:b.copy_21cc5de126,
content:[d&&d.name,b.copy_8fe7c4c171].filter(Boolean).join('\n\n'),
confirmText:b.copy_7f31eec657,
cancelText:b.copy_4b213fd88a,
success:(res)=>m(!!res.confirm),
fail:()=>m(false)
});
});

if(!r){
return;
}

try{
const a=await this.callCloud('deleteDepartment',{id});
if(a.status!=='success'){
if(a.status==='in_use'&&this.openDictionaryUsageDialog(
d&&d.name,
a.usages
))return;
appToast.showToast({
title:getErrorText(createResultError(a,b.copy_076bb5d383)),
icon:'none'
});
return;
}

await this.loadDepartmentList();
await this.loadWorkGroupList();
this.updateHrFormOptions();
appToast.showToast({
title:b.copy_e7dcd6f241,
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
