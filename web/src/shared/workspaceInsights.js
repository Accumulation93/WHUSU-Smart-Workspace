// 由 scripts/sync-shared-modules.js 从唯一源生成，请勿直接修改；修改唯一源后重新运行 node scripts/sync-shared-modules.js --write
'use strict';

// 仅使用当前业务已取全的范围。传入的日历日由业务端用系统时区换算。
const DAY = 86400000;
const dateKey = time => new Date(time).toISOString().slice(0, 10);

function series(source, range) {
  let { start, end, anchor } = source;
  if (range !== undefined) {
    const days = range || source.windowDays || 30;
    const origin = Date.parse(anchor + 'T00:00:00Z');
    if (!Number.isFinite(origin) || !Number.isInteger(days) || Math.abs(days) > 366) return null;
    start = days < 0 ? anchor : dateKey(origin - (days - 1) * DAY);
    end = days < 0 ? dateKey(origin - (days + 1) * DAY) : anchor;
  }
  if (!start || !end) return null;
  const from = Date.parse(start + 'T00:00:00Z');
  const to = Date.parse(end + 'T00:00:00Z');
  if (!(to >= from && to - from < 366 * DAY) || dateKey(from) !== start || dateKey(to) !== end) return null;
  const counts = new Map();
  for (let time = from; time <= to; time += DAY) counts.set(dateKey(time), new Set());
  return { start, end, counts };
}

function fields(row, key) {
  const value = row[key];
  return Array.isArray(value) ? value : [value];
}

function choices(rows, field) {
  const names = new Map();
  if (field.options) {
    for (const option of field.options) names.set(option.value, option.label);
  } else {
    for (const row of rows) {
      for (const value of fields(row, field.key)) names.set(value, String(value));
    }
  }
  names.delete(null);
  names.delete(undefined);
  names.delete('');
  return Array.from(names, ([value, label]) => ({ value, label }));
}

// percent 只供图形缩放，不能当作单组占总量的比率。
function scale(items) {
  const max = items.reduce((n, item) => Math.max(n, item.value), 0);
  for (const item of items) item.percent = max ? Math.round(item.value * 10000 / max) / 100 : 0;
  return items;
}

function buildInsights(source, requested, copy) {
  const { rows, ranges, filters = [], groups = [], distinctKey, weightKey } = source;
  const controls = [];
  const selection = Object.create(null);
  function select(key, label, options) {
    const index = Math.max(0, options.findIndex(item => requested && item.value === requested[key]));
    if (options.length > 1) controls.push({ key, label, options, index });
    selection[key] = options[index].value;
    return selection[key];
  }
  if (ranges && ranges.length) {
    select('range', copy.range, ranges.map(({ days, label }) => ({ value: days, label })));
  }
  const dates = series(source, selection.range);
  const restricted = selection.range !== undefined ? selection.range !== 0 : !!(source.start || source.end);
  const active = [];
  for (const filter of filters) {
    const options = choices(rows, filter);
    // 唯一选项与“全部”等价才隐藏；有缺值时仍允许单独筛出已知项。
    if (options.length === 1 && rows.every(row => fields(row, filter.key).includes(options[0].value))) {
      selection[filter.key] = '';
      continue;
    }
    options.unshift({ value: '', label: copy.all });
    if (select(filter.key, filter.label, options) !== '') active.push(filter.key);
  }
  if (groups.length) select('group', copy.group, groups.map(({ key, label }) => ({ value: key, label })));
  const group = groups.find(item => item.key === selection.group);
  const buckets = new Map();
  if (group) {
    for (const item of choices(rows, group)) buckets.set(item.value, { label: item.label, ids: new Set() });
  }
  // 同一个人或日程可以跨日、跨组。每组内只计一次，总数另算。
  const ids = new Set();
  // 服务端按相同属性组合返回人数时，同一组合中的每条任职都代表同一批人。
  const weights = weightKey ? new Map() : null;
  function count(keys) {
    if (!weights) return keys.size;
    let total = 0;
    for (const key of keys) total += weights.get(key);
    if (!Number.isSafeInteger(total)) throw new RangeError();
    return total;
  }
  rows.forEach((row, index) => {
    const day = dates && dates.counts.get(row.date);
    if (restricted && !day) return;
    if (active.some(key => !fields(row, key).includes(selection[key]))) return;
    const id = distinctKey ? row[distinctKey] : index;
    if (weights) {
      const weight = row[weightKey];
      if (id == null || id === '' || !Number.isSafeInteger(weight) || weight < 0
        || (weights.has(id) && weights.get(id) !== weight)) throw new RangeError();
      weights.set(id, weight);
    }
    ids.add(id);
    if (day) day.add(id);
    if (group) {
      for (const value of fields(row, group.key)) {
        const bucket = buckets.get(value);
        if (bucket) bucket.ids.add(id);
      }
    }
  });
  const items = Array.from(buckets.values(), entry => ({ label: entry.label, value: count(entry.ids) }));
  items.sort((a, b) => b.value - a.value);
  const trend = dates && {
    label: source.trendLabel,
    start: dates.start,
    end: dates.end,
    points: scale(Array.from(dates.counts, ([date, values]) => ({
      date, label: date.slice(5), day: date.slice(8), value: count(values)
    })))
  };
  if (trend && selection.range === 0 && source.windowDays < 0) trend.future = true;
  const comparison = { label: source.groupLabel || (group && group.label) || '', items: scale(items) };
  return { selection: { ...selection }, controls, total: count(ids), totalLabel: source.totalLabel, trend, comparison };
}

const sharedModule = Object.freeze({ buildInsights });

export { buildInsights };
export default sharedModule;
