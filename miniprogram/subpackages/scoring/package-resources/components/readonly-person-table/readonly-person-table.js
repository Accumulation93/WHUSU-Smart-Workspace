'use strict';
const home = require('../../../../../locales/zh-CN/home');
const calendar = require('../../../../../locales/zh-CN/calendar');
const { roleTags } = require('../personnel-picker/personnelPickerModel');
const copy = { name: home.text.name, workRole: home.text.regularPosition, noWorkRole: calendar.noPosition, empty: '' };

function positionRows(person) {
  const positions = Array.isArray(person.positions) ? person.positions : [person];
  return positions.filter(Boolean).map(position => roleTags({
    assignmentLabel: position.label || position.assignmentLabel,
    assignmentNatureLabel: position.assignmentNatureLabel || position.assignmentNatureName || position.natureName,
    departmentName: position.departmentName || position.department || position.targetDepartment,
    workGroupName: position.workGroupName || position.workGroup || position.targetWorkGroup,
    identityCategoryName: position.identityCategoryName || position.identityCategory || position.identity || position.targetIdentity
  }, person.name || person.targetName)).filter(tags => tags.length);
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
      this.setData({ rows: (people || []).map((person, index) => ({
        key: index,
        name: person.name || person.targetName || '',
        personReference: person.personReference || '',
        assignmentId: person.targetAssignmentId || person.assignmentId || '',
        hrId: person.hrId || person.targetHrId || '',
        personId: person.personId || '',
        positionNotice: person.positionNotice || (person.historicalAssignmentUnavailable ? historicalPositionText : ''),
        positions: positionRows(person)
      })) });
    }
  }
});
