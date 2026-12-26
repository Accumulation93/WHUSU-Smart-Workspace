import ui from '../locales/zh-CN/shared/personnelPicker.js';

export function workGroupFilters(departments, allowedIds) {
  const allowed = Array.isArray(allowedIds) ? new Set(allowedIds) : null;
  const options = allowed ? departments.filter(item => allowed.has(item.id)) : departments;
  return options.length ? [{ key: 'departmentId', label: ui.department, options }] : [];
}

export function activeFilters(definitions, values) {
  const active = [];
  for (const { key, options } of definitions) {
    const id = values.get(key);
    if (id == null || id === '') continue;
    if (options.some(option => String(option.id) === String(id))) active.push([key, String(id)]);
  }
  return active;
}

export function matchesFilters(item, active) {
  return active.every(([key, id]) => {
    const value = item[key];
    return Array.isArray(value) ? value.some(entry => String(entry) === id) : value != null && String(value) === id;
  });
}
