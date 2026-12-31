'use strict';

// 按入口依赖分配上传资源。原公共组件/工具仍是唯一维护源，分包副本禁止手改。
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const parserExports = {};
vm.runInNewContext(process.binding('natives')['internal/deps/acorn/acorn/dist/acorn'], { exports: parserExports, module: { exports: parserExports } });
const ROOT = path.resolve(__dirname, '..');
const RESOURCE_DIR = '/package-resources/';
const { templateReferences, styleReferences } = require('./miniprogram-static-assets');
const { walkElements } = require('./lib/wxmlElements');
const SHARED_WORKBENCH_ROOT = 'subpackages/scoring/pages/admin/';
// 仅工作台消费时，组件直接读取自身样式，不再从主包绕一次 @import。
const workspaceStyles = new Set([
  'components/contact-directory/contact-directory.wxss',
  SHARED_WORKBENCH_ROOT + 'components/hrTemplateEditor/hrTemplateEditor.wxss',
  SHARED_WORKBENCH_ROOT + 'components/hrImportIssueList/hrImportIssueList.wxss'
]);
// 只缩短下列工作台副本的局部变量。接口名、对象键及对外导出保持原样。
const workspaceScripts = new Set([
  'components/contact-directory/contact-directory.js',
  'components/calendar-conditions/calendar-conditions.js',
  'components/personnel-picker/personnelPickerModel.js',
  'utils/scoreDashboard.js', 'utils/scoringPublicationView.js',
  'utils/contactDirectoryView.js', 'utils/calendarView.js', 'utils/hrProfileDateRules.js',
  'utils/hrFieldMatching.js', 'utils/hrTemplateValidationView.js',
  SHARED_WORKBENCH_ROOT + 'components/hrTemplateEditor/hrTemplateEditor.js',
  SHARED_WORKBENCH_ROOT + 'components/hrProfileApplicability/hrProfileApplicability.js'
]);
// 仅处理已核对开发、生产两种编译结果的模板。保留其他模板的缩进，尤其是带本地 template 的组件。
const compactTemplates = new Set([
  SHARED_WORKBENCH_ROOT + 'adminWorkbenchContent.wxml',
  SHARED_WORKBENCH_ROOT + 'adminWorkbenchAudit.wxml',
  SHARED_WORKBENCH_ROOT + 'components/activityPanel/activityPanel.wxml',
  SHARED_WORKBENCH_ROOT + 'components/hrTemplateEditor/hrTemplateEditor.wxml',
  'components/objective-panel/objective-panel.wxml'
]);
// 大型组件的静态布局与已有工作台模板放在一起。脚本、组件注册及作用域仍属于实际使用的分包。
const sharedLayouts = new Set([
  'components/personnel-picker/personnel-picker',
  'components/readonly-person-table/readonly-person-table',
  'components/calendar-conditions/calendar-conditions',
  'components/audit-verification-result/audit-verification-result',
  'components/audit-verification-matches/audit-verification-matches',
  'components/assignment-nature-editor/assignment-nature-editor',
  'components/approval-conditions/approval-conditions',
  'components/contact-directory/contact-directory',
  'components/field-note/field-note',
  'components/list-filter-row/list-filter-row',
  'components/scoring-activity-select/scoring-activity-select',
  'components/objective-panel/objective-panel',
  ...['activityPanel', 'hrTemplateEditor', 'identityManager', 'scoreRecordDetailDialog',
    'unknownRatioSummary', 'unknownRatioRuleEditor', 'hrProfileApplicability', 'hrPermanentDeletionDialog',
    'auditConditionChips', 'publicationRuleDetails', 'dictionaryLoadFailure', 'dictionaryUsageDialog',
    'hrDirectoryControls', 'hrImportIssueList', 'objectiveResult']
    .map(name => SHARED_WORKBENCH_ROOT + 'components/' + name + '/' + name)
]);
const slash = value => value.replace(/\\/g, '/');
function walk(directory) {
  if (!fs.existsSync(directory)) return [];
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => entry.isDirectory()
    ? walk(path.join(directory, entry.name)) : [path.join(directory, entry.name)]);
}
function requires(source) {
  const result = [];
  function visit(node) {
    if (!node || typeof node !== 'object') return;
    if (node.type === 'CallExpression' && node.callee.type === 'Identifier' && node.callee.name === 'require') {
      const arg = node.arguments[0];
      if (!arg || arg.type !== 'Literal' || typeof arg.value !== 'string') throw new Error('不能静态确定 require 目标');
      result.push({ value: arg.value, start: arg.start, end: arg.end });
    }
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) value.forEach(visit);
      else if (value && typeof value === 'object') visit(value);
    }
  }
  visit(parserExports.parse(source, { ecmaVersion: 'latest', sourceType: 'script' }));
  return result;
}
function canonical(file) {
  const index = file.indexOf(RESOURCE_DIR);
  return index < 0 ? file : file.slice(index + RESOURCE_DIR.length);
}
function ignored(file, rules) {
  return rules.some(rule => rule.type === 'folder' ? file === rule.value || file.startsWith(rule.value + '/')
    : rule.type === 'file' && file === rule.value);
}
function graph(root, packaged = false) {
  const mini = path.join(root, 'miniprogram');
  const app = JSON.parse(fs.readFileSync(path.join(mini, 'app.json'), 'utf8'));
  const config = JSON.parse(fs.readFileSync(path.join(root, 'project.config.json'), 'utf8'));
  const rules = (config.packOptions || {}).ignore || [];
  const packages = (app.subPackages || app.subpackages || []).map(item => item.root.replace(/\/$/, ''));
  const owner = file => packages.find(pkg => file.startsWith(pkg + '/')) || 'main';
  const original = file => packaged ? file : canonical(file);
  const files = walk(mini).map(file => slash(path.relative(mini, file))).filter(file => file.endsWith('.js')
    && (packaged ? !ignored(file, rules) : !file.includes(RESOURCE_DIR) && !file.includes('/tests/') && !file.endsWith('.test.js')));
  const edges = new Map();
  const owners = new Map();
  function resolve(from, request) {
    const base = request.startsWith('/') ? request.slice(1) : slash(path.posix.normalize(path.posix.join(path.posix.dirname(from), request)));
    if (base.startsWith('../')) throw new Error('资源引用越界：' + from + ' -> ' + request);
    const target = [base, base + '.js', base + '.json', base + '/index.js'].map(original)
      .find(file => fs.existsSync(path.join(mini, file)) && fs.statSync(path.join(mini, file)).isFile());
    if (!target) throw new Error('资源不存在：' + from + ' -> ' + request);
    if (packaged && ignored(target, rules)) throw new Error('运行依赖被排除：' + from + ' -> ' + target);
    return target;
  }
  for (const file of files) {
    edges.set(file, requires(fs.readFileSync(path.join(mini, file), 'utf8')).filter(ref => ref.value.startsWith('.') || ref.value.startsWith('/'))
      .map(ref => resolve(file, ref.value)));
  }
  function trace(file, pkg) {
    file = original(file);
    if (!fs.existsSync(path.join(mini, file))) throw new Error('入口不存在：' + file);
    if (packaged && ignored(file, rules)) throw new Error('入口被排除：' + file);
    const set = owners.get(file) || new Set();
    if (set.has(pkg)) return;
    set.add(pkg); owners.set(file, set);
    if (!edges.has(file) && ['.wxml', '.wxss', '.wxs'].includes(path.posix.extname(file))) {
      const source = fs.readFileSync(path.join(mini, file), 'utf8');
      const refs = file.endsWith('.wxml') ? templateReferences(source) : file.endsWith('.wxss') ? styleReferences(source) : requires(source);
      edges.set(file, refs.map(ref => resolve(file, ref.value)));
    }
    for (const target of edges.get(file) || []) {
      if (packaged && owner(target) !== 'main' && owner(target) !== owner(file)) throw new Error('跨分包依赖：' + file + ' -> ' + target);
      trace(target, pkg);
    }
  }
  const seen = new Set();
  function page(base, pkg) {
    base = original(base);
    const key = pkg + ':' + base;
    if (seen.has(key)) return;
    seen.add(key);
    trace(base + '.js', pkg);
    for (const ext of ['.wxml', '.wxss']) if (fs.existsSync(path.join(mini, base + ext))) trace(base + ext, pkg);
    const jsonPath = path.join(mini, base + '.json');
    if (!fs.existsSync(jsonPath)) return;
    const json = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
    for (const request of Object.values(json.usingComponents || {})) {
      if (request.startsWith('plugin://')) continue;
      const target = resolve(base + '.json', request);
      if (packaged && owner(target) !== 'main' && owner(target) !== owner(base)) throw new Error('跨分包组件：' + base + ' -> ' + target);
      page(target.replace(/\.(?:js|json)$/, ''), pkg);
    }
  }
  trace('app.js', 'main');
  app.pages.forEach(file => page(file, 'main'));
  for (const request of Object.values(app.usingComponents || {})) page(resolve('app.json', request).replace(/\.(?:js|json)$/, ''), 'main');
  for (const pkg of app.subPackages || app.subpackages || []) pkg.pages.forEach(file => page(pkg.root + '/' + file, pkg.root));
  return { mini, files, owners, owner, resolve, config };
}
function plan(root) {
  const g = graph(root);
  const mapping = new Map();
  for (const file of g.files) {
    const consumers = g.owners.get(file) || new Set();
    const sharedWorkbench = file.startsWith(SHARED_WORKBENCH_ROOT) && consumers.has('subpackages/workspace');
    if (!sharedWorkbench && (g.owner(file) !== 'main' || consumers.has('main'))) continue;
    mapping.set(file, [...consumers].sort());
    if ((file.startsWith('components/') || sharedWorkbench) && file.endsWith('.js')) {
      const base = file.slice(0, -3);
      for (const ext of ['.json', '.wxml', '.wxss']) if (fs.existsSync(path.join(g.mini, base + ext))) mapping.set(base + ext, [...consumers].sort());
    }
  }
  // 工作台唯一源保留在评分分包；只复制它实际被工作区引用的静态资产，不开放任意跨分包依赖。
  for (const [file, consumers] of g.owners) {
    if (file.startsWith(SHARED_WORKBENCH_ROOT) && consumers.has('subpackages/workspace')
      && ['.wxml', '.wxss', '.wxs'].includes(path.posix.extname(file))) mapping.set(file, [...consumers].sort());
  }
  return { ...g, mapping };
}
function targetFor(file, pkg, mapping) {
  if (!mapping.has(file)) return file;
  if (!mapping.get(file).includes(pkg)) throw new Error('资源归属缺失：' + pkg + ' -> ' + file);
  // 管理页与评分进度页共同导入这份样式。跨分包只保留一份，组件自身的 WXSS 仍随组件走。
  if (file === SHARED_WORKBENCH_ROOT + 'adminWorkbenchStyles.wxss' && mapping.get(file).length > 1) {
    return 'subpackages/main/styles' + RESOURCE_DIR + file;
  }
  // include 片段单独解析 WXS。共用的等第脚本与模板同目录，两个宿主也引用这一份。
  if (file === SHARED_WORKBENCH_ROOT + 'adminWorkbenchContent.wxml'
    || file === SHARED_WORKBENCH_ROOT + 'adminWorkbenchAudit.wxml'
    || file === SHARED_WORKBENCH_ROOT + 'gradeBand.wxs') {
    return 'subpackages/main/templates' + RESOURCE_DIR + file;
  }
  return pkg + RESOURCE_DIR + file;
}
function rewrite(source, from, output, pkg, state) {
  if (from.endsWith('.wxml') || from.endsWith('.wxss')) {
    const refs = from.endsWith('.wxml') ? templateReferences(source) : styleReferences(source);
    for (const ref of refs.reverse()) {
      const file = state.resolve(from, ref.value);
      const target = pkg ? targetFor(file, pkg, state.mapping) : file;
      let relative = path.posix.relative(path.posix.dirname(output), target);
      if (!relative.startsWith('.')) relative = './' + relative;
      source = source.slice(0, ref.start) + relative + source.slice(ref.end);
    }
  } else if (from.endsWith('.js')) {
    const replacements = requires(source).filter(ref => ref.value.startsWith('.') || ref.value.startsWith('/')).map(ref => {
      const file = state.resolve(from, ref.value);
      const target = pkg ? targetFor(file, pkg, state.mapping) : file;
      let relative = path.posix.relative(path.posix.dirname(output), target);
      if (!relative.startsWith('.')) relative = './' + relative;
      if (!path.posix.extname(ref.value)) relative = relative.replace(/\.js$/, '');
      return { ...ref, replacement: "'" + relative + "'" };
    });
    for (const ref of replacements.reverse()) source = source.slice(0, ref.start) + ref.replacement + source.slice(ref.end);
  } else if (from.endsWith('.json')) {
    const json = JSON.parse(source);
    let changed = false;
    for (const [name, request] of Object.entries(json.usingComponents || {})) {
      if (request.startsWith('plugin://')) continue;
      const file = state.resolve(from, request);
      const target = (pkg ? targetFor(file, pkg, state.mapping) : file).replace(/\.(?:js|json)$/, '');
      const replacement = '/' + target;
      if (request !== replacement) { json.usingComponents[name] = replacement; changed = true; }
    }
    if (changed) source = JSON.stringify(json, null, 2) + '\n';
  }
  return source;
}
// 只压缩生成的脚本。保留字面量、行号、指令与版权声明，按词法边界处理。
function compactScript(source) {
  const options = { ecmaVersion: 'latest' };
  let result = '';
  let end = 0;
  function append(start, next) {
    const gap = source.slice(end, start);
    if (gap.includes('\n')) result += gap.replace(/[ \t]/g, '');
    else if (gap && result && next > start) {
      const left = result.slice(-1);
      const right = source[start];
      const word = char => /[\w$\u0080-\uFFFF\\]/.test(char);
      if ((word(left) && word(right)) || (/\d/.test(left) && right === '.')
        || (/[+\-/*<>=!&|?%^.]/.test(left) && /[+\-/*<>=!&|?%^.]/.test(right))) result += ' ';
    }
    result += source.slice(start, next);
    end = next;
  }
  const before = parserExports.parse(source, {
    ...options, onToken: token => append(token.start, token.end),
    onComment(block, text, start, next) {
      // 仅略去独占一行的普通说明。行末注释、块注释和带指令的注释原样保留。
      const lineStart = source.lastIndexOf('\n', start - 1) + 1;
      const note = !block && source.startsWith('// ', start) && !source.slice(lineStart, start).trim()
        && !/[@#!©]|copyright|licen[cs]e|spdx|eslint|prettier|保留所有权利|版权|许可/i.test(text);
      if (!note) return append(start, next);
      append(start, start);
      end = next;
    }
  });
  // 解析前后必须是同一棵语法树；有歧义时拒绝生成。
  const withoutOffset = (key, value) => key === 'start' || key === 'end' ? undefined
    : typeof value === 'bigint' ? String(value) : value;
  if (JSON.stringify(before, withoutOffset) !== JSON.stringify(parserExports.parse(result, options), withoutOffset)) {
    throw new Error('分包脚本压缩改变了代码含义');
  }
  return result;
}
// 只处理工作台生成副本中的局部绑定。每个原名一一对应一个全文件未使用的新名字。
// 不能确认作用域、使用属性简写、依赖函数名或动态查找变量的代码保留原名。
function shortenLocals(source) {
  const parse = text => parserExports.parse(text, { ecmaVersion: 'latest' });
  const tree = parse(source);
  // 消息检查同时按固定变量名和实际导入路径验证自定义弹窗。
  const used = new Set(), keep = new Set(['appToast']), positions = new Map();
  let dynamic = false;
  function visit(node, parent, locals) {
    if (!node || typeof node.type !== 'string') return;
    if (node.type === 'WithStatement' || node.type === 'CallExpression' && node.callee.name === 'eval') dynamic = true;
    if (node.type === 'BlockStatement' || node.type === 'Program') {
      locals = new Set(locals);
      for (const line of node.body) {
        if (line.type !== 'VariableDeclaration' || line.kind === 'var') continue;
        for (const item of line.declarations) if (item.id.type === 'Identifier') locals.add(item.id.name);
      }
    } else if (node.params) {
      locals = new Set(locals);
      for (const param of node.params) if (param.type === 'Identifier') locals.add(param.name);
    }
    if (node.type === 'Property' && node.shorthand) keep.add(node.key.name);
    if (node.type === 'Identifier') {
      const name = node.name;
      used.add(name);
      if (!parent.computed && (parent.key === node || parent.property === node) || parent.label === node) return;
      if (!locals.has(name) || name.length < 4 || name === 'arguments'
        || parent.id === node && (parent.type !== 'VariableDeclarator' || /Function|Class/.test(parent.init?.type))
        || parent.left === node && /Function|Class/.test(parent.right?.type)) keep.add(name);
      if (!positions.has(name)) positions.set(name, []);
      positions.get(name).push(node);
      return;
    }
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) value.forEach(child => visit(child, node, locals));
      else if (value && typeof value === 'object') visit(value, node, locals);
    }
  }
  visit(tree, null, new Set());
  if (dynamic) return source;
  const edits = [];
  // 单字母优先分给出现次数最多的局部变量。同次数保留源码顺序，耗尽后沿用原来的 _0、_1 等别名。
  const letters = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const bindings = [...positions].filter(([name, refs]) => !keep.has(name) && refs.length >= 2);
  bindings.sort((a, b) => b[1].length - a[1].length);
  let index = 0;
  for (const [name, refs] of bindings) {
    let alias;
    do {
      alias = letters[index] || '_' + (index - letters.length).toString(36);
      index++;
    } while (used.has(alias));
    for (const ref of refs) edits.push({ start: ref.start, end: ref.end, alias, name });
  }
  if (!edits.length) return source;
  const chunks = [], restore = new Map();
  let end = 0;
  for (const { start, end: next, alias, name } of edits.sort((a, b) => a.start - b.start)) {
    chunks.push(source.slice(end, start), alias);
    restore.set(alias, name);
    end = next;
  }
  const result = chunks.join('') + source.slice(end);
  function serialize(ast, original) {
    return JSON.stringify(ast, function (key, value) {
      if (key === 'start' || key === 'end') return;
      if (!original && this.type === 'Identifier' && key === 'name' && restore.has(value)) return restore.get(value);
      return typeof value === 'bigint' ? String(value) : value;
    });
  }
  if (serialize(tree, true) !== serialize(parse(result), false)) throw new Error('工作台副本局部变量还原后与源文件不一致');
  return result;
}
// 逐字符定位开始标签，向前仅跨过独占一行的布局结束标签。
function compactWorkbenchTemplate(source) {
  const parts = [];
  let cursor = 0;
  let previousEnd = -1;
  walkElements(source, ({ start, end }, stack) => {
    const previous = previousEnd;
    previousEnd = end;
    if (stack.some(node => ['text', 'textarea', 'rich-text', 'pre'].includes(node.name))) return;
    // 只处理两个相邻标签间的行首空白，保留换行及所有文本、属性、插值、注释和 WXS。
    const lines = [];
    let at = start;
    while (at > 0) {
      let line = at;
      while (source[line - 1] === ' ' || source[line - 1] === '\t') line--;
      if (source[line - 1] !== '\n' || source[line - 2] !== '>') break;
      const boundary = line - 1;
      let closing = '';
      if (boundary !== previous) {
        let pos = boundary - 2;
        while (pos > previous && source[pos] !== '<' && source[pos] !== '\n' && source[pos] !== '>') pos--;
        if (!source.startsWith('</', pos)) break;
        closing = source.slice(pos, boundary);
      }
      if (line < at) lines.push([line, at]);
      if (closing !== '</view>' && closing !== '</block>') break;
      at = boundary - closing.length;
    }
    for (const [from, to] of lines.reverse()) {
      parts.push(source.slice(cursor, from));
      cursor = to;
    }
  });
  return parts.join('') + source.slice(cursor);
}
function shareLayout(expected, source, target, content, packages, state) {
  if (!packages.includes('subpackages/workspace') || !sharedLayouts.has(source.slice(0, -5))) return false;
  if (packages.length === 1 && workspaceStyles.has(source)) return false;
  const template = source.endsWith('.wxml');
  if (!template && !source.endsWith('.wxss')) return false;
  // include 不导入 template、wxs 定义，带有本地引用的模板也留在原组件目录。
  if (template && (templateReferences(content).length || content.includes('<template') || content.includes('<wxs'))) return false;
  const shared = 'subpackages/main/' + (template ? 'templates' : 'styles') + RESOURCE_DIR + source;
  if (!template) {
    // content 的相对路径已经按分包副本改写。只移动直接引用主包公共样式的文件，分包私有依赖留在原处。
    const imports = styleReferences(content);
    for (const ref of imports) {
      const dependency = state.resolve(target, ref.value);
      if (!dependency.startsWith('subpackages/main/styles/') || !dependency.endsWith('.wxss')
        || state.owner(dependency) !== 'main' || state.mapping.has(dependency)) return false;
    }
    if (imports.length) content = rewrite(content, target, shared, null, state);
  }
  if (expected.has(shared) && expected.get(shared) !== content) throw new Error('组件布局在分包间不一致：' + source);
  expected.set(shared, content);
  const relative = path.posix.relative(path.posix.dirname(target), shared);
  expected.set(target, template ? '<include src="' + relative + '" />\n' : '@import "' + relative + '";\n');
  return true;
}
function sync(root = ROOT, write = false) {
  const state = plan(root);
  const expected = new Map();
  for (const [source, packages] of state.mapping) {
    const content = fs.readFileSync(path.join(state.mini, source), 'utf8').replace(/\r\n/g, '\n');
    for (const pkg of packages) {
      const target = targetFor(source, pkg, state.mapping);
      let rewritten = rewrite(content, source, target, pkg, state);
      if (compactTemplates.has(source)) rewritten = compactWorkbenchTemplate(rewritten);
      if (shareLayout(expected, source, target, rewritten, packages, state)) continue;
      const compact = pkg === 'subpackages/workspace' && source.endsWith('.js') && !source.startsWith('locales/');
      const script = compact ? compactScript(rewritten) : rewritten;
      const shorten = compact && (source.startsWith(SHARED_WORKBENCH_ROOT + 'modules/') || workspaceScripts.has(source));
      expected.set(target, shorten ? shortenLocals(script) : script);
    }
  }
  const generated = walk(state.mini).map(file => slash(path.relative(state.mini, file))).filter(file => file.includes(RESOURCE_DIR));
  for (const stale of generated.filter(file => !expected.has(file))) {
    if (!write) throw new Error('多余分包资源：' + stale);
    fs.unlinkSync(path.join(state.mini, stale));
  }
  for (const [file, content] of expected) {
    const full = path.join(state.mini, file);
    if (write) { fs.mkdirSync(path.dirname(full), { recursive: true }); fs.writeFileSync(full, content); }
    else if (!fs.existsSync(full) || fs.readFileSync(full, 'utf8').replace(/\r\n/g, '\n') !== content) throw new Error('分包副本不同步：' + file);
  }
  // 只重定位依赖引用：JS字符串节点、JSON组件路径以及逐字符解析的模板/样式静态路径，不改业务标签。
  for (const file of walk(state.mini).map(item => slash(path.relative(state.mini, item)))) {
    if (file.includes(RESOURCE_DIR) || (state.mapping.has(file) && !file.startsWith(SHARED_WORKBENCH_ROOT)) || !['.js', '.json', '.wxml', '.wxss'].includes(path.posix.extname(file))
      || file.includes('/tests/') || file.endsWith('.test.js')) continue;
    const full = path.join(state.mini, file);
    const source = fs.readFileSync(full, 'utf8').replace(/\r\n/g, '\n');
    const owner = state.owner(file);
    const consumers = state.mapping.get(file);
    // 排除上传的工作台母版可以继续引用各自的真实源文件。
    const content = rewrite(source, file, file, consumers && !consumers.includes(owner) ? null : owner, state);
    if (source !== content) {
      if (!write) throw new Error('入口仍引用主包专用源：' + file);
      fs.writeFileSync(full, content);
    }
  }
  const manifestPath = path.join(root, 'scripts/miniprogram-package-sources.json');
  const previous = fs.existsSync(manifestPath) ? JSON.parse(fs.readFileSync(manifestPath, 'utf8')) : [];
  const sources = [...state.mapping.keys()].sort();
  const ignore = state.config.packOptions.ignore.filter(rule => !(rule.type === 'file' && previous.includes(rule.value)));
  sources.filter(file => !ignored(file, ignore)).forEach(value => ignore.push({ type: 'file', value }));
  if (JSON.stringify(ignore) !== JSON.stringify(state.config.packOptions.ignore) || JSON.stringify(previous) !== JSON.stringify(sources)) {
    if (!write) throw new Error('资源上传清单不同步，请运行 sync-shared-modules.js --write');
    state.config.packOptions.ignore = ignore;
    fs.writeFileSync(path.join(root, 'project.config.json'), JSON.stringify(state.config, null, 2) + '\n');
    fs.writeFileSync(manifestPath, JSON.stringify(sources, null, 2) + '\n');
  }
  const packed = graph(root, true);
  const unused = packed.files.filter(file => !(packed.owners.get(file) || new Set()).size
    || (packed.owner(file) === 'main' && !packed.owners.get(file).has('main')));
  if (unused.length) throw new Error('上传包含入口未使用的 JS：' + unused.join(', '));
  return { excludedSources: state.mapping.size, generatedResources: expected.size, packagedJs: packed.files.length, unusedJs: unused.length };
}
if (require.main === module) console.log(JSON.stringify(sync(ROOT, process.argv.includes('--write'))));
module.exports = { graph, plan, sync, requires, canonical, ignored, compactWorkbenchTemplate };
