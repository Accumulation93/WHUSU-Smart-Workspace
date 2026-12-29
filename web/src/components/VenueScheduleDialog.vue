<template>
  <GlassDialog :title="venue.name" :busy="bookingBusy" @close="close">
    <div class="stack schedule-panel">
      <div class="schedule-nav">
        <button type="button" class="btn btn-secondary" :disabled="bookingBusy" @click="changeWeek(-7)">‹</button>
        <span>{{ ui.weekFrom(start) }}</span>
        <button type="button" class="btn btn-secondary" :disabled="bookingBusy" @click="changeWeek(7)">›</button>
      </div>
      <p v-if="notice" role="alert">{{ notice }}</p>
      <button v-if="notice" type="button" class="btn btn-secondary" @click="load">{{ copy.common.retry }}</button>
      <div v-if="loading" class="empty-state"><AppLoading :text="copy.common.loading" /></div>
      <div v-else-if="!notice" ref="scheduleScroll" class="schedule-scroll" @scroll.passive="measureDays">
        <div class="schedule-grid">
          <div class="schedule-hours"><div class="schedule-heading"><span>{{ ui.copy_4202a27ca6 }}</span></div><div v-for="hour in 24" :key="hour" class="schedule-hour">{{ toTime((hour - 1) * 60) }}</div></div>
          <div v-for="(day, index) in columns" :key="day.date">
            <div class="schedule-heading">{{ weekdays[index] }}<br />{{ day.date.slice(5) }}</div>
            <div class="schedule-day">
              <div v-for="(slot, slotIndex) in day.openSlots" :key="'open-' + slotIndex" class="schedule-block open" :style="position(slot)" />
              <button v-for="minute in day.targets" :key="'target-' + minute" type="button" class="schedule-target" :aria-label="day.date + ' ' + toTime(minute)" :style="position({ timeStart: toTime(minute), timeEnd: toTime(Math.min(1440, minute + 30)) })" @click="select(day, minute)" />
              <button v-for="(slot, slotIndex) in day.bookedSlots" :key="'booking-' + slotIndex" type="button" class="schedule-block event" :class="slot.status === 'pending' ? 'pending' : 'booked'" :style="position(slot)" @click="openBooking(slot)" :title="slot.title || ui.copy_8aa6e63e5e"><span>{{ slot.title || ui.copy_8aa6e63e5e }}</span></button>
              <button v-for="(slot, slotIndex) in day.activitySlots" :key="'activity-' + slotIndex" type="button" class="schedule-block event activity" :style="position(slot)" @click="activity = { ...slot, date: day.date }" :title="slot.ruleName || ui.copy_acd4c5c171"><span>{{ slot.ruleName || ui.copy_acd4c5c171 }}</span></button>
            </div>
          </div>
        </div>
      </div>
      <span v-if="moreDays" class="schedule-more-days" aria-hidden="true"></span>
    </div>
    <template #footer><div class="row row-wrap schedule-legend"><span class="chip chip-green">{{ ui.copy_eb3a2a30a8 }}</span><span class="chip chip-orange">{{ ui.copy_1c5bbf664c }}</span><span class="chip chip-sky">{{ ui.copy_310d71700e }}</span><span class="chip chip-blue">{{ ui.copy_49eedaa56d }}</span><span class="chip">{{ ui.copy_6a72419c84 }}</span></div></template>
  </GlassDialog>
  <GlassDialog v-if="detail" :title="ui.copy_40d594ac66" @close="detail = null"><VenueBookingDetail :booking="detail" /></GlassDialog>
  <GlassDialog v-if="occupied" compact :title="ui.copy_a1f843d887" @close="occupied = null"><p>{{ occupied.timeStart && occupied.timeEnd ? factsCopy.timeRange(occupied.timeStart, occupied.timeEnd) : factsCopy.timeRangeMissing }}</p><p>{{ ui.copy_c46b04a9c5 }}</p></GlassDialog>
  <GlassDialog v-if="activity" :title="ui.copy_c4df6642e3" @close="activity = null">
    <VenueActivityDetail :source-id="activity.ruleId" :occurrence-date="activity.date" :name="activity.activity?.name || activity.ruleName" :venue="venue.name" :occurrence="activityTimeRange()" :cycle="cycleLabel(activity.activity?.cycleType, activity.activity?.cycleValues)" :period="activityCycle(activity.activity)" :note="ui.copy_c1ce05d451" />
  </GlassDialog>
  <VenueAdminBookingDialog v-if="adminBooking" :venue="venue" :date="adminBooking.date" :initial-time="adminBooking.time" @close="adminBooking = null" @busy="bookingBusy = $event" @saved="bookingSaved" />
</template>
<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import GlassDialog from './GlassDialog.vue';
import VenueBookingDetail from './VenueBookingDetail.vue';
import VenueActivityDetail from './VenueActivityDetail.vue';
import VenueAdminBookingDialog from './VenueAdminBookingDialog.vue';
import adminTime from '@/shared/venueAdminTimeSelection.js';
import copy from '@/locales/zh-CN/index.js';
import ui from '@/locales/zh-CN/shared/generated/subpackages/venue/pages/venueBooking/venueBooking.js';
import factsCopy from '@/locales/zh-CN/shared/venueFacts.js';
import { callApi, errorText, requireSuccess } from '@/runtime/api.js';
import { formatTimeRange, formatListTime } from '@/runtime/dateTime.js';
import { session } from '@/runtime/session.js';
import { cycleLabel } from '@/runtime/venueRules.js';
import { canSubmitVenueBooking } from '@/runtime/venueBookingAccess.js';
import { addDays, weekStart, toMinute, toTime, startAllowed, scheduleInstant } from '@/runtime/venueTime.js';
const scheduleScroll = ref(null), moreDays = ref(false);
function measureDays() {
  const node = scheduleScroll.value;
  moreDays.value = Boolean(node && node.scrollWidth - node.clientWidth - node.scrollLeft > 1);
}
watch(scheduleScroll, (node, previous, cleanup) => {
  measureDays();
  if (!node) return;
  const observer = new ResizeObserver(measureDays);
  observer.observe(node);
  observer.observe(node.firstElementChild);
  cleanup(() => observer.disconnect());
}, { flush: 'post' });
const props = defineProps({ venue: { type: Object, required: true }, adminMode: Boolean, canBook: Boolean });
const emit = defineEmits(['close', 'book', 'busy', 'editing']);
const start = ref(weekStart(formatListTime(Date.now()).slice(0, 10)));
const days = ref([]), loading = ref(true), notice = ref(''), detail = ref(null), occupied = ref(null), activity = ref(null);
const adminBooking = ref(null), bookingBusy = ref(false);
const context = session.context?.contextId;
let generation = 0, disposed = false;
const weekdays = [ui.copy_92af9d9017, ui.copy_e3233a4b58, ui.copy_2f48862253, ui.copy_017e3df1a1, ui.copy_41a9548e60, ui.copy_f2c74088c9, ui.copy_a814b25100];
const columns = computed(() => Array.from({ length: 7 }, (_, index) => {
  const date = addDays(start.value, index);
  const day = days.value.find(item => item.date === date) || { date, openSlots: [], bookedSlots: [], activitySlots: [] };
  const targets = new Set();
  for (const slot of day.openSlots || []) for (let minute = toMinute(slot.timeStart); minute < toMinute(slot.timeEnd); minute += 30) {
    if (props.canBook && (props.adminMode ? adminTime.freeRanges(day).some(range => minute >= range[0] && minute < Math.min(range[1], 1439)) : startAllowed(day, date, minute, props.venue.bookingWindow))) targets.add(minute);
  }
  return { ...day, targets: [...targets] };
}));
function position(slot) { return { top: toMinute(slot.timeStart) / 14.4 + '%', height: Math.max(0, toMinute(slot.timeEnd) - toMinute(slot.timeStart)) / 14.4 + '%' }; }
function select(day, minute) {
  if (bookingBusy.value || loading.value || notice.value) return;
  if (props.adminMode) {
    if (props.canBook && adminTime.choose(day, toTime(minute), '', true)) adminBooking.value = { date: day.date, time: toTime(minute) };
    return;
  }
  if (!props.canBook || !canSubmitVenueBooking(session.context)) { notice.value = ui.noActiveAssignment; return; }
  if (!startAllowed(day, day.date, minute, props.venue.bookingWindow)) { notice.value = ui.copy_6491116806; return; }
  emit('book', { date: day.date, time: toTime(minute) });
}
function openBooking(slot) {
  if (slot.visibility !== 'details') { occupied.value = { timeStart: slot.timeStart, timeEnd: slot.timeEnd }; return; }
  detail.value = { ...slot, fullTimeStart: slot.timeStartInstant || scheduleInstant(slot.fullTimeStart),
    fullTimeEnd: slot.timeEndInstant || scheduleInstant(slot.fullTimeEnd) };
}
function activityTime(boundary) {
  const slot = activity.value;
  const value = slot?.activity?.['occurrence' + boundary] || slot?.['fullTime' + boundary] || (slot?.date + ' ' + slot?.['time' + boundary]);
  return scheduleInstant(value);
}
function activityTimeRange() {
  return formatTimeRange(activityTime('Start'), activityTime('End'), {
    startReviewStatus: activity.value?.activity?.occurrenceStartReviewStatus,
    endReviewStatus: activity.value?.activity?.occurrenceEndReviewStatus
  });
}
function activityCycle(value) {
  let meta = value?.cycleValues || {};
  if (typeof meta === 'string') { try { meta = JSON.parse(meta); } catch { meta = {}; } }
  const from = meta.periodStartDate || meta.startDate, to = meta.periodEndDate || meta.endDate;
  const startTime = meta.periodStartTime || meta.startTime, endTime = meta.periodEndTime || meta.endTime;
  const completeRange = from && to && startTime && endTime;
  if (value?.cycleType === 'datetime_range') return completeRange ? formatTimeRange(scheduleInstant(from + ' ' + startTime), scheduleInstant(to + ' ' + endTime)) : factsCopy.timeRangeMissing;
  if (value?.cycleType === 'repeat') return [completeRange ? factsCopy.originalScheduleRange(formatTimeRange(scheduleInstant(from + ' ' + startTime), scheduleInstant(to + ' ' + endTime))) : factsCopy.timeRangeMissing,
    Number(meta.repeatCount) > 0 ? ui.repeatedOccurrences(Number(meta.repeatCount)) : factsCopy.repeatCountMissing].join('\n');
  const beginning = from ? from + ' ' + (meta.periodStartTime || meta.startTime || '00:00') : ui.copy_f54e24d97d;
  const ending = to ? to + ' ' + (meta.periodEndTime || meta.endTime || '23:59') : ui.copy_b8c87b0fb5;
  return (from && to ? factsCopy.recurrenceValidityRange(formatTimeRange(scheduleInstant(beginning), scheduleInstant(ending))) : factsCopy.recurrenceValidity(beginning, ending)) + (Number(meta.repeatCount) > 0 ? ' · ' + ui.repeatedOccurrences(Number(meta.repeatCount)) : '');
}
function close() { if (!bookingBusy.value) emit('close'); }
function changeWeek(delta) { if (!bookingBusy.value) { start.value = addDays(start.value, delta); load(); } }
async function bookingSaved() { adminBooking.value = null; await load(); }
async function load() {
  const request = ++generation; loading.value = true; notice.value = '';
  try {
    const result = requireSuccess(await callApi('getVenueSchedule', { venueId: props.venue.id, dateFrom: start.value, dateTo: addDays(start.value, 6) }));
    if (!Array.isArray(result.dailySchedules)) throw new Error();
    if (!disposed && request === generation && context === session.context?.contextId) days.value = result.dailySchedules;
  } catch (error) { if (!disposed && request === generation && context === session.context?.contextId) notice.value = errorText(error); }
  finally { if (!disposed && request === generation) loading.value = false; }
}
onMounted(load);
watch(bookingBusy, value => emit('busy', value), { flush: 'sync' });
watch(adminBooking, value => emit('editing', !!value), { flush: 'sync' });
onBeforeUnmount(() => { disposed = true; generation++; });
</script>
<style scoped>
.schedule-nav { position: sticky; top: 0; z-index: 4; display: flex; align-items: center; justify-content: center; gap: var(--ui-inline-gap); background: var(--ui-card-bg); }
.schedule-nav > button { flex: none; width: var(--ui-control-height); min-width: var(--ui-control-height); padding: var(--ui-control-padding-y); }
.schedule-nav > span { flex: 1; min-width: 0; text-align: center; white-space: nowrap; }
.schedule-panel:has(.schedule-scroll) { position: relative; min-height: 0; flex-shrink: 1; }
.schedule-hours .schedule-heading span { width: 2em; text-wrap: balance; }
.schedule-more-days {
  position: absolute;
  pointer-events: none;
  z-index: 6;
  right: 0;
  top: calc(var(--ui-control-height) + var(--ui-card-gap));
  width: var(--ui-compact-height);
  height: var(--ui-control-height);
  display: grid;
  place-items: center;
  background: linear-gradient(to right, transparent, var(--ui-on-primary) 65%);
  border-radius: 0 var(--ui-compact-radius) 0 0;
}
.schedule-more-days::after {
  content: '';
  width: var(--ui-inline-gap);
  height: var(--ui-inline-gap);
  border-top: 2px solid var(--ui-blue-700);
  border-right: 2px solid var(--ui-blue-700);
  transform: rotate(45deg);
}
.schedule-scroll {
  --ui-schedule-hour-height: calc(2 * var(--ui-inline-control-height));
  --ui-schedule-header-height: var(--ui-control-height);
  --ui-schedule-time-width: var(--ui-control-height);
  --ui-schedule-day-width: var(--ui-control-height);
  min-height: 0;
  overflow: auto;
  overscroll-behavior: contain;
  scroll-padding-top: var(--ui-schedule-header-height);
  scroll-padding-left: var(--ui-schedule-time-width);
  border-radius: var(--ui-compact-radius);
}
.schedule-grid {
  display: grid;
  min-width: calc(var(--ui-schedule-time-width) + 7 * var(--ui-schedule-day-width));
  grid-template-columns: var(--ui-schedule-time-width) repeat(7, minmax(var(--ui-schedule-day-width), 1fr));
}
.schedule-hours, .schedule-heading {
  position: sticky;
  z-index: 4;
  background: var(--ui-on-primary);
}
.schedule-hours { left: 0; z-index: 5; text-align: center; color: var(--ui-text-body); }
.schedule-heading {
  top: 0;
  background-image: linear-gradient(var(--ui-chip-blue-bg), var(--ui-chip-blue-bg));
  font-weight: 700;
  color: var(--ui-blue-900);
  border-bottom: 1px solid var(--ui-line-blue);
  display: grid;
  place-content: center;
  height: var(--ui-schedule-header-height);
  box-sizing: border-box;
  text-align: center;
  font-size: var(--ui-type-caption);
  line-height: 1.2;
}
.schedule-hour { height: var(--ui-schedule-hour-height); font-size: var(--ui-type-micro); border-top: 1px solid var(--ui-line); }
.schedule-day { position: relative; height: calc(24 * var(--ui-schedule-hour-height)); background: var(--ui-line); border-left: 1px solid var(--ui-line-blue); }
.schedule-block, .schedule-target { position: absolute; left: 0; width: 100%; margin: 0; box-sizing: border-box; }
.schedule-target { z-index: 1; cursor: pointer; }
.schedule-target:focus-visible { z-index: 3; }
.event > span {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  overflow-wrap: anywhere;
  line-height: 1.15;
}
@container schedule-event (min-height: 4.6em) {
  .event > span { -webkit-line-clamp: 4; }
}
.event { container: schedule-event / size; padding: 0; display: flex; align-items: center; justify-content: center; text-align: center; z-index: 2; overflow: hidden; cursor: pointer; }
.schedule-legend { min-width: 0; }
</style>
