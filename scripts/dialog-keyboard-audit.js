#!/usr/bin/env node
/**
 * 弹窗与键盘契约审计。
 *
 * 弹窗输入规则：
 *   1) 弹窗标志位泄漏 —— page-meta 用弹窗标志位锁页面滚动，标志位必须能被复位；
 *      含弹窗输入控件的页面还必须声明 dialogLockKeys，供页面卸载时统一复位。
 *   2) 键盘把页面顶偏 —— 弹窗外壳内的输入控件必须 adjust-position="{{false}}" 且带
 *      cursor-spacing；这类页面的 page-style 必须带 --kb-height: {{dialogKeyboardHeight}}，
 *      让弹窗按键盘高度收窄、由正文滚动承接遮挡。
 *   3) 轻点第二个控件时，收键盘不能抢走新焦点。多字段正文集中监听触摸，
 *      通过原生字段的唯一 ID 请求焦点，不接管滑动、长按和禁用控件。
 *
 * 用法：node scripts/dialog-keyboard-audit.js
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { requires } = require('./miniprogram-package-resources');

const ROOT = path.resolve(__dirname, '..', 'miniprogram');
const { dialogFields, pageFields } = require('./dialog-fields');
const { walkElements } = require('./lib/wxmlElements');

function walk(dir, suffix, output = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, suffix, output);
    else if (entry.name.endsWith(suffix)) output.push(full);
  }
  return output;
}

function pageMetaExpression(source) {
  if (!source.includes('<page-meta')) return '';
  let style = '';
  walkElements(source, node => {
    if (node.name === 'page-meta') style = node.attrs['page-style'] || '';
  });
  return style.startsWith('{{') && style.endsWith('}}') ? style.slice(2, -2) : '';
}

function lockFlagsOf(expression) {
  // 先去掉字符串字面量（例如 ' --kb-height: ' 这类样式片段），只保留真正的标志位标识符。
  const withoutLiterals = expression
    .replace(/'[^']*'/g, ' ')
    .replace(/"[^"]*"/g, ' ')
    .replace(/dialogKeyboardHeight/g, ' ');
  return Array.from(new Set((withoutLiterals.match(/[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)?/g) || [])
    .filter((token) => !['overflow', 'hidden', 'true', 'false', 'px'].includes(token))));
}

function hasReset(jsSource, flag) {
  if (flag.includes('.')) {
    const [objectName, property] = flag.split('.');
    return new RegExp(`${objectName}\\s*:\\s*\\{[^}]*${property}\\s*:\\s*false`, 's').test(jsSource);
  }
  return new RegExp(`${flag}\\s*:\\s*(false\\b|null\\b|0\\b|''|\\[\\])`).test(jsSource);
}

// 条件编辑器和人员选择器用null关闭对象状态；不能将nullish等变量当成关闭值。
require('node:assert/strict').equal(hasReset('this.setData({ picker: null });', 'picker'), true);
require('node:assert/strict').equal(hasReset('this.setData({ picker: nullish });', 'picker'), false);
require('node:assert/strict').equal(hasReset('this.setData({ picker: { id: 1 } });', 'picker'), false);

const findings = [];
let activeFields = 0;
let transferFields = 0;
const touchEvents = {
  bindtouchstart: 'onDialogFieldTouchStart', bindtouchend: 'onDialogFieldTouchEnd',
  bindtouchcancel: 'onDialogFieldTouchCancel', bindtap: 'onDialogFieldTap'
};

function fieldLoop(field) {
  return [...field.ancestors, field].reverse().find(node => node.attrs['wx:for']);
}

function checkFieldTransfer(relative, body, fields) {
  if (!body || (fields.length < 2 && !fieldLoop(fields[0]))) return;
  transferFields += fields.length;
  const host = fields[0].ancestors.find(node =>
    (node === body || node.classes.includes('ui-dialog-scroll-content')) &&
    Object.entries(touchEvents).every(([key, handler]) => node.attrs[key] === handler));
  if (!host || fields.some(field => !field.ancestors.includes(host))) {
    findings.push(`${relative}:${fields[0].line} 多字段弹窗请在同一正文绑定触摸开始、结束、取消和轻点事件`);
  }
  const seen = new Set();
  for (const field of fields) {
    const { attrs, line } = field;
    const child = field.name === 'assignment-nature-create';
    const id = attrs.id || '';
    const loop = fieldLoop(field);
    const suffix = loop ? '{{' + (loop.attrs['wx:for-index'] || 'index') + '}}' : '';
    if (!id || seen.has(id) || (loop && !id.endsWith(suffix))) {
      findings.push(`${relative}:${line} 同一正文中的各行输入控件必须有唯一 ID`);
      continue;
    }
    seen.add(id);
    const value = loop ? "'" + id.slice(0, -suffix.length) + "' + " + suffix.slice(2, -2) : "'" + id + "'";
    if (attrs[child ? 'field-focused' : 'focus'] !== '{{dialogTouchFocusId === ' + value + '}}' ||
        (child && attrs['bind:fieldtouch'] !== 'onDialogChildTouch') ||
        attrs.disabled !== attrs['data-kb-disabled']) {
      findings.push(`${relative}:${line} 请按当前字段 ID 转交焦点，禁用条件须与原生控件同步`);
    }
  }
}

const scrollBodies = new Set();
const wxmlFiles = walk(ROOT, '.wxml');
for (const wxmlFile of wxmlFiles) {
  const source = fs.readFileSync(wxmlFile, 'utf8');
  const relative = path.relative(path.resolve(__dirname, '..'), wxmlFile).replace(/\\/g, '/');
  const expression = pageMetaExpression(source);
  const pageDir = path.dirname(wxmlFile);
  const directories = new Set([pageDir]);
  const entryJs = wxmlFile.replace(/\.wxml$/, '.js');
  if (expression && fs.existsSync(entryJs)) {
    for (const reference of requires(fs.readFileSync(entryJs, 'utf8'))) {
      if (reference.value.startsWith('.') && /Behavior(?:\.js)?$/.test(reference.value)) {
        const behavior = path.resolve(pageDir, reference.value);
        if (fs.existsSync(behavior.endsWith('.js') ? behavior : behavior + '.js')) {
          directories.add(path.dirname(behavior));
        }
      }
    }
  }
  const jsSource = [...directories].flatMap(dir => walk(dir, '.js'))
    .map((file) => fs.readFileSync(file, 'utf8')).join('\n');
  if (expression) {
    lockFlagsOf(expression).forEach((flag) => {
      if (!hasReset(jsSource, flag)) {
        findings.push(`${relative}: 弹窗标志位 ${flag} 在页面脚本里找不到复位赋值，页面可能被永久锁滚动`);
      }
    });
  }

  const fields = dialogFields(source);
  if (path.basename(wxmlFile) === 'assignment-nature-create.wxml') {
    const inputs = pageFields(source);
    if (inputs.length !== 1 || inputs[0].attrs.focus !== '{{fieldFocused}}' ||
        !Object.keys(touchEvents).every(event => inputs[0].attrs[event] === 'touchField')) {
      findings.push(`${relative} 内嵌工作角色性质应只由输入框转交触摸和焦点`);
    }
  }
  const editableByBody = new Map();
  fields.forEach((field) => {
    const attrs = field.attrs;
    const child = field.name === 'assignment-nature-create';
    if (!child && (attrs['adjust-position'] !== '{{false}}' || !(Number(attrs['cursor-spacing']) > 0))) {
      findings.push(`${relative}:${field.line} 弹窗内输入控件必须同时带 adjust-position="{{false}}" 与 cursor-spacing`);
    }
    if (attrs.disabled === true || attrs.disabled === '{{true}}') return;
    if (!editableByBody.has(field.body)) editableByBody.set(field.body, []);
    editableByBody.get(field.body).push(field);
    const key = attrs['data-kb'];
    const body = field.body && field.body.attrs;
    const heightListener = attrs[child ? 'bind:fieldkeyboard' : 'bindkeyboardheightchange'];
    if (heightListener !== 'onDialogKeyboardHeightChange') {
      findings.push(`${relative}:${field.line} 请接入当前输入控件的键盘高度事件，兼容安全键盘`);
    }
    if (field.name === 'textarea' && attrs.bindlinechange !== 'onDialogFieldLineChange' &&
        !(key === 'hrTemplate' && attrs.bindlinechange === 'onEditorLineChange')) {
      findings.push(`${relative}:${field.line} 多行输入变化后需要复测当前可见区`);
    }
    if (key !== 'login' && key !== 'ink' &&
        (!field.portal || field.portal.attrs['keyboard-height'] !== '{{dialogBodyInset.' + key + ' || 0}}')) {
      findings.push(`${relative}:${field.line} 请让当前弹窗独立接收所属正文的键盘高度`);
    }
    activeFields++;
    scrollBodies.add(field.body);
    if (!key || !attrs.id || !body || body.id !== 'kb-' + key ||
        body['scroll-top'] !== '{{dialogFieldScroll.' + key + '}}' || body.enhanced !== '{{true}}' ||
        attrs[child ? 'bind:fieldfocus' : 'bindfocus'] !== 'onDialogFieldFocus' ||
        attrs[child ? 'bind:fieldblur' : 'bindblur'] !== 'onDialogFieldBlur' ||
        (child && !attrs['data-kb-child']) || (field.name === 'textarea' && attrs.fixed !== '{{true}}')) {
      findings.push(`${relative}:${field.line} 请将焦点、失焦和键盘定位绑定到所在的原生正文滚动区`);
    }
    if (attrs['data-kb-group'] && !field.ancestors.some(node => node.attrs.id === attrs['data-kb-group'])) {
      findings.push(`${relative}:${field.line} 输入框和关联按钮必须属于同一个可测量区域`);
    }
  });
  for (const [body, editable] of editableByBody) checkFieldTransfer(relative, body, editable);
  if (fields.length && expression && !/dialogKeyboardHeight/.test(expression)) {
    findings.push(`${relative}: 含弹窗输入控件的页面必须把 dialogKeyboardHeight 写进 page-style（--kb-height）`);
  }
  if (fields.length && expression && !/dialogLockKeys/.test(jsSource)) {
    findings.push(`${relative}: 含弹窗输入控件的页面必须声明 dialogLockKeys，供卸载时统一复位滚动锁`);
  }
}

if (findings.length) {
  console.error(`弹窗键盘契约审计失败：${findings.length} 处`);
  findings.forEach((item) => console.error('  - ' + item));
  process.exit(1);
}
console.log(`弹窗键盘检查通过：${wxmlFiles.length} 个模板，${scrollBodies.size} 个可输入正文，${activeFields} 个输入位置，其中 ${transferFields} 个支持切换焦点（含分包副本）。`);
