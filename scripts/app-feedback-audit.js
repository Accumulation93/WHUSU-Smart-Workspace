'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { spawnSync } = require('child_process');

if (!process.execArgv.includes('--expose-internals')) {
  const run = spawnSync(process.execPath, ['--expose-internals', __filename], { stdio: 'inherit' });
  process.exit(run.status === null ? 1 : run.status);
}
const acorn = require('internal/deps/acorn/acorn/dist/acorn');
const root = path.resolve(__dirname, '../miniprogram');
const read = file => fs.readFileSync(file, 'utf8');
const config = JSON.parse(read(path.join(root, 'app.json')));
const pages = config.pages.concat(config.subPackages.flatMap(pkg => pkg.pages.map(route => pkg.root + '/' + route)));
const issues = [];

// 跳过注释、WXS 和表达式，属性引号内的比较符不结束标签。
function tags(source) {
  const result = [];
  let at = 0;
  while (at < source.length) {
    if (source.startsWith('<!--', at)) {
      const end = source.indexOf('-->', at + 4);
      assert(end >= 0);
      at = end + 3;
      continue;
    }
    const expression = source.startsWith('{{', at);
    if (!expression && source[at] !== '<') { at++; continue; }
    const start = at;
    let quote = '';
    let depth = 0;
    while (at < source.length) {
      const ch = source[at++];
      if (quote) {
        if (ch === quote) quote = '';
        else if (ch === '\\') at++;
      } else if (ch === '"' || ch === "'") quote = ch;
      else if (ch === '{' && source[at] === '{') { depth++; at++; }
      else if (ch === '}' && source[at] === '}') { depth--; at++; if (expression && !depth) break; }
      else if (ch === '>' && !depth) break;
    }
    if (expression) continue;
    const tag = source.slice(start, at);
    if (/^<wxs\b/.test(tag) && !/\/\s*>$/.test(tag)) {
      const end = source.indexOf('</wxs>', at);
      assert(end >= 0);
      at = end + 6;
    } else if (/^<(app-toast|include)\b/.test(tag)) result.push(tag);
  }
  return result;
}

function countHosts(file, parents = [], embedded = false) {
  assert(!parents.includes(file), file);
  let count = 0;
  for (const tag of tags(read(file))) {
    if (/^<app-toast\b/.test(tag)) {
      const standalone = (file.endsWith('venueManagementContent.wxml') && tag.includes('wx:if="{{!embedded}}"')) ||
        (file.endsWith('adminWorkbenchContent.wxml') && tag.includes('wx:if="{{!embeddedWorkbench}}"'));
      if (standalone && embedded) continue;
      if (/\bwx:(if|elif|else|for)\b/.test(tag) && !standalone) {
        issues.push(path.relative(root, file) + ' 消息组件不能按业务状态挂载');
      }
      count++;
    } else {
      const src = tag.match(/\bsrc\s*=\s*["']([^"']+)["']/);
      assert(src, file);
      count += countHosts(src[1].startsWith('/') ? path.join(root, src[1]) : path.resolve(path.dirname(file), src[1]), parents.concat(file), embedded);
    }
  }
  return count;
}

const blocked = new Set(['showToast', 'hideToast', 'showLoading', 'hideLoading', 'showModal', 'showActionSheet',
  'enableAlertBeforeUnload', 'disableAlertBeforeUnload']);
function literal(node) {
  if (!node) return '';
  if (node.type === 'Literal') return String(node.value);
  if (node.type === 'TemplateLiteral' && !node.expressions.length) return node.quasis[0].value.cooked;
  if (node.type === 'BinaryExpression' && node.operator === '+') return literal(node.left) + literal(node.right);
  return '';
}

function forbidden(source, controller) {
  const tree = acorn.parse(source, { ecmaVersion: 'latest', locations: true });
  const violations = new Set();
  const imported = tree.body.some(statement => statement.type === 'VariableDeclaration' && statement.declarations.some(item =>
    item.id.name === 'appToast' && item.init && item.init.type === 'CallExpression' &&
    item.init.callee.name === 'require' && /\/appToast(?:\.js)?$/.test(literal(item.init.arguments[0]))));
  function visit(node) {
    if (!node || !node.type) return;
    if (node.type === 'MemberExpression') {
      const key = node.computed ? literal(node.property) : node.property.name;
      if (blocked.has(key) && !(imported && node.object.name === 'appToast')) violations.add(node.loc.start.line);
    }
    if (node.type === 'ObjectPattern' && node.properties.some(prop => prop.key && blocked.has(prop.key.name || literal(prop.key)))) {
      violations.add(node.loc.start.line);
    }
    // 包括 invoke('showActionSheet', ...) 和 const api = 'show' + 'Modal'; wx[api](...)。
    if (!controller && blocked.has(literal(node))) violations.add(node.loc.start.line);
    for (const child of Object.values(node)) {
      if (Array.isArray(child)) child.forEach(visit);
      else if (child && child.type) visit(child);
    }
  }
  visit(tree);
  return [...violations];
}

assert.deepStrictEqual(tags('<!-- <app-toast/> --><wxs>const a = "<app-toast/>";</wxs><view x="{{a > b}}"><app-toast /></view>'), ['<app-toast />']);
for (const bad of ['wx.showModal({})', 'const alias = wx; alias.showToast({})', 'const {hideLoading} = wx', 'invoke("showActionSheet", {})', 'wx["show" + "Loading"]({})']) {
  assert(forbidden(bad).length, bad);
}
const component = '/components/app-toast/app-toast';
assert.strictEqual(config.usingComponents['app-toast'], component);
assert(JSON.parse(read(path.join(root, component + '.json'))).component);
for (const ext of ['.js', '.wxml', '.wxss']) assert(fs.existsSync(path.join(root, component + ext)));
// 行尾的百分数按整体移到下一行，过长的编号和网址仍可折行，保留正文中已有的换行。
const styles = read(path.join(root, component + '.wxss')).replace(/\/\*[\s\S]*?\*\//g, '');
const contentRules = Array.from(styles.matchAll(/\.app-feedback-content\s*\{([^}]*)\}/g), match => match[1]);
const contentStyle = Object.fromEntries(contentRules.flatMap(rule =>
  rule.split(';').filter(line => line.includes(':')).map(line => line.split(':').map(part => part.trim()))));
assert.strictEqual(contentStyle['word-break'], 'normal', '消息正文不得在行尾拆开百分数');
assert.strictEqual(contentStyle['overflow-wrap'], 'anywhere', '消息正文须允许长编号和网址折行');
assert.strictEqual(contentStyle['white-space'], 'pre-wrap', '消息正文须保留手动换行');
for (const route of pages) {
  const json = path.join(root, route + '.json');
  const local = fs.existsSync(json) && JSON.parse(read(json)).usingComponents;
  if (local && local['app-toast'] && local['app-toast'] !== component) issues.push(route + ' 覆盖了全局消息组件');
  const count = countHosts(path.join(root, route + '.wxml'));
  if (count !== 1) issues.push(route + ' 消息组件数量为 ' + count);
}
let scanned = 0;
let components = 0;
function checkDirectory(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== 'tests') checkDirectory(file);
    } else if (file.endsWith('.json') && JSON.parse(read(file)).component === true) {
      const template = file.slice(0, -5) + '.wxml';
      if (fs.existsSync(template)) {
        components++;
        if (countHosts(template, [], true)) issues.push(path.relative(root, template) + ' 内嵌组件不得重复挂载消息组件');
      }
    } else if (file.endsWith('.js') && !file.endsWith('.test.js')) {
      scanned++;
      const lines = forbidden(read(file), file === path.join(root, 'utils/appToast.js'));
      if (lines.length) issues.push(path.relative(root, file) + ' 违规调用或引用原生消息接口 ' + lines.join(', '));
    }
  }
}
checkDirectory(root);
if (issues.length) {
  console.error(issues.join('\n'));
  process.exitCode = 1;
} else {
  console.log('自定义消息检查通过，覆盖 ' + pages.length + ' 个页面、' + components + ' 个组件、' + scanned + ' 个生产脚本。');
}
