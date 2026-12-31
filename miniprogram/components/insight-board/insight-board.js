const copy = require('../../locales/zh-CN/workspaceInsights');
let revision = 0;

function filterLayouts(model) {
  if (!model || !model.controls) return [];
  const domain = model.selection.domain;
  return model.controls.map(({ options }) => {
    if (options.length > 10) return '';
    // 保留短名单的平铺。活动或部门名称较长时，窄屏改由通用筛选行横滑。
    if ((domain === 'people' || domain === 'scoring') && options.length > 3
      && options.reduce((sum, item) => sum + item.label.length, 0) > 32) return '';
    return 'fit';
  });
}

Component({
  behaviors: [require('../../utils/operationEvents').use('!filter')],
  options: { styleIsolation: 'apply-shared', multipleSlots: true },
  properties: {
    title: String,
    model: { type: Object, value: null }
  },
  data: {
    open: copy.open, close: copy.close, empty: copy.empty, more: copy.more, less: copy.less,
    expanded: false, revision: 0
  },
  observers: {
    model(model) {
      const t = model && model.trend;
      const peak = t && t.points.reduce((best, day) => day.value > (best ? best.value : 0) ? day : best, null);
      const first = t && (t.future || model.selection.range < 0);
      const selected = !t || first ? 0 : t.points.length - 1;
      this.setData({
        revision: ++revision, expanded: false, selected, anchor: selected,
        layouts: filterLayouts(model),
        groups: model && model.comparison ? model.comparison.items.map((_, i) => i) : [],
        highlights: model && model.highlights ? model.highlights.map(({ label, value }) => ({
          key: label, layout: 'inline', items: [{ key: label, label, value, tone: 'blue' }]
        })) : [],
        period: t ? copy.period(t.start, t.end) : '',
        peak: peak ? copy.peak(peak.date, peak.value) : '',
        peakIndex: peak ? t.points.indexOf(peak) : -1,
        labels: t ? t.points.map(p => copy.point(p.date, p.value)) : []
      });
    }
  },
  methods: {
    toggle() {
      this.triggerEvent('change', { value: this.data.model ? null : {} });
    },
    changeDomain(event) {
      const { model, revision } = this.data;
      const { stamp, domain } = event.currentTarget.dataset;
      if (stamp !== revision || !model || !model.domains || domain === model.selection.domain) return;
      if (!model.domains.some(item => item.value === domain)) return;
      this.triggerEvent('change', { value: { ...model.selection, domain } });
    },
    filter(event) {
      const { model, revision } = this.data;
      if (!model || event.detail.scopeVersion !== revision) return;
      const field = model.controls.find(c => c.key === event.currentTarget.dataset.key);
      const option = field && field.options[event.detail.value];
      if (option) this.triggerEvent('change', { value: { ...model.selection, [field.key]: option.value } });
    },
    inspect(event) {
      const { revision, labels } = this.data;
      const { index, stamp } = event.currentTarget.dataset;
      if (stamp === revision && labels[index]) this.setData({ selected: index });
    },
    showMore() {
      this.setData({ expanded: !this.data.expanded });
    }
  }
});
