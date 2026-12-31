'use strict';

const appToast = require('../../utils/appToast');
const dialogFocus = require('../../utils/dialogFocus');

Component({
  behaviors: [require('../../utils/operationEvents').use('edit'), dialogFocus.dialogFocusBehavior],
  options: {
    styleIsolation: 'apply-shared',
    multipleSlots: false
  },
  properties: {
    loading: { type: Boolean, value: false },
    loadingText: { type: String, value: '' }
  },
  observers: {
    'loading, loadingText': function () {
      if (this._toastState && !this._hidden && !this.data.dialog) this.render(this._payload);
    }
  },
  data: {
    visible: false,
    text: '',
    state: 'info',
    dialog: null,
    blocking: false
  },
  lifetimes: {
    attached() {
      appToast.registerInstance(this);
      this.render(this._payload);
    },
    detached() {
      this._hidden = true;
      appToast.unregisterInstance(this);
    }
  },
  pageLifetimes: {
    show() {
      this._hidden = false;
      appToast.registerInstance(this);
      this.render(this._payload);
    },
    hide() {
      this._hidden = true;
      appToast.unregisterInstance(this);
      this._payload = null;
      this._draft = '';
      this.setData({ visible: false, dialog: null, dialogFieldScroll: {}, text: '' });
    }
  },
  methods: {
    render(payload) {
      if (this._toastState && this._toastState.host !== this) return;
      this._payload = payload || null;
      const dialog = payload && payload.dialog || null;
      if (!dialog || !this.data.dialog || this.data.dialog.id !== dialog.id) {
        dialogFocus.stop(this);
        this._draft = dialog && dialog.editable ? dialog.content : '';
      }
      const loading = !dialog && this.properties.loading && !(payload && payload.state === 'success');
      const visible = !dialog && (loading || !!(payload && payload.text));
      const text = loading ? this.properties.loadingText : visible ? String(payload.text) : '';
      const state = loading ? 'loading' : (payload && payload.state) || 'info';
      this.setData({
        visible,
        text,
        state,
        dialog,
        dialogFieldScroll: {},
        blocking: loading || !!(payload && payload.blocking)
      });
    },
    edit(e) {
      if (this.data.dialog && this.data.dialog.id === Number(e.currentTarget.dataset.id)) this._draft = e.detail.value;
    },
    respond(e) {
      const target = e.currentTarget.dataset;
      appToast.answerDialog(this, target.id, target.action, target.action === 'choose' ? Number(target.index) : this._draft);
    },
    // 遮罩层只拦截触摸移动，避免阻塞状态下还能拖动背后页面。
    noop() {}
  }
});
