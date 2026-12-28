// 由 scripts/sync-shared-modules.js 从唯一源生成，请勿直接修改；修改唯一源后重新运行 node scripts/sync-shared-modules.js --write
'use strict';

function arrayRows(rows) {
  return Array.isArray(rows) ? rows : [];
}

// 只采纳本次公示配置明确返回、且所有现岗一致的所属部门，不用组名或其他页面的目录推断。
function publicationObjects(response, pickerList = arrayRows) {
  const catalog = response.configurationCandidates || {};
  const rows = pickerList(response.objectCandidates || catalog.objects);
  if (!rows.some(row => row.sourceType === 'hr.workGroups')) return rows;
  const departments = new Map(pickerList(catalog.departments).map(row => [row.id,row.name]));
  const owners = new Map();
  for (const row of pickerList(response.assignmentCandidates || catalog.assignments)) {
    if (!row.workGroupId) continue;
    const owner = row.departmentId && departments.get(row.departmentId) ? row.departmentId : null;
    const prior = owners.get(row.workGroupId);
    owners.set(row.workGroupId, prior === undefined || prior === owner ? owner : null);
  }
  return rows.map(row => {
    if (row.sourceType !== 'hr.workGroups' || !row.sourceId || row.isAvailable === false) return row;
    const departmentId = owners.get(row.sourceId);
    return departmentId ? { ...row,departmentId,departmentName:departments.get(departmentId) } : row;
  });
}

// 没有部门限制时不能选中唯一有组的部门，否则自定义对象会被隐藏。
// 未提供部门目录时按当前候选中的首次出现顺序展示，分组与部门分别筛选。
function objectChoiceFilters(rows, departmentLabel, extension, departments) {
  const names = new Map();
  for (const row of rows) {
    if (row.sourceType === 'hr.workGroups' && row.departmentId && row.departmentName) {
      names.set(row.departmentId, row.departmentName);
    }
  }
  if (!names.size) return undefined;
  const options = departments
    ? departments.filter(item => names.has(item.id)).map(({ id, name }) => ({ id, name }))
    : Array.from(names, ([id, name]) => ({ id, name }));
  if (!options.length) return undefined;
  const filters = [{ key: 'departmentId', label: departmentLabel, options }];
  const groups = new Set(rows.map(row => row.groupName).filter(Boolean));
  if (groups.size) filters.push({
    key: 'groupName', label: extension.objectGroup, allLabel: extension.allGroups,
    options: Array.from(groups, name => ({ id: name, name }))
  });
  return filters;
}

// “与评分人相同”按实际评分岗位逐一匹配。这里只设置打开弹窗时的筛选，
// 不删减候选或已选组，也不根据某个岗位或当前目录猜测动态范围。
function sameDepartmentChoices(rows, departments, selected, label, sameLabel) {
  const ids = new Set(arrayRows(selected));
  if (!ids.size) return null;
  const catalog = new Set(departments.map(item => item.id));
  if (Array.from(ids).some(id => !id || !catalog.has(id))) return null;
  const options = departments.map(({ id, name }) => ({ id, name }));
  if (ids.size === 1) {
    return { options: rows, filters: [{ key: 'departmentId', label, options, defaultId: selected[0] }] };
  }

  // 多部门并集使用选择器已有的数组匹配。虚拟筛选值与真实部门编号隔离。
  let defaultId = 'same';
  while (catalog.has(defaultId)) defaultId += '-';
  options.unshift({ id: defaultId, name: sameLabel });
  return {
    options: rows.map(row => ({ ...row, departmentFilterIds: ids.has(row.departmentId)
      ? [row.departmentId, defaultId] : [row.departmentId] })),
    filters: [{ key: 'departmentFilterIds', label, options, defaultId }]
  };
}

const sharedModule = Object.freeze({ publicationObjects, objectChoiceFilters, sameDepartmentChoices });

export { publicationObjects, objectChoiceFilters, sameDepartmentChoices };
export default sharedModule;
