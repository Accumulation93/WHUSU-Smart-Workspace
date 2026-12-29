'use strict';

const _0=require('../../../../../locales/zh-CN/adminPersonnel');
const{normalizeUsageItems}=require('./dictionaryFeedbackView');

module.exports=Behavior({
data:{
dictionaryLoadState:{
departments:{status:'idle',message:''},
identities:{status:'idle',message:''},
workGroups:{status:'idle',message:''}
},
dictionaryUsageDialog:{
visible:false,
targetName:'',
usages:[]
}
},
methods:{
setDictionaryLoadSuccess(key){
this.setData({
[`dictionaryLoadState.${key}`]:{status:'ready',message:''}
});
},

setDictionaryLoadFailure(key,_1){
const _2=_0.dictionaryLoadFailed[key]||{};
this.setData({
[`dictionaryLoadState.${key}`]:{
status:'error',
message:String(_1||_2.description||'')
}
});
},

openDictionaryUsageDialog(_3,_4){
const _5=normalizeUsageItems(_4);
if(!_5.length)return false;
this.setData({
dictionaryUsageDialog:{
visible:true,
targetName:String(_3||''),
usages:_5
}
});
return true;
},

closeDictionaryUsageDialog(){
this.setData({
dictionaryUsageDialog:{
visible:false,
targetName:'',
usages:[]
}
});
}
}
});
