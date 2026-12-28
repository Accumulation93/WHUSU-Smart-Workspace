'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '../miniprogram');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

// 与 ui-audit 共用逐字符分词器，不把表达式中的 > 当成标签的结束。
const audit = fs.readFileSync(path.join(__dirname, 'ui-audit.js'), 'utf8');
const scanner = {};
vm.runInNewContext(audit.slice(audit.indexOf('function attrValue('), audit.indexOf('function scanWxml(')), scanner);
const { attrValue, tokenizeWxml } = scanner;

function rules(file) {
  const css = read(file).replace(/@import\s+[^;]+;/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
  return Array.from(css.matchAll(/([^{}]+)\{([^{}]*)\}/g), match => ({
    selectors: match[1].split(',').map(s => s.trim()),
    body: match[2].replace(/\s+/g, ' ')
  }));
}

const shared = rules('app.wxss');
function expectRule(selector, tests, sheet = shared) {
  assert(sheet.some(({ selectors, body }) => selectors.includes(selector) && tests.every(test => test.test(body))),
    selector + ' 缺少共用字体、行高或垂直留白');
}

const family = /(?:^|[ ;])font-family: var\(--ui-font-family\)/;
for (const selector of ['page', '.ui-overlay', '.ui-sheet-overlay', '.ui-portal-surface']) {
  expectRule(selector, [family, /--ui-font-family: "PingFang SC", "HarmonyOS Sans SC", "Microsoft YaHei", sans-serif/]);
}
for (const selector of ['button', 'input', 'textarea', 'input:focus', 'textarea:focus']) expectRule(selector, [family]);
const placeholders = ['input-placeholder', 'textarea-placeholder', 'field-placeholder', 'ui-number-placeholder'];
for (const name of placeholders) {
  expectRule('.' + name, [family]);
  expectRule('.' + name, [/font-size: inherit/, /font-weight: inherit/, /line-height: inherit/]);
}
const inputs = ['field-input', 'authorization-input'];
const editors = ['field-textarea', 'nature-description-input', 'approval-textarea', 'activity-object-textarea'];
for (const name of inputs) {
  expectRule('input.' + name, [/display: block/, /height: var\(--ui-field-control-height\)/, /padding-top: 0/, /padding-bottom: 0/,
    /line-height: calc\(var\(--ui-field-control-height\) - 2px\)/]);
}
expectRule('.ui-list-filter-search .ui-list-filter-input', [/height: var\(--ui-compact-height\)/, /line-height: var\(--ui-compact-height\)/, /padding: 0/],
  rules('styles/list-filters.wxss'));
for (const name of editors) {
  expectRule('textarea.' + name, [/line-height: 1\.5em/, /--ui-editor-padding-y: calc\(\(var\(--ui-field-control-height\) - 1\.2em - 2px\) \/ 2\)/,
    /padding-top: var\(--ui-editor-padding-y\)/, /padding-bottom: var\(--ui-editor-padding-y\)/]);
}

let inputCount = 0;
let editorCount = 0;
let hints = 0;
for (const file of fs.readdirSync(root, { recursive: true })) {
  if (file.split(path.sep).includes('package-resources')) continue;
  if (file.endsWith('.wxss')) {
    for (const { selectors, body } of rules(file)) {
      if (file === 'app.wxss') continue;
      if (placeholders.some(name => selectors.includes('.' + name))) {
        assert.doesNotMatch(body, /(?:^|[ ;])(?:font-size|font-weight|line-height)\s*:/,
          file + ' 占位层必须继承输入框的字号、字重和行高');
      }
      if (selectors.includes('.crypto-code') && body.includes('font-family: monospace')) continue;
      assert.doesNotMatch(body, /(?:^|[ ;])(?:--ui-font-family|font-family|font)\s*:/,
        file + ' 不得单独指定界面字体');
    }
  }
  if (!file.endsWith('.wxml')) continue;
  const source = read(file);
  for (const { raw, index } of tokenizeWxml(source)) {
    const tag = raw.match(/^<(input|textarea)\b/);
    if (!tag) continue;
    const location = file + ':' + source.slice(0, index).split('\n').length;
    const names = attrValue(raw, 'class').split(/\s+/);
    if (tag[1] === 'input') {
      inputCount++;
      assert(names.some(name => [...inputs, 'ui-list-filter-input', 'physical-keyboard-capture'].includes(name)), location);
    } else {
      editorCount++;
      assert(names.some(name => editors.includes(name)), location);
      if (!names.includes('hr-template-options-textarea')) assert(/\sauto-height(?:\s|="\{\{true\}\}")/.test(raw), location);
    }
    const hint = attrValue(raw, 'placeholder-class');
    if (attrValue(raw, 'placeholder')) hints++;
    assert(!hint || placeholders.includes(hint), location);
    assert.doesNotMatch(attrValue(raw, 'placeholder-style') + attrValue(raw, 'style'), /\b(?:font(?:-family|-size|-weight)?|line-height|padding(?:-top|-bottom)?)\s*:/, location);
  }
}
assert(inputCount && editorCount && hints);
console.log('小程序字体与输入布局检查通过，' + inputCount + ' 个单行输入、' + editorCount + ' 个多行输入、' + hints + ' 处占位提示。');
