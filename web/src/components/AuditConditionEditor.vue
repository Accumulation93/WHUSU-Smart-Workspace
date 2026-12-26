<template>
  <div class="stack">
    <label class="field"><span class="field-label">{{ native.copy_937301fe27 }}</span><select v-model="form.conditionType" class="field-input"><option value="identity_scope">{{ native.copy_0dc18b5a1e }}</option><option value="person">{{ native.copy_05970eea73 }}</option><option v-if="allowSubmitter" value="submitter">{{ governance.auditSubmitter }}</option></select></label>
    <template v-if="form.conditionType === 'identity_scope'">
      <p v-if="legacyNature" class="notice-line">{{ relations.legacyScopeHelp }}</p>
      <div class="field"><span class="field-label">{{ relations.nature }}</span><button v-for="item in directory.natures || []" :key="item.id" class="list-row compact-choice" :class="{'personnel-option-selected':(form.natureIds || []).includes(item.id)}" :aria-pressed="(form.natureIds || []).includes(item.id)" @click="toggleNature(item.id)">{{ item.name }}</button></div>
      <div v-for="field in scopes" :key="field.key" class="field">
        <label class="field"><span class="field-label">{{ field.label }}</span><select v-model="form[field.key+'Scope']" :aria-label="field.label" class="field-input"><option value="all">{{ personnel.all }}</option><option v-if="allowSubmitter" value="own">{{ native.copy_4b405169cb }}</option><option v-else-if="form[field.key+'Scope'] === 'own'" value="own" disabled>{{ conditionCopy.starterConditionNeedsReview }}</option><option value="specific">{{ native.copy_2aad29e5cf }}</option></select></label>
        <button v-if="form[field.key+'Scope'] === 'specific'" class="btn-quiet" @click="chooseRange(field)">
          <template v-if="field.key === 'workGroup' && selectedGroups.length">
            <WorkGroupLabel v-for="item in selectedGroups" :key="item.id" :name="item.name" :department="item.departmentName" />
          </template>
          <template v-else>{{ rangeText(field) || personnel.choose }}</template>
        </button>
      </div>
    </template>
    <template v-else-if="form.conditionType === 'person'"><button class="btn-quiet" @click="peopleVisible=true">{{ personnel.choose }}</button><span v-for="item in chosenPeople" :key="item.assignmentId" class="chip chip-blue">{{ item.name }} · {{ item.assignmentLabel }}</span></template>
    <p v-if="notice" class="notice-line">{{ notice }}</p>
    <div class="dialog-footer-actions"><button class="btn btn-secondary" @click="$emit('cancel')">{{ personnel.cancelSelection }}</button><button class="btn btn-primary" @click="confirm">{{ personnel.confirm }}</button></div>
    <DictionaryPicker v-if="range" :title="range.label" :options="rangeOptions" :value="ids(form[range.id])"
      :filters="rangeFilters" :confirm-label="personnel.confirm" @cancel="range=null" @confirm="confirmRange" />
    <PersonnelPicker v-if="peopleVisible" :title="native.copy_05970eea73" :options="options" :value="chosenPeople" @cancel="peopleVisible=false" @confirm="choosePeople" />
  </div>
</template>
<script setup>
import WorkGroupLabel from './WorkGroupLabel.vue';
import { computed, reactive, ref } from 'vue';
import { workGroupFilters } from '@/runtime/objectPickerFilters.js';
import DictionaryPicker from './DictionaryPicker.vue';
import PersonnelPicker from './PersonnelPicker.vue';
import native from '@/locales/zh-CN/shared/generated/subpackages/scoring/pages/admin/admin.js';
import messages from '@/locales/zh-CN/shared/generated/subpackages/scoring/pages/admin/modules/auditBehavior.js';
import personnel from '@/locales/zh-CN/shared/personnelPicker.js';
import governance from '@/locales/zh-CN/shared/adminGovernance.js';
import conditionCopy from '@/locales/zh-CN/shared/auditConditions.js';
import relations from '@/locales/zh-CN/shared/identityNatureRelations.js';
import { confirmAction } from '@/runtime/notify.js';
import { clone } from '@/shared/auditInk.js';
const props=defineProps({value:Object,directory:Object,allowSubmitter:Boolean});const emit=defineEmits(['confirm','cancel']);
const form=reactive(Object.assign({conditionType:'identity_scope',departmentScope:'all',workGroupScope:'all',identityScope:'all',specificDepartmentId:'',specificWorkGroupId:'',specificIdentityId:'',personHrIds:'',assignmentIds:''},clone(props.value||{})));
const legacyNature=props.value?.natureIds==null&&!!props.value;
const scopes=[{key:'department',id:'specificDepartmentId',list:'departments',label:personnel.department},{key:'workGroup',id:'specificWorkGroupId',list:'workGroups',label:personnel.workGroup},{key:'identity',id:'specificIdentityId',list:'identities',label:personnel.identity}];
const ids=value=>String(value||'').split(',').filter(Boolean);
const options=computed(()=>props.directory.people.flatMap(person=>(person.assignments||[]).map(item=>({...item,id:person.id,name:person.name}))));
const chosenPeople=computed(()=>options.value.filter(item=>ids(form.assignmentIds).includes(item.assignmentId)));
const peopleVisible=ref(false),range=ref(null),notice=ref('');
const rangeFilters = computed(() => range.value?.key === 'workGroup'
  ? workGroupFilters(props.directory.departments, form.departmentScope === 'specific' ? ids(form.specificDepartmentId) : null)
  : []);
const groupedOptions = computed(() => props.directory.workGroups.map(item => ({...item,
  departmentName: item.departmentName || props.directory.departments.find(row => row.id === item.departmentId)?.name
})));
const selectedGroups = computed(() => groupedOptions.value.filter(row => ids(form.specificWorkGroupId).includes(row.id)));
const rangeOptions=computed(()=>!range.value?[]:(range.value.key==='workGroup' ? groupedOptions.value : props.directory[range.value.list]).filter(item=>(range.value.key!=='workGroup'||form.departmentScope!=='specific'||ids(form.specificDepartmentId).includes(item.departmentId))&&(range.value.key!=='identity'||(item.natureIds||[]).some(id=>(form.natureIds||[]).includes(id)))));
async function toggleNature(id){const values=form.natureIds||[],next=values.includes(id)?values.filter(value=>value!==id):values.concat(id);const invalid=props.directory.identities.filter(item=>ids(form.specificIdentityId).includes(item.id)&&!(item.natureIds||[]).some(value=>next.includes(value)));if(invalid.length&&!await confirmAction({title:relations.incompatibleSelectionTitle,body:[relations.incompatibleSelectionHelp,...invalid.map(item=>item.name)].join('\n'),confirmText:relations.clearIncompatibleSelection,cancelText:personnel.cancelSelection}))return;form.natureIds=next;form.specificIdentityId=ids(form.specificIdentityId).filter(value=>!invalid.some(item=>item.id===value)).join(',');}
function rangeText(field){return props.directory[field.list].filter(item=>ids(form[field.id]).includes(item.id)).map(item=>item.name).join(' · ');}
function chooseRange(field){range.value=field;}

function confirmRange(selected){form[range.value.id]=selected.join(',');range.value=null;}
function choosePeople(rows){form.assignmentIds=rows.map(item=>item.assignmentId).join(',');form.personHrIds=[...new Set(rows.map(item=>item.id))].join(',');peopleVisible.value=false;}
async function confirm(){
  if(!props.allowSubmitter && (form.conditionType==='submitter'||(form.conditionType==='identity_scope'&&scopes.some(field=>form[field.key+'Scope']==='own')))){notice.value=conditionCopy.starterConditionNeedsReview;return;}
  if(form.conditionType==='submitter'){if(props.allowSubmitter)emit('confirm',{conditionType:'submitter'});return;}
  if(form.conditionType==='person' && (!form.assignmentIds || chosenPeople.value.length!==ids(form.assignmentIds).length)){notice.value=messages.copy_4c3b518dca;return;}
  if(form.conditionType==='identity_scope'&&!(form.natureIds||[]).length){notice.value=relations.selectNatureRequired;return;}
  if(form.conditionType==='identity_scope' && scopes.some(field=>form[field.key+'Scope']==='specific'&&!ids(form[field.id]).length)){notice.value=messages.copy_4c3b518dca;return;}
  if(form.conditionType==='identity_scope'&&legacyNature&&!await confirmAction({title:relations.legacyScopeChangeTitle,body:relations.legacyScopeChangeHelp((props.directory.natures||[]).filter(item=>form.natureIds.includes(item.id)).map(item=>item.name)),confirmText:relations.confirmScopeChange,cancelText:personnel.cancelSelection}))return;
  emit('confirm',clone(form));
}
</script>
<style scoped>
.dialog-footer-actions{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--ui-action-gap)}
.compact-choice{width:100%;color:var(--ui-text);font:inherit;text-align:left}

</style>
