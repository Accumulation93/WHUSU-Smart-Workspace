'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const { dialogFields, pageFields } = require('../../scripts/dialog-fields');

const root = path.resolve(__dirname, '../../miniprogram');
const read = name => fs.readFileSync(path.resolve(root, name), 'utf8');

function runtime() {
  const wx = { getWindowInfo: () => ({ windowHeight: 800 }) };
  const pending = new Map();
  const context = {
    wx, module: { exports: {} },
    setTimeout(fn, delay) { pending.set(fn, delay); return fn; },
    clearTimeout(fn) { pending.delete(fn); }
  };
  function settle() {
    for (const [fn] of [...pending].sort((a, b) => a[1] - b[1])) {
      if (pending.delete(fn)) fn();
    }
  }
  vm.runInNewContext(read('utils/dialogFocus.js'), context);
  const focus = context.module.exports;
  function load(name) {
    let component;
    const local = createRequire(path.join(root, name + '.js'));
    vm.runInNewContext(read(name + '.js'), {
      wx, Component(value) { component = value; },
      require(id) { return id.endsWith('/dialogFocus') ? focus : local(id); }
    });
    return component;
  }
  return { load, settle, methods: focus.dialogFocusBehavior.methods };
}

test('内嵌工作角色性质只转交输入框的手势和高度，失焦后忽略迟到的事件', () => {
  const { load, settle, methods } = runtime();
  const component = 'components/assignment-nature-create/assignment-nature-create';
  const field = pageFields(read(component + '.wxml'))[0];
  const { attrs } = dialogFields(read('subpackages/scoring/pages/admin/adminWorkbenchContent.wxml'))
    .find(row => row.name === 'assignment-nature-create');
  const host = {
    ...methods, data: { dialogBodyInset: { member: 0 }, dialogTouchFocusId: '' },
    createSelectorQuery() {},
    setData(patch) {
      if ('dialogBodyInset.member' in patch) this.data.dialogBodyInset.member = patch['dialogBodyInset.member'];
      if ('dialogTouchFocusId' in patch) this.data.dialogTouchFocusId = patch.dialogTouchFocusId;
    }
  };
  const currentTarget = { id: attrs.id, dataset: { kb: attrs['data-kb'], kbChild: attrs['data-kb-child'] } };
  const child = {
    ...load(component).methods, data: {},
    triggerEvent(name, detail) {
      if (detail) assert.deepEqual(Object.keys(detail), [name === 'fieldtouch' ? 'phase' : 'height']);
      host[attrs['bind:' + name]]({ currentTarget, detail });
    }
  };
  const send = (name, height) => child[field.attrs[name]]({ type: name.slice(4), detail: { height, value: 'private' } });
  const first = { id: 'field-member-0', dataset: { kb: 'member' } };
  host.onDialogFieldFocus({ currentTarget: first, detail: { height: 290 } });
  host.onDialogFieldTouchStart({ target: currentTarget });
  assert(!host._dialogTouch);
  child.data.busy = true;
  send('bindtouchstart');
  assert(!host._dialogTouch);
  child.data.busy = false;
  send('bindtouchstart');
  host.onDialogFieldBlur({ currentTarget: first });
  send('bindtouchend');
  send('bindtap');
  assert.equal(host.data.dialogTouchFocusId, attrs.id);
  send('bindfocus', 0);
  assert.equal(host.data.dialogBodyInset.member, 290);
  assert(field.classes.includes('field-input'));
  assert.equal(host._dialogFocus.selector, '#' + attrs.id + ' >>> .field-input');
  send('bindkeyboardheightchange', 315);
  assert.equal(host.data.dialogBodyInset.member, 315);
  send('bindblur', 0);
  send('bindkeyboardheightchange', 312);
  settle();
  assert.equal(host.data.dialogBodyInset.member, 0);
  assert.equal(host.data.dialogTouchFocusId, '');
});

test('人事模板按行定位，从原字段轻点到另一行时保留高度，长按、取消和滑动不转交焦点', () => {
  const { settle, methods } = runtime();
  const source = read('subpackages/scoring/pages/admin/components/hrTemplateEditor/hrTemplateEditor.wxml');
  const field = dialogFields(source).find(row => row.attrs['data-field'] === 'hint');
  const host = field.ancestors.find(node => node.classes.includes('ui-dialog-scroll-content'));
  const editor = {
    ...methods, data: { dialogBodyInset: {}, dialogTouchFocusId: '' },
    createSelectorQuery() {},
    setData(patch) {
      if ('dialogBodyInset.hrTemplate' in patch) this.data.dialogBodyInset.hrTemplate = patch['dialogBodyInset.hrTemplate'];
      if ('dialogTouchFocusId' in patch) this.data.dialogTouchFocusId = patch.dialogTouchFocusId;
    }
  };
  const row = index => ({ id: field.attrs.id.replace('{{index}}', String(index)), dataset: { kb: field.attrs['data-kb'] } });
  const send = (type, timeStamp, target = row(12)) => editor[host.attrs['bind' + type]]({ target, timeStamp });
  const focus = index => vm.runInNewContext(field.attrs.focus.slice(2, -2), { ...editor.data, index });
  editor[field.attrs.bindfocus]({ currentTarget: row(2), detail: { height: 280 } });
  send('touchstart', 0, { ...row(12), dataset: { kb: 'hrTemplate', kbDisabled: true } });
  assert(!editor._dialogTouch);
  send('touchstart', 5);
  send('touchend', 380);
  send('tap', 390);
  assert(!focus(12));
  send('touchstart', 400);
  send('touchcancel', 450);
  send('tap', 470);
  assert(!focus(12));
  send('touchstart', 500);
  send('touchend', 550);
  settle();
  assert(!focus(12));
  editor[field.attrs.bindblur]({ currentTarget: row(2) });
  send('touchstart', 900);
  send('touchend', 970);
  send('tap', 980);
  assert.equal(editor.data.dialogBodyInset.hrTemplate, 280);
  assert(!focus(2) && focus(12));
  editor[field.attrs.bindfocus]({ currentTarget: row(12), detail: { height: 0 } });
  assert.equal(editor._dialogFocus.id, row(12).id);
  assert.equal(editor.data.dialogBodyInset.hrTemplate, 280);
  editor[field.attrs.bindblur]({ currentTarget: row(12) });
  settle();
  assert(!focus(12));
  assert.equal(editor.data.dialogBodyInset.hrTemplate, 0);
});

test('人事模板的三种多行输入与底栏共用当前弹窗高度，拖动时忽略换行', () => {
  const { load, settle, methods } = runtime();
  const component = 'subpackages/scoring/pages/admin/components/hrTemplateEditor/hrTemplateEditor';
  const source = read(component + '.wxml');
  const fields = dialogFields(source).filter(row => row.name === 'textarea');
  assert.equal(fields.length, 3);
  assert(source.includes("{{dialogBodyInset.hrTemplate ? 'hr-template-editor-typing'"));
  assert(source.includes("{{dialogBodyInset.hrTemplate ? 'hr-template-editor-actions-typing'"));
  const editor = {
    ...methods, ...load(component).methods, data: { dialogBodyInset: {} },
    createSelectorQuery() {},
    setData(patch) { this.data.dialogBodyInset.hrTemplate = patch['dialogBodyInset.hrTemplate']; }
  };
  for (const { attrs } of fields) {
    const currentTarget = { id: attrs.id, dataset: { kb: attrs['data-kb'] } };
    editor[attrs.bindfocus]({ currentTarget, detail: { height: 302 } });
    assert.equal(editor.data.dialogBodyInset.hrTemplate, 302);
    editor[attrs.bindlinechange]({ currentTarget, detail: { height: 90, lineCount: 5 } });
    assert.equal(editor._dialogFocus.tail, 18);
    editor._drag = {};
    editor[attrs.bindlinechange]({ currentTarget, detail: { height: 100, lineCount: 5 } });
    assert.equal(editor._dialogFocus.tail, 18);
    editor._drag = null;
    editor[attrs.bindblur]({ currentTarget });
    settle();
    assert.equal(editor.data.dialogBodyInset.hrTemplate, 0);
  }
});

test('签名颜色工具仅收到聚焦高度也会让位，键盘变化与失焦都恢复正确高度', () => {
  const { load, settle, methods } = runtime();
  const component = 'subpackages/audit/components/signaturePad/signaturePad';
  const { attrs } = dialogFields(read(component + '.wxml'))[0];
  const definition = load(component);
  const pad = {
    ...methods, ...definition.methods, data: { dialogBodyInset: {} },
    _rect: { top: 110 }, createSelectorQuery() {},
    setData(patch) {
      for (const [key, value] of Object.entries(patch)) {
        if (key === 'dialogBodyInset.ink') {
          this.data.dialogBodyInset.ink = value;
          definition.observers[key].call(this, value);
        } else this.data[key] = value;
      }
    }
  };
  const currentTarget = { id: attrs.id, dataset: { kb: attrs['data-kb'] } };
  const send = (key, height) => pad[attrs[key]]({ currentTarget, detail: { height } });
  send('bindfocus', 300);
  assert.equal(pad.data.keyboardPanelMax, 378);
  send('bindkeyboardheightchange', 340);
  assert.equal(pad.data.keyboardPanelMax, 338);
  send('bindblur', 0);
  send('bindkeyboardheightchange', 360);
  settle();
  assert.equal(pad.data.keyboardPanelMax, 0);
});
