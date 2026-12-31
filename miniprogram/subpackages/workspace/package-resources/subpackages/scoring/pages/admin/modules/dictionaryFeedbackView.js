'use strict';

const b=require('../../../../../locales/zh-CN/adminPersonnel');

function normalizeUsageItems(c){
const d=b.dictionaryUsageCategories;
return(Array.isArray(c)?c:[]).map((a)=>{
const category=String(a&&a.category||'').trim();
const count=Math.max(0,Number(a&&a.count)||0);
return{
category,
label:d[category]||d.unknown,
count,
countText:b.dictionaryUsageCount(count)
};
}).filter((a)=>a.count>0);
}

module.exports={
normalizeUsageItems
};
