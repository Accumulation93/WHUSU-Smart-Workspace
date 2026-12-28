'use strict';

const { parseSystemDateTime, toMysqlUtc } = require('../../../utils/dateTime');

// 小程序和网页用系统时区的 00:00 至 23:59 表示整日。仅将结束日的最后
// 一分钟扩至次日零点，保留其他明确时刻作为排他上界，避免相邻借用串日。
function bookingQueryRange({ timeFrom, timeTo }, timezoneOffset) {
  const range = {};
  for (const [key, value] of [['timeFrom', timeFrom], ['timeTo', timeTo]]) {
    if (value == null || value === '') continue;
    if (typeof value !== 'string') return null;
    const text = value.trim();
    const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(text);
    const instant = parseSystemDateTime(dateOnly ? text + ' 00:00' : text, timezoneOffset);
    if (!instant) return null;
    if (key === 'timeTo') {
      if (dateOnly) instant.setUTCDate(instant.getUTCDate() + 1);
      else if (/[ T]23:59$/.test(text)) instant.setUTCMinutes(instant.getUTCMinutes() + 1);
    }
    if (instant.getUTCFullYear() < 1000 || instant.getUTCFullYear() > 9999) return null;
    range[key] = toMysqlUtc(instant);
  }
  if (range.timeFrom && range.timeTo && range.timeFrom >= range.timeTo) return null;
  return range;
}

module.exports = { bookingQueryRange };
