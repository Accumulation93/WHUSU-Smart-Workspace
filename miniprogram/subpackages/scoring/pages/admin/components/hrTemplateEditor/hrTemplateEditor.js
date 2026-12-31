'use strict';

/**
 * 人事模板编辑器。
 *
 * 只负责呈现与交互：表单数据、语言资源由页面传下来，每一次改动都用
 * 一个 action 事件交回页面处理，避免把保存、校验、排序逻辑复制到组件里。
 * 拖动排序在组件内部完成（虚影与插入位置都在组件里），松手时只上报起止位置。
 */
const dialogFocus = require('../../../../../../utils/dialogFocus');
const editorBody = '#kb-hrTemplate';

function rowInsertionIndex(rects, touchY) {
  const index = rects.findIndex(rect => touchY < rect.top + rect.height / 2);
  return index < 0 ? rects.length : index;
}

function dragGhostTop(state) {
  const height = state.ghostHeight || 0;
  const offset = state.fingerOffset || 0;
  // 展开的字段可高于整个正文，但虚影只有一行，按虚影自身高度限制显示位置。
  const top = state.touchY - (height && offset > height ? height / 2 : offset);
  const viewport = state.viewport;
  return viewport ? Math.max(viewport.top, Math.min(viewport.bottom - height, top)) : top;
}

Component({
  behaviors: [require('../../../../../../utils/operationEvents').use('!cancelReveal emit endRowDrag moveRowDrag noop onDragEnd onDragMove onEditorLineChange onFieldInput onTemplateInput queryRects resetRowDrag revealField scrollEditorTo startRowDrag'), dialogFocus.dialogFocusBehavior],
  options: {
    styleIsolation: 'apply-shared',
    multipleSlots: false
  },

  properties: {
    form: { type: Object, value: null },
    localeCopy: { type: Object, value: {} },
    hrTemplateCopy: { type: Object, value: {} },
    editModeOptions: { type: Array, value: [] },
    fieldTypeOptions: { type: Array, value: [] },
    numberRuleOptions: { type: Array, value: [] },
    dirty: { type: Boolean, value: false },
    formError: { type: String, value: '' },
    saving: { type: Boolean, value: false },
    importing: { type: Boolean, value: false }
  },

  data: {
    dragIndex: -1,
    dragInsertIndex: -1,
    optionDragFieldIndex: -1,
    optionDragIndex: -1,
    ghostVisible: false,
    ghostTop: 0,
    ghostLeft: 0,
    ghostWidth: 0,
    ghostLabel: ''
  },

  lifetimes: {
    detached() {
      this._drag = null;
      this._revealRequest = null;
    }
  },

  pageLifetimes: {
    hide() {
      this._revealRequest = null;
      if (this._drag) this.endRowDrag(true);
    }
  },

  methods: {
    noop() {},

    scrollEditorTo(value) {
      const top = Math.max(0, Math.round(value));
      const previous = this.data.dialogFieldScroll && this.data.dialogFieldScroll.hrTemplate;
      this.setData({ 'dialogFieldScroll.hrTemplate': previous === top ? top + 0.1 : top });
    },

    // 先等待新字段、排序或错误信息落到视图层。定位只在编辑器自己的滚动区内生效。
    revealField(fieldId) {
      const request = this._revealRequest = {};
      dialogFocus.stop(this);
      wx.nextTick(() => {
        if (request !== this._revealRequest || this._drag) return;
        if (!fieldId) {
          this.scrollEditorTo(0);
          return;
        }
        const query = this.createSelectorQuery();
        query.select(editorBody).fields({ rect: true, scrollOffset: true });
        query.selectAll('.hr-template-field-item').boundingClientRect();
        query.exec(([body, rows]) => {
          if (request !== this._revealRequest || this._drag || !body || !rows) return;
          const row = rows.find(item => item.id === 'hr-template-field-' + fieldId);
          if (row) this.scrollEditorTo((body.scrollTop || 0) + row.top - body.top - 6);
        });
      });
    },

    cancelReveal() {
      this._revealRequest = null;
    },

    emit(action, detail) {
      this.triggerEvent('action', Object.assign({ action }, detail || {}));
    },

    onTemplateInput(e) {
      this.emit('template-input', { field: String(e.currentTarget.dataset.field || ''), value: e.detail.value });
    },

    // 输入法高度不变时，多行输入继续增高也需要重新检查当前字段和正文边界。
    onEditorLineChange(e) {
      if (!this._drag) this.onDialogFieldLineChange(e);
    },

    onEditModeChange(e) {
      this.emit('edit-mode-change', { value: Number(e.detail.value) });
    },

    onFieldInput(e) {
      this.emit('field-input', {
        index: Number(e.currentTarget.dataset.index),
        field: String(e.currentTarget.dataset.field || ''),
        value: e.detail.value
      });
    },

    onFieldTypeChange(e) {
      this.emit('field-type-change', { index: Number(e.currentTarget.dataset.index), value: Number(e.detail.value) });
    },

    onFieldRequiredChange(e) {
      this.emit('field-required-change', {
        index: Number(e.currentTarget.dataset.index),
        value: e.detail.value
      });
    },

    onNumberRuleChange(e) {
      this.emit('number-rule-change', { index: Number(e.currentTarget.dataset.index), value: Number(e.detail.value) });
    },

    onFieldAllowDecimalChange(e) {
      this.emit('field-decimal-change', {
        index: Number(e.currentTarget.dataset.index),
        value: e.detail.value
      });
    },

    onToggleField(e) {
      this.emit('toggle-field', { fieldId: String(e.currentTarget.dataset.fieldId || '') });
    },

    onMoveField(e) {
      this.emit('move-field', {
        index: Number(e.currentTarget.dataset.index),
        dir: Number(e.currentTarget.dataset.dir)
      });
    },

    onRemoveField(e) {
      this.emit('remove-field', { index: Number(e.currentTarget.dataset.index) });
    },

    onRemoveOption(e) {
      this.emit('remove-option', {
        index: Number(e.currentTarget.dataset.index),
        optionIndex: Number(e.currentTarget.dataset.optionIndex)
      });
    },

    onDedupeOptions(e) {
      this.emit('dedupe-options', { index: Number(e.currentTarget.dataset.index) });
    },

    /** 选项：上移 / 下移一格。 */
    onMoveOption(e) {
      this.emit('option-move', {
        index: Number(e.currentTarget.dataset.index),
        optionIndex: Number(e.currentTarget.dataset.optionIndex),
        dir: Number(e.currentTarget.dataset.dir)
      });
    },

    onToggleOptionsExpand(e) {
      this.emit('option-toggle-expand', { index: Number(e.currentTarget.dataset.index) });
    },

    onAddField() {
      this.emit('add-field');
    },

    onImportFields() {
      this.emit('import-fields');
    },

    onSave() {
      this.emit('save');
    },

    onCancel() {
      this.emit('cancel');
    },

    /**
     * 通用行拖动：资料项行与选项行共用一套手势。
     * 手柄自己拦住触摸，所以拖动期间页面不跟手滚动；手指到边缘时再程序化翻页。
     */
    startRowDrag(config) {
      if (this._drag || !Number.isFinite(config.touchY)) return;
      const touchY = config.touchY;
      this.cancelReveal();
      dialogFocus.stop(this);
      const state = this._drag = Object.assign({}, config, { fields: this.data.form.fields });
      this._dragLastFrame = 0;
      this.createSelectorQuery().select(editorBody).boundingClientRect(body => {
        if (this._drag === state) state.viewport = body;
      }).exec();
      this.setData({
        dragIndex: config.kind === 'field' ? config.index : -1,
        optionDragFieldIndex: config.kind === 'option' ? config.fieldIndex : -1,
        optionDragIndex: config.kind === 'option' ? config.index : -1,
        dragInsertIndex: config.visibleIndex,
        ghostVisible: false,
        ghostLabel: String(config.label == null ? '' : config.label)
      });
      this.queryRects(config.selector, (rects) => {
        const rect = rects[config.visibleIndex];
        if (state.ending || !rect) return;
        state.fingerOffset = Math.max(0, touchY - rect.top);
        this.setData({
          ghostVisible: true,
          ghostTop: dragGhostTop(state),
          ghostLeft: rect.left,
          ghostWidth: rect.width
        }, () => {
          if (this._drag !== state || state.ending) return;
          this.createSelectorQuery().select('.hr-field-drag-ghost').boundingClientRect(ghost => {
            if (this._drag !== state || state.ending || !ghost || !ghost.height) return;
            state.ghostHeight = ghost.height;
            const ghostTop = dragGhostTop(state);
            if (ghostTop !== this.data.ghostTop) this.setData({ ghostTop });
          }).exec();
        });
      });
    },

    queryRects(selector, callback) {
      const state = this._drag;
      this.createSelectorQuery().selectAll(selector).boundingClientRect((rects) => {
        if (state !== this._drag) return;
        callback((rects || []).filter((rect) => {
          if (!this._drag.filterKey) return true;
          return String(rect.dataset && rect.dataset[this._drag.filterKey]) === String(this._drag.filterValue);
        }));
      }).exec();
    },

    moveRowDrag(e) {
      const state = this._drag;
      if (!state || state.ending) return;
      const touch = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]);
      if (!touch || !Number.isFinite(touch.clientY)) return;
      const touchY = touch.clientY;
      state.touchY = touchY;
      const now = Date.now();
      if (this._dragLastFrame && now - this._dragLastFrame < 33) return;
      this._dragLastFrame = now;

      const viewport = state.viewport;
      if (viewport) {
        const edge = Math.min(70, (viewport.bottom - viewport.top) * 0.22);
        let delta = 0;
        if (touchY < viewport.top + edge) {
          delta = -Math.round(6 * Math.min((viewport.top + edge - touchY) / edge, 3));
        } else if (touchY > viewport.bottom - edge) {
          delta = Math.round(6 * Math.min((touchY - viewport.bottom + edge) / edge, 3));
        }
        if (delta) {
          this.createSelectorQuery().select(editorBody).scrollOffset((scroll) => {
            if (this._drag !== state || state.ending || !scroll) return;
            // 读滚动位置期间手指可能已经离开当前边缘，不能再按旧方向翻页。
            if (delta < 0 ? state.touchY >= viewport.top + edge : state.touchY <= viewport.bottom - edge) return;
            this.scrollEditorTo(Number(scroll.scrollTop || 0) + delta);
          }).exec();
        }
      }

      this.queryRects(state.selector, (rects) => {
        if (state.ending || !rects.length) return;
        const insertIndex = rowInsertionIndex(rects, state.touchY);
        const ghostTop = dragGhostTop(state);
        const update = {};
        if (insertIndex !== this.data.dragInsertIndex) update.dragInsertIndex = insertIndex;
        if (ghostTop !== this.data.ghostTop) update.ghostTop = ghostTop;
        if (Object.keys(update).length) this.setData(update);
      });
    },

    endRowDrag(cancelled, touchY) {
      const state = this._drag;
      if (!state || (state.ending && !cancelled)) return;
      if (cancelled) {
        this.resetRowDrag();
        return;
      }
      // 最后一帧可能被节流，或自动滚动已改变各行位置。松手时再量一次，取消不落位。
      state.ending = true;
      if (Number.isFinite(touchY)) state.touchY = touchY;
      this.queryRects(state.selector, rects => {
        this.resetRowDrag();
        const fields = this.data.form && this.data.form.fields;
        if (fields !== state.fields || !rects[state.visibleIndex]) return;
        const insertIndex = rowInsertionIndex(rects, state.touchY);
        const toIndex = insertIndex > state.visibleIndex ? insertIndex - 1 : insertIndex;
        if (toIndex === state.visibleIndex) return;
        if (state.kind === 'field') {
          this.emit('field-drop', { fromIndex: state.index, toIndex, fieldId: state.fieldId });
        } else {
          this.emit('option-drop', { index: state.fieldIndex, fromIndex: state.index, toIndex });
        }
      });
    },

    resetRowDrag() {
      this._drag = null;
      this.setData({
        dragIndex: -1,
        optionDragFieldIndex: -1,
        optionDragIndex: -1,
        dragInsertIndex: -1,
        ghostVisible: false,
        ghostLabel: ''
      });
    },

    /** 资料项行：长按排序。 */
    onHandleLongPress(e) {
      const index = Number(e.currentTarget.dataset.index);
      const fields = (this.data.form && this.data.form.fields) || [];
      if (Number.isNaN(index) || !fields[index]) return;
      const touch = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]);
      this.startRowDrag({
        kind: 'field',
        selector: '.hr-template-field-item',
        index,
        visibleIndex: index,
        fieldId: String(fields[index].id),
        label: fields[index].label,
        touchY: touch && touch.clientY
      });
    },

    /** 选项行：长按排序（只在展开全部时提供手柄）。 */
    onOptionHandleLongPress(e) {
      const fieldIndex = Number(e.currentTarget.dataset.index);
      const optionIndex = Number(e.currentTarget.dataset.optionIndex);
      const fields = (this.data.form && this.data.form.fields) || [];
      const field = fields[fieldIndex];
      if (!field || Number.isNaN(optionIndex)) return;
      const view = field.optionsViewList || [];
      const visibleIndex = view.findIndex((item) => Number(item.index) === optionIndex);
      if (visibleIndex < 0) return;
      const touch = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]);
      this.startRowDrag({
        kind: 'option',
        selector: '.hr-template-option-row',
        index: optionIndex,
        fieldIndex,
        visibleIndex,
        filterKey: 'fieldIndex',
        filterValue: fieldIndex,
        label: view[visibleIndex].text,
        touchY: touch && touch.clientY
      });
    },

    onDragMove(e) {
      this.moveRowDrag(e);
    },

    onDragEnd(event) {
      const touch = event && event.changedTouches && event.changedTouches[0];
      this.endRowDrag(event && event.type === 'touchcancel', touch && touch.clientY);
    }
  }
});
