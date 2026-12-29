'use strict';

// 只检查动作外观。位置、排列和可用宽度属于页面布局，居中另见 button-alignment-test.js。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../miniprogram');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const lineAt = (source, index) => source.slice(0, index).split('\n').length;
const app = 'app.wxss', library = 'styles/actions.wxss';
const central = new Set([app, library]);
const secondaryFill = 'linear-gradient(135deg, rgba(255,255,255,.92) 0%, rgba(235,243,255,.86) 100%)';
const secondaryRoles = new Set(['.secondary-btn', '.dialog-btn', '.sigpad-btn-secondary', '.ui-action-quiet',
  '.pending-toolbar-action', '.kb-quick-btn', '.hr-template-action', '.permission-secondary']);
const palette = new Map([
  ['--ui-action-primary-fill', '#306bec'],
  ['--ui-action-primary-pressed', '#2a61dc'],
  ['--ui-action-primary-text', '#f8faff'],
  ['--ui-action-secondary-fill', secondaryFill],
  ['--ui-action-secondary-line', 'rgba(191,219,254,.8)'],
  ['--ui-action-paper', '#ffffff'],
  ['--ui-action-danger-fill', '#ef4444'],
  ['--ui-disabled-bg', '#f1f1f2']
]);
const role = /^(?:(?:primary|secondary|danger|approve|reject|dialog|sigpad)-btn|ui-action-(?:compact|link|icon|quiet|muted|success|primary|danger|close|warning)|ui-text-action)$/;
const choice = /^(?:tab|feature-tab|app-view-tab|identity-code-tab|chip|duration-chip|ui-(?:choice(?:-mode|-row)?|list-filter-chip)|(?:applicability|authorization|selection|score|unknown|sigpad-width|hr-profile-export-format|audit-designation|activity-period-mode)-option(?:-card|-choice)?|import-category|personnel-picker-card)$/;
const surface = /^(?:(?:time-)?kb-|time-keyboard|tt-|calendar-date|csv-mapping-col|score-display|person-link|picker-display|picker-value|flow-node|placement-canvas)/;
const action = /(?:^|-)(?:btn|button|action|close|remove|clear|retry|delete|link)(?:-|$)|^(?:portal-nav-exit|nav-arrow|ui-navbar-back|mark-all-read|personnel-picker-expand|score-label-toggle|hr-template-option-move)$/;
const visual = /^(?:background(?:-.+)?|color|font(?:-family|-weight)?|border(?:-.+)?|box-shadow|text-shadow|outline(?:-.+)?|filter|opacity|--ui-(?:action|disabled|secondary-text|button)(?!-gap)[\w-]*)$/i;

// 内联 WXS 与 Mustache 中可能含“小于号 + 标识符”。不把它们当作标签。
function *elements(source) {
  for (let i = 0; i < source.length; i++) {
    if (source.startsWith('<!--', i)) {
      const end = source.indexOf('-->', i + 4);
      if (end < 0) throw new Error('未闭合的 WXML 注释');
      i = end + 2;
      continue;
    }
    const expression = source.startsWith('{{', i);
    if (!expression && (source[i] !== '<' || !/[a-z/]/i.test(source[i + 1]))) continue;
    const start = i;
    let quote = '';
    for (i++; i < source.length; i++) {
      if (quote) {
        if (expression && source[i] === '\\') i++;
        else if (source[i] === quote) quote = '';
      } else if (source[i] === '"' || source[i] === "'") quote = source[i];
      else if (expression ? source.startsWith('}}', i) : source[i] === '>') break;
    }
    if (i >= source.length) throw new Error('未闭合的标签或表达式，行 ' + lineAt(source, start));
    if (expression) { i++; continue; }
    const raw = source.slice(start, i + 1);
    if (/^<wxs\b/.test(raw) && !/\/\s*>$/.test(raw)) {
      const end = source.indexOf('</wxs>', i + 1);
      if (end < 0) throw new Error('未闭合的 WXS 内容');
      i = end + 5;
      continue;
    }
    yield { raw, index: start };
  }
}

// 属性必须按引号逐个读取。hover-class、data-class 不等同于 class。
function attributes(tag) {
  const attrs = Object.create(null);
  for (const m of tag.matchAll(/\s+([a-zA-Z_][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attrs[m[1]] = m[2] ?? m[3];
  return attrs;
}

function inventory(source, file = 'fixture.wxml', report = () => {}) {
  const rows = [];
  const compactParents = [];
  for (const { raw, index } of elements(source)) {
    if (raw.startsWith('</')) {
      compactParents.pop();
      continue;
    }
    const attrs = attributes(raw);
    const css = attrs.class || '';
    // 让标题和步骤数保留正文布局。小按钮只能包自己的内容，不能包住整段模板信息。
    const compact = compactParents.at(-1) || /(?:^|\s)ui-action-compact(?:\s|$)/.test(css);
    if (!raw.endsWith('/>')) compactParents.push(compact);
    if (compact && /(?:^|\s)(?:list-main|list-name|list-title|section-title|template-title|audit-template-heading)(?:\s|$)/.test(css)) {
      report(file, lineAt(source, index), '列表标题或摘要误用紧凑按钮外观 ' + css);
    }
    const tag = /^<(button|view|text|image)(?=[\s/>])/.exec(raw)?.[1];
    if (!tag) continue;
    const tap = Object.keys(attrs).find(name => /^(?:capture-)?(?:catch|bind):?(?:tap|longpress|longtap)$/.test(name));
    const native = tag === 'button';
    if (!native && !tap && !/\bui-motion-button\b/.test(css)) continue;
    const staticNames = css.replace(/\{\{[\s\S]*?\}\}/g, ' ').trim().split(/\s+/).filter(Boolean);
    const names = new Set(staticNames);
    for (const match of css.matchAll(/['"]([\w -]+)['"]/g)) match[1].split(/\s+/).forEach(name => names.add(name));
    const has = expression => [...names].some(name => expression.test(name));
    const hover = attrs['hover-class'] || '';
    let type = 'review';
    if (staticNames.some(name => choice.test(name))) type = 'choice';
    else if (native) type = 'native';
    else if (has(surface) || attrs[tap] === 'noop' || /(?:-mask|-shell|-overlay-blocker)$/.test(staticNames[0])
      || (tap?.endsWith('longpress') && attrs.catchtouchmove)) type = 'surface';
    else if (has(role) || has(action) || names.has('ui-motion-button') || hover.includes('ui-press-button')) type = 'simulated';
    else if (has(/(?:^|-)(?:card|item|row|head|heading|disclosure|summary|preview|title|header|grid|hero|collapsed|note|value)$/)
      || hover.includes('ui-press-card') || attrs[tap] === 'toggleFlowNode') type = 'surface';
    else if (attrs.role === 'button' || attrs['aria-role'] === 'button' ||
      /^(?:on)?(?:save|submit|retry|confirm|cancel|close|upload|delete|remove|refresh|download)/i.test(attrs[tap])) type = 'simulated';
    // 正文只转交输入焦点，内部的真实操作仍逐个识别。
    else if (tag === 'view' && staticNames.includes('ui-dialog-scroll-content') &&
      attrs.bindtap === 'onDialogFieldTap' && attrs.bindtouchstart === 'onDialogFieldTouchStart' &&
      attrs.bindtouchend === 'onDialogFieldTouchEnd' && attrs.bindtouchcancel === 'onDialogFieldTouchCancel') type = 'surface';
    const hoverNames = hover.split(/\s+/).filter(name => /^[\w-]+$/.test(name) && name !== 'none');
    rows.push({ file, line: lineAt(source, index), tag, type, tap: attrs[tap], native, names, staticNames, hoverNames, style: attrs.style || '', css });
  }
  return rows;
}

function rules(source) {
  // 清掉注释和带引号的 URL 内容，同时保持源码行号。
  const clean = source.replace(/\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, str => str.replace(/[^\n]/g, ' '));
  return Array.from(clean.matchAll(/([^{};]+)\{([^{}]*)\}/g), m => ({
    selectors: m[1].trim().split(/,(?![^()]*\))/).map(s => s.trim()),
    line: lineAt(clean, m.index + m[1].search(/\S/)), body: m[2]
  }));
}

// 固定装饰即使不拦截点击，也会在普通内容上面绘制。
function coversControls(selector, body) {
  if (!/::(?:before|after)$/.test(selector) || !/gradient\(/i.test(body)) return false;
  const declarations = new Map([...body.matchAll(/(?:^|;)\s*([\w-]+)\s*:\s*([^;]+)/g)]
    .map(([, key, value]) => [key, value.replace(/!important/g, '').trim()]));
  return declarations.get('position') === 'fixed' && !(Number(declarations.get('z-index')) < 0);
}

function paint(body) {
  const result = [];
  for (const match of body.matchAll(/(?:^|;)\s*([\w-]+)\s*:\s*([^;]+)/g)) {
    const key = match[1], value = match[2].replace(/!important/g, '').trim();
    if (visual.test(key)) result.push([key, value]);
  }
  return result;
}

function terminal(selector) {
  const stripped = selector.replace(/\[[^\]]*\]|:[\w-]+\([^()]*\)|::?[\w-]+/g, '').replace(/\s*>\s*text$|\s+text$/, '');
  const part = stripped.trim().split(/[\s>~+]+/).pop();
  return { tag: part.match(/^[\w-]+/)?.[0], names: Array.from(part.matchAll(/\.([\w-]+)/g), m => m[1]) };
}

function owner(selector, rows, scope = '') {
  const { tag, names } = terminal(selector);
  if (!names.length && tag !== 'button') return null;
  const matches = row => (!tag || row.tag === tag) && names.every(name => row.names.has(name) || row.hoverNames.includes(name));
  return (scope && rows.find(row => row.file.startsWith(scope) && matches(row))) || rows.find(matches) || null;
}

function lightBlue(value) {
  const colors = [];
  const blend = (channels, alpha) => colors.push(channels.map(c => 255 * (1 - alpha) + c * alpha));
  if (/\b(?:lightblue|lightskyblue|powderblue|aliceblue|skyblue)\b/i.test(value)) return true;
  for (const m of value.matchAll(/#([a-f\d]{3,8})\b/ig)) {
    let code = m[1];
    if (code.length <= 4) code = [...code].map(char => char + char).join('');
    if (code.length === 6 || code.length === 8) {
      blend([0, 2, 4].map(offset => Number.parseInt(code.slice(offset, offset + 2), 16)),
        code.length === 8 ? Number.parseInt(code.slice(6), 16) / 255 : 1);
    }
  }
  for (const m of value.matchAll(/rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,\s/]+([\d.]+))?/ig)) {
    const alpha = m[4] === undefined ? 1 : Number(m[4]);
    blend([+m[1], +m[2], +m[3]], alpha);
  }
  return colors.some(([red, green, blue]) => blue >= 188 && red >= 125 && blue - red > 8 && blue >= green);
}

// 标准次操作只允许原有白色玻璃底。禁止主按钮、图标和页面私自复用渐变。
function secondaryDecoration(selectors, key, value) {
  if (!selectors.length) return false;
  if (key === '--ui-action-secondary-fill') {
    return value === secondaryFill && selectors.every(selector =>
      ['page', '.ui-overlay', '.ui-sheet-overlay', '.ui-portal-surface'].includes(selector));
  }
  return key === 'background' && value === 'var(--ui-action-secondary-fill)' &&
    selectors.every(selector => secondaryRoles.has(selector));
}

// 仅紧凑操作可使用蓝红玻璃底和内高光。
const compactPaint = new Map([
  ['button.ui-action-compact', '#2563eb'],
  ['view.ui-action-compact', '#2563eb'],
  ['text.ui-action-compact', '#2563eb'],
  ['.ui-action-compact.ui-action-danger', '#dc2626']
]);
const compactBlue = 'linear-gradient(135deg, rgba(239,246,255,.92), rgba(219,234,254,.72))';
const compactRed = 'linear-gradient(135deg, rgba(254,242,242,.94), rgba(254,226,226,.78))';
const compactHighlight = 'inset 0 1rpx 0 rgba(255,255,255,.72)';
function compactDecoration(selectors, key, value) {
  return selectors.length > 0 && selectors.every(selector => {
    if (!compactPaint.has(selector)) return false;
    const danger = selector === '.ui-action-compact.ui-action-danger';
    return key === 'background' && value === (danger ? compactRed : compactBlue)
      || key === 'box-shadow' && value === compactHighlight;
  });
}

function smokeTest() {
  assert(secondaryDecoration(['.secondary-btn', '.ui-action-quiet'], 'background', 'var(--ui-action-secondary-fill)'));
  assert(!secondaryDecoration(['.secondary-btn', '.primary-btn'], 'background', 'var(--ui-action-secondary-fill)'));
  assert(!secondaryDecoration(['.secondary-btn'], 'box-shadow', compactHighlight));
  assert(!secondaryDecoration(['.secondary-btn'], 'background', compactBlue));
  assert(!secondaryDecoration(['.primary-btn'], '--ui-action-secondary-fill', secondaryFill));
  assert(compactDecoration(['button.ui-action-compact'], 'background', compactBlue));
  assert(compactDecoration(['.ui-action-compact.ui-action-danger'], 'background', compactRed));
  assert(!compactDecoration(['.primary-btn', 'button.ui-action-compact'], 'background', compactBlue));
  assert(!compactDecoration(['.ui-action-compact.ui-action-danger'], 'background', compactBlue));
  assert(!compactDecoration(['text.ui-action-compact'], 'background', '#cadfff'));
  assert(!compactDecoration(['button.ui-action-compact'], 'box-shadow', '0 4px 4px black'));
  const sample = inventory('<wxs module="extern" src="./lib.wxs"/>{{a <button ? 1 : 0}}' +
    '<wxs module="x">const s = "<button />";</wxs><!-- <button/> -->' +
    '<button hover-class="ui-press-button" disabled="{{x > 0}}" class="{{x ? \'primary-btn\' : \'secondary-btn\'}}" />' +
    '<view class="remove-btn" catchtap="remove"/><text bind:tap="retry" class="retry ui-action-link" />' +
    '<button class="secondary-btn tab"/><view class="ui-choice-row" bindtap="select"/><text class="kb-key" bindtap="type"/>');
  assert.deepEqual(sample.map(row => row.type), ['native', 'simulated', 'simulated', 'choice', 'choice', 'surface']);
  assert(sample[0].names.has('primary-btn') && !sample[0].names.has('ui-press-button'));
  const dialog = inventory('<view class="ui-dialog-scroll-content" bindtap="onDialogFieldTap" ' +
    'bindtouchstart="onDialogFieldTouchStart" bindtouchend="onDialogFieldTouchEnd" bindtouchcancel="onDialogFieldTouchCancel">' +
    '<button class="secondary-btn" bindtap="cancel"/></view><view class="ui-dialog-scroll-content" bindtap="save"/>');
  assert.deepEqual(dialog.map(row => row.type), ['surface', 'native', 'simulated']);
  const wrapped = [];
  inventory('<view class="ui-action-compact"><block wx:if="{{count > 0}}"><ui-icon/><view class="list-name"/></block></view>' +
    '<view class="list-name"/><text class="ui-action-compact"/>', 'heading.wxml', (...args) => wrapped.push(args));
  assert.equal(wrapped.length, 1);
  const css = rules('/* fixture */ @media(min-width:520px) {\n.bar > button.primary-btn:hover,.remove-btn { background: #d9eaff; width: 50% } }');
  assert.equal(css[0].line, 2);
  assert.equal(owner(css[0].selectors[0], sample), sample[0]);
  assert.equal(owner(css[0].selectors[1], sample), sample[1]);
  assert.equal(owner('.primary-btn .caption', sample), null);
  assert.deepEqual(paint(css[0].body), [['background', '#d9eaff']]);
  const glow = 'position:fixed;pointer-events:none;background:radial-gradient(blue, transparent);';
  assert(coversControls('.page::after', glow));
  assert(coversControls('.page::before', glow + 'z-index:0;'));
  assert(!coversControls('.page::after', glow + 'z-index:-1;'));
  assert(lightBlue('linear-gradient(115deg, white, rgba(219, 234, 254, .9))'));
  assert(lightBlue('#cadfff') && !lightBlue('#fff') && !lightBlue('#306bec') && !lightBlue('#cadfff00'));
  assert(lightBlue('rgba(48,107,236,.12)') && lightBlue('#306bec1a') && !lightBlue('rgb(248,250,252)'));
}
smokeTest();

const files = fs.readdirSync(root, { recursive: true }).map(name => name.split(path.sep).join('/'))
  .filter(name => !name.split('/').includes('package-resources'));
const templates = files.filter(name => name.endsWith('.wxml'));
const styles = files.filter(name => name.endsWith('.wxss'));
const issues = [], review = [];
const add = (list, file, line, reason) => list.push('miniprogram/' + file + ':' + line + ' ' + reason);
const rows = templates.flatMap(file => inventory(read(file), file, (name, line, reason) => add(issues, name, line, reason)));
const buttons = rows.filter(row => ['native', 'simulated'].includes(row.type));
// 标题和右侧小按钮都能展开，按压其中一处不能让整张卡片跟着缩放。
const templateFile = 'subpackages/scoring/pages/admin/adminWorkbenchAudit.wxml';
const templateControls = rows.filter(row => row.file === templateFile);
const toggles = templateControls.filter(row => row.tap === 'toggleAuditTemplateExpand');
if (toggles.length !== 2 || !toggles.some(row => row.type === 'surface' && row.names.has('audit-template-toggle'))
  || !toggles.some(row => row.type === 'simulated' && row.names.has('ui-action-compact'))) {
  add(issues, templateFile, 1, '审核模板需保留独立可点的标题区和紧凑展开按钮');
}
if (templateControls.some(row => row.names.has('audit-template-list-item') || row.names.has('audit-template-header'))) {
  add(issues, templateFile, 1, '审核模板外层禁止绑定整体按压');
}
const shared = new Set();
const tokens = new Map();
const sheets = new Map(styles.map(file => [file, rules(read(file))]));
for (const selector of secondaryRoles) {
  const properties = new Map(sheets.get(library).filter(rule => rule.selectors.includes(selector)).flatMap(rule => paint(rule.body)));
  if (!secondaryDecoration([selector], 'background', properties.get('background')) ||
      properties.get('border') !== '1rpx solid var(--ui-action-secondary-line)' ||
      properties.get('box-shadow') !== 'none') {
    add(issues, library, 1, '标准次操作缺少共享白色玻璃底、描边或无投影规则 ' + selector);
  }
}
for (const [selector, color] of compactPaint) {
  const properties = new Map(sheets.get(library).filter(rule => rule.selectors.includes(selector)).flatMap(rule => paint(rule.body)));
  if (properties.get('color') !== color || !compactDecoration([selector], 'background', properties.get('background'))) {
    add(issues, library, 1, '小操作缺少共享前景色或玻璃底 ' + selector);
  }
}
for (const row of buttons) {
  const compact = row.names.has('ui-action-compact');
  if (compact && (row.names.has('primary-btn') || row.names.has('ui-choice-mode') || /^(logout|onRetryPortalAuth)$/.test(row.tap))) {
    add(issues, row.file, row.line, '主操作、选择控件及门户操作不使用紧凑款');
  }
  if (!compact && ['nature-link', 'authorization-link', 'audit-link-btn', 'pill-link', 'mini-action-btn', 'booking-end-action', 'directory-small-action'].some(name => row.names.has(name))) {
    add(issues, row.file, row.line, '行内操作未复用小按钮 ' + row.css);
  }
}
if (!sheets.has(library) || !/@import\s+["'](?:\.\/)?styles\/actions\.wxss["']/.test(read(app))) {
  add(issues, app, 1, '缺少共享动作库 ' + library);
}
for (const name of central) {
  for (const { selectors, body } of sheets.get(name) || []) {
    const props = paint(body);
    if (name === library && props.some(([key]) => /^(background|color|box-shadow)/.test(key))) {
      for (const selector of selectors) for (const cls of terminal(selector).names) shared.add(cls);
    }
    for (const match of body.matchAll(/(--[\w-]+)\s*:\s*([^;]+)/g)) tokens.set(match[1], match[2]);
  }
}
for (const [key, color] of palette) {
  if (!tokens.has(key)) add(issues, library, 1, '缺少按钮令牌 ' + key + '，应为 ' + color);
}
// 支持 var(--key, linear-gradient(...))，避免把未生效的回退色当作实际底色。
function expand(value, depth = 0) {
  if (depth > 8 || !value.includes('var(')) return value;
  return value.replace(/var\(\s*(--[\w-]+)\s*(?:,\s*((?:[^()]|\((?:[^()]|\([^()]*\))*\))*))?\)/g,
    (whole, key, fallback) => expand(tokens.get(key) || fallback || whole, depth + 1));
}
const callsite = row => row.file + ':' + row.line;
const grouped = new Map();
for (const button of buttons) {
  const inline = paint(button.style);
  if (inline.length) add(issues, button.file, button.line, '内联按钮外观 ' + inline.map(([key]) => key).join(', '));
  if (![...button.names].some(name => shared.has(name) && (role.test(name) || action.test(name)))) {
    const unresolved = button.css.includes('{{') && ![...button.names].some(name => role.test(name));
    add(unresolved ? review : issues, button.file, button.line, '动作未接入共享外观 ' + button.css);
  }
  for (const name of [...button.names, ...button.hoverNames]) {
    if (!grouped.has(name)) grouped.set(name, []);
    grouped.get(name).push(button);
  }
}
for (const item of rows.filter(row => row.type === 'review')) add(review, item.file, item.line, '待确认控件用途 ' + item.css);

for (const [file, sheet] of sheets) {
  const scope = path.posix.dirname(file) + '/';
  for (const { selectors, line, body } of sheet) {
    for (const selector of selectors) {
      if (coversControls(selector, body)) add(issues, file, line, '固定背景会覆盖按钮 ' + selector);
    }
    const props = paint(body);
    if (!props.length) continue;
    for (const [key, raw] of props) {
      if (file === app && selectors.some(selector => secondaryRoles.has(selector)) &&
          /^(?:border(?:-color)?|background(?:-image|-color)?)$/.test(key)) {
        add(issues, file, line, '布局规则不能覆盖次操作的底色与描边 ' + key);
      }
      if (file === library && !compactDecoration(selectors, key, raw) && !secondaryDecoration(selectors, key, raw) &&
        (/gradient\(/i.test(expand(raw))
        || (/^(?:box-shadow|text-shadow|filter)$/.test(key) && raw !== 'none')
        || (key === 'opacity' && Number(raw) !== 1))) {
        add(issues, file, line, '动作表面不得叠加渐变、阴影或滤镜 ' + key);
      }
      if (palette.has(key) && raw.toLowerCase() !== palette.get(key)) {
        add(issues, file, line, key + ' 必须为 ' + palette.get(key));
      }
      if (file !== library && /^(?:--ui-action-(?:primary|secondary|paper|muted|line|danger|compact-text)|--ui-disabled-)/.test(key)) {
        add(issues, file, line, '按钮外观令牌只允许在共享动作库中定义 ' + key);
      }
    }
    for (const selector of selectors) {
      const names = terminal(selector).names;
      const item = owner(selector, names.length ? grouped.get(names[0]) || [] : buttons, scope);
      if (central.has(file)) {
        // 组件库也检查当前页面暂未调用的变体。
        if (file !== library && !item) continue;
        for (const [key, value] of props) {
          if (/^background(?:-image|-color)?$/.test(key) && lightBlue(expand(value))
            && !(file === library && (compactDecoration([selector], key, value) || secondaryDecoration([selector], key, value)))) {
            add(issues, file, line, '按钮禁止浅蓝底 ' + selector + ' ' + value);
          }
        }
      } else if (item) {
        const caption = selector + ' 局部按钮外观 ' + props.map(([key]) => key).join(', ') + ' → ' + callsite(item);
        const ambiguous = !item.file.startsWith(scope) && templates.some(name => name.startsWith(scope))
          && !names.some(name => role.test(name));
        add(ambiguous ? review : issues, file, line, caption);
      }
    }
  }
}

const count = type => rows.filter(row => row.type === type).length;
const totals = { wxml: templates.length, wxss: styles.length, nativeTotal: rows.filter(row => row.native).length,
  nativeActions: count('native'), simulatedActions: count('simulated'), choices: count('choice'), surfaces: count('surface'),
  manual: review.length, violations: issues.length };
if (process.argv.includes('--press-samples')) {
  // 只输出控件标签和静态类，供浏览器复核真实按压时的公共样式。
  const samples = buttons.filter(button => button.hoverNames.length).map(button => ({
    source: callsite(button), tag: button.tag, classes: button.staticNames.concat(button.hoverNames)
  }));
  console.log(JSON.stringify(samples));
} else if (process.argv.includes('--json')) console.log(JSON.stringify({ totals, issues, review }, null, 2));
else {
  console.log('小程序按钮共享外观检查', totals);
  for (const message of issues) console.error(message);
  for (const message of review) console.warn(message);
}
if (issues.length) process.exitCode = 1;
