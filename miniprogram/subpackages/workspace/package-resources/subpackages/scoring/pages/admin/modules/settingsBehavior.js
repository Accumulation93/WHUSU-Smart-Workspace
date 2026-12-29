const appToast=require('../../../../../../../../utils/appToast');
const _0=require('../../../../../utils/actionFeedback');
const _1=require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/settingsBehavior');


const utils=require('./adminUtils');
const _2=require('../../../../../../../../utils/orgSession');
const _3=require('../../../../../../../../utils/dateTime');
const{createResultError,getErrorText}=require('../../../../../../../../utils/api');

function canRenameOrganization(_4,id){
return _4.data.isSuperAdmin||Boolean(id&&id===_4.data.currentOrganizationId&&_4.data.canRenameOwnOrganization);
}

module.exports=Behavior({
data:{settingsCopy:_1},
methods:{
applySystemDefaultOrganization(organizationId,organizationName){
this.setData({
systemDefaultOrganizationId:organizationId,
systemDefaultOrganizationName:organizationName
});
},

async loadSystemConfig(){
if(this.data.authorizationEnforced&& !this.data.isSuperAdmin
&&(_2.getSnapshot().role!=='admin'|| !this.data.actionCapabilities['system.settings.read']))return;
const _5=_2.beginRequest(this,'systemConfig');
this.setLoading('settings',true);
try{
const _6=await this.callCloud('getSystemConfig');
if(!_2.isRequestCurrent(this,_5))return;
if(_6.status==='success'&&_6.config){
const _7=_6.config.timezone;
const _8=this.data.timezoneOptions.findIndex(function(_9){
return _9.value===_7;
});
this.setData({
systemConfig:{timezone:_7},
canReadSystemTimezone:Number.isInteger(_7),
canEditSystemTimezone:Number.isInteger(_7)&&(this.data.authorizationEnforced
?_6.config.canUpdateTimezone===true:true),
timezoneIndex:_8>=0?_8:20,
systemDefaultOrganizationId:_6.config.currentOrganization||null
});
this.resolveCurrentOrganizationName();
}
}catch(e){
if(!_2.isRequestCurrent(this,_5)||(e&&e.silent))return;
}finally{
if(_2.isRequestCurrent(this,_5))this.setLoading('settings',false);
}
},

onTimezoneChange(e){
if(!this.data.canEditSystemTimezone)return _0('forbidden');
const idx=Number(e.detail.value);
const _a=this.data.timezoneOptions[idx];
if(_a){
this.setData({
timezoneIndex:idx,
systemConfig:{timezone:_a.value}
});
}
},

async saveSystemConfig(){
if(!this.data.canEditSystemTimezone)return _0('forbidden');
const _5=_2.beginRequest(this,'saveSystemConfig');
this.setLoading('saveSystemConfig',true);
try{
const _6=await this.callCloud('saveSystemConfig',{
timezone:this.data.systemConfig.timezone
});
if(!_2.isRequestCurrent(this,_5))return;
if(_6.status==='success'){
_3.setSystemTimezoneConfig(_6.systemTimezoneOffset,_6.timezoneConfigVersion);
appToast.showToast({title:_1.copy_c1add6c36e,icon:'success'});
}else{
appToast.showToast({title:_6.message||_1.copy_215e3c57da,icon:'none'});
}
}catch(e){
if(!_2.isRequestCurrent(this,_5))return;
appToast.showToast({title:_1.copy_215e3c57da,icon:'none'});
}finally{
if(_2.isRequestCurrent(this,_5))this.setLoading('saveSystemConfig',false);
}
},

async loadOrganizations(){
if(!this.data.canReadOrganizations){
const id=this.data.currentOrganizationId;
const own=this.data.organizationList.find(_b=>_b.id===id);
this.setData({organizationList:this.data.canRenameOwnOrganization&&id
?[own||{id,name:this.data.currentOrganizationName}]:[]});
return;
}
const _5=_2.beginRequest(this,'organizationList');
try{
const _6=await this.callCloud('listOrganizations');
if(!_2.isRequestCurrent(this,_5))return;
if(_6.status==='success'&&this.data.canReadOrganizations){
const _c=_6.list||[];
this.setData({organizationList:this.data.isSuperAdmin?_c:_c.filter(_9=>_9.id===this.data.currentOrganizationId)});
this.resolveCurrentOrganizationName();
}
}catch(e){
if(!_2.isRequestCurrent(this,_5)||(e&&e.silent))return;
}
},

resolveCurrentOrganizationName(){
const _d=this.data.systemDefaultOrganizationId;
if(!_d){
this.setData({systemDefaultOrganizationName:''});
return;
}
const org=this.data.organizationList.find(function(o){return o.id===_d;});
this.setData({systemDefaultOrganizationName:org?org.name:''});
},

openOrgForm(e){
const id=e&&e.currentTarget&&e.currentTarget.dataset.id;
if(!canRenameOrganization(this,id))return _0('forbidden');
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
if(!canRenameOrganization(this,this.data.orgFormData.id))return _0('forbidden');
if(!this.data.orgFormData.name){
appToast.showToast({title:_1.copy_a032183564,icon:'none'});
return;
}
const _5=_2.beginRequest(this,'saveOrganization');
const _e=this.data.orgFormData;
this.setLoading('saveOrganization',true);
try{
const _6=await this.callCloud('saveOrganization',_e);
if(!_2.isRequestCurrent(this,_5))return;
if(_6.status==='success'){
if(!this.data.canReadOrganizations&&_6.organization&&_6.organization.id===_e.id&&typeof _6.organization.name==='string'){
this.setData({organizationList:[_6.organization]});
}
appToast.showToast({title:_1.copy_d41345ef29,icon:'success'});
this.closeOrgForm();
await this.loadOrganizations();
}else{
appToast.showToast({title:_6.message||_1.copy_215e3c57da,icon:'none'});
}
}catch(e){
if(_2.isRequestCurrent(this,_5))appToast.showToast({title:_1.copy_215e3c57da,icon:'none'});
}finally{
if(_2.isRequestCurrent(this,_5))this.setLoading('saveOrganization',false);
}
},

async deleteOrganization(e){
if(!this.data.isSuperAdmin)return;
const organizationId=e.currentTarget.dataset.id;
if(!organizationId)return;
const _f=await new Promise(function(_g){
appToast.showModal({
title:_1.copy_96a69f21ff,
content:_1.copy_c1360f875d,
confirmText:_1.copy_292043f789,
cancelText:_1.copy_4b213fd88a,
success:function(res){_g(res.confirm);}
});
});
if(!_f)return;
this.setLoading('deleteOrganization',true);
appToast.showLoading({title:_1.copy_7946938ca9,mask:true});
try{
const _6=await this.callCloud('deleteOrganization',{organizationId});
if(_6.status==='success'){
appToast.showToast({title:_1.copy_770ca6e54d,icon:'success'});
await this.loadOrganizations();
}else{
appToast.showToast({title:_6.message||_1.copy_076bb5d383,icon:'none'});
}
}catch(e){
appToast.showToast({title:_1.copy_076bb5d383,icon:'none'});
}
appToast.hideLoading();
this.setLoading('deleteOrganization',false);
},

async switchOrganization(e){
if(!this.data.isSuperAdmin)return;
const{id,name}=e.currentTarget.dataset;
if(!id|| !name)return;
const _f=await new Promise(function(_g){
appToast.showModal({
title:_1.setSystemDefaultOrganization,
content:_1.systemDefaultOrganizationHelp+'\n'+name,
confirmText:_1.copy_6616a4de3c,
cancelText:_1.copy_4b213fd88a,
success:function(res){_g(res.confirm);}
});
});
if(!_f)return;

this.setLoading('switchOrganization',true);
appToast.showLoading({title:_1.settingDefaultOrganization,mask:true});

try{
const _6=await this.callCloud('switchOrganization',{
organizationId:id,
organizationName:name
});
if(_6.status==='success'){
appToast.showToast({title:_1.defaultOrganizationSaved(name),icon:'success'});
this.applySystemDefaultOrganization(id,name);
}else{
appToast.showToast({title:getErrorText(createResultError(_6,_1.defaultOrganizationRejected)),icon:'none'});
}
}catch(e){
appToast.showToast({title:_1.defaultOrganizationUnknown,icon:'none'});
}
appToast.hideLoading();
this.setLoading('switchOrganization',false);
},

async createAndSwitchOrganization(){
if(!this.data.isSuperAdmin)return;
if(!this.data.orgFormData.name){
appToast.showToast({title:_1.copy_a032183564,icon:'none'});
return;
}
const organizationName=this.data.orgFormData.name;
const _f=await new Promise(function(_g){
appToast.showModal({
title:_1.setSystemDefaultOrganization,
content:_1.systemDefaultOrganizationHelp+'\n'+organizationName,
confirmText:_1.copy_d5f0842283,
cancelText:_1.copy_4b213fd88a,
success:function(res){_g(res.confirm);}
});
}.bind(this));
if(!_f)return;

this.setLoading('switchOrganization',true);
appToast.showLoading({title:_1.copy_4706701186,mask:true});

let _h=null;
try{

const _i=await this.callCloud('saveOrganization',{name:organizationName});
if(_i.status!=='success'){
appToast.hideLoading();
appToast.showToast({title:getErrorText(createResultError(_i)),icon:'none'});
this.setLoading('switchOrganization',false);
return;
}

_h=_i.organization;
this.setData({orgFormData:{id:_h.id,name:organizationName}});
await this.loadOrganizations();

const _6=await this.callCloud('switchOrganization',{
organizationId:_i.organization.id,
organizationName
});
if(_6.status==='success'){
appToast.showToast({title:_1.defaultOrganizationSaved(organizationName),icon:'success'});
this.closeOrgForm();
this.applySystemDefaultOrganization(_i.organization.id,organizationName);
}else{
appToast.showToast({title:_1.organizationCreatedDefaultRejected(organizationName),icon:'none'});
}
}catch(e){
appToast.showToast({title:_h?_1.organizationCreatedDefaultUnknown(organizationName):getErrorText(e),icon:'none'});
}
appToast.hideLoading();
this.setLoading('switchOrganization',false);
}
}
});
