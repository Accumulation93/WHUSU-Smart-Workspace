
const c=require('../../../../../locales/zh-CN/hrTemplateFieldDisplay');

function buildSwitchSources(o,i,j,p){
const k=o.map((source)=>{
const targetOptions=[{id:'',label:j,displayLabel:j}].concat(i.filter((b)=>
(source.compatibleTargetIds||[]).indexOf(b.id)>=0).map((b)=>Object.assign({},b,{
displayLabel:c.targetLabel(b.label,c.types[b.type]||c.unknownType)
})));
const incompatible=targetOptions.length===1;
const g=i.filter((b)=>String(b.label||'').trim().toLowerCase()
===String(source.label||'').trim().toLowerCase());
const e=g.length===1&&targetOptions.some((b)=>b.id===g[0].id)
?g[0]:null;
const l=targetOptions.findIndex((b)=>b.id&&b.id===source.suggestedTargetId);
const m=e?targetOptions.findIndex((b)=>b.id===e.id):0;
const recommendedIndex=l>0?l:(m>0?m:0);
return{
source,
typeLabel:c.types[source.type]||c.unknownType,
incompatible,
changedTarget:e&&e.type!==source.type?e:null,
recommendedIndex,
targetOptions,
targetTemplateFieldId:''
};
});

const h=new Map();
k.forEach((a)=>{
if(a.recommendedIndex>0){
const f=a.targetOptions[a.recommendedIndex].id;
h.set(f,(h.get(f)||0)+1);
}
});

return k.map((a)=>{
const f=a.recommendedIndex>0?a.targetOptions[a.recommendedIndex].id:'';
const d= !a.incompatible&&a.recommendedIndex>0&&h.get(f)===1;
const targetIndex=d?a.recommendedIndex:0;
const b=targetIndex>0?a.targetOptions[targetIndex]:null;
const n=a.changedTarget
?c.types[a.changedTarget.type]||c.unknownType:'';
return Object.assign({},a.source,{
typeLabel:a.typeLabel,
incompatible:a.incompatible,
moveToNew:d,
moveToNewBeforeDelete:d,
markForDelete:false,
recommendedIndex:a.recommendedIndex,
action:d?'map':'hide',
actionIndex:d?1:0,
targetTemplateFieldId:b?b.id:'',
targetIndex,
targetOptions:a.targetOptions,
suggestionText:a.incompatible
?c.noCompatibleTarget
:(a.changedTarget
?(d
?c.typeAutoMapped(a.changedTarget.label,n)
:c.typeChanged(a.changedTarget.label,n))
:(targetIndex>0?p(a.targetOptions[targetIndex].label):''))
});
});
}

module.exports={buildSwitchSources};
