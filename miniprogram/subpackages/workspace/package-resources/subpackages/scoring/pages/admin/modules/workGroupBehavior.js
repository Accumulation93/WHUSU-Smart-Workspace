const n=require('../../../../../utils/actionFeedback');
const appToast=require('../../../../../../../../utils/appToast');
const c=require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/workGroupBehavior');


const r=require('./adminUtils');
const{emptyWorkGroupForm}=r;
const j=require('../../../../../../../../utils/orgSession');
const o=require('../../../../../locales/zh-CN/adminPersonnel');
const{createResultError,getErrorText}=require('../../../../../../../../utils/api');

module.exports=Behavior({
behaviors:[require('../../../../../../../../utils/operationEvents').use('deleteWorkGroup editWorkGroup onWorkGroupDepartmentChange saveWorkGroup startCreateWorkGroup')],
methods:{
async loadWorkGroupList(){
const k=this.data.authorizationEnforced&&this.data.activeTab==='workGroups';
const l=j.beginRequest(this,'workGroupList');
this.setLoading('workGroups',true);
try{
const f=k?await this.callCloud('listAuthorizedDictionary',{kind:'work_group'}):await this.callCloud('listWorkGroups');
if(!j.isRequestCurrent(this,l))return;
if(f.status!=='success'){
throw createResultError(f,o.dictionaryLoadFailed.workGroups.description);
}
const s=(k?f.list||[]:f.workGroups||[]).map((a)=>{
const department=this.data.departmentList.find(d=>(
(a.departmentId&&d.id===a.departmentId)||(a.departmentCode&&d.code===a.departmentCode)
));
return{
...a,
departmentCode:a.departmentCode||(department?department.code:''),
departmentName:a.departmentName||(department?department.name:'')
};
});
this.setData({
[k?'managedWorkGroupList':'workGroupList']:s
});
this.setDictionaryLoadSuccess('workGroups');
}catch(error){
if(!j.isRequestCurrent(this,l)||(error&&error.silent))return;
this.setDictionaryLoadFailure(
'workGroups',
o.dictionaryLoadFailed.workGroups.description
);
}finally{
if(j.isRequestCurrent(this,l))this.setLoading('workGroups',false);
}
},

retryWorkGroupList(){
return this.loadWorkGroupList();
},

onWorkGroupFieldInput(e){
const{field}=e.currentTarget.dataset;
const p=e.detail.value;
const t=field==='description'?p:p.trim();
this.setData({
workGroupForm:{
...this.data.workGroupForm,
[field]:t
}
});
},

onWorkGroupDepartmentChange(e){
const b=Number(e.detail.value);
const department=this.data.departmentList[b];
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
const b=Number(e.currentTarget.dataset.index);
const a=(this.data.authorizationEnforced?this.data.managedWorkGroupList||[]:this.data.workGroupList)[b];
if(this.data.authorizationEnforced&&(!a|| !a.canUpdate))return n('changed');
if(!a){
return;
}

this.setData({
workGroupForm:{
id:a.id,
name:a.name,
departmentId:a.departmentId,
departmentCode:a.departmentCode,
departmentName:a.departmentName,
description:a.description||''
},
activeTab:'workGroups'
});
},

async saveWorkGroup(){
const g=this.data.workGroupForm;
if(!g.name){
appToast.showToast({
title:c.copy_ce1f5597c6,
icon:'none'
});
return;
}

this.setLoading('saveWorkGroup',true);
try{
const f=await this.callCloud('saveWorkGroup',{
id:g.id,
name:g.name,
departmentId:g.departmentId,
departmentCode:g.departmentCode,
description:g.description
});

if(f.status!=='success'){
appToast.showToast({
title:getErrorText(createResultError(f,c.copy_215e3c57da)),
icon:'none'
});
return;
}

this.setData({workGroupForm:emptyWorkGroupForm()});
await this.loadWorkGroupList();
this.updateWorkGroupOptions();
appToast.showToast({
title:c.copy_4fdb08add2,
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
const h=((this.data.authorizationEnforced?this.data.managedWorkGroupList:this.data.workGroupList)||[]).find((a)=>String(a.id)===String(id));
if(this.data.authorizationEnforced&&(!h|| !h.canDelete))return n('changed');

const u=await new Promise((q)=>{
appToast.showModal({
title:c.copy_2bc5d4cf83,
content:[h&&h.name,c.copy_e9870f418c].filter(Boolean).join('\n\n'),
confirmText:c.copy_7f31eec657,
cancelText:c.copy_4b213fd88a,
success:(res)=>q(!!res.confirm),
fail:()=>q(false)
});
});

if(!u){
return;
}

try{
const f=await this.callCloud('deleteWorkGroup',{id});
if(f.status!=='success'){
if(f.status==='in_use'&&this.openDictionaryUsageDialog(
h&&h.name,
f.usages
))return;
appToast.showToast({
title:getErrorText(createResultError(f,c.copy_076bb5d383)),
icon:'none'
});
return;
}

await this.loadWorkGroupList();
this.updateWorkGroupOptions();
appToast.showToast({
title:c.copy_1d828c61a6,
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
const departmentOptions=this.data.departmentList.map(a=>a.name);
const identityOptions=this.data.identityList.map(a=>a.name);

this.setData({
departmentOptions,
identityOptions
});

this.updateWorkGroupOptions();
},

updateWorkGroupOptions(){
const{departmentId,department}=this.data.hrForm;
if(!departmentId&& !department){
this.setData({workGroupOptions:[c.copy_54e953f1bb]});
return;
}

const i=this.data.departmentList.find(d=>d.id===departmentId||d.name===department);
if(!i){
this.setData({workGroupOptions:[c.copy_54e953f1bb]});
return;
}

const m=String(i.id);
const workGroupOptions=[c.copy_54e953f1bb,...this.data.workGroupList
.filter(wg=>String(wg.departmentId)===m)
.map(wg=>wg.name)];

this.setData({workGroupOptions});
},

onHrDepartmentChange(e){
const b=Number(e.detail.value);
const department=this.data.departmentOptions[b];
const i=this.data.departmentList[b]||{};

this.setData({
hrForm:{
...this.data.hrForm,
departmentId:i.id||'',
department,
workGroupId:'',
workGroup:''
}
});

this.updateWorkGroupOptions();
},

onHrIdentityChange(e){
const b=Number(e.detail.value);
const identity=this.data.identityOptions[b];
const v=this.data.identityList[b]||{};

this.setData({
hrForm:{
...this.data.hrForm,
identityId:v.id||'',
identity
}
});
},

onHrWorkGroupChange(e){
const b=Number(e.detail.value);
if(b===0){
this.setData({
hrForm:{
...this.data.hrForm,
workGroupId:'',
workGroup:''
}
});
return;
}

const workGroup=this.data.workGroupOptions[b];
const i=this.data.departmentList.find(d=>d.id===this.data.hrForm.departmentId||d.name===this.data.hrForm.department)||{};
const m=String(i.id);
const w=this.data.workGroupList.filter(wg=>String(wg.departmentId)===m);
const x=w[b-1]||{};

this.setData({
hrForm:{
...this.data.hrForm,
workGroupId:x.id||'',
workGroup
}
});
}
}
});
