<template>
  <div class="stack">
    <section v-if="loadNotice" class="card stack">
      <div class="stack-tight" role="alert">
        <span class="notice-line">{{ loadNotice }}</span>
        <button class="btn-quiet" type="button" :disabled="loading || busy" @click="load">{{ personnel.dictionaryRetry }}</button>
      </div>
    </section>
    <form v-if="canWriteRecord" ref="editor" class="card stack" @submit.prevent="save">
      <span class="section-title">{{ form.id ? ui.copy_f6c2ad6b33 : ui.copy_1d3038647e }}</span>
      <label class="field"><span class="field-label">{{ ui.copy_a782814703 }}</span><input v-model="form.name" class="field-input" :placeholder="ui.copy_d6c7d5f681" :disabled="blocked" /></label>
      <label class="field"><span class="field-label">{{ ui.copy_cbdd390194 }}</span><textarea v-model="form.description" class="field-input activity-description-input" :placeholder="ui.copy_220954fc7a" :disabled="blocked" /></label>
      <div class="activity-dates">
        <label class="field"><span class="field-label">{{ ui.copy_296051824f }}</span><input v-model="form.startDate" class="field-input" type="date" :disabled="blocked" /></label>
        <label class="field"><span class="field-label">{{ ui.copy_932ce40cfb }}</span><input v-model="form.endDate" class="field-input" type="date" :disabled="blocked" /></label>
      </div>
      <div v-if="form.targetKind !== 'object'" class="row row-wrap"><span class="field-label">{{ ui.copy_dbeac75f6f }}</span><span class="muted">{{ ui.copy_9fc4793280 }}</span></div>
      <label class="field"><span class="field-label">{{ extension.targetKind }}</span><select v-model="form.targetKind" class="field-input" :disabled="blocked"><option value="person">{{ extension.person }}</option><option value="object">{{ extension.object }}</option></select></label>
      <section v-if="form.targetKind === 'object'" class="stack">
        <strong>{{ extension.targets }}</strong>
        <button type="button" class="btn btn-secondary" :disabled="blocked || sourcesLoading" @click="loadSourceTypes">{{ extension.chooseSystemObjects }}</button>
        <label v-if="sourceTypes.length" class="field"><span class="field-label">{{ extension.chooseSourceType }}</span><select class="field-input" :value="sourceType" :disabled="blocked || sourcesLoading" @change="loadSourceObjects($event.target.value)"><option value="">{{ extension.chooseSourceType }}</option><option v-for="type in sourceTypes" :key="type" :value="type">{{ extension.sourceTypes[type] }}</option></select></label><ScoringGuidance>{{ extension.objectDraftHelp }}</ScoringGuidance>
        <article v-for="(object,index) in form.objects" :key="object.id || index" class="list-row stack activity-row activity-object-card">
          <div class="stack-tight">
            <strong class="list-row-title">{{ draftObjects[index].name || extension.objectNameRequired }}</strong>
            <div v-if="object.groupName || draftObjects[index].departmentName" class="row row-wrap">
              <span v-if="draftObjects[index].departmentName" class="chip chip-blue">{{ draftObjects[index].departmentName }}</span>
              <span v-if="object.groupName" class="chip chip-blue">{{ object.groupName }}</span>
            </div>
          </div>
          <div v-if="expandedObjectIndexes.includes(index)" class="stack activity-object-fields">
          <label class="field"><span class="field-label">{{ extension.objectName }}</span><input v-if="object.sourceType && object.sourceType !== 'custom'" :value="draftObjects[index].name" class="field-input" disabled /><input v-else v-model="object.name" class="field-input" :disabled="blocked" /></label>
          <label class="field"><span class="field-label">{{ extension.objectGroupOptional }}</span><input v-model="object.groupName" class="field-input" :disabled="blocked" /></label>
          <label class="field"><span class="field-label">{{ extension.objectDescription }}</span><textarea v-model="object.description" v-object-description class="field-input object-description-input" :disabled="blocked" /></label>
          </div>
          <div class="card-actions"><button type="button" class="btn-quiet" :disabled="blocked" :aria-expanded="expandedObjectIndexes.includes(index)" @click="toggleObjectEditor(index)">{{ expandedObjectIndexes.includes(index) ? ui.copy_5fd0089e2a : ui.copy_e040ae3016 }}</button><button type="button" class="btn-quiet btn-quiet-danger" :disabled="blocked" @click="removeObject(index)">{{ extension.deleteObject }}</button></div>
        </article>
        <button type="button" class="btn btn-secondary" :disabled="blocked" @click="addObject">{{ extension.createObject }}</button>
      </section>
      <label class="field"><span class="field-label">{{ extension.visibility }}</span><select class="field-input" :value="form.visibility?.mode || 'all'" :disabled="blocked" @change="setVisibility($event.target.value)"><option value="all">{{ extension.visibilityAll }}</option><option value="specified">{{ extension.visibilityRestricted }}</option></select></label>
      <ScoringGuidance>{{ extension.visibilityHelp }}</ScoringGuidance>
      <AppLoading v-if="candidatesLoading" />
      <div v-if="candidateNotice && needsCandidates()" class="stack-tight" role="alert"><ScoringGuidance warning>{{ candidateNotice }}</ScoringGuidance><button type="button" class="btn-quiet" :disabled="blocked" @click="loadVisibilityCandidates()">{{ personnel.dictionaryRetry }}</button></div>
      <div v-if="form.visibility?.mode === 'specified'" class="stack">
        <ScoringGuidance>{{ extension.visibilityGroups.unionHelp }}</ScoringGuidance>
        <ScoringVisibilityGroups :groups="form.visibility.conditionGroups || []" :dictionaries="visibilityDictionaries" :disabled="blocked || !!candidateNotice" @update:groups="setConditionGroups" />
        <section class="list-row stack activity-row">
          <strong class="section-title">{{ extension.visibilityAssignments }}</strong>
          <div class="activity-list"><ReadonlyPersonTable :people="visiblePeople" :empty-text="extension.visibilityGroups.noAssignments" /></div>
          <div class="card-actions"><button type="button" class="btn-quiet" :disabled="blocked" @click="openVisibility">{{ extension.visibilityGroups.chooseAssignments }}</button></div>
        </section>
        <ScoringGuidance v-if="!form.visibility.assignmentIds.length && !form.visibility.conditionGroups?.length" warning>{{ extension.visibilityGroups.nobodyHelp }}</ScoringGuidance>
      </div>
      <p v-if="actionNotice" class="notice-line" role="alert">{{ actionNotice }}</p>
      <div class="activity-actions">
        <button class="btn btn-primary" type="submit" :disabled="blocked"><AppLoading v-if="busy" compact />{{ ui.copy_189d8358eb }}</button>
        <button class="btn btn-secondary" type="button" :disabled="blocked" @click="reset">{{ ui.copy_336944985b }}</button>
      </div>
    </form>
    <ScoringObjectPicker v-if="sourcePicker" :title="extension.chooseSystemObjects" :empty-text="extension.noSourceObjects" :options="sourceChoices" :filters="sourceFilters" :value="[]" :busy="sourcesLoading" @cancel="closeSourcePicker" @confirm="addSystemObjects" />
    <PersonnelPicker v-if="visibilityPicker" :title="extension.visibility" :options="candidates" :value="visiblePeople" :busy="busy" @cancel="visibilityPicker=false" @confirm="confirmVisibility" />
    <section class="card stack">
      <span class="section-title">{{ ui.copy_01e16cdd90 }}</span>
      <p v-if="loading && !rows.length" class="empty-state"><AppLoading :text="copy.common.loading" /></p>
      <div v-else class="list activity-list" role="region" tabindex="0" :aria-label="ui.copy_01e16cdd90">
        <article v-for="row in rows" :key="row.id" class="list-row activity-row">
          <div class="list-row-main stack-tight">
            <span class="list-row-title break-all">{{ row.name }}</span>
            <span v-if="row.description" class="activity-list-description">{{ row.description }}</span>
            <div class="row row-wrap"><span v-if="row.isCurrent" class="chip chip-blue">{{ ui.copy_22123f353c }}</span><span v-if="row.isPaused" class="chip chip-orange">{{ ui.copy_82a3e85f96 }}</span><span class="chip chip-blue">{{ row.targetKind === 'object' ? extension.object : ui.copy_52e124d1bc }}</span></div>
            <dl v-if="row.startDate || row.endDate" class="activity-date-facts"><template v-if="row.startDate"><dt>{{ ui.copy_296051824f }}</dt><dd>{{ activityDates.formatDateTextOnly(row.startDate) }}</dd></template><template v-if="row.endDate"><dt>{{ ui.copy_932ce40cfb }}</dt><dd>{{ activityDates.formatDateTextOnly(row.endDate) }}</dd></template></dl>
          </div>
          <div class="card-actions">
            <button v-if="canUpdateRecord && !row.isCurrent" class="btn-quiet" type="button" :disabled="blocked" @click="act(row, 'current')">{{ extension.activityActions.current }}</button>
            <button class="btn-quiet" type="button" :disabled="blocked" v-if="canUpdateRecord" @click="edit(row)">{{ extension.activityActions.edit }}</button>
            <button class="btn-quiet" type="button" :disabled="blocked" v-if="canUpdateRecord" @click="act(row, 'pause')">{{ row.isPaused ? extension.activityActions.resume : extension.activityActions.pause }}</button>
            <button class="btn-quiet btn-quiet-danger" type="button" :disabled="blocked" v-if="canDeleteRecord" @click="act(row, 'delete')">{{ extension.activityActions.delete }}</button>
          </div>
        </article>
      </div>
    </section>
  </div>
</template>

<script setup>
import ScoringGuidance from './ScoringGuidance.vue';
import dateRules from '@/shared/hrProfileDate.js';
import { getSystemTimezoneConfig } from '@/runtime/dateTime.js';
const activityDates = dateRules.createHrProfileDate(getSystemTimezoneConfig);
import ScoringVisibilityGroups from './ScoringVisibilityGroups.vue';
import { useAdminCapability } from '@/runtime/adminCapabilities.js';
const canDeleteRecord = useAdminCapability('scoring.activities.delete', 'scoring.activities.delete');
const canUpdateRecord = useAdminCapability('scoring.activities', 'scoring.activities.update');
const canWriteRecord = useAdminCapability('scoring.activities', () => props.state.form.id ? 'scoring.activities.update' : 'scoring.activities.create');
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import ui from '@/locales/zh-CN/shared/generated/subpackages/scoring/pages/admin/admin.js';
import messages from '@/locales/zh-CN/shared/generated/subpackages/scoring/pages/admin/modules/activityBehavior.js';
import personnel from '@/locales/zh-CN/shared/adminPersonnel.js';
import extension from '@/locales/zh-CN/shared/scoringExtension.js';
import ScoringObjectPicker from './ScoringObjectPicker.vue';
import { scoringObjectChoices, workGroupFilters, workGroupIndex } from '@/runtime/objectPickerFilters.js';
import PersonnelPicker from './PersonnelPicker.vue';
import ReadonlyPersonTable from './ReadonlyPersonTable.vue';
import copy from '@/locales/zh-CN/index.js';
import { callApi, errorText, requireSuccess } from '@/runtime/api.js';
import { confirmAction, showToast } from '@/runtime/notify.js';
import { session } from '@/runtime/session.js';
const props = defineProps({ disabled: Boolean, state: { type: Object, required: true } });
const emit = defineEmits(['busy']);
const form = computed(() => props.state.form);
const editor = ref(null);
const expandedObjectIndexes = ref([]);
function toggleObjectEditor(index) { if (!blocked.value) expandedObjectIndexes.value=expandedObjectIndexes.value.includes(index)?[]:[index]; }
const descriptionObservers = new WeakMap();
function fitObjectDescription(element) {
  element.style.height = 'auto';
  const style = getComputedStyle(element);
  element.style.height = element.scrollHeight + parseFloat(style.borderTopWidth) + parseFloat(style.borderBottomWidth) + 'px';
}
const vObjectDescription = {
  mounted(element) {
    fitObjectDescription(element);
    element.addEventListener('input', fitObjectDescriptionEvent);
    let width = element.clientWidth;
    const observer = new ResizeObserver(() => { if (width !== element.clientWidth) { width=element.clientWidth;fitObjectDescription(element); } });
    observer.observe(element);
    descriptionObservers.set(element,observer);
  },
  updated: fitObjectDescription,
  unmounted(element) { element.removeEventListener('input',fitObjectDescriptionEvent);descriptionObservers.get(element)?.disconnect();descriptionObservers.delete(element); }
};
function fitObjectDescriptionEvent(event) { fitObjectDescription(event.target); }
const sourcesLoading=ref(false),sourcePicker=ref(false),sourceTypes=ref([]),sourceType=ref(''),sourceObjects=ref([]);
async function loadSourceTypes(){if(blocked.value||sourcesLoading.value)return;const expected=scope(),id=form.value.id;sourcesLoading.value=true;try{const result=requireSuccess(await callApi('getScoreObjectCandidates',{activityId:id || undefined}));if(disposed||expected!==scope()||id!==form.value.id)return;sourceTypes.value=result.types || [];if(!sourceTypes.value.length)actionNotice.value=extension.noSourceTypes;}catch(error){if(!disposed&&expected===scope())actionNotice.value=errorText(error,extension.sourceLoadFailed);}finally{if(!disposed&&expected===scope())sourcesLoading.value=false;}}
const sourceGroups = computed(() => workGroupIndex(visibilityDictionaries.value));
const sourceChoices = computed(() => scoringObjectChoices(sourceObjects.value, sourceGroups.value));
const draftObjects = computed(() => scoringObjectChoices(form.value.objects || [], sourceGroups.value));
const sourceFilters = computed(() => {
  if (sourceType.value !== 'hr.workGroups') return undefined;
  const available = new Set(sourceChoices.value.map(row => row.departmentId).filter(Boolean).map(String));
  return workGroupFilters((visibilityDictionaries.value.departments || []).filter(item => available.has(String(item.id))));
});
function closeSourcePicker() {
  sourcePicker.value = false;
  sourceType.value = '';
  sourceObjects.value = [];
}
async function loadSourceObjects(type) {
  if (blocked.value || !type) return;
  const expected = scope(), id = form.value.id;
  const current = () => !disposed && expected === scope() && id === form.value.id;
  sourcesLoading.value = true;
  sourceType.value = type;
  try {
    let after = '';
    const rows = [];
    do {
      const result = requireSuccess(await callApi('getScoreObjectCandidates', {activityId:id || undefined, sourceType:type, after}));
      if (!current()) return;
      rows.push(...(result.items || []));
      if (result.hasMore && (!result.nextAfter || result.nextAfter === after)) throw new Error();
      after = result.hasMore ? result.nextAfter : '';
    } while (after);
    if (type === 'hr.workGroups' && rows.length && !visibilityDictionaries.value.workGroups) {
      const result = requireSuccess(await callApi('getScoreActivityCandidates', {activityId:id || undefined}));
      if (!current()) return;
      visibilityDictionaries.value = result.dictionaries || {};
    }
    sourceObjects.value = rows.map(row => ({ ...row, id:row.sourceId }));
    sourcePicker.value = true;
  } catch (error) {
    if (current()) {
      sourceType.value = '';
      actionNotice.value = errorText(error, extension.sourceLoadFailed);
    }
  } finally {
    if (!disposed && expected === scope()) sourcesLoading.value = false;
  }
}
function addSystemObjects(ids) {
  if (blocked.value) return;
  const existing = form.value.objects || [];
  form.value.objects = existing.concat(sourceObjects.value
    .filter(row => ids.includes(row.id) && !existing.some(old => old.sourceType === row.sourceType && old.sourceId === row.sourceId))
    .map(({sourceType,sourceId,name}) => ({sourceType,sourceId,name,description:'',groupName:''})));
  closeSourcePicker();
}
const candidates = ref([]);
const candidatesLoading = ref(false);
const visibilityPicker = ref(false);
const visibilityDictionaries = ref({});
const candidateNotice = ref('');
const visiblePeople = computed(() => (form.value.visibility?.assignmentIds || []).map(id => {
  const person = candidates.value.find(row => row.assignmentId === id);
  return person ? { ...person, positions: [{ identityCategory:person.identityCategory || person.identity, department:person.department, workGroup:person.workGroup }] } : { assignmentId:id, name:extension.unavailableAssignment };
}));
function setVisibility(mode) {
  if (blocked.value) return;
  form.value.visibility = { ...form.value.visibility, mode, assignmentIds: form.value.visibility?.assignmentIds || [], conditionGroups: form.value.visibility?.conditionGroups || [] };
  if (mode === 'specified') loadVisibilityCandidates();
}
function setConditionGroups(groups) { if (!blocked.value) form.value.visibility={...form.value.visibility,conditionGroups:groups}; }
function needsCandidates() {
  return form.value.visibility?.mode === 'specified' || (form.value.targetKind === 'object'
    && form.value.objects?.some(row => row.sourceType === 'hr.workGroups'));
}
function addObject() { if (!blocked.value) { if (!Array.isArray(form.value.objects)) form.value.objects=[]; form.value.objects.push({name:'',description:'',groupName:''}); expandedObjectIndexes.value=[form.value.objects.length-1]; } }
async function removeObject(index) {
  if (blocked.value) return;
  const object = form.value.objects[index], expected=scope();
  if (await confirmAction({ title:extension.deleteObject,body:extension.objectDeleteConfirm,danger:true,confirmText:copy.common.confirm,cancelText:copy.common.cancel }) && !blocked.value && expected===scope() && form.value.objects[index]===object) { form.value.objects.splice(index,1);expandedObjectIndexes.value=expandedObjectIndexes.value.filter(value=>value!==index).map(value=>value>index?value-1:value); }
}
async function loadVisibilityCandidates(openPicker = false) {
  if (blocked.value || candidatesLoading.value) return;
  const expected=scope(), id=form.value.id;
  candidatesLoading.value=true;
  try { const result=requireSuccess(await callApi('getScoreActivityCandidates',{activityId:id || undefined})); if(disposed || expected!==scope() || id!==form.value.id)return; candidates.value=result.assignments || [];visibilityDictionaries.value=result.dictionaries || {};candidateNotice.value='';visibilityPicker.value=openPicker; }
  catch(error) { if(!disposed && expected===scope() && id===form.value.id) candidateNotice.value=errorText(error,extension.visibilityLoadFailed); }
  finally { if(!disposed && expected===scope())candidatesLoading.value=false; }
}
function openVisibility() { return loadVisibilityCandidates(true); }
function confirmVisibility(items) { if(blocked.value)return; form.value.visibility={...form.value.visibility,mode:'specified',assignmentIds:items.map(row=>row.assignmentId)}; visibilityPicker.value=false; }

const rows = ref([]);
const loading = ref(false);
const busy = ref(false);
const loadNotice = ref('');
const actionNotice = ref('');
const blocked = computed(() => props.disabled || loading.value || busy.value || sourcesLoading.value || candidatesLoading.value || !!loadNotice.value);
let generation = 0;
let disposed = false;
const scope = () => [session.context?.organizationId, session.context?.contextId].join('|');
function reset() {
  expandedObjectIndexes.value=[];
  Object.assign(form.value, { id: '', name: '', description: '', startDate: '', endDate: '', targetKind:'person', hadObjects:false, objects:[], visibility:{mode:'all',assignmentIds:[],conditionGroups:[]} });
  candidateNotice.value='';visibilityDictionaries.value={};
  actionNotice.value = '';candidates.value=[];sourceTypes.value=[];sourceObjects.value=[];sourcePicker.value=false;visibilityPicker.value=false;
}
async function edit(row) {
  if (blocked.value || !canUpdateRecord.value) return;
  const expected = scope();
  expandedObjectIndexes.value=[];
  Object.assign(form.value, { id: row.id, name: row.name, description: row.description || '', startDate: row.startDate || '', endDate: row.endDate || '', targetKind:row.targetKind || 'person',
    hadObjects: row.targetKind === 'object' && !!row.objects?.length,
    objects:JSON.parse(JSON.stringify(row.objects || [])), visibility:JSON.parse(JSON.stringify(row.visibility || {mode:'all',assignmentIds:[]})) });
  actionNotice.value = '';
  candidateNotice.value='';visibilityDictionaries.value={};
  candidates.value = [];
  await nextTick(); editor.value?.scrollIntoView({ block: 'start' });
  if (disposed || expected !== scope() || form.value.id !== row.id) return;
  if (needsCandidates()) await loadVisibilityCandidates();
}
async function load() {
  const request = ++generation;
  const expected = scope();
  const current = () => !disposed && request === generation && expected === scope();
  loading.value = true;
  try {
    const result = requireSuccess(await callApi('listScoreActivities', {}));
    if (!current()) return false;
    if (!Array.isArray(result.list)) throw new Error();
    rows.value = result.list;
    loadNotice.value = '';
    if (props.state.resetAfterRead) { props.state.resetAfterRead = false; reset(); }
    else if (!busy.value && canWriteRecord.value && needsCandidates()) {
      loading.value = false;
      await loadVisibilityCandidates();
    }
    return true;
  } catch (error) {
    if (current()) loadNotice.value = errorText(error, messages.copy_8b63ce8619);
    return false;
  } finally { if (current()) loading.value = false; }
}
async function save() {
  if (blocked.value || !canWriteRecord.value) return;
  if (!form.value.name.trim()) { actionNotice.value = messages.copy_e394895492; return; }
  const visibility = form.value.visibility?.mode === 'specified' ? { ...form.value.visibility, conditionGroups: form.value.visibility.conditionGroups || [] } : { mode:'all', assignmentIds:[], conditionGroups:[] };
  const emptyGroup = (visibility.conditionGroups || []).findIndex(group => !['natureIds','departmentIds','identityCategoryIds','workGroupIds'].some(key => group[key]?.length));
  if (emptyGroup >= 0) { actionNotice.value=extension.visibilityGroups.emptyGroupError.replace('{index}',emptyGroup+1); return; }
  const { id, description, startDate, endDate } = form.value;
  const targetKind = form.value.targetKind || 'person';
  const objects = form.value.objects || [];
  if (targetKind === 'person' && id && objects.some(row => row.id || row.objectId)) {
    actionNotice.value = extension.removeObjectsBeforePerson;
    return;
  }
  const payload = { id, name: form.value.name.trim(), description, startDate, endDate, targetKind, visibility, locationPolicy: { enabled: false } };
  if (targetKind === 'object') payload.objects = objects;
  else if (!id || form.value.hadObjects) payload.objects = [];
  const expected = scope();
  busy.value = true; actionNotice.value = '';
  try {
    requireSuccess(await callApi('saveScoreActivity', payload));
    if (disposed || expected !== scope()) return;
    props.state.resetAfterRead = true;
    await load();
    if (!disposed && expected === scope() && loadNotice.value) showToast(messages.copy_111cdb08d2);
  } catch (error) {
    if (!disposed && expected === scope()) actionNotice.value = error.status === 'scoring_activity_kind_locked'
      ? extension.errors.targetKindLocked : errorText(error, messages.copy_215e3c57da);
  }
  finally { if (!disposed && expected === scope()) busy.value = false; }
}
async function act(row, action) {
  if (blocked.value || (action === 'delete' ? !canDeleteRecord.value : !canUpdateRecord.value)) return;
  const target = { id: row.id, name: row.name };
  const expected = scope();
  const current = () => !disposed && expected === scope();
  busy.value = true; actionNotice.value = '';
  try {
    if (action !== 'pause') {
      const confirmed = await confirmAction({ title: action === 'delete' ? messages.copy_8dbc945bf2 : messages.copy_55a98e5fa5,
        body: target.name + '\n' + (action === 'delete' ? messages.copy_1d38f8a471 : messages.copy_02d6607d13),
        danger: action === 'delete', confirmText: copy.common.confirm, cancelText: copy.common.cancel });
      if (!confirmed || !current() || props.disabled) return;
    }
    const api = { current: 'setCurrentScoreActivity', pause: 'toggleActivityPause', delete: 'deleteScoreActivity' }[action];
    const result = requireSuccess(await callApi(api, { id: target.id }));
    if (!current()) return;
    if (action === 'delete' && form.value.id === target.id) reset();
    await load();
    if (current() && loadNotice.value) showToast(result.message || (action === 'delete' ? messages.copy_2e234dd2db : messages.copy_2220286f1c));
  } catch (error) { if (current()) actionNotice.value = errorText(error, messages.copy_0531ed9e78); }
  finally { if (current()) busy.value = false; }
}
watch(() => busy.value || visibilityPicker.value || sourcesLoading.value || sourcePicker.value, value => emit('busy', value), { flush: 'sync' });
watch(() => form.value.targetKind, kind => {
  if (kind === 'object' && actionNotice.value === extension.removeObjectsBeforePerson) actionNotice.value = '';
});
watch(scope, () => {expandedObjectIndexes.value=[];candidates.value=[];visibilityDictionaries.value={};candidateNotice.value='';sourceTypes.value=[];sourceObjects.value=[];sourcePicker.value=false;visibilityPicker.value=false;load();}, { immediate: true });
onBeforeUnmount(() => { disposed = true; generation++; emit('busy', false); });
</script>

<style scoped>
.activity-dates, .activity-actions { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--ui-inline-gap); }
.activity-dates .field-input { width: 100%; min-width: 0; }
.activity-row { flex-direction: column; align-items: stretch; }
.activity-list { max-height:var(--ui-template-list-max-height);overflow-y:auto;overscroll-behavior:contain; }
.activity-list > .activity-row { flex:none; min-width:0; }
.activity-list-description { color: var(--ui-text-muted); font-size: var(--ui-type-body); line-height: var(--ui-leading-body); white-space: pre-wrap; overflow-wrap: anywhere; }
.activity-date-facts { display: grid; grid-template-columns: minmax(0,1fr) minmax(0,3fr); gap: var(--ui-label-gap) var(--ui-inline-gap); margin: 0; padding: var(--ui-control-padding-y) var(--ui-control-padding-x); border: var(--ui-field-border); border-radius: var(--ui-field-radius); background: var(--ui-field-bg); font-size: var(--ui-type-body); line-height: var(--ui-leading-body); }
.activity-date-facts dt { color: var(--ui-text-muted); }
.activity-date-facts dd { min-width: 0; margin: 0; color: var(--ui-text-body); overflow-wrap: anywhere; }
form { scroll-margin-top: var(--ui-navbar-height); }
.switch-row { display: flex; align-items: center; justify-content: space-between; gap: var(--ui-inline-gap); }
.switch-row > .stack-tight { min-width: 0; }
@supports (field-sizing: content) {
  .activity-description-input {
    field-sizing: content;
    min-height: calc(2lh + var(--ui-control-padding-y) * 2 + 2px);
    max-height: calc(6lh + var(--ui-control-padding-y) * 2 + 2px);
    resize: vertical;
  }
}
.object-description-input { overflow-y: hidden; resize: none; }
</style>
