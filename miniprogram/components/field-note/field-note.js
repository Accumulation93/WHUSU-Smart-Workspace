'use strict';

const labels = require('../../locales/zh-CN/contactDirectory');

Component({
  behaviors: [require('../../utils/operationEvents').use('toggle')],
  options: { styleIsolation: 'apply-shared' },
  properties: {
    text: {
      type: String, value: '',
      observer() {
        if (!this._ready) return;
        this.setData({ expanded: false, long: false }, () => this.measure());
      }
    }
  },
  data: { long: false, expanded: false, expandLabel: labels.expand, collapseLabel: labels.collapse },
  lifetimes: {
    ready() { this._ready = true; this.measure(); },
    detached() { this._ready = false; }
  },
  pageLifetimes: { resize() { this.measure(); } },
  methods: {
    measure() {
      if (!this._ready) return;
      const text = this.data.text;
      // 只测内层完整文字。测不到行高时完整显示，不能出现读不到的说明。
      this.createSelectorQuery().select('.field-note-text')
        .fields({ size: true, computedStyle: ['line-height'] }, result => {
          if (!this._ready || this.data.text !== text) return;
          const lineHeight = parseFloat(result && result['line-height']);
          const long = !!(result && lineHeight > 0 && result.height > 3 * lineHeight + 1);
          if (long !== this.data.long) this.setData({ long, expanded: false });
        }).exec();
    },
    toggle() { this.setData({ expanded: !this.data.expanded }); }
  }
});
