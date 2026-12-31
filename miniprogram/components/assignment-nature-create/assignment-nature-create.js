Component({
  behaviors: [require('../../utils/operationEvents').use('save toggle touchField')],
  options: { styleIsolation: 'apply-shared' },
  properties: { copy: Object, allowed: Boolean, editing: Boolean, busy: Boolean, savedId: String, name: String, notice: String, fieldFocused: Boolean },
  methods: {
    touchField(e) {
      if (!this.data.busy && !this.data.savedId) this.triggerEvent('fieldtouch', { phase: e.type });
    },
    focusField(e) { this.triggerEvent('fieldfocus', { height: e.detail.height }); },
    blurField() { this.triggerEvent('fieldblur'); },
    keyboardField(e) { this.triggerEvent('fieldkeyboard', { height: e.detail.height }); },
    toggle() { if (!this.data.busy) this.triggerEvent('toggle'); },
    input(e) { if (!this.data.busy && !this.data.savedId) this.triggerEvent('namechange', { value: e.detail.value }); },
    save() { if (!this.data.busy && this.data.name) this.triggerEvent('save'); }
  }
});
