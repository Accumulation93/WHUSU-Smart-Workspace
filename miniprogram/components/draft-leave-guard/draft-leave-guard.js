'use strict';

const appToast = require('../../utils/appToast');
const draftLeave = require('../../utils/draftLeave');

Component({
  properties: {
    title: String, message: String, confirmLabel: String, cancelLabel: String,
    active: { type: Boolean, value: true, observer(value) {
      if (this._attached && !this._hidden) this.setActive(value);
    } }
  },
  data: { armed: false },
  lifetimes: {
    attached() {
      this._attached = true;
      this.setActive(this.data.active !== false);
    },
    detached() {
      this._attached = false;
      this._afterRelease = null;
      this._asking = null;
      draftLeave.detach(this);
    }
  },
  pageLifetimes: {
    hide() {
      this._hidden = true;
      this.setActive(false);
    },
    show() {
      this._hidden = false;
      this.setActive(this.data.active !== false);
    }
  },
  methods: {
    setActive(enabled) {
      if (enabled) {
        if (draftLeave.active(this)) return;
        this._leaving = false;
        this._navigating = false;
        draftLeave.attach(this);
        if (!this.data.armed) this.setData({ armed: true });
        return;
      }
      // 还原原值时先关闭原生容器，不能把正在拦截返回的容器直接销毁。
      draftLeave.detach(this);
      this._afterRelease = null;
      this._asking = null;
      if (this.data.armed) {
        this._closing = true;
        this.setData({ armed: false });
      }
    },
    onEntered() {
      if (this.data.armed) this._closing = false;
    },
    onSystemBack() {
      if (this._closing) {
        this._closing = false;
        if (!this._leaving) return;
      }
      if (!draftLeave.active(this)) return;
      if (this._leaving) {
        wx.nextTick(() => this.finishLeave());
        return;
      }
      if (!this.data.armed) return;
      // 系统手势已消费容器，立即重新挂载以保护连续返回和取消后的草稿。
      this.setData({ armed: false }, () => {
        if (draftLeave.active(this) && !this._leaving) this.setData({ armed: true });
      });
      this.askToLeave();
    },
    async askToLeave() {
      if (!draftLeave.active(this) || this._asking || this._leaving) return;
      const request = {};
      this._asking = request;
      const answer = await appToast.showModal({
        title: this.data.title, content: this.data.message,
        confirmText: this.data.confirmLabel, cancelText: this.data.cancelLabel
      });
      if (this._asking !== request) return;
      this._asking = null;
      if (!answer.confirm || !draftLeave.active(this)) return;
      this.release();
    },
    release(afterRelease) {
      if (!draftLeave.active(this) || this._leaving) return;
      this._afterRelease = afterRelease;
      this._leaving = true;
      // 需等 afterleave，渲染回调时原生容器可能仍会消费下一次返回。
      this.setData({ armed: false });
    },
    finishLeave() {
      if (!this._leaving || this._navigating || !draftLeave.active(this)) return;
      this._navigating = true;
      if (this._afterRelease) {
        const next = this._afterRelease;
        this._afterRelease = null;
        next();
        return;
      }
      wx.navigateBack({
        delta: 1,
        fail: () => {
          if (!draftLeave.active(this)) return;
          this._leaving = false;
          this._navigating = false;
          this.setData({ armed: true });
          if (getCurrentPages().length === 1) wx.reLaunch({ url: '/subpackages/main/pages/portal/portal' });
          else appToast.showModal({ showCancel: false });
        }
      });
    }
  }
});
