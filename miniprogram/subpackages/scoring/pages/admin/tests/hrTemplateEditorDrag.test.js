'use strict';

/*
 * 模板编辑器组件：拖动排序的落位计算。
 * 验证嵌套选项的事件下标、长按拖动、手指落点和松手后的上报，
 * 自动翻页与真机手感仍以手机/Pad 现场验收为准。
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { loopFixture } = require('../../../../../../scripts/lib/wxmlLoopFixture');
const { dialogFields } = require('../../../../../../scripts/dialog-fields');

const componentFile = path.resolve(__dirname, '../components/hrTemplateEditor/hrTemplateEditor.js');

function loadComponent(focusRuntime) {
  let definition = null;
  const localRequire = require('node:module').createRequire(componentFile);
  const sandboxWx = {
    nextTick: fn => fn(),
    pageScrollTo() { assert.fail('不得滚动根页面'); }
  };
  vm.runInNewContext(fs.readFileSync(componentFile, 'utf8'), {
    module: { exports: {} },
    Component: (value) => { definition = value; return value; },
    require: name => focusRuntime && name.endsWith('/utils/dialogFocus') ? focusRuntime : localRequire(name),
    wx: sandboxWx,
    Date,
    Object,
    Number,
    String
  }, { filename: componentFile });
  return { definition, wx: sandboxWx };
}

function createInstance(definition, rects, overrides) {
  const events = [];
  const settings = overrides || {};
  const instance = {
    data: {
      dialogFieldScroll: {},
      dragIndex: -1,
      dragInsertIndex: -1,
      optionDragFieldIndex: -1,
      optionDragIndex: -1,
      ghostVisible: false,
      ghostTop: 0,
      ghostLeft: 0,
      ghostWidth: 0,
      ghostLabel: '',
      form: settings.form || {
        fields: [
          { id: 'f1', label: '第一个' },
          { id: 'f2', label: '第二个' },
          { id: 'f3', label: '第三个' },
          { id: 'f4', label: '第四个' }
        ]
      }
    },
    setData(patch, done) {
      Object.assign(this.data, patch);
      if (Object.hasOwn(patch, 'dialogFieldScroll.hrTemplate')) this.data.dialogFieldScroll.hrTemplate = patch['dialogFieldScroll.hrTemplate'];
      if (done) done();
    },
    triggerEvent(name, detail) {
      events.push({ name, detail });
    },
    createSelectorQuery() {
      return {
        selectAll() {
          return {
            boundingClientRect(callback) {
              callback(rects);
              return { exec() {} };
            }
          };
        },
        select(name) {
          if (name === '.hr-field-drag-ghost') {
            return {
              boundingClientRect(callback) {
                callback({ height: 40 });
                return { exec() {} };
              }
            };
          }
          assert.equal(name, '#kb-hrTemplate');
          return {
            boundingClientRect(callback) {
              callback({top: 80, bottom: 580});
              return {exec() {}};
            },
            scrollOffset(callback) {
              callback({scrollTop: settings.scrollTop || 0});
              return {exec() {}};
            }
          };
        }
      };
    }
  };
  Object.assign(instance, definition.methods);
  return { instance, events };
}

const RECTS = [
  { top: 100, height: 80, left: 20, width: 300 },
  { top: 190, height: 80, left: 20, width: 300 },
  { top: 280, height: 80, left: 20, width: 300 },
  { top: 370, height: 80, left: 20, width: 300 }
];

test('长按手柄进入拖动，松手按手指位置上报落位', () => {
  const { definition } = loadComponent();
  const { instance, events } = createInstance(definition, RECTS);
  instance.onHandleLongPress({ currentTarget: { dataset: { index: 0 } }, touches: [{ clientY: 120 }] });
  assert.equal(instance.data.dragIndex, 0);
  assert.equal(instance.data.ghostVisible, true);
  assert.equal(instance.data.ghostTop, 100);
  assert.equal(instance.data.ghostWidth, 300);

  instance.onDragMove({ touches: [{ clientY: 330 }] });
  assert.equal(instance.data.dragInsertIndex, 3, '越过第三项中线后插入位置应落在其后');

  instance.onDragEnd();
  assert.equal(instance.data.dragIndex, -1);
  assert.equal(instance.data.ghostVisible, false);
  assert.equal(events.length, 1);
  assert.equal(events[0].name, 'action');
  assert.deepEqual(JSON.parse(JSON.stringify(events[0].detail)),
    { action: 'field-drop', fromIndex: 0, toIndex: 2, fieldId: 'f1' });
});

test('边缘拖动只翻编辑器正文，中段手势不触发滚动，手势取消不改顺序', () => {
  const { definition } = loadComponent();
  for (const [y, sign] of [[90, -1], [300, 0], [570, 1]]) {
    const { instance, events } = createInstance(definition, RECTS, { scrollTop: 400 });
    instance.onHandleLongPress({ currentTarget: { dataset: { index: 3 } }, touches: [{ clientY: 380 }] });
    instance.onDragMove({ touches: [{ clientY: y }] });
    const top = instance.data.dialogFieldScroll.hrTemplate;
    if (!sign) assert.equal(top, undefined);
    else assert.equal(Math.sign(top - 400), sign);
    instance.onDragEnd({type: 'touchcancel'});
    assert.equal(events.length, 0);
    assert.equal(instance.data.ghostVisible, false);
  }
});

test('新增、校验、重新定位同一项均只滚动编辑器，手势和卸载取消迟到定位', () => {
  const { definition, wx } = loadComponent();
  const { instance } = createInstance(definition, RECTS);
  const callbacks = [];
  instance.createSelectorQuery = () => ({
    select(name) { assert.equal(name, '#kb-hrTemplate'); return { fields() {} }; },
    selectAll(name) { assert.equal(name, '.hr-template-field-item'); return { boundingClientRect() {} }; },
    exec(callback) { callbacks.push(() => callback([{ top: 100, scrollTop: 300 }, [{ id:'hr-template-field-a', top: 250 }]])); }
  });
  instance.revealField('a');
  callbacks.shift()();
  assert.equal(instance.data.dialogFieldScroll.hrTemplate, 444);
  instance.revealField('a');
  callbacks.shift()();
  assert.equal(instance.data.dialogFieldScroll.hrTemplate, 444.1);
  instance.revealField('');
  assert.equal(instance.data.dialogFieldScroll.hrTemplate, 0);
  instance.revealField('a');
  instance.cancelReveal();
  callbacks.shift()();
  assert.equal(instance.data.dialogFieldScroll.hrTemplate, 0);
  wx.nextTick = fn => callbacks.push(fn);
  instance.revealField('a');
  definition.lifetimes.detached.call(instance);
  callbacks.shift()();
  assert.equal(callbacks.length, 0);
});

test('没有长按就不会产生拖动状态', () => {
  const { definition } = loadComponent();
  const { instance, events } = createInstance(definition, RECTS);
  instance.onDragMove({ touches: [{ clientY: 300 }] });
  instance.onDragEnd();
  assert.equal(instance.data.dragIndex, -1);
  assert.equal(events.length, 0);
});

test('键盘初次定位结束后多行输入继续变高，只滚动当前弹窗，失焦后忽略旧事件', () => {
  const timers = new Set();
  const runtime = {
    module: { exports: {} },
    wx: { getWindowInfo: () => ({ windowHeight: 758 }) },
    setTimeout(callback) { timers.add(callback); return callback; },
    clearTimeout(callback) { timers.delete(callback); }
  };
  const flush = () => Array.from(timers).forEach(fn => { timers.delete(fn); fn(); });
  const focusFile = path.resolve(__dirname, '../../../../../utils/dialogFocus.js');
  vm.runInNewContext(fs.readFileSync(focusFile, 'utf8'), runtime, { filename: focusFile });
  const { definition } = loadComponent(runtime.module.exports);
  const source = fs.readFileSync(path.join(path.dirname(componentFile), 'hrTemplateEditor.wxml'), 'utf8');
  const areas = dialogFields(source).filter(node => node.name === 'textarea');
  assert.equal(areas.length, 3);
  for (const { attrs } of areas) {
    const { instance } = createInstance(definition, RECTS);
    Object.assign(instance, ...definition.behaviors.map(behavior => behavior.methods));
    const id = attrs.id.replace('{{index}}', '1');
    const currentTarget = { id, dataset: { kb: attrs['data-kb'] } };
    const box = { top: 300, bottom: 340 };
    instance.createSelectorQuery = () => ({
      select(name) { assert.ok(name === '#kb-hrTemplate' || name === '#' + id); return this; },
      fields() {}, boundingClientRect() {},
      exec(done) { done([{ top: 150, bottom: 360, scrollTop: 100 }, box]); }
    });
    instance[attrs.bindfocus]({ currentTarget, detail: { height: 320 } });
    flush();
    assert.equal(instance.data.dialogFieldScroll.hrTemplate, undefined);
    box.bottom = 410;
    const lineChange = instance[attrs.bindlinechange];
    if (lineChange) lineChange.call(instance, { currentTarget });
    flush();
    assert.equal(instance.data.dialogFieldScroll.hrTemplate, 160, id + ' 新增行应进入正文可见范围');
    instance[attrs.bindblur]({ currentTarget });
    const pending = Array.from(timers);
    lineChange.call(instance, { currentTarget });
    assert.deepEqual(Array.from(timers), pending, '失焦后不因旧换行事件重新定位');
    flush();
    assert.equal(timers.size, 0);
    assert.equal(instance.data.dialogFieldScroll.hrTemplate, 160);
  }
});

test('从边缘移回正文后，先前的滚动回调不能再把列表向下推', () => {
  const { instance } = createInstance(loadComponent().definition, RECTS);
  instance.onHandleLongPress({ currentTarget: { dataset: { index: 0 } }, touches: [{ clientY: 120 }] });
  const query = instance.createSelectorQuery;
  let receive;
  instance.createSelectorQuery = () => ({
    ...query(),
    select() { return { scrollOffset(fn) { receive = fn; return { exec() {} }; } }; }
  });
  instance.onDragMove({ touches: [{ clientY: 570 }] });
  instance.onDragMove({ touches: [{ clientY: 300 }] });
  receive({ scrollTop: 200 });
  assert.equal(instance.data.dialogFieldScroll.hrTemplate, undefined);
  instance.onDragEnd({ type: 'touchcancel' });
});

test('松手越过最后一行，按最新视口位置落位，不能沿用节流前的结果', () => {
  const { instance, events } = createInstance(loadComponent().definition, RECTS);
  instance.onHandleLongPress({ currentTarget: { dataset: { index: 0 } }, touches: [{ clientY: 120 }] });
  instance.onDragMove({ touches: [{ clientY: 230 }] });
  instance._dragLastFrame = Date.now();
  instance.onDragMove({ touches: [{ clientY: 350 }] });
  instance.onDragEnd({ type: 'touchend', changedTouches: [{ clientY: 420 }] });
  assert.equal(events.length, 1);
  assert.equal(events[0].detail.toIndex, 3);
});

test('展开资料项高于滚动正文时，单行虚影随手柄移动并停在正文内', () => {
  const { instance } = createInstance(loadComponent().definition, [{ ...RECTS[0], height: 800 }]);
  instance.onHandleLongPress({ currentTarget: { dataset: { index: 0 } }, touches: [{ clientY: 205 }] });
  instance.onDragMove({ touches: [{ clientY: 330 }] });
  assert.equal(instance.data.ghostTop, 310);
  instance._dragLastFrame = 0;
  instance.onDragMove({ touches: [{ clientY: 590 }] });
  assert.equal(instance.data.ghostTop, 540);
  instance.onDragEnd({ type: 'touchcancel' });
  assert.equal(instance.data.ghostVisible, false);
});

test('没有视口坐标时不能用页面坐标拖动或排序', () => {
  const { instance, events } = createInstance(loadComponent().definition, RECTS);
  instance.onHandleLongPress({ currentTarget: { dataset: { index: 1 } }, touches: [{ pageY: 370 }] });
  assert.equal(instance.data.dragIndex, -1);
  instance.onHandleLongPress({ currentTarget: { dataset: { index: 1 } }, touches: [{ clientY: 200 }] });
  instance.onDragMove({ touches: [{ pageY: 1000 }] });
  instance.onDragEnd({ type: 'touchend', changedTouches: [{ pageY: 1000 }] });
  assert.equal(events.length, 0);
});

test('拖动选项结束时重新测量本组，晚到的查询和取消都不能改动另一个字段', () => {
  const fields = ['a', 'b'].map(id => ({
    id, optionsViewList: [0, 1, 2].map(index => ({ text: id + index, index }))
  }));
  const rects = fields.flatMap((field, i) => field.optionsViewList.map((option, j) => ({
    top: 100 + i * 150 + j * 50, height: 40, left: 20, width: 300,
    dataset: { fieldIndex: i, optionIndex: j }
  })));
  const { instance, events } = createInstance(loadComponent().definition, rects, { form: { fields } });
  const press = () => instance.onOptionHandleLongPress({
    currentTarget: { dataset: { index: 1, optionIndex: 0 } }, touches: [{ clientY: 260 }]
  });
  press();
  instance.onDragMove({ touches: [{ clientY: 320 }] });
  rects.forEach(rect => { rect.top -= 55; });
  instance.onDragEnd({ type: 'touchend', changedTouches: [{ clientY: 320 }] });
  assert.deepEqual(JSON.parse(JSON.stringify(events[0].detail)),
    { action: 'option-drop', index: 1, fromIndex: 0, toIndex: 2 });
  press();
  const pending = [];
  instance.createSelectorQuery = () => ({
    selectAll() { return { boundingClientRect(callback) { pending.push(callback); return { exec() {} }; } }; }
  });
  instance.onDragMove({ touches: [{ clientY: 400 }] });
  instance.onDragEnd({ type: 'touchcancel' });
  pending.forEach(callback => callback(rects));
  assert.equal(instance.data.ghostVisible, false);
  assert.equal(events.length, 1);
});

test('松手的测量结果迟到时，切到后台或换了列表都不能再调序', () => {
  const { definition } = loadComponent();
  for (const action of ['hide', 'replace']) {
    const { instance, events } = createInstance(definition, RECTS);
    instance.onHandleLongPress({ currentTarget: { dataset: { index: 0 } }, touches: [{ clientY: 120 }] });
    instance.onDragMove({ touches: [{ clientY: 330 }] });
    const pending = [];
    instance.createSelectorQuery = () => ({
      selectAll() { return { boundingClientRect(callback) { pending.push(callback); return { exec() {} }; } }; }
    });
    instance.onDragEnd({ type: 'touchend', changedTouches: [{ clientY: 330 }] });
    if (action === 'hide') definition.pageLifetimes.hide.call(instance);
    else instance.data.form = { fields: instance.data.form.fields.slice().reverse() };
    pending.forEach(callback => callback(RECTS));
    assert.equal(instance.data.ghostVisible, false);
    assert.equal(instance.data.dragIndex, -1);
    assert.equal(events.length, 0);
  }
});

test('字段及选项插入线不参与排版，拖动及排序控件预留触控空间', () => {
  const styles = fs.readFileSync(path.join(path.dirname(componentFile), 'hrTemplateEditor.wxss'), 'utf8');
  assert.match(styles, /\.hr-template-field-item > \.hr-field-insert-line,[^{}]*\.hr-template-option-row > \.hr-field-insert-line\s*\{[^}]*position:\s*absolute/);
  assert.match(styles, /\.hr-field-insert-line-end\s*\{[^}]*position:\s*absolute[^}]*bottom:\s*0/);
  assert.match(styles, /\.hr-template-option-handle,[^{}]*\.hr-template-option-move,[^{}]*\.hr-template-option-remove\s*\{[^}]*min-width:\s*32px[^}]*min-height:\s*max\(32px, var\(--ui-compact-height\)\)/);
});

test('第二个资料项的首个选项可独立拖动、移动和移除，短列表无需展开', () => {
  const source = fs.readFileSync(path.join(path.dirname(componentFile), 'hrTemplateEditor.wxml'), 'utf8');
  const { tag, inner, read } = loopFixture(source, 'form.fields', 'item.optionsViewList');
  const handle = tag('bindlongpress="onOptionHandleLongPress"');
  const up = tag('aria-label="{{hrTemplateCopy.moveOptionUpAction}}"');
  const down = tag('aria-label="{{hrTemplateCopy.moveOptionDownAction}}"');
  const remove = tag('bindtap="onRemoveOption"');
  for (const control of [handle, up, down]) {
    for (const count of [1, 2, 3, 4, 5, 6, 7]) {
      const item = { optionsCount: count, optionsHiddenCount: Math.max(0, count - 6), optionsExpanded: false };
      assert.equal(read(control, 'wx:if', 1, 0, { item }), count >= 2 && count <= 6);
    }
    assert.equal(read(control, 'wx:if', 1, 0, { item: { optionsCount: 7, optionsHiddenCount: 0, optionsExpanded: true } }), true);
  }
  const fields = [['A1', 'A2'], ['B1', 'B2', 'B3']].map(options => ({
    optionsViewList: options.map((text, index) => ({ index, text }))
  }));
  const rects = fields.flatMap((field, i) => field.optionsViewList.map((option, j) => ({
    top: 100 + i * 100 + j * 50, height: 40, left: 20, width: 300,
    dataset: { fieldIndex: read(inner, 'data-field-index', i, j), optionIndex: read(inner, 'data-option-index', i, j, { option }) }
  })));
  const { instance, events } = createInstance(loadComponent().definition, rects, { form: { fields } });
  const event = (control, j) => ({ currentTarget: { dataset: {
    index: read(control, 'data-index', 1, j),
    optionIndex: read(control, 'data-option-index', 1, j, { option: fields[1].optionsViewList[j] })
  } } });
  instance.onOptionHandleLongPress({ ...event(handle, 0), touches: [{ clientY: 210 }] });
  assert.equal(instance.data.ghostLabel, 'B1');
  instance.onDragMove({ touches: [{ clientY: 335 }] });
  instance.onDragEnd();
  for (const [control, index] of [[down, 0], [up, 2]]) {
    const e = event(control, index);
    e.currentTarget.dataset.dir = read(control, 'data-dir', 1, index);
    instance.onMoveOption(e);
  }
  instance.onRemoveOption(event(remove, 0));
  assert.deepEqual(JSON.parse(JSON.stringify(events.map(e => e.detail))), [
    { action: 'option-drop', index: 1, fromIndex: 0, toIndex: 2 },
    { action: 'option-move', index: 1, optionIndex: 0, dir: 1 },
    { action: 'option-move', index: 1, optionIndex: 2, dir: -1 },
    { action: 'remove-option', index: 1, optionIndex: 0 }
  ]);
});

test('选项行长按拖动后按真实下标上报落位', () => {
  const { definition } = loadComponent();
  const optionRects = [
    { top: 100, height: 40, left: 20, width: 300, dataset: { fieldIndex: '0', optionIndex: '0' } },
    { top: 150, height: 40, left: 20, width: 300, dataset: { fieldIndex: '0', optionIndex: '1' } },
    { top: 200, height: 40, left: 20, width: 300, dataset: { fieldIndex: '0', optionIndex: '2' } }
  ];
  const { instance, events } = createInstance(definition, optionRects, {
    form: { fields: [{ id: 's1', label: '序列项', optionsViewList: [
      { index: 0, text: '甲' }, { index: 1, text: '乙' }, { index: 2, text: '丙' }
    ] }] }
  });
  instance.onOptionHandleLongPress({
    currentTarget: { dataset: { index: 0, optionIndex: 0 } },
    touches: [{ clientY: 110 }]
  });
  assert.equal(instance.data.optionDragIndex, 0);
  assert.equal(instance.data.optionDragFieldIndex, 0);
  assert.equal(instance.data.dragIndex, -1, '拖选项时不能把资料项行当作被拖动项');
  assert.equal(instance.data.ghostLabel, '甲');

  instance.onDragMove({ touches: [{ clientY: 230 }] });
  assert.equal(instance.data.dragInsertIndex, 3);

  instance.onDragEnd();
  assert.equal(instance.data.optionDragIndex, -1);
  assert.deepEqual(JSON.parse(JSON.stringify(events[0].detail)),
    { action: 'option-drop', index: 0, fromIndex: 0, toIndex: 2 });
});

test('选项拖动只按本字段的行计算插入位置', () => {
  const { definition } = loadComponent();
  const mixedRects = [
    { top: 100, height: 40, left: 20, width: 300, dataset: { fieldIndex: '0', optionIndex: '0' } },
    { top: 150, height: 40, left: 20, width: 300, dataset: { fieldIndex: '1', optionIndex: '0' } },
    { top: 200, height: 40, left: 20, width: 300, dataset: { fieldIndex: '0', optionIndex: '1' } }
  ];
  const { instance, events } = createInstance(definition, mixedRects, {
    form: { fields: [
      { id: 's1', optionsViewList: [{ index: 0, text: '甲' }, { index: 1, text: '乙' }] },
      { id: 's2', optionsViewList: [{ index: 0, text: '丙' }] }
    ] }
  });
  instance.onOptionHandleLongPress({
    currentTarget: { dataset: { index: 0, optionIndex: 0 } },
    touches: [{ clientY: 110 }]
  });
  instance.onDragMove({ touches: [{ clientY: 230 }] });
  instance.onDragEnd();
  assert.deepEqual(JSON.parse(JSON.stringify(events[0].detail)),
    { action: 'option-drop', index: 0, fromIndex: 0, toIndex: 1 }, '别的字段的选项行不参与比较');
});
