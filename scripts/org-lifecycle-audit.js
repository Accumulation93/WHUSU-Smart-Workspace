'use strict';

const fs = require('fs');
const path = require('path');
const { behaviorLifecycle, hasRegisteredLifecycle } = require('./lib/registeredPageBehavior');
const packageResources = require('./miniprogram-package-resources');
packageResources.sync();

const root = path.resolve(__dirname, '..');
const miniRoot = path.join(root, 'miniprogram');
const appConfig = JSON.parse(fs.readFileSync(path.join(miniRoot, 'app.json'), 'utf8'));
const pages = (appConfig.pages || []).concat(...(appConfig.subPackages || []).map((pkg) => (
  (pkg.pages || []).map((page) => pkg.root + '/' + page)
)));
const lifecycleExempt = new Set([
  'subpackages/main/pages/login/login',
  'subpackages/org/pages/switch/switch',
  'subpackages/venue/pages/venueBookings/venueBookings',
  'subpackages/scoring/pages/admin/admin'
]);
const calendarRedirects = new Set(['calendarEdit', 'calendarDetail', 'calendarRules', 'calendarSystem']
  .map(name => 'subpackages/workspace/pages/' + name + '/' + name));

function isCalendarRedirect(source) {
  // 仅剥离已登记的埋点声明，其他模块导入、额外网络行为仍按原规则检查。
  source = source.replace("behaviors: [require('../../../../utils/operationEvents').use('!')],", '');
  const allowedImports = new Set(['../../../../locales/zh-CN/calendar', '../../../../locales/zh-CN/common', '../../../../utils/navigationBarMetrics']);
  const imports = Array.from(source.matchAll(/require\(['"]([^'"]+)['"]\)/g), match => match[1]);
  const wxCalls = source.match(/\bwx\s*\.\s*\w+/g) || [];
  return imports.length === 3 && imports.every(name => allowedImports.has(name))
    && (source.match(/\brequire\s*\(/g) || []).length === imports.length
    && wxCalls.length === 1 && wxCalls[0] === 'wx.redirectTo'
    && source.includes("this._target = '/subpackages/workspace/pages/calendar/calendar?' + query.join('&')")
    && source.includes('wx.redirectTo({ url: this._target, fail:')
    && !/\b(?:callFunction|request|downloadFile|uploadFile|getApp|setInterval)\s*\(/.test(source);
}
const rawNetworkExempt = new Set([
  // 鸿蒙旧版运行时的微信登录必须使用最小原生回调链，避免通用请求层的
  // Promise、会话恢复和响应副作用阻塞登录页。该例外只允许认证入口使用。
  'subpackages/main/pages/login/login.js'
]);
const issues = [];
const delegatedLifecycle = new Map([
  ['subpackages/org/pages/assignmentNatures/assignmentNatures', {
    tag: 'assignment-nature-editor', source: 'subpackages/org/package-resources/components/assignment-nature-editor/assignment-nature-editor', eventDriven: true
  }],
  ['subpackages/venue/pages/pendingVenueApprovals/pendingVenueApprovals', {
    tag: 'pending-approvals', source: 'subpackages/venue/components/pendingApprovals/pendingApprovals'
  }]
]);

function hasEventDrivenLifecycle(source) {
  const binding = source.match(/(?:const|let)\s+(\w+)\s*=\s*require\(['"][^'"\n]*orgSession['"]\)/);
  if (!binding || !new RegExp('\\b' + binding[1] + '\\.isRequestCurrent\\(this,').test(source)
    || !new RegExp('\\b' + binding[1] + '\\.invalidateRequests\\(this\\)').test(source)) return false;
  if (!/pageLifetimes\s*:\s*\{\s*hide\(\)\s*\{\s*this\.stop\(\);\s*\}\s*,\s*show\(\)\s*\{\s*if\s*\(!this\._visible\)\s*this\.activate\(\)/.test(source)
    || !/detached\(\)\s*\{\s*this\.stop\(\)/.test(source)
    || !/attached\(\)\s*\{\s*this\.activate\(\)/.test(source)
    || !/this\._changed\s*=\s*\(\)\s*=>\s*\{\s*this\.stop\(\);\s*this\.activate\(\);/.test(source)) return false;
  const events = source.match(/(?:const|let)\s+(\w+)\s*=\s*require\(['"][^'"\n]*eventBus['"]\)/);
  return !!events && ['org:changed', 'auth:contextChanged', 'auth:selectionChanged'].every(event =>
    ['on', 'off'].every(method => source.includes(events[1] + '.' + method + "('" + event + "', this._changed)")));
}

function add(rule, file, message) {
  issues.push({ rule, file: file.replace(/\\/g, '/'), message });
}

for (const page of pages) {
  const relativeFile = page + '.js';
  const source = fs.readFileSync(path.join(miniRoot, relativeFile), 'utf8');
  if (calendarRedirects.has(page)) {
    if (!isCalendarRedirect(source)) add('invalid-calendar-redirect', relativeFile, '旧日程入口只能跳转到受组织生命周期保护的日程主页面，不得发业务请求');
    continue;
  }
  if (!lifecycleExempt.has(page)) {
    let lifecycleSource = source;
    const behavior = behaviorLifecycle.get(page);
    if (behavior) {
      if (!hasRegisteredLifecycle(page, source, behavior)) {
        add('invalid-behavior-lifecycle', relativeFile, '生命周期必须由实际注册的Behavior提供');
      } else {
        lifecycleSource = fs.readFileSync(path.join(miniRoot, behavior.source + '.js'), 'utf8');
        for (const event of ['Show', 'Hide', 'Unload']) {
          if (!new RegExp('on' + event + '\\(\\)\\s*\\{\\s*this\\.' + behavior.prefix + event + '\\(\\)').test(source)
            || !new RegExp('\\b' + behavior.prefix + event + '\\s*\\(').test(lifecycleSource)) {
            add('incomplete-behavior-lifecycle', relativeFile, '宿主必须完整转发生命周期到Behavior：' + event);
          }
        }
      }
    }
    const delegated = delegatedLifecycle.get(page);
    let eventDrivenLifecycle = false;
    if (delegated) {
      const config = JSON.parse(fs.readFileSync(path.join(miniRoot, page + '.json'), 'utf8'));
      const markup = fs.readFileSync(path.join(miniRoot, page + '.wxml'), 'utf8');
      const componentPath = config.usingComponents && config.usingComponents[delegated.tag];
      const resolved = componentPath && (componentPath.startsWith('/') ? componentPath.slice(1)
        : path.posix.normalize(path.posix.join(path.posix.dirname(page), componentPath)));
      if (resolved !== delegated.source || !markup.includes('<' + delegated.tag)
        || /\bcallFunction\s*\(/.test(source)) add('invalid-lifecycle-delegation', relativeFile, '请求委托须指向实际组件，页面新增请求须自行校验');
      lifecycleSource = fs.readFileSync(path.join(miniRoot, delegated.source + '.js'), 'utf8');
      eventDrivenLifecycle = delegated.eventDriven === true && hasEventDrivenLifecycle(lifecycleSource);
      if (delegated.eventDriven && !eventDrivenLifecycle) add('incomplete-event-component-lifecycle', delegated.source + '.js', '事件驱动组件须完整失效请求、清理订阅并响应隐藏和重新显示');
      if (!delegated.eventDriven && (!/pageLifetimes\s*:\s*\{[\s\S]*?\bhide\s*\(/.test(lifecycleSource)
        || !/\bdetached\s*\(/.test(lifecycleSource) || !/orgSession\.isRequestCurrent\(this,/.test(lifecycleSource))) {
        add('incomplete-component-lifecycle', delegated.source + '.js', '组件须处理页面隐藏、卸载与迟到响应');
      }
    }
    const sessionBinding = lifecycleSource.match(/(?:const|let)\s+(\w+)\s*=\s*require\(['"][^'"\n]*orgSession['"]\)/);
    if (!sessionBinding) add('missing-org-session', relativeFile, '页面未接入组织快照工具');
    if (!/\bonShow\s*[:(]/.test(source)) add('missing-on-show', relativeFile, '页面缺少 onShow 生命周期');
    if (!eventDrivenLifecycle && (!sessionBinding || !new RegExp('\\b' + sessionBinding[1] + '\\.consume\\(this\\)').test(lifecycleSource))) add('missing-consume', relativeFile, 'onShow 未消费组织版本');
    if (!sessionBinding || !new RegExp('\\b' + sessionBinding[1] + '\\.invalidateRequests\\(this\\)').test(lifecycleSource)) add('missing-invalidate', relativeFile, '组织变化未使旧请求失效');
  }
}

function walk(dir, extension, output = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, extension, output);
    else if (entry.name.endsWith(extension)) output.push(full);
  }
  return output;
}

for (const file of walk(miniRoot, '.js')) {
  const relativeFile = path.relative(miniRoot, file).replace(/\\/g, '/');
  if (['utils/api.js', 'utils/filePreview.js'].includes(packageResources.canonical(relativeFile))) continue;
  const source = fs.readFileSync(file, 'utf8');
  if (/wx\.(?:request|downloadFile|uploadFile)\s*\(/.test(source) && !rawNetworkExempt.has(relativeFile)) {
    add('raw-network-call', relativeFile, '页面绕过统一请求客户端');
  }
  if (rawNetworkExempt.has(relativeFile)) {
    const directRequests = source.match(/wx\.request\s*\(/g) || [];
    if (directRequests.length !== 1 || !source.includes("API_BASE + '/auth/wechat/session'")) {
      add('invalid-raw-network-exemption', relativeFile, '登录页原生请求例外只能用于微信会话接口');
    }
  }
  if (relativeFile !== 'utils/orgSession.js'
      && /(?:setStorageSync|removeStorageSync)\(\s*['"](?:activeOrgId|activeRole|token)['"]/.test(source)) {
    add('direct-context-write', relativeFile, '组织、角色或令牌必须通过 orgSession 原子提交');
  }
}

function hasVisibleInternalIdentifier(source) {
  return />\s*{{[^}]*\b(?:openid|hrId|fileId|adminId)\b[^}]*}}\s*</i.test(source)
    || /(?:文件ID|\bOpenID\b|数据库编号|随机编号)/i.test(source);
}

if (process.argv.includes('--self-test')) {
  const assert = require('node:assert/strict');
  const redirect = fs.readFileSync(path.join(miniRoot, 'subpackages/workspace/pages/calendarEdit/calendarEdit.js'), 'utf8');
  assert.equal(isCalendarRedirect(redirect), true);
  assert.equal(isCalendarRedirect(redirect + "\nrequire('../../../../utils/operationEvents');"), false);
  assert.equal(isCalendarRedirect(redirect + "\nrequire('../../../../utils/api');"), false);
  assert.equal(isCalendarRedirect(redirect + '\nwx.request({});'), false);
  assert.equal(isCalendarRedirect(redirect.replace('wx.redirectTo', 'wx.navigateTo')), false);
  assert.equal(isCalendarRedirect(redirect.replace('/pages/calendar/calendar?', '/pages/calendarEdit/calendarEdit?')), false);
  for (const [page, behavior] of behaviorLifecycle) {
    const source = fs.readFileSync(path.join(miniRoot, page + '.js'), 'utf8');
    const check = input => hasRegisteredLifecycle(page, input, behavior);
    const binding = behavior.binding;
    const specifier = path.posix.relative(path.posix.dirname(page), behavior.source);
    const statement = 'const ' + binding + ' = require(\'' + (specifier.startsWith('.') ? '' : './') + specifier + '\');\n';
    const host = entries => statement + 'Page({ behaviors: [' + entries + '] });';
    const events = "require('../../../../utils/operationEvents').use('onLoad')";
    assert.equal(check(source), true, page);
    assert.equal(check(host(binding)), true);
    assert.equal(check(host(events + ', ' + binding)), true);
    assert.equal(check(host(binding + ', ' + events)), true);
    assert.equal(check(host(events)), false);
    assert.equal(check(host(binding).slice(statement.length)), false);
    assert.equal(check(statement + 'Page({});'), false);
    assert.equal(check(host('otherBehavior') + ' // behaviors: [' + binding + ']'), false);
    assert.equal(check(host(binding).replace(specifier, 'wrongModule')), false);
    assert.equal(check(host(binding + ', ' + binding)), false);
    assert.equal(check(host(binding + ', ' + events.replace('operationEvents', 'other'))), false);
    assert.equal(check(host(binding + ', ' + events.replace("'onLoad'", 'dynamicSelection'))), false);
    assert.equal(check(statement + 'Page({ data: { behaviors: [' + binding + '] } });'), false);
    assert.equal(check(statement + 'Page({ behaviors: [' + binding + '], behaviors: [] });'), false);
  }
  const component = fs.readFileSync(path.join(miniRoot, 'components/assignment-nature-editor/assignment-nature-editor.js'), 'utf8');
  assert.equal(hasEventDrivenLifecycle(component), true);
  for (const fragment of ['session.invalidateRequests(this)', 'session.isRequestCurrent(this,', "eventBus.on('auth:selectionChanged', this._changed)", "eventBus.off('org:changed', this._changed)", 'hide() { this.stop(); }', 'detached() { this.stop(); }']) {
    assert.equal(hasEventDrivenLifecycle(component.replace(fragment, '')), false, fragment);
  }
  assert.equal(hasVisibleInternalIdentifier('<button bindtap="openIdentitySettings">{{ui.identitySettingsEntry}}</button>'), false);
  assert.equal(hasVisibleInternalIdentifier('<text>{{person.openid}}</text>'), true);
  assert.equal(hasVisibleInternalIdentifier('<text>OpenID</text>'), true);
  assert.equal(hasVisibleInternalIdentifier('<text>文件ID</text>'), true);
}

for (const file of walk(miniRoot, '.wxml')) {
  const relativeFile = path.relative(miniRoot, file).replace(/\\/g, '/');
  const source = fs.readFileSync(file, 'utf8');
  if (hasVisibleInternalIdentifier(source)) {
    add('visible-internal-id', relativeFile, '可见文本疑似暴露内部技术标识');
  }
}

const apiSource = fs.readFileSync(path.join(miniRoot, 'utils/api.js'), 'utf8');
for (const header of ['Authorization', 'X-Active-Org', 'X-Role', 'X-Client-Version', 'X-Request-Id']) {
  if (!apiSource.includes(header)) add('missing-request-header', 'utils/api.js', '缺少统一请求头 ' + header);
}
if (!apiSource.includes('request_cancelled')) add('missing-cancellation', 'utils/api.js', '缺少明确的过期请求取消语义');

const orgSessionSource = fs.readFileSync(path.join(miniRoot, 'utils/orgSession.js'), 'utf8');
for (const field of ['orgId', 'role', 'token', 'version']) {
  if (!new RegExp('\\b' + field + '\\s*:').test(orgSessionSource)) {
    add('incomplete-context-snapshot', 'utils/orgSession.js', '组织快照缺少 ' + field);
  }
}
if (!/function commitContext\s*\(/.test(orgSessionSource)) {
  add('missing-context-commit', 'utils/orgSession.js', '缺少统一上下文原子提交入口');
}

console.log('组织生命周期审计：' + pages.length + ' 个注册页面，问题 ' + issues.length + ' 个');
if (issues.length) console.table(issues);
if (process.argv.includes('--strict') && issues.length) process.exitCode = 1;
