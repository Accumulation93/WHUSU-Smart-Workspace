const _0=require('../../../../../../../../utils/appToast');
const _1=require('../../../../../utils/actionFeedback');
const _2=require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/adminManagementBehavior');


const _3=require('./adminUtils');
const{emptyAdminForm}=_3;
const{writeAndOpen}=require('../../../../../utils/filePreview');
const _4=require('../../../../../../../../utils/orgSession');
const _5=require('../../../../../../../../utils/authContext');
const _6=require('../../../../../locales/zh-CN/adminPersonnel');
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
const _7=_4.beginRequest(this,'adminList');
this.setLoading('admins',true);
try{
const _8=_4.getSnapshot().role;
const _9=_5.getRuntimeProfile(_8);
const _a=await this.callCloud('listAdmins',_9&&_9.identityModel==='unified'?{identityModel:'unified'}:{});
if(!_4.isRequestCurrent(this,_7))return;
this.setData({
adminList:_a.list||[],
canManageAdmins:!!_a.canWrite,
canReadAdmins:!!_a.canRead,
canWriteAdmins:!!_a.canWrite,
canCreateAdmins:this.data.authorizationEnforced?_a.canCreate===true:!!_a.canWrite,
canExportAdmins:this.data.authorizationEnforced?this.data.actionCapabilities['system.adminAccounts.export']===true:!!_a.canRead,
manageableAdminLevel:_a.manageableLevel||'',
adminLevelOptions:(_a.creatableLevels||[]).map((_b)=>_b.label),
adminLevelValues:(_a.creatableLevels||[]).map((_b)=>_b.value)
});
}catch(error){
if(!_4.isRequestCurrent(this,_7)||(error&&error.silent))return;
_0.showToast({
title:_2.copy_6026566679,
icon:'none'
});
}finally{
if(_4.isRequestCurrent(this,_7))this.setLoading('admins',false);
}
},

onAdminFieldInput(e){
const{field}=e.currentTarget.dataset;
const _c=e.detail.value.trim();

this.setData({
adminForm:{
...this.data.adminForm,
[field]:_c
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
if(!(this.data.authorizationEnforced?this.data.canCreateAdmins:this.data.canWriteAdmins))return _1('forbidden');
if(!this.data.authorizationEnforced){
const _d=filterAdminCandidates(this._hrList||[],'',0,_6)
.map(({id,name,assignments})=>({id,hrId:id,name,assignments}));
this.setData({adminCandidatePickerVisible:true,adminAccountCandidates:_d,adminAccountCandidatesLoading:false,
adminAccountCandidatesError:'',adminAccountCandidateValue:this.data.adminForm.hrId?[this.data.adminForm.hrId]:[]});
return;
}
const _7=_4.beginRequest(this,'adminAccountCandidates');
this.setData({adminCandidatePickerVisible:true,adminAccountCandidates:[],adminAccountCandidatesLoading:true,
adminAccountCandidatesError:'',adminAccountCandidateValue:this.data.adminForm.hrId?[this.data.adminForm.hrId]:[]});
try{
const _a=await this.callCloud('getAdminAccountCandidates',{});
if(!_4.isRequestCurrent(this,_7)|| !this.data.adminCandidatePickerVisible)return;
if(_a.status!=='success'){this.setData({adminAccountCandidatesError:_a.message||_2.copy_6026566679});return;}
this.setData({adminAccountCandidates:(_a.list||[]).map(_b=>({id:_b.hrId,hrId:_b.hrId,name:_b.name}))});
}catch(_){
if(_4.isRequestCurrent(this,_7))this.setData({adminAccountCandidatesError:_2.copy_6026566679});
}finally{
if(_4.isRequestCurrent(this,_7))this.setData({adminAccountCandidatesLoading:false});
}
},

closeAdminCandidatePicker(){
_4.beginRequest(this,'adminAccountCandidates');
this.setData({adminCandidatePickerVisible:false,adminAccountCandidates:[],adminAccountCandidateValue:[]});
},

confirmAdminCandidatePicker(e){
if(this.data.adminForm.id|| !this.data.adminCandidatePickerVisible)return;
if(!(this.data.authorizationEnforced?this.data.canCreateAdmins:this.data.canWriteAdmins))return _1('forbidden');
const key=(e.detail.keys||[])[0];
const _b=(this.data.adminAccountCandidates||[]).find(_e=>_e.id===key);
const _f= !this.data.authorizationEnforced&&_b&&(this._hrList||[]).find(row=>row.id===_b.hrId);
this.setData({'adminForm.hrId':_b?_b.hrId:'','adminForm.name':_b?_b.name:'','adminForm.studentId':_f?_f.studentId:''});
this.closeAdminCandidatePicker();
},

editAdmin(e){
if(!this.data.canWriteAdmins)return _1('forbidden');

const _g=Number(e.currentTarget.dataset.index);
const _b=this.data.adminList[_g];
if(!_b|| !(this.data.authorizationEnforced?_b.canEdit:_b.canManage))return _1('changed');

const adminLevel=_b.adminLevel||'admin';
const adminLevelIndex=Math.max(0,this.data.adminLevelValues.indexOf(adminLevel));

this.setData({
adminLevelIndex,
adminForm:{
id:_b.id,
hrId:'',
name:_b.name,
studentId:_b.studentId,
adminLevel
},
adminFormVisible:true,
activeTab:'admins'
});
},

resetAdminForm(){
const _h=emptyAdminForm();
_h.adminLevel=this.data.adminLevelValues[0]||'admin';
this.setData({
adminForm:_h,
adminLevelIndex:0,
adminFormVisible:false
});
},

startCreateAdmin(){
if(!(this.data.authorizationEnforced?this.data.canCreateAdmins:this.data.canWriteAdmins))return _1('forbidden');

this.resetAdminForm();
this.setData({activeTab:'admins',adminFormVisible:true});
},

async saveAdmin(){
if(!this.data.canWriteAdmins)return _1('forbidden');

const _h=this.data.adminForm;
if(this.data.authorizationEnforced&&(_h.id
? !(this.data.adminList||[]).some(_b=>_b.id===_h.id&&_b.canEdit)
:!this.data.canCreateAdmins))return _1('forbidden');
if(!_h.name||(!_h.studentId&& !(this.data.authorizationEnforced&&(_h.id||_h.hrId)))){
_0.showToast({
title:_2.copy_98d4171816,
icon:'none'
});
return;
}

this.setLoading('saveAdmin',true);
try{
const _i=this.data.authorizationEnforced&&_h.id
?{id:_h.id,name:_h.name,adminLevel:_h.adminLevel}:_h;
const _a=await this.callCloud('saveAdmin',_i);
if(_a.status!=='success'){
_0.showToast({
title:_a.message||_2.copy_215e3c57da,
icon:'none'
});
return;
}

this.resetAdminForm();
await this.loadAdminList();
_0.showToast({
title:_2.copy_99539c496e,
icon:'success'
});
}catch(error){
_0.showToast({
title:_2.copy_215e3c57da,
icon:'none'
});
}finally{
this.setLoading('saveAdmin',false);
}
},

async exportAdmins(){
if(!(this.data.authorizationEnforced?this.data.canExportAdmins:this.data.canReadAdmins))return _1('forbidden');

this.setLoading('exportAdmins',true);
try{
const _a=await this.callCloud('exportAdmins');
if(_a.status!=='success'|| !_a.csvContent){
_0.showToast({
title:_a.message||_2.copy_2b61466286,
icon:'none'
});
return;
}

const filePath=`${wx.env.USER_DATA_PATH}/admin_info_export_${Date.now()}.csv`;
writeAndOpen({filePath,data:_a.csvContent,encoding:'utf8',fileType:'csv'});
}catch(error){
_0.showToast({
title:_2.copy_2b61466286,
icon:'none'
});
}finally{
this.setLoading('exportAdmins',false);
}
},

deleteAdmin(e){
if(!this.data.canWriteAdmins)return _1('forbidden');

const id=String(e.currentTarget.dataset.id||'');
const _j=(this.data.adminList||[]).find((_b)=>String(_b.id)===id);
if(!id)return;
if(this.data.authorizationEnforced&& !(_j&&_j.canDelete))return _1('changed');
this.setData({
adminDeleteConfirmVisible:true,
adminDeleteConfirmId:id,
adminDeleteConfirmName:_j?_j.name:''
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
if(this.data.authorizationEnforced&& !(this.data.adminList||[]).some(_b=>_b.id===id&&_b.canDelete))return _1('changed');
this.closeAdminDeleteConfirm();
try{
const _a=await this.callCloud('deleteAdmin',{id});
if(_a.status!=='success'){
_0.showToast({title:_a.message||_2.copy_076bb5d383,icon:'none'});
return;
}
await this.loadAdminList();
_0.showToast({title:_2.copy_ab0b962d3e,icon:'success'});
}catch(error){
_0.showToast({title:_2.copy_076bb5d383,icon:'none'});
}
},


}
});
