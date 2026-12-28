'use strict';

const { roleTags } = require('../package-resources/components/personnel-picker/personnelPickerModel');

function natureText(value, copy) {
  if (value === 'staff') return copy.assignmentNatureStaff;
  if (value === 'liaison') return copy.assignmentNatureLiaison;
  if (value === 'other') return copy.assignmentNatureOther;
  return '';
}

// 拆出已知岗位维度，历史缺失时不能用现在的岗位替换。
function participantTags(row, copy) {
  if (row.targetKind === 'object') return [];
  if (row.historicalAssignmentUnavailable) return [{ kind: 'role', text: copy.historicalAssignmentUnavailable }];
  const label = row.assignmentLabel;
  const snapshot = label && typeof label === 'object' ? label : {};
  return roleTags({
    assignmentNatureLabel: row.assignmentNatureLabel || row.assignmentNatureName || snapshot.assignmentNatureName
      || natureText(row.assignmentNature || row.assignmentKind || snapshot.assignmentNature, copy),
    departmentName: row.department || row.departmentName || snapshot.department || snapshot.departmentName,
    workGroupName: row.workGroup || row.workGroupName || snapshot.workGroup || snapshot.workGroupName,
    identityCategoryName: row.identity || row.identityCategoryName || row.identityCategory || snapshot.identityCategory || snapshot.identity,
    assignmentLabel: typeof label === 'string' ? label : snapshot.assignmentLabel
  }, row.name || row.scorerName);
}

module.exports = participantTags;
