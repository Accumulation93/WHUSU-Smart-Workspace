'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { sync, graph, requires, ignored, compactWorkbenchTemplate } = require('../../scripts/miniprogram-package-resources');
const { styleReferences } = require('../../scripts/miniprogram-static-assets');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'whusu-package-resources-'));
function put(file, value) {
  const full = path.join(root, file);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, typeof value === 'string' ? value : JSON.stringify(value));
}
function read(file) { return fs.readFileSync(path.join(root, file), 'utf8'); }
try {
  put('scripts/.fixture', '');
  put('project.config.json', { packOptions: { ignore: [{ type: 'folder', value: 'tests' }], include: [] } });
  put('miniprogram/app.json', { pages: ['home'], subPackages: [{ root: 'subpackages/a', pages: ['page'] }, { root: 'subpackages/b', pages: ['page'] }] });
  put('miniprogram/app.js', "require('./utils/session');");
  put('miniprogram/home.js', 'Page({});');
  put('miniprogram/utils/session.js', 'module.exports = {};');
  put('miniprogram/utils/report.js', "const session = require('./session'); const copy = require('../locales/zh-CN/report'); module.exports = {session, copy};");
  put('miniprogram/locales/zh-CN/report.js', "module.exports = { title: '报告' };");
  put('miniprogram/locales/zh-CN/unused.js', "module.exports = { title: '旧文案' };");
  put('miniprogram/components/chooser/chooser.js', "require('../../utils/report'); Component({});");
  put('miniprogram/components/chooser/chooser.json', { component: true });
  put('miniprogram/components/chooser/chooser.wxml', '<view>fixture</view>');
  put('miniprogram/components/chooser/chooser.wxss', '.fixture {display:block;}');
  for (const pkg of ['a', 'b']) {
    put('miniprogram/subpackages/' + pkg + '/page.js', "require('../../utils/report'); Page({});");
    put('miniprogram/subpackages/' + pkg + '/page.json', { usingComponents: { chooser: '/components/chooser/chooser' } });
  }
  put('miniprogram/tests/ignored.js', "require('nonexistent');");
  assert.equal(requires("// require('./fake')\nconst text = \"require('./fake')\"; require('./real');").length, 1);
  assert.throws(() => requires('require(variable);'), /静态/);
  assert.equal(sync(root, true).unusedJs, 0);
  assert.equal(sync(root).unusedJs, 0);
  const packed = graph(root, true);
  assert.ok(!packed.files.includes('locales/zh-CN/unused.js'));
  assert.ok(!packed.files.includes('utils/report.js'));
  assert.ok(packed.files.includes('utils/session.js'));
  // 即便被多个分包使用，主包未直接或间接使用的脚本也必须留在消费它的分包。
  put('miniprogram/utils/tableFile.js', "module.exports = require('./binaryBase64');");
  put('miniprogram/utils/binaryBase64.js', 'module.exports = {};');
  const sharedFile = 'miniprogram/subpackages/a/package-resources/utils/tableFile.js';
  for (const pkg of ['a', 'b']) {
    put('miniprogram/subpackages/' + pkg + '/page.js', "require('../../utils/report'); require('../../utils/tableFile'); Page({});");
  }
  sync(root, true);
  const combined = graph(root, true);
  for (const name of ['tableFile', 'binaryBase64']) {
    assert(!combined.files.includes('utils/' + name + '.js'));
    for (const pkg of ['subpackages/a', 'subpackages/b']) {
      const file = pkg + '/package-resources/utils/' + name + '.js';
      assert.deepEqual([...combined.owners.get(file)], [pkg]);
    }
  }
  put('miniprogram/subpackages/b/page.js', "require('../../utils/report'); Page({});");
  sync(root, true);
  assert(!graph(root, true).files.includes('utils/tableFile.js'));
  assert(fs.existsSync(path.join(root, sharedFile)));
  assert(fs.existsSync(path.join(root, 'miniprogram/subpackages/a/package-resources/utils/binaryBase64.js')));
  const replica = 'miniprogram/subpackages/a/package-resources/utils/report.js';
  const original = read(replica);
  assert.match(original, /\.\.\/\.\.\/\.\.\/\.\.\/utils\/session/);
  assert.equal(read('miniprogram/subpackages/a/package-resources/locales/zh-CN/report.js'), read('miniprogram/locales/zh-CN/report.js'));
  put(replica, original + '\nmodule.exports.tampered = true;');
  assert.throws(() => sync(root), /副本不同步/);
  sync(root, true);
  // 主包开始真正使用公共资源时，撤销排除并恢复主包引用，不生成无意义 require。
  put('miniprogram/home.js', "require('./utils/report'); Page({});");
  sync(root, true);
  assert.ok(graph(root, true).files.includes('utils/report.js'));
  assert.ok(!fs.existsSync(path.join(root, replica)));
  // 共享管理工作台源也要跟随资源归属变化，不能只更新上传副本而遗留失效源码引用。
  put('miniprogram/app.json', { pages: ['home'], subPackages: [
    { root: 'subpackages/a', pages: ['page'] }, { root: 'subpackages/b', pages: ['page'] },
    { root: 'subpackages/scoring', pages: ['pages/admin/admin'] }, { root: 'subpackages/workspace', pages: ['page'] }
  ] });
  put('miniprogram/locales/zh-CN/workbench.js', 'module.exports = { title: "fixture" };');
  put('miniprogram/subpackages/scoring/pages/admin/adminWorkbenchBehavior.js', "module.exports = require('../../../../locales/zh-CN/workbench');");
  put('miniprogram/subpackages/scoring/pages/admin/admin.js', "require('./adminWorkbenchBehavior'); Page({});");
  put('miniprogram/subpackages/workspace/page.js', "require('../scoring/pages/admin/adminWorkbenchBehavior'); Page({});");
  sync(root, true);
  assert.match(read('miniprogram/subpackages/scoring/pages/admin/adminWorkbenchBehavior.js'), /package-resources/);
  put('miniprogram/subpackages/scoring/pages/admin/admin.js', "Page({ onLoad() { wx.redirectTo({ url: '/subpackages/workspace/page' }); } });");
  sync(root, true);
  assert.doesNotMatch(read('miniprogram/subpackages/scoring/pages/admin/adminWorkbenchBehavior.js'), /package-resources/);
  const workbench = 'package-resources/subpackages/scoring/pages/admin/adminWorkbenchBehavior.js';
  assert.ok(graph(root, true).files.includes('subpackages/workspace/' + workbench));
  assert.ok(!fs.existsSync(path.join(root, 'miniprogram/subpackages/scoring', workbench)));
  put('miniprogram/home.js', "require('./utils/report'); require('./locales/zh-CN/workbench'); Page({});");
  sync(root, true);
  assert.doesNotMatch(read('miniprogram/subpackages/scoring/pages/admin/adminWorkbenchBehavior.js'), /package-resources/);
  assert.equal(sync(root).unusedJs, 0);
  const literal = '`first\n    second`';
  const comment = '/* note\n    indented */';
  const body = ['function example() {', '    ' + comment, '    return ' + literal + ';', '}'].join('\n');
  put('miniprogram/subpackages/scoring/pages/admin/adminWorkbenchBehavior.js', body);
  sync(root, true);
  assert.equal(read('miniprogram/subpackages/scoring/pages/admin/adminWorkbenchBehavior.js'), body);
  const generated = read('miniprogram/subpackages/workspace/' + workbench);
  assert.equal(generated, ['function example(){', comment, 'return' + literal + ';', '}'].join('\n'));
  const annotated = [
    '// Copyright 2026', '// @preserve', 'function note() {', '  // 开发说明',
    '  const raw = "https://test/"; // 行尾说明', '  return', '  // 保留自动分号边界', '  raw;', '}'
  ].join('\n');
  put('miniprogram/subpackages/scoring/pages/admin/adminWorkbenchBehavior.js', annotated);
  sync(root, true);
  const annotatedScript = read('miniprogram/subpackages/workspace/' + workbench);
  assert.equal(read('miniprogram/subpackages/scoring/pages/admin/adminWorkbenchBehavior.js'), annotated);
  assert.equal(annotatedScript.split('\n').length, annotated.split('\n').length);
  assert.doesNotMatch(annotatedScript, /开发说明|保留自动分号边界/);
  for (const part of ['// Copyright 2026', '// @preserve', 'https://test/', '// 行尾说明']) assert.ok(annotatedScript.includes(part));
  put('miniprogram/subpackages/scoring/pages/admin/adminWorkbenchBehavior.js',
    'function example(a, b) { const n = a + +b; return n / /a b/.test("a b") - -2; }');
  sync(root, true);
  assert.equal(read('miniprogram/subpackages/workspace/' + workbench),
    'function example(a,b){const n=a+ +b;return n/ /a b/.test("a b")- -2;}');
  const moduleSource = 'subpackages/scoring/pages/admin/modules/localNames.js';
  const runModule = text => require('node:vm').runInNewContext(text + '\nJSON.stringify(example(5))');
  const example = [
    'const _0 = 4, sharedName = 3;',
    'const appToast = { label: 5 };',
    'function example(inputValue) {',
    '  const localNumber = inputValue + _0;',
    '  const inputObject = { localNumber: 11, sharedName };',
    '  const callbackName = () => localNumber;',
    '  const { sharedName: unpackedValue } = inputObject;',
    '  const nested = inputValue => inputValue + localNumber;',
    '  return [inputObject.localNumber, inputObject["sharedName"], unpackedValue,',
    '    appToast.label, nested(4), callbackName.name, callbackName(), { [inputValue]: localNumber }];',
    '}'
  ].join('\n');
  put('miniprogram/subpackages/scoring/pages/admin/adminWorkbenchBehavior.js', "require('./modules/localNames')");
  put('miniprogram/' + moduleSource, example);
  const outputPath = 'miniprogram/subpackages/workspace/package-resources/' + moduleSource;
  sync(root, true);
  const small = read(outputPath);
  assert.equal(runModule(small), runModule(example));
  assert.ok(small.includes('appToast.label'));
  assert.ok(!small.includes('inputValue') && small.includes('localNumber:11') && small.includes('sharedName'));
  assert.equal(read('miniprogram/' + moduleSource), example);
  // 只剩一个单字母可用，声明靠后的高频变量应优先获得它。多字符别名也不能占用已有名称。
  const occupied = [...'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXY', '_0', '_1'];
  const crowded = [
    'const ' + occupied.map((name, index) => name + '=' + index).join(',') + ';',
    'function example(inputValue) {',
    '  const rarelyRead = inputValue + 2;',
    '  const frequentValue = inputValue + 3;',
    '  return [rarelyRead, frequentValue, frequentValue, frequentValue, ' + occupied.join(',') + '];',
    '}'
  ].join('\n');
  put('miniprogram/' + moduleSource, crowded);
  sync(root, true);
  const crowdedOutput = read(outputPath);
  assert.equal(runModule(crowdedOutput), runModule(crowded));
  assert.match(crowdedOutput, /const Z=\w+\+3;/);
  assert.equal(crowdedOutput.split('\n').length, crowded.split('\n').length);
  assert.equal(read('miniprogram/' + moduleSource), crowded);
  assert.equal(sync(root).unusedJs, 0);
  // 只有工作台副本缩短局部名，其他分包保留原脚本和相同的导出值。
  const viewModules = ['utils/calendarView', 'utils/scoreDashboard', 'utils/scoringPublicationView',
    'components/personnel-picker/personnelPickerModel'];
  for (const source of viewModules) put('miniprogram/' + source + '.js', example);
  for (const pkg of ['workspace', 'b']) {
    const page = 'miniprogram/subpackages/' + pkg + '/page.js';
    put(page, read(page) + viewModules.map(source => "\nrequire('../../" + source + "');").join(''));
  }
  sync(root, true);
  for (const source of viewModules) {
    const output = read('miniprogram/subpackages/workspace/package-resources/' + source + '.js');
    assert.equal(runModule(output), runModule(example));
    assert(!output.includes('inputValue') && output.includes('localNumber:11'), source);
    assert.equal(read('miniprogram/subpackages/b/package-resources/' + source + '.js'), example);
    assert.equal(read('miniprogram/' + source + '.js'), example);
  }
  // 同名标识符在其他作用域来自宿主时，整个文件保留这个名称。
  put('miniprogram/' + moduleSource, 'function example(inputValue){return inputValue} function other(){return inputValue}');
  sync(root, true);
  assert.equal(read(outputPath), 'function example(inputValue){return inputValue}function other(){return inputValue}');
  // 仅指定副本可省去布局标签间的缩进，不能碰属性、正文、脚本、注释或表达式里的标签形文本。
  const admin = 'subpackages/scoring/pages/admin/';
  const markup = [
    '<view wx:if="{{count > 0}}">',
    '    <block>',
    '      <view data-note="line >',
    '        <view>">',
    '        <text>head',
    '          <text>nested</text>',
    '        </text>',
    '      </view>',
    '    </block>',
    '    <view>value >',
    '      <text>tail</text></view>',
    '    <!-- <view>',
    '      <view/> -->',
    '    <wxs module="format">/* <view>',
    '      <view/> */</wxs>',
    '    <view>{{show ? "<view>',
    '      <view/>" : ""}}</view>',
    '\t<view bindtap="save"/>',
    '</view>'
  ];
  const raw = markup.join('\n');
  const reduced = markup.map((line, index) => [1, 2, 4, 7, 8, 9, 15, 17].includes(index) ? line.trimStart() : line).join('\n');
  const names = ['adminWorkbenchContent.wxml', 'adminWorkbenchAudit.wxml', 'unlisted.wxml'];
  put('miniprogram/subpackages/workspace/page.wxml', names.map(name =>
    '<include src="../scoring/pages/admin/' + name + '"/>').join('\n'));
  for (const name of names) put('miniprogram/' + admin + name, raw);
  sync(root, true);
  for (const name of names) {
    assert.equal(read('miniprogram/' + admin + name), raw);
    const shared = name !== 'unlisted.wxml';
    const prefix = shared ? 'subpackages/main/templates/' : 'subpackages/workspace/';
    const result = read('miniprogram/' + prefix + 'package-resources/' + admin + name);
    assert.equal(result, shared ? reduced : raw);
  }
  assert.equal(sync(root).unusedJs, 0);
  put('miniprogram/subpackages/a/page.js', "require('../b/page'); Page({});");
  assert.throws(() => sync(root, true), /跨分包/);
  console.log('资源分包：真实入口、无效引用、共享副本、单一语言源、篡改拒绝及主包归属变化通过');
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}

// 微信手动扫描按开发包检查。按实际上传清单逐包预警，正式大小仍以微信预览为准。
const project = graph(path.resolve(__dirname, '../..'), true);
// 单一消费方的样式回到组件目录。只允许 @import 的相对写法变化，校验依赖位置与其余每个字符。
for (const style of ['components/contact-directory/contact-directory.wxss',
  'subpackages/scoring/pages/admin/components/hrTemplateEditor/hrTemplateEditor.wxss',
  'subpackages/scoring/pages/admin/components/hrImportIssueList/hrImportIssueList.wxss']) {
  const target = 'subpackages/workspace/package-resources/' + style;
  assert.deepEqual([...project.owners.get(target)], ['subpackages/workspace']);
  assert(!fs.existsSync(path.join(project.mini, 'subpackages/main/styles/package-resources', style)));
  const readStyle = name => fs.readFileSync(path.join(project.mini, name), 'utf8').replaceAll('\r\n', '\n');
  const original = readStyle(style);
  const refs = styleReferences(original);
  let output = readStyle(target);
  const actual = styleReferences(output);
  assert.equal(actual.length, refs.length);
  for (let i = refs.length - 1; i >= 0; i--) {
    const ref = actual[i];
    assert.equal(project.resolve(target, ref.value), project.resolve(style, refs[i].value));
    output = output.slice(0, ref.start) + refs[i].value + output.slice(ref.end);
  }
  assert.equal(output, original);
}
// 静态布局由主包提供，脚本与组件注册留在各使用分包。带本地模板的日程组件只共享样式。
function checkSharedLayout(picker, suffix, dir, packages, compact = false) {
  const shared = 'subpackages/main/' + dir + '/package-resources/' + picker + suffix;
  const uploaded = file => fs.readFileSync(path.join(project.mini, file), 'utf8').replace(/\r\n/g, '\n');
  const original = uploaded(picker + suffix);
  assert.equal(uploaded(shared), compact ? compactWorkbenchTemplate(original) : original);
  for (const pkg of packages) {
    const base = pkg + '/package-resources/' + picker;
    const host = base + suffix;
    const link = path.posix.relative(path.posix.dirname(host), shared);
    assert.equal(uploaded(host).trim(), suffix === '.wxml' ? '<include src="' + link + '" />' : '@import "' + link + '";');
    assert(project.owners.get(shared).has(pkg));
    assert(project.owners.get(base + '.js').has(pkg));
  }
}
const workspaces = ['subpackages/workspace', 'subpackages/venue'];
for (const [suffix, dir] of [['.wxml', 'templates'], ['.wxss', 'styles']]) {
  checkSharedLayout('components/personnel-picker/personnel-picker', suffix, dir, [...workspaces, 'subpackages/org']);
  checkSharedLayout('components/audit-verification-matches/audit-verification-matches', suffix, dir, ['subpackages/workspace', 'subpackages/audit']);
  checkSharedLayout('components/assignment-nature-editor/assignment-nature-editor', suffix, dir, ['subpackages/workspace', 'subpackages/org']);
  checkSharedLayout('components/readonly-person-table/readonly-person-table', suffix, dir, [...workspaces, 'subpackages/org', 'subpackages/scoring']);
  for (const name of ['unknownRatioSummary', 'unknownRatioRuleEditor', 'hrProfileApplicability', 'hrPermanentDeletionDialog',
    'auditConditionChips', 'publicationRuleDetails']) {
    checkSharedLayout('subpackages/scoring/pages/admin/components/' + name + '/' + name, suffix, dir, ['subpackages/workspace']);
  }
}
for (const component of ['components/objective-panel/objective-panel',
  'subpackages/scoring/pages/admin/components/activityPanel/activityPanel',
  'subpackages/scoring/pages/admin/components/hrTemplateEditor/hrTemplateEditor']) {
  checkSharedLayout(component, '.wxml', 'templates', ['subpackages/workspace'], true);
}
checkSharedLayout('components/calendar-conditions/calendar-conditions', '.wxss', 'styles', workspaces);
for (const pkg of workspaces) {
  const template = path.join(project.mini, pkg, 'package-resources/components/calendar-conditions/calendar-conditions.wxml');
  assert.ok(fs.readFileSync(template, 'utf8').includes('<template name="selected-work-groups">'));
}
for (const file of project.files) {
  if (project.owner(file) === 'main') {
    assert.ok(project.owners.get(file)?.has('main'), '主包入口没有使用 ' + file);
  }
}
const sizes = new Map();
for (const name of fs.readdirSync(project.mini, { recursive: true })) {
  const file = name.split(path.sep).join('/');
  if (ignored(file, project.config.packOptions.ignore)) continue;
  const stat = fs.statSync(path.join(project.mini, file));
  if (!stat.isFile()) continue;
  const pkg = project.owner(file);
  sizes.set(pkg, (sizes.get(pkg) || 0) + stat.size);
}
for (const [pkg, bytes] of sizes) {
  assert.ok(bytes < 1.5 * 1024 * 1024, pkg + ' 开发包达到 1.5 MiB，当前字节数 ' + bytes);
}
const redirect = require('../../miniprogram/subpackages/scoring/pages/admin/admin.json');
const management = require('../../miniprogram/subpackages/workspace/pages/admin/admin.json');
for (const tag of ['scoring-object-picker', 'scoring-activity-select']) {
  assert.ok(!redirect.usingComponents?.[tag], '跳转页不应加载 ' + tag);
  assert.ok(management.usingComponents[tag], '管理页缺少 ' + tag);
}
console.log('微信开发包文件字节数', Object.fromEntries(sizes));
