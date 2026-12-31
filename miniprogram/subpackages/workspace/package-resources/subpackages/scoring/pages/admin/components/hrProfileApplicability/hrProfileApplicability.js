'use strict';
const h=require('../../../../../../utils/actionFeedback');
const appToast=require('../../../../../../../../../utils/appToast');
const n=require('../../../../../../utils/workGroupScope');

const copy=require('../../../../../../locales/zh-CN/hrProfileApplicability');
const i=require('../../../../../../../../../locales/zh-CN/authorization');
const common=require('../../../../../../../../../locales/zh-CN/common');
const s=require('../../../../../../../../../locales/zh-CN/requestFeedback');
const{callFunction,createResultError,getErrorText}=require('../../../../../../../../../utils/api');
const e=require('../../../../../../../../../utils/orgSession');
const dimensions=[
{key:'natureId',label:i.nature},
{key:'departmentId',label:i.department},
{key:'identityCategoryId',label:i.identityCategory},
{key:'workGroupId',label:i.workGroup}
];

function cloneRules(t){
return t.map(a=>{
const o={};
Object.keys(a).forEach(key=>{o[key]=a[key].slice();});
return o;
});
}

Component({
behaviors:[require('../../../../../../../../../utils/operationEvents').use('!canDiscard canEdit clear isCurrent render requireEdit')],
options:{styleIsolation:'apply-shared'},
properties:{snapshotId:{type:String,value:''},canEdit:{type:Boolean,value:false}},
data:{copy,common,dimensions,opened:false,loading:false,saving:false,fields:[],fieldIndex:0,
groups:[],groupIndex:-1,dimensionIndex:0,options:[],dirty:false,reloadRequired:false,notice:'',savedAwaitingRead:false},
observers:{
snapshotId(){if(this._active)this.clear();}
},
lifetimes:{
attached(){this._active=true;},
detached(){this._active=false;e.invalidateRequests(this);}
},
pageLifetimes:{
hide(){this._active=false;this.clear();},
show(){this._active=true;}
},
methods:{
clear(){
e.invalidateRequests(this);
this._snapshot=null;
this._rules=[];
this.setData({opened:false,loading:false,saving:false,fields:[],fieldIndex:0,
groups:[],groupIndex:-1,dimensionIndex:0,options:[],dirty:false,reloadRequired:false,notice:'',savedAwaitingRead:false});
},
isCurrent(c){return this._active&&e.isRequestCurrent(this,c);},
canEdit(){return this.properties.canEdit&& !this.data.saving&& !this.data.loading&& !this.data.reloadRequired;},
requireEdit(){
if(!this._active||this.data.saving||this.data.loading||this.data.reloadRequired)return false;
if(this.properties.canEdit)return true;
h('forbidden');
return false;
},
canDiscard(){
if(!this.data.dirty||this.data.savedAwaitingRead)return Promise.resolve(true);
return new Promise(p=>appToast.showModal({title:copy.discardTitle,content:copy.discardBody,
confirmText:copy.discard,cancelText:copy.cancel,success:b=>p(b.confirm),fail:()=>p(false)}));
},
select(fieldIndex){
const d=this._snapshot&&this._snapshot.fields[fieldIndex];
this._rules=d?cloneRules(d.rules):[];
this.setData({fieldIndex,dimensionIndex:0});
this.render(this._rules.length===1?0:-1);
},
render(groupIndex){
const d=this._snapshot&&this._snapshot.fields[this.data.fieldIndex];
const g=dimensions[this.data.dimensionIndex];
const a=this._rules[groupIndex];
const q=new Set(a&&a[g.key]||[]);
const u=this._snapshot&&a?this._snapshot.dimensions[g.key]||[]:[];
const j=[];
for(const item of u){
const checked=q.delete(item.id);
if(g.key==='workGroupId'&& !checked&& !n.allowed(a.departmentId,item))continue;
j.push({id:item.id,name:item.name,checked,
departmentName:g.key==='workGroupId'?item.departmentName||'':''});
}

if((g.key==='departmentId'||g.key==='workGroupId')
&&a&&Array.isArray(this._snapshot.dimensions[g.key])){
q.forEach(id=>j.push({id,name:i.unavailableReference,checked:true,departmentName:''}));
}
this.setData({groupIndex,
groups:this._rules.map((item,index)=>({index,text:copy.group(index+1)})),
options:j,
dirty:Boolean(d&&JSON.stringify(this._rules)!==JSON.stringify(d.rules))});
},
async toggle(){
if(this.data.loading||this.data.saving)return;
const c=e.beginRequest(this,'applicabilityDecision');
if(this.data.opened&& !await this.canDiscard())return;
if(!this.isCurrent(c))return;
if(this.data.opened){this.clear();return;}
this.setData({opened:true});
await this.load();
},
async load(){
const c=e.beginRequest(this,'applicabilityRead');
this.setData({loading:true});
try{
const b=await callFunction({name:'getHrProfileFieldApplicability',data:{}});
if(!this.isCurrent(c))return;
if(b.status==='missing_template'){
this._snapshot=null;
this._rules=[];
this.setData({fields:[],groups:[],options:[],notice:copy.noTemplate,reloadRequired:false,savedAwaitingRead:false,dirty:false});
return;
}
if(b.status!=='success')throw createResultError(b,copy.loadFailed);
if(!b.snapshotId||(this.properties.snapshotId&&b.snapshotId!==this.properties.snapshotId)
|| !Array.isArray(b.fields)|| !b.version|| !b.dimensions)throw new Error();
const r=this._snapshot&&this._snapshot.fields[this.data.fieldIndex];
const index=r?b.fields.findIndex(d=>d.id===r.id):0;
this._snapshot=b;
this.setData({fields:b.fields.map(d=>({id:d.id,label:d.label})),
notice:this.data.savedAwaitingRead?copy.saved:'',reloadRequired:false,savedAwaitingRead:false});
this.select(Math.max(0,index));
}catch(error){
if(this.isCurrent(c))this.setData({reloadRequired:true,
notice:this.data.savedAwaitingRead?copy.savedReadFailed:getErrorText(error,copy.loadFailed)});
}finally{
if(this.isCurrent(c))this.setData({loading:false});
}
},
async reload(){
if(this.data.loading||this.data.saving)return;
const c=e.beginRequest(this,'applicabilityDecision');
if(!await this.canDiscard()|| !this.isCurrent(c))return;
await this.load();
},
async discard(){
if(this.data.loading||this.data.saving)return;
const c=e.beginRequest(this,'applicabilityDecision');
if(!await this.canDiscard()|| !this.isCurrent(c))return;
this.select(this.data.fieldIndex);
await this.load();
},
async onFieldChange(f){
const index=Number(f.detail.value);
if(this.data.loading||this.data.saving||this.data.reloadRequired|| !this.data.fields[index]||index===this.data.fieldIndex)return;
const c=e.beginRequest(this,'applicabilityDecision');
if(!await this.canDiscard()|| !this.isCurrent(c))return;
this.setData({notice:''});
this.select(index);
},
toggleGroup(f){
const index=Number(f.currentTarget.dataset.index);
if(!this._rules[index])return;
this.setData({dimensionIndex:0});
this.render(this.data.groupIndex===index? -1:index);
},
chooseDimension(f){
const index=Number(f.detail.value);
if(!dimensions[index])return;
this.setData({dimensionIndex:index});
this.render(this.data.groupIndex);
},
toggleOption(f){
if(!this.requireEdit())return;
const id=f.currentTarget.dataset.id;
const a=this._rules[this.data.groupIndex];
const key=dimensions[this.data.dimensionIndex].key;
if(!a|| !this.data.options.some(item=>item.id===id))return;
const k=a[key]||[];
const l=k.indexOf(id)>=0?k.filter(v=>v!==id):k.concat(id);
const commit=m=>{
if(this._rules[this.data.groupIndex]!==a|| !this.requireEdit())return;
if(l.length)a[key]=l;
else delete a[key];
if(key==='departmentId'&&m!==a.workGroupId){
if(m.length)a.workGroupId=m;
else delete a.workGroupId;
}
this.render(this.data.groupIndex);
};
if(key==='departmentId')return n.reconcile(l,a.workGroupId,this._snapshot.dimensions.workGroupId,commit);
commit();
},
addGroup(){
if(!this.requireEdit())return;
if(this._rules.length>=32)return h('invalid');
this._rules.push({});
this.setData({dimensionIndex:0});
this.render(this._rules.length-1);
},
removeGroup(f){
const index=Number(f.currentTarget.dataset.index);
if(!this.requireEdit())return;
if(!this._rules[index])return h('changed');
this._rules.splice(index,1);
this.render(-1);
},
async save(){
const d=this._snapshot&&this._snapshot.fields[this.data.fieldIndex];
if(this._active===false|| !this.data.dirty||this.data.loading||this.data.saving||this.data.reloadRequired)return;
if(!this.canEdit())return h('forbidden');
if(!d)return h('changed');
if(this._rules.some(a=> !Object.keys(a).length)){this.setData({notice:copy.invalidGroup});return;}
const c=e.beginRequest(this,'applicabilityWrite');
this.setData({saving:true,notice:''});
try{
const b=await callFunction({name:'saveHrProfileFieldApplicability',data:{
snapshotId:this._snapshot.snapshotId,version:this._snapshot.version,
fieldIds:[d.id],rules:this._rules,operation:'replace'
}});
if(!this.isCurrent(c))return;
if(b.status==='authorization_conflict'||b.status==='authorization_stale_reference'){
this.setData({reloadRequired:true,notice:s.conflict});
return;
}
if(b.status!=='success')throw createResultError(b,copy.saveFailed);
this.setData({savedAwaitingRead:true});
await this.load();
}catch(error){
if(this.isCurrent(c))this.setData({reloadRequired:true,notice:getErrorText(error,copy.saveFailed)});
}finally{
if(this.isCurrent(c))this.setData({saving:false});
}
}
}
});
