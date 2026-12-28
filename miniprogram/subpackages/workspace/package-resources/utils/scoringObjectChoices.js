'use strict';

function arrayRows(rows){
return Array.isArray(rows)?rows:[];
}


function publicationObjects(response,pickerList=arrayRows){
const catalog=response.configurationCandidates||{};
const rows=pickerList(response.objectCandidates||catalog.objects);
if(!rows.some(row=>row.sourceType==='hr.workGroups'))return rows;
const departments=new Map(pickerList(catalog.departments).map(row=>[row.id,row.name]));
const owners=new Map();
for(const row of pickerList(response.assignmentCandidates||catalog.assignments)){
if(!row.workGroupId)continue;
const owner=row.departmentId&&departments.get(row.departmentId)?row.departmentId:null;
const prior=owners.get(row.workGroupId);
owners.set(row.workGroupId,prior===undefined||prior===owner?owner:null);
}
return rows.map(row=>{
if(row.sourceType!=='hr.workGroups'|| !row.sourceId||row.isAvailable===false)return row;
const departmentId=owners.get(row.sourceId);
return departmentId?{...row,departmentId,departmentName:departments.get(departmentId)}:row;
});
}



function objectChoiceFilters(rows,departmentLabel,extension,departments){
const names=new Map();
for(const row of rows){
if(row.sourceType==='hr.workGroups'&&row.departmentId&&row.departmentName){
names.set(row.departmentId,row.departmentName);
}
}
if(!names.size)return undefined;
const options=departments
?departments.filter(item=>names.has(item.id)).map(({id,name})=>({id,name}))
:Array.from(names,([id,name])=>({id,name}));
if(!options.length)return undefined;
const filters=[{key:'departmentId',label:departmentLabel,options}];
const groups=new Set(rows.map(row=>row.groupName).filter(Boolean));
if(groups.size)filters.push({
key:'groupName',label:extension.objectGroup,allLabel:extension.allGroups,
options:Array.from(groups,name=>({id:name,name}))
});
return filters;
}



function sameDepartmentChoices(rows,departments,selected,label,sameLabel){
const ids=new Set(arrayRows(selected));
if(!ids.size)return null;
const catalog=new Set(departments.map(item=>item.id));
if(Array.from(ids).some(id=> !id|| !catalog.has(id)))return null;
const options=departments.map(({id,name})=>({id,name}));
if(ids.size===1){
return{options:rows,filters:[{key:'departmentId',label,options,defaultId:selected[0]}]};
}


let defaultId='same';
while(catalog.has(defaultId))defaultId+='-';
options.unshift({id:defaultId,name:sameLabel});
return{
options:rows.map(row=>({...row,departmentFilterIds:ids.has(row.departmentId)
?[row.departmentId,defaultId]:[row.departmentId]})),
filters:[{key:'departmentFilterIds',label,options,defaultId}]
};
}

module.exports={publicationObjects,objectChoiceFilters,sameDepartmentChoices};
