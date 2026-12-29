<template>
  <div class="stack">
    <label class="field"><span class="field-label">{{ native.copy_937301fe27 }}</span><select v-model="form.conditionType" class="field-input"><option value="identity_scope">{{ native.copy_0dc18b5a1e }}</option><option value="person">{{ native.copy_05970eea73 }}</option><option v-if="allowSubmitter" value="submitter">{{ governance.auditSubmitter }}</option></select></label>
    <template v-if="form.conditionType === 'identity_scope'">
      <p v-if="legacyNature" class="notice-line">{{ relations.legacyScopeHelp }}</p>
      <div class="field"><span class="field-label">{{ relations.nature }}</span><button v-for="item in directory.natures || []" :key="item.id" class="list-row compact-choice" :class="{'personnel-option-selected':(form.natureIds || []).includes(item.id)}" :aria-pressed="(form.natureIds || []).includes(item.id)" @click="toggleNature(item.id)">{{ item.name }}</button></div>
      <div v-for="field in scopes" :key="field.key" class="field">
        <label class="field"><span class="field-label">{{ field.label }}</span><select v-model="form[field.key+'Scope']" :aria-label="field.label" class="field-input"><option value="all">{{ personnel.all }}</option><option v-if="allowSubmitter" value="own">{{ native.copy_4b405169cb }}</option><option v-else-if="form[field.key+'Scope'] === 'own'" value="own" disabled>{{ conditionCopy.starterConditionNeedsReview }}</option><option value="specific">{{ native.copy_2aad29e5cf }}</option></select></label>
        <button v-if="form[field.key+'Scope'] === 'specific'" class="btn-quiet condition-choice" @click="chooseRange(field)">
          <template v-if="field.key === 'workGroup' && selectedGroups.length">
            <WorkGroupLabel v-for="item in selectedGroups" :key="item.id" :name="item.displayName || item.name" :department="item.departmentName" />
          </template>
          <template v-else>{{ rangeText(field) || personnel.choose }}</template>
        </button>
      </div>
    </template>
    <template v-else-if="form.conditionType === 'person'"><button class="btn-quiet condition-choice" @click="peopleVisible=true">{{ personnel.choose }}</button><span v-for="item in chosenPeople" :key="item.assignmentId" class="chosen-approver">
      <strong>{{ item.name }}</strong><AssignmentTags :assignment="item" />
    </span></template>
    <div v-else-if="form.conditionType === 'submitter' && nature.choose" class="field">
      <span class="field-label">{{ relations.nature }}</span>
      <button v-for="item in directory.natures || []" :key="item.id" class="list-row compact-choice"
        :class="{'personnel-option-selected': submitterNatures.includes(item.id)}" :aria-pressed="submitterNatures.includes(item.id)"
        @click="toggleSubmitterNature(item.id)">{{ item.name }}</button>
    </div>
    <p v-if="notice" class="notice-line">{{ notice }}</p>
    <div class="dialog-footer-actions"><button class="btn btn-secondary" @click="$emit('cancel')">{{ personnel.cancelSelection }}</button><button class="btn btn-primary" @click="confirm">{{ personnel.confirm }}</button></div>
    <DictionaryPicker v-if="range" :title="range.label" :options="rangeOptions" :value="ids(form[range.id])"
      :filters="rangeFilters" :confirm-label="personnel.confirm" @cancel="range=null" @confirm="confirmRange" />
    <PersonnelPicker v-if="peopleVisible" :title="native.copy_05970eea73" :options="options" :value="ids(form.assignmentIds).map(assignmentId => ({ assignmentId }))" @cancel="peopleVisible=false" @confirm="choosePeople" />
  </div>
</template>
<script setup>
import WorkGroupLabel from './WorkGroupLabel.vue';
import AssignmentTags from './AssignmentTags.vue';
import responses from '@/locales/zh-CN/shared/responseMessages.js';
import scoring from '@/locales/zh-CN/shared/scoringExtension.js';
import { computed, reactive, ref, watch } from 'vue';
import { conditionNature } from '@/shared/auditConditionView.js';
import { draftGroupIds, workGroupFilters, workGroupIndex, retainedGroupIds, workGroupsForDepartments } from '@/runtime/objectPickerFilters.js';
import DictionaryPicker from './DictionaryPicker.vue';
import PersonnelPicker from './PersonnelPicker.vue';
import native from '@/locales/zh-CN/shared/generated/subpackages/scoring/pages/admin/admin.js';
import messages from '@/locales/zh-CN/shared/generated/subpackages/scoring/pages/admin/modules/auditBehavior.js';
import personnel from '@/locales/zh-CN/shared/personnelPicker.js';
import governance from '@/locales/zh-CN/shared/adminGovernance.js';
import conditionCopy from '@/locales/zh-CN/shared/auditConditions.js';
import feedback from '@/locales/zh-CN/shared/requestFeedback.js';
import relations from '@/locales/zh-CN/shared/identityNatureRelations.js';
import { confirmAction } from '@/runtime/notify.js';
import { clone } from '@/shared/auditInk.js';
const props=defineProps({value:Object,directory:Object,allowSubmitter:Boolean,saved:Array});const emit=defineEmits(['confirm','cancel']);
const form=reactive(Object.assign({conditionType:'identity_scope',departmentScope:'all',workGroupScope:'all',identityScope:'all',specificDepartmentId:'',specificWorkGroupId:'',specificIdentityId:'',personHrIds:'',assignmentIds:''},clone(props.value||{})));
const legacyNature=props.value?.natureIds==null&&!!props.value;
const scopes=[{key:'department',id:'specificDepartmentId',list:'departments',label:personnel.department},{key:'workGroup',id:'specificWorkGroupId',list:'workGroups',label:personnel.workGroup},{key:'identity',id:'specificIdentityId',list:'identities',label:personnel.identity}];
const ids=value=>[...new Set(String(value||'').split(',').map(id=>id.trim()).filter(Boolean))];
const options=computed(()=>props.directory.people.flatMap(person=>(person.assignments||[]).map(item=>({...item,id:person.id,name:person.name}))));
const selectedAssignments = computed(() => new Set(ids(form.assignmentIds)));
const chosenPeople = computed(() => options.value.filter(item => selectedAssignments.value.has(item.assignmentId)));
const peopleVisible=ref(false),range=ref(null),notice=ref('');
const submitterNatures = ref(props.value?._draftNature && props.value.conditionType === 'submitter'
  ? [...props.value.natureIds] : []);
const jobs = computed(() => new Map(options.value.map(item => [item.assignmentId, item])));
const nature = computed(() => conditionNature(form, props.value, props.saved, jobs.value,
  props.directory.natures, submitterNatures.value, conditionCopy));
watch(() => form.conditionType, () => { notice.value = ''; });
function toggleSubmitterNature(id) {
  const current = submitterNatures.value;
  submitterNatures.value = current.includes(id) ? current.filter(item => item !== id) : current.concat(id);
  notice.value = '';
}
const rangeFilters = computed(() => range.value?.key === 'workGroup'
  ? workGroupFilters(props.directory.departments, form.departmentScope === 'specific' ? ids(form.specificDepartmentId) : null)
  : []);
const groupedOptions = computed(() => [...workGroupIndex(props.directory).values()]);
const selectedGroups = computed(() => {
  const available = new Map(groupedOptions.value.map(group => [group.id, group]));
  return ids(form.specificWorkGroupId).map(id => available.get(id) || { id, name: scoring.visibilityGroups.unavailableOption });
});
const departments = computed(() => form.departmentScope === 'specific' ? ids(form.specificDepartmentId) : null);
const rangeOptions = computed(() => {
  if (!range.value) return [];
  if (range.value.key === 'workGroup') return workGroupsForDepartments(groupedOptions.value, departments.value);
  const options = props.directory[range.value.list];
  return range.value.key === 'identity' ? options.filter(item =>
    (item.natureIds || []).some(id => (form.natureIds || []).includes(id))) : options;
});
async function toggleNature(id){const values=form.natureIds||[],next=values.includes(id)?values.filter(value=>value!==id):values.concat(id);const invalid=props.directory.identities.filter(item=>ids(form.specificIdentityId).includes(item.id)&&!(item.natureIds||[]).some(value=>next.includes(value)));if(invalid.length&&!await confirmAction({title:relations.incompatibleSelectionTitle,body:[relations.incompatibleSelectionHelp,...invalid.map(item=>item.name)].join('\n'),confirmText:relations.clearIncompatibleSelection,cancelText:personnel.cancelSelection}))return;form.natureIds=next;form.specificIdentityId=ids(form.specificIdentityId).filter(value=>!invalid.some(item=>item.id===value)).join(',');}
function rangeText(field) {
  const names = new Map(props.directory[field.list].map(item => [item.id, item.name]));
  return ids(form[field.id]).map(id => names.get(id) || scoring.visibilityGroups.unavailableOption).join(' · ');
}
function chooseRange(field) {
  notice.value = '';
  if (field.key === 'workGroup' && departments.value) {
    if (!departments.value.length) { notice.value = responses.work_group_department_required; return; }
    const available = new Set(props.directory.departments.map(item => item.id));
    if (departments.value.some(id => !available.has(id))) { notice.value = scoring.participantScope.unavailable; return; }
  }
  range.value = field;
}

function confirmRange(selected) {
  if (range.value.key === 'department') {
    form.specificWorkGroupId = draftGroupIds(groupedOptions.value, selected, ids(form.specificWorkGroupId)).join(',');
  }
  notice.value = '';
  form[range.value.id] = selected.join(',');
  range.value = null;
}
function choosePeople(rows){form.assignmentIds=rows.map(item=>item.assignmentId).join(',');form.personHrIds=[...new Set(rows.map(item=>item.id))].join(',');peopleVisible.value=false;notice.value='';}
function confirmedCondition() {
  const value = { conditionType: form.conditionType };
  const { natureIds, derived, choose } = nature.value;
  if (derived || choose) value._draftNature = true;
  if (natureIds?.length) value.natureIds = clone(natureIds);
  if (form.conditionType === 'person') {
    value.personHrIds = form.personHrIds;
    value.assignmentIds = form.assignmentIds;
  } else if (form.conditionType === 'identity_scope') {
    for (const field of scopes) {
      const scope = field.key + 'Scope';
      value[scope] = form[scope];
      value[field.id] = form[scope] === 'specific' ? form[field.id] : '';
    }
  }
  return value;
}
async function confirm(){
  if(!props.allowSubmitter && (form.conditionType==='submitter'||(form.conditionType==='identity_scope'&&scopes.some(field=>form[field.key+'Scope']==='own')))){notice.value=conditionCopy.starterConditionNeedsReview;return;}
  if (form.conditionType === 'person') {
    if (!selectedAssignments.value.size) {
      notice.value = props.allowSubmitter ? messages.copy_e5d78a79f7 : messages.starterRequired;
      return;
    }
    if (chosenPeople.value.length !== selectedAssignments.value.size) {
      notice.value = scoring.participantScope.unavailable;
      return;
    }
  }
  if(nature.value.missing){notice.value=feedback.resourceUnavailable;return;}
  if(nature.value.error){notice.value=nature.value.error;return;}
  if(nature.value.choose && !nature.value.natureIds){notice.value=relations.selectNatureRequired;return;}
  if(form.conditionType==='identity_scope'&&!(form.natureIds||[]).length){notice.value=relations.selectNatureRequired;return;}
  if(form.conditionType==='identity_scope' && scopes.some(field=>form[field.key+'Scope']==='specific'&&!ids(form[field.id]).length)){notice.value=messages.copy_4c3b518dca;return;}
  if (form.conditionType === 'identity_scope') {
    for (const field of scopes) {
      if (form[field.key + 'Scope'] !== 'specific') continue;
      const available = new Set(props.directory[field.list].map(item => item.id));
      if (ids(form[field.id]).some(id => !available.has(id))) { notice.value = scoring.participantScope.unavailable; return; }
    }
    if (form.workGroupScope === 'specific' && departments.value) {
      const groups = ids(form.specificWorkGroupId);
      if (retainedGroupIds(groupedOptions.value, departments.value, groups).length !== groups.length) {
        notice.value = scoring.participantScope.groupMismatch;
        return;
      }
      const covered = new Set(selectedGroups.value.map(item => item.departmentId));
      const missing = groupedOptions.value.find(item => departments.value.includes(item.departmentId) && !covered.has(item.departmentId));
      if (missing) { notice.value = messages.departmentWorkGroupRequired(missing.departmentName); return; }
    }
  }
  if(form.conditionType==='identity_scope'&&legacyNature&&!await confirmAction({title:relations.legacyScopeChangeTitle,body:relations.legacyScopeChangeHelp((props.directory.natures||[]).filter(item=>form.natureIds.includes(item.id)).map(item=>item.name)),confirmText:relations.confirmScopeChange,cancelText:personnel.cancelSelection}))return;
  emit('confirm',confirmedCondition());
}
</script>
<style scoped>
.dialog-footer-actions{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--ui-action-gap)}
.condition-choice { width:100%; min-height:var(--ui-field-control-height); min-width:0; flex-wrap:wrap; white-space:normal; overflow-wrap:anywhere; }
.chosen-approver { display:flex; flex-wrap:wrap; align-items:center; min-width:0; gap:var(--ui-inline-gap); overflow-wrap:anywhere; }
.compact-choice{width:100%;text-align:left}

</style>
