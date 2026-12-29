import native from '@/locales/zh-CN/shared/generated/subpackages/venue/pages/venueBooking/venueBooking.js';
import { freeRanges } from '@/shared/venueAdminTimeSelection.js';
import { getSystemTimezoneConfig } from './dateTime.js';

export function toMinute(value) {
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$|^24:00$/.test(String(value))) return NaN;
  const [hour, minute] = value.split(':').map(Number);
  return hour * 60 + minute;
}
export function toTime(value) { return String(Math.floor(value / 60)).padStart(2, '0') + ':' + String(value % 60).padStart(2, '0'); }
export function addDays(date, days) { return new Date(Date.parse(date + 'T00:00:00Z') + days * 86400000).toISOString().slice(0, 10); }
export function weekStart(date) { return addDays(date, -((new Date(date + 'T00:00:00Z').getUTCDay() + 6) % 7)); }
export function scheduleInstant(value) {
  if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(String(value))) return value;
  return new Date(Date.parse(value.replace(' ', 'T') + ':00Z') - getSystemTimezoneConfig().offset * 3600000).toISOString();
}
export function bookingWindowLabels(window) {
  function label(side) {
    const fallback = side === 'open' ? native.submissionOpenUnlimited : native.submissionDeadlineAtStart;
    const mode = window?.[side + 'AdvanceMode'];
    if (!mode) return fallback;
    if (mode === 'days') return side === 'open' ? native.submissionOpenDays(Number(window.openAdvanceDays || 0)) : native.submissionDeadlineDays(Number(window.deadlineAdvanceDays || 0));
    const minutes = window[side + 'AdvanceMinutes'];
    if (minutes == null) return fallback;
    const total = Math.max(0, Number(minutes) || 0), hours = Math.floor(total / 60), remain = total % 60;
    if (side === 'deadline' && total === 0) return native.submissionDeadlineAtStart;
    const duration = !hours ? native.durationMinutes(remain) : !remain ? native.durationHours(hours) : native.durationHoursMinutes(hours, remain);
    return side === 'open' ? native.submissionOpenDuration(duration) : native.submissionDeadlineDuration(duration);
  }
  return [label('open'), label('deadline')];
}
function advance(window, prefix) {
  const mode = window?.[prefix + 'AdvanceMode'];
  if (!mode) return null;
  return mode === 'days' ? Number(window[prefix + 'AdvanceDays'] || 0) * 1440 : Number(window[prefix + 'AdvanceMinutes'] || 0);
}
function bookingStartBounds(date, window, now) {
  const midnight = Date.parse(date + 'T00:00:00Z') - getSystemTimezoneConfig().offset * 3600000;
  const open = advance(window, 'open');
  const deadline = Math.max(0, advance(window, 'deadline') ?? 0);
  const first = Math.max(0, Math.floor((now + deadline * 60000 - midnight) / 60000) + 1);
  const last = open === null ? 1438 : Math.min(1438, Math.floor((now + open * 60000 - midnight) / 60000));
  return { first, last };
}
export function firstBookingStart(day, date, window, now = Date.now()) {
  const { first, last } = bookingStartBounds(date, window, now);
  for (const [from, to] of freeRanges(day)) {
    const minute = Math.max(from, first);
    if (minute >= to || minute > last) continue;
    const rounded = Math.ceil(minute / 10) * 10;
    return toTime(minute > from && rounded < to && rounded <= last ? rounded : minute);
  }
  return '';
}
export function startError(day, date, minute, window, now = Date.now()) {
  const { first, last } = bookingStartBounds(date, window, now);
  if (!(minute >= first && minute <= last)) return native.copy_6491116806;
  const contains = slot => toMinute(slot.timeStart) <= minute && minute < toMinute(slot.timeEnd);
  const blocked = day?.bookedSlots?.find(contains) || day?.activitySlots?.find(contains);
  if (blocked) return native.occupiedRange(blocked.timeStart);
  return day?.openSlots?.some(contains) ? '' : native.venueClosedAt(toTime(minute));
}
export function startAllowed(day, date, minute, window, now) {
  return !startError(day, date, minute, window, now);
}
export function rangeError(day, date, start, end, window) {
  const from = toMinute(start); const to = toMinute(end);
  if (!Number.isFinite(from) || !Number.isFinite(to)) return native.copy_9dc5c7d79f;
  if (to <= from) return native.copy_0b091cba77;
  if (to > 1439) return native.copy_6491116806;
  const invalidStart = startError(day, date, from, window);
  if (invalidStart) return invalidStart;
  let cursor = from;
  const slots = [...(day?.openSlots || [])].sort((a, b) => toMinute(a.timeStart) - toMinute(b.timeStart));
  for (const slot of slots) {
    if (toMinute(slot.timeStart) > cursor) break;
    cursor = Math.max(cursor, toMinute(slot.timeEnd));
    if (cursor >= to) break;
  }
  if (cursor < to) return native.venueClosedAt(toTime(cursor));
  const blocked = [...(day?.bookedSlots || []), ...(day?.activitySlots || [])]
    .find(slot => toMinute(slot.timeStart) < to && toMinute(slot.timeEnd) > from);
  return blocked ? native.occupiedRange(blocked.timeStart) : '';
}
