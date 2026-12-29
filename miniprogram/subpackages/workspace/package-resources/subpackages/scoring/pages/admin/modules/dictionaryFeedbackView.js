'use strict';

const _0=require('../../../../../locales/zh-CN/adminPersonnel');

function normalizeUsageItems(_1){
const _2=_0.dictionaryUsageCategories;
return(Array.isArray(_1)?_1:[]).map((_3)=>{
const category=String(_3&&_3.category||'').trim();
const count=Math.max(0,Number(_3&&_3.count)||0);
return{
category,
label:_2[category]||_2.unknown,
count,
countText:_0.dictionaryUsageCount(count)
};
}).filter((_3)=>_3.count>0);
}

module.exports={
normalizeUsageItems
};
