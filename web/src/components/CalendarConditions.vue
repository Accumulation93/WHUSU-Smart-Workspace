<template>
  <section class="calendar-condition-stack">
    <p v-if="participants" class="muted">{{ copy.participantSourcesHelp }}</p>
    <div v-for="(clause,index) in modelValue" :id="'calendar-source-' + index" :key="index" class="list-row calendar-condition-card">
      <template v-if="participants">
        <template v-if="activeIndex !== index && sameNames[index]">
          <span class="muted">{{ copy.participantPeopleCount.replace('{count}', String(clause.personIds.length)) }}</span>
          <div v-for="person in sameNames[index]" :key="person.personId" class="participant-name-row">
            <strong class="break-all">{{ person.name }}</strong>
            <template v-if="person.repeated">
              <span v-if="!person.assignments?.length" class="muted">{{ person.assignments ? copy.noPosition : copy.staleReferences }}</span>
              <AssignmentTags v-for="(role, roleIndex) in person.assignments" :key="roleIndex" :assignment="role" :work-group-label="role.workGroupLabel" :person-name="person.name" />
            </template>
          </div>
        </template>
        <WorkGroupScopeSummary v-else :clause="activeIndex === index ? undefined : clause" :groups="groups" :departments="metadata.departments" :read-only="disabled" :lines="summary(clause)" />
        <div class="card-actions calendar-source-actions"><button v-if="activeIndex !== index" type="button" class="btn btn-secondary calendar-condition-action ui-action-compact" :disabled="disabled" @click="activeIndex = index">{{ copy.editParticipantSource }}</button><button type="button" class="btn btn-secondary calendar-condition-action ui-action-compact ui-action-danger" :disabled="disabled || (!allowEmpty && modelValue.length === 1)" @click="remove(index)">{{ copy.removeParticipantSource }}</button></div>
      </template>
      <template v-if="!participants || activeIndex === index">
      <div class="calendar-condition-toolbar">
      <select class="field-input" :value="clause.type" :disabled="disabled" :aria-label="copy.conditions" @change="changeType(index,$event.target.value)">
        <option value="people">{{ copy.choosePeople }}</option><option value="scope">{{ copy.chooseScope }}</option><option v-if="!audience" value="self">{{ copy.self }}</option>
      </select>
      <button v-if="!participants" type="button" class="btn btn-secondary calendar-condition-action ui-action-compact ui-action-danger" :disabled="disabled || (!allowEmpty && modelValue.length===1)" @click="remove(index)">{{ copy.delete }}</button>
      </div>
      <template v-if="clause.type==='people'"><p class="muted">{{ copy.participantPeopleCount.replace('{count}', String((clause.personIds || []).length)) }}</p><ReadonlyPersonTable v-if="selectedPeople(clause.personIds).length" :people="selectedPeople(clause.personIds)" :position-empty-text="copy.noPosition" /><p v-if="missingPeople(clause.personIds)" class="muted">{{ copy.staleReferences }}</p><button type="button" class="btn btn-secondary calendar-condition-action ui-action-compact" :disabled="disabled" @click="picker=index">{{ copy.choosePeople }}</button></template>
      <template v-if="clause.type==='scope'">
        <p v-if="clause.natureIds == null && !clause.sameNature" class="notice-line">{{ relations.legacyScopeHelp }}</p>
        <label v-if="!audience" class="row"><input type="checkbox" :checked="clause.sameNature" :disabled="disabled" @change="setSame(index,{same:'sameNature',key:'natureIds'},$event.target.checked)" />{{ relations.calendarSameNatureSummary }}</label>
        <div class="field"><span class="field-label">{{ relations.nature }}</span><div class="calendar-options"><label v-for="option in metadata.natures || []" :key="option.id" class="selection-option-card compact-choice" :class="{'personnel-option-selected':(clause.natureIds || []).includes(option.id)}"><input type="checkbox" :checked="(clause.natureIds || []).includes(option.id)" :disabled="disabled" @change="toggle(index,'natureIds',option.id,$event.target)" /><span>{{ option.name }}</span></label></div></div>
        <details v-for="dimension in dimensions" :key="dimension.key" class="calendar-condition">
          <ScopeConditionSummary><span>{{ copy[dimension.label] }}</span>
            <WorkGroupScopeSummary v-if="dimension.key === 'workGroupIds' && !clause.sameWorkGroup && clause.workGroupIds?.length" compact :clause="clause" :groups="groups" :departments="metadata.departments" :read-only="disabled" />
            <span v-else class="muted">{{ dimensionSummary(dimension,clause) }}</span>
          </ScopeConditionSummary>
          <label v-if="!audience" class="row"><input type="checkbox" :checked="clause[dimension.same]" :disabled="disabled" @change="setSame(index,dimension,$event.target.checked,$event.target)" />{{ copy[dimension.same] }}</label>
          <WorkGroupScopePicker v-if="dimension.key === 'workGroupIds' && !clause.sameWorkGroup" :clause="clause" :groups="groups" :copy="copy"
            :departments="metadata.departments" :disabled="disabled" @confirm="patch(index, row => Object.assign(row, $event))" />
          <div v-else-if="!clause[dimension.same]" class="calendar-options">
            <label v-for="option in dimensionOptions(dimension,clause)" :key="option.id" class="selection-option-card compact-choice" :class="{'personnel-option-selected':(clause[dimension.key] || []).includes(option.id)}">
              <input type="checkbox" :checked="(clause[dimension.key] || []).includes(option.id)" :disabled="disabled" @change="toggle(index,dimension.key,option.id,$event.target)" /><span>{{ option.name }}</span>
            </label>
          </div>
        </details>
      </template>
      <div v-if="participants" class="card-actions calendar-source-actions"><button type="button" class="btn btn-secondary calendar-condition-action ui-action-compact" @click="activeIndex = -1">{{ copy.finishParticipantSource }}</button></div></template>
    </div>
    <div v-if="participants" class="calendar-source-add"><button type="button" class="btn btn-secondary calendar-condition-action ui-action-compact" :disabled="disabled" @click="add('people')">{{ copy.addParticipantPeople }}</button><button type="button" class="btn btn-secondary calendar-condition-action ui-action-compact" :disabled="disabled" @click="add('scope')">{{ copy.addParticipantScope }}</button></div>
    <button v-else type="button" class="btn btn-secondary calendar-condition-action ui-action-compact" :disabled="disabled" @click="add('scope')">{{ copy.addCondition }}</button>
    <PersonnelPicker v-if="picker!==null && modelValue[picker]?.type==='people'" :title="copy.choosePeople" mode="person" :options="people" :value="(modelValue[picker].personIds || []).map(id => ({ id }))" @cancel="picker=null" @confirm="confirm" />
  </section>
</template>
<script setup>
import { workGroupIndex, withoutGroupLabels } from '@/runtime/objectPickerFilters.js';
import WorkGroupScopeSummary from './WorkGroupScopeSummary.vue';
import ScopeConditionSummary from './ScopeConditionSummary.vue';
import auth from '@/locales/zh-CN/shared/authorization.js';
import pickerCopy from '@/locales/zh-CN/shared/personnelPicker.js';
import AssignmentTags from './AssignmentTags.vue';
import WorkGroupScopePicker from './WorkGroupScopePicker.vue';
import {computed,nextTick,ref} from 'vue';
import PersonnelPicker from './PersonnelPicker.vue';
import ReadonlyPersonTable from './ReadonlyPersonTable.vue';
import copy from '@/locales/zh-CN/shared/calendar.js';
import relations from '@/locales/zh-CN/shared/identityNatureRelations.js';
import calendarView from '@/shared/calendarView.js';
import directory from '@/shared/contactDirectoryView.js';
import { confirmAction } from '@/runtime/notify.js';
const props=defineProps({modelValue:{type:Array,required:true},metadata:{type:Object,required:true},audience:Boolean,participants:Boolean,disabled:Boolean,allowEmpty:Boolean});
const emit=defineEmits(['update:modelValue']);
const picker=ref(null), people=computed(()=>directory.peopleOptions(props.metadata.people));
const activeIndex=ref(props.modelValue.findIndex(clause=>clause.type==='people'&&!(clause.personIds||[]).length||clause.type==='scope'&&Array.isArray(clause.natureIds)&&!clause.natureIds.length&&!clause.sameNature));
const groups = computed(() => workGroupIndex(props.metadata));
function participantGroupLabel(role) {
  const group = groups.value.get(role.workGroupId);
  return group?.departmentId && group.departmentId === role.departmentId && group.name === role.workGroupName
    ? group.displayName : '';
}
const sameNames = computed(() => {
  if (!props.participants || props.disabled || !props.modelValue.some(item => item.type === 'people' && item.personIds?.length > 1)) return [];
  const directory = new Map((props.metadata.people || []).map(person => [person.personId, person]));
  return props.modelValue.map(clause => {
    if (clause.type !== 'people' || !(clause.personIds?.length > 1)) return null;
    const rows = clause.personIds.map(id => directory.get(id));
    if (rows.some(person => !person)) return null;
    const counts = new Map();
    for (const person of rows) counts.set(person.name, (counts.get(person.name) || 0) + 1);
    if (counts.size === rows.length) return null;
    return rows.map(person => ({
      personId: person.personId,
      name: person.name,
      repeated: counts.get(person.name) > 1,
      assignments: person.assignments?.map(role => ({
        assignmentNatureName: role.assignmentNatureLabel || role.assignmentNatureName || role.natureName,
        departmentName: role.departmentName, workGroupName: role.workGroupName,
        workGroupLabel: participantGroupLabel(role), identityCategoryName: role.identityCategoryName
      }))
    }));
  });
});
function summary(clause) {
  const source = withoutGroupLabels(clause);
  const lines = calendarView.participantSourceSummary(source, props.metadata, copy, relations);
  return source === clause ? lines : lines.filter(line => line !== copy.participantScopeEmpty);
}
const dimensions=[{key:'departmentIds',same:'sameDepartment',label:'department',options:'departments'},{key:'identityCategoryIds',same:'sameIdentity',label:'identity',options:'identities'},{key:'workGroupIds',same:'sameWorkGroup',label:'workGroup',options:'workGroups'}];
function patch(index,work) { if(props.disabled||!props.modelValue[index])return;const list=JSON.parse(JSON.stringify(props.modelValue));work(list[index]);emit('update:modelValue',list); }
function changeType(index,type) { if(props.disabled)return;const list=JSON.parse(JSON.stringify(props.modelValue));list[index]=directory.blankClause(type);emit('update:modelValue',list); }
function dimensionOptions(dimension,clause){
  const options=props.metadata[dimension.options]||[];
  if (dimension.key !== 'identityCategoryIds') return directory.scopeOptions(props.metadata, clause, dimension, auth.unavailableReference);
  return options.filter(item => clause.sameNature || (item.natureIds || []).some(id => (clause.natureIds || []).includes(id)));
}
function dimensionSummary(dimension,clause){if(clause[dimension.same])return copy[dimension.same];const ids=clause[dimension.key]||[];if(!ids.length)return copy.unlimited;return ids.map(id=>{const option=(props.metadata[dimension.options]||[]).find(item=>item.id===id);return option?option.name:copy.staleReferences;}).join('、');}
async function toggle(index,key,id,input) {
  const source=props.modelValue[index];if(props.disabled||!source)return;
  const values=source[key]||[],next=values.includes(id)?values.filter(value=>value!==id):values.concat(id);
  if (key === 'natureIds') input.checked = values.includes(id);
  if (key === 'departmentIds') {
    input.checked = values.includes(id);
    const metadata = props.metadata;
    const change = directory.scopeChange(metadata, source, key, id, { copy, relations, auth, picker: pickerCopy });
    if (!change || (change.dialog && !await confirmAction(change.dialog))) return;
    if (metadata !== props.metadata || source !== props.modelValue[index]) return;
    return patch(index, clause => Object.assign(clause, change.patch));
  }
  const invalid=key==='natureIds'?(props.metadata.identities||[]).filter(item=>(source.identityCategoryIds||[]).includes(item.id)&&!(item.natureIds||[]).some(nature=>next.includes(nature))):[];
  if(invalid.length&&!await confirmAction({title:relations.incompatibleSelectionTitle,body:[relations.incompatibleSelectionHelp,...invalid.map(item=>item.name)].join('\n'),confirmText:relations.clearIncompatibleSelection,cancelText:copy.cancel}))return;
  if(props.modelValue[index]!==source)return;
  patch(index,clause=>{clause[key]=next;if(key==='natureIds'){delete clause.sameNature;clause.identityCategoryIds=(clause.identityCategoryIds||[]).filter(value=>!invalid.some(item=>item.id===value));}});
}
async function setSame(index, dimension, value, input) {
  const { key, same } = dimension;
  if (key !== 'departmentIds' && key !== 'workGroupIds') {
    return patch(index, clause => { clause[same] = value; clause[key] = []; });
  }
  const source = props.modelValue[index], metadata = props.metadata;
  if (!source || props.disabled || props.audience) return;
  input.checked = Boolean(source[same]);
  const change = directory.relativeScopeChange(metadata, source, key, value, { copy, auth, picker: pickerCopy });
  if (!change) return;
  if (change.dialog) {
    if (!await confirmAction(change.dialog) || metadata !== props.metadata || source !== props.modelValue[index] ||
        !change.current(source) || props.audience) return;
  }
  patch(index, clause => Object.assign(clause, change.patch));
}
async function add(type) { if(props.disabled)return;activeIndex.value=props.modelValue.length;emit('update:modelValue',props.modelValue.concat(directory.blankClause(type)));await nextTick();document.getElementById('calendar-source-'+activeIndex.value)?.scrollIntoView({block:'nearest'}); }
function remove(index) { if(props.disabled||(!props.allowEmpty&&props.modelValue.length===1))return;activeIndex.value=-1;emit('update:modelValue',props.modelValue.filter((_,i)=>i!==index)); }
function confirm(items) { patch(picker.value,clause=>{clause.personIds=items.map(item=>item.id);});picker.value=null;activeIndex.value=-1; }
function selectedPeople(ids) { return directory.selectedPeopleRows(ids,props.metadata.people,copy.staleReferences,participantGroupLabel); }
function missingPeople(ids) { return (ids || []).length > selectedPeople(ids).length; }
</script>
<style scoped>
.calendar-condition-stack,.calendar-condition-card { display:flex;flex-direction:column;align-items:stretch;gap:var(--ui-field-gap); }
.participant-name-row { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--ui-label-gap); min-width: 0; }
.calendar-source-actions, .calendar-source-add { display:flex;flex-wrap:wrap;gap:var(--ui-inline-gap); }
.calendar-source-actions { justify-content:flex-end; }
.calendar-source-actions .calendar-condition-action, .calendar-source-add .calendar-condition-action { min-height:var(--ui-control-height); }
.calendar-condition-toolbar { display:flex;align-items:center;gap:var(--ui-field-gap); }
.calendar-condition-toolbar .field-input { flex:1;min-width:0; }
.calendar-condition-action { flex:none;align-self:flex-start;width:auto;min-width:0;height:auto;min-height:var(--ui-control-height);margin:0;padding:var(--ui-compact-padding-y) var(--ui-compact-padding-x); }
.calendar-condition-toolbar .calendar-condition-action { align-self:center; }
.calendar-condition {
  box-sizing: border-box;
  min-width: 0;
  width: 100%;
  padding: var(--ui-label-gap) 0;
  border-top: 1px solid var(--ui-line-blue);
}
.calendar-options { display:flex;flex-wrap:wrap;gap:var(--ui-inline-gap); }
.calendar-options label { display:flex;align-items:center;gap:var(--ui-inline-gap);min-height:var(--ui-field-control-height);border:1px solid var(--ui-line-blue);border-radius:var(--ui-compact-radius);padding:var(--ui-compact-padding-y) var(--ui-compact-padding-x); }

</style>
