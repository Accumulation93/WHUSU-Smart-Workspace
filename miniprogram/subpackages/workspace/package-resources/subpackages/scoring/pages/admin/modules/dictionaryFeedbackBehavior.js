'use strict';

const b=require('../../../../../locales/zh-CN/adminPersonnel');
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

setDictionaryLoadFailure(key,c){
const d=b.dictionaryLoadFailed[key]||{};
this.setData({
[`dictionaryLoadState.${key}`]:{
status:'error',
message:String(c||d.description||'')
}
});
},

openDictionaryUsageDialog(e,f){
const a=normalizeUsageItems(f);
if(!a.length)return false;
this.setData({
dictionaryUsageDialog:{
visible:true,
targetName:String(e||''),
usages:a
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
