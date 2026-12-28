// 由 scripts/sync-shared-modules.js 从唯一源生成，请勿直接修改；修改唯一源后重新运行 node scripts/sync-shared-modules.js --write
'use strict';

// 部门来自权威目录，不能靠拆分组名推断所属部门。仅用于显示，筛选和保存继续使用原值。
function shortGroupName(name, departmentName) {
  const group = String(name == null ? '' : name).trim();
  const department = String(departmentName == null ? '' : departmentName).trim();
  if (!department || !group.startsWith(department)) return group;
  const tail = group.slice(department.length).trim();
  return tail.startsWith('·') ? tail.slice(1).trim() || group : group;
}

function departmentKey(row) {
  return row.departmentId == null || row.departmentId === ''
    ? 'name:' + (row.departmentName || row.department || '') : 'id:' + row.departmentId;
}

// 按完整目录生成同序标题，不在搜索结果或已选项的子集内重新编号。
function groupLabels(rows, qualify) {
  const titles = [];
  const departments = new Map();
  rows.forEach((row, index) => {
    const raw = String(row.name == null ? '' : row.name).trim();
    const title = shortGroupName(raw, row.departmentName);
    titles.push(title);
    if (!raw || !row.departmentName) return;
    const key = departmentKey(row);
    if (!departments.has(key)) departments.set(key, new Map());
    const groups = departments.get(key);
    if (!groups.has(title)) groups.set(title, new Map());
    const originals = groups.get(title);
    if (!originals.has(raw)) originals.set(raw, []);
    originals.get(raw).push(index);
  });
  for (const groups of departments.values()) {
    for (const [title, originals] of groups) {
      if (originals.size < 2) continue;
      const prefixed = Array.from(originals.keys()).filter(raw => raw !== title).sort();
      // 自动标记也可能恰好是另一个组的真实简称。先让出这些名称，再按原名顺序编号。
      let ordinal = prefixed.length > 1 ? 1 : 0;
      for (const raw of prefixed) {
        let distinct = qualify(title, ordinal || '');
        while (groups.has(distinct)) distinct = qualify(title, ++ordinal);
        for (const index of originals.get(raw)) titles[index] = distinct;
        ordinal++;
      }
    }
  }
  return titles;
}

// 旧岗位摘要可能把部门和组名连写成另一组的原名。仅在完整查询确实是该部门
// 的带前缀组名时排除这次摘要命中，其余查询仍可检索原有岗位描述。
function buildAssignmentLabelSearch(rows, keyword) {
  const query = String(keyword || '').trim().toLowerCase();
  const exactGroups = new Map();
  if (query.includes('·')) {
    for (const row of rows) {
      const raw = String(row.workGroupName || row.workGroup || '').trim();
      if (raw.toLowerCase() !== query) continue;
      const title = shortGroupName(raw, row.departmentName || row.department);
      if (title !== raw) exactGroups.set(departmentKey(row), title.toLowerCase());
    }
  }
  return row => {
    const title = exactGroups.size && exactGroups.get(departmentKey(row));
    if (title && String(row.workGroupName || row.workGroup || '').trim().toLowerCase().startsWith(title)) return '';
    return row.assignmentLabel || '';
  };
}


// 从整份录入目录取显示名，搜索和导入预览均复用，避免按子集重新编号。
// 只去掉可由姓名或结构化标签完整表达的部分，保留原始标题供确认和导出使用。
function objectiveRoleRows(rows, qualify) {
  const groups = rows.map(row => ({ name: row.workGroup || row.work_group,
    departmentName: row.department, departmentId: row.departmentId }));
  const display = groupLabels(groups, qualify);
  return rows.map((row, index) => {
    if (!row.assignmentId || !row.name) return row;
    const departmentName = row.department;
    const identityCategoryName = row.identity || row.identityCategory;
    const workGroupName = groups[index].name;
    const known = [row.name, row.assignmentNatureLabel, departmentName, workGroupName,
      shortGroupName(workGroupName, departmentName), display[index], identityCategoryName]
      .filter(Boolean).map(text => String(text).trim().split(/\s*·\s*/)).sort((a, b) => b.length - a.length);
    const extras = [];
    for (const value of [row.assignmentLabel, row.label]) {
      if (typeof value !== 'string' || !value.trim()) continue;
      const parts = value.trim().split(/\s*·\s*/);
      const other = [];
      for (let i = 0; i < parts.length;) {
        const match = known.find(tokens => tokens.every((token, j) => token === parts[i + j]));
        if (match) i += match.length;
        else other.push(parts[i++]);
      }
      const extra = other.length === parts.length ? value.trim() : other.join(' · ');
      if (extra && !extras.includes(extra)) extras.push(extra);
    }
    return { ...row, workGroup: workGroupName, roleView: { departmentName, identityCategoryName,
      assignmentNatureLabel: row.assignmentNatureLabel, workGroupName: display[index], roleName: extras.join(' · ') } };
  });
}

function objectiveRoleFilter(rows, query) {
  const labelMatches = buildAssignmentLabelSearch(rows, query);
  return row => {
    const fields = [row.name, row.description, row.department, row.workGroup || row.work_group,
      row.identity || row.identityCategory, row.assignmentNatureLabel];
    if (row.roleView) fields.push(row.roleView.workGroupName, row.roleView.roleName);
    if (labelMatches(row) || !row.assignmentLabel && labelMatches({ ...row, assignmentLabel: row.label })) {
      fields.push(row.assignmentLabel, row.label);
    }
    return fields.some(text => String(text || '').toLowerCase().includes(query));
  };
}
const sharedModule = Object.freeze({ shortGroupName, groupLabels, buildAssignmentLabelSearch, objectiveRoleRows, objectiveRoleFilter });

export { shortGroupName, groupLabels, buildAssignmentLabelSearch, objectiveRoleRows, objectiveRoleFilter };
export default sharedModule;
