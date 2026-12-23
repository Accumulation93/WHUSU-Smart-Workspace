'use strict';

const appToast = require('../../utils/appToast');
const draftLeave = require('../../utils/draftLeave');

Component({
  properties: { title: String, message: String, confirmLabel: String, cancelLabel: String },
  data: { armed: true },
  lifetimes: {
    attached() { draftLeave.attach(this); },
    detached() { this._afterRelease = null; draftLeave.detach(this); }
  },
  pageLifetimes: {
    hide() { this._afterRelease = null; draftLeave.detach(this); },
    show() {
      this._leaving = false;
      this._navigating = false;
      draftLeave.attach(this);
      if (!this.data.armed) this.setData({ armed: true });
    }
  },
  methods: {
    onSystemBack() {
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
      this._asking = true;
      const answer = await appToast.showModal({
        title: this.data.title, content: this.data.message,
        confirmText: this.data.confirmLabel, cancelText: this.data.cancelLabel
      });
      this._asking = false;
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
