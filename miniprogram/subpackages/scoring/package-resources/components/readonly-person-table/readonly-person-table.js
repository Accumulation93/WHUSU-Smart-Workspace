'use strict';
const pickerList = require('../../../../../utils/pickerList');
const home = require('../../../../../locales/zh-CN/home');
const calendar = require('../../../../../locales/zh-CN/calendar');
const { groupLabels } = require('../../../../../utils/workGroupLabels');
const picker = require('../../../../../locales/zh-CN/personnelPicker');
const { roleTags } = require('../personnel-picker/personnelPickerModel');
const copy = { name: home.text.name, workRole: home.text.regularPosition, noWorkRole: calendar.noPosition, empty: '' };

function positionsOf(person) {
  const positions = person.positions == null ? [person] : pickerList(person.positions);
  return positions.filter(Boolean);
}

function groupNamesFor(people) {
  const rows = [];
  for (const person of people) {
    if (person.positionNotice || person.historicalAssignmentUnavailable) continue;
    for (const position of positionsOf(person)) rows.push(position);
  }
  const labels = groupLabels(rows.map(row => ({
    name: row.workGroupName || row.workGroup || row.targetWorkGroup,
    departmentName: row.departmentName || row.department || row.targetDepartment,
    departmentId: row.departmentId || row.targetDepartmentId
  })), picker.groupWithDepartment);
  return new Map(rows.map((row, index) => [row, row.workGroupLabel || labels[index]]));
}

function positionRows(person, groupNames) {
  return positionsOf(person).map(position => {
    const tags = roleTags({
      assignmentLabel: position.label || position.assignmentLabel,
      assignmentNatureLabel: position.assignmentNatureLabel || position.assignmentNatureName || position.natureName,
      departmentName: position.departmentName || position.department || position.targetDepartment,
      workGroupName: position.workGroupName || position.workGroup || position.targetWorkGroup,
      identityCategoryName: position.identityCategoryName || position.identityCategory || position.identity || position.targetIdentity
    }, person.name || person.targetName);
    const group = tags.find(tag => tag.kind === 'workGroup');
    if (group && groupNames.get(position)) group.text = groupNames.get(position);
    return tags;
  }).filter(tags => tags.length);
}
Component({
  options: { styleIsolation: 'apply-shared' },
  properties: {
    people: { type: Array, value: [] },
    emptyText: { type: String, value: '' },
    historicalPositionText: { type: String, value: '' }
  },
  data: { copy, rows: [] },
  observers: {
    'people, historicalPositionText': function(people, historicalPositionText) {
      const groupNames = groupNamesFor(people || []);
      this.setData({ rows: (people || []).map((person, index) => ({
        key: index,
        name: person.name || person.targetName || '',
        personReference: person.personReference || '',
        assignmentId: person.targetAssignmentId || person.assignmentId || '',
        hrId: person.hrId || person.targetHrId || '',
        personId: person.personId || '',
        positionNotice: person.positionNotice || (person.historicalAssignmentUnavailable ? historicalPositionText : ''),
        positions: positionRows(person, groupNames)
      })) });
    }
  }
});
