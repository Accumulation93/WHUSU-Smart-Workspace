'use strict';

// 微信传递嵌套属性时可能把数组转成从 0 开始的数字键对象。
// 只接收连续下标，不能把按 ID 索引的业务字典当成可选列表。
module.exports = function pickerList(value) {
  if (Array.isArray(value)) return value;
  if (!value || typeof value !== 'object') return [];
  const keys = Object.keys(value);
  if (!keys.every((key, index) => key === String(index))) return [];
  return keys.map(key => value[key]);
};
