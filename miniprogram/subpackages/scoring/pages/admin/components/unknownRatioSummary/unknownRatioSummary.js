'use strict';

const { unknownRatio } = require('../../../../../../locales/zh-CN/scoringExtension');
const dashboard = require('../../../../../../locales/zh-CN/scoreDashboard');
const admin = require('../../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/admin');

Component({
  behaviors: [require('../../../../../../utils/operationEvents').use('!updatePreview')],
  options: { styleIsolation: 'apply-shared' },
  properties: { rows: Array, count: Number, limits: Array },
  data: {
    expanded: false,
    preview: 2,
    expand: admin.copy_0addb950ff,
    collapse: admin.copy_5fd0089e2a,
    labels: unknownRatio.results,
    templatesLabel: dashboard.unknownTemplates,
    activityNote: dashboard.unknownActivityNote,
    unnamedTemplate: admin.copy_a3c996a525
  },
  observers: {
    rows() { if (this.data.expanded) this.setData({ expanded: false }); }
  },
  lifetimes: {
    attached() { this.updatePreview(wx.getWindowInfo && wx.getWindowInfo()); }
  },
  pageLifetimes: {
    resize(event) { this.updatePreview(event.size || event); }
  },
  methods: {
    updatePreview(size) {
      const preview = size && size.windowWidth >= 520 ? 4 : 2;
      if (preview !== this.data.preview) this.setData({ preview });
    },
    toggleTemplates() { this.setData({ expanded: !this.data.expanded }); }
  }
});
