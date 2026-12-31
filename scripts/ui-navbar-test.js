const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..');
const componentFile = path.join(root, 'miniprogram/components/ui-navbar/ui-navbar.js');
const componentStyle = fs.readFileSync(path.join(root, 'miniprogram/components/ui-navbar/ui-navbar.wxss'), 'utf8');
const componentMarkup = fs.readFileSync(path.join(root, 'miniprogram/components/ui-navbar/ui-navbar.wxml'), 'utf8');

const BRAND_SUFFIX = ' - WHUSU智慧工作台';

function loadComponent(options) {
  const settings = options || {};
  let definition = null;
  const calls = { navigateBack: [], reLaunch: [], metrics: 0 };
  const timers = new Map(); let timerId = 0;
  const sandbox = {
    console,
    setTimeout: (fn) => { timers.set(++timerId, fn); return timerId; },
    clearTimeout: (id) => timers.delete(id),
    module: { exports: {} },
    Component: (value) => { definition = value; return value; },
    wx: {
      navigateBack: (value) => {
        calls.navigateBack.push(value);
        if (settings.navigateBackFails && typeof value.fail === 'function') value.fail({ errMsg: 'navigateBack:fail' });
      },
      reLaunch: (value) => calls.reLaunch.push(value && value.url)
    },
    getCurrentPages: () => settings.pages || new Array(settings.pageDepth || 1).fill({}),
    require: (name) => {
      if (name.endsWith('/operationEvents')) return require('../miniprogram/utils/operationEvents');
      if (name.endsWith('/draftLeave')) return { intercept: () => false };
      if (name.indexOf('navigationBarMetrics') >= 0) {
        return {
          getNavigationBarMetrics: () => {
            calls.metrics += 1;
            return settings.metrics || {
              statusBarHeight: 24,
              barHeight: 48,
              capsuleInset: 96,
              totalHeight: 72,
              windowWidth: 375
            };
          }
        };
      }
      if (name.indexOf('locales') >= 0) {
        return { backAria: '返回上一页', refreshing: '正在刷新…', brandName: 'WHUSU智慧工作台' };
      }
      return {};
    },
    String,
    Number,
    Array,
    Object
  };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(componentFile, 'utf8'), sandbox, { filename: componentFile });
  return { definition, calls, timers };
}

function createInstance(definition, properties) {
  const instance = {
    data: Object.assign({}, definition.data, properties || {}),
    events: [],
    setData(patch) {
      Object.assign(this.data, patch);
    },
    triggerEvent(name, detail) { this.events.push({ name, detail }); }
  };
  Object.assign(instance, definition.methods);
  return instance;
}

function makeInstance(settings, properties) {
  const loaded = loadComponent(settings || {});
  const instance = createInstance(loaded.definition, properties || {});
  instance.refresh();
  return { instance, calls: loaded.calls, definition: loaded.definition };
}

// 强制横屏后平台仍返回旧竖屏信息时，胶囊实际位置优先；正常竖屏保持原值。
{
  const source = fs.readFileSync(path.join(root, 'miniprogram/utils/navigationBarMetrics.js'), 'utf8');
  function metrics(info, capsule, size, windowInfo) {
    const sandbox = { module: { exports: {} }, wx: { getSystemInfoSync: () => info, getWindowInfo: () => windowInfo || info, getMenuButtonBoundingClientRect: () => capsule } };
    vm.runInNewContext(source, sandbox);
    return sandbox.module.exports.getNavigationBarMetrics(size);
  }
  const portrait = metrics({ windowWidth: 430, statusBarHeight: 54 }, { left: 323, right: 409, top: 60, height: 32 });
  assert.equal(portrait.totalHeight, 98);
  const landscape = metrics({ windowWidth: 430, statusBarHeight: 54 }, { left: 821, right: 907, top: 8, height: 32 }, { windowWidth: 932, windowHeight: 430 });
  assert.equal(landscape.totalHeight, 48);
  assert(landscape.capsuleInset > 0);
  assert(landscape.windowWidth >= 907);
  assert.equal(metrics({ windowWidth: 932, statusBarHeight: 0 }, { left: 821, right: 907, top: 8, height: 32 }).totalHeight, 48);
  assert.equal(metrics(null, null).totalHeight, 64, '系统信息不可用时保留原有安全高度');
  const staleCapsule = { left: 821, right: 907, top: 8, height: 32 };
  const returned = metrics({ windowWidth: 430, windowHeight: 932, statusBarHeight: 54 }, staleCapsule);
  assert.equal(returned.statusBarHeight, 54, '竖屏不能被横屏旧胶囊清零安全区');
  assert.equal(returned.windowWidth, 430, '旧胶囊不能撑大竖屏标题宽度');
  assert.equal(returned.totalHeight, 98);
  assert.equal(metrics({windowWidth:430,windowHeight:932,statusBarHeight:54}, {left:323,right:409,top:8,height:32}).statusBarHeight,54, '胶囊仅纵坐标迟到也不能清零竖屏状态栏');
  assert.equal(metrics({windowWidth:932,statusBarHeight:0},staleCapsule,undefined,{windowWidth:430,windowHeight:932,statusBarHeight:0,safeArea:{top:54}}).statusBarHeight,54, '竖屏优先保护当前窗口安全区');
}

// 旋转初次读取仍旧时，后续测量同步顶栏与宿主；离开后不再改写任何页面。
{
  const host = { data: { navTopPx: 48 }, setData(patch) { Object.assign(this.data, patch); } };
  const settings = { pages: [host], metrics: {statusBarHeight:0,barHeight:48,totalHeight:48,windowWidth:932,capsuleInset:96} };
  const loaded = loadComponent(settings), instance = createInstance(loaded.definition);
  loaded.definition.pageLifetimes.show.call(instance);
  assert.equal(loaded.timers.size, 3);
  settings.metrics = {statusBarHeight:54,barHeight:44,totalHeight:98,windowWidth:430,capsuleInset:96};
  for (const callback of loaded.timers.values()) callback();
  assert.equal(instance.data.statusBarHeight,54); assert.equal(host.data.navTopPx,98);
  loaded.definition.pageLifetimes.hide.call(instance);
  assert.equal(loaded.timers.size,0);
  loaded.definition.pageLifetimes.resize.call(instance,{size:{windowWidth:932,windowHeight:430}});
  assert.equal(loaded.timers.size,0,'隐藏页不得因旋转重新监听或修改新页面');
  loaded.definition.lifetimes.detached.call(instance);
}

// —— 顶栏几何 ——
{
  const loaded = loadComponent({});
  const instance = createInstance(loaded.definition);
  instance.refresh();
  assert.strictEqual(loaded.calls.metrics, 1, '顶栏必须向平台量一次状态栏与胶囊几何');
  assert.deepStrictEqual(
    [instance.data.statusBarHeight, instance.data.barHeight, instance.data.capsuleInset, instance.data.totalHeight],
    [24, 48, 96, 72],
    '顶栏几何必须按平台返回值落地'
  );
}

// —— 横竖屏切换后必须重算 ——
{
  const loaded = loadComponent({});
  const instance = createInstance(loaded.definition);
  assert.strictEqual(typeof loaded.definition.pageLifetimes.resize, 'function', '顶栏必须在横竖屏切换后重算');
  assert.strictEqual(typeof loaded.definition.pageLifetimes.show, 'function', '顶栏必须在页面重新显示时重算返回键');
  loaded.definition.pageLifetimes.resize.call(instance);
  assert.strictEqual(loaded.calls.metrics, 1, '重算必须重新量一次几何');
  instance.refreshGeometry();
  assert.strictEqual(loaded.calls.metrics, 2, '页面主动要求时也要能重算');
}

// —— 标题：必须带“ - WHUSU智慧工作台”后缀 ——
{
  const short = makeInstance({}, { title: '场地借用' }).instance;
  assert.strictEqual(short.data.headingText, '场地借用' + BRAND_SUFFIX, '缺后缀的标题要补齐后缀');

  const suffixed = makeInstance({}, { title: '场地借用审批详情' + BRAND_SUFFIX }).instance;
  assert.strictEqual(suffixed.data.headingText, '场地借用审批详情' + BRAND_SUFFIX, '已带后缀的标题不能重复追加');

  const spaced = makeInstance({}, { title: '  应用服务' + BRAND_SUFFIX + '  ' }).instance;
  assert.strictEqual(spaced.data.headingText, '应用服务' + BRAND_SUFFIX, '标题两侧空白要去掉');

  const empty = makeInstance({}, { title: '' }).instance;
  assert.strictEqual(empty.data.headingText, 'WHUSU智慧工作台', '没拿到标题时至少显示应用名，不能是空条');
}

// —— 标题宽度：全站统一字号，放得下就居中，放不下就往左借位 ——
{
  const short = makeInstance({ pageDepth: 3 }, { title: '登录', backMode: 'auto', leftMode: 'back' }).instance;
  assert.ok(short.data.headingLeft <= 96, '标题不能压到右侧胶囊上');
  assert.strictEqual(short.data.headingLeft, 50, '375px 的手机在返回键后留足 8px，不重复留白');

  const long = makeInstance({ pageDepth: 3 }, { title: '场地借用审批详情', backMode: 'auto', leftMode: 'back' }).instance;
  assert.strictEqual(long.data.headingLeft, short.data.headingLeft, '长标题也必须让开返回键');

  const centered = makeInstance({ pageDepth: 1 }, { title: '登录', backMode: 'auto', leftMode: 'back' }).instance;
  assert.strictEqual(centered.data.headingLeft + centered.data.headingBalance, 96, '标题放得下且左侧没有按钮时按屏幕居中');

  const noBack = makeInstance({ pageDepth: 1 }, { title: '场地借用审批详情', backMode: 'auto', leftMode: 'back' }).instance;
  assert.ok(noBack.data.headingLeft < centered.data.capsuleInset, '没有返回键时允许长标题向左借位');
  for (const windowWidth of [320, 360, 375, 390, 430, 519, 520, 768, 899, 900, 1280]) {
    for (const [leftMode, backMode] of [['back', 'never'], ['back', 'always'], ['slot', 'never']]) {
      const metrics = { windowWidth, capsuleInset: 110, barHeight: 44, totalHeight: 68, statusBarHeight: 24 };
      const { data } = makeInstance({ metrics }, { title: '组织与工作角色', leftMode, backMode }).instance;
      const hasButton = leftMode === 'slot' || backMode === 'always';
      assert.strictEqual(data.headingLeft + data.headingBalance, metrics.capsuleInset);
      assert.ok(data.headingBalance > 0, '长标题有可让出的对称留白');
      assert.ok(data.headingFit * 17 <= windowWidth - data.headingLeft - metrics.capsuleInset,
        '七字标题及完整品牌后缀的宽度上限必须落在两侧控件之间');
      if (windowWidth >= 390) assert.ok(data.headingFit >= 12.5, '常规屏幕不应缩小七字标题');
      if (hasButton) assert.ok(data.headingLeft >= (windowWidth < 520 ? windowWidth * 84 / 750 : 48) + 8);
      else assert.ok(data.headingLeft <= 16);
    }
  }

  const wide = makeInstance({ metrics: { statusBarHeight: 24, barHeight: 48, capsuleInset: 96, totalHeight: 72, windowWidth: 768 } },
    { title: '场地借用审批详情', backMode: 'always', leftMode: 'back' }).instance;
  assert.ok(wide.data.headingLeft >= 56, 'Pad 上标题同样要避开胶囊与返回键');
  assert.strictEqual(wide.data.headingFontStep, undefined, '字号不再按标题长度分档，必须全站统一');
}

// —— 返回键：默认有上一页才显示，与微信原生一致 ——
{
  const root = makeInstance({ pageDepth: 1 }, { backMode: 'auto', leftMode: 'back' }).instance;
  assert.strictEqual(root.data.showBack, false, '落地页没有上一页，不显示返回键');

  const pushed = makeInstance({ pageDepth: 3 }, { backMode: 'auto', leftMode: 'back' }).instance;
  assert.strictEqual(pushed.data.showBack, true, '有上一页时必须显示返回键');

  pushed.data.backMode = 'never';
  pushed.refresh();
  assert.strictEqual(pushed.data.showBack, false, '显式关闭时不得显示返回键');

  pushed.data.backMode = 'always';
  pushed.refresh();
  assert.strictEqual(pushed.data.showBack, true, '显式要求时总要显示返回键');

  const slotted = makeInstance({ pageDepth: 3 }, { backMode: 'auto', leftMode: 'slot' }).instance;
  assert.strictEqual(slotted.data.showBack, false, '左侧自定义槽位时不得再画返回键');
}

// —— 点返回键：退一页；没有可退时回门户 ——
{
  const pushed = makeInstance({ pageDepth: 2 }, { backMode: 'auto', leftMode: 'back' });
  pushed.instance.onBackTap();
  assert.strictEqual(pushed.calls.navigateBack.length, 1, '点返回键必须退一页');
  assert.strictEqual(pushed.calls.navigateBack[0].delta, 1, '返回步长必须是一页');
  assert.deepStrictEqual(pushed.calls.reLaunch, [], '正常返回不得重建页面栈');

  const failing = makeInstance({ pageDepth: 2, navigateBackFails: true }, { backMode: 'auto', leftMode: 'back' });
  failing.instance.onBackTap();
  assert.deepStrictEqual(
    failing.calls.reLaunch,
    ['/subpackages/main/pages/portal/portal'],
    '退不了时必须回到门户，不能把用户留在死页'
  );

  const rootPage = makeInstance({ pageDepth: 1 }, { backMode: 'auto', leftMode: 'back' });
  rootPage.instance.onBackTap();
  assert.deepStrictEqual(rootPage.calls.navigateBack, [], '没有返回键时不得触发返回');

  const intercepted = makeInstance({ pageDepth: 2 }, { backMode: 'auto', leftMode: 'back', interceptBack: true });
  intercepted.instance.onBackTap();
  assert.deepStrictEqual(intercepted.calls.navigateBack, [], '页面接管返回时不得直接重建页面栈');
  assert.deepStrictEqual(intercepted.instance.events, [{ name: 'back', detail: undefined }],
    '签署页必须先收到返回事件，完成方向恢复和草稿撤销后再离开');
}

// —— 模板与样式契约 ——
assert.ok(/class="ui-navbar-placeholder"/.test(componentMarkup), '顶栏必须自带占位块，页面不需要自己留白');
assert.ok(/<slot name="left">/.test(componentMarkup), '顶栏必须给页面留出左侧自定义槽位');
assert.ok(/hover-class="ui-press-chip"/.test(componentMarkup), '返回键必须有按压反馈');
assert.ok(!/headingFontStep/.test(componentMarkup) && !/headingFontStep/.test(componentStyle),
  '标题字号不得再按标题长度分档');
assert.ok(/grid-column:\s*1\s*\/\s*-1;/.test(componentStyle), '占位块必须能在 grid 页面里整行占满');
assert.ok(/\.ui-navbar-heading\s*\{[\s\S]*?font-size:\s*var\(--ui-type-meta\)/.test(componentStyle),
  '顶栏标题字号必须统一为 --ui-type-meta，且来自语义令牌');
assert.ok(componentMarkup.includes('width: {{headingBalance}}px;'));
assert.match(componentStyle, /\.ui-navbar-heading-balance\s*\{[^}]*flex:\s*0 1 auto/);
assert.match(componentStyle, /\.ui-navbar-heading-content\s*\{[^}]*flex:\s*0 0 auto[^}]*max-width:\s*100%/);
assert.ok(componentMarkup.includes('--ui-navbar-title-limit: {{headingFit}}px'));
assert.match(componentStyle, /\.ui-navbar-heading-text\s*\{[^}]*white-space:\s*nowrap/);
assert.match(componentStyle, /font-size:\s*min\(var\(--ui-type-meta\), var\(--ui-navbar-title-limit\)\)/);
assert.doesNotMatch(componentStyle, /text-overflow:\s*ellipsis/);
assert.ok(!/font-size:\s*\d/.test(componentStyle), '顶栏字号只能取语义令牌，不得写死数值');
{
  const navbarZ = Number((componentStyle.match(/\.ui-navbar\s*\{[\s\S]*?z-index:\s*(\d+)/) || [])[1]);
  assert.ok(navbarZ > 50, '顶栏必须盖住页面内容（内容最高 z-index 50）');
  assert.ok(navbarZ < 98, '顶栏必须低于全屏弹窗遮罩，弹窗打开时才能连顶栏一起盖住');
}
assert.ok(/@media\s*\(min-width:\s*520px\)/.test(componentStyle), '顶栏必须给 Pad 竖屏单独定尺寸');
assert.ok(/@media\s*\(min-width:\s*900px\)\s*and\s*\(orientation:\s*landscape\)/.test(componentStyle), '顶栏必须给 Pad 横屏单独定尺寸');

console.log('统一顶栏测试通过：几何、标题后缀与字号、返回键与槽位行为符合预期。');
