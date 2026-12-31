const appToast=require('../../../../../../../../utils/appToast');
const i=require('../../../../../utils/actionFeedback');
const a=require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/settingsBehavior');


const c=require('../../../../../../../../utils/orgSession');
const t=require('../../../../../../../../utils/dateTime');
const{createResultError,getErrorText}=require('../../../../../../../../utils/api');

function canRenameOrganization(k,id){
return k.data.isSuperAdmin||Boolean(id&&id===k.data.currentOrganizationId&&k.data.canRenameOwnOrganization);
}

module.exports=Behavior({
behaviors:[require('../../../../../../../../utils/operationEvents').use('!applySystemDefaultOrganization loadOrganizations loadSystemConfig onOrgFieldInput resolveCurrentOrganizationName')],
data:{settingsCopy:a},
methods:{
applySystemDefaultOrganization(organizationId,organizationName){
this.setData({
systemDefaultOrganizationId:organizationId,
systemDefaultOrganizationName:organizationName
});
},

async loadSystemConfig(){
if(this.data.authorizationEnforced&& !this.data.isSuperAdmin
&&(c.getSnapshot().role!=='admin'|| !this.data.actionCapabilities['system.settings.read']))return;
const d=c.beginRequest(this,'systemConfig');
this.setLoading('settings',true);
try{
const b=await this.callCloud('getSystemConfig');
if(!c.isRequestCurrent(this,d))return;
if(b.status==='success'&&b.config){
const j=b.config.timezone;
const n=this.data.timezoneOptions.findIndex(function(l){
return l.value===j;
});
this.setData({
systemConfig:{timezone:j},
canReadSystemTimezone:Number.isInteger(j),
canEditSystemTimezone:Number.isInteger(j)&&(this.data.authorizationEnforced
?b.config.canUpdateTimezone===true:true),
timezoneIndex:n>=0?n:20,
systemDefaultOrganizationId:b.config.currentOrganization||null
});
this.resolveCurrentOrganizationName();
}
}catch(e){
if(!c.isRequestCurrent(this,d)||(e&&e.silent))return;
}finally{
if(c.isRequestCurrent(this,d))this.setLoading('settings',false);
}
},

onTimezoneChange(e){
if(!this.data.canEditSystemTimezone)return i('forbidden');
const idx=Number(e.detail.value);
const p=this.data.timezoneOptions[idx];
if(p){
this.setData({
timezoneIndex:idx,
systemConfig:{timezone:p.value}
});
}
},

async saveSystemConfig(){
if(!this.data.canEditSystemTimezone)return i('forbidden');
const d=c.beginRequest(this,'saveSystemConfig');
this.setLoading('saveSystemConfig',true);
try{
const b=await this.callCloud('saveSystemConfig',{
timezone:this.data.systemConfig.timezone
});
if(!c.isRequestCurrent(this,d))return;
if(b.status==='success'){
t.setSystemTimezoneConfig(b.systemTimezoneOffset,b.timezoneConfigVersion);
appToast.showToast({title:a.copy_c1add6c36e,icon:'success'});
}else{
appToast.showToast({title:b.message||a.copy_215e3c57da,icon:'none'});
}
}catch(e){
if(!c.isRequestCurrent(this,d))return;
appToast.showToast({title:a.copy_215e3c57da,icon:'none'});
}finally{
if(c.isRequestCurrent(this,d))this.setLoading('saveSystemConfig',false);
}
},

async loadOrganizations(){
if(!this.data.canReadOrganizations){
const id=this.data.currentOrganizationId;
const own=this.data.organizationList.find(u=>u.id===id);
this.setData({organizationList:this.data.canRenameOwnOrganization&&id
?[own||{id,name:this.data.currentOrganizationName}]:[]});
return;
}
const d=c.beginRequest(this,'organizationList');
try{
const b=await this.callCloud('listOrganizations');
if(!c.isRequestCurrent(this,d))return;
if(b.status==='success'&&this.data.canReadOrganizations){
const q=b.list||[];
this.setData({organizationList:this.data.isSuperAdmin?q:q.filter(l=>l.id===this.data.currentOrganizationId)});
this.resolveCurrentOrganizationName();
}
}catch(e){
if(!c.isRequestCurrent(this,d)||(e&&e.silent))return;
}
},

resolveCurrentOrganizationName(){
const r=this.data.systemDefaultOrganizationId;
if(!r){
this.setData({systemDefaultOrganizationName:''});
return;
}
const org=this.data.organizationList.find(function(o){return o.id===r;});
this.setData({systemDefaultOrganizationName:org?org.name:''});
},

openOrgForm(e){
const id=e&&e.currentTarget&&e.currentTarget.dataset.id;
if(!canRenameOrganization(this,id))return i('forbidden');
if(id){
const org=this.data.organizationList.find(function(o){return o.id===id;});
if(!org)return;
this.setData({orgFormVisible:true,orgFormData:{id,name:org.name}});
}else{
this.setData({orgFormVisible:true,orgFormData:{name:''}});
}
},

closeOrgForm(){
this.setData({orgFormVisible:false,orgFormData:{name:''}});
},

onOrgFieldInput(e){
this.setData({
orgFormData:{...this.data.orgFormData,name:e.detail.value.trim()}
});
},

async saveOrganization(){
if(this.data.loadingMap.saveOrganization)return;
if(!canRenameOrganization(this,this.data.orgFormData.id))return i('forbidden');
if(!this.data.orgFormData.name){
appToast.showToast({title:a.copy_a032183564,icon:'none'});
return;
}
const d=c.beginRequest(this,'saveOrganization');
const s=this.data.orgFormData;
this.setLoading('saveOrganization',true);
try{
const b=await this.callCloud('saveOrganization',s);
if(!c.isRequestCurrent(this,d))return;
if(b.status==='success'){
if(!this.data.canReadOrganizations&&b.organization&&b.organization.id===s.id&&typeof b.organization.name==='string'){
this.setData({organizationList:[b.organization]});
}
appToast.showToast({title:a.copy_d41345ef29,icon:'success'});
this.closeOrgForm();
await this.loadOrganizations();
}else{
appToast.showToast({title:b.message||a.copy_215e3c57da,icon:'none'});
}
}catch(e){
if(c.isRequestCurrent(this,d))appToast.showToast({title:a.copy_215e3c57da,icon:'none'});
}finally{
if(c.isRequestCurrent(this,d))this.setLoading('saveOrganization',false);
}
},

async deleteOrganization(e){
if(!this.data.isSuperAdmin)return;
const organizationId=e.currentTarget.dataset.id;
if(!organizationId)return;
const f=await new Promise(function(g){
appToast.showModal({
title:a.copy_96a69f21ff,
content:a.copy_c1360f875d,
confirmText:a.copy_292043f789,
cancelText:a.copy_4b213fd88a,
success:function(res){g(res.confirm);}
});
});
if(!f)return;
this.setLoading('deleteOrganization',true);
appToast.showLoading({title:a.copy_7946938ca9,mask:true});
try{
const b=await this.callCloud('deleteOrganization',{organizationId});
if(b.status==='success'){
appToast.showToast({title:a.copy_770ca6e54d,icon:'success'});
await this.loadOrganizations();
}else{
appToast.showToast({title:b.message||a.copy_076bb5d383,icon:'none'});
}
}catch(e){
appToast.showToast({title:a.copy_076bb5d383,icon:'none'});
}
appToast.hideLoading();
this.setLoading('deleteOrganization',false);
},

async switchOrganization(e){
if(!this.data.isSuperAdmin)return;
const{id,name}=e.currentTarget.dataset;
if(!id|| !name)return;
const f=await new Promise(function(g){
appToast.showModal({
title:a.setSystemDefaultOrganization,
content:a.systemDefaultOrganizationHelp+'\n'+name,
confirmText:a.copy_6616a4de3c,
cancelText:a.copy_4b213fd88a,
success:function(res){g(res.confirm);}
});
});
if(!f)return;

this.setLoading('switchOrganization',true);
appToast.showLoading({title:a.settingDefaultOrganization,mask:true});

try{
const b=await this.callCloud('switchOrganization',{
organizationId:id,
organizationName:name
});
if(b.status==='success'){
appToast.showToast({title:a.defaultOrganizationSaved(name),icon:'success'});
this.applySystemDefaultOrganization(id,name);
}else{
appToast.showToast({title:getErrorText(createResultError(b,a.defaultOrganizationRejected)),icon:'none'});
}
}catch(e){
appToast.showToast({title:a.defaultOrganizationUnknown,icon:'none'});
}
appToast.hideLoading();
this.setLoading('switchOrganization',false);
},

async createAndSwitchOrganization(){
if(!this.data.isSuperAdmin)return;
if(!this.data.orgFormData.name){
appToast.showToast({title:a.copy_a032183564,icon:'none'});
return;
}
const organizationName=this.data.orgFormData.name;
const f=await new Promise(function(g){
appToast.showModal({
title:a.setSystemDefaultOrganization,
content:a.systemDefaultOrganizationHelp+'\n'+organizationName,
confirmText:a.copy_d5f0842283,
cancelText:a.copy_4b213fd88a,
success:function(res){g(res.confirm);}
});
}.bind(this));
if(!f)return;

this.setLoading('switchOrganization',true);
appToast.showLoading({title:a.copy_4706701186,mask:true});

let m=null;
try{

const h=await this.callCloud('saveOrganization',{name:organizationName});
if(h.status!=='success'){
appToast.hideLoading();
appToast.showToast({title:getErrorText(createResultError(h)),icon:'none'});
this.setLoading('switchOrganization',false);
return;
}

m=h.organization;
this.setData({orgFormData:{id:m.id,name:organizationName}});
await this.loadOrganizations();

const b=await this.callCloud('switchOrganization',{
organizationId:h.organization.id,
organizationName
});
if(b.status==='success'){
appToast.showToast({title:a.defaultOrganizationSaved(organizationName),icon:'success'});
this.closeOrgForm();
this.applySystemDefaultOrganization(h.organization.id,organizationName);
}else{
appToast.showToast({title:a.organizationCreatedDefaultRejected(organizationName),icon:'none'});
}
}catch(e){
appToast.showToast({title:m?a.organizationCreatedDefaultUnknown(organizationName):getErrorText(e),icon:'none'});
}
appToast.hideLoading();
this.setLoading('switchOrganization',false);
}
}
});
