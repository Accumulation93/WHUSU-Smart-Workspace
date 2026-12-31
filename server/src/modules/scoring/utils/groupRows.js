'use strict';

// 直接保留查询结果的键类型和行序，排序与筛选由各自的读取路径处理。
function groupRowsBy(rows, field) {
  const groups = new Map();
  const keyOf = typeof field === 'function' ? field : row => row[field];
  rows.forEach(row => {
    const key = keyOf(row);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  });
  return groups;
}

module.exports = { groupRowsBy };
