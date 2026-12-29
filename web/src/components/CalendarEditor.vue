<template>
  <section class="stack calendar-editor">
    <AppLoading v-if="loading || busy" :text="busy ? copy.saving : copy.loading" /><p v-if="notice" ref="noticeLine" class="notice-line" role="alert">{{ notice }}</p><button v-if="failed" class="btn btn-secondary" @click="load">{{ copy.retry }}</button>
    <p v-if="readOnly" class="notice-line" role="status">{{ copy.participantSettingsReadOnly }}</p>
    <div v-if="loading || failed || readOnly" class="card-actions"><button type="button" class="btn btn-secondary" :disabled="busy" @click="emit('cancel')">{{ copy.cancel }}</button></div>
    <form v-if="!loading && !failed && !readOnly" class="card stack" @submit.prevent="save">
      <h2 class="section-title">{{ sourceKind ? copy.participants : (draft.id ? copy.edit : copy.create) }}</h2>
      <p v-if="sourceKind" class="muted">{{ copy.participationOnly }}</p>
      <template v-if="!sourceKind">
        <label class="field"><span class="field-label">{{ copy.name }}</span><input v-model="draft.title" class="field-input" :disabled="blocked" required /></label>
        <label class="field"><span class="field-label">{{ copy.location }}</span><input v-model="draft.location" class="field-input" :disabled="blocked" /></label>
        <label class="field"><span class="field-label">{{ copy.description }}</span><textarea v-model="draft.description" class="field-input field-textarea" rows="3" :disabled="blocked"></textarea></label>
        <label v-if="draft.id" class="field"><span class="field-label">{{ copy.scope }}</span><select :value="draft.scope" class="field-input" :disabled="blocked" @change="scopeChanged($event.target.value)"><option v-for="scope in ['instance','following','series']" :key="scope" :value="scope">{{ copy[scope] }}</option></select></label>
        <label class="row"><input v-model="draft.allDay" type="checkbox" :disabled="blocked" @change="allDayChanged" />{{ copy.allDay }}</label>
        <p v-if="draft.allDay" class="muted">{{ copy.endExclusive }}</p>
        <div class="form-grid"><label v-for="field in ['startDate','endDate']" :key="field" class="field"><span class="field-label">{{ copy[field] }}</span><input :value="draft[field]" @input="dateChanged(field,$event.target.value)" type="date" class="field-input" :disabled="blocked" required /></label></div>
        <div v-if="!draft.allDay" class="form-grid"><label v-for="field in ['startTime','endTime']" :key="field" class="field"><span class="field-label">{{ copy[field] }}</span><input v-model="draft[field]" type="time" class="field-input" :disabled="blocked" required /></label></div>
        <label class="field"><span class="field-label">{{ copy.recurrence }}</span><select v-model="draft.recurrence.frequency" class="field-input" :disabled="blocked || (draft.id && draft.scope!=='series')"><option v-for="frequency in frequencies" :key="frequency" :value="frequency">{{ copy[frequency] }}</option></select></label>
        <template v-if="draft.recurrence.frequency!=='none'">
          <label class="field"><span class="field-label">{{ copy.interval }}</span><input v-model.number="draft.recurrence.interval" type="number" min="1" max="99" class="field-input" :disabled="blocked || (draft.id && draft.scope!=='series')" /></label>
          <div v-if="draft.recurrence.frequency==='weekly'" class="calendar-weekdays"><label v-for="(weekday,index) in copy.weekdays" :key="weekday" class="selection-option-card compact-choice"><input v-model="draft.recurrence.weekdays" type="checkbox" :value="index+1" :disabled="blocked || (draft.id && draft.scope!=='series')" />{{ weekday }}</label></div>
          <select v-model="endMode" class="field-input" :aria-label="copy.repeatEnd" :disabled="blocked || (draft.id && draft.scope!=='series')"><option value="none">{{ copy.unlimited }}</option><option value="until">{{ copy.byDate }}</option><option value="count">{{ copy.byCount }}</option></select>
          <label v-if="endMode==='until'" class="field"><span class="field-label">{{ copy.until }}</span><input v-model="draft.recurrence.until" type="date" :min="draft.startDate" class="field-input" :disabled="blocked || (draft.id && draft.scope!=='series')" required /></label>
          <label v-if="endMode==='count'" class="field"><span class="field-label">{{ copy.count }}</span><input v-model.number="draft.recurrence.count" type="number" min="1" max="1000" class="field-input" :disabled="blocked || (draft.id && draft.scope!=='series')" required /></label>
        </template>
        <label class="field"><span class="field-label">{{ copy.reminders }}</span><select v-model.number="reminder" class="field-input" :aria-label="copy.reminders" :disabled="blocked"><option v-for="option in reminderOptions" :key="option.value" :value="option.value">{{ copy[option.label] }}</option></select></label>
        <select v-model="draft.visibility" class="field-input" :aria-label="copy.participants" :disabled="blocked || Boolean(draft.id)"><option value="private">{{ copy.private }}</option><option value="organization">{{ copy.organization }}</option></select>
      </template>
      <template v-if="sourceKind || draft.visibility==='organization'"><h3 v-if="!sourceKind" class="section-title">{{ copy.participantSources }}</h3><CalendarConditions v-model="draft.targets" :metadata="metadata" participants :disabled="blocked || (draft.id && draft.scope!=='series')" /></template>
      <div class="card-actions"><button type="button" class="btn btn-secondary" :disabled="busy" @click="emit('cancel')">{{ copy.cancel }}</button><button class="btn btn-primary" :disabled="blocked">{{ copy.save }}</button></div>
    </form>
  </section>
</template>
<script setup>
import {computed,nextTick,onBeforeUnmount,ref,watch} from 'vue';

import CalendarConditions from '@/components/CalendarConditions.vue';
import copy from '@/locales/zh-CN/shared/calendar.js';
import relations from '@/locales/zh-CN/shared/identityNatureRelations.js';
import view from '@/shared/calendarView.js';
import {callApi,requireSuccess,errorText} from '@/runtime/api.js';
import {session} from '@/runtime/session.js';
import {formatAbsoluteDate} from '@/runtime/dateTime.js';
import {confirmAction} from '@/runtime/notify.js';
const props=defineProps({options:{type:Object,default:()=>({})}});
const emit=defineEmits(['cancel','saved']);
const options=props.options,sourceKind=String(options.sourceKind || ''),sourceId=String(options.sourceId || '');
const draft=ref(view.blank(String(options.date || formatAbsoluteDate(new Date())))),metadata=ref({people:[],departments:[],identities:[],workGroups:[],timezoneOffset:480});
const loading=ref(true),busy=ref(false),failed=ref(false),readOnly=ref(false),notice=ref(''),saved=ref(false),endMode=ref('none'),reminder=ref(15);
const blocked=computed(()=>loading.value||busy.value||failed.value||readOnly.value||saved.value);
const noticeLine=ref(null);
async function showIssue(message){
  notice.value=message;
  await nextTick();
  noticeLine.value?.scrollIntoView({block:'center'});
}
const frequencies=['none','daily','weekly','monthly','yearly'];
const reminderOptions=[{value:-1,label:'reminderNone'},{value:0,label:'reminderStart'},{value:5,label:'reminderFive'},{value:15,label:'reminderFifteen'},{value:30,label:'reminderThirty'},{value:60,label:'reminderHour'},{value:1440,label:'reminderDay'}];
let autoEndDate = false;
let generation=0,disposed=false,lastPayload='',requestId='',legacyNatureEdit=false,scopeDrafts=null;
async function load(){const own=++generation;scopeDrafts=null;autoEndDate=false;draft.value=view.blank(String(options.date || formatAbsoluteDate(new Date())));endMode.value='none';reminder.value=15;saved.value=false;loading.value=true;failed.value=false;readOnly.value=false;notice.value='';try{const config=requireSuccess(await callApi(sourceKind ? 'getCalendarParticipants' : 'getCalendarConfiguration',sourceKind ? {sourceKind,sourceId,edit:true} : {}));if(own!==generation||disposed)return;metadata.value=config;
  if(sourceKind){readOnly.value=config.canEdit!==true;if(readOnly.value){draft.value.targets=[];return;}draft.value.targets=config.targets || [{type:'self'}];draft.value.version=config.version;}
  else if(options.id){const date=String(options.date);const result=requireSuccess(await callApi('getCalendar',{...view.period(date,'week',config.timezoneOffset),managed:true,detailId:options.id,occurrenceDate:date}));if(own!==generation||disposed)return;const item=result.items.find(item=>item.id===options.id&&item.occurrenceDate===date);if(!item?.canUpdate)throw new Error(copy.unavailable);scopeDrafts=view.createScopeDrafts(item,config.timezoneOffset);draft.value=JSON.parse(JSON.stringify(scopeDrafts.occurrence.draft));endMode.value=scopeDrafts.occurrence.ui.endMode;reminder.value=scopeDrafts.occurrence.ui.reminder;}
legacyNatureEdit=(draft.value.targets||[]).some(clause=>clause.type==='scope'&&clause.natureIds==null&&!clause.sameNature);
}catch(error){if(own===generation){failed.value=true;notice.value=errorText(error,copy.operationFailed);}}finally{if(own===generation)loading.value=false;}}
function dateChanged(field, value) {
  if (blocked.value) return;
  const event = draft.value;
  event[field] = value;
  if (field === 'endDate') autoEndDate = false;
  if (field === 'startDate' && value && autoEndDate) event.endDate = view.addDays(value, 1);
}
function allDayChanged() {
  const event = draft.value;
  if (event.allDay) {
    autoEndDate = Boolean(event.startDate && event.endDate && event.endDate <= event.startDate);
    if (autoEndDate) event.endDate = view.addDays(event.startDate, 1);
  } else if (autoEndDate) {
    event.endDate = event.startDate;
    autoEndDate = false;
  }
}
function scopeChanged(nextScope){if(blocked.value||!scopeDrafts)return;const next=view.switchScopeDraft(scopeDrafts,draft.value,nextScope,{endMode:endMode.value,reminder:reminder.value,autoEndDate});scopeDrafts=next.drafts;autoEndDate=Boolean(next.ui.autoEndDate);draft.value=next.draft;endMode.value=next.ui.endMode;reminder.value=next.ui.reminder;notice.value='';}
async function save(){
  if(blocked.value)return;
  if(!sourceKind && endMode.value==='until' && view.noMatchingWeekday(draft.value)){
    return showIssue(copy.noMatchingWeekday);
  }
  if((sourceKind||draft.value.visibility==='organization')&&(draft.value.targets||[]).some(clause=>clause.type==='scope'&&!clause.sameNature&&!(clause.natureIds||[]).length))return showIssue(relations.selectNatureRequired);
  const source=draft.value;
  if(legacyNatureEdit&&(sourceKind||source.visibility==='organization')){const clauses=(source.targets||[]).filter(clause=>clause.type==='scope');const labels=(metadata.value.natures||[]).filter(item=>clauses.some(clause=>(clause.natureIds||[]).includes(item.id))).map(item=>item.name);if(clauses.some(clause=>clause.sameNature))labels.push(relations.calendarSameNatureSummary);if(!await confirmAction({title:relations.legacyScopeChangeTitle,body:relations.legacyScopeChangeHelp(labels),confirmText:relations.confirmScopeChange,cancelText:copy.cancel})||draft.value!==source)return;}
  busy.value=true;notice.value='';const own=generation;try{const body=JSON.parse(JSON.stringify(source));if(sourceKind){body.sourceKind=sourceKind;body.sourceId=sourceId;}else{body.reminders=reminder.value<0 ? [] : [reminder.value];if(endMode.value!=='until')delete body.recurrence.until;if(endMode.value!=='count')delete body.recurrence.count;if(body.recurrence.frequency!=='weekly')body.recurrence.weekdays=[];}
  if(!sourceKind&&!body.id){const payload=JSON.stringify(body);if(payload!==lastPayload){lastPayload=payload;requestId=crypto.randomUUID();}body.clientRequestId=requestId;}
  requireSuccess(await callApi(sourceKind ? 'saveCalendarParticipants' : 'saveCalendarEvent',body));if(own!==generation||disposed)return;saved.value=true;busy.value=false;emit('saved');
}catch(error){if(own===generation)return showIssue(errorText(error,copy.operationFailed));}finally{busy.value=false;}}
watch(()=>session.context,()=>{generation++;draft.value=view.blank(String(options.date || formatAbsoluteDate(new Date())));load();},{immediate:true});

onBeforeUnmount(()=>{disposed=true;generation++;});
</script>

<style scoped>
.field-textarea { resize: vertical; }
.calendar-weekdays {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--ui-inline-gap);
}
.calendar-weekdays .compact-choice {
  position: relative;
  min-width: 0;
  min-height: var(--ui-control-height);
  padding: var(--ui-compact-padding-y);
  justify-content: center;
  align-items: center;
  text-align: center;
}
.calendar-weekdays input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer; }
.calendar-weekdays .compact-choice:has(input:disabled) { cursor: default; opacity: 0.65; }
@media (min-width: 520px) {
  .calendar-weekdays { grid-template-columns: repeat(7, minmax(0, 1fr)); }
}
</style>
