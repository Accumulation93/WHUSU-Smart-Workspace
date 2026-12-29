const appToast=require('../../../../../../../../utils/appToast');
const _0=require('../../../../../utils/actionFeedback');
const _1=require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/adminManagementBehavior');


const _2=require('./adminUtils');
const{emptyAdminForm}=_2;
const{writeAndOpen}=require('../../../../../utils/filePreview');
const _3=require('../../../../../../../../utils/orgSession');
const _4=require('../../../../../../../../utils/authContext');
const _5=require('../../../../../locales/zh-CN/adminPersonnel');
const{filterAdminCandidates}=require('./adminCandidateView');

module.exports=Behavior({
data:{
adminCandidatePickerVisible:false,
adminAccountCandidates:[],
adminAccountCandidateValue:[],
adminAccountCandidatesLoading:false,
adminAccountCandidatesError:'',
canCreateAdmins:false,
canExportAdmins:false
},
methods:{
async loadAdminList(){
const _6=_3.beginRequest(this,'adminList');
this.setLoading('admins',true);
try{
const _7=_3.getSnapshot().role;
const _8=_4.getRuntimeProfile(_7);
const _9=await this.callCloud('listAdmins',_8&&_8.identityModel==='unified'?{identityModel:'unified'}:{});
if(!_3.isRequestCurrent(this,_6))return;
this.setData({
adminList:_9.list||[],
canManageAdmins:!!_9.canWrite,
canReadAdmins:!!_9.canRead,
canWriteAdmins:!!_9.canWrite,
canCreateAdmins:this.data.authorizationEnforced?_9.canCreate===true:!!_9.canWrite,
canExportAdmins:this.data.authorizationEnforced?this.data.actionCapabilities['system.adminAccounts.export']===true:!!_9.canRead,
manageableAdminLevel:_9.manageableLevel||'',
adminLevelOptions:(_9.creatableLevels||[]).map((_a)=>_a.label),
adminLevelValues:(_9.creatableLevels||[]).map((_a)=>_a.value)
});
}catch(error){
if(!_3.isRequestCurrent(this,_6)||(error&&error.silent))return;
appToast.showToast({
title:_1.copy_6026566679,
icon:'none'
});
}finally{
if(_3.isRequestCurrent(this,_6))this.setLoading('admins',false);
}
},

onAdminFieldInput(e){
const{field}=e.currentTarget.dataset;
const _b=e.detail.value.trim();

this.setData({
adminForm:{
...this.data.adminForm,
[field]:_b
}
});
},

onAdminLevelChange(e){
const idx=Number(e.detail.value)||0;
const adminLevel=this.data.adminLevelValues[idx]||'admin';
this.setData({
adminLevelIndex:idx,
adminForm:{
...this.data.adminForm,
adminLevel
}
});
},

async openAdminCandidatePicker(){
if(this.data.adminForm.id)return;
if(!(this.data.authorizationEnforced?this.data.canCreateAdmins:this.data.canWriteAdmins))return _0('forbidden');
if(!this.data.authorizationEnforced){
const _c=filterAdminCandidates(this._hrList||[],'',0,_5)
.map(({id,name,assignments})=>({id,hrId:id,name,assignments}));
this.setData({adminCandidatePickerVisible:true,adminAccountCandidates:_c,adminAccountCandidatesLoading:false,
adminAccountCandidatesError:'',adminAccountCandidateValue:this.data.adminForm.hrId?[this.data.adminForm.hrId]:[]});
return;
}
const _6=_3.beginRequest(this,'adminAccountCandidates');
this.setData({adminCandidatePickerVisible:true,adminAccountCandidates:[],adminAccountCandidatesLoading:true,
adminAccountCandidatesError:'',adminAccountCandidateValue:this.data.adminForm.hrId?[this.data.adminForm.hrId]:[]});
try{
const _9=await this.callCloud('getAdminAccountCandidates',{});
if(!_3.isRequestCurrent(this,_6)|| !this.data.adminCandidatePickerVisible)return;
if(_9.status!=='success'){this.setData({adminAccountCandidatesError:_9.message||_1.copy_6026566679});return;}
this.setData({adminAccountCandidates:(_9.list||[]).map(_a=>({id:_a.hrId,hrId:_a.hrId,name:_a.name}))});
}catch(_){
if(_3.isRequestCurrent(this,_6))this.setData({adminAccountCandidatesError:_1.copy_6026566679});
}finally{
if(_3.isRequestCurrent(this,_6))this.setData({adminAccountCandidatesLoading:false});
}
},

closeAdminCandidatePicker(){
_3.beginRequest(this,'adminAccountCandidates');
this.setData({adminCandidatePickerVisible:false,adminAccountCandidates:[],adminAccountCandidateValue:[]});
},

confirmAdminCandidatePicker(e){
if(this.data.adminForm.id|| !this.data.adminCandidatePickerVisible)return;
if(!(this.data.authorizationEnforced?this.data.canCreateAdmins:this.data.canWriteAdmins))return _0('forbidden');
const key=(e.detail.keys||[])[0];
const _a=(this.data.adminAccountCandidates||[]).find(_d=>_d.id===key);
const _e= !this.data.authorizationEnforced&&_a&&(this._hrList||[]).find(row=>row.id===_a.hrId);
this.setData({'adminForm.hrId':_a?_a.hrId:'','adminForm.name':_a?_a.name:'','adminForm.studentId':_e?_e.studentId:''});
this.closeAdminCandidatePicker();
},

editAdmin(e){
if(!this.data.canWriteAdmins)return _0('forbidden');

const _f=Number(e.currentTarget.dataset.index);
const _a=this.data.adminList[_f];
if(!_a|| !(this.data.authorizationEnforced?_a.canEdit:_a.canManage))return _0('changed');

const adminLevel=_a.adminLevel||'admin';
const adminLevelIndex=Math.max(0,this.data.adminLevelValues.indexOf(adminLevel));

this.setData({
adminLevelIndex,
adminForm:{
id:_a.id,
hrId:'',
name:_a.name,
studentId:_a.studentId,
adminLevel
},
adminFormVisible:true,
activeTab:'admins'
});
},

resetAdminForm(){
const _g=emptyAdminForm();
_g.adminLevel=this.data.adminLevelValues[0]||'admin';
this.setData({
adminForm:_g,
adminLevelIndex:0,
adminFormVisible:false
});
},

startCreateAdmin(){
if(!(this.data.authorizationEnforced?this.data.canCreateAdmins:this.data.canWriteAdmins))return _0('forbidden');

this.resetAdminForm();
this.setData({activeTab:'admins',adminFormVisible:true});
},

async saveAdmin(){
if(!this.data.canWriteAdmins)return _0('forbidden');

const _g=this.data.adminForm;
if(this.data.authorizationEnforced&&(_g.id
? !(this.data.adminList||[]).some(_a=>_a.id===_g.id&&_a.canEdit)
:!this.data.canCreateAdmins))return _0('forbidden');
if(!_g.name||(!_g.studentId&& !(this.data.authorizationEnforced&&(_g.id||_g.hrId)))){
appToast.showToast({
title:_1.copy_98d4171816,
icon:'none'
});
return;
}

this.setLoading('saveAdmin',true);
try{
const _h=this.data.authorizationEnforced&&_g.id
?{id:_g.id,name:_g.name,adminLevel:_g.adminLevel}:_g;
const _9=await this.callCloud('saveAdmin',_h);
if(_9.status!=='success'){
appToast.showToast({
title:_9.message||_1.copy_215e3c57da,
icon:'none'
});
return;
}

this.resetAdminForm();
await this.loadAdminList();
appToast.showToast({
title:_1.copy_99539c496e,
icon:'success'
});
}catch(error){
appToast.showToast({
title:_1.copy_215e3c57da,
icon:'none'
});
}finally{
this.setLoading('saveAdmin',false);
}
},

async exportAdmins(){
if(!(this.data.authorizationEnforced?this.data.canExportAdmins:this.data.canReadAdmins))return _0('forbidden');

this.setLoading('exportAdmins',true);
try{
const _9=await this.callCloud('exportAdmins');
if(_9.status!=='success'|| !_9.csvContent){
appToast.showToast({
title:_9.message||_1.copy_2b61466286,
icon:'none'
});
return;
}

const filePath=`${wx.env.USER_DATA_PATH}/admin_info_export_${Date.now()}.csv`;
writeAndOpen({filePath,data:_9.csvContent,encoding:'utf8',fileType:'csv'});
}catch(error){
appToast.showToast({
title:_1.copy_2b61466286,
icon:'none'
});
}finally{
this.setLoading('exportAdmins',false);
}
},

deleteAdmin(e){
if(!this.data.canWriteAdmins)return _0('forbidden');

const id=String(e.currentTarget.dataset.id||'');
const _i=(this.data.adminList||[]).find((_a)=>String(_a.id)===id);
if(!id)return;
if(this.data.authorizationEnforced&& !(_i&&_i.canDelete))return _0('changed');
this.setData({
adminDeleteConfirmVisible:true,
adminDeleteConfirmId:id,
adminDeleteConfirmName:_i?_i.name:''
});
},

closeAdminDeleteConfirm(){
this.setData({
adminDeleteConfirmVisible:false,
adminDeleteConfirmId:'',
adminDeleteConfirmName:''
});
},

async confirmDeleteAdmin(){
const id=this.data.adminDeleteConfirmId;
if(!id)return;
if(this.data.authorizationEnforced&& !(this.data.adminList||[]).some(_a=>_a.id===id&&_a.canDelete))return _0('changed');
this.closeAdminDeleteConfirm();
try{
const _9=await this.callCloud('deleteAdmin',{id});
if(_9.status!=='success'){
appToast.showToast({title:_9.message||_1.copy_076bb5d383,icon:'none'});
return;
}
await this.loadAdminList();
appToast.showToast({title:_1.copy_ab0b962d3e,icon:'success'});
}catch(error){
appToast.showToast({title:_1.copy_076bb5d383,icon:'none'});
}
},


}
});
