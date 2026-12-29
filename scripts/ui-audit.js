'use strict';

const fs = require('fs');
const path = require('path');
const packageResources = require('./miniprogram-package-resources');
packageResources.sync();

const ROOT = path.resolve(__dirname, '..');
const MINI_ROOT = path.join(ROOT, 'miniprogram');
const INTERACTIVE_ATTR = /\b(bindtap|catchtap|bindlongpress|catchlongpress)\s*=/;
const INPUT_TAGS = new Set(['input', 'textarea', 'picker', 'slider', 'switch', 'checkbox', 'radio']);
const VOID_TAGS = new Set(['input', 'textarea', 'image', 'icon', 'progress', 'slider', 'switch']);
const SHELL_NAMES = ['card', 'section', 'edit-box', 'list-card', 'popup-card', 'modal-card', 'sheet-panel'];
const NON_VISUAL_TARGET = /(mask|canvas|ghost|drag|handle|hit-area|physical-keyboard-capture|time-keyboard)/;
const BANNED_COLORS = /#(?:1d4ed8|1e40af|172554)\b/gi;
const LEGACY_OVERLAYS = new Set(['popup-mask', 'modal-mask', 'dialog-layer', 'sheet-layer', 'ui-sheet-overlay']);
const LEGACY_DIALOG_SHELLS = new Set(['popup-card', 'modal-card', 'dialog-panel', 'sheet-panel']);
const LEGACY_COMPLEX_GRIDS = new Set(['task-table', 'result-table', 'popup-table']);
const STANDARD_BUTTON_ROLE = /\b(?:primary-btn|secondary-btn|danger-btn)\b/;
const FULL_SIZE_BUTTON_SELECTOR = /(?:^|[\s,>])button\b|\.(?:primary-btn|secondary-btn|danger-btn|approve-btn|reject-btn|profile-submit-btn|page-submit-btn|template-save-btn|purpose-save-btn|dialog-btn|sigpad-btn|panel-add-btn|hr-action-chip)\b/;
const TAB_RADIUS_SELECTOR = /(?:^|[\s,>])\.(?:tab|feature-tab|rules-tab|app-view-tab|message-tab|auth-tab|ui-tab)(?![A-Za-z0-9_-])/;
const FORBIDDEN_EMOJI_ICON = /(?:\u{1F4CE}|\u{1F4C4}|\u{1F4E4}|\u{1F504}|\u{270F}\u{FE0F}?|\u{2705}|\u{274C}|\u{1F4CC}|\u{21A9}\u{FE0F}?|\u{23F3}|\u{1F512}|\u{1F3C6}|\u{1F534}|\u{1F4AC})/gu;
const COMPACT_META_CLASSES = [
  'status-tag', 'booking-status', 'audit-chip', 'green-chip', 'blue-chip', 'orange-chip',
  'gray-chip', 'red-chip', 'mode-chip', 'venue-tag', 'flow-step-status-tag',
  'permission-count', 'permission-level', 'app-grid-badge', 'hero-badge', 'result-group-mode-chip',
  'action-btn', 'link', 'audit-link-btn', 'flow-action-btn', 'step-action-link',
  'pending-action-link', 'header-nav-btn', 'mark-all-read', 'placement-page-btn', 'cancel-btn',
  'filter-chip', 'chip', 'select-chip', 'grade-chip', 'dept-tab', 'role-pill',
  'audit-file-type', 'flow-separator-text', 'flow-round-badge', 'hero-org-context-action',
  'results-count-chip', 'merit-group-count', 'result-group-count', 'profile-field-type',
  'target-group-label', 'target-identity', 'target-status', 'nav-row-badge', 'dialog-badge',
  'message-switch-badge', 'notification-badge', 'notification-tag', 'portal-organization-meta',
  'message-action', 'message-text-action', 'sheet-link', 'approval-file-btn-preview',
  'approval-file-btn-sign', 'approval-file-btn-stamp', 'sig-source-use-btn', 'stamp-picker-select',
  'detail-status-chip', 'tpl-step-person-tag', 'tpl-step-preview-action', 'approval-designate-tag',
  'permission-hero-badge', 'identity-current-label', 'identity-scope-label', 'selection-status',
  'audit-cond-chip', 'clause-pill-meta', 'hr-import-preview-chip', 'info-chip', 'merit-chip',
  'merit-member-sid-chip', 'merit-summary-total-chip', 'merit-tag', 'preview-chip',
  'stat-card-tip', 'rule-tag', 'score-tag', 'score-label-toggle', 'template-chip', 'year-chip',
  'tl-tag', 'grade-band-bubble', 'profile-account-status', 'profile-session-count',
  'audit-home-card-badge', 'audit-home-card-badge-pending', 'audit-home-card-badge-history',
  'status-chip', 'invite-chip', 'hr-snapshot-type-tag', 'hr-snapshot-required-tag',
  'hr-template-status', 'template-hero-badge', 'hour-chip', 'min-chip', 'duration-chip', 'add-range-btn',
  'merit-edit-btn', 'mini-action-btn', 'placement-mini-btn', 'pending-refresh-btn',
  'tpl-step-toggle', 'rule-list-count', 'hr-member-select', 'csv-mapping-type-tag',
  've-error-type-tag', 'auth-select-box'
];
const COMPACT_META_SELECTOR = new RegExp(`\\.(?:${COMPACT_META_CLASSES.join('|')})\\b`, 'i');
const GLOBAL_STYLE = fs.readFileSync(path.join(MINI_ROOT, 'app.wxss'), 'utf8');
const GLOBAL_MEDIA_520 = /@media\s*\(min-width:\s*520px\)/.test(GLOBAL_STYLE);
const GLOBAL_MEDIA_900 = /@media\s*\(min-width:\s*900px\)/.test(GLOBAL_STYLE);

function hydrateGeneratedLocaleCopy(source, scriptFile) {
  const script = fs.readFileSync(scriptFile, 'utf8');
  const match = script.match(/const\s+localeCopy\s*=\s*require\(\s*(['"])([^'"]+)\1\s*\)/);
  if (!match) return source;
  const localeFile = require.resolve(path.resolve(path.dirname(scriptFile), match[2]));
  delete require.cache[localeFile];
  const localeCopy = require(localeFile);
  return source.replace(/\{\{\s*localeCopy\.([A-Za-z0-9_]+)\s*\}\}/g, (raw, key) => (
    Object.prototype.hasOwnProperty.call(localeCopy, key) ? String(localeCopy[key]) : raw
  ));
}

function scanCompactVisualContract() {
  const findings = [];
  const required = [
    ['手机状态标签舒适密度', /page \.status-tag,[\s\S]*?min-height:\s*46rpx\s*!important[\s\S]*?border-radius:\s*18rpx\s*!important/],
    ['手机文本操作舒适密度', /page text\.action-btn,[\s\S]*?min-height:\s*60rpx\s*!important[\s\S]*?border-radius:\s*18rpx\s*!important/],
    ['手机说明文字舒适行高', /page \.booking-meta,[\s\S]*?line-height:\s*1\.55\s*!important/],
    ['手机基础间距令牌', /--ui-page-padding-top:\s*30rpx[\s\S]*?--ui-page-padding-x:\s*24rpx[\s\S]*?--ui-card-radius:\s*30rpx/],
    ['Pad 竖屏间距令牌', /@media\s*\(min-width:\s*520px\)[\s\S]*?--ui-page-padding-x:\s*22px[\s\S]*?--ui-card-radius:\s*18px/],
    ['Pad 横屏间距令牌', /@media\s*\(min-width:\s*900px\)\s*and\s*\(orientation:\s*landscape\)[\s\S]*?--ui-page-padding-x:\s*16px[\s\S]*?--ui-card-radius:\s*18px/],
    ['Pad 竖屏独立密度', /@media\s*\(min-width:\s*520px\)\s*and\s*\(max-width:\s*899px\),[\s\S]*?page \.status-tag,[\s\S]*?min-height:\s*28px\s*!important/],
    ['手机按钮圆角令牌', /--ui-control-radius:\s*28rpx/],
    ['手机紧凑控件圆角令牌', /--ui-compact-radius:\s*18rpx/],
    ['手机页签圆角令牌', /--ui-tab-radius:\s*24rpx/],
    ['Pad 竖屏按钮圆角令牌', /@media\s*\(min-width:\s*520px\)[\s\S]*?--ui-control-radius:\s*14px/],
    ['Pad 竖屏紧凑控件圆角令牌', /@media\s*\(min-width:\s*520px\)[\s\S]*?--ui-compact-radius:\s*12px/],
    ['Pad 竖屏页签圆角令牌', /@media\s*\(min-width:\s*520px\)[\s\S]*?--ui-tab-radius:\s*12px/],
    ['Pad 横屏按钮圆角令牌', /@media\s*\(min-width:\s*900px\)\s*and\s*\(orientation:\s*landscape\)[\s\S]*?--ui-control-radius:\s*12px/],
    ['Pad 横屏紧凑控件圆角令牌', /@media\s*\(min-width:\s*900px\)\s*and\s*\(orientation:\s*landscape\)[\s\S]*?--ui-compact-radius:\s*11px/],
    ['Pad 横屏页签圆角令牌', /@media\s*\(min-width:\s*900px\)\s*and\s*\(orientation:\s*landscape\)[\s\S]*?--ui-tab-radius:\s*12px/],
    ['手机全尺寸按钮圆角终审', /page button,[\s\S]*?border-radius:\s*var\(--ui-control-radius,\s*28rpx\)\s*!important/],
    ['Pad 竖屏全尺寸按钮圆角终审', /@media\s*\(min-width:\s*520px\)\s*and\s*\(max-width:\s*899px\),[\s\S]*?page button,[\s\S]*?border-radius:\s*14px\s*!important/],
    ['Pad 横屏全尺寸按钮圆角终审', /@media\s*\(min-width:\s*900px\)\s*and\s*\(orientation:\s*landscape\)[\s\S]*?page button,[\s\S]*?border-radius:\s*12px\s*!important/],
    ['手机紧凑控件圆角终审', /page \.status-chip,[\s\S]*?border-radius:\s*var\(--ui-compact-radius,\s*18rpx\)\s*!important/],
    ['Pad 竖屏紧凑控件圆角终审', /page \.status-chip,[\s\S]*?border-radius:\s*12px\s*!important/],
    ['Pad 横屏紧凑控件圆角终审', /page \.status-chip,[\s\S]*?border-radius:\s*11px\s*!important/],
    ['横屏页签高度', /@media\s*\(min-width:\s*900px\)\s*and\s*\(orientation:\s*landscape\)[\s\S]*?--ui-tab-min-height:\s*50px/],
    ['横屏页签均分', /page \.tabs,[\s\S]*?display:\s*flex\s*!important[\s\S]*?width:\s*100%\s*!important/],
    ['横屏页签点击高度', /page \.tabs\s*>\s*\.tab,[\s\S]*?min-height:\s*50px\s*!important/]
  ];
  for (const [message, pattern] of required) {
    if (!pattern.test(GLOBAL_STYLE)) findings.push({ file: 'miniprogram/app.wxss', message });
  }

  const responsiveContracts = [
    ['miniprogram/subpackages/scoring/pages/admin/adminWorkbenchStyles.wxss', /@media\s*\(min-width:\s*900px\)\s*and\s*\(orientation:\s*landscape\)[\s\S]*?\.auth-personnel-intro\s*\{[\s\S]*?padding:\s*14px 16px/],
    ['miniprogram/subpackages/main/styles/home.wxss', /@media\s*\(min-width:\s*900px\)\s*and\s*\(orientation:\s*landscape\)[\s\S]*?\.profile-security-note,[\s\S]*?padding:\s*14px 16px/],
    ['miniprogram/subpackages/org/pages/identitySwitch/identitySwitch.wxss', /@media\s*\(min-width:\s*900px\)\s*and\s*\(orientation:\s*landscape\)[\s\S]*?\.context-panel\s*\{[\s\S]*?padding:\s*14px 16px/],
    ['miniprogram/subpackages/audit/styles/blue-polish.wxss', /@media\s*\(min-width:\s*900px\)\s*and\s*\(orientation:\s*landscape\)[\s\S]*?\.audit-submission-item,[\s\S]*?padding:\s*12px 14px/],
    ['miniprogram/subpackages/venue/styles/blue-polish.wxss', /@media\s*\(min-width:\s*900px\)\s*and\s*\(orientation:\s*landscape\)[\s\S]*?\.venue-card,[\s\S]*?padding:\s*12px 14px/],
    ['miniprogram/subpackages/scoring/pages/scorerTasks/scorerTasks.wxss', /@media\s*\(min-width:\s*900px\)\s*and\s*\(orientation:\s*landscape\)[\s\S]*?\.task-col,[\s\S]*?padding:\s*10px 12px/]
  ];
  for (const [file, pattern] of responsiveContracts) {
    const source = fs.readFileSync(path.join(ROOT, file), 'utf8');
    if (!pattern.test(source)) findings.push({ file, message: '页面局部横屏密度未按设备独立收紧' });
  }

  const choiceFile = 'miniprogram/styles/choices.wxss';
  const choiceStyle = fs.readFileSync(path.join(ROOT, choiceFile), 'utf8');
  const choiceRule = choiceStyle.match(/\.ui-choice\.is-selected\s*,([^{]+)\{([^}]+)\}/);
  const choiceSelectors = choiceRule ? choiceRule[1].split(',').map(item => item.trim()) : [];
  const choiceSelected = choiceRule ? choiceRule[2] : '';
  const baseChoice = choiceStyle.match(/\.ui-choice,\s*\.selection-options-grid\s*>[\s\S]*?\.ui-choice-mode\.secondary-btn\s*\{([^}]+)\}/);
  const objectWeight = /font-weight:\s*var\(--ui-weight-object,\s*700\)\s*!important/;
  if (!/--ui-weight-object:\s*700;/.test(GLOBAL_STYLE) || !baseChoice || !objectWeight.test(baseChoice[1]) ||
      !choiceSelectors.includes('.ui-choice-mode.primary-btn')) {
    findings.push({ file: choiceFile, message: '短选项和模式切换按钮在选择前后均须用统一的 700 字重' });
  }
  const actionFile = 'miniprogram/styles/actions.wxss';
  const actions = fs.readFileSync(path.join(ROOT, actionFile), 'utf8');
  // 仅小型操作表面保留旧版内沿高光。主操作、按压态和其他控件不得叠加阴影。
  const actionShadowDrift = Array.from(actions.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]+)\}/g))
    .some(([, selectors, body]) => {
      const compactOnly = selectors.split(',').every(key => /^(?:(?:button|view|text)\.ui-action-compact|\.ui-action-compact\.ui-action-danger)$/.test(key.trim()));
      return Array.from(body.matchAll(/box-shadow:\s*([^;]+)/g)).some(([, value]) =>
        !/^none(?:\s*!important)?$/.test(value.trim()) && !(compactOnly && value.trim() === 'inset 0 1rpx 0 rgba(255,255,255,.72)'));
    });
  const primaryAction = actions.match(/\.primary-btn:not\(\.ui-choice-mode\),[^{}]*\{([^}]+)\}/);
  const secondaryAction = actions.match(/\.secondary-btn,\s*\.dialog-btn,[^{}]*\{([^}]+)\}/);
  if (!secondaryAction || !/background:\s*var\(--ui-action-secondary-fill\);/.test(secondaryAction[1]) ||
      !/border:\s*1rpx solid var\(--ui-action-secondary-line\);/.test(secondaryAction[1]) ||
      !/box-shadow:\s*none;/.test(secondaryAction[1]) ||
      /\.secondary-btn\s*[,{}][^{}]*\{[^}]*\bborder(?:-color)?:[^;]*transparent/i.test(GLOBAL_STYLE)) {
    findings.push({ file: actionFile, message: '标准次按钮须保留白色玻璃底与可见描边，布局样式不能将边框改为透明' });
  }
  if (!GLOBAL_STYLE.includes('styles/actions.wxss') || !primaryAction ||
      !/--ui-action-primary-fill:\s*#306bec;/i.test(actions) ||
      !/--ui-action-primary-pressed:\s*#2a61dc;/i.test(actions) ||
      !/--ui-action-primary-text:\s*#f8faff;/i.test(actions) ||
      !/--ui-action-paper:\s*#ffffff;/i.test(actions) ||
      !/button\.primary-btn\[disabled\]/.test(actions) ||
      !/color:\s*var\(--ui-action-primary-text\)/.test(primaryAction[1]) ||
      !/background:\s*var\(--ui-action-primary-fill\)/.test(primaryAction[1]) ||
      !/box-shadow:\s*none;/.test(primaryAction[1]) ||
      actionShadowDrift ||
      !/--ui-action-danger-fill:\s*#ef4444;/i.test(actions) ||
      !/\.portal-nav-exit\.ui-action-icon\s*\{[^}]*border-radius:\s*50%;/.test(actions)) {
    findings.push({ file: actionFile, message: '共用主按钮须用钴蓝实底、柔白文字，图标按钮保留白底，另设禁用态' });
  }
  if (!/@import\s+['"]\.\/styles\/choices\.wxss['"]/.test(GLOBAL_STYLE) ||
      GLOBAL_STYLE.indexOf('styles/choices.wxss') < GLOBAL_STYLE.indexOf('styles/selection-rows.wxss') ||
      !/--ui-choice-selected-fill:\s*linear-gradient\(135deg, #2563eb 0%, #3b82f6 56%, #60a5fa 100%\);/i.test(GLOBAL_STYLE) ||
      !/--ui-choice-selected-text:\s*#ffffff;/i.test(GLOBAL_STYLE) ||
      !/--ui-choice-selected-shadow:\s*inset 0 1px 0 rgba\(255,\s*255,\s*255,[^;]+,\s*0 3px 9px/.test(GLOBAL_STYLE)) {
    findings.push({ file: 'miniprogram/app.wxss', message: '短选项缺少与选择组织一致的蓝色渐变、白色文字、白色高光或轻投影' });
  }
  const selectedSurfaces = [
    '.selection-options-grid > .selection-option-card.selection-option-card-selected',
    '.nature-choice-grid > .nature-choice.selection-option-card-selected',
    '.calendar-condition-options > .selection-option-card.selection-option-card-selected',
    '.directory-options > .selection-option-card.selection-option-card-selected',
    '.copy-field > .selection-option-card.selection-option-card-selected',
    '.object-picker-grid .object-picker-card.personnel-picker-card-selected:not(.object-picker-detail)',
    '.duration-chip.duration-chip-active'
  ];
  if (!selectedSurfaces.every(selector => choiceSelectors.includes(selector)) ||
      !/border-color:\s*transparent\s*!important/.test(choiceSelected) ||
      !/background:\s*var\(--ui-choice-selected-fill\)\s+no-repeat\s+border-box\s*!important/.test(choiceSelected) ||
      !/box-shadow:\s*var\(--ui-choice-selected-shadow\)\s*!important/.test(choiceSelected) ||
      !/color:\s*var\(--ui-choice-selected-text\)\s*!important/.test(choiceSelected) ||
      !objectWeight.test(choiceSelected) ||
      /^\s*\.(?:selection-option-card|personnel-picker-card|object-picker-card|tab)\b/m.test(choiceStyle)) {
    findings.push({ file: choiceFile, message: '短选项应统一无描边、蓝底白字选中态，不得覆盖整卡或页签' });
  }
  const pageContracts = [
    [
      'miniprogram/subpackages/venue/pages/venueBooking/venueBooking.wxss',
      /^(?![\s\S]*\.duration-chip-active\s*\{[^}]*(?:background|color)\s*:[^;]*!important)/,
      '场地快捷时长不得用局部强制颜色覆盖共享短选项，避免浅底白字'
    ],
    [
      'miniprogram/subpackages/main/styles/home.wxss',
      /\.audit-home-card\s*\{[\s\S]*?min-height:\s*108rpx[\s\S]*?padding:\s*22rpx 18rpx/,
      '审核首页入口卡片必须保留对称留白和足够高度'
    ]
  ];
  for (const [file, pattern, message] of pageContracts) {
    const source = fs.readFileSync(path.join(ROOT, file), 'utf8');
    if (!pattern.test(source)) findings.push({ file, message });
  }

  const styles = walk(MINI_ROOT, '.wxss');
  for (const file of styles) {
    const source = fs.readFileSync(file, 'utf8');
    const rulePattern = /([^{}]+)\{([^{}]*)\}/g;
    let ruleMatch;
    while ((ruleMatch = rulePattern.exec(source))) {
      const selector = ruleMatch[1].trim().replace(/\s+/g, ' ');
      const declarations = ruleMatch[2];
      const motion = declarations.match(/(?:^|;)\s*animation(?:-name)?\s*:\s*([^;}]+)/i);
      // 消息浮层不属于随页面挂载的卡片。
      const toast = selector === '.app-toast-card' && relative(file) === 'miniprogram/components/app-toast/app-toast.wxss';
      if (motion && !toast && !/^none\b/.test(motion[1]) &&
        /(?:^|[.\s-])(?:page|card|hero|panel|tabs|list|workbench)(?:$|[.\s,:-])/.test(selector)) {
        findings.push({ file: relative(file), selector, message: '页面、面板、卡片和页签不使用入场动画' });
      }
      const radiusMatch = declarations.match(/border-radius\s*:\s*([^;}]+)/i);
      if (radiusMatch && !selector.includes('::')) {
        const val = radiusMatch[1].trim().replace(/!important/gi, '').trim();
        if (val !== '0' && !/var\(/i.test(val) && !/^(?:999r?px|50%)$/i.test(val)) {
          const allowed = new Set();
          if (FULL_SIZE_BUTTON_SELECTOR.test(selector)) {
            allowed.add('28rpx'); allowed.add('14px'); allowed.add('12px');
          }
          if (TAB_RADIUS_SELECTOR.test(selector)) {
            allowed.add('24rpx'); allowed.add('12px');
          }
          if (COMPACT_META_SELECTOR.test(selector)) {
            allowed.add('18rpx'); allowed.add('12px'); allowed.add('11px');
          }
          const decorative = /arrow|chevron|close|clear|dot|node|indicator|spinner|skeleton|avatar|track|handle|mark|accent|step|progress|toggle|timeline|badge|member-select|select-box|pending-entry|time-valid/i.test(selector);
          if (allowed.size && !allowed.has(val) && !decorative) {
            findings.push({
              file: relative(file),
              line: lineAt(source, ruleMatch.index),
              selector,
              message: `控件固定圆角 ${val} 与设备档位不符，应使用令牌或 18rpx/12px/11px（按钮 28rpx/14px/12px，页签 24rpx/12px/12px）`
            });
          }
        }
      }
      if (!COMPACT_META_SELECTOR.test(selector)) continue;
      if (/border-radius\s*:\s*999(?:r?px)\b/i.test(declarations) &&
        !/page\s+(?:text\.)?(?:status-tag|action-btn)/i.test(selector)) {
        const coveredByGlobal = COMPACT_META_CLASSES.some(name => selector.includes(`.${name}`)) &&
          new RegExp(`page[^{}]*\\.${COMPACT_META_CLASSES.find(name => selector.includes(`.${name}`))}[^{}]*\\{[\\s\\S]*?border-radius:\\s*(?:var\\(--ui-compact-radius,[^}]*?\\)|18rpx|12px|11px)\\s*!important`, 'i').test(GLOBAL_STYLE);
        if (!coveredByGlobal) {
          findings.push({
            file: relative(file),
            line: lineAt(source, ruleMatch.index),
            selector,
            message: '文本状态或操作控件仍使用胶囊圆角，且没有全局紧凑规则覆盖'
          });
        }
      }
    }
  }
  return findings;
}

function walk(dir, extension, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, extension, out);
    else if (entry.name.endsWith(extension)) out.push(full);
  }
  return out;
}

function relative(file) {
  return path.relative(ROOT, file).replace(/\\/g, '/');
}

function lineAt(source, offset) {
  return source.slice(0, offset).split('\n').length;
}

function readPageMarkup(file, ancestors = new Set()) {
  if (ancestors.has(file)) throw new Error('WXML include cycle: ' + file);
  const visited = new Set(ancestors); visited.add(file);
  const source = fs.readFileSync(file, 'utf8');
  let cursor = 0, output = '';
  while (cursor < source.length) {
    const start = source.indexOf('<', cursor);
    if (start < 0) return output + source.slice(cursor);
    output += source.slice(cursor, start);
    if (source.startsWith('<!--', start)) {
      const end = source.indexOf('-->', start + 4);
      cursor = end < 0 ? source.length : end + 3;
      continue;
    }
    let end = start + 1, quote = '';
    for (; end < source.length; end++) {
      const char = source[end];
      if (quote) { if (char === quote) quote = ''; }
      else if (char === '"' || char === "'") quote = char;
      else if (char === '>') break;
    }
    const tag = source.slice(start, end + 1);
    if (/^<include\s/.test(tag)) {
      const target = attrValue(tag, 'src');
      if (!target || target.includes('{{')) throw new Error('Invalid WXML include: ' + file);
      output += readPageMarkup(path.resolve(path.dirname(file), target), visited);
    } else output += tag;
    cursor = end + 1;
    if (/^<wxs(?:\s|>)/.test(tag) && !tag.endsWith('/>')) {
      const close = source.indexOf('</wxs>', cursor);
      if (close < 0) throw new Error('Unclosed WXS: ' + file);
      output += source.slice(cursor, close + 6); cursor = close + 6;
    }
  }
  return output;
}

// 引号感知地取出每一个起始 <picker ...> 标签，避免把属性值里的 > 当成标签结束。
function pickerTags(source) {
  const tags = [];
  let cursor = 0;
  while (cursor < source.length) {
    const start = source.indexOf('<picker', cursor);
    if (start < 0) break;
    const boundary = source[start + 7];
    if (boundary && /[\w-]/.test(boundary)) {
      cursor = start + 7;
      continue;
    }
    let quote = '';
    let end = -1;
    for (let index = start + 1; index < source.length; index += 1) {
      const char = source[index];
      if (quote) {
        if (char === quote) quote = '';
        continue;
      }
      if (char === '"' || char === "'") quote = char;
      else if (char === '>') {
        end = index;
        break;
      }
    }
    if (end < 0) break;
    tags.push({ start, tag: source.slice(start, end + 1) });
    cursor = end + 1;
  }
  return tags;
}

function scanPickerValues(source, file = '') {
  return pickerTags(source)
    .filter((item) => !item.tag.startsWith('</') && !/\svalue\s*=/.test(item.tag))
    .map((item) => ({
      file: relative(file),
      line: lineAt(source, item.start),
      message: '原生 picker 必须绑定 value，打开时才停留在当前选择'
    }));
}

// 弹窗打开时必须锁定背景滚动：页面要声明 <page-meta page-style>，并覆盖该窗口的可见标志。
// 遗漏会让用户在窗口边缘拖动时滚到窗口背后的页面内容。
function dialogVisibilityFlags(source) {
  const flags = [];
  const push = (flag, reason) => {
    const text = String(flag || '').trim();
    if (!text || /^(true|false)$/.test(text)) return;
    flags.push({ flag: text, reason });
  };
  for (const match of source.matchAll(/<(?:viewport-portal|root-portal)[^>]*wx:if="\{\{([^}]+)\}\}"/g)) {
    push(match[1], 'portal');
  }
  for (const match of source.matchAll(/class="[^"]*ui-overlay[^"]*"[\s\S]{0,120}?wx:if="\{\{([^}]+)\}\}"/g)) {
    push(match[1], 'overlay');
  }
  for (const match of source.matchAll(/<([a-z][\w-]*-[\w-]+)\b[^>]*\bvisible="\{\{([^}]+)\}\}"/g)) {
    if (/dialog|modal|picker|sheet|popup/i.test(match[1])) push(match[2], 'component:' + match[1]);
  }
  return flags;
}

function scanDialogScrollLock(source, file = '') {
  const flags = dialogVisibilityFlags(source);
  if (!flags.length) return [];
  const meta = tokenizeWxml(source).find((token) => /^<page-meta(?:\s|\/?>)/.test(token.raw));
  const pageStyle = meta ? attrValue(meta.raw, 'page-style') : '';
  const expressions = [...pageStyle.matchAll(/\{\{([\s\S]*?)\}\}/g)].map((match) => match[1]).join(' ');
  const locked = new Set([...expressions.matchAll(/[A-Za-z_$][\w$]*/g)].map((match) => match[0]));
  const issues = [];
  const seen = new Set();
  for (const item of flags) {
    const identifiers = [...item.flag.matchAll(/[A-Za-z_$][\w$]*/g)].map((match) => match[0]);
    if (identifiers.length && identifiers.every((identifier) => locked.has(identifier))) continue;
    if (seen.has(item.flag)) continue;
    seen.add(item.flag);
    const offset = source.indexOf(item.flag);
    issues.push({
      file: relative(file),
      line: offset >= 0 ? lineAt(source, offset) : 1,
      message: '弹窗可见标志未纳入 page-meta 背景锁定（' + item.reason + '）：' + item.flag
    });
  }
  return issues;
}

function attrValue(attrs, name) {
  const match = attrs.match(new RegExp(`\\b${name}\\s*=\\s*(["'])([\\s\\S]*?)\\1`));
  return match ? match[2] : '';
}

function classify(tag, className, hoverClass) {
  if (tag === 'button') return 'button';
  if (INPUT_TAGS.has(tag)) return 'field';
  if (/(ui-press-button|button-pressing)/.test(hoverClass)) return 'button';
  if (/(ui-press-card|control-pressing)/.test(hoverClass)) return 'card';
  if (/(ui-press-chip|chip-pressing)/.test(hoverClass)) return 'chip';
  if (/(chip|tab|pill|tag)/.test(className)) return 'chip';
  if (/(card|item|row|entry|tile)/.test(className)) return 'card';
  if (/(link|action|close|clear|btn|button)/.test(className)) return 'inline-action';
  return 'unclassified';
}

function tokenizeWxml(source) {
  const tokens = [];
  let cursor = 0;
  while (cursor < source.length) {
    const start = source.indexOf('<', cursor);
    if (start < 0) break;
    if (source.startsWith('<!--', start)) {
      const end = source.indexOf('-->', start + 4);
      if (end < 0) break;
      tokens.push({ raw: source.slice(start, end + 3), index: start });
      cursor = end + 3;
      continue;
    }
    if (!/[A-Za-z/!]/.test(source[start + 1] || '')) {
      cursor = start + 1;
      continue;
    }
    let quote = '';
    let end = -1;
    for (let index = start + 1; index < source.length; index += 1) {
      const char = source[index];
      if (quote) {
        if (char === quote) quote = '';
      } else if (char === '"' || char === "'") {
        quote = char;
      } else if (char === '>') {
        end = index;
        break;
      }
    }
    if (end < 0) break;
    const raw = source.slice(start, end + 1);
    tokens.push({ raw, index: start });
    if (/^<wxs\b/.test(raw)) {
      const wxsEnd = source.indexOf('</wxs>', end + 1);
      cursor = wxsEnd >= 0 ? wxsEnd : end + 1;
    } else {
      cursor = end + 1;
    }
  }
  return tokens;
}

function scanWxml(file) {
  const source = fs.readFileSync(file, 'utf8');
  const stack = [];
  const controls = [];
  for (const token of tokenizeWxml(source)) {
    const raw = token.raw;
    if (raw.startsWith('<!--')) continue;
    const close = raw.match(/^<\/([\w-]+)/);
    if (close) {
      for (let index = stack.length - 1; index >= 0; index -= 1) {
        if (stack[index].tag === close[1]) {
          stack.length = index;
          break;
        }
      }
      continue;
    }

    const start = raw.match(/^<([\w-]+)([\s\S]*?)\/?>(?:\s*)$/);
    if (!start) continue;
    const tag = start[1];
    const attrs = start[2] || '';
    const className = attrValue(attrs, 'class');
    const eventMatch = attrs.match(INTERACTIVE_ATTR);
    const nativeField = INPUT_TAGS.has(tag);
    // 正文只代理字段间的触摸。其他点击、长按和未完整绑定的容器仍逐项检查。
    const fieldDelegate = eventMatch && eventMatch[1] === 'bindtap'
      && ((tag === 'view' && className.split(/\s+/).includes('ui-dialog-scroll-content'))
        || (tag === 'scroll-view' && className.split(/\s+/).includes('ui-dialog-body')))
      && attrValue(attrs, 'bindtap') === 'onDialogFieldTap'
      && attrValue(attrs, 'bindtouchstart') === 'onDialogFieldTouchStart'
      && attrValue(attrs, 'bindtouchend') === 'onDialogFieldTouchEnd'
      && attrValue(attrs, 'bindtouchcancel') === 'onDialogFieldTouchCancel'
      && !/\b(catchtap|bindlongpress|catchlongpress|hover-class)\s*=/.test(attrs);
    const interactive = Boolean((eventMatch && !fieldDelegate) || nativeField || tag === 'button');
    const ancestor = [...stack].reverse().find(item => item.interactive);

    if (interactive) {
      const hoverClass = attrValue(attrs, 'hover-class');
      const eventType = eventMatch ? eventMatch[1] : tag === 'button' ? 'button' : 'native';
      const hoverStart = attrValue(attrs, 'hover-start-time');
      const hoverStay = attrValue(attrs, 'hover-stay-time');
      controls.push({
        file: relative(file),
        line: lineAt(source, token.index),
        tag,
        className,
        type: classify(tag, className, hoverClass),
        eventType,
        hoverClass,
        hoverStart,
        hoverStay,
        hoverStop: /\bhover-stop-propagation\s*=/.test(attrs),
        nonVisual: NON_VISUAL_TARGET.test(className),
        nestedIn: ancestor ? `${ancestor.tag}.${ancestor.className || '(no-class)'}` : '',
        nestedRisk: Boolean(ancestor && eventType === 'bindtap' && !/\bhover-stop-propagation\s*=/.test(attrs))
      });
    }

    const selfClosing = raw.endsWith('/>') || VOID_TAGS.has(tag);
    if (!selfClosing) stack.push({ tag, className, interactive });
  }
  return controls;
}

function classTokens(className) {
  return String(className || '').split(/\s+/).filter(Boolean);
}

function hasClass(className, target) {
  return classTokens(className).includes(target);
}

function ownsVisualSurface(className) {
  return classTokens(className).some(token => (
    token === 'card' ||
    token === 'section' ||
    token === 'edit-box' ||
    token === 'section-control-card' ||
    token.endsWith('-card') ||
    token.endsWith('-panel') ||
    token.endsWith('-surface')
  ));
}

function scanControlSurfaceContracts(file) {
  const source = fs.readFileSync(file, 'utf8');
  const stack = [];
  const findings = [];
  for (const token of tokenizeWxml(source)) {
    const raw = token.raw;
    if (raw.startsWith('<!--')) continue;
    const close = raw.match(/^<\/([\w-]+)/);
    if (close) {
      for (let index = stack.length - 1; index >= 0; index -= 1) {
        if (stack[index].tag === close[1]) {
          stack.length = index;
          break;
        }
      }
      continue;
    }

    const start = raw.match(/^<([\w-]+)([\s\S]*?)\/?>(?:\s*)$/);
    if (!start) continue;
    const tag = start[1];
    const attrs = start[2] || '';
    const className = attrValue(attrs, 'class');
    const parent = stack[stack.length - 1];
    const visualAncestor = [...stack].reverse().find(item => ownsVisualSurface(item.className));
    const inlineControlRow = [...stack].reverse().find(item => hasClass(item.className, 'ui-inline-control-row'));

    if (tag === 'input' && hasClass(className, 'ui-inline-control')) {
      findings.push({
        file: relative(file),
        line: lineAt(source, token.index),
        message: '原生输入框不能套用横排按钮的 inline-flex 样式。居中数字框使用 field-input ui-number-field。'
      });
    }

    if (tag === 'input' && hasClass(className, 'ui-number-field') &&
        (!hasClass(className, 'field-input') || (attrValue(attrs, 'placeholder') && attrValue(attrs, 'placeholder-class') !== 'ui-number-placeholder'))) {
      findings.push({
        file: relative(file),
        line: lineAt(source, token.index),
        message: '居中数字输入与占位提示使用同一组样式，避免失焦时错位。'
      });
    }

    if (hasClass(className, 'section-title') && !visualAncestor) {
      findings.push({
        file: relative(file),
        line: lineAt(source, token.index),
        message: '页面级 section-title 直接暴露，必须放入至少一层明确的卡片或玻璃控制表面'
      });
    }

    const groupedControl = ['section-title', 'tabs', 'tabs-card', 'toolbar-row', 'button-row', 'audit-filter-bar']
      .some(target => hasClass(className, target));
    if (parent && hasClass(parent.className, 'section-stack') && groupedControl) {
      findings.push({
        file: relative(file),
        line: lineAt(source, token.index),
        message: 'section-stack 的标题、页签或成组操作直接暴露，必须由 section-control-card 统一包裹'
      });
    }

    const legacyCardActionGroup = hasClass(className, 'list-actions') ||
      hasClass(className, 'list-actions-below') ||
      hasClass(className, 'rule-list-inline-actions') ||
      hasClass(className, 'hr-member-actions');
    if (legacyCardActionGroup && !hasClass(className, 'card-actions')) {
      findings.push({
        file: relative(file),
        line: lineAt(source, token.index),
        message: '卡片小操作必须使用 card-actions 统一操作行，不得继续保留页面私有排列'
      });
    }

    const isFilterScroll = hasClass(className, 'ui-list-filter-scroll');
    const parentIsRow = parent && hasClass(parent.className, 'ui-list-filter-row');
    const parentIsViewport = parent && hasClass(parent.className, 'ui-list-filter-viewport');
    if (isFilterScroll || (tag === 'scroll-view' && (parentIsRow || parentIsViewport))) {
      const row = parentIsViewport ? stack[stack.length - 2] : parent;
      if (!row || !hasClass(row.className, 'ui-list-filter-row') || !isFilterScroll ||
          tag !== 'scroll-view' || !/\sscroll-x(?:\s*=|\s|$)/.test(attrs) ||
          /(?:^|;)\s*(?:flex(?:-basis)?|width|min-width)\s*:/.test(attrValue(attrs, 'style'))) {
        findings.push({
          file: relative(file), line: lineAt(source, token.index),
          message: '横向筛选必须使用共享行及剩余宽度样式，禁止原生滚动区以内联宽度盖住末项'
        });
      }
    }
    if (hasClass(className, 'ui-list-filter-track') && !(parent && hasClass(parent.className, 'ui-list-filter-scroll'))) {
      findings.push({
        file: relative(file), line: lineAt(source, token.index),
        message: '筛选轨道必须完整放在原生横向滚动区中'
      });
    }

    if (hasClass(className, 'time-filter-row') && !hasClass(className, 'ui-inline-control-row')) {
      findings.push({
        file: relative(file),
        line: lineAt(source, token.index),
        message: '同排日期/时间筛选必须使用 ui-inline-control-row 统一纵向基线'
      });
    }

    if (hasClass(className, 'range-row') && !hasClass(className, 'ui-inline-control-row')) {
      findings.push({
        file: relative(file),
        line: lineAt(source, token.index),
        message: '同排日期/时间范围控件必须使用 ui-inline-control-row，禁止混用完整表单与紧凑控件高度'
      });
    }

    if (hasClass(className, 'rule-filter-row') && !hasClass(className, 'ui-inline-field-row')) {
      findings.push({
        file: relative(file),
        line: lineAt(source, token.index),
        message: '带标签的同行筛选字段必须使用 ui-inline-field-row 对齐实际控件底边'
      });
    }

    if (inlineControlRow &&
        (hasClass(className, 'time-pick') || hasClass(className, 'filter-clear')) &&
        !hasClass(className, 'ui-inline-control')) {
      findings.push({
        file: relative(file),
        line: lineAt(source, token.index),
        message: '同排选择器与清除按钮必须使用 ui-inline-control 共享物理高度，禁止页面 margin 造成错位'
      });
    }

    if (hasClass(className, 'app-view-tabs') && !hasClass(className, 'ui-compact-segmented')) {
      findings.push({
        file: relative(file),
        line: lineAt(source, token.index),
        message: '标题行中的宫格/列表切换必须使用 ui-compact-segmented，不得占用主页签高度'
      });
    }

    if (parent && hasClass(parent.className, 'ui-compact-segmented') &&
        hasClass(className, 'app-view-tab') && !hasClass(className, 'ui-compact-segmented-item')) {
      findings.push({
        file: relative(file),
        line: lineAt(source, token.index),
        message: '紧凑分段切换子项必须使用 ui-compact-segmented-item 共享紧凑高度'
      });
    }

    const selfClosing = raw.endsWith('/>') || VOID_TAGS.has(tag);
    if (!selfClosing) stack.push({ tag, className });
  }
  return findings;
}

function scanSelectionCardContracts(file) {
  const source = fs.readFileSync(file, 'utf8');
  const findings = [];
  for (const token of tokenizeWxml(source)) {
    const raw = token.raw;
    if (raw.startsWith('<!--') || raw.startsWith('</')) continue;
    const className = attrValue(raw, 'class');
    if (/selection-card-toggle|personnel-picker-avatar/.test(className)) {
      findings.push({ file: relative(file), line: lineAt(source, token.index),
        message: '已退役的独立选择胶囊和姓氏头像禁止恢复，必须使用整卡蓝色选中态' });
    }
    if (!hasClass(className, 'selection-option-card')) continue;
    if (!attrValue(raw, 'catchtap') || !attrValue(raw, 'aria-checked') ||
        !/selection-option-card-selected|personnel-picker-card-selected/.test(className)) {
      findings.push({ file: relative(file), line: lineAt(source, token.index),
        message: '选择卡片必须在整卡绑定选择事件、无障碍选中状态与蓝色选中类' });
    }
  }
  return findings;
}

function scanVisibleInternalIds(file) {
  const source = fs.readFileSync(file, 'utf8');
  const tokens = tokenizeWxml(source);
  const findings = [];
  const directInternalIdPattern = /^\s*(?:[\w$]+\.)*(?:openid|hrId|fileId|adminId|departmentId|identityId|workGroupId|submissionId|bookingId|activityId)\s*$/;
  let cursor = 0;
  let insideWxs = false;

  for (const token of tokens) {
    if (!insideWxs && token.index > cursor) {
      const text = source.slice(cursor, token.index);
      for (const expression of text.matchAll(/\{\{([\s\S]*?)\}\}/g)) {
        if (!directInternalIdPattern.test(expression[1])) continue;
        const offset = cursor + expression.index;
        findings.push({
          file: relative(file),
          line: lineAt(source, offset),
          expression: expression[0].replace(/\s+/g, ' ').trim()
        });
      }
    }

    if (/^<wxs\b/.test(token.raw)) insideWxs = true;
    if (/^<\/wxs\b/.test(token.raw)) insideWxs = false;
    cursor = token.index + token.raw.length;
  }

  return findings;
}

function scanStaticInlineStyles(file) {
  const source = fs.readFileSync(file, 'utf8');
  const findings = [];
  for (const match of source.matchAll(/\bstyle\s*=\s*(["'])([\s\S]*?)\1/g)) {
    if (/\{\{/.test(match[2]) && !/(?:^|;)\s*animation(?:-name)?\s*:/i.test(match[2])) continue;
    findings.push({
      file: relative(file),
      line: lineAt(source, match.index),
      style: match[2].replace(/\s+/g, ' ').trim()
    });
  }
  return findings;
}

function scanForbiddenEmojiIcons(file) {
  const source = fs.readFileSync(file, 'utf8');
  return [...source.matchAll(FORBIDDEN_EMOJI_ICON)].map(match => ({
    file: relative(file),
    line: lineAt(source, match.index),
    icon: match[0]
  }));
}

function scanAdminOrgContextContracts() {
  const pages = [
    {
      name: '评分管理',
      wxml: path.join(MINI_ROOT, 'subpackages', 'workspace', 'pages', 'admin', 'admin.wxml'),
      script: path.join(MINI_ROOT, 'subpackages', 'scoring', 'pages', 'admin', 'adminWorkbenchBehavior.js')
    },
    {
      name: '场地管理',
      wxml: path.join(MINI_ROOT, 'subpackages', 'venue', 'pages', 'venueManage', 'venueManagementContent.wxml'),
      script: path.join(MINI_ROOT, 'subpackages', 'venue', 'pages', 'venueManage', 'venueManagementBehavior.js')
    }
  ];
  const findings = [];
  for (const page of pages) {
    const markup = readPageMarkup(page.wxml);
    const script = fs.readFileSync(page.script, 'utf8');
    // 同一业务工作台可由普通岗位获权进入，管理身份仍必须保持深色。
    const currentRoleTone = /\btone="\{\{heroTone\}\}"/.test(markup)
      && (script.includes("heroTone: activeRole === 'admin' ? 'admin' : 'blue'") && script.includes('activeRole = activeSession.role')
        || script.includes("heroTone: organizationState.snapshot.role === 'admin' ? 'admin' : 'blue'") && script.includes('orgSession.consume(this)'));
    const checks = [
      ['统一顶部身份卡', /<workspace-hero\b/],
      ['管理端视觉样式', currentRoleTone ? /\btone="\{\{heroTone\}\}"/ : /\btone="admin"/],
      ['工作台品牌名称', /\bapp-name=(?:"WHUSU智慧工作台"|"\{\{[^}]+\}\}")/]
    ];
    for (const [label, pattern] of checks) {
      if (!pattern.test(markup)) findings.push({ page: page.name, message: `缺少${label}` });
    }
  }
  const sharedHero = fs.readFileSync(
    path.join(MINI_ROOT, 'components', 'workspace-hero', 'workspace-hero.wxml'),
    'utf8'
  );
  const sharedHeroScript = fs.readFileSync(
    path.join(MINI_ROOT, 'components', 'workspace-hero', 'workspace-hero.js'),
    'utf8'
  );
  const sharedChecks = [
    ['统一顶部卡缺少姓名', /personName/],
    ['统一顶部卡缺少身份', /identityName/],
    ['统一顶部卡缺少组织', /organizationName/],
    ['统一顶部卡缺少切换入口', /catchtap="onSwitchTap"/],
    ['统一顶部卡未将姓名作为主标题', /class="workspace-person-name"[^>]*>\{\{personName\}\}/],
    ['统一顶部卡未将页面名称降为元数据', /class="workspace-page-name"/]
  ];
  for (const [message, pattern] of sharedChecks) {
    if (!pattern.test(sharedHero)) findings.push({ page: '统一顶部身份卡', message });
  }
  if (!/\/subpackages\/org\/pages\/identitySwitch\/identitySwitch/.test(sharedHeroScript)) {
    findings.push({ page: '统一顶部身份卡', message: '切换入口未指向组织与身份页面' });
  }
  if (/personInitial|workspace-person-avatar|workspace-brand-mark/.test(sharedHero + sharedHeroScript)) {
    findings.push({ page: '统一顶部身份卡', message: '禁止首字头像或装饰性品牌方块' });
  }
  return findings;
}

function scanWorkspaceShellContracts() {
  const config = JSON.parse(fs.readFileSync(path.join(MINI_ROOT, 'app.json'), 'utf8'));
  const routes = [...(config.pages || [])];
  for (const subpackage of config.subPackages || []) {
    for (const page of subpackage.pages || []) routes.push(`${subpackage.root}/${page}`);
  }
  const heroExceptions = new Set([
    'subpackages/main/pages/login/login',
    'subpackages/org/pages/switch/switch',
    'subpackages/venue/pages/venueBookings/venueBookings',
    'subpackages/scoring/pages/admin/admin',
    // 用户要求签署页以文件为主体，限定这一专业页面不显示身份 Hero。
    'subpackages/audit/pages/signing/signing'
  ]);
  const findings = [];

  for (const route of routes) {
    const jsonFile = path.join(MINI_ROOT, `${route}.json`);
    const wxmlFile = path.join(MINI_ROOT, `${route}.wxml`);
    const scriptFile = path.join(MINI_ROOT, `${route}.js`);
    const pageConfig = JSON.parse(fs.readFileSync(jsonFile, 'utf8'));
    const script = fs.readFileSync(scriptFile, 'utf8');
    const markup = readPageMarkup(wxmlFile);
    const hasStaticTitle = /^.+ - WHUSU智慧工作台$/.test(pageConfig.navigationBarTitleText || '');
    const hasLocaleRuntimeTitle = !pageConfig.navigationBarTitleText &&
      /wx\.setNavigationBarTitle\s*\(\s*\{[\s\S]{0,320}?\btitle\s*:/.test(script);
    // 自绘顶栏页面没有原生标题栏，标题必须由统一顶栏组件渲染，且必须取自语言系统。
    const hasNavbarTitle = pageConfig.navigationStyle === 'custom' &&
      /<ui-navbar\b[^>]*\btitle="\{\{\s*[A-Za-z_$][\w$]*(?:\.[\w$]+)*\s*\}\}"/.test(markup);
    if (!hasStaticTitle && !hasLocaleRuntimeTitle && !hasNavbarTitle) {
      findings.push({
        file: relative(jsonFile),
        message: '页面标题必须使用“子应用名称 - WHUSU智慧工作台”，或由统一顶栏组件渲染语言系统标题'
      });
    }
    if (heroExceptions.has(route)) continue;
    if (!/<workspace-hero\b[^>]*\bapp-name=(?:"WHUSU智慧工作台"|"\{\{[^}]+\}\}")/.test(markup)) {
      findings.push({
        file: relative(wxmlFile),
        message: '业务页面缺少统一顶部身份卡'
      });
    }
  }

  const portalStyleFile = path.join(MINI_ROOT, 'subpackages', 'main', 'pages', 'portal', 'portal.wxss');
  const portalStyle = fs.readFileSync(portalStyleFile, 'utf8');
  const padStart = portalStyle.indexOf('@media (min-width: 520px)');
  const landscapeStart = portalStyle.indexOf('@media (min-width: 900px)');
  const phoneStyle = portalStyle.slice(0, padStart);
  const padStyle = portalStyle.slice(padStart, landscapeStart);
  const landscapeStyle = portalStyle.slice(landscapeStart);
  const gridChecks = [
    ['手机宫格必须铺满三列', phoneStyle, /grid-template-columns:\s*repeat\(3,\s*minmax\(0,\s*1fr\)\)/],
    ['Pad 竖屏宫格必须铺满四列', padStyle, /grid-template-columns:\s*repeat\(4,\s*minmax\(0,\s*1fr\)\)/],
    ['Pad 横屏宫格必须铺满五列', landscapeStyle, /grid-template-columns:\s*repeat\(5,\s*minmax\(0,\s*1fr\)\)/]
  ];
  for (const [message, source, pattern] of gridChecks) {
    if (!pattern.test(source)) findings.push({ file: relative(portalStyleFile), message });
  }
  return findings;
}

function scanVenueFlowVisibilityContract() {
  const file = path.join(MINI_ROOT, 'subpackages', 'venue', 'pages', 'venueManage', 'venueManagementContent.wxml');
  const scriptFile = path.join(MINI_ROOT, 'subpackages', 'venue', 'pages', 'venueManage', 'venueManagementBehavior.js');
  const source = hydrateGeneratedLocaleCopy(fs.readFileSync(file, 'utf8'), scriptFile);
  const findings = [];
  const checks = [
    ['借用规则页缺少审批流程列表', /approvalFlows/],
    ['借用规则页未说明暂无审批流程', /wx:if="\{\{!approvalFlows\.length\}\}"[^>]*>尚未设置审批流程，可新增流程并配置步骤。/],
    ['借用规则页缺少“指定第一步审批人”独立开关', /data-field="allow_designate_first"/],
    ['借用规则页缺少“指定下一步审批人”独立开关', /data-field="allow_designate_next"/]
  ];
  for (const [message, pattern] of checks) {
    if (!pattern.test(source)) findings.push({ file: relative(file), message });
  }
  if (/allow_designate_first[^\n]*\|\|[^\n]*allow_designate_next|allow_designate_next[^\n]*\|\|[^\n]*allow_designate_first/.test(source)) {
    findings.push({ file: relative(file), message: '第一步与下一步指定权限不得合并为同一显示或交互条件' });
  }

  const venueDetailFile = path.join(MINI_ROOT, 'subpackages', 'venue', 'components', 'venueBookingDetail', 'venueBookingDetail.wxml');
  const venueDetailJsonFile = path.join(MINI_ROOT, 'subpackages', 'venue', 'components', 'venueBookingDetail', 'venueBookingDetail.json');
  const venueDetailStyleFile = path.join(MINI_ROOT, 'subpackages', 'venue', 'components', 'venueBookingDetail', 'venueBookingDetail.wxss');
  const auditDetailFile = path.join(MINI_ROOT, 'subpackages', 'audit', 'pages', 'submissionDetail', 'submissionDetail.wxml');
  const sharedStyleFile = path.join(MINI_ROOT, 'subpackages', 'main', 'styles', 'home.wxss');
  const venueDetailSource = fs.readFileSync(venueDetailFile, 'utf8');
  const venueDetailConfig = JSON.parse(fs.readFileSync(venueDetailJsonFile, 'utf8'));
  const venueDetailStyle = fs.readFileSync(venueDetailStyleFile, 'utf8');
  const auditDetailSource = fs.readFileSync(auditDetailFile, 'utf8');
  const sharedStyleSource = fs.readFileSync(sharedStyleFile, 'utf8');
  const expandedClassPattern = /class="[^"]*\bflow-info\b[^"]*\bflow-info-expanded\b/;
  if (!expandedClassPattern.test(venueDetailSource)) {
    findings.push({ file: relative(venueDetailFile), message: '场地借用详情必须把展开状态直接写到可视 flow-info 卡片' });
  }
  if (venueDetailConfig.styleIsolation !== 'apply-shared') {
    findings.push({ file: relative(venueDetailJsonFile), message: '场地借用详情组件必须通过 apply-shared 接收页面级流程卡样式' });
  }
  if (/^\s*@import\s+['"][^'"]*(?:home|blue-polish)\.wxss['"]/m.test(venueDetailStyle)) {
    findings.push({ file: relative(venueDetailStyleFile), message: '自定义详情组件不得导入整份页面级 WXSS，应通过 apply-shared 接收共享样式' });
  }
  if (!expandedClassPattern.test(auditDetailSource)) {
    findings.push({ file: relative(auditDetailFile), message: '审核详情必须把展开状态直接写到可视 flow-info 卡片' });
  }

  const flowMarkupFiles = [
    auditDetailFile,
    venueDetailFile,
    path.join(MINI_ROOT, 'subpackages', 'venue', 'templates', 'approvalFlowContent.wxml'),
    path.join(MINI_ROOT, 'subpackages', 'venue', 'components', 'pendingApprovals', 'pendingApprovals.wxml'),
    path.join(MINI_ROOT, 'subpackages', 'venue', 'pages', 'venueBooking', 'venueBooking.wxml'),
    path.join(MINI_ROOT, 'subpackages', 'venue', 'pages', 'venueManage', 'venueManagementContent.wxml')
  ];
  for (const flowFile of flowMarkupFiles) {
    const flowSource = fs.readFileSync(flowFile, 'utf8');
    const stack = [];
    for (const token of tokenizeWxml(flowSource)) {
      const raw = token.raw;
      if (raw.startsWith('<!--')) continue;
      const close = raw.match(/^<\/([\w-]+)/);
      if (close) {
        for (let index = stack.length - 1; index >= 0; index -= 1) {
          if (stack[index].tag !== close[1]) continue;
          stack.length = index;
          break;
        }
        continue;
      }
      const start = raw.match(/^<([\w-]+)/);
      if (!start) continue;
      const classes = new Set(classList(raw));
      if (classes.has('flow-expand-detail') && !stack.some(item => item.classes.has('flow-info'))) {
        findings.push({
          file: relative(flowFile),
          line: flowSource.slice(0, token.index).split(/\r?\n/).length,
          message: '流程卡展开详情必须位于同一张 flow-info 可视卡片内部'
        });
      }
      if (!/\/\>\s*$/.test(raw)) stack.push({ tag: start[1], classes });
    }
    if (/class="[^"]*\bflow-info-comment\b/.test(flowSource)) {
      findings.push({ file: relative(flowFile), message: '审批意见只能在展开详情内显示，收起态不得重复展示' });
    }
  }
  if (!/\.flow-info\.flow-info-expanded\s*\{/.test(sharedStyleSource) ||
      !/\.flow-node\.flow-node-expanded\s*>\s*\.flow-info/.test(sharedStyleSource)) {
    findings.push({ file: relative(sharedStyleFile), message: '共享流程卡缺少稳定覆盖状态色的展开态选择器' });
  }
  const duplicateFlowStyles = walk(MINI_ROOT, '.wxss').filter(styleFile => {
    if (styleFile === sharedStyleFile) return false;
    const styleSource = fs.readFileSync(styleFile, 'utf8');
    return /^\s*\.flow-info\.flow-info-expanded\s*\{|^\s*\.flow-expand-detail\s*\{/m.test(styleSource);
  });
  for (const duplicateFile of duplicateFlowStyles) {
    findings.push({ file: relative(duplicateFile), message: '流程卡展开样式只能在 main/styles/home.wxss 维护，业务页面不得复制' });
  }
  return findings;
}

function scanLegacyRedirectUi() {
  const directory = path.join(MINI_ROOT, 'subpackages', 'venue', 'pages', 'venueBookings');
  const scriptFile = path.join(directory, 'venueBookings.js');
  const markupFile = path.join(directory, 'venueBookings.wxml');
  const script = fs.readFileSync(scriptFile, 'utf8');
  const markup = fs.readFileSync(markupFile, 'utf8');
  const significantLines = markup.split(/\r?\n/).filter(line => line.trim()).length;
  const findings = [];
  if (!/wx\.redirectTo\(\{\s*url:\s*['"]\/subpackages\/venue\/pages\/venueManage\/venueManage\?tab=bookings['"]/.test(script)) {
    findings.push({ file: relative(scriptFile), message: '旧借用管理入口未跳转到统一管理页' });
  }
  if (significantLines > 12 || /\bwx:for\b/.test(markup) || /\b(?:approve|reject|loadBookings)\b/.test(markup)) {
    findings.push({ file: relative(markupFile), message: '纯跳转页仍残留旧管理界面' });
  }
  return findings;
}

function classList(raw) {
  const match = raw.match(/\bclass\s*=\s*(["'])([\s\S]*?)\1/);
  return match ? match[2].split(/\s+/).filter(Boolean) : [];
}

function scanLayoutContracts(file) {
  const source = fs.readFileSync(file, 'utf8');
  const stack = [];
  const dialogs = [];
  const overlays = [];
  const dialogIssues = [];
  const dataLayoutIssues = [];
  const scrollContractIssues = [];
  const redundantDialogSingleSection = [];

  for (const token of tokenizeWxml(source)) {
    const raw = token.raw;
    if (raw.startsWith('<!--')) continue;
    const close = raw.match(/^<\/([\w-]+)/);
    if (close) {
      for (let index = stack.length - 1; index >= 0; index -= 1) {
        if (stack[index].tag !== close[1]) continue;
        const item = stack[index];
        if (item.tag === 'button' && /\{\{[^}]*\b\w*(?:SelectedCount|selectedCount|SelectionCount)\b[^}]*\}\}/.test(source.slice(item.contentStart, token.index))) {
          dataLayoutIssues.push({ file: relative(file), line: item.line, message: '确认按钮不得拼接动态已选数量；数量必须放在独立摘要中，保持动作短文案稳定' });
        }
        if (item.contentSurface && !item.contentSurface.isStack &&
          item.contentSurface.directElementChildren === 1 &&
          item.contentSurface.directSections === 1) {
          redundantDialogSingleSection.push({
            file: relative(file),
            line: item.contentSurface.line,
            message: '普通弹窗正文不得只包裹一张同质分区卡；单一表单或详情由正文表面直接承载'
          });
        }
        if (item.overlay) {
          const overlay = item.overlay;
          if (!overlay.hasBlocker) overlay.issues.push('弹窗遮罩缺少独立的全屏触摸阻断层');
          if (!overlay.hasShell) overlay.issues.push('弹窗遮罩缺少位于阻断层上方的窗口外壳');
          if (overlay.blockerIndex != null && overlay.shellIndex != null && overlay.blockerIndex > overlay.shellIndex) {
            overlay.issues.push('触摸阻断层必须位于窗口外壳之前，且与窗口外壳保持同级');
          }
          for (const message of overlay.issues) {
            scrollContractIssues.push({ file: relative(file), line: overlay.line, message });
          }
          overlays.push(overlay);
        }
        if (item.dialog) {
          const dialog = item.dialog;
          const modifiers = ['ui-dialog-shell--compact', 'ui-dialog-shell--complex', 'ui-dialog-shell--wide']
            .filter(name => dialog.classes.has(name));
          const isSignatureCanvasDialog = dialog.classes.has('signature-popup-card');
          if (!isSignatureCanvasDialog && modifiers.length !== 1) dialog.issues.push('弹窗必须且只能声明一个尺寸修饰符');
          const requiresStructure = isSignatureCanvasDialog || dialog.classes.has('ui-dialog-shell--complex') || dialog.classes.has('ui-dialog-shell--wide');
          if (requiresStructure && !dialog.hasHeader) dialog.issues.push('复杂弹窗缺少 ui-dialog-header');
          if (requiresStructure && !dialog.hasBody) dialog.issues.push('复杂弹窗缺少 ui-dialog-body');
          if (dialog.hasBody && !dialog.hasContentSurface) dialog.issues.push('弹窗正文缺少 ui-dialog-content 内容表面');
          if (dialog.classes.has('ui-dialog-shell--compact') && !dialog.hasBody && !dialog.hasCompactContent) {
            dialog.issues.push('短弹窗必须使用 ui-dialog-compact-content 包裹正文');
          }
          for (const message of dialog.issues) {
            dialogIssues.push({ file: relative(file), line: dialog.line, message, className: [...dialog.classes].join(' ') });
          }
          dialogs.push({
            file: relative(file),
            line: dialog.line,
            className: [...dialog.classes].join(' '),
            hasHeader: dialog.hasHeader,
            hasBody: dialog.hasBody,
            hasFooter: dialog.hasFooter
          });
        }
        stack.length = index;
        break;
      }
      continue;
    }

    const open = raw.match(/^<([\w-]+)/);
    if (!open || raw.startsWith('<!')) continue;
    const tag = open[1];
    const classes = new Set(classList(raw));
    const line = lineAt(source, token.index);
    const directParent = stack[stack.length - 1];
    const dialogAncestor = [...stack].reverse().find(item => item.dialog);
    const overlayAncestor = [...stack].reverse().find(item => item.overlay);
    const scrollAncestor = [...stack].reverse().find(item => item.tag === 'scroll-view');
    const visualClass = attrValue(raw, 'class');
    if (tag === 'button' && /\?\s*['"]primary-btn['"]\s*:\s*['"]secondary-btn['"]/.test(visualClass)
      && !classes.has('ui-choice-mode')) {
      dataLayoutIssues.push({ file: relative(file), line, message: '模式切换请使用 ui-choice 或 ui-choice-mode，避免套用主操作配色' });
    }
    if (classes.has('ui-static-badge') && (tag === 'button' || INTERACTIVE_ATTR.test(raw))) {
      dataLayoutIssues.push({ file: relative(file), line, message: '静态气泡不得承担点击或切换动作' });
    }

    // 正文之外只允许有界结构；业务字段、长说明和工具栏不能挤占列表高度。
    if (directParent?.dialog && directParent.dialog.classes.has('ui-dialog-shell--complex')) {
      const fixedRoles = ['ui-dialog-header', 'ui-dialog-body', 'ui-dialog-footer', 'scroll-hint', 'rules-tabs', 'detail-loading'];
      const isLoadingBody = classes.has('modal-body') && /wx:if="\{\{loadingDetailHr\}\}"/.test(raw);
      if (!fixedRoles.some(name => classes.has(name)) && !isLoadingBody && tag !== 'wxs') {
        dataLayoutIssues.push({ file: relative(file), line, message: '复杂弹窗的业务字段、工具栏和可增长说明必须放入滚动正文，不能作为外壳的额外固定子项' });
      }
    }
    if (classes.has('hr-import-preview-source') && stack.some(item => item.classes?.has('ui-dialog-header'))) {
      dataLayoutIssues.push({ file: relative(file), line, message: '长文件名与工作表名必须放滚动正文，不能撑高固定标题挤掉控件' });
    }

    if (tag === 'text' && classes.has('picker-display')) {
      dataLayoutIssues.push({ file: relative(file), line, message: '完整选择框必须使用块级 view 承载白色表面，不得使用行内 text' });
    }
    if (classes.has('pick-row') && !classes.has('ui-field-control-host')) {
      dataLayoutIssues.push({ file: relative(file), line, message: '完整选择入口缺少 ui-field-control-host，可能被父级压缩' });
    }
    if ((classes.has('timeline-handle') || classes.has('admin-time-handle') || classes.has('tl-handle-wrap')) &&
        stack.some(item => item.classes && item.classes.has('timeline-bar'))) {
      dataLayoutIssues.push({ file: relative(file), line, message: '时间手柄必须位于裁切条之外，禁止被时间条裁切' });
    }

    if (directParent?.contentSurface) {
      directParent.contentSurface.directElementChildren += 1;
      if (classes.has('ui-dialog-section')) directParent.contentSurface.directSections += 1;
    }

    if (tag === 'root-portal') {
      if (relative(file) !== 'miniprogram/components/viewport-portal/viewport-portal.wxml' || !/\benable="\{\{true\}\}"/.test(raw)) {
        dialogIssues.push({ file: relative(file), line, message: '业务页面不得直接声明 root-portal，必须通过按需创建的 viewport-portal 使用', className: '' });
      }
    }
    if (tag === 'viewport-portal' && !/\bwx:if=/.test(raw)) {
      dialogIssues.push({ file: relative(file), line, message: 'viewport-portal 必须直接带 wx:if，关闭弹窗时销毁整个原生脱离层', className: '' });
    }

    if ([...classes].some(name => LEGACY_OVERLAYS.has(name)) &&
      !classes.has('ui-overlay') && !classes.has('ui-sheet-overlay')) {
      dialogIssues.push({ file: relative(file), line, message: '弹窗遮罩缺少 ui-overlay', className: [...classes].join(' ') });
    }
    const isLoginSheet = relative(file) === 'miniprogram/subpackages/main/pages/login/login.wxml' && classes.has('ui-sheet-overlay');
    const isSignatureCanvasOverlay = classes.has('signature-pad-overlay');
    if ((classes.has('ui-overlay') || classes.has('ui-sheet-overlay')) &&
      !isLoginSheet && !isSignatureCanvasOverlay && !stack.some(item => item.tag === 'root-portal' || item.tag === 'viewport-portal')) {
      dialogIssues.push({ file: relative(file), line, message: '弹窗必须由按需创建的 root-portal 提升到页面根层，不能跟随页面滚动', className: [...classes].join(' ') });
    }
    if (isSignatureCanvasOverlay && stack.some(item => item.tag === 'root-portal' || item.tag === 'viewport-portal')) {
      dialogIssues.push({ file: relative(file), line, message: '签名 Canvas 弹窗禁止进入 Portal，必须直接位于页面根节点固定遮罩中', className: [...classes].join(' ') });
    }

    let overlay = null;
    if (classes.has('ui-overlay') || classes.has('ui-sheet-overlay')) {
      overlay = {
        line,
        classes,
        hasBlocker: false,
        hasShell: false,
        blockerIndex: null,
        shellIndex: null,
        issues: []
      };
    } else if (overlayAncestor) {
      const currentOverlay = overlayAncestor.overlay;
      if (classes.has('ui-overlay-blocker')) {
        currentOverlay.hasBlocker = true;
        currentOverlay.blockerIndex = token.index;
        if (stack[stack.length - 1]?.overlay !== currentOverlay) {
          currentOverlay.issues.push(`第 ${line} 行的全屏阻断层必须是遮罩的直接子级`);
        }
        if (tag !== 'view' || !/\bcatchtouchmove\s*=\s*(["'])noop\1/.test(raw)) {
          currentOverlay.issues.push(`第 ${line} 行的全屏阻断层必须使用 view + catchtouchmove=\"noop\"`);
        }
      }
      if (classes.has('ui-dialog-shell') || classes.has('signature-popup-card')) {
        currentOverlay.hasShell = true;
        currentOverlay.shellIndex = token.index;
        if (stack[stack.length - 1]?.overlay !== currentOverlay) {
          currentOverlay.issues.push(`第 ${line} 行的窗口外壳必须与全屏阻断层同级`);
        }
      }
    }

    let dialog = null;
    if (classes.has('ui-dialog-shell') || classes.has('signature-popup-card') || [...classes].some(name => LEGACY_DIALOG_SHELLS.has(name))) {
      dialog = {
        line,
        classes,
        hasHeader: false,
        hasBody: false,
        hasFooter: false,
        hasContentSurface: false,
        hasCompactContent: false,
        issues: classes.has('ui-dialog-shell') || classes.has('signature-popup-card') ? [] : ['弹窗壳缺少 ui-dialog-shell']
      };
    } else if (dialogAncestor) {
      const current = dialogAncestor.dialog;
      if (classes.has('ui-dialog-header')) current.hasHeader = true;
      if (classes.has('ui-dialog-body')) current.hasBody = true;
      if (classes.has('ui-dialog-content')) current.hasContentSurface = true;
      if (classes.has('ui-dialog-compact-content')) current.hasCompactContent = true;
      if (classes.has('ui-dialog-footer')) {
        current.hasFooter = true;
        if (scrollAncestor) current.issues.push(`第 ${line} 行操作栏位于 scroll-view 内`);
      }
    }

    const contentSurface = classes.has('ui-dialog-content') ? {
      line,
      isStack: classes.has('ui-dialog-content--stack'),
      directElementChildren: 0,
      directSections: 0
    } : null;

    if ([...classes].some(name => LEGACY_COMPLEX_GRIDS.has(name)) && !classes.has('ui-data-grid--complex')) {
      dataLayoutIssues.push({ file: relative(file), line, message: '复杂数据表缺少 ui-data-grid--complex' });
    }
    if (classes.has('timetable-scroll') && !classes.has('ui-data-grid--specialized')) {
      dataLayoutIssues.push({ file: relative(file), line, message: '专业时间网格缺少 ui-data-grid--specialized' });
    }

    if ((classes.has('ui-overlay') || classes.has('ui-dialog-shell')) &&
      /\bcatchtouchmove\s*=/.test(raw) && !classes.has('ui-dialog-touch-lock')) {
      scrollContractIssues.push({ file: relative(file), line, message: '弹窗遮罩或外壳不得拦截主体触摸移动' });
    }

    if (tag === 'scroll-view' && classes.has('ui-dialog-body')) {
      const modifiers = ['ui-dialog-scroll--fill', 'ui-dialog-scroll--pane', 'ui-dialog-scroll--x', 'ui-dialog-scroll--both']
        .filter(name => classes.has(name));
      const hasScrollX = /\sscroll-x(?:\s*=|\s|\/?\>)/.test(raw);
      const hasScrollY = /\sscroll-y(?:\s*=|\s|\/?\>)/.test(raw);
      const hasEnhanced = /\benhanced\s*=\s*(["'])\{\{true\}\}\1/.test(raw);
      const hasNestedScroll = /\bnested-scroll-enabled\s*=\s*(["'])\{\{true\}\}\1/.test(raw);
      if (modifiers.length !== 1) {
        scrollContractIssues.push({ file: relative(file), line, message: '弹窗 scroll-view 必须且只能声明一种滚动视口类型' });
      } else if (modifiers[0] === 'ui-dialog-scroll--x' && (!hasScrollX || hasScrollY)) {
        scrollContractIssues.push({ file: relative(file), line, message: '横向滚动视口必须只启用 scroll-x' });
      } else if (modifiers[0] === 'ui-dialog-scroll--both' && (!hasScrollX || !hasScrollY)) {
        scrollContractIssues.push({ file: relative(file), line, message: '专业双向滚动视口必须同时启用 scroll-x 和 scroll-y' });
      } else if (['ui-dialog-scroll--fill', 'ui-dialog-scroll--pane'].includes(modifiers[0]) && !hasScrollY) {
        scrollContractIssues.push({ file: relative(file), line, message: '纵向滚动视口必须启用 scroll-y' });
      }
      if (hasScrollY && (!hasEnhanced || !hasNestedScroll)) {
        scrollContractIssues.push({
          file: relative(file),
          line,
          message: '弹窗纵向滚动区必须启用 enhanced 与 nested-scroll-enabled，保证内层列表优先滚动'
        });
      }
    }

    const selfClosing = raw.endsWith('/>') || VOID_TAGS.has(tag);
    if (!selfClosing) stack.push({ tag, classes, line, contentStart: token.index + raw.length, dialog, overlay, contentSurface, conditional: /\bwx:if="\{\{[^}]+\}\}"/.test(raw) });
  }

  return { dialogs, overlays, dialogIssues, dataLayoutIssues, scrollContractIssues, redundantDialogSingleSection };
}

function scanWxss(file) {
  const raw = fs.readFileSync(file, 'utf8');
  // 注释不是选择器：把注释内容替换成等长空白（换行保留），
  // 否则注释里的 .ui-dialog-shell / calc(100vh - …) 会被当成规则里的选择器和声明。
  const source = raw.replace(/\/\*[\s\S]*?\*\//g, (block) => block.replace(/[^\n]/g, ' '));
  const shellActive = [];
  const nativeInputFlex = [];
  const unsafeControlEllipsis = [];
  const fixedDataColumns = [];
  const pillButtonRadius = [];
  const stackedButtonMetrics = [];
  const forcedDialogViewport = [];
  const miscenteredDialogShell = [];
  const misalignedTitleAccent = [];
  const rawFontSizes = [];
  const oversizedDecorativeHero = [];
  const forcedContentViewport = [];
  const oversizedContentPadding = [];
  const flattenedDialogSurfaces = [];
  const duplicateDialogWrapperSurfaces = [];
  const rulePattern = /([^{}]+)\{([^{}]*)\}/g;
  let ruleMatch;
  while ((ruleMatch = rulePattern.exec(source))) {
    const selector = ruleMatch[1];
    const declarations = ruleMatch[2];
    if (/(?:detail-popup-form|form-body|detail-body|ui-dialog-content)/i.test(selector) &&
      /padding\s*:\s*0(?:\s|;|$)/i.test(declarations) &&
      /background\s*:\s*(?:none|transparent)/i.test(declarations) &&
      /border\s*:\s*(?:none|0)/i.test(declarations)) {
      flattenedDialogSurfaces.push({
        file: relative(file),
        line: lineAt(source, ruleMatch.index),
        selector: selector.trim().replace(/\s+/g, ' '),
        message: '弹窗正文分区不得同时清空内边距、背景和边框，避免内容贴边且失去层级'
      });
    }
    if (/\.(?:detail-popup-form|form-body|detail-body)\b/i.test(selector)) {
      const visualSurfaceProperties = [
        /padding\s*:/i,
        /background\s*:/i,
        /border(?:-radius)?\s*:/i,
        /box-shadow\s*:/i
      ].filter(pattern => pattern.test(declarations)).length;
      if (visualSurfaceProperties >= 3) {
        duplicateDialogWrapperSurfaces.push({
          file: relative(file),
          line: lineAt(source, ruleMatch.index),
          selector: selector.trim().replace(/\s+/g, ' '),
          message: '弹窗单一表单或详情包裹层不得重新绘制与正文同质的卡片表面'
        });
      }
    }
    if (
      /\.(?:section-title|list-title|profile-field-title|merit-group-label|rule-panel-title)::before\b/.test(selector) &&
      /content\s*:\s*["']{2}/.test(declarations) &&
      /position\s*:\s*absolute/.test(declarations) &&
      !/display\s*:\s*none/.test(declarations) &&
      (!/top\s*:\s*50%/.test(declarations) || !/transform\s*:\s*translateY\(-50%\)/.test(declarations))
    ) {
      misalignedTitleAccent.push({
        file: relative(file),
        line: lineAt(source, ruleMatch.index),
        selector: selector.trim().replace(/\s+/g, ' '),
        message: '标题左侧色条必须相对完整标题块垂直居中，不能使用固定顶部偏移'
      });
    }
    for (const fontSize of declarations.matchAll(/font-size\s*:\s*(\d+(?:\.\d+)?)(r?px)\b/gi)) {
      rawFontSizes.push({
        file: relative(file),
        line: lineAt(source, ruleMatch.index + fontSize.index),
        selector: selector.trim().replace(/\s+/g, ' '),
        value: `${fontSize[1]}${fontSize[2]}`,
        message: '可见文字和字形必须使用统一语义字阶，禁止页面局部裸写 rpx/px 破坏跨设备比例'
      });
    }
    const ordinaryContentShell = /(card|panel|section|wrapper|wrap|container|hero|banner)/i.test(selector) &&
      !/(^|[\s,>])(?:page|\.page)\b|::(?:before|after)|timetable|signature|canvas|keyboard|ui-data-grid|ui-dialog-scroll|preview|placement/i.test(selector);
    if (ordinaryContentShell) {
      for (const dimension of declarations.matchAll(/(?:^|;)\s*(height|min-height)\s*:\s*(\d+(?:\.\d+)?)(r?px|vh)\b/gi)) {
        const value = Number(dimension[2]);
        const unit = dimension[3].toLowerCase();
        const tooLarge = (unit === 'rpx' && value >= 240) ||
          (unit === 'px' && value >= 180) ||
          (unit === 'vh' && value >= 35);
        if (!tooLarge) continue;
        forcedContentViewport.push({
          file: relative(file),
          line: lineAt(source, ruleMatch.index + dimension.index),
          selector: selector.trim().replace(/\s+/g, ' '),
          value: `${dimension[1]}: ${dimension[2]}${dimension[3]}`,
          message: '普通包裹型控件不得用大块固定/最小高度制造空白，应由内容自然撑开'
        });
      }
      for (const padding of declarations.matchAll(/padding-(top|bottom)\s*:\s*(\d+(?:\.\d+)?)(r?px)\b/gi)) {
        const value = Number(padding[2]);
        const unit = padding[3].toLowerCase();
        if ((unit === 'rpx' && value < 96) || (unit === 'px' && value < 64)) continue;
        oversizedContentPadding.push({
          file: relative(file),
          line: lineAt(source, ruleMatch.index + padding.index),
          selector: selector.trim().replace(/\s+/g, ' '),
          value: `padding-${padding[1]}: ${padding[2]}${padding[3]}`,
          message: '普通包裹型控件不得用异常大的单侧内边距制造无信息空区'
        });
      }
    }
    if (/\.field-input\b/.test(selector) && /display\s*:\s*(?:inline-)?flex\b/i.test(declarations)) {
      nativeInputFlex.push({
        file: relative(file),
        line: lineAt(source, ruleMatch.index),
        selector: selector.trim().replace(/\s+/g, ' ')
      });
    }
    if (/(?:text-overflow\s*:\s*ellipsis\b|-webkit-line-clamp\s*:\s*[1-9])/i.test(declarations) &&
      /(button|\bbtn\b|picker|action|\btab\b|title|name|column-label|field-label|option-label|result-group-label|app-grid-label|primary-btn|secondary-btn|danger-btn|ui-data-cell--primary|ui-data-cell--action|csv-mapping-primary-text|csv-mapping-picker-value)/i.test(selector)) {
      unsafeControlEllipsis.push({
        file: relative(file),
        line: lineAt(source, ruleMatch.index),
        selector: selector.trim().replace(/\s+/g, ' ')
      });
    }
    if (/(csv-mapping-col|task-col|result-col|popup-col)/i.test(selector) &&
      /flex\s*:\s*0\s+0\s+(?:\d+(?:\.\d+)?)(?:r?px)\b/i.test(declarations)) {
      fixedDataColumns.push({
        file: relative(file),
        line: lineAt(source, ruleMatch.index),
        selector: selector.trim().replace(/\s+/g, ' ')
      });
    }
    if (FULL_SIZE_BUTTON_SELECTOR.test(selector) &&
      /border-radius\s*:\s*(?:999(?:r?px)|50%)\b/i.test(declarations)) {
      pillButtonRadius.push({
        file: relative(file),
        line: lineAt(source, ruleMatch.index),
        selector: selector.trim().replace(/\s+/g, ' '),
        message: '原生文字按钮禁止使用胶囊/圆形半径，请改为 24–28rpx（Pad 11–14px）柔和圆角矩形'
      });
    }
    if (FULL_SIZE_BUTTON_SELECTOR.test(selector)) {
      const minHeight = declarations.match(/min-height\s*:\s*(\d+(?:\.\d+)?)(r?px)\b/i);
      const lineHeight = declarations.match(/line-height\s*:\s*(\d+(?:\.\d+)?)(r?px)\b/i);
      const fixedHeight = declarations.match(/(?:^|;)\s*height\s*:\s*(\d+(?:\.\d+)?)(r?px)\b/i);
      const paddingShorthand = declarations.match(/(?:^|;)\s*padding\s*:\s*(\d+(?:\.\d+)?)(r?px)\b/i);
      const paddingTop = declarations.match(/padding-top\s*:\s*(\d+(?:\.\d+)?)(r?px)\b/i);
      const paddingBottom = declarations.match(/padding-bottom\s*:\s*(\d+(?:\.\d+)?)(r?px)\b/i);
      const hasFixedVerticalPadding = [paddingShorthand, paddingTop, paddingBottom]
        .some(match => match && Number(match[1]) > 0);
      if (fixedHeight && lineHeight && hasFixedVerticalPadding && fixedHeight[2] === lineHeight[2]) {
        const height = Number(fixedHeight[1]);
        const line = Number(lineHeight[1]);
        if (line >= height * 0.75) {
          stackedButtonMetrics.push({
            file: relative(file),
            line: lineAt(source, ruleMatch.index),
            selector: selector.trim().replace(/\s+/g, ' '),
            message: '文字按钮不得同时设置接近按钮高度的固定行高和非零上下内边距；文本盒会溢出或形成异常留白'
          });
        }
      } else if (minHeight && lineHeight && !fixedHeight && minHeight[2] === lineHeight[2]) {
        const minimum = Number(minHeight[1]);
        const line = Number(lineHeight[1]);
        const absoluteFloor = minHeight[2] === 'px' ? 28 : 44;
        if (line >= absoluteFloor && line >= minimum * 0.75) {
          stackedButtonMetrics.push({
            file: relative(file),
            line: lineAt(source, ruleMatch.index),
            selector: selector.trim().replace(/\s+/g, ' '),
            message: '文字按钮不得用接近最小高度的固定行高；它会与继承的上下内边距叠加并形成异常高按钮'
          });
        }
      }
    }
    if (/(popup|modal|dialog|sheet)/i.test(selector) &&
      /(?:^|;)\s*height\s*:\s*(?:\d+(?:\.\d+)?vh|calc\(\s*100vh\b)/i.test(declarations) &&
      // 允许外层正文 scroll-view 取视口派生的确定高度：微信原生 scroll-view 只有在
      // 拿到确定高度时才建立滚动量，height:auto 会让弹窗拖不动。这是正文契约，
      // 不是把普通弹窗外壳强制成全屏。
      !/(timetable|placement|signature|canvas|keyboard|ui-dialog-shell--wide|ui-dialog-shell--viewport|ui-dialog-scroll--both|scroll-view\.ui-dialog-body|sheet-mask|^\s*\.sheet\s*$)/i.test(selector)) {
      forcedDialogViewport.push({
        file: relative(file),
        line: lineAt(source, ruleMatch.index),
        selector: selector.trim().replace(/\s+/g, ' '),
        message: '普通内容弹窗不得强制占据固定视口高度；应按内容生长并只在溢出时滚动'
      });
    }
    // 选择器里同时出现 .ui-overlay 与 .ui-dialog-shell（后代或直接子级皆可），
    // 且几何值仍是视口锚定（fixed + 50vh/50vw/translate(-50%)）时视为合规：
    // 共享壳用后代选择器，页面为重申同一套几何会写成带类名链的直接子级。
    const isViewportAnchoredDialog = /\.ui-overlay\b[^{,]*\.ui-dialog-shell\b/i.test(selector) &&
      /position\s*:\s*fixed\b/i.test(declarations) &&
      /(?:top\s*:\s*(?:calc\(\s*)?50vh|left\s*:\s*50vw|transform\s*:\s*translate\(\s*-?50%)/i.test(declarations);
    if (/(?:\.ui-dialog-shell\b|\.dialog-panel\b|\.message-switch-dialog\b|\.permission-dialog\b|\.popup-card\b|\.modal-card\b)/i.test(selector) &&
      /position\s*:\s*(?:absolute|fixed)\b/i.test(declarations) &&
      /(?:left|right|inset|transform)\s*:/i.test(declarations) &&
      !isViewportAnchoredDialog &&
      !/(sheet-panel|timetable|placement|signature|canvas|keyboard)/i.test(selector)) {
      miscenteredDialogShell.push({
        file: relative(file),
        line: lineAt(source, ruleMatch.index),
        selector: selector.trim().replace(/\s+/g, ' '),
        message: '居中弹窗壳不得自行使用绝对定位或横向锚点；水平和垂直居中必须只由 ui-overlay 负责'
      });
    }
    const transformValue = declarations.match(/transform\s*:\s*([^;]+)/i);
    const animationValue = declarations.match(/animation(?:-name)?\s*:\s*([^;]+)/i);
    const hasMotion = Boolean(
      (transformValue && !/^none\b/i.test(transformValue[1].trim())) ||
      (animationValue && !/^none\b/i.test(animationValue[1].trim()))
    );
    const clearsCenteredDialogTransform = Boolean(
      transformValue && /^none\b/i.test(transformValue[1].trim()) &&
      /\.(?:popup-card|modal-card):active\b/i.test(selector)
    );
    if (clearsCenteredDialogTransform) {
      shellActive.push({
        file: relative(file),
        line: lineAt(source, ruleMatch.index),
        selector: selector.trim().replace(/\s+/g, ' '),
        message: '弹窗按下时不得清除用于视口居中的 transform'
      });
    }
    if (!hasMotion) continue;
    for (const shell of SHELL_NAMES) {
      const pattern = new RegExp(`\\.${shell.replace('-', '\\-')}:active`);
      if (pattern.test(selector)) {
        shellActive.push({
          file: relative(file),
          line: lineAt(source, ruleMatch.index),
          selector: `.${shell}:active`
        });
      }
    }
  }

  for (const media of source.matchAll(/@media\s*\(min-width:\s*900px\)\s*\{([\s\S]*?)(?=\n@media|\s*$)/g)) {
    const mediaBody = media[1];
    const heroRule = /([^{}]*(?:hero|banner|welcome)[^{}]*)\{([^{}]*)\}/gi;
    let heroMatch;
    while ((heroMatch = heroRule.exec(mediaBody))) {
      const declarations = heroMatch[2];
      const forcedHeight = declarations.match(/(?:min-)?height\s*:\s*(\d+(?:\.\d+)?)px\b/i);
      if (!forcedHeight || Number(forcedHeight[1]) < 240) continue;
      oversizedDecorativeHero.push({
        file: relative(file),
        line: lineAt(source, media.index + heroMatch.index),
        selector: heroMatch[1].trim().replace(/\s+/g, ' '),
        value: `${forcedHeight[1]}px`,
        message: 'Pad 横屏装饰性 Hero 不得强占大块固定高度，应由内容和紧凑内边距决定高度'
      });
    }
  }

  return {
    file: relative(file),
    important: (source.match(/!important/g) || []).length,
    transitionAll: (source.match(/transition\s*:\s*all/g) || []).length,
    willChange: (source.match(/will-change\s*:/g) || []).length,
    illegalColors: [...source.matchAll(BANNED_COLORS)].map(match => ({
      file: relative(file),
      line: lineAt(source, match.index),
      color: match[0].toLowerCase()
    })),
    media520: /@media\s*\(min-width:\s*520px\)/.test(source),
    media900: /@media\s*\(min-width:\s*900px\)/.test(source),
    shellActive,
    nativeInputFlex,
    unsafeControlEllipsis,
    fixedDataColumns,
    pillButtonRadius,
    stackedButtonMetrics,
    forcedDialogViewport,
    miscenteredDialogShell,
    misalignedTitleAccent,
    rawFontSizes,
    oversizedDecorativeHero,
    forcedContentViewport,
    oversizedContentPadding,
    flattenedDialogSurfaces,
    duplicateDialogWrapperSurfaces,
    oversizedTimetable: [...source.matchAll(/\.timetable-scroll\s*\{[^{}]*height\s*:\s*(\d{3,})rpx/gi)]
      .filter(match => Number(match[1]) >= 900)
      .map(match => ({ file: relative(file), line: lineAt(source, match.index), height: match[1] + 'rpx' }))
  };
}

const wxmlFiles = walk(MINI_ROOT, '.wxml');
const controls = wxmlFiles.flatMap(scanWxml);
const controlSurfaceIssues = wxmlFiles.flatMap(scanControlSurfaceContracts);
const selectionCardIssues = wxmlFiles.flatMap(scanSelectionCardContracts);
const pickerUsage = { 'personnel-picker': 0, 'scoring-object-picker': 0 };
let actionPairs = 0;
for (const file of wxmlFiles) {
  const location = relative(file);
  if (location.includes('/package-resources/')) continue;
  const source = fs.readFileSync(file, 'utf8');
  const fail = (token, message) => selectionCardIssues.push({ file:location, line:lineAt(source,token.index), message });
  for (const token of tokenizeWxml(source)) {
    const raw = token.raw;
    if (raw.startsWith('<!--') || raw.startsWith('</')) continue;
    if (hasClass(attrValue(raw, 'class'), 'ui-action-pair')) actionPairs++;
    if (/^<admin-candidate-list\b/.test(raw) ||
        /^<viewport-portal\b/.test(raw) && /(?:auditMultiPickerVisible|auditIdentityPickerVisible|condMultiPickerVisible|adminCandidatePickerVisible)/.test(raw)) {
      fail(token,'禁止恢复私有人员或对象候选弹窗');
    }
    const match = raw.match(/^<(personnel-picker|scoring-object-picker)\b/);
    if (!match) continue;
    const tag = match[1];
    pickerUsage[tag]++;
    if (['confirm','cancel'].some(event => !attrValue(raw,'bind' + event) && !attrValue(raw,'bind:' + event))) {
      fail(token,'选择器缺少确认或取消回调');
    }
    const base = location.slice('miniprogram/'.length,-5);
    const hosts = base.endsWith('adminWorkbenchContent')
      ? [base.slice(0,-'Content'.length),'subpackages/workspace/pages/admin/admin']
      : base.endsWith('venueManagementContent') ? [base.slice(0,-'Content'.length),base.slice(0,-'mentContent'.length)] : [base];
    for (const host of hosts) {
      const configPath = path.join(MINI_ROOT,host + '.json');
      const config = fs.existsSync(configPath) && JSON.parse(fs.readFileSync(configPath,'utf8'));
      const entry = config && (config.usingComponents || {})[tag] || '';
      const resolved = entry.startsWith('/') ? entry.slice(1) : path.posix.join(path.posix.dirname(host),entry);
      if (packageResources.canonical(resolved) !== 'components/' + tag + '/' + tag) {
        fail(token,host + ' 必须注册全局 ' + tag);
      }
    }
  }
}
const objectBase = path.join(MINI_ROOT,'components','scoring-object-picker','scoring-object-picker');
const objectTemplate = fs.readFileSync(objectBase + '.wxml','utf8').trim();
const objectStyle = fs.readFileSync(objectBase + '.wxss','utf8').trim();
if (objectTemplate !== '<include src="../personnel-picker/personnel-picker.wxml" />' ||
    objectStyle !== '@import "../personnel-picker/personnel-picker.wxss";') {
  selectionCardIssues.push({file:'miniprogram/components/scoring-object-picker/',message:'对象选择器必须复用人员选择器的模板和样式'});
}
if (!/\.button-row\.ui-action-pair\s*\{[^}]*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/.test(GLOBAL_STYLE) ||
    !/\.ui-action-pair > button\.danger-btn\s*\{[^}]*box-sizing:\s*border-box;[^}]*min-width:\s*0;[^}]*height:\s*auto;/.test(GLOBAL_STYLE)) {
  selectionCardIssues.push({file:'miniprogram/app.wxss',message:'双列操作组必须平分可用宽度，按钮内边距不得挤占相邻格'});
}
for (const file of walk(MINI_ROOT, '.wxss')) {
  if (relative(file) === 'miniprogram/app.wxss') continue;
  const source = fs.readFileSync(file, 'utf8');
  const rulePattern = /([^{}]+)\{([^{}]*)\}/g;
  let ruleMatch;
  while ((ruleMatch = rulePattern.exec(source))) {
    const selector = ruleMatch[1].trim().replace(/\s+/g, ' ');
    const declarations = ruleMatch[2];
    if (!/\.(?:field-input|picker-value|picker-display|compact-picker-value)\b/.test(selector)) continue;
    const literalHeight = declarations.match(/(?:^|;)\s*(?:height|min-height)\s*:\s*(\d+(?:\.\d+)?)(r?px)\b/i);
    if (!literalHeight) continue;
    controlSurfaceIssues.push({
      file: relative(file),
      line: lineAt(source, ruleMatch.index + literalHeight.index),
      selector,
      message: '全仓基础输入与选择控件禁止页面私有固定高度，必须使用 ui-field/inline/compact 语义高度令牌'
    });
  }
}
const dialogSurfaceClasses = /\b(?:popup-card|modal-card|dialog-panel|sheet-panel|message-switch-dialog|organization-picker-dialog|permission-dialog)\b/;
for (const file of wxmlFiles) {
  const source = fs.readFileSync(file, 'utf8');
  for (const match of source.matchAll(/class="([^"]*\bui-dialog-shell\b[^"]*)"/g)) {
    if (dialogSurfaceClasses.test(match[1])) continue;
    controlSurfaceIssues.push({
      file: relative(file),
      line: lineAt(source, match.index),
      className: match[1],
      message: '全仓 ui-dialog-shell 必须同时声明可识别的白色窗口表面类，禁止内容直接落在灰色遮罩或阴影区'
    });
  }
}
if (!/\.popup-mask,[\s\S]*?background:\s*rgba\(15,23,42,0\.34\)/.test(GLOBAL_STYLE) ||
    !/\.popup-card,[\s\S]*?background:\s*linear-gradient\(135deg,\s*rgba\(255,255,255,0\.97\),\s*rgba\(248,251,255,0\.91\)\)[^}]*box-shadow:/s.test(GLOBAL_STYLE)) {
  controlSurfaceIssues.push({
    file: 'miniprogram/app.wxss',
    message: '缺少全仓“灰色只属于遮罩、白色窗口承载内容、阴影只投向窗外”的基础表面契约'
  });
}
const personnelPickerBase = path.join(MINI_ROOT, 'components', 'personnel-picker', 'personnel-picker');
const personnelPickerMarkup = fs.readFileSync(`${personnelPickerBase}.wxml`, 'utf8');
const personnelPickerStyle = fs.readFileSync(`${personnelPickerBase}.wxss`, 'utf8');
const selectionRows = fs.readFileSync(path.join(MINI_ROOT, 'styles', 'selection-rows.wxss'), 'utf8');
const personnelPickerPages = [
  'subpackages/audit/pages/submissionDetail/submissionDetail',
  'subpackages/workspace/pages/admin/admin',
  'subpackages/workspace/pages/home/home',
  'subpackages/venue/pages/venueBooking/venueBooking',
  'subpackages/venue/components/pendingApprovals/pendingApprovals'
];
if (!/<viewport-portal\b/.test(personnelPickerMarkup) ||
    !/class="ui-overlay-blocker"\s+catchtouchmove="noop"/.test(personnelPickerMarkup) ||
    !/class="[^"]*personnel-picker-shell[^"]*popup-card[^"]*ui-dialog-shell/.test(personnelPickerMarkup) ||
    !/class="[^"]*personnel-picker-header[^"]*popup-header[^"]*ui-dialog-header/.test(personnelPickerMarkup) ||
    !/class="[^"]*personnel-picker-close[^"]*popup-close/.test(personnelPickerMarkup) ||
    !/class="[^"]*ui-dialog-body[^"]*"/.test(personnelPickerMarkup) ||
    !/class="[^"]*ui-dialog-footer[^"]*"/.test(personnelPickerMarkup) ||
    /selection-card-toggle|personnel-picker-avatar|studentId|_initial/.test(personnelPickerMarkup) ||
    !/@import\s+['"]\.\/styles\/selection-rows\.wxss['"]/.test(GLOBAL_STYLE) ||
    !/\.ui-choice-row\.is-selected\s*\{[^}]*border-color:\s*#3b82f6[^}]*background:\s*linear-gradient/s.test(selectionRows) ||
    tokenizeWxml(personnelPickerMarkup).filter(token => token.raw.includes('catchtap="toggleOption"') && token.raw.includes('ui-choice-row') && token.raw.includes('is-selected')).length !== 2 ||
    !/\.personnel-picker-shell\.popup-card\s*\{[^}]*padding:\s*var\(--ui-dialog-padding[^}]*background:\s*linear-gradient[^}]*box-shadow:/s.test(personnelPickerStyle) ||
    !/\.personnel-picker-stack\s*\{[^}]*display:\s*flex;[^}]*flex-direction:\s*column;[^}]*gap:\s*var\(--ui-dialog-section-gap/s.test(personnelPickerStyle) ||
    !/\.personnel-picker-card-content\s*\{[^}]*flex:\s*1;[^}]*min-width:\s*0;/s.test(personnelPickerStyle) ||
    !/@media\s*\(min-width:\s*520px\)\s*and\s*\(max-width:\s*899px\)/.test(personnelPickerStyle) ||
    !/@media\s*\(min-width:\s*900px\)\s*and\s*\(orientation:\s*landscape\)/.test(personnelPickerStyle)) {
  selectionCardIssues.push({
    file: 'miniprogram/components/personnel-picker/',
    message: '共享人员选择器缺少白色窗口、留白、正文宽度保护、三段式结构、整卡蓝色选中态或三设备响应式契约，或恢复了已退役元素'
  });
}
for (const pageBase of personnelPickerPages) {
  const markup = readPageMarkup(path.join(MINI_ROOT, `${pageBase}.wxml`));
  const config = fs.readFileSync(path.join(MINI_ROOT, `${pageBase}.json`), 'utf8');
  const pickerPath = (JSON.parse(config).usingComponents || {})['personnel-picker'] || '';
  if (!/<personnel-picker\b/.test(markup) || packageResources.canonical(pickerPath.replace(/^\//, '')) !== 'components/personnel-picker/personnel-picker') {
    selectionCardIssues.push({
      file: `miniprogram/${pageBase}`,
      message: '人员选择页面必须注册并使用全局 personnel-picker，禁止恢复页面私有弹窗'
    });
  }
}
for (const file of wxmlFiles) {
  if (relative(file) === 'miniprogram/components/personnel-picker/personnel-picker.wxml') continue;
  const source = fs.readFileSync(file, 'utf8');
  if (/\bperson-picker-item\b/.test(source)) {
    selectionCardIssues.push({
      file: relative(file),
      message: '已退役的 person-picker-item 禁止继续使用；人员选择必须接入 personnel-picker'
    });
  }
}
for (const file of walk(MINI_ROOT, '.wxss')) {
  if (relative(file) === 'miniprogram/components/personnel-picker/personnel-picker.wxss') continue;
  const source = fs.readFileSync(file, 'utf8');
  if (/\.person-picker-(?:card|list|item|name|id|main|assignment)\b/.test(source)) {
    selectionCardIssues.push({
      file: relative(file),
      message: '已退役的页面私有人员选择器样式禁止保留；人员选择样式只能由 personnel-picker 维护'
    });
  }
}
const visibleInternalIds = wxmlFiles.flatMap(scanVisibleInternalIds);
const staticInlineStyles = wxmlFiles.flatMap(scanStaticInlineStyles);
const layoutContracts = wxmlFiles.map(scanLayoutContracts);
const styles = walk(MINI_ROOT, '.wxss').map(scanWxss);
const compactVisualContractIssues = scanCompactVisualContract();
const dialogGeometryOwnerCount = [...GLOBAL_STYLE.matchAll(/^\s*\.ui-overlay\s*\{/gm)].length;
const landscapeTabTokenCount = [...GLOBAL_STYLE.matchAll(/--ui-tab-min-height:\s*50px\s*;/g)].length;
const duplicateGlobalUiContracts = [
  ...(dialogGeometryOwnerCount === 1 ? [] : [{
    file: 'miniprogram/app.wxss',
    message: `ui-overlay 物理视口定位必须只有一个全局定义，当前为 ${dialogGeometryOwnerCount} 个`
  }]),
  ...(landscapeTabTokenCount === 1 ? [] : [{
    file: 'miniprogram/app.wxss',
    message: `Pad 横屏页签高度令牌必须只有一个定义，当前为 ${landscapeTabTokenCount} 个`
  }])
];
const nativeButtonRoleIssues = controls.filter(item => item.tag === 'button' && !STANDARD_BUTTON_ROLE.test(item.className));
const forbiddenEmojiIcons = [
  ...wxmlFiles,
  ...walk(MINI_ROOT, '.wxss'),
  ...walk(MINI_ROOT, '.js')
].flatMap(scanForbiddenEmojiIcons);
const adminOrgContextIssues = scanAdminOrgContextContracts();
const workspaceShellIssues = scanWorkspaceShellContracts();
const venueFlowVisibilityIssues = scanVenueFlowVisibilityContract();
const legacyRedirectUiIssues = scanLegacyRedirectUi();
const missingFeedback = controls.filter(item => (
  !['field'].includes(item.type) &&
  !item.nonVisual &&
  !item.hoverClass &&
  item.eventType !== 'catchtap'
));
const nestedRisks = controls.filter(item => item.nestedRisk && !item.nonVisual);
const unclassified = controls.filter(item => item.type === 'unclassified' && !item.nonVisual);
const timingMismatches = controls.filter(item => (
  !item.nonVisual && item.hoverClass && (item.hoverStart !== '0' || item.hoverStay !== '160')
));
const shellActive = styles.flatMap(item => item.shellActive);
const nativeInputFlex = styles.flatMap(item => item.nativeInputFlex);
const oversizedTimetable = styles.flatMap(item => item.oversizedTimetable);
const illegalColors = styles.flatMap(item => item.illegalColors);
const dialogs = layoutContracts.flatMap(item => item.dialogs);
const dialogIssues = layoutContracts.flatMap(item => item.dialogIssues);
const dataLayoutIssues = layoutContracts.flatMap(item => item.dataLayoutIssues);
const scrollContractIssues = layoutContracts.flatMap(item => item.scrollContractIssues);
const redundantDialogSingleSection = layoutContracts.flatMap(item => item.redundantDialogSingleSection);
const unsafeControlEllipsis = styles.flatMap(item => item.unsafeControlEllipsis);
const fixedDataColumns = styles.flatMap(item => item.fixedDataColumns);
const pillButtonRadius = styles.flatMap(item => item.pillButtonRadius);
const stackedButtonMetrics = styles.flatMap(item => item.stackedButtonMetrics);
const forcedDialogViewport = styles.flatMap(item => item.forcedDialogViewport);
const miscenteredDialogShell = styles.flatMap(item => item.miscenteredDialogShell);
const misalignedTitleAccent = styles.flatMap(item => item.misalignedTitleAccent);
const rawFontSizes = styles.flatMap(item => item.rawFontSizes);
const oversizedDecorativeHero = styles.flatMap(item => item.oversizedDecorativeHero);
const forcedContentViewport = styles.flatMap(item => item.forcedContentViewport);
const oversizedContentPadding = styles.flatMap(item => item.oversizedContentPadding);
const flattenedDialogSurfaces = styles.flatMap(item => item.flattenedDialogSurfaces);
const duplicateDialogWrapperSurfaces = styles.flatMap(item => item.duplicateDialogWrapperSurfaces);
const missingStableDialogSystem = !(
  /\.ui-dialog-body\s*\{[\s\S]*?flex:\s*1\s+1\s+auto;[\s\S]*?min-height:\s*0;/m.test(GLOBAL_STYLE) &&
  /\.ui-dialog-footer\s*\{[\s\S]*?flex:\s*0\s+0\s+auto;[\s\S]*?padding-bottom:\s*0;/m.test(GLOBAL_STYLE) &&
  /\.ui-overlay\s+\.ui-dialog-shell\.ui-dialog-shell--complex\s*\{[^}]*height:\s*auto\s*!important;/m.test(GLOBAL_STYLE) &&
  /\.ui-overlay\s+\.ui-dialog-shell\.ui-dialog-shell--viewport,\s*\.ui-overlay\s+\.ui-dialog-shell\.ui-dialog-shell--wide\s*\{[^}]*height:\s*var\(--ui-dialog-available\)\s*!important;/m.test(GLOBAL_STYLE) &&
  // 普通网格不能把短内容撑成满屏，专业工作区仍在上一项独立检查。
  /\.ui-overlay\s+\.ui-dialog-shell\.ui-dialog-shell--grid,\s*\.ui-sheet-overlay\s+\.ui-dialog-shell\.ui-dialog-shell--grid\s*\{[^}]*grid-template-rows:\s*auto\s+minmax\(0,\s*1fr\)\s+auto;[^}]*height:\s*auto\s*!important;/m.test(GLOBAL_STYLE) &&
  /\.ui-dialog-shell--grid-body\s*\{[^}]*grid-template-rows:\s*auto\s+minmax\(0,\s*1fr\);[^}]*height:\s*auto\s*!important;/m.test(GLOBAL_STYLE) &&
  /\.ui-dialog-shell--grid-actions\s*\{[^}]*grid-template-rows:\s*minmax\(0,\s*1fr\)\s+auto;[^}]*height:\s*auto\s*!important;/m.test(GLOBAL_STYLE) &&
  /scroll-view\.ui-dialog-body[\s\S]{0,600}?\{[^}]*flex:\s*0\s+1\s+auto\s*!important;[^}]*height:\s*auto\s*!important;[^}]*max-height:\s*calc\(var\(--ui-dialog-available\)[^}]*\}/m.test(GLOBAL_STYLE) &&
  /\.ui-dialog-shell--grid-body\s*>\s*\.ui-dialog-body\s*\{[^}]*height:\s*auto\s*!important;[^}]*max-height:\s*calc\(var\(--ui-dialog-available\)/m.test(GLOBAL_STYLE) &&
  /scroll-view\.ui-dialog-body\.ui-dialog-scroll--natural\s*\{[^}]*padding-top:\s*0;[^}]*padding-bottom:\s*0;/m.test(GLOBAL_STYLE) &&
  /\.ui-sheet-overlay\s+\.ui-dialog-scroll-content\s*\{[^}]*padding-top:\s*var\(--ui-dialog-body-padding[^}]*padding-bottom:\s*var\(--ui-dialog-body-padding/m.test(GLOBAL_STYLE) &&
  !/\.ui-dialog-shell--complex\s*>\s*\.ui-dialog-body\s*\{[^}]*max-height:\s*calc\(100vh\s*-\s*\d/m.test(GLOBAL_STYLE)
);
const missingDialogCenteringSystem = !(
  /^\s*\.ui-overlay\s*\{[\s\S]*?position:\s*fixed\s*!important;[\s\S]*?width:\s*100vw\s*!important;[\s\S]*?height:\s*100vh\s*!important;/m.test(GLOBAL_STYLE) &&
  // 弹窗居中锚点必须是“去掉上下留白后的可用区中心”，不能再是裸的 top: 50vh：
  // 裸居中对长弹窗会把顶边顶到微信胶囊下面，关闭键就点不到了。
  /\.ui-overlay\s+\.ui-dialog-shell\s*\{[\s\S]*?position:\s*fixed\s*!important;[\s\S]*?top:\s*calc\(50vh[\s\S]*?left:\s*50vw\s*!important;[\s\S]*?transform:\s*translate\(\s*-50%\s*,\s*-50%\s*\)\s*!important;[\s\S]*?max-height:\s*var\(--ui-dialog-available\)\s*!important;/m.test(GLOBAL_STYLE)
);
const missingDialogGestureSystem = !(
  /page\s*\{[\s\S]*?touch-action:\s*manipulation;[\s\S]*?-webkit-text-size-adjust:\s*100%;/m.test(GLOBAL_STYLE) &&
  /\.ui-overlay\s*\{[\s\S]*?touch-action:\s*manipulation\s*!important;[\s\S]*?-webkit-text-size-adjust:\s*100%;/m.test(GLOBAL_STYLE) &&
  /\.ui-overlay\s+\.ui-overlay-blocker\s*\{[^}]*touch-action:\s*none\s*!important;/m.test(GLOBAL_STYLE) &&
  /\.ui-overlay\s+\.ui-dialog-shell\s*\{[\s\S]*?touch-action:\s*auto\s*!important;[\s\S]*?-webkit-text-size-adjust:\s*100%;/m.test(GLOBAL_STYLE)
);
const missingDialogScrollSystem = !(
  /scroll-view\.ui-dialog-scroll--fill\s*\{[^}]*height:\s*auto;[^}]*min-height:\s*0;[^}]*max-height:\s*(?:calc|var)\([^;]*\);/m.test(GLOBAL_STYLE) &&
  !/scroll-view\.ui-dialog-scroll--fill\s*\{[^}]*max-height:\s*\d+(?:vh|rpx|px);/m.test(GLOBAL_STYLE) &&
  /scroll-view\.ui-dialog-scroll--pane\s*\{[^}]*min-height:\s*120rpx;/m.test(GLOBAL_STYLE) &&
  /scroll-view\.ui-dialog-scroll--x\s*\{[^}]*height:\s*auto;/m.test(GLOBAL_STYLE) &&
  /scroll-view\.ui-dialog-scroll--both\s*\{[^}]*height:\s*64vh;/m.test(GLOBAL_STYLE) &&
  /\.ui-overlay\s+scroll-view\.ui-dialog-scroll--fill,[\s\S]*?touch-action:\s*pan-y\s*!important;/m.test(GLOBAL_STYLE) &&
  !/scroll-view\.ui-dialog-scroll--(?:fill|both)\s*\{[^}]*(?:^|;)\s*height:\s*0\s*;/m.test(GLOBAL_STYLE)
);
const missingDialogInteriorSystem = !(
  /--ui-dialog-padding:\s*32rpx/.test(GLOBAL_STYLE) &&
  /--ui-dialog-body-padding:\s*18rpx/.test(GLOBAL_STYLE) &&
  /--ui-dialog-section-padding:\s*22rpx/.test(GLOBAL_STYLE) &&
  /@media\s*\(min-width:\s*520px\)[\s\S]*?--ui-dialog-padding:\s*24px[\s\S]*?--ui-dialog-body-padding:\s*14px[\s\S]*?--ui-dialog-section-padding:\s*16px/.test(GLOBAL_STYLE) &&
  /@media\s*\(min-width:\s*900px\)\s*and\s*\(orientation:\s*landscape\)[\s\S]*?--ui-dialog-padding:\s*22px[\s\S]*?--ui-dialog-body-padding:\s*12px[\s\S]*?--ui-dialog-section-padding:\s*14px/.test(GLOBAL_STYLE) &&
  /\.ui-dialog-content[^\{]*\{[^}]*padding:\s*var\(--ui-dialog-body-padding(?:,\s*18rpx)?\)/m.test(GLOBAL_STYLE) &&
  /\.ui-dialog-section,[\s\S]*?\.ui-dialog-compact-content\s*\{[^}]*padding:\s*var\(--ui-dialog-section-padding(?:,\s*22rpx)?\)/m.test(GLOBAL_STYLE) &&
  /\.ui-dialog-content--stack[^\{]*\{[^}]*background:\s*transparent;[^}]*border-color:\s*transparent;[^}]*box-shadow:\s*none;/m.test(GLOBAL_STYLE) &&
  /\.ui-dialog-stack\s*\{[^}]*padding:\s*0;[^}]*border:\s*0;[^}]*background:\s*transparent;[^}]*box-shadow:\s*none;/m.test(GLOBAL_STYLE)
);
const missingDialogPortalTokenSystem = !(
  // 弹窗让位量只在共享令牌块里算一次：顶部让出顶栏、底部让出安全区与键盘，
  // 中间才是可用高度；任何页面或组件都不得再写第二套窗口高度。
  /page,\s*\.ui-overlay,\s*\.ui-sheet-overlay,\s*\.ui-portal-surface\s*\{[\s\S]*?--ui-dialog-width-inset:\s*32rpx;[\s\S]*?--ui-dialog-top-reserve:[\s\S]*?--ui-dialog-bottom-reserve:[\s\S]*?--ui-dialog-available:/.test(GLOBAL_STYLE) &&
  /@media\s*\(min-width:\s*520px\)[\s\S]*?page,\s*\.ui-overlay,\s*\.ui-sheet-overlay,\s*\.ui-portal-surface\s*\{[\s\S]*?--ui-dialog-width-inset:\s*40px;[^}]*\}/.test(GLOBAL_STYLE) &&
  /@media\s*\(min-width:\s*900px\)\s*and\s*\(orientation:\s*landscape\)[\s\S]*?page,\s*\.ui-overlay,\s*\.ui-sheet-overlay,\s*\.ui-portal-surface\s*\{[\s\S]*?--ui-dialog-width-inset:\s*48px;[^}]*\}/.test(GLOBAL_STYLE) &&
  /width:\s*calc\(100vw\s*-\s*var\(--ui-dialog-width-inset,\s*32rpx\)\)\s*!important;/.test(GLOBAL_STYLE) &&
  /max-height:\s*var\(--ui-dialog-available\)\s*!important;/.test(GLOBAL_STYLE)
);
const adminStyle = fs.readFileSync(path.join(MINI_ROOT, 'subpackages', 'scoring', 'pages', 'admin', 'adminWorkbenchStyles.wxss'), 'utf8');
const missingResponsiveDataSystem = !(
  /\.csv-mapping-row\s*\{[\s\S]*?display:\s*grid;/m.test(adminStyle) &&
  /\.csv-mapping-row-header\s*\{[\s\S]*?display:\s*none;/m.test(adminStyle) &&
  /@media\s*\(min-width:\s*520px\)[\s\S]*?grid-template-columns:[\s\S]*?minmax\(180px,\s*1\.35fr\)/m.test(adminStyle) &&
  /\.task-table\.ui-data-grid--complex\s*>\s*\.ui-data-row--header/.test(GLOBAL_STYLE)
);
const missingDeviceSystem = !(
  /--ui-control-height:\s*44px/.test(GLOBAL_STYLE) &&
  /--ui-type-body:\s*16px/.test(GLOBAL_STYLE) &&
  /--ui-font-md:\s*var\(--ui-type-body\)/.test(GLOBAL_STYLE) &&
  /input\.field-input[\s\S]*display:\s*block\s*!important/.test(GLOBAL_STYLE)
);
const typeScale = [
  ['micro', '10px', '10.5px', '12px', '12.5px'],
  ['caption', '11px', '11.5px', '13px', '13.5px'],
  ['meta', '12px', '12.5px', '14px', '14.5px'],
  ['label', '12.5px', '13px', '14.5px', '15px'],
  ['control', '13px', '13.5px', '15px', '15.5px'],
  ['body', '13.5px', '14px', '16px', '16.5px'],
  ['emphasis', '14px', '14.5px', '16.5px', '17px'],
  ['value', '15px', '15.5px', '17.5px', '18px'],
  ['section', '16px', '17px', '19px', '20px'],
  ['page', '24px', '25.5px', '29px', '30px']
];
const missingTypographySystem = typeScale.some(([name, compactPhone, phone, pad, largePad]) => {
  const indexes = [compactPhone, phone, pad, largePad].map(value => GLOBAL_STYLE.indexOf(`--ui-type-${name}: ${value};`));
  return indexes.some(index => index < 0) || indexes.some((index, position) => position > 0 && index <= indexes[position - 1]);
}) || !(
  /--ui-type-dialog:\s*var\(--ui-type-section\)/.test(GLOBAL_STYLE) &&
  /--ui-dialog-title-size:\s*15px/.test(GLOBAL_STYLE) &&
  /--ui-dialog-body-size:\s*12\.5px/.test(GLOBAL_STYLE) &&
  /--ui-dialog-meta-size:\s*11\.5px/.test(GLOBAL_STYLE) &&
  /--ui-dialog-control-size:\s*12\.5px/.test(GLOBAL_STYLE) &&
  /@media\s*\(min-width:\s*390px\)\s*and\s*\(max-width:\s*519px\)[\s\S]*?--ui-dialog-title-size:\s*15\.5px[\s\S]*?--ui-dialog-body-size:\s*13px/.test(GLOBAL_STYLE) &&
  /@media\s*\(min-width:\s*520px\)[\s\S]*?--ui-dialog-title-size:\s*17px[\s\S]*?--ui-dialog-body-size:\s*14\.5px/.test(GLOBAL_STYLE) &&
  /@media\s*\(min-width:\s*900px\)\s*and\s*\(orientation:\s*landscape\)[\s\S]*?--ui-dialog-title-size:\s*17\.5px[\s\S]*?--ui-dialog-body-size:\s*15px/.test(GLOBAL_STYLE) &&
  /@media\s*\(min-width:\s*390px\)\s*and\s*\(max-width:\s*519px\)/.test(GLOBAL_STYLE) &&
  /@media\s*\(min-width:\s*900px\)\s*and\s*\(orientation:\s*landscape\)[\s\S]*?--ui-type-body:\s*16\.5px/.test(GLOBAL_STYLE) &&
  /page \.hero-title,[\s\S]*?font-size:\s*var\(--ui-type-page\)\s*!important/.test(GLOBAL_STYLE) &&
  /page \.section-title,[\s\S]*?font-size:\s*var\(--ui-type-section\)\s*!important/.test(GLOBAL_STYLE) &&
  /page \.list-title,[\s\S]*?font-size:\s*var\(--ui-type-value\)\s*!important/.test(GLOBAL_STYLE) &&
  /page \.list-desc,[\s\S]*?font-size:\s*var\(--ui-type-meta\)\s*!important/.test(GLOBAL_STYLE)
);
const workspaceTabStyle = fs.readFileSync(path.join(MINI_ROOT, 'styles', 'workspace-tabs.wxss'), 'utf8');
const missingTabSizeSystem = !(
  /--ui-tab-font-size:\s*var\(--ui-type-control\)/.test(GLOBAL_STYLE) &&
  /--ui-tab-min-height:\s*76rpx/.test(GLOBAL_STYLE) &&
  /--ui-tab-min-height:\s*40px/.test(GLOBAL_STYLE) &&
  /--ui-tab-min-height:\s*50px/.test(GLOBAL_STYLE) &&
  /--ui-tab-sidebar-min-height:\s*40px/.test(GLOBAL_STYLE) &&
  /\.message-tab\s*\{[\s\S]*?min-height:\s*var\(--ui-tab-min-height/.test(GLOBAL_STYLE) &&
  /@import\s+['"]\.\/styles\/workspace-tabs\.wxss['"]/.test(GLOBAL_STYLE) &&
  /\.tabs\.workspace-secondary-tabs\s*\{[^}]*display:\s*flex;[^}]*flex-wrap:\s*nowrap;/s.test(workspaceTabStyle) &&
  /\.workspace-secondary-tabs\s*>\s*\.tab\s*\{[^}]*flex:\s*1 1 0;[^}]*min-width:\s*0;[^}]*white-space:\s*nowrap;/s.test(workspaceTabStyle)
);
const homeStyle = fs.readFileSync(path.join(MINI_ROOT, 'subpackages', 'main', 'styles', 'home.wxss'), 'utf8');
if (!/\.selection-option-card\.selection-option-card-selected[^{}]*\{[^}]*border-color:\s*#3b82f6[^}]*background:\s*linear-gradient/s.test(selectionRows)) {
  selectionCardIssues.push({ file: 'miniprogram/styles/selection-rows.wxss',
    message: '缺少全仓选择卡片科技蓝边框与淡蓝背景共享样式' });
}
if (!/\.section-control-card\s*\{[\s\S]*?background:\s*linear-gradient/.test(homeStyle)) {
  controlSurfaceIssues.push({
    file: 'miniprogram/subpackages/main/styles/home.wxss',
    message: '缺少 section-control-card 玻璃控制表面基准'
  });
}
if (!/\.card-actions\s*\{[^}]*justify-content:\s*flex-end[^}]*border-top:/s.test(homeStyle) ||
    !/\.card-actions\s*>\s*\.link,[^{]+{[^}]*border-radius:\s*var\(--ui-control-radius\)/.test(
      fs.readFileSync(path.join(MINI_ROOT, 'styles', 'actions.wxss'), 'utf8')) ||
    !/\.card-actions\s*>\s*\.link,[^{]+{[^}]*min-width:\s*var\(--ui-card-action-min-width\)/.test(homeStyle)) {
  controlSurfaceIssues.push({
    file: 'miniprogram/subpackages/main/styles/home.wxss',
    message: '缺少以人事成员卡片为基准的 card-actions/card action chip 统一样式'
  });
}
if (/\.audit-template-actions\s*\{[^}]*position:\s*absolute/s.test(adminStyle)) {
  controlSurfaceIssues.push({
    file: 'miniprogram/subpackages/scoring/pages/admin/adminWorkbenchStyles.wxss',
    message: '审核模板编辑/删除操作禁止绝对定位到展开按钮同一行'
  });
}
if (!/--ui-inline-control-height:\s*56rpx/.test(GLOBAL_STYLE) ||
    !/@media\s*\(min-width:\s*520px\)[\s\S]*?--ui-inline-control-height:\s*32px/.test(GLOBAL_STYLE) ||
    !/\.ui-inline-control-row\s*\{[^}]*align-items:\s*center/s.test(GLOBAL_STYLE) ||
    !/\.ui-inline-field-row\s*\{[^}]*align-items:\s*flex-end/s.test(GLOBAL_STYLE) ||
    !/\.ui-inline-control\s*\{[\s\S]*?height:\s*var\(--ui-inline-control-height/s.test(GLOBAL_STYLE) ||
    !/\.ui-inline-field-row \.compact-picker-value,[\s\S]*?\.ui-inline-field-row \.field-input\s*\{[\s\S]*?height:\s*var\(--ui-inline-control-height/s.test(GLOBAL_STYLE)) {
  controlSurfaceIssues.push({
    file: 'miniprogram/app.wxss',
    message: '缺少同排控件共享物理高度与垂直基线的 ui-inline-control 契约'
  });
}
const venueBookingBase = path.join(MINI_ROOT, 'subpackages', 'venue', 'pages', 'venueBooking', 'venueBooking');
const venueBookingMarkup = fs.readFileSync(`${venueBookingBase}.wxml`, 'utf8');
const venueBookingStyle = fs.readFileSync(`${venueBookingBase}.wxss`, 'utf8');
if (!/--ui-field-control-height:\s*82rpx/.test(GLOBAL_STYLE) ||
    !/@media\s*\(min-width:\s*520px\)[\s\S]*?--ui-field-control-height:\s*44px/.test(GLOBAL_STYLE) ||
    !/\.field-input,[\s\S]*?\.compact-picker-value\s*\{[^}]*min-height:\s*var\(--ui-field-control-height/s.test(GLOBAL_STYLE) ||
    !/\.ui-field-control-host\s*\{[^}]*display:\s*block;[^}]*width:\s*100%/s.test(GLOBAL_STYLE) ||
    !/\.ui-field-control\s*\{[^}]*min-height:\s*var\(--ui-field-control-height/s.test(GLOBAL_STYLE) ||
    !/\.ui-field-control-host\s*\{[^}]*flex-shrink:\s*0/s.test(GLOBAL_STYLE) ||
    !/\.ui-field-control\s*\{[^}]*flex-shrink:\s*0/s.test(GLOBAL_STYLE) ||
    !/\.ui-field-control-host > \.picker-display\.ui-field-control\s*\{[^}]*height:\s*auto;[^}]*max-height:\s*none/s.test(GLOBAL_STYLE)) {
  controlSurfaceIssues.push({
    file: 'miniprogram/app.wxss',
    message: '缺少完整表单字段统一高度令牌或 ui-field-control/host 几何契约'
  });
}
if (!/<viewport-portal\s+wx:if="\{\{_kbVisible\}\}">[\s\S]*?<view\s+class="time-keyboard ui-portal-surface"/s.test(venueBookingMarkup) ||
    /<view\s+class="time-keyboard[^\"]*ui-motion-chip/.test(venueBookingMarkup) ||
    !/<picker\s+class="ui-field-control-host"[^>]*range="\{\{approvalFlowOptions\}\}"/.test(venueBookingMarkup) ||
    !venueBookingMarkup.includes('class="secondary-btn booking-approver-action ui-motion-button"') ||
    !venueBookingMarkup.includes('catchtap="openFirstApproverPicker"') ||
    !venueBookingMarkup.includes('people="{{firstApproverRows}}"') ||
    venueBookingMarkup.includes('{{firstApproverName') ||
    !/\.booking-form-popup \.field-input\s*\{[^}]*min-height:\s*var\(--ui-field-control-height/s.test(venueBookingStyle) ||
    !/\.booking-form-popup \.picker-display\s*\{[^}]*min-height:\s*var\(--ui-field-control-height/s.test(venueBookingStyle) ||
    !/\.time-kb-display-row\s*\{[^}]*min-height:\s*var\(--ui-field-control-height[^}]*background:\s*linear-gradient/s.test(venueBookingStyle)) {
  controlSurfaceIssues.push({
    file: 'miniprogram/subpackages/venue/pages/venueBooking/',
    message: '借用时间键盘必须处于 RootPortal 顶层且外壳不联动；日期、时间和流程保留完整字段，首审批人使用独立名单与标准操作按钮'
  });
}
if (!/\.ui-compact-segmented\s*\{[\s\S]*?width:\s*auto\s*!important/s.test(GLOBAL_STYLE) ||
    !/\.ui-compact-segmented\s*>\s*\.ui-compact-segmented-item\s*\{[\s\S]*?--ui-compact-height/s.test(GLOBAL_STYLE)) {
  controlSurfaceIssues.push({
    file: 'miniprogram/app.wxss',
    message: '缺少标题行紧凑分段切换 ui-compact-segmented 契约'
  });
}
const portalStyle = fs.readFileSync(path.join(MINI_ROOT, 'subpackages', 'main', 'pages', 'portal', 'portal.wxss'), 'utf8');
const portalWxml = fs.readFileSync(path.join(MINI_ROOT, 'subpackages', 'main', 'pages', 'portal', 'portal.wxml'), 'utf8');
const messageCenterBase = path.join(MINI_ROOT, 'subpackages', 'message', 'pages', 'messageCenter', 'messageCenter');
const messageCenterStyle = fs.readFileSync(`${messageCenterBase}.wxss`, 'utf8');
const messageCenterWxml = fs.readFileSync(`${messageCenterBase}.wxml`, 'utf8');
const uiIconStyle = fs.readFileSync(path.join(MINI_ROOT, 'components', 'ui-icon', 'ui-icon.wxss'), 'utf8');
const uiIconWxml = fs.readFileSync(path.join(MINI_ROOT, 'components', 'ui-icon', 'ui-icon.wxml'), 'utf8');
if (!/wx:if="\{\{sizeRole\}\}"/.test(uiIconWxml) ||
    !/ui-icon-size-\{\{sizeRole\}\}/.test(uiIconWxml) ||
    !/@media\s*\(min-width:\s*520px\)[\s\S]*?ui-icon-size-message-leading[\s\S]*?width:\s*28px/.test(uiIconStyle) ||
    !/@media\s*\(min-width:\s*900px\)\s*and\s*\(orientation:\s*landscape\)[\s\S]*?ui-icon-size-message-leading[\s\S]*?width:\s*24px/.test(uiIconStyle) ||
    !/max-width:\s*100%/.test(uiIconStyle) || !/max-height:\s*100%/.test(uiIconStyle)) {
  controlSurfaceIssues.push({
    file: 'miniprogram/components/ui-icon/',
    message: 'ui-icon 缺少手机/Pad 竖屏/Pad 横屏语义尺寸和槽位防溢出契约'
  });
}
if (!/sizeRole="message-leading"/.test(portalWxml) ||
    !/sizeRole="message-meta"/.test(portalWxml) ||
    !/sizeRole="message-trailing"/.test(portalWxml) ||
    !/class="portal-message-context-line"/.test(portalWxml) ||
    !/class="portal-session-footer"/.test(portalWxml) ||
    !/\.portal-message-metadata\s*\{[^}]*display:\s*grid/s.test(portalStyle) ||
    /\.portal-message-metadata\s*\{[^}]*flex-wrap:/s.test(portalStyle) ||
    !/\.portal-organization-meta\s*\{[^}]*width:\s*100%[^}]*min-width:\s*0/s.test(portalStyle) ||
    !/\.portal-organization-name\s*\{[^}]*flex:\s*1[^}]*min-width:\s*0/s.test(portalStyle) ||
    !/\.actions\s*\{[^}]*gap:\s*var\(--ui-page-action-gap\)/s.test(portalStyle) ||
    !/\.page-footer\s*\{[^}]*margin-top:\s*var\(--ui-footer-gap\)/s.test(portalStyle)) {
  controlSurfaceIssues.push({
    file: 'miniprogram/subpackages/main/pages/portal/',
    message: '门户媒体行、完整组织行、底部操作或品牌页脚间距契约缺失'
  });
}
if (!/sizeRole="message-leading"/.test(messageCenterWxml) ||
    !/sizeRole="message-meta"/.test(messageCenterWxml) ||
    !/class="message-context-line"/.test(messageCenterWxml) ||
    !/\.message-metadata\s*\{[^}]*display:\s*grid/s.test(messageCenterStyle) ||
    /\.message-metadata\s*\{[^}]*flex-wrap:/s.test(messageCenterStyle) ||
    !/\.organization-meta\s*\{[^}]*width:\s*100%[^}]*min-width:\s*0/s.test(messageCenterStyle) ||
    !/\.organization-meta-name\s*\{[^}]*flex:\s*1[^}]*min-width:\s*0/s.test(messageCenterStyle)) {
  controlSurfaceIssues.push({
    file: 'miniprogram/subpackages/message/pages/messageCenter/',
    message: '消息中心媒体行或完整组织语义行契约缺失'
  });
}
if (!/--ui-page-action-gap:\s*20rpx/.test(GLOBAL_STYLE) ||
    !/--ui-footer-gap:\s*32rpx/.test(GLOBAL_STYLE) ||
    !/@media\s*\(min-width:\s*520px\)[\s\S]*?--ui-page-action-gap:\s*14px[\s\S]*?--ui-footer-gap:\s*24px/.test(GLOBAL_STYLE) ||
    !/@media\s*\(min-width:\s*900px\)\s*and\s*\(orientation:\s*landscape\)[\s\S]*?--ui-page-action-gap:\s*10px[\s\S]*?--ui-footer-gap:\s*16px/.test(GLOBAL_STYLE)) {
  controlSurfaceIssues.push({
    file: 'miniprogram/app.wxss',
    message: '缺少页面主操作和品牌页脚的三设备专用间距令牌'
  });
}
const adminPermissionsStyle = fs.readFileSync(
  path.join(MINI_ROOT, 'subpackages', 'org', 'pages', 'adminPermissions', 'adminPermissions.wxss'),
  'utf8'
);
const unstableSummaryGrid = !(
  /\.info-grid\s*\{[^}]*display:\s*grid;[^}]*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/m.test(homeStyle) &&
  /\.info-grid\s*\{[^}]*display:\s*grid;[^}]*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/m.test(portalStyle) &&
  !/@media\s*\(max-width:\s*360px\)\s*\{[\s\S]*?\.info-block\s*\{[^}]*width:\s*100%/m.test(homeStyle)
);
const typographyRoleDrift = !(
  /\.ui-overlay \.popup-title,[\s\S]*?\.ui-sheet-overlay \.permission-dialog-title\s*\{[\s\S]*?font-size:\s*var\(--ui-dialog-title-size\)\s*!important/m.test(GLOBAL_STYLE) &&
  /\.ui-overlay \.ui-dialog-body\s*\{[^}]*font-size:\s*var\(--ui-dialog-body-size\)\s*!important/m.test(GLOBAL_STYLE) &&
  GLOBAL_STYLE.includes('.ui-sheet-overlay .sheet-note') &&
  /font-size:\s*var\(--ui-dialog-meta-size\)\s*!important/.test(GLOBAL_STYLE) &&
  /\.permission-hero-title\s*\{[^}]*font-size:\s*var\(--ui-type-page/m.test(adminPermissionsStyle) &&
  !/\.permission-hero-title\s*\{\s*font-size:\s*38px/m.test(adminPermissionsStyle)
);
const remoteAssets = walk(MINI_ROOT, '.wxml').flatMap(file => {
  const source = fs.readFileSync(file, 'utf8');
  return [...source.matchAll(/\bsrc\s*=\s*(["'])https?:\/\/[^"']+\1/g)].map(match => ({
    file: relative(file),
    line: lineAt(source, match.index),
    source: match[0]
  }));
});

const signaturePadSourcePath = path.join(MINI_ROOT, 'subpackages', 'audit', 'components', 'signaturePad', 'signaturePad.js');
const signaturePadSource = fs.readFileSync(signaturePadSourcePath, 'utf8');
const signaturePadWxmlPath = path.join(MINI_ROOT, 'subpackages', 'audit', 'components', 'signaturePad', 'signaturePad.wxml');
const signaturePadWxml = fs.readFileSync(signaturePadWxmlPath, 'utf8');
const signaturePadStylePath = path.join(MINI_ROOT, 'subpackages', 'audit', 'components', 'signaturePad', 'signaturePad.wxss');
const signaturePadStyle = fs.readFileSync(signaturePadStylePath, 'utf8');
const signaturePageBase = path.join(MINI_ROOT, 'subpackages', 'audit', 'pages', 'submissionDetail', 'submissionDetail');
const signaturePageSource = fs.readFileSync(`${signaturePageBase}.js`, 'utf8');
const signatureCoordinateIssues = [];
if (!/select\('#sigSurface'\)\.fields\(\{\s*node:\s*true\s*\}\)/.test(signaturePadSource) ||
  !/select\('#sigViewport'\)\.fields\(\{\s*size:\s*true,\s*rect:\s*true\s*\}\)/.test(signaturePadSource)) {
  signatureCoordinateIssues.push({ file: relative(signaturePadSourcePath), message: '连续签名画布必须读取实际节点与视口 rect' });
}
if (!/ink\.filePoint\(Number\(touch\.clientX\),\s*Number\(touch\.clientY\),\s*this\._rect,\s*this\._camera\)/.test(signaturePadSource) ||
  !/ink\.renderInk\(/.test(signaturePadSource)) {
  signatureCoordinateIssues.push({ file: relative(signaturePadSourcePath), message: '连续笔画必须经统一视口转换与共享路径引擎绘制' });
}
if (/Number\(t\.(?:x|y|pageX|pageY)\)/.test(signaturePadSource)) {
  signatureCoordinateIssues.push({ file: relative(signaturePadSourcePath), message: '签名板禁止直接使用 Touch.x/y 或 pageX/pageY' });
}
if (!/<canvas[^>]*type="2d"[^>]*id="sigSurface"/.test(signaturePadWxml) ||
  !/<view[^>]*id="sigViewport"[^>]*catchtouchstart="onTouchStart"/.test(signaturePadWxml) ||
  /sigpad-ink-segment|_createSegment/.test(signaturePadWxml + signaturePadSource)) {
  signatureCoordinateIssues.push({ file: relative(signaturePadWxmlPath), message: '独立签署页必须使用连续 Canvas 路径，禁止 view 小线段拼接' });
}
if (!/<canvas[^>]*id="sigExportCanvas"[^>]*class="sigpad-export-canvas"[^>]*><\/canvas>/.test(signaturePadWxml) ||
  /<canvas[^>]*id="sig(?:Export|Ink)Canvas"[^>]*(?:touchstart|touchmove)/.test(signaturePadWxml)) {
  signatureCoordinateIssues.push({ file: relative(signaturePadWxmlPath), message: '书写中间层与导出 Canvas 必须隐藏且不可交互' });
}
if (!/\.sigpad-export-canvas\s*\{[^}]*width:\s*1px;[^}]*height:\s*1px;[^}]*opacity:\s*0;/s.test(signaturePadStyle)) {
  signatureCoordinateIssues.push({ file: relative(signaturePadStylePath), message: '导出 Canvas 必须保持 1px、透明且不可交互' });
}
// 页面可以为了让审批卡、步骤编辑器等普通内容进入视口而滚动；签名坐标契约
// 只禁止在打开签名板时把页面强制滚回顶部，借此掩盖坐标系混用。
if (/pageScrollTo\s*\(\s*\{[^}]*scrollTop\s*:\s*0\s*(?:,|})/s.test(signaturePageSource)) {
  signatureCoordinateIssues.push({ file: relative(`${signaturePageBase}.js`), message: '签名坐标禁止通过强制页面滚动归零实现' });
}

// 原生 picker 不绑定 value 时每次打开都会回到第一项，读不到当前选择。
// 这是硬性门禁：所有 mode（selector/date/time/region）的 picker 都必须绑定 value。
const pickerValueIssues = wxmlFiles.flatMap((file) => scanPickerValues(fs.readFileSync(file, 'utf8'), file));

// 组件内弹窗由宿主页面负责锁定，因此只检查页面级 WXML。
const dialogScrollLockIssues = wxmlFiles
  .filter((file) => {
    const configFile = file.slice(0, -5) + '.json';
    return !relative(file).includes('/components/') && fs.existsSync(configFile)
      && JSON.parse(fs.readFileSync(configFile, 'utf8')).component !== true;
  })
  .flatMap((file) => scanDialogScrollLock(readPageMarkup(file), file));

const report = {
  generatedAt: new Date().toISOString(),
  summary: {
    wxmlFiles: wxmlFiles.length,
    wxssFiles: styles.length,
    controls: controls.length,
    missingFeedback: missingFeedback.length,
    nestedRisks: nestedRisks.length,
    unclassified: unclassified.length,
    timingMismatches: timingMismatches.length,
    shellActive: shellActive.length,
    nativeInputFlex: nativeInputFlex.length,
    oversizedTimetable: oversizedTimetable.length,
    missingDeviceSystem: missingDeviceSystem ? 1 : 0,
    missingTypographySystem: missingTypographySystem ? 1 : 0,
    missingTabSizeSystem: missingTabSizeSystem ? 1 : 0,
    unstableSummaryGrid: unstableSummaryGrid ? 1 : 0,
    typographyRoleDrift: typographyRoleDrift ? 1 : 0,
    transitionAll: styles.reduce((sum, item) => sum + item.transitionAll, 0),
    willChange: styles.reduce((sum, item) => sum + item.willChange, 0),
    illegalColors: illegalColors.length,
    remoteAssets: remoteAssets.length,
    visibleInternalIds: visibleInternalIds.length,
    nativeButtonRoleIssues: nativeButtonRoleIssues.length,
    forbiddenEmojiIcons: forbiddenEmojiIcons.length,
    adminOrgContextIssues: adminOrgContextIssues.length,
    workspaceShellIssues: workspaceShellIssues.length,
    venueFlowVisibilityIssues: venueFlowVisibilityIssues.length,
    legacyRedirectUiIssues: legacyRedirectUiIssues.length,
    staticInlineStyles: staticInlineStyles.length,
    dialogs: dialogs.length,
    dialogIssues: dialogIssues.length,
    dataLayoutIssues: dataLayoutIssues.length,
    scrollContractIssues: scrollContractIssues.length,
    redundantDialogSingleSection: redundantDialogSingleSection.length,
    unsafeControlEllipsis: unsafeControlEllipsis.length,
    fixedDataColumns: fixedDataColumns.length,
    pillButtonRadius: pillButtonRadius.length,
    stackedButtonMetrics: stackedButtonMetrics.length,
    forcedDialogViewport: forcedDialogViewport.length,
    miscenteredDialogShell: miscenteredDialogShell.length,
    misalignedTitleAccent: misalignedTitleAccent.length,
    rawFontSizes: rawFontSizes.length,
    oversizedDecorativeHero: oversizedDecorativeHero.length,
    forcedContentViewport: forcedContentViewport.length,
    oversizedContentPadding: oversizedContentPadding.length,
    flattenedDialogSurfaces: flattenedDialogSurfaces.length,
    duplicateDialogWrapperSurfaces: duplicateDialogWrapperSurfaces.length,
    missingStableDialogSystem: missingStableDialogSystem ? 1 : 0,
    missingDialogCenteringSystem: missingDialogCenteringSystem ? 1 : 0,
    missingDialogGestureSystem: missingDialogGestureSystem ? 1 : 0,
    missingDialogScrollSystem: missingDialogScrollSystem ? 1 : 0,
    missingDialogInteriorSystem: missingDialogInteriorSystem ? 1 : 0,
    missingDialogPortalTokenSystem: missingDialogPortalTokenSystem ? 1 : 0,
    missingResponsiveDataSystem: missingResponsiveDataSystem ? 1 : 0,
    compactVisualContractIssues: compactVisualContractIssues.length,
    duplicateGlobalUiContracts: duplicateGlobalUiContracts.length,
    signatureCoordinateIssues: signatureCoordinateIssues.length,
    pickerValueIssues: pickerValueIssues.length,
    dialogScrollLockIssues: dialogScrollLockIssues.length,
    selectionCardIssues: selectionCardIssues.length,
    personnelPickerCalls: pickerUsage['personnel-picker'],
    objectPickerCalls: pickerUsage['scoring-object-picker'],
    actionPairs,
    controlSurfaceIssues: controlSurfaceIssues.length,
    important: styles.reduce((sum, item) => sum + item.important, 0),
    missingTabletPortrait: styles.filter(item => !item.media520).length,
    missingTabletLandscape: styles.filter(item => !item.media900).length
  },
  controls,
  missingFeedback,
  nestedRisks,
  unclassified,
  timingMismatches,
  shellActive,
  nativeInputFlex,
  oversizedTimetable,
  illegalColors,
  remoteAssets,
  visibleInternalIds,
  nativeButtonRoleIssues,
  forbiddenEmojiIcons,
  adminOrgContextIssues,
  workspaceShellIssues,
  venueFlowVisibilityIssues,
  legacyRedirectUiIssues,
  staticInlineStyles,
  dialogs,
  dialogIssues,
  dataLayoutIssues,
  scrollContractIssues,
  redundantDialogSingleSection,
  unsafeControlEllipsis,
  fixedDataColumns,
  pillButtonRadius,
  stackedButtonMetrics,
  forcedDialogViewport,
  miscenteredDialogShell,
  misalignedTitleAccent,
  rawFontSizes,
  oversizedDecorativeHero,
  forcedContentViewport,
  oversizedContentPadding,
  flattenedDialogSurfaces,
  duplicateDialogWrapperSurfaces,
  missingTypographySystem,
  missingTabSizeSystem,
  unstableSummaryGrid,
  typographyRoleDrift,
  compactVisualContractIssues,
  duplicateGlobalUiContracts,
  signatureCoordinateIssues,
  pickerValueIssues,
  dialogScrollLockIssues,
  selectionCardIssues,
  controlSurfaceIssues,
  styles
};

if (process.argv.includes('--json')) {
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
} else {
  console.log('WHUSU Smart Workspace UI audit');
  console.table(report.summary);
  console.log('\nHighest-risk files:');
  const riskByFile = new Map();
  for (const item of [...missingFeedback, ...nestedRisks, ...unclassified, ...nativeButtonRoleIssues, ...forbiddenEmojiIcons, ...workspaceShellIssues, ...pillButtonRadius, ...stackedButtonMetrics, ...forcedDialogViewport, ...miscenteredDialogShell, ...misalignedTitleAccent, ...rawFontSizes, ...oversizedDecorativeHero, ...forcedContentViewport, ...oversizedContentPadding, ...flattenedDialogSurfaces, ...duplicateDialogWrapperSurfaces, ...redundantDialogSingleSection, ...compactVisualContractIssues, ...duplicateGlobalUiContracts, ...selectionCardIssues, ...controlSurfaceIssues]) {
    riskByFile.set(item.file, (riskByFile.get(item.file) || 0) + 1);
  }
  console.table([...riskByFile.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
    .map(([file, risks]) => ({ file, risks })));
}

if (process.argv.includes('--strict')) {
  const failed = report.summary.missingFeedback || report.summary.nestedRisks || report.summary.timingMismatches || report.summary.shellActive ||
    report.summary.nativeInputFlex || report.summary.oversizedTimetable || report.summary.missingDeviceSystem ||
    report.summary.missingTypographySystem || report.summary.missingTabSizeSystem || report.summary.unstableSummaryGrid || report.summary.typographyRoleDrift ||
    report.summary.transitionAll || report.summary.willChange || report.summary.illegalColors || report.summary.remoteAssets ||
    report.summary.visibleInternalIds ||
    report.summary.nativeButtonRoleIssues || report.summary.forbiddenEmojiIcons ||
    report.summary.adminOrgContextIssues || report.summary.workspaceShellIssues || report.summary.venueFlowVisibilityIssues || report.summary.legacyRedirectUiIssues ||
    report.summary.staticInlineStyles ||
    report.summary.dialogIssues || report.summary.dataLayoutIssues || report.summary.scrollContractIssues || report.summary.redundantDialogSingleSection || report.summary.unsafeControlEllipsis ||
    report.summary.fixedDataColumns || report.summary.pillButtonRadius || report.summary.stackedButtonMetrics || report.summary.forcedDialogViewport || report.summary.miscenteredDialogShell || report.summary.misalignedTitleAccent || report.summary.rawFontSizes || report.summary.oversizedDecorativeHero || report.summary.forcedContentViewport || report.summary.oversizedContentPadding || report.summary.flattenedDialogSurfaces || report.summary.duplicateDialogWrapperSurfaces || report.summary.missingStableDialogSystem || report.summary.missingDialogCenteringSystem || report.summary.missingDialogGestureSystem || report.summary.missingDialogScrollSystem || report.summary.missingDialogInteriorSystem || report.summary.missingDialogPortalTokenSystem ||
    report.summary.missingResponsiveDataSystem || report.summary.compactVisualContractIssues || report.summary.duplicateGlobalUiContracts ||
    report.summary.signatureCoordinateIssues || report.summary.selectionCardIssues || report.summary.controlSurfaceIssues ||
    report.summary.pickerValueIssues || report.summary.dialogScrollLockIssues;
  process.exitCode = failed ? 1 : 0;
}
