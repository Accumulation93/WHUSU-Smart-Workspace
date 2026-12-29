

const{callFunction}=require('../../../../../../../../utils/api');
const _0=require('../../../../../../../../utils/orgSession');

module.exports=Behavior({
methods:{
callCloud(name,data={},requestOptions={}){
if(this._pageVisible===false)return Promise.reject({status:'request_cancelled',silent:true});
const _1=this._pageVisibilityGeneration;
const _2=_0.getSnapshot();
return callFunction({name,data,timeout:requestOptions.timeout}).then((_3)=>{

const _4=name==='saveScoreActivity'&&this._activitySave
&&this._activitySave===requestOptions.activityReceipt&&this._activitySave.id===data.id
&&this._activitySave.revision===this._activityDraftRevision;
if(!_0.isCurrent(_2)
||(!_4&&(this._pageVisible===false||this._pageVisibilityGeneration!==_1))){
return Promise.reject({status:'request_cancelled',silent:true});
}
return _3;
});
}
}
});
