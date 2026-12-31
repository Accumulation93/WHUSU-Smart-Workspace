const copy = require('../../locales/zh-CN/scoringExtension');

Component({
  behaviors: [require('../../../../../utils/operationEvents').use('!')],
  options: { styleIsolation: 'apply-shared' },
  properties: {
    activities: { type: Array, value: [] },
    value: { type: String, value: '' },
    disabled: { type: Boolean, value: false },
    inlineLabel: { type: Boolean, value: false },
    standalone: { type: Boolean, value: false }
  },
  data: { copy, index: 0, selectedName: '' },
  observers: {
    'activities, value': function (activities, value) {
      const rows = activities || [];
      const index = rows.findIndex(row => row.id === value);
      this.setData({ index: Math.max(0, index), selectedName: index >= 0 ? rows[index].name : '' });
    }
  },
  methods: {
    change(event) {
      if (this.data.disabled) return;
      const row = this.data.activities[Number(event.detail.value)];
      if (row && row.id !== this.data.value) this.triggerEvent('change', { activityId: row.id });
    }
  }
});
