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
      <label class="field"><span class="field-label">{{ ui.copy_cbdd390194 }}</span><textarea v-model="form.description" class="field-input" :placeholder="ui.copy_220954fc7a" :disabled="blocked" /></label>
      <div class="activity-dates">
        <label class="field"><span class="field-label">{{ ui.copy_296051824f }}</span><input v-model="form.startDate" class="field-input" type="date" :disabled="blocked" /></label>
        <label class="field"><span class="field-label">{{ ui.copy_932ce40cfb }}</span><input v-model="form.endDate" class="field-input" type="date" :disabled="blocked" /></label>
      </div>
      <div v-if="form.targetKind !== 'object'" class="field"><span class="field-label">{{ ui.copy_dbeac75f6f }}</span><span class="chip chip-blue">{{ ui.copy_9fc4793280 }}</span><ScoringGuidance>{{ ui.copy_9c8b8eb1de }}</ScoringGuidance></div>
      <label class="field"><span class="field-label">{{ extension.targetKind }}</span><select v-model="form.targetKind" class="field-input" :disabled="blocked"><option value="person">{{ extension.person }}</option><option value="object">{{ extension.object }}</option></select></label>
      <section v-if="form.targetKind === 'object'" class="stack">
        <strong>{{ extension.targets }}</strong>
        <button type="button" class="btn btn-secondary" :disabled="blocked || sourcesLoading" @click="loadSourceTypes">{{ extension.chooseSystemObjects }}</button>
        <label v-if="sourceTypes.length" class="field"><span class="field-label">{{ extension.chooseSourceType }}</span><select class="field-input" :value="sourceType" :disabled="blocked || sourcesLoading" @change="loadSourceObjects($event.target.value)"><option value="">{{ extension.chooseSourceType }}</option><option v-for="type in sourceTypes" :key="type" :value="type">{{ extension.sourceTypes[type] }}</option></select></label><ScoringGuidance>{{ extension.objectDraftHelp }}</ScoringGuidance>
        <article v-for="(object,index) in form.objects" :key="object.id || index" class="list-row stack activity-row activity-object-card">
          <div class="stack-tight"><strong class="list-row-title">{{ object.name || extension.objectNameRequired }}</strong><div v-if="object.groupName" class="row row-wrap"><span class="chip chip-blue">{{ object.groupName }}</span></div></div>
          <div v-if="expandedObjectIndexes.includes(index)" class="stack activity-object-fields">
          <label class="field"><span class="field-label">{{ extension.objectName }}</span><input v-model="object.name" class="field-input" :disabled="blocked || (object.sourceType && object.sourceType !== 'custom')" /></label>
          <label class="field"><span class="field-label">{{ extension.objectGroupOptional }}</span><input v-model="object.groupName" class="field-input" :disabled="blocked" /></label>
          <ScoringGuidance>{{ extension.objectGroupHelp }}</ScoringGuidance>
          <label class="field"><span class="field-label">{{ extension.objectDescription }}</span><textarea v-model="object.description" v-object-description class="field-input object-description-input" :disabled="blocked" /></label>
          </div>
          <div class="card-actions"><button type="button" class="btn-quiet" :disabled="blocked" :aria-expanded="expandedObjectIndexes.includes(index)" @click="toggleObjectEditor(index)">{{ expandedObjectIndexes.includes(index) ? ui.copy_5fd0089e2a : ui.copy_e040ae3016 }}</button><button type="button" class="btn-quiet btn-quiet-danger" :disabled="blocked" @click="removeObject(index)">{{ extension.deleteObject }}</button></div>
        </article>
        <button type="button" class="btn btn-secondary" :disabled="blocked" @click="addObject">{{ extension.createObject }}</button>
      </section>
      <label class="field"><span class="field-label">{{ extension.visibility }}</span><select class="field-input" :value="form.visibility?.mode || 'all'" :disabled="blocked" @change="setVisibility($event.target.value)"><option value="all">{{ extension.visibilityAll }}</option><option value="specified">{{ extension.visibilityRestricted }}</option></select></label>
      <ScoringGuidance :rows="visibilityGuidance" />
      <div v-if="form.visibility?.mode === 'specified'" class="stack">
        <ScoringGuidance>{{ extension.visibilityGroups.unionHelp }}</ScoringGuidance>
        <AppLoading v-if="candidatesLoading" />
        <div v-if="candidateNotice" class="stack-tight" role="alert"><ScoringGuidance warning>{{ candidateNotice }}</ScoringGuidance><button type="button" class="btn-quiet" :disabled="blocked" @click="loadVisibilityCandidates()">{{ personnel.dictionaryRetry }}</button></div>
        <ScoringVisibilityGroups :groups="form.visibility.conditionGroups || []" :dictionaries="visibilityDictionaries" :disabled="blocked || !!candidateNotice" @update:groups="setConditionGroups" />
        <section class="list-row stack activity-row">
          <strong class="section-title">{{ extension.visibilityAssignments }}</strong>
          <ReadonlyPersonTable :people="visiblePeople" :empty-text="extension.visibilityGroups.noAssignments" />
          <div class="card-actions"><button type="button" class="btn-quiet" :disabled="blocked" @click="openVisibility">{{ extension.visibilityGroups.chooseAssignments }}</button></div>
        </section>
        <ScoringGuidance v-if="!form.visibility.assignmentIds.length && !form.visibility.conditionGroups?.length" warning>{{ extension.visibilityGroups.nobodyHelp }}</ScoringGuidance>
      </div>
      <div class="switch-row"><div class="stack-tight"><span class="field-label">{{ extension.location.title }}</span><span class="muted">{{ extension.location.help }}</span></div><UiSwitch :checked="!!form.locationPolicy?.enabled" :disabled="blocked" :label="extension.location.enabled" @change="setLocationEnabled($event.target.checked)" /></div>
      <div v-if="form.locationPolicy?.enabled" class="stack">
        <ScoringGuidance>{{ extension.location.centerHelp }}</ScoringGuidance>
        <section class="list-row stack activity-row activity-location">
          <strong class="section-title">{{ extension.location.place }}</strong>
          <dl v-if="hasLocation && locationDisplay.primary" class="activity-location-fields"><dt>{{ locationDisplay.label }}</dt><dd>{{ locationDisplay.primary }}</dd><template v-if="locationDisplay.secondary"><dt>{{ extension.location.placeAddress }}</dt><dd>{{ locationDisplay.secondary }}</dd></template></dl>
          <p v-if="!hasLocation" class="empty-state">{{ extension.location.notSelected }}</p>
          <div v-if="hasLocation && !locationDisplay.primary" class="stack-tight"><div class="row row-wrap"><span class="chip chip-blue">{{ extension.location.unnamedPlace }}</span></div><ScoringGuidance>{{ extension.location.legacyPlaceHelp }}</ScoringGuidance></div>
          <ScoringGuidance>{{ extension.location.browserHelp }}</ScoringGuidance>
          <div class="card-actions"><button type="button" class="btn-quiet" :disabled="blocked" @click="locate">{{ locating ? extension.location.locating : extension.location.useCurrent }}</button></div>
        </section>
        <label class="field"><span class="field-label">{{ extension.location.radius }}</span><input v-model.number="form.locationPolicy.radiusMeters" class="field-input" type="number" min="50" max="10000" :disabled="blocked" /></label>
      </div>
      <p v-if="actionNotice" class="notice-line" role="alert">{{ actionNotice }}</p>
      <div class="activity-actions">
        <button class="btn btn-primary" type="submit" :disabled="blocked"><AppLoading v-if="busy" compact />{{ ui.copy_189d8358eb }}</button>
        <button class="btn btn-secondary" type="button" :disabled="blocked" @click="reset">{{ ui.copy_336944985b }}</button>
      </div>
    </form>
    <ScoringObjectPicker v-if="sourcePicker" :title="extension.chooseSystemObjects" :options="sourceObjects" :value="[]" :busy="sourcesLoading" @cancel="sourcePicker=false" @confirm="addSystemObjects" />
    <PersonnelPicker v-if="visibilityPicker" :title="extension.visibility" :options="candidates" :value="visiblePeople" :busy="busy" @cancel="visibilityPicker=false" @confirm="confirmVisibility" />
    <section class="card stack">
      <span class="section-title">{{ ui.copy_01e16cdd90 }}</span>
      <p v-if="loading && !rows.length" class="empty-state"><AppLoading :text="copy.common.loading" /></p>
      <div v-else class="list">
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
import UiSwitch from './UiSwitch.vue';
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
const visibilityGuidance = ['activity', 'scoring', 'results'].map(key => ({ label: extension.visibilityRules[key], value: extension.visibilityRules[key + 'Value'] }));
const sourcesLoading=ref(false),sourcePicker=ref(false),sourceTypes=ref([]),sourceType=ref(''),sourceObjects=ref([]);
async function loadSourceTypes(){if(blocked.value||sourcesLoading.value)return;const expected=scope(),id=form.value.id;sourcesLoading.value=true;try{const result=requireSuccess(await callApi('getScoreObjectCandidates',{activityId:id || undefined}));if(disposed||expected!==scope()||id!==form.value.id)return;sourceTypes.value=result.types || [];if(!sourceTypes.value.length)actionNotice.value=extension.noSourceTypes;}catch(error){if(!disposed&&expected===scope())actionNotice.value=errorText(error,extension.sourceLoadFailed);}finally{if(!disposed&&expected===scope())sourcesLoading.value=false;}}
async function loadSourceObjects(type){if(blocked.value||sourcesLoading.value||!type)return;const expected=scope(),id=form.value.id;sourcesLoading.value=true;sourceType.value=type;try{let after='',rows=[];do{const result=requireSuccess(await callApi('getScoreObjectCandidates',{activityId:id||undefined,sourceType:type,after}));if(disposed||expected!==scope()||id!==form.value.id)return;rows.push(...(result.items||[]));if(result.hasMore&&(!result.nextAfter||result.nextAfter===after))throw new Error();after=result.hasMore?result.nextAfter:'';}while(after);sourceObjects.value=rows.map(row=>({...row,id:row.sourceId}));sourcePicker.value=true;}catch(error){if(!disposed&&expected===scope())actionNotice.value=errorText(error,extension.sourceLoadFailed);}finally{if(!disposed&&expected===scope())sourcesLoading.value=false;}}
function addSystemObjects(ids){if(blocked.value)return;const existing=form.value.objects||[];form.value.objects=existing.concat(sourceObjects.value.filter(row=>ids.includes(row.id)&&!existing.some(old=>old.sourceType===row.sourceType&&old.sourceId===row.sourceId)).map(({sourceType,sourceId,name})=>({sourceType,sourceId,name,description:'',groupName:''})));sourcePicker.value=false;}
const locating = ref(false);
const candidates = ref([]);
const candidatesLoading = ref(false);
const visibilityPicker = ref(false);
const visibilityDictionaries = ref({});
const candidateNotice = ref('');
const hasLocation = computed(() => validCoordinates(form.value.locationPolicy));
const locationDisplay = computed(() => {
  const name = String(form.value.locationPolicy?.name || '').trim();
  const address = String(form.value.locationPolicy?.address || '').trim();
  return { label: name ? extension.location.placeName : extension.location.placeAddress, primary: name || address, secondary: name && address && name !== address ? address : '' };
});
function validCoordinates(point) { return point && point.latitude !== null && point.longitude !== null && point.latitude !== '' && point.longitude !== '' && Number.isFinite(Number(point.latitude)) && Number.isFinite(Number(point.longitude)) && Math.abs(Number(point.latitude)) <= 90 && Math.abs(Number(point.longitude)) <= 180; }
const visiblePeople = computed(() => (form.value.visibility?.assignmentIds || []).map(id => {
  const person = candidates.value.find(row => row.assignmentId === id);
  return person ? { ...person, positions: [{ identityCategory:person.identityCategory || person.identity, department:person.department, workGroup:person.workGroup }] } : { assignmentId:id, name:extension.unavailableAssignment };
}));
function setLocationEnabled(enabled) { if(!blocked.value) form.value.locationPolicy={latitude:null,longitude:null,radiusMeters:200,...form.value.locationPolicy,enabled}; }
async function locate() {
  if(blocked.value)return;
  if(!navigator.geolocation){actionNotice.value=extension.location.setupUnsupported;return;}
  const expected=scope(),id=form.value.id;locating.value=true;
  try {
    const result=await new Promise((resolve,reject)=>navigator.geolocation.getCurrentPosition(resolve,reject,{enableHighAccuracy:true,maximumAge:0,timeout:15000}));
    if(disposed || expected!==scope() || id!==form.value.id)return;
    if (!validCoordinates(result.coords)) { actionNotice.value=extension.location.placeInvalid; return; }
    Object.assign(form.value.locationPolicy,{latitude:result.coords.latitude,longitude:result.coords.longitude,coordinateType:'wgs84',name:'',address:''});
    actionNotice.value='';
  }
  catch(error){if(!disposed && expected===scope())actionNotice.value=error.code===1?extension.location.setupPermissionDenied:error.code===3?extension.location.setupTimedOut:extension.location.setupUnavailable;}
  finally{if(!disposed && expected===scope())locating.value=false;}
}
function setVisibility(mode) {
  if (blocked.value) return;
  form.value.visibility = { ...form.value.visibility, mode, assignmentIds: form.value.visibility?.assignmentIds || [], conditionGroups: form.value.visibility?.conditionGroups || [] };
  if (mode === 'specified') loadVisibilityCandidates();
}
function setConditionGroups(groups) { if (!blocked.value) form.value.visibility={...form.value.visibility,conditionGroups:groups}; }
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
  try { const result=requireSuccess(await callApi('getScoreActivityCandidates',{activityId:id || undefined})); if(disposed || expected!==scope() || id!==form.value.id)return; candidates.value=(result.assignments || []).concat((form.value.visibility?.assignmentIds || []).filter(id=>!(result.assignments || []).some(row=>row.assignmentId===id)).map(id=>({assignmentId:id,name:extension.unavailableAssignment})));visibilityDictionaries.value=result.dictionaries || {};candidateNotice.value='';visibilityPicker.value=openPicker; }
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
const blocked = computed(() => props.disabled || loading.value || busy.value || locating.value || sourcesLoading.value || candidatesLoading.value || !!loadNotice.value);
let generation = 0;
let disposed = false;
const scope = () => [session.context?.organizationId, session.context?.contextId].join('|');
function reset() {
  expandedObjectIndexes.value=[];
  Object.assign(form.value, { id: '', name: '', description: '', startDate: '', endDate: '', targetKind:'person', objects:[], visibility:{mode:'all',assignmentIds:[],conditionGroups:[]},locationPolicy:{enabled:false,latitude:null,longitude:null,radiusMeters:200} });
  candidateNotice.value='';visibilityDictionaries.value={};
  actionNotice.value = '';candidates.value=[];sourceTypes.value=[];sourceObjects.value=[];sourcePicker.value=false;visibilityPicker.value=false;
}
async function edit(row) {
  if (blocked.value || !canUpdateRecord.value) return;
  const expected = scope();
  expandedObjectIndexes.value=[];
  Object.assign(form.value, { id: row.id, name: row.name, description: row.description || '', startDate: row.startDate || '', endDate: row.endDate || '', targetKind:row.targetKind || 'person', objects:JSON.parse(JSON.stringify(row.objects || [])), locationPolicy:JSON.parse(JSON.stringify(row.locationPolicy || {enabled:false,latitude:null,longitude:null,radiusMeters:200})), visibility:JSON.parse(JSON.stringify(row.visibility || {mode:'all',assignmentIds:[]})) });
  actionNotice.value = '';
  candidateNotice.value='';visibilityDictionaries.value={};
  candidates.value = [];
  await nextTick(); editor.value?.scrollIntoView({ block: 'start' });
  if (disposed || expected !== scope() || form.value.id !== row.id) return;
  if (form.value.visibility?.mode === 'specified') await loadVisibilityCandidates();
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
  if (form.value.locationPolicy?.enabled && (!hasLocation.value || !Number.isFinite(Number(form.value.locationPolicy.radiusMeters)) || Number(form.value.locationPolicy.radiusMeters)<50 || Number(form.value.locationPolicy.radiusMeters)>10000)) { actionNotice.value=extension.location.invalidSettings; return; }
  const { id, description, startDate, endDate } = form.value;
  const payload = { id, name: form.value.name.trim(), description, startDate, endDate, targetKind:form.value.targetKind || 'person', objects:form.value.objects || [], visibility,locationPolicy:form.value.locationPolicy || {enabled:false} };
  const expected = scope();
  busy.value = true; actionNotice.value = '';
  try {
    requireSuccess(await callApi('saveScoreActivity', payload));
    if (disposed || expected !== scope()) return;
    props.state.resetAfterRead = true;
    await load();
    if (!disposed && expected === scope()) showToast(messages.copy_111cdb08d2);
  } catch (error) { if (!disposed && expected === scope()) actionNotice.value = errorText(error, messages.copy_215e3c57da); }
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
    if (current()) showToast(result.message || (action === 'delete' ? messages.copy_2e234dd2db : messages.copy_2220286f1c));
  } catch (error) { if (current()) actionNotice.value = errorText(error, messages.copy_0531ed9e78); }
  finally { if (current()) busy.value = false; }
}
watch(() => busy.value || locating.value || visibilityPicker.value || sourcesLoading.value || sourcePicker.value, value => emit('busy', value), { flush: 'sync' });
watch(scope, () => {expandedObjectIndexes.value=[];candidates.value=[];visibilityDictionaries.value={};candidateNotice.value='';sourceTypes.value=[];sourceObjects.value=[];sourcePicker.value=false;visibilityPicker.value=false;load();}, { immediate: true });
onBeforeUnmount(() => { disposed = true; generation++; emit('busy', false); });
</script>

<style scoped>
.activity-dates, .activity-actions { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--ui-inline-gap); }
.activity-dates .field-input { width: 100%; min-width: 0; }
.activity-row { flex-direction: column; align-items: stretch; }
.activity-list-description { color: var(--ui-text-muted); font-size: var(--ui-type-body); line-height: var(--ui-leading-body); white-space: pre-wrap; overflow-wrap: anywhere; }
.activity-date-facts { display: grid; grid-template-columns: minmax(0,1fr) minmax(0,3fr); gap: var(--ui-label-gap) var(--ui-inline-gap); margin: 0; padding: var(--ui-control-padding-y) var(--ui-control-padding-x); border: var(--ui-field-border); border-radius: var(--ui-field-radius); background: var(--ui-field-bg); font-size: var(--ui-type-body); line-height: var(--ui-leading-body); }
.activity-date-facts dt { color: var(--ui-text-muted); }
.activity-date-facts dd { min-width: 0; margin: 0; color: var(--ui-text-body); overflow-wrap: anywhere; }
.field > .chip { align-self: flex-start; justify-self: start; }
form { scroll-margin-top: var(--ui-navbar-height); }
.activity-location-fields { display: grid; grid-template-columns: minmax(0,1fr) minmax(0,3fr); gap: var(--ui-inline-gap); margin: 0; }
.activity-location-fields dt { color: var(--ui-blue-800); font-weight: 600; }
.activity-location-fields dd { margin: 0; min-width: 0; overflow-wrap: anywhere; }
.switch-row { display: flex; align-items: center; justify-content: space-between; gap: var(--ui-inline-gap); }
.switch-row > .stack-tight { min-width: 0; }
.object-description-input { overflow-y: hidden; resize: none; }
</style>
