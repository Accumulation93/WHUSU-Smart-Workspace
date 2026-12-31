

const{callFunction}=require('../../../../../../../../utils/api');
const a=require('../../../../../../../../utils/orgSession');

module.exports=Behavior({
methods:{
callCloud(name,data={},requestOptions={}){
if(this._pageVisible===false)return Promise.reject({status:'request_cancelled',silent:true});
const b=this._pageVisibilityGeneration;
const c=a.getSnapshot();
return callFunction({name,data,timeout:requestOptions.timeout}).then((d)=>{

const e=name==='saveScoreActivity'&&this._activitySave
&&this._activitySave===requestOptions.activityReceipt&&this._activitySave.id===data.id
&&this._activitySave.revision===this._activityDraftRevision;
if(!a.isCurrent(c)
||(!e&&(this._pageVisible===false||this._pageVisibilityGeneration!==b))){
return Promise.reject({status:'request_cancelled',silent:true});
}
return d;
});
}
}
});
