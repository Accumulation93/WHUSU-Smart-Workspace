Component({
  options: {
    multipleSlots: true,
    styleIsolation: 'shared'
  },

  properties: {
    // 带输入的窗口由各自正文提供高度。未指定时保持原有宿主兼容行为。
    keyboardHeight: {
      type: Number,
      value: -1,
      observer(value) {
        if (!this._portalActive) return;
        if (value < 0) this.bindPortalKeyboard();
        else {
          this.unbindPortalKeyboard();
          this.setPortalKeyboardHeight(value);
        }
      }
    }
  },

  data: {
    portalKeyboardHeight: 0
  },

  lifetimes: {
    attached() {
      this._portalActive = true;
      this.bindPortalKeyboard();
    },
    detached() {
      this._portalActive = false;
      this.unbindPortalKeyboard();
    }
  },

  pageLifetimes: {
    show() {
      this._portalActive = true;
      this.bindPortalKeyboard();
    },
    hide() {
      this._portalActive = false;
      this.unbindPortalKeyboard();
      if (this.data.portalKeyboardHeight !== 0) this.setData({ portalKeyboardHeight: 0 });
    }
  },

  methods: {
    setPortalKeyboardHeight(value) {
      const height = Number.isFinite(value) ? Math.max(0, value) : 0;
      if (height !== this.data.portalKeyboardHeight) this.setData({ portalKeyboardHeight: height });
    },

    bindPortalKeyboard() {
      if (this.data.keyboardHeight >= 0) {
        this.setPortalKeyboardHeight(this.data.keyboardHeight);
        return;
      }
      if (this._portalKeyboardHandler || typeof wx.onKeyboardHeightChange !== 'function') return;
      const handler = event => {
        if (!this._portalActive || this._portalKeyboardHandler !== handler) return;
        this.setPortalKeyboardHeight(Number(event && event.height));
      };
      this._portalKeyboardHandler = handler;
      wx.onKeyboardHeightChange(handler);
    },

    unbindPortalKeyboard() {
      const handler = this._portalKeyboardHandler;
      this._portalKeyboardHandler = null;
      if (handler && typeof wx.offKeyboardHeightChange === 'function') {
        wx.offKeyboardHeightChange(handler);
      }
    }
  }
});
