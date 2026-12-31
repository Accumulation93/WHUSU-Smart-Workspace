'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { templateReferences, styleReferences } = require('../../scripts/miniprogram-static-assets');
const { compactWorkbenchTemplate } = require('../../scripts/miniprogram-package-resources');
const { walkElements } = require('../../scripts/lib/wxmlElements');
const fs = require('node:fs');
const path = require('node:path');

test('模板引用解析保留表达式大于号、注释和内联WXS，不误改业务属性', () => {
  const source = '<!-- <include src="bad"/> -->\n<view wx:if="{{a > b}}" data-name="x > y">'
    + '<include src="./content.wxml"/><wxs module="x">var a = "<include src=bad>";</wxs>'
    + '<wxs module="p" src="./picker.wxs"></wxs><import src=\'./shared.wxml\'/></view>';
  const references = templateReferences(source);
  assert.deepEqual(references.map(item => item.value), ['./content.wxml', './picker.wxs', './shared.wxml']);
  for (const item of references) assert.equal(source.slice(item.start, item.end), item.value);
  assert.throws(() => templateReferences('<include src="{{target}}"/>'), /动态/);
});

test('样式静态引用忽略注释并保留精确字符串范围', () => {
  const source = '/* @import "bad.wxss"; */\n@import \'./base.wxss\'; view {color:blue;}\n@import "./layout.wxss";';
  const references = styleReferences(source);
  assert.deepEqual(references.map(item => item.value), ['./base.wxss', './layout.wxss']);
  for (const item of references) assert.equal(source.slice(item.start, item.end), item.value);
});

test('读取 WXS 声明时覆盖成对和自闭合写法，同时跳过注释和脚本正文', () => {
  const source = '<view wx:if="{{a > b}}"><!-- <wxs module="comment" src="./ignored.wxs"/> -->'
    + '<wxs module="fmt" src="./copyFormat.wxs"></wxs>'
    + '<wxs module="pk" src="./pickerIndex.wxs" />'
    + '<wxs module="inline">var text = "<view>demo</view>";</wxs><text>ok</text></view>';
  const controls = [];
  walkElements(source, node => controls.push(node.attrs.module || node.name));
  assert.deepEqual(controls, ['view', 'pk', 'text']);
  const declarations = [];
  walkElements(source, node => declarations.push(node.attrs.module || node.name), { includeWxsHeaders: true });
  assert.deepEqual(declarations, ['view', 'fmt', 'pk', 'inline', 'text']);
});

test('共享内容的WXS由两个真实宿主各自声明，不依赖include继承WXS', () => {
  const directory = path.resolve(__dirname, '../../miniprogram/subpackages');
  for (const file of ['workspace/pages/admin/admin.wxml', 'workspace/package-resources/subpackages/scoring/pages/admin/adminWorkbench.wxml']) {
    const source = fs.readFileSync(path.join(directory, file), 'utf8');
    assert(source.includes('module="gradeBandWxs"'));
    assert(source.includes('module="pk"'));
    assert(source.includes('module="fmt"'));
    assert(templateReferences(source).some(ref => ref.value.endsWith('/adminWorkbenchContent.wxml') || ref.value === './adminWorkbenchContent.wxml'));
  }
});

test('工作台及审核片段就地声明 WXS，两个入口共用同一份等第脚本和四个审核页签', () => {
  const base = path.resolve(__dirname, '../../miniprogram/subpackages');
  const directory = 'scoring/pages/admin';
  const read = file => fs.readFileSync(file, 'utf8').replaceAll('\r\n', '\n');
  const source = read(path.join(base, directory, 'adminWorkbenchAudit.wxml'));
  const required = { gradeBandWxs: 'gradeBand.wxs', fmt: 'copyFormat.wxs', pk: 'pickerIndex.wxs' };
  function checkModules(file, modules) {
    const text = read(file);
    const scripts = [];
    walkElements(text, ({ name, attrs }) => {
      if (name === 'wxs') scripts.push(attrs);
    }, { includeWxsHeaders: true });
    assert.equal(scripts.length, modules.length);
    for (const name of modules) {
      const script = scripts.find(ref => ref.module === name);
      assert.ok(script, name);
      assert.equal(path.basename(script.src), required[name]);
      const actual = path.resolve(path.dirname(file), script.src);
      const origin = name === 'gradeBandWxs' ? path.join(base, directory) : path.join(base, '../utils');
      assert.equal(read(actual), read(path.join(origin, required[name])));
    }
  }
  const include = './adminWorkbenchAudit.wxml';
  const entries = [
    'workspace/pages/admin/admin.wxml',
    'workspace/package-resources/subpackages/scoring/pages/admin/adminWorkbench.wxml',
    directory + '/adminWorkbench.wxml'
  ];
  for (const entry of entries) {
    const host = path.join(base, entry);
    const layout = templateReferences(read(host)).find(ref => ref.value.endsWith('/adminWorkbenchContent.wxml'));
    const content = path.resolve(path.dirname(host), layout.value);
    checkModules(host, ['fmt', 'pk', 'gradeBandWxs']);
    checkModules(content, ['fmt', 'pk', 'gradeBandWxs']);
    const fragments = templateReferences(read(content)).filter(ref => ref.value === include);
    assert.equal(fragments.length, 1);
    const fragment = path.resolve(path.dirname(content), include);
    checkModules(fragment, ['fmt']);
    const generated = read(fragment);
    const [copyFormat] = templateReferences(generated);
    const [original] = templateReferences(source);
    // 业务源保留原缩进。还原 WXS 相对地址后，只允许生成器选定的布局缩进发生变化。
    const restored = generated.slice(0, copyFormat.start) + original.value + generated.slice(copyFormat.end);
    const sourcePath = path.join(base, directory, 'adminWorkbenchAudit.wxml');
    assert.equal(restored, fragment === sourcePath ? source : compactWorkbenchTemplate(source));
  }
  for (const tab of ['auditTemplates', 'auditStamps', 'auditSubmissions', 'auditVerification']) {
    assert(source.includes("activeTab === '" + tab + "'"));
  }
});
