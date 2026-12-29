<template>
  <section class="stack">
    <div class="card stack">
      <div class="panel-head"><h2 class="section-title">{{ copy.ruleManage }}</h2><button v-if="canCreate" class="btn btn-primary" :disabled="busy || loading || !!notice" @click="edit()">{{ copy.createRule }}</button></div>
      <AppLoading v-if="loading || busy" :text="busy ? copy.saving : copy.loading" /><p v-if="notice" class="notice-line" role="alert">{{ notice }}</p>
      <button v-if="notice" class="btn btn-secondary" :disabled="busy" @click="load">{{ copy.retry }}</button>
      <article v-for="rule in metadata.rules" :key="rule.id" class="list-row stack">
        <label class="row"><input v-if="rule.canDelete !== false" v-model="selected" type="checkbox" :value="rule.id" :disabled="busy" /><strong>{{ rule.name }}</strong><span class="chip chip-sky">{{ rule.enabled ? copy.enabled : copy.disabled }}</span></label>
        <div v-if="canCreate || rule.canUpdate !== false" class="card-actions"><button v-if="rule.canUpdate !== false" class="btn-quiet" :disabled="busy" @click="edit(rule)">{{ copy.editAudienceGroup }}</button><button v-if="canCreate" class="btn-quiet" :disabled="busy" @click="edit(rule,true)">{{ copy.duplicate }}</button><button v-if="rule.canUpdate !== false" class="btn-quiet" :disabled="busy" @click="batch(rule.enabled ? 'disable' : 'enable',[rule])">{{ rule.enabled ? copy.disabled : copy.enabled }}</button></div>
      </article>
      <p v-if="!loading && !notice && !metadata.rules?.length" class="empty-state">{{ copy.rulesEmpty }}</p>
      <div v-if="selected.length" class="row row-wrap">
        <span class="muted">{{ controls.selectedItems(selected.length) }}</span>
        <button type="button" class="btn btn-danger" :disabled="busy" @click="deletion=metadata.rules.filter(rule=>selected.includes(rule.id))">{{ copy.delete }}</button>
      </div>
    </div>
    <form v-if="draft && !loading && !loadFailed" ref="editor" class="card stack ui-page-anchor" @submit.prevent="save">
      <label class="field"><span class="field-label">{{ copy.ruleName }}</span><input v-model="draft.name" class="field-input" :disabled="busy" /></label>
      <h3 class="section-title">{{ copy.audience }}</h3><CalendarConditions v-model="draft.audience" :metadata="metadata" audience :disabled="busy" />
      <h3 class="section-title">{{ copy.targets }}</h3><CalendarConditions v-model="draft.targets" :metadata="metadata" :disabled="busy" />
      <h3 class="section-title">{{ copy.actions }}</h3><label v-for="action in ['assign','update','cancel']" :key="action" class="row"><input v-model="draft.actions" type="checkbox" :value="action" :disabled="busy" />{{ action==='cancel' ? copy.cancelAction : copy[action] }}</label>
      <label class="row"><input v-model="draft.enabled" type="checkbox" :disabled="busy" />{{ copy.enabled }}</label>
      <div class="card-actions"><button type="button" class="btn btn-secondary" :disabled="busy" @click="draft=null">{{ copy.cancel }}</button><button class="btn btn-primary" :disabled="busy || saved">{{ copy.save }}</button></div>
    </form>
    <GlassDialog v-if="deletion" :title="copy.delete" :busy="busy" @close="deletion=null"><p>{{ copy.deleteRuleConfirm }}</p><p v-for="rule in deletion" :key="rule.id">{{ rule.name }}</p><template #footer><button class="btn btn-secondary" :disabled="busy" @click="deletion=null">{{ copy.cancel }}</button><button class="btn btn-danger" :disabled="busy" @click="batch('delete',deletion)">{{ copy.delete }}</button></template></GlassDialog>
  </section>
</template>
<script setup>
import {computed,nextTick,onBeforeUnmount,ref,watch} from 'vue';
import CalendarConditions from './CalendarConditions.vue';
import GlassDialog from './GlassDialog.vue';
import copy from '@/locales/zh-CN/shared/calendar.js';
import controls from '@/locales/zh-CN/shared/controlLayout.js';
import relations from '@/locales/zh-CN/shared/identityNatureRelations.js';
import {callApi,requireSuccess,errorText} from '@/runtime/api.js';
import {session} from '@/runtime/session.js';
import {useCopiedConfigurationEditor} from '@/runtime/copiedConfigurationEditor.js';
import {confirmAction} from '@/runtime/notify.js';
const metadata=ref({rules:[],people:[],departments:[],identities:[],workGroups:[]}),selected=ref([]),draft=ref(null),deletion=ref(null),busy=ref(false),loading=ref(false),notice=ref(''),saved=ref(false);
const emit=defineEmits(['statechange']);
const loadFailed = ref(false);
watch([draft,busy,loadFailed],()=>emit('statechange',(Boolean(draft.value) && !loadFailed.value)||busy.value),{immediate:true});
const editor=ref(null);
const canCreate = computed(() => metadata.value.status === 'success' && metadata.value.canCreate !== false);
const ruleAllows = (id, action) => metadata.value.rules.some(rule => rule.id === id && rule[action] !== false);
const canSaveDraft = value => value.id ? ruleAllows(value.id, 'canUpdate') : canCreate.value;
let generation=0,disposed=false,legacyNatureEdit=false;
async function load() {
  const own = ++generation;
  loading.value = true;
  notice.value = '';
  deletion.value = null;
  selected.value = [];
  try {
    const result = requireSuccess(await callApi('getCalendarRules', {}));
    if (own !== generation || disposed) return;
    metadata.value = result;
    loadFailed.value = false;
    if (saved.value) {
      draft.value = null;
      saved.value = false;
    } else if (draft.value && !canSaveDraft(draft.value)) {
      draft.value = null;
      notice.value = copy.forbidden;
    }
  } catch (error) {
    if (own !== generation || disposed) return;
    metadata.value = { rules: [], people: [], departments: [], identities: [], workGroups: [] };
    loadFailed.value = true;
    notice.value = errorText(error, copy.operationFailed);
  } finally {
    if (own === generation) loading.value = false;
  }
}
async function edit(rule,duplicate) {
  if (busy.value || loading.value || (rule && !duplicate ? !ruleAllows(rule.id, 'canUpdate') : !canCreate.value)) return;
  draft.value=rule ? JSON.parse(JSON.stringify(rule)) : {name:'',enabled:true,audience:[{type:'people',personIds:[]}],targets:[{type:'self'}],actions:['assign']};legacyNatureEdit=['audience','targets'].some(key=>draft.value[key].some(clause=>clause.type==='scope'&&clause.natureIds==null&&!clause.sameNature));if(duplicate){delete draft.value.id;delete draft.value.version;}saved.value=false;await nextTick();editor.value?.scrollIntoView({block:'start'});
}
async function save() {
  if (busy.value || loading.value || saved.value || !draft.value || !canSaveDraft(draft.value)) return;
  if(['audience','targets'].some(key=>draft.value[key].some(clause=>clause.type==='scope'&&!(clause.natureIds||[]).length&&!clause.sameNature))){notice.value=relations.selectNatureRequired;return;}
  const source=draft.value;
  if(legacyNatureEdit){const clauses=source.audience.concat(source.targets).filter(clause=>clause.type==='scope');const labels=(metadata.value.natures||[]).filter(item=>clauses.some(clause=>(clause.natureIds||[]).includes(item.id))).map(item=>item.name);if(clauses.some(clause=>clause.sameNature))labels.push(relations.calendarSameNatureSummary);if(!await confirmAction({title:relations.legacyScopeChangeTitle,body:relations.legacyScopeChangeHelp(labels),confirmText:relations.confirmScopeChange,cancelText:copy.cancel})||draft.value!==source)return;}
  if (disposed || loading.value || loadFailed.value || !canSaveDraft(source)) return;
  busy.value=true;notice.value='';const own=generation;try{requireSuccess(await callApi('saveCalendarRule',source));if(own!==generation)return;saved.value=true;await load();}catch(error){if(own===generation)notice.value=errorText(error,copy.operationFailed);}finally{busy.value=false;}
}
async function batch(action,rules) {
  const capability = action === 'delete' ? 'canDelete' : 'canUpdate';
  if (busy.value || loading.value || !rules.length || !rules.every(rule => ruleAllows(rule.id, capability))) return;
  busy.value=true;notice.value='';const own=generation;try{requireSuccess(await callApi('batchCalendarRules',{action,rules:rules.map(rule=>({id:rule.id,version:rule.version}))}));if(own!==generation)return;deletion.value=null;await load();}catch(error){if(own===generation)notice.value=errorText(error,copy.operationFailed);}finally{busy.value=false;}
}
function visibility(){deletion.value=null;if(!document.hidden&&!busy.value)load();}
function contextChanged(){generation++;metadata.value={rules:[],people:[],departments:[],identities:[],workGroups:[]};draft.value=null;deletion.value=null;if(!document.hidden)load();}
document.addEventListener('visibilitychange',visibility);
useCopiedConfigurationEditor({kind:()=> 'calendar.rules',rows:computed(()=>metadata.value.rules),blocked:()=>busy.value||loading.value,
  ready:()=>!loading.value&&!loadFailed.value&&!notice.value,edit,notice});
watch(()=>session.context,contextChanged,{immediate:true});
onBeforeUnmount(()=>{disposed=true;generation++;document.removeEventListener('visibilitychange',visibility);});
</script>
