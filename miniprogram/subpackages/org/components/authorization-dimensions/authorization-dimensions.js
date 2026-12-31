'use strict';
const ui = require('../../../../locales/zh-CN/authorization');
const appToast = require('../../../../utils/appToast');
const presentation = require('../../utils/authorizationPresentation');
const workGroupScope = require('../../package-resources/utils/workGroupScope');
const { directoryGroups: workGroups } = workGroupScope;
const showActionIssue = require('../../package-resources/utils/actionFeedback');

const pickerList = require('../../../../utils/pickerList');
const labels = { natureId: ui.nature, departmentId: ui.department, identityCategoryId: ui.identityCategory, workGroupId: ui.workGroup };

function readDimensions(source) {
  const value = { ...source };
  for (const key of Object.keys(labels)) {
    const raw = value[key];
    if (raw == null || raw === 'same' || Array.isArray(raw)) continue;
    const ids = pickerList(raw);
    if (typeof raw !== 'object' || Object.keys(raw).length !== ids.length) return null;
    value[key] = ids;
  }
  return value;
}

function readDirectory(source) {
  const dimensions = {};
  for (const key of Object.keys(labels)) dimensions[key] = pickerList((source.dimensions || {})[key]);
  return { dimensions, assignments: pickerList(source.assignments), adminGrants: pickerList(source.adminGrants) };
}

Component({
  behaviors: [require('../../../../utils/operationEvents').use('!refresh')],
  options: { styleIsolation: 'apply-shared' },
  properties: {
    value: { type: Object, value: {}, observer: 'refresh' },
    directory: { type: Object, value: {}, observer: 'refresh' },
    fixed: { type: Object, value: {} },
    relative: { type: Boolean, value: false }, disabled: { type: Boolean, value: false }
  },
  data: { ui, groups: [], expanded: {}, natureMissing: true },
  lifetimes: {
    attached: function() { this.refresh(); },
    detached: function() { this._detached = true; }
  },
  methods: {
    refresh: function() {
      const value = readDimensions(this.properties.value);
      if (!value) {
        this.setData({ groups: [], natureMissing: false });
        return showActionIssue('changed');
      }
      const directory = readDirectory(this.properties.directory || {});
      const indexes = presentation.makeIndexes(directory);
      const groups = workGroups(directory);
      const nature = value.natureId;
      const natureMissing = nature !== 'same' && !(Array.isArray(nature) && nature.length);
      const identities = directory.dimensions.identityCategoryId;
      this.setData({ natureMissing, groups: Object.keys(labels).map(key => {
        const selected = value[key];
        const items = [];
        indexes.dimensions[key].forEach((name, id) => {
          const chosen = Array.isArray(selected) && selected.includes(id);
          if (key === 'workGroupId' && !chosen && !workGroupScope.allowed(value.departmentId, groups.get(id))) return;
          const identity = key === 'identityCategoryId' ? identities.find(item => item.id === id) : null;
          const allowed = key !== 'identityCategoryId' || !natureMissing && identity
            && pickerList(identity.natureIds).some(id => nature === 'same' || nature.includes(id));
          if (allowed || chosen) items.push({ id, name, selected: chosen, incompatible: !allowed,
            departmentName: key === 'workGroupId' ? indexes.workGroupDepartments.get(id) || '' : '' });
        });
        if ((key === 'departmentId' || key === 'workGroupId') && Array.isArray(selected)) {
          for (const id of selected) {
            if (!indexes.dimensions[key].has(id)) items.push({ id, name: ui.unavailableReference, selected: true });
          }
        }
        return { key, label: labels[key], same: selected === 'same', blocked: key === 'identityCategoryId' && natureMissing,
          incompatible: items.some(item => item.selected && item.incompatible),
          summary: selected === 'same' ? ui.sameAsViewer : ui.selectionCount((selected || []).length), items };
      }) });
    },
    expand: function(event) {
      const key = event.currentTarget.dataset.key;
      this.setData({ expanded: Object.assign({}, this.data.expanded, { [key]: !this.data.expanded[key] }) });
    },
    choose: function(event) {
      if (this.properties.disabled) return;
      const key = event.currentTarget.dataset.key;
      const id = event.currentTarget.dataset.id;
      const source = this.properties.value;
      const value = readDimensions(source);
      if (!value) return showActionIssue('changed');
      const previous = value[key];
      if (key === 'identityCategoryId' && this.data.natureMissing && !(Array.isArray(previous) && previous.includes(id))) return;
      const sourceDirectory = this.properties.directory;
      const directory = readDirectory(sourceDirectory || {});
      const current = () => !this._detached && !this.properties.disabled && this.properties.value === source
        && this.properties.directory === sourceDirectory;
      if (event.currentTarget.dataset.same) {
        if (!this.properties.relative) return;
        if (previous === 'same') {
          const fixed = readDimensions(this.properties.fixed);
          if (!fixed) return showActionIssue('changed');
          if (Array.isArray(fixed[key]) && fixed[key].length) value[key] = fixed[key];
          else delete value[key];
        } else value[key] = 'same';
      } else {
        const values = Array.isArray(previous) ? previous : [];
        if (!values.includes(id) && (key === 'workGroupId' || key === 'departmentId')) {
          if (!presentation.makeIndexes(directory).dimensions[key].has(id)) return showActionIssue('changed');
          if (key === 'workGroupId' && !workGroupScope.allowed(value.departmentId, workGroups(directory).get(id))) return showActionIssue('changed');
        }
        const next = values.includes(id) ? values.filter(item => item !== id) : values.concat(id);
        if (next.length) value[key] = next; else delete value[key];
      }
      if (key === 'workGroupId' && !value.workGroupId && previous && value.natureId) {
        return appToast.showModal({ title: ui.removeCondition, content: ui.dimensionLabel(ui.workGroup, ui.noLimit),
          confirmText: ui.removeCondition, cancelText: ui.cancel }).then(result => {
          if (result.confirm && current()) this.triggerEvent('change', { value });
        });
      }
      const restoringGroups = key === 'workGroupId' && previous === 'same' && event.currentTarget.dataset.same;
      if ((key === 'departmentId' || restoringGroups) && Array.isArray(value.workGroupId)) {
        const groups = Array.from(workGroups(directory).values());
        return workGroupScope.reconcile(value.departmentId, value.workGroupId, groups, kept => {
          if (!current()) return;
          if (kept.length) value.workGroupId = kept;
          else delete value.workGroupId;
          this.triggerEvent('change', { value });
        }, directory.dimensions.departmentId);
      }
      this.triggerEvent('change', { value });
    }
  }
});
