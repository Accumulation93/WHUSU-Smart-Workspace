'use strict';



module.exports=function pickerList(value){
if(Array.isArray(value))return value;
if(!value||typeof value!=='object')return[];
const keys=Object.keys(value);
if(!keys.every((key,index)=>key===String(index)))return[];
return keys.map(key=>value[key]);
};
