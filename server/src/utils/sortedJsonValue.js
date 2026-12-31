'use strict';

// 仅排序 JSON 对象属性，保留列表顺序、重复项和空值。
function sortedJsonValue(value) {
  if (Array.isArray(value)) return value.map(sortedJsonValue);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, sortedJsonValue(value[key])]));
  }
  return value;
}

module.exports = sortedJsonValue;
