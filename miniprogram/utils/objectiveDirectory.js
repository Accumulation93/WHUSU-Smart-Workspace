'use strict';

// 个人录入与管理配置是两种权限。已录入的数据仍可查看，旧接口缺少人数时保留入口。
function readPersonalDirectory(response) {
  if (!response || response.status !== 'success' || !Array.isArray(response.items) || !Array.isArray(response.activities)) {
    throw { data: response };
  }
  const ids = new Set(response.activities.map(row => row.id));
  const items = response.items.filter(item => item.canImport && ids.has(item.activityId)
    && (item.targetCount !== 0 || item.importedCount > 0 || item.recordedCount > 0));
  const assigned = new Set(items.map(row => row.activityId));
  const activities = response.activities.filter(row => assigned.has(row.id)).map(row => ({ ...row, canManage: false }));
  return { items, activities };
}

module.exports = { readPersonalDirectory };
