<template>
  <GlassDialog :title="copy.admin.memberDetailTitle" :busy="saving || governanceBusy || assignmentBusy" @close="!saving && !governanceBusy && !assignmentBusy && $emit('close')">
    <div v-if="memberName || (canReadProfile && detail)" class="detail-identity break-all">
      <h2 v-if="memberName">{{ memberName }}</h2>
      <template v-if="canReadProfile && detail">
        <span v-if="detail.profile.studentId" class="muted">{{ detail.profile.studentId }}</span>
        <span v-if="profileStatus.statusText" class="chip">{{ profileStatus.statusText }}</span>
        <span v-if="profileStatus.completenessText" class="chip">{{ profileStatus.completenessText }}</span>
      </template>
    </div>
    <AppLoading v-if="loading" :text="copy.common.loading" />
    <div v-else-if="notice" class="stack"><p class="notice-line">{{ notice }}</p><button class="btn btn-secondary" @click="load">{{ directory.retry }}</button></div>
    <div v-else-if="canReadProfile && detail" class="stack">
      <form id="hr-person-profile" class="detail-fields" @submit.prevent="save">
        <label v-for="field in fields" :key="field.id" class="detail-field">
          <span class="muted">{{ field.label }}</span>
          <template v-if="field.writable">
            <select v-if="field.type === 'sequence'" v-model="values[field.id]" class="field-input" :disabled="saving"><option value=""></option><option v-for="option in field.options || []" :key="option" :value="option">{{ option }}</option></select>
            <HrDateField v-else-if="['date', 'datetime'].includes(field.type)" v-model="values[field.id]" v-model:pending-time="pendingTimes[field.id]" :label="field.label" :type="field.type" :disabled="saving" />
            <input v-else v-model="values[field.id]" class="field-input" :type="field.type === 'number' ? 'number' : field.type === 'email' ? 'email' : field.type === 'phone' ? 'tel' : 'text'" :disabled="saving" :maxlength="field.maxLength" :minlength="field.minLength" :min="field.minValue" :max="field.maxValue" :step="field.allowDecimal === false ? 1 : 'any'" />
          </template>
          <span v-else class="detail-value">{{ field.value || directory.blankValue }}</span>
        </label>
      </form>
      <p v-if="saveNotice" class="notice-line" role="alert">{{ saveNotice }}</p>
    </div>
    <HrAssignmentEditor v-if="canReadProfile && detail" :hr-id="hrId" :summary="assignments" :person-name="detail.profile.name" @busy="assignmentBusy=$event" @refresh="$emit('refresh')" />
    <HrAccountGovernance v-if="currentGovernance" :key="hrId" :row="currentGovernance" @refresh="$emit('refresh', { governanceHrId: hrId })" @busy="governanceBusy=$event" />
    <template v-if="canReadProfile && fields.some(field => field.writable) && !notice" #footer><button form="hr-person-profile" type="submit" class="btn btn-primary" :disabled="saving || loading || governanceBusy || assignmentBusy"><AppLoading v-if="saving" compact />{{ adminUi.copy_71db23a36b }}</button></template>
  </GlassDialog>
</template>
<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import GlassDialog from './GlassDialog.vue';
import HrDateField from './HrDateField.vue';
import HrAccountGovernance from './HrAccountGovernance.vue';
import HrAssignmentEditor from './HrAssignmentEditor.vue';
import adminUi from '@/locales/zh-CN/shared/generated/subpackages/scoring/pages/admin/admin.js';
import copy from '@/locales/zh-CN/index.js';
import directory from '@/locales/zh-CN/shared/contactDirectory.js';
import homeLocale from '@/locales/zh-CN/shared/home.js';
import personnelCopy from '@/locales/zh-CN/shared/adminPersonnel.js';
import profileStatusView from '@/shared/hrProfileStatusView.js';
import formatter from '@/runtime/hrProfileDate.js';
import { callApi, requireSuccess, errorText } from '@/runtime/api.js';
import { personLinkScope } from '@/runtime/personLinks.js';
const props=defineProps({hrId:{type:String,required:true},assignments:{type:Array,default:()=>[]},governanceRow:{type:Object,default:null},canReadProfile:{type:Boolean,default:true},draft:{type:Object,default:null}});
const emit = defineEmits(['close','refresh','draft-used']);
const governanceBusy=ref(false);
const assignmentBusy=ref(false);
const detail=ref(null),loading=ref(false),notice=ref('');
const currentGovernance = computed(() => {
  const row = props.governanceRow;
  return row?.personId && (row.hrId || row.id) === props.hrId ? row : null;
});
const memberName = computed(() => currentGovernance.value?.name || (props.canReadProfile && detail.value?.profile?.name) || '');
const profileStatus=computed(()=>profileStatusView.describeProfile(detail.value,homeLocale.text));
const values=ref({}),saving=ref(false),saveNotice=ref('');
const pendingTimes=ref({});
const fields=computed(()=>(detail.value?.template?.fields||[]).map(field=>{const raw=detail.value.values?.[field.id];return {...field,writable:detail.value.membershipStatus!=='left'&&(detail.value.writableFieldIds||[]).includes(field.id),value:raw==null?'':field.type==='date'?formatter.formatDateTextOnly(raw):field.type==='datetime'?formatter.formatDateTimeText(raw):String(raw)};}));
let generation=0,alive=true;
let loadedScope = '', loadedMember = '';
function captureDraft() {
  if (!detail.value || !props.canReadProfile || saving.value || loadedScope !== personLinkScope() || loadedMember !== props.hrId) return null;
  const edits = [];
  for (const { id, type, label, writable } of fields.value) {
    const original = detail.value.values?.[id] ?? '';
    const value = values.value[id] ?? '';
    const time = pendingTimes.value[id];
    if (writable && (original !== value || time)) edits.push({ id, type, label, original, value, time });
  }
  return edits.length ? { scope: loadedScope, hrId: loadedMember, templateId: detail.value.template.id, edits } : null;
}
defineExpose({ captureDraft });
function restoreDraft() {
  const draft = props.draft;
  if (!draft) return;
  emit('draft-used');
  if (draft.scope !== loadedScope || draft.hrId !== loadedMember) return;
  const editable = new Map(fields.value.filter(field => field.writable).map(field => [field.id, field]));
  for (const edit of draft.edits) {
    const field = editable.get(edit.id);
    const current = values.value[edit.id] ?? '';
    if (!edit.time && current === edit.value) continue;
    if (draft.templateId !== detail.value.template?.id || !field || field.type !== edit.type || field.label !== edit.label
      || edit.original !== current || (field.type === 'sequence' && edit.value && !field.options?.includes(edit.value))) {
      saveNotice.value = homeLocale.text.profileDraftChanged;
      continue;
    }
    values.value[edit.id] = edit.value;
    if (edit.time) pendingTimes.value[edit.id] = edit.time;
  }
}
async function load() {
  const request = ++generation, scope = personLinkScope(), hrId = props.hrId;
  detail.value = null;
  values.value = {};
  pendingTimes.value = {};
  notice.value = saveNotice.value = '';
  if (document.hidden || !props.canReadProfile) return;
  loading.value = true;
  const current = () => alive && request === generation && scope === personLinkScope() && hrId === props.hrId && !document.hidden;
  try {
    const result = requireSuccess(await callApi('getHrPersonDetail', { hrId }));
    if (!current()) return;
    loadedMember = hrId;
    loadedScope = scope;
    detail.value = result;
    values.value = { ...result.values };
    restoreDraft();
  } catch (error) {
    if (!current()) return;
    if (error.statusCode === 403 || error.status === 'forbidden') emit('draft-used');
    notice.value = errorText(error, copy.errors.requestFailed);
  } finally {
    if (alive && request === generation) loading.value = false;
  }
}
async function save(){
  if(saving.value||loading.value||assignmentBusy.value||governanceBusy.value||!fields.value.some(field=>field.writable))return;
  const expected=personLinkScope(),hrId=props.hrId,request=generation;
  const current=()=>alive&&!document.hidden&&request===generation&&expected===personLinkScope()&&hrId===props.hrId;
  const profileValues={};
  fields.value.filter(field=>field.writable).forEach(field=>{profileValues[field.id]=values.value[field.id]??'';});
  saving.value=true;saveNotice.value='';
  try{requireSuccess(await callApi('saveHrPersonFull',{hrId,profileValues}));if(current())await load();}
  catch(error){
    if(current())saveNotice.value=error.code==='member_profile_form_changed'
      ? personnelCopy.memberProfileFormChanged : errorText(error,copy.errors.requestFailed);
  }
  finally{saving.value=false;}
}
watch([()=>props.hrId,personLinkScope,()=>props.canReadProfile],load,{immediate:true});
onBeforeUnmount(()=>{alive=false;generation++;detail.value=null;});
</script>
<style scoped>
.detail-identity{display:flex;align-items:center;gap:var(--ui-field-gap);flex-wrap:wrap}.detail-identity h2{font-size:var(--ui-type-section);margin:0}.detail-fields{display:grid;gap:var(--ui-card-gap)}.detail-field{display:flex;flex-direction:column;gap:var(--ui-field-gap);padding:var(--ui-card-padding-y) var(--ui-card-padding-x);background:var(--ui-field-bg);border:var(--ui-result-label-border);border-radius:var(--ui-field-radius)}.detail-value{white-space:pre-wrap;overflow-wrap:anywhere;font-size:var(--ui-type-value)}@media(min-width:520px){.detail-fields{grid-template-columns:repeat(2,minmax(0,1fr))}}
</style>
