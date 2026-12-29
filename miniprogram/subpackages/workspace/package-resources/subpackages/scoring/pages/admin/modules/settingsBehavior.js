const _0=require('../../../../../../../../utils/appToast');
const _1=require('../../../../../utils/actionFeedback');
const _2=require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/settingsBehavior');


const utils=require('./adminUtils');
const _3=require('../../../../../../../../utils/orgSession');
const _4=require('../../../../../../../../utils/dateTime');
const{createResultError,getErrorText}=require('../../../../../../../../utils/api');

function canRenameOrganization(_5,id){
return _5.data.isSuperAdmin||Boolean(id&&id===_5.data.currentOrganizationId&&_5.data.canRenameOwnOrganization);
}

module.exports=Behavior({
data:{settingsCopy:_2},
methods:{
applySystemDefaultOrganization(organizationId,organizationName){
this.setData({
systemDefaultOrganizationId:organizationId,
systemDefaultOrganizationName:organizationName
});
},

async loadSystemConfig(){
if(this.data.authorizationEnforced&& !this.data.isSuperAdmin
&&(_3.getSnapshot().role!=='admin'|| !this.data.actionCapabilities['system.settings.read']))return;
const _6=_3.beginRequest(this,'systemConfig');
this.setLoading('settings',true);
try{
const _7=await this.callCloud('getSystemConfig');
if(!_3.isRequestCurrent(this,_6))return;
if(_7.status==='success'&&_7.config){
const _8=_7.config.timezone;
const _9=this.data.timezoneOptions.findIndex(function(_a){
return _a.value===_8;
});
this.setData({
systemConfig:{timezone:_8},
canReadSystemTimezone:Number.isInteger(_8),
canEditSystemTimezone:Number.isInteger(_8)&&(this.data.authorizationEnforced
?_7.config.canUpdateTimezone===true:true),
timezoneIndex:_9>=0?_9:20,
systemDefaultOrganizationId:_7.config.currentOrganization||null
});
this.resolveCurrentOrganizationName();
}
}catch(e){
if(!_3.isRequestCurrent(this,_6)||(e&&e.silent))return;
}finally{
if(_3.isRequestCurrent(this,_6))this.setLoading('settings',false);
}
},

onTimezoneChange(e){
if(!this.data.canEditSystemTimezone)return _1('forbidden');
const idx=Number(e.detail.value);
const _b=this.data.timezoneOptions[idx];
if(_b){
this.setData({
timezoneIndex:idx,
systemConfig:{timezone:_b.value}
});
}
},

async saveSystemConfig(){
if(!this.data.canEditSystemTimezone)return _1('forbidden');
const _6=_3.beginRequest(this,'saveSystemConfig');
this.setLoading('saveSystemConfig',true);
try{
const _7=await this.callCloud('saveSystemConfig',{
timezone:this.data.systemConfig.timezone
});
if(!_3.isRequestCurrent(this,_6))return;
if(_7.status==='success'){
_4.setSystemTimezoneConfig(_7.systemTimezoneOffset,_7.timezoneConfigVersion);
_0.showToast({title:_2.copy_c1add6c36e,icon:'success'});
}else{
_0.showToast({title:_7.message||_2.copy_215e3c57da,icon:'none'});
}
}catch(e){
if(!_3.isRequestCurrent(this,_6))return;
_0.showToast({title:_2.copy_215e3c57da,icon:'none'});
}finally{
if(_3.isRequestCurrent(this,_6))this.setLoading('saveSystemConfig',false);
}
},

async loadOrganizations(){
if(!this.data.canReadOrganizations){
const id=this.data.currentOrganizationId;
const own=this.data.organizationList.find(_c=>_c.id===id);
this.setData({organizationList:this.data.canRenameOwnOrganization&&id
?[own||{id,name:this.data.currentOrganizationName}]:[]});
return;
}
const _6=_3.beginRequest(this,'organizationList');
try{
const _7=await this.callCloud('listOrganizations');
if(!_3.isRequestCurrent(this,_6))return;
if(_7.status==='success'&&this.data.canReadOrganizations){
const _d=_7.list||[];
this.setData({organizationList:this.data.isSuperAdmin?_d:_d.filter(_a=>_a.id===this.data.currentOrganizationId)});
this.resolveCurrentOrganizationName();
}
}catch(e){
if(!_3.isRequestCurrent(this,_6)||(e&&e.silent))return;
}
},

resolveCurrentOrganizationName(){
const _e=this.data.systemDefaultOrganizationId;
if(!_e){
this.setData({systemDefaultOrganizationName:''});
return;
}
const org=this.data.organizationList.find(function(o){return o.id===_e;});
this.setData({systemDefaultOrganizationName:org?org.name:''});
},

openOrgForm(e){
const id=e&&e.currentTarget&&e.currentTarget.dataset.id;
if(!canRenameOrganization(this,id))return _1('forbidden');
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
if(!canRenameOrganization(this,this.data.orgFormData.id))return _1('forbidden');
if(!this.data.orgFormData.name){
_0.showToast({title:_2.copy_a032183564,icon:'none'});
return;
}
const _6=_3.beginRequest(this,'saveOrganization');
const _f=this.data.orgFormData;
this.setLoading('saveOrganization',true);
try{
const _7=await this.callCloud('saveOrganization',_f);
if(!_3.isRequestCurrent(this,_6))return;
if(_7.status==='success'){
if(!this.data.canReadOrganizations&&_7.organization&&_7.organization.id===_f.id&&typeof _7.organization.name==='string'){
this.setData({organizationList:[_7.organization]});
}
_0.showToast({title:_2.copy_d41345ef29,icon:'success'});
this.closeOrgForm();
await this.loadOrganizations();
}else{
_0.showToast({title:_7.message||_2.copy_215e3c57da,icon:'none'});
}
}catch(e){
if(_3.isRequestCurrent(this,_6))_0.showToast({title:_2.copy_215e3c57da,icon:'none'});
}finally{
if(_3.isRequestCurrent(this,_6))this.setLoading('saveOrganization',false);
}
},

async deleteOrganization(e){
if(!this.data.isSuperAdmin)return;
const organizationId=e.currentTarget.dataset.id;
if(!organizationId)return;
const _g=await new Promise(function(_h){
_0.showModal({
title:_2.copy_96a69f21ff,
content:_2.copy_c1360f875d,
confirmText:_2.copy_292043f789,
cancelText:_2.copy_4b213fd88a,
success:function(res){_h(res.confirm);}
});
});
if(!_g)return;
this.setLoading('deleteOrganization',true);
_0.showLoading({title:_2.copy_7946938ca9,mask:true});
try{
const _7=await this.callCloud('deleteOrganization',{organizationId});
if(_7.status==='success'){
_0.showToast({title:_2.copy_770ca6e54d,icon:'success'});
await this.loadOrganizations();
}else{
_0.showToast({title:_7.message||_2.copy_076bb5d383,icon:'none'});
}
}catch(e){
_0.showToast({title:_2.copy_076bb5d383,icon:'none'});
}
_0.hideLoading();
this.setLoading('deleteOrganization',false);
},

async switchOrganization(e){
if(!this.data.isSuperAdmin)return;
const{id,name}=e.currentTarget.dataset;
if(!id|| !name)return;
const _g=await new Promise(function(_h){
_0.showModal({
title:_2.setSystemDefaultOrganization,
content:_2.systemDefaultOrganizationHelp+'\n'+name,
confirmText:_2.copy_6616a4de3c,
cancelText:_2.copy_4b213fd88a,
success:function(res){_h(res.confirm);}
});
});
if(!_g)return;

this.setLoading('switchOrganization',true);
_0.showLoading({title:_2.settingDefaultOrganization,mask:true});

try{
const _7=await this.callCloud('switchOrganization',{
organizationId:id,
organizationName:name
});
if(_7.status==='success'){
_0.showToast({title:_2.defaultOrganizationSaved(name),icon:'success'});
this.applySystemDefaultOrganization(id,name);
}else{
_0.showToast({title:getErrorText(createResultError(_7,_2.defaultOrganizationRejected)),icon:'none'});
}
}catch(e){
_0.showToast({title:_2.defaultOrganizationUnknown,icon:'none'});
}
_0.hideLoading();
this.setLoading('switchOrganization',false);
},

async createAndSwitchOrganization(){
if(!this.data.isSuperAdmin)return;
if(!this.data.orgFormData.name){
_0.showToast({title:_2.copy_a032183564,icon:'none'});
return;
}
const organizationName=this.data.orgFormData.name;
const _g=await new Promise(function(_h){
_0.showModal({
title:_2.setSystemDefaultOrganization,
content:_2.systemDefaultOrganizationHelp+'\n'+organizationName,
confirmText:_2.copy_d5f0842283,
cancelText:_2.copy_4b213fd88a,
success:function(res){_h(res.confirm);}
});
}.bind(this));
if(!_g)return;

this.setLoading('switchOrganization',true);
_0.showLoading({title:_2.copy_4706701186,mask:true});

let _i=null;
try{

const _j=await this.callCloud('saveOrganization',{name:organizationName});
if(_j.status!=='success'){
_0.hideLoading();
_0.showToast({title:getErrorText(createResultError(_j)),icon:'none'});
this.setLoading('switchOrganization',false);
return;
}

_i=_j.organization;
this.setData({orgFormData:{id:_i.id,name:organizationName}});
await this.loadOrganizations();

const _7=await this.callCloud('switchOrganization',{
organizationId:_j.organization.id,
organizationName
});
if(_7.status==='success'){
_0.showToast({title:_2.defaultOrganizationSaved(organizationName),icon:'success'});
this.closeOrgForm();
this.applySystemDefaultOrganization(_j.organization.id,organizationName);
}else{
_0.showToast({title:_2.organizationCreatedDefaultRejected(organizationName),icon:'none'});
}
}catch(e){
_0.showToast({title:_i?_2.organizationCreatedDefaultUnknown(organizationName):getErrorText(e),icon:'none'});
}
_0.hideLoading();
this.setLoading('switchOrganization',false);
}
}
});
