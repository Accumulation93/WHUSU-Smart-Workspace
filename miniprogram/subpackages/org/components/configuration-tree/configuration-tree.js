'use strict';
const ui = require('../../../../locales/zh-CN/authorization');
const text = ui.configurationCopy, batchText = text.batch;

Component({
  behaviors: [require('../../../../utils/operationEvents').use('!')],
  options: { styleIsolation: 'apply-shared' },
  properties: { items: { type: Array, value: [] }, disabled: { type: Boolean, value: false } },
  data: { groups: [], text },
  observers: {
    items: function(items) {
      const groups = [], byKind = {};
      (items || []).forEach((item, itemIndex) => {
        if (!byKind[item.kind]) {
          const previous = this.data.groups.find(group => group.id === item.kind);
          const group = { id: item.kind, name: item.kindName, expanded: !!(previous && previous.expanded), items: [] };
          group.actionLabel = group.expanded ? batchText.collapseCategory(group.name) : batchText.expandCategory(group.name);
          byKind[item.kind] = group; groups.push(group);
        }
        const previousGroup = this.data.groups.find(group => group.id === item.kind);
        const previousItem = previousGroup && previousGroup.items.find(value => value.id === item.id);
        const expanded = !!(previousItem && previousItem.expanded);
        byKind[item.kind].items.push(Object.assign({}, item, { itemIndex, expanded,
          actionLabel: expanded ? batchText.collapseConfiguration(item.name) : batchText.expandConfiguration(item.name) }));
      });
      groups.forEach(group => { group.countText = batchText.itemCount(group.items.length); });
      this.setData({ groups });
    }
  },
  methods: {
    toggleCategory: function(event) {
      if (this.data.disabled) return;
      const index = Number(event.currentTarget.dataset.groupIndex), group = this.data.groups[index];
      if (!group) return;
      const expanded = !group.expanded;
      this.setData({ ['groups[' + index + '].expanded']: expanded,
        ['groups[' + index + '].actionLabel']: expanded ? batchText.collapseCategory(group.name) : batchText.expandCategory(group.name) });
    },
    toggleConfiguration: function(event) {
      if (this.data.disabled) return;
      const groupIndex = Number(event.currentTarget.dataset.groupIndex), index = Number(event.currentTarget.dataset.index);
      const group = this.data.groups[groupIndex], item = group && group.items[index];
      if (!item) return;
      const expanded = !item.expanded, prefix = 'groups[' + groupIndex + '].items[' + index + ']';
      this.setData({ [prefix + '.expanded']: expanded,
        [prefix + '.actionLabel']: expanded ? batchText.collapseConfiguration(item.name) : batchText.expandConfiguration(item.name) });
    },
    edit: function(event) { if (!this.data.disabled) this.triggerEvent('edit', { itemIndex: Number(event.currentTarget.dataset.itemIndex) }); }
  }
});
