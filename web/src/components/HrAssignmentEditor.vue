<template>
  <div v-if="remaining.length" class="stack-tight">
    <span class="section-title">{{ common.hr.assignmentLabel }}</span>
    <div v-for="(row,index) in remaining" :key="row.assignmentId || row.id || index" class="row row-wrap">
      <AssignmentTags :assignment="row" :person-name="personName" />
      <span v-if="row.historical" class="chip">{{ ui.hrHistoricalPosition }}</span>
    </div>
  </div>
  <p v-else-if="!organizations.some(org => org.assignments?.length)" class="muted">{{ directory.noPosition }}</p>
  <section v-if="organizations.length" class="stack">
    <article v-for="organization in organizations" :key="organization.organizationId" class="list-row stack">
      <strong class="break-all">{{ organization.organizationName }}</strong>
      <div v-for="assignment in organization.assignments" :key="assignment.id || assignment.assignmentId" class="row row-wrap">
        <AssignmentTags :assignment="displayRow(organization, assignment)" :person-name="personName" />
        <span v-if="displayRow(organization, assignment).historical" class="chip">{{ ui.hrHistoricalPosition }}</span>
        <span v-if="assignment.configurationStatus === 'pending'" class="chip chip-orange">{{ relations.positionPaused }}</span>
        <p v-if="assignment.configurationStatus === 'pending'" class="notice-line">{{ relations.adminPositionPausedHelp }}</p>
        <button v-if="editable(organization,assignment)" type="button" class="btn-quiet" :disabled="busy" @click="edit(organization,assignment)">{{ ui.copy_e040ae3016 }}</button>
      </div>
      <button v-if="organization.canAddAssignment ?? organization.canEditAssignments" type="button" class="btn-quiet" :disabled="busy" @click="edit(organization)">{{ ui.copy_9242c7c6e4 }}</button>
    </article>
    <AppLoading v-if="busy" /><p v-if="notice" role="alert">{{ notice }}</p>
    <form v-if="draft" class="card stack" @submit.prevent="save">
      <label class="field"><span class="field-label">{{ ui.hrAssignmentNature }}</span>
        <WrappingSelect :label="selectedName(dictionaries.assignmentNatures, draft.assignmentKind, personnel.chooseAssignmentNature)">
          <select v-model="draft.assignmentKind" :aria-label="ui.hrAssignmentNature" required class="field-input" :disabled="busy || !writable('assignmentNature')"><option value="">{{ personnel.chooseAssignmentNature }}</option><option v-for="item in dictionaries.assignmentNatures" :key="item.id" :value="item.id">{{ item.name }}</option></select>
        </WrappingSelect>
      </label>
      <button v-if="canCreateNature && writable('assignmentNature') && !natureOpen" type="button" class="btn-quiet" :disabled="busy" @click="natureOpen=true">{{ personnel.addAssignmentNature }}</button>
      <section v-if="natureOpen" class="stack-tight">
        <label class="field"><span class="field-label">{{ personnel.assignmentNatureName }}</span><input v-model="natureName" maxlength="80" class="field-input" :disabled="busy || !!savedNatureId" /></label>
        <div class="card-actions"><button type="button" class="btn btn-secondary" :disabled="busy || !natureName.trim()" @click="saveNature">{{ savedNatureId?personnel.dictionaryRetry:personnel.createAndSelectNature }}</button><button type="button" class="btn-quiet" :disabled="busy" @click="natureOpen=false;natureName='';savedNatureId=''">{{ ui.copy_06dbb49961 }}</button></div>
      </section>
      <label class="field"><span class="field-label">{{ ui.copy_7ee1272d5b }}</span>
        <WrappingSelect :label="departmentLabel">
          <select v-model="departmentSelection" :aria-label="ui.copy_7ee1272d5b" required class="field-input" :disabled="busy || !writable('departmentId') || (!!draft.workGroupId && !writable('workGroupId'))"><option value="">{{ ui.copy_eada426deb }}</option><option v-for="item in dictionaries.departments" :key="item.id" :value="item.id">{{ item.name }}</option></select>
        </WrappingSelect>
      </label>
      <label class="field"><span class="field-label">{{ relations.identity }}</span>
        <WrappingSelect :label="selectedName(identityOptions, draft.identityId, draft.assignmentKind ? relations.selectIdentity : relations.chooseNatureFirst)">
          <select v-model="draft.identityId" :aria-label="relations.identity" required class="field-input" :disabled="busy || !draft.assignmentKind || !writable('identityCategoryId')"><option value="">{{ draft.assignmentKind ? relations.selectIdentity : relations.chooseNatureFirst }}</option><option v-for="item in identityOptions" :key="item.id" :value="item.id">{{ item.name }}</option></select>
        </WrappingSelect>
        <span v-if="draft.assignmentKind && !identityOptions.length" class="muted">{{ relations.noMatchingIdentity }}</span>
      </label>
      <label class="field"><span class="field-label">{{ ui.copy_97a5c04e0f }}</span>
        <WrappingSelect :label="workGroupLabel">
          <select v-model="draft.workGroupId" :aria-label="ui.copy_97a5c04e0f" class="field-input" :disabled="busy || !writable('workGroupId') || (!draft.workGroupId && !workGroupOptions.length)"><option value="">{{ ui.copy_fe59d1afcd }}</option><option v-for="item in workGroupOptions" :key="item.id" :value="item.id">{{ item.name }}</option></select>
        </WrappingSelect>
        <span v-if="workGroupMoved" class="notice-line" role="alert">{{ scoring.participantScope.groupMismatch }}</span>
      </label>
      <div class="card-actions"><button type="submit" class="btn btn-primary" :disabled="busy || natureOpen || savedAssignment || workGroupMoved">{{ ui.copy_1b38edadcc }}</button><button type="button" class="btn btn-secondary" :disabled="busy" @click="draft=null">{{ ui.copy_06dbb49961 }}</button><button v-if="savedAssignment" type="button" class="btn-quiet" :disabled="busy" @click="reloadSaved">{{ personnel.dictionaryRetry }}</button></div>
    </form>
  </section>
</template>
<script setup>
import AssignmentTags from '@/components/AssignmentTags.vue';
import WrappingSelect from '@/components/WrappingSelect.vue';
import { ref,computed,watch,onBeforeUnmount } from 'vue';
import { callApi,requireSuccess,errorText } from '@/runtime/api.js';
import { session } from '@/runtime/session.js';
import ui from '@/locales/zh-CN/shared/generated/subpackages/scoring/pages/admin/admin.js';
import personnel from '@/locales/zh-CN/shared/adminPersonnel.js';
import relations from '@/locales/zh-CN/shared/identityNatureRelations.js';
import common from '@/locales/zh-CN/index.js';
import directory from '@/locales/zh-CN/shared/contactDirectory.js';
import scoring from '@/locales/zh-CN/shared/scoringExtension.js';
const props=defineProps({hrId:{type:String,required:true},summary:{type:Array,default:()=>[]},personName:String}),emit=defineEmits(['busy','refresh']);
const organizations=ref([]),draft=ref(null),busy=ref(false),notice=ref(''),canCreateNature=ref(false),natureOpen=ref(false),natureName=ref(''),savedNatureId=ref(''),savedAssignment=ref(false);
const keyOf=row=>row.assignmentId || row.id;
const summaryById=computed(()=>new Map(props.summary.filter(keyOf).map(row=>[keyOf(row),row])));
const remaining=computed(()=>{
  const ids=new Set(organizations.value.filter(org=>org.hrId===props.hrId).flatMap(org=>(org.assignments||[]).map(keyOf)).filter(Boolean));
  return props.summary.filter(row=>!ids.has(keyOf(row)));
});
function displayRow(org,row){
  const item=org.hrId===props.hrId && summaryById.value.get(keyOf(row));
  return item ? {...item,...row} : row;
}
const empty={departments:[],identities:[],workGroups:[],assignmentNatures:[]};
const organization=computed(()=>organizations.value.find(row=>row.organizationId===draft.value?.organizationId));
const dictionaries=computed(()=>({...empty,...organization.value?.dictionaries}));
const identityOptions=computed(()=>dictionaries.value.identities.filter(item=>Array.isArray(item.natureIds)&&item.natureIds.includes(draft.value?.assignmentKind)));
const workGroupOptions=computed(()=>dictionaries.value.workGroups.filter(item=>item.departmentId===draft.value?.departmentId));
const original=computed(()=>organization.value?.assignments?.find(row=>row.id===draft.value?.id));
const departmentSelection=computed({
  get:()=>draft.value.departmentId,
  set(id){
    if(id===draft.value.departmentId)return;
    draft.value.departmentId=id;
    draft.value.workGroupId='';
  }
});
const departmentLabel=computed(()=>draft.value?.departmentId
  ? selectedName(dictionaries.value.departments,draft.value.departmentId,original.value?.department || original.value?.departmentName || scoring.visibilityGroups.unavailableOption)
  : ui.copy_eada426deb);
const selectedGroup=computed(()=>dictionaries.value.workGroups.find(row=>row.id===draft.value?.workGroupId));
const workGroupMoved=computed(()=>!!draft.value?.departmentId && !!selectedGroup.value?.departmentId
  && selectedGroup.value.departmentId!==draft.value.departmentId && writable('workGroupId'));
const workGroupLabel=computed(()=>{
  if(!draft.value?.workGroupId)return ui.copy_fe59d1afcd;
  if(workGroupMoved.value)return ui.copy_a4d0a5c326;
  const previous=original.value?.workGroupId===draft.value.workGroupId ? original.value.workGroup || original.value.workGroupName : '';
  return selectedGroup.value?.name || previous || scoring.visibilityGroups.unavailableOption;
});
function selectedName(items,id,emptyLabel){return items.find(item=>item.id===id)?.name || emptyLabel;}
watch(()=>draft.value?.assignmentKind,(value,old)=>{if(!draft.value||!old||value===old)return;if(draft.value.identityId&&!identityOptions.value.some(item=>item.id===draft.value.identityId)){draft.value.identityId='';notice.value=relations.incompatible;}});
const scope=()=>[session.context?.organizationId,session.context?.contextId,props.hrId].join('|');
let alive=true,generation=0;
function editable(org,row){return org.canEditAssignments && (row.canEdit ?? true);}
function writable(field){return !draft.value?.id || !draft.value.writableFields || draft.value.writableFields.includes('*') || draft.value.writableFields.includes(field);}
async function read(){const result=requireSuccess(await callApi('listPersonIdentities',{hrId:props.hrId}));return result.organizations||[];}
async function load(){const version=++generation,expected=scope();organizations.value=[];draft.value=null;try{const rows=await read();if(alive&&version===generation&&scope()===expected)organizations.value=rows;}catch(error){if(alive&&version===generation)notice.value=errorText(error,common.errors.requestFailed);}}
async function edit(org,row){if(busy.value||!(row?editable(org,row):(org.canAddAssignment??org.canEditAssignments)))return;generation++;const version=generation,expected=scope();draft.value={id:row?.id||'',hrId:org.hrId,organizationId:org.organizationId,assignmentKind:row?.assignmentKind||'',departmentId:row?.departmentId||'',identityId:row?.identityCategoryId||row?.identityId||'',workGroupId:row?.workGroupId||'',writableFields:row?.writableFields};natureOpen.value=false;natureName.value='';savedNatureId.value='';savedAssignment.value=false;canCreateNature.value=false;notice.value='';if(org.organizationId!==session.context?.organizationId)return;try{const result=requireSuccess(await callApi('listAssignmentNatures',{}));if(alive&&version===generation&&scope()===expected&&draft.value)canCreateNature.value=result.canCreate===true;}catch{}}
async function operation(action){if(busy.value)return;const version=generation,expected=scope();busy.value=true;notice.value='';try{await action(()=>alive&&version===generation&&scope()===expected&&!!draft.value);}catch(error){if(alive&&version===generation&&scope()===expected)notice.value=errorText(error,common.errors.requestFailed);}finally{busy.value=false;}}
async function saveNature(){if(!canCreateNature.value||!writable('assignmentNature')||!natureName.value.trim())return;await operation(async current=>{let id=savedNatureId.value;if(!id){const result=requireSuccess(await callApi('saveAssignmentNature',{name:natureName.value.trim()}));if(!current())return;id=result.nature?.id;if(!id)throw new Error(common.errors.requestFailed);savedNatureId.value=id;}const rows=await read();if(!current())return;const choices=rows.find(row=>row.organizationId===draft.value.organizationId)?.dictionaries?.assignmentNatures||[];if(!choices.some(row=>row.id===id))throw new Error(personnel.chooseAssignmentNature);organizations.value=rows;draft.value.assignmentKind=id;natureOpen.value=false;natureName.value='';savedNatureId.value='';});}
async function reloadSaved(){await operation(async current=>{const rows=await read();if(!current())return;organizations.value=rows;draft.value=null;savedAssignment.value=false;emit('refresh');});}
async function save(){if(!draft.value||natureOpen.value||savedAssignment.value||workGroupMoved.value)return;await operation(async current=>{const {writableFields,...payload}=draft.value;requireSuccess(await callApi('saveMembershipAssignment',payload));if(!current())return;savedAssignment.value=true;const rows=await read();if(!current())return;organizations.value=rows;draft.value=null;savedAssignment.value=false;emit('refresh');});}
watch(busy,value=>emit('busy',value));watch(scope,load,{immediate:true});onBeforeUnmount(()=>{alive=false;generation++;draft.value=null;organizations.value=[];emit('busy',false);});
</script>
