const links = require('../../utils/personLinks');
const session = require('../../../../../utils/orgSession');
Component({
  behaviors: [require('../../../../../utils/operationEvents').use('open')],
  properties: { name: String, hrId: String, assignmentId: String, personId: String, reference: String, linkBatch: Number },
  data: { available: false },
  observers: { 'hrId, assignmentId, personId, reference, linkBatch': function() { if (this._visible) this.refresh(true); } },
  lifetimes: { attached() { this._visible = true; this.refresh(); }, detached() { this.clear(); } },
  pageLifetimes: { show() { this._visible = true; this.refresh(); }, hide() { this.clear(); } },
  methods: {
    clear() { this._visible = false; this._binding = null; this._generation = (this._generation || 0) + 1; this._target = null; this.setData({ available: false }); },
    async refresh(rebound) {
      const data = this.properties;
      const ref = data.reference ? { kind: 'reference', id: data.reference } : data.assignmentId ? { kind: 'assignment', id: data.assignmentId } : data.hrId ? { kind: 'hr', id: data.hrId } : data.personId ? { kind: 'person', id: data.personId } : null;
      // 成绩本地重排会重复通知原控件。只忽略同次查询中的同一引用，点击和重新显示始终复核。
      const batch = data.linkBatch;
      const prior = this._binding;
      if (rebound && batch && prior && prior.batch === batch && ref && prior.kind === ref.kind
        && prior.id === ref.id && session.isCurrent(this._scope)) return;
      const generation = this._generation = (this._generation || 0) + 1;
      this._binding = batch && ref ? { batch, kind: ref.kind, id: ref.id } : null;
      this._target = null; this.setData({ available: false });
      if (!ref) return;
      this._scope = session.getSnapshot();
      const target = await links.resolve(ref, () => {
        if (generation === this._generation) this._binding = null;
      });
      if (!this._visible || generation !== this._generation || !session.isCurrent(this._scope)) return;
      this._target = target; this.setData({ available: Boolean(target) });
      return target;
    },
    async open() {
      if (!this._target || !session.isCurrent(this._scope)) return;
      // 离开原业务前再次读取权限，目标页面仍独立授权。
      const target = await this.refresh();
      if (target && target === this._target && this._visible && session.isCurrent(this._scope)) links.open(target);
    }
  }
});
