
const _0=require('../../../../../locales/zh-CN/hrTemplateFieldDisplay');

function buildSwitchSources(_1,_2,_3,_4){
const _5=_1.map((source)=>{
const targetOptions=[{id:'',label:_3,displayLabel:_3}].concat(_2.filter((_6)=>
(source.compatibleTargetIds||[]).indexOf(_6.id)>=0).map((_6)=>Object.assign({},_6,{
displayLabel:_0.targetLabel(_6.label,_0.types[_6.type]||_0.unknownType)
})));
const incompatible=targetOptions.length===1;
const _7=_2.filter((_6)=>String(_6.label||'').trim().toLowerCase()
===String(source.label||'').trim().toLowerCase());
const _8=_7.length===1&&targetOptions.some((_6)=>_6.id===_7[0].id)
?_7[0]:null;
const _9=targetOptions.findIndex((_6)=>_6.id&&_6.id===source.suggestedTargetId);
const _a=_8?targetOptions.findIndex((_6)=>_6.id===_8.id):0;
const recommendedIndex=_9>0?_9:(_a>0?_a:0);
return{
source,
typeLabel:_0.types[source.type]||_0.unknownType,
incompatible,
changedTarget:_8&&_8.type!==source.type?_8:null,
recommendedIndex,
targetOptions,
targetTemplateFieldId:''
};
});

const _b=new Map();
_5.forEach((_c)=>{
if(_c.recommendedIndex>0){
const _d=_c.targetOptions[_c.recommendedIndex].id;
_b.set(_d,(_b.get(_d)||0)+1);
}
});

return _5.map((_c)=>{
const _d=_c.recommendedIndex>0?_c.targetOptions[_c.recommendedIndex].id:'';
const _e= !_c.incompatible&&_c.recommendedIndex>0&&_b.get(_d)===1;
const targetIndex=_e?_c.recommendedIndex:0;
const _6=targetIndex>0?_c.targetOptions[targetIndex]:null;
const _f=_c.changedTarget
?_0.types[_c.changedTarget.type]||_0.unknownType:'';
return Object.assign({},_c.source,{
typeLabel:_c.typeLabel,
incompatible:_c.incompatible,
moveToNew:_e,
moveToNewBeforeDelete:_e,
markForDelete:false,
recommendedIndex:_c.recommendedIndex,
action:_e?'map':'hide',
actionIndex:_e?1:0,
targetTemplateFieldId:_6?_6.id:'',
targetIndex,
targetOptions:_c.targetOptions,
suggestionText:_c.incompatible
?_0.noCompatibleTarget
:(_c.changedTarget
?(_e
?_0.typeAutoMapped(_c.changedTarget.label,_f)
:_0.typeChanged(_c.changedTarget.label,_f))
:(targetIndex>0?_4(_c.targetOptions[targetIndex].label):''))
});
});
}

module.exports={buildSwitchSources};
