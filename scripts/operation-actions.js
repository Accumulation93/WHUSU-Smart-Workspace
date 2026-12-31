'use strict';

// --wire 在开发时按原生声明更新共享 Behavior 的静态方法集合。
// 同步小程序资源后 --write 只重建服务端清单。不传参数校验实际上传的入口、方法和清单。
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const { graph } = require('./miniprogram-package-resources');
const { walkElements } = require('./lib/wxmlElements');
const { eligible, fixed, dashboards } = require('../miniprogram/utils/operationEvents');
const parser = {};
vm.runInNewContext(process.binding('natives')['internal/deps/acorn/acorn/dist/acorn'], {
  exports: parser, module: { exports: parser }
});

const root = path.resolve(__dirname, '..');
const target = path.join(root, 'server/src/config/operationActions.json');
const app = require('../miniprogram/app.json');
const pages = app.pages.concat(app.subPackages.flatMap(pkg => pkg.pages.map(page => pkg.root + '/' + page))).sort();
const wire = process.argv.includes('--wire');
const state = graph(root, !wire);
const load = file => fs.readFileSync(path.join(state.mini, file), 'utf8');
const handlers = new Set();
const connected = new Set();
const key = item => item.key?.name || item.key?.value;
const field = (object, name) => object.properties.find(item => key(item) === name)?.value;

for (const file of state.owners.keys()) {
  if (!file.endsWith('.wxml')) continue;
  walkElements(load(file), node => {
    for (const [attr, name] of Object.entries(node.attrs)) {
      const match = attr.match(/^(?:capture-)?(?:bind|catch):?([\w-]+)$/);
      if (!match || !name || !eligible(match[1], name, node.name)) continue;
      assert.match(name, /^[a-zA-Z_$][\w$]{0,63}$/, file + ' 的离散交互必须使用静态方法');
      assert(!Object.hasOwn(fixed, name), file + ' 与保留事件重名 ' + name);
      handlers.add(name);
    }
  });
}

let declarations = 0;
const pending = new Map();
for (const file of state.files) {
  if (!state.owners.has(file)) continue;
  const source = load(file);
  const edits = [];
  function visit(node) {
    if (!node || typeof node.type !== 'string') return;
    if (node.type === 'CallExpression' && ['Page', 'Component', 'Behavior'].includes(node.callee?.name)) {
      const def = node.arguments[0];
      if (def?.type !== 'ObjectExpression') return;
      const members = node.callee.name === 'Page' ? def : field(def, 'methods');
      if (members?.type !== 'ObjectExpression') return;
      const actions = members.properties.map(key).filter(name => handlers.has(name));
      const list = field(def, 'behaviors');
      if (list) assert.equal(list.type, 'ArrayExpression', file);
      const relative = path.posix.relative(path.posix.dirname(file), 'utils/operationEvents');
      const installed = list && list.elements.find(element => element?.callee?.object?.arguments?.[0]?.value === relative);
      if (!actions.length) {
        if (installed) {
          assert(wire, file + ' 存在不再使用的交互行为');
          const end = installed.end + (source[installed.end] === ',' ? 1 : 0);
          edits.push({ at: installed.start, end: end + (source[end] === ' ' ? 1 : 0), value: '' });
        }
        return;
      }
      // 大量方法都是界面事件时，列出本声明需排除的普通方法可节约分包体积。
      // 遇到展开或计算属性时只保留显式清单，不假设运行时属性集合。
      const include = actions.sort().join(' ');
      const skip = members.properties.filter(item => !handlers.has(key(item))
        && !['ObjectExpression', 'ArrayExpression', 'Literal'].includes(item.value?.type)).map(key);
      const exclude = '!' + skip.sort().join(' ');
      const staticKeys = members.properties.every(item => !item.computed && typeof key(item) === 'string');
      const selection = staticKeys && skip.every(name => /^[a-zA-Z_$][\w$]*$/.test(name))
        && exclude.length < include.length ? exclude : include;
      const entry = "require('" + relative + "').use('" + selection + "')";
      if (!installed || installed.arguments[0]?.value !== selection || installed.callee.property.name !== 'use') {
        assert(wire, file + ' 缺少交互行为 ' + entry);
        const at = (list || def).start + 1;
        const line = source.includes('\r\n') ? '\r\n' : '\n';
        const comma = source.startsWith(line, at) ? ',' : ', ';
        const value = list ? entry + (list.elements.length ? comma : '') : line + '  behaviors: [' + entry + '],';
        edits.push(installed ? { at: installed.start, end: installed.end, value: entry } : { at, value });
      }
      actions.forEach(name => connected.add(name));
      declarations++;
      return;
    }
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) value.forEach(visit);
      else if (value && typeof value === 'object') visit(value);
    }
  }
  visit(parser.parse(source, { ecmaVersion: 'latest' }));
  if (edits.length) {
    let output = source;
    for (const { at, end, value } of edits.reverse()) output = output.slice(0, at) + value + output.slice(end || at);
    parser.parse(output, { ecmaVersion: 'latest' });
    pending.set(file, output);
  }
}
assert.deepEqual([...handlers].filter(name => !connected.has(name)), []);
const actions = [...handlers, ...Object.keys(fixed), ...Object.values(dashboards).flatMap(Object.values)].sort();
assert.equal(new Set(actions).size, actions.length, '固定动作与静态方法不得重名');
const manifest = { pages, actions };
const expected = JSON.stringify(manifest, null, 2) + '\n';
for (const [file, output] of pending) fs.writeFileSync(path.join(state.mini, file), output);
if (wire || process.argv.includes('--write')) fs.writeFileSync(target, expected);
else assert.equal(fs.readFileSync(target, 'utf8').replaceAll('\r\n', '\n'), expected, '操作清单与小程序不一致');
console.log({ pages: pages.length, actions: manifest.actions.length, declarations });
