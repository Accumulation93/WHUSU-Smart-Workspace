'use strict';

const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { walkElements } = require('./lib/wxmlElements');

const root = path.resolve(__dirname, '..');
const mini = path.join(root, 'miniprogram');
const component = path.join(mini, 'components/ui-icon/ui-icon');

function icons(source) {
  const result = [];
  walkElements(source, node => {
    if (node.name !== 'ui-icon') return;
    const { name, sizeRole, 'size-role': alias } = node.attrs;
    result.push({ name, role: sizeRole || alias, line: source.slice(0, node.start).split('\n').length });
  });
  return result;
}

function roles(source) {
  return icons(source).map(icon => icon.role).filter(Boolean);
}

function audit(files) {
  const css = fs.readFileSync(component + '.wxss', 'utf8');
  const sizes = new Set(Array.from(css.matchAll(/\.ui-icon-size-([\w-]+)\s*\{/g), match => match[1]));
  const assets = new Set(fs.readdirSync(path.join(mini, 'assets/icons')));
  const issues = [];
  // 名称拼错会被组件静默替换成 home。验证实际观察器，而非再次维护一份名称列表。
  let definition;
  const names = vm.runInNewContext(fs.readFileSync(component + '.js', 'utf8') + '\nICON_NAMES',
    { Component(value) { definition = value; } });
  const supported = new Set(names);
  for (const name of supported) {
    let src;
    definition.observers.name.call({ setData(patch) { src = patch.src; } }, name);
    if (!assets.has(name + '.svg') || src !== '/assets/icons/' + name + '.svg') {
      issues.push('ui-icon 缺少对应的图标文件或路径不匹配 ' + name);
    }
  }

  for (const file of files) {
    if (!file.endsWith('.wxml')) continue;
    for (const { name, role, line } of icons(fs.readFileSync(file, 'utf8'))) {
      const where = path.relative(root, file) + ':' + line;
      if (role && !sizes.has(role)) issues.push(where + ' 未定义的 ui-icon 尺寸 ' + role);
      if (typeof name === 'string' && !name.includes('{{') && !supported.has(name)) {
        issues.push(where + ' 未注册的 ui-icon 名称 ' + name);
      }
    }
  }
  return issues;
}

if (require.main === module) {
  const fixture = '<!-- <ui-icon name="bad" /> --><wxs>var s="<ui-icon sizeRole=\'bad\'/>";</wxs>'
    + '<wxs src="sample.wxs" /><ui-icon wx:if="{{a > 0}}" data-name="bad" name="star" sizeRole="inline" />'
    + '<view>{{x ? \'<ui-icon name="bad"/>\' : \'\'}}</view>\n<ui-icon name="x" />';
  assert.deepEqual(roles(fixture), ['inline']);
  assert.deepEqual(icons(fixture).map(({ name, line }) => [name, line]), [['star', 1], ['x', 2]]);
  const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry =>
    entry.isDirectory() ? walk(path.join(dir, entry.name)) : [path.join(dir, entry.name)]);
  const issues = audit(walk(mini));
  if (issues.length) {
    console.error(issues.join('\n'));
    process.exitCode = 1;
  } else console.log('图标名称、文件、尺寸及扫描器反例检查通过');
}

module.exports = { audit, roles };
