const appToast=require('../../../../../../../../utils/appToast');
const f=require('../../../../../utils/actionFeedback');
const d=require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/adminManagementBehavior');


const l=require('./adminUtils');
const{emptyAdminForm}=l;
const{writeAndOpen}=require('../../../../../utils/filePreview');
const g=require('../../../../../../../../utils/orgSession');
const m=require('../../../../../../../../utils/authContext');
const n=require('../../../../../locales/zh-CN/adminPersonnel');
const{filterAdminCandidates}=require('./adminCandidateView');

module.exports=Behavior({
behaviors:[require('../../../../../../../../utils/operationEvents').use('!closeAdminCandidatePicker confirmAdminCandidatePicker loadAdminList onAdminFieldInput')],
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
const h=g.beginRequest(this,'adminList');
this.setLoading('admins',true);
try{
const o=g.getSnapshot().role;
const j=m.getRuntimeProfile(o);
const b=await this.callCloud('listAdmins',j&&j.identityModel==='unified'?{identityModel:'unified'}:{});
if(!g.isRequestCurrent(this,h))return;
this.setData({
adminList:b.list||[],
canManageAdmins:!!b.canWrite,
canReadAdmins:!!b.canRead,
canWriteAdmins:!!b.canWrite,
canCreateAdmins:this.data.authorizationEnforced?b.canCreate===true:!!b.canWrite,
canExportAdmins:this.data.authorizationEnforced?this.data.actionCapabilities['system.adminAccounts.export']===true:!!b.canRead,
manageableAdminLevel:b.manageableLevel||'',
adminLevelOptions:(b.creatableLevels||[]).map((a)=>a.label),
adminLevelValues:(b.creatableLevels||[]).map((a)=>a.value)
});
}catch(error){
if(!g.isRequestCurrent(this,h)||(error&&error.silent))return;
appToast.showToast({
title:d.copy_6026566679,
icon:'none'
});
}finally{
if(g.isRequestCurrent(this,h))this.setLoading('admins',false);
}
},

onAdminFieldInput(e){
const{field}=e.currentTarget.dataset;
const p=e.detail.value.trim();

this.setData({
adminForm:{
...this.data.adminForm,
[field]:p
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
if(!(this.data.authorizationEnforced?this.data.canCreateAdmins:this.data.canWriteAdmins))return f('forbidden');
if(!this.data.authorizationEnforced){
const q=filterAdminCandidates(this._hrList||[],'',0,n)
.map(({id,name,assignments})=>({id,hrId:id,name,assignments}));
this.setData({adminCandidatePickerVisible:true,adminAccountCandidates:q,adminAccountCandidatesLoading:false,
adminAccountCandidatesError:'',adminAccountCandidateValue:this.data.adminForm.hrId?[this.data.adminForm.hrId]:[]});
return;
}
const h=g.beginRequest(this,'adminAccountCandidates');
this.setData({adminCandidatePickerVisible:true,adminAccountCandidates:[],adminAccountCandidatesLoading:true,
adminAccountCandidatesError:'',adminAccountCandidateValue:this.data.adminForm.hrId?[this.data.adminForm.hrId]:[]});
try{
const b=await this.callCloud('getAdminAccountCandidates',{});
if(!g.isRequestCurrent(this,h)|| !this.data.adminCandidatePickerVisible)return;
if(b.status!=='success'){this.setData({adminAccountCandidatesError:b.message||d.copy_6026566679});return;}
this.setData({adminAccountCandidates:(b.list||[]).map(a=>({id:a.hrId,hrId:a.hrId,name:a.name}))});
}catch(_){
if(g.isRequestCurrent(this,h))this.setData({adminAccountCandidatesError:d.copy_6026566679});
}finally{
if(g.isRequestCurrent(this,h))this.setData({adminAccountCandidatesLoading:false});
}
},

closeAdminCandidatePicker(){
g.beginRequest(this,'adminAccountCandidates');
this.setData({adminCandidatePickerVisible:false,adminAccountCandidates:[],adminAccountCandidateValue:[]});
},

confirmAdminCandidatePicker(e){
if(this.data.adminForm.id|| !this.data.adminCandidatePickerVisible)return;
if(!(this.data.authorizationEnforced?this.data.canCreateAdmins:this.data.canWriteAdmins))return f('forbidden');
const key=(e.detail.keys||[])[0];
const a=(this.data.adminAccountCandidates||[]).find(r=>r.id===key);
const k= !this.data.authorizationEnforced&&a&&(this._hrList||[]).find(row=>row.id===a.hrId);
this.setData({'adminForm.hrId':a?a.hrId:'','adminForm.name':a?a.name:'','adminForm.studentId':k?k.studentId:''});
this.closeAdminCandidatePicker();
},

editAdmin(e){
if(!this.data.canWriteAdmins)return f('forbidden');

const s=Number(e.currentTarget.dataset.index);
const a=this.data.adminList[s];
if(!a|| !(this.data.authorizationEnforced?a.canEdit:a.canManage))return f('changed');

const adminLevel=a.adminLevel||'admin';
const adminLevelIndex=Math.max(0,this.data.adminLevelValues.indexOf(adminLevel));

this.setData({
adminLevelIndex,
adminForm:{
id:a.id,
hrId:'',
name:a.name,
studentId:a.studentId,
adminLevel
},
adminFormVisible:true,
activeTab:'admins'
});
},

resetAdminForm(){
const c=emptyAdminForm();
c.adminLevel=this.data.adminLevelValues[0]||'admin';
this.setData({
adminForm:c,
adminLevelIndex:0,
adminFormVisible:false
});
},

startCreateAdmin(){
if(!(this.data.authorizationEnforced?this.data.canCreateAdmins:this.data.canWriteAdmins))return f('forbidden');

this.resetAdminForm();
this.setData({activeTab:'admins',adminFormVisible:true});
},

async saveAdmin(){
if(!this.data.canWriteAdmins)return f('forbidden');

const c=this.data.adminForm;
if(this.data.authorizationEnforced&&(c.id
? !(this.data.adminList||[]).some(a=>a.id===c.id&&a.canEdit)
:!this.data.canCreateAdmins))return f('forbidden');
if(!c.name||(!c.studentId&& !(this.data.authorizationEnforced&&(c.id||c.hrId)))){
appToast.showToast({
title:d.copy_98d4171816,
icon:'none'
});
return;
}

this.setLoading('saveAdmin',true);
try{
const t=this.data.authorizationEnforced&&c.id
?{id:c.id,name:c.name,adminLevel:c.adminLevel}:c;
const b=await this.callCloud('saveAdmin',t);
if(b.status!=='success'){
appToast.showToast({
title:b.message||d.copy_215e3c57da,
icon:'none'
});
return;
}

this.resetAdminForm();
await this.loadAdminList();
appToast.showToast({
title:d.copy_99539c496e,
icon:'success'
});
}catch(error){
appToast.showToast({
title:d.copy_215e3c57da,
icon:'none'
});
}finally{
this.setLoading('saveAdmin',false);
}
},

async exportAdmins(){
if(!(this.data.authorizationEnforced?this.data.canExportAdmins:this.data.canReadAdmins))return f('forbidden');

this.setLoading('exportAdmins',true);
try{
const b=await this.callCloud('exportAdmins');
if(b.status!=='success'|| !b.csvContent){
appToast.showToast({
title:b.message||d.copy_2b61466286,
icon:'none'
});
return;
}

const filePath=`${wx.env.USER_DATA_PATH}/admin_info_export_${Date.now()}.csv`;
writeAndOpen({filePath,data:b.csvContent,encoding:'utf8',fileType:'csv'});
}catch(error){
appToast.showToast({
title:d.copy_2b61466286,
icon:'none'
});
}finally{
this.setLoading('exportAdmins',false);
}
},

deleteAdmin(e){
if(!this.data.canWriteAdmins)return f('forbidden');

const id=String(e.currentTarget.dataset.id||'');
const i=(this.data.adminList||[]).find((a)=>String(a.id)===id);
if(!id)return;
if(this.data.authorizationEnforced&& !(i&&i.canDelete))return f('changed');
this.setData({
adminDeleteConfirmVisible:true,
adminDeleteConfirmId:id,
adminDeleteConfirmName:i?i.name:''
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
if(this.data.authorizationEnforced&& !(this.data.adminList||[]).some(a=>a.id===id&&a.canDelete))return f('changed');
this.closeAdminDeleteConfirm();
try{
const b=await this.callCloud('deleteAdmin',{id});
if(b.status!=='success'){
appToast.showToast({title:b.message||d.copy_076bb5d383,icon:'none'});
return;
}
await this.loadAdminList();
appToast.showToast({title:d.copy_ab0b962d3e,icon:'success'});
}catch(error){
appToast.showToast({title:d.copy_076bb5d383,icon:'none'});
}
},


}
});
