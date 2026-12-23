const localeCopy = require('../../package-resources/locales/zh-CN/generated/subpackages/venue/pages/venueManage/venueManage');
const factsCopy = require('../../../../locales/zh-CN/venueFacts');
const controls = require('../../package-resources/locales/zh-CN/controlLayout');
function recurrenceLabel(activity) {
  if (!activity) return '';
  let values = activity.cycleValues || {};
  if (typeof values === 'string') { try { values = JSON.parse(values); } catch (_) { return ''; } }
  const days = Array.isArray(values) ? values : (values && values.values) || [];
  const names = [localeCopy.copy_92af9d9017, localeCopy.copy_e3233a4b58, localeCopy.copy_2f48862253, localeCopy.copy_017e3df1a1, localeCopy.copy_41a9548e60, localeCopy.copy_f2c74088c9, localeCopy.copy_a814b25100];
  if (['daily', 'repeat', 'datetime_range'].includes(activity.cycleType)) return localeCopy.copy_13293d504a;
  if (!Array.isArray(days)) return '';
  if (activity.cycleType === 'weekly') return days.map(day => names[Number(day) - 1]).filter(Boolean).join(controls.listSeparator);
  if (activity.cycleType === 'monthly') return days.length && days.every(day => Number.isInteger(Number(day)) && Number(day) >= 1 && Number(day) <= 31)
    ? localeCopy.monthlyDays(days.map(Number).join(controls.listSeparator)) : factsCopy.timeRangeMissing;
  if (activity.cycleType === 'yearly') return days.map(day => {
    if (!day || !day.m || !(day.dStart || day.d)) return factsCopy.timeRangeMissing;
    if (day.dEnd === undefined) return localeCopy.yearlyDate(day.m, day.dStart || day.d);
    return day.dEnd ? localeCopy.monthlyDateRange(day.m, day.dStart || day.d, day.dEnd) : factsCopy.timeRangeMissing;
  }).join(controls.listSeparator);
  return '';
}
Component({
  properties: { activity: { type: Object, value: null } }, data: { localeCopy, recurrence: '' },
  observers: { activity: function(activity) { this.setData({recurrence:recurrenceLabel(activity)}); } }
});
