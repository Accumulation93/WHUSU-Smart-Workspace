const pickerList = require('../../utils/pickerList');
const { groupLabels } = require('../../utils/workGroupLabels');
const picker = require('../../locales/zh-CN/personnelPicker');

// 同一位置的旧节点即使跨关窗重建也不能匹配新节点。
let nextChoiceToken = 0;

Component({
  behaviors: [require('../../utils/operationEvents').use('!')],
  options: { styleIsolation: 'apply-shared' },
  properties: {
    label: String,
    layout: String,
    range: { type: null, value: [] },
    rangeKey: String,
    departmentContext: String,
    scopeVersion: Number,
    ownerTracksChoice: Boolean,
    value: Number,
    multiple: Boolean
  },
  observers: {
    'range, rangeKey, multiple'(range, rangeKey, multiple) {
      const items = pickerList(range);
      const titles = rangeKey && items.some(item => item.departmentName) ? groupLabels(items.map(item => ({
        name: item.originalName || item[rangeKey], departmentName: item.departmentName, departmentId: item.departmentId
      })), picker.groupWithDepartment) : null;
      // 芯片被同名选项替换时，旧点击不能按新序号解释。选中态变化不更换芯片。
      const previous = this.data.options || [];
      const keys = [];
      const options = items.map((item, index) => {
        const label = titles ? titles[index] : rangeKey ? item[rangeKey] : item;
        const departmentName = rangeKey && item.departmentName || '';
        const key = rangeKey ? JSON.stringify([item.id, item.value, item.workGroupId,
          item.departmentId, departmentName, item.originalName, label]) : item;
        keys.push(key);
        const same = previous[index] && this._choiceKeys && this._choiceKeys[index] === key;
        return {
          index, label, departmentName,
          choiceToken: same ? previous[index].choiceToken : ++nextChoiceToken,
          value: multiple ? item.value : index,
          selected: multiple && item.selected === true
        };
      });
      this._choiceKeys = keys;
      this.setData({ options });
    }
  },
  data: { options: [] },
  methods: {
    choose(event) {
      const { index, choiceToken, scopeVersion } = event.currentTarget.dataset;
      if (typeof index !== 'number' && (typeof index !== 'string' || !/^(0|[1-9]\d*)$/.test(index))) return;
      const value = Number(index);
      const options = this.data.options;
      if (!Number.isInteger(value) || !options[value] || options[value].choiceToken !== choiceToken) return;
      if (this.data.scopeVersion && scopeVersion !== this.data.scopeVersion) return;
      const detail = this.data.scopeVersion ? { scopeVersion } : {};
      if (this.data.multiple) {
        const values = options.filter((item, index) => index === value ? !item.selected : item.selected);
        this.triggerEvent('change', { ...detail, value: values.map(item => item.value) });
        return;
      }
      if (value !== this.data.value) this.triggerEvent('change', { ...detail, value: String(value) });
    }
  }
});
