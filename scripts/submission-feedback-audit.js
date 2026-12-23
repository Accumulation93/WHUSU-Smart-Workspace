'use strict';

// 与 submission-reference-audit 一样，使用 Node 自带的 Acorn，无需安装依赖。
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
if (!process.execArgv.includes('--expose-internals')) {
  const child = require('node:child_process').spawnSync(process.execPath,
    ['--expose-internals', __filename, ...process.argv.slice(2)], { stdio: 'inherit' });
  process.exit(child.status == null ? 1 : child.status);
}
const acorn = require('internal/deps/acorn/acorn/dist/acorn');
const root = path.resolve(__dirname, '../miniprogram');
const { isReadOnly } = require('../miniprogram/utils/apiContracts');
const actionName = /^_?(?:save|batchSave|submit|resubmit|confirm|delete|create|update|revoke|export|import|remove|switch|reset|approve|reject|cancelMyBooking|endMyBooking)(?:$|[A-Z_])/;
const scanner = fs.readFileSync(path.join(__dirname, 'miniprogram-page-registration-test.js'), 'utf8');
const { boundHandlers } = require('node:vm').runInNewContext(scanner.slice(scanner.indexOf('function boundHandlers('),
  scanner.indexOf('function checkHandlers(')) + '\n({ boundHandlers })');
const bindings = new Set();
const permission = /\b(?:can[A-Z]\w*|readOnly|readonly|authorizationEnforced|permissionDenied|forbidden)\b/;
const rejected = /\.(?:success|ok|status)\b/;
const request = /\b(?:callFunction|callCloud|request|uploadFile|saveAndShareFile)\s*\(/;
const visible = /(?:show|alert|toast|modal|notice|reject|throw|failure|failed|errorText|validation|\bmessage\s*:|\w+Error\s*:|queuePending|finish\(['"]fail['"])/i;

// 以下都是没有用户提交的定时读、角标计数或登录后资格检查。限定文件、方法及接口，避免忽略同一页的主动操作。
function backgroundRead(file, owner, statement) {
  if (owner === 'checkForUpdates' && /\/(?:pendingApprovals|venueBooking)\.js$/.test(file)
    && /'(?:checkPendingCount|listPendingVenueApprovals)'/.test(statement)) return true;
  if (owner === 'loadPendingCount' && file.endsWith('/venueBooking.js') && statement.includes("'listPendingVenueApprovals'")) return true;
  if (['loadAuditVerificationAccess', 'loadAuditBadgeCounts'].includes(owner) && file.endsWith('/home.js')
    && /'(?:getAuditVerificationAccess|getUnreadCounts)'/.test(statement)) return true;
  if (owner === 'retryPendingNotificationReads' && file.endsWith('/messageCenter.js') && statement.includes("'markNotificationRead'")) return true;
  if (owner === 'loadDetail' && file.endsWith('/submissionDetail.js') && statement.includes("'markSubmissionRead'")) return true;
  // 认领先尝试邀请码，失败后由常规认领请求提供最终提示。
  if (owner === 'verifyClaim' && file.endsWith('/login.js') && statement.includes("'auth/claims/redeem'")) return true;
  // 登录后绑定邀请只有可选检查允许静默，用户确认后的失败另有回调与运行时测试。
  return file.endsWith('/passwordBindingOffer.js') && statement.startsWith('{ appToast.showModal(');
}

function bareReturn(node) {
  if (!node) return false;
  if (node.type === 'BlockStatement') return node.body.length === 1 && bareReturn(node.body[0]);
  return node.type === 'ReturnStatement' && (!node.argument || node.argument.value === false);
}

function field(node, name) {
  return node?.properties?.find(prop => prop.key?.name === name || prop.key?.value === name)?.value;
}
function writeCall(node) {
  if (node.type !== 'CallExpression') return false;
  const method = node.callee.property?.name || node.callee.name;
  if (['request', 'uploadFile', 'saveAndShareFile'].includes(method)) return true;
  if (!['callFunction', 'callCloud'].includes(method)) return false;
  const [first, second] = node.arguments;
  const name = (method === 'callFunction' ? field(first, 'name') : first)?.value;
  const data = method === 'callFunction' ? field(first, 'data') : second;
  const action = field(data, 'action');
  if (!name || (action && !action.value) || (data && data.type !== 'ObjectExpression' && name.startsWith('admin/auth/'))) return true;
  return !isReadOnly(name, { action: action?.value });
}
function eachChild(node, fn) {
  for (const [key, value] of Object.entries(node)) {
    if (key === 'loc') continue;
    if (Array.isArray(value)) value.forEach(entry => { if (entry?.type) fn(entry); });
    else if (value?.type) fn(value);
  }
}

function audit(source, file = '') {
  const problems = [];
  const text = node => source.slice(node.start, node.end);
  const ast = acorn.parse(source, { ecmaVersion: 'latest', locations: true });
  const writes = new WeakSet();
  const parents = new WeakMap();
  function findWrites(node, fn) {
    if (node.type.includes('Function')) fn = node;
    if (fn && writeCall(node)) writes.add(fn);
    eachChild(node, child => {
      parents.set(child, node);
      findWrites(child, fn);
    });
  }
  findWrites(ast);
  let actions = 0;
  function visit(node, parent, owner, call, block, fn) {
    if (!node || !node.type) return;
    if (node.type.includes('Function')) {
      fn = node;
      const name = node.id?.name || parent.key?.name || parent.id?.name || '';
      if (actionName.test(name) || bindings.has(name) || writes.has(node)) {
        owner = name || owner || '<callback>';
        actions++;
      }
    }
    if (node.type === 'CallExpression') call = node;
    const fail = reason => problems.push({ line: node.loc.start.line, owner, reason });
    // 回调里的匿名函数也沿用外层提交动作，避免漏掉 success 内的业务拒绝。
    if (owner && node.type === 'IfStatement') {
      const condition = text(node.test);
      const stale = /isRequestCurrent|isCurrent\(|current\(|\.silent\b|request_cancelled|\.confirm\b|canDiscard\(/.test(condition);
      const notified = /(?:show\w+|open\w+Dialog|requirePublicationWrite)\s*\(/.test(condition);
      // 新旧授权模式使用不同的候选目录，切换模式时不再加载旧目录。
      const legacy = (owner === 'loadReferenceData' && file.endsWith('/venueManagementBehavior.js') && condition === 'this.data.authorizationEnforced')
        || (owner === 'openAdminCandidatePicker' && file.endsWith('/adminManagementBehavior.js')
          && condition === '!this.data.authorizationEnforced || this.data.adminForm.id');
      if (!stale && !notified && !legacy && bareReturn(node.consequent) && (permission.test(condition) || rejected.test(condition))) {
        fail('权限或业务结果分支直接退出');
      }
      if (rejected.test(condition) && bareReturn(node.alternate)) fail('失败分支直接退出');
      if (/\.status\s*===?\s*['"]success['"]/.test(condition) && !node.alternate && parent.body?.at(-1) === node) {
        const after = parents.get(parent)?.type === 'TryStatement' ? parents.get(parent).end : parent.end;
        const callback = call && request.test(text(call)) && (call.callee.property?.name === 'then'
          || parents.get(fn)?.key?.name === 'success');
        if ((request.test(text(parent)) || callback) && !backgroundRead(file, owner, text(parent))
          && !visible.test(source.slice(after, fn.end))) fail('只处理成功结果');
      }
    }
    if (owner && node.type === 'CatchClause' && request.test(text(parent.block))
      && !backgroundRead(file, owner, text(parent.block)) && !visible.test(text(node.body))) {
      const next = block && source.slice(parent.end, block.end);
      const forwarded = node.param && text(node.body).includes('= ' + node.param.name) && next && visible.test(next);
      if (!forwarded) fail('提交异常未提示或交给调用者');
    }
    if (node.type === 'CallExpression' && (node.callee.name || node.callee.property?.name) === 'showShortToast') {
      const arg = node.arguments[0];
      if (arg?.type === 'MemberExpression' && (arg.property.name || arg.property.value) === 'message') fail('协议消息可能为空');
    }
    if (owner && node.type === 'CallExpression' && node.callee.property?.name === 'catch'
        && request.test(text(node.callee.object))) {
      const handler = node.arguments[0]?.body;
      if (handler && (handler.body?.length === 0 || bareReturn(handler))) fail('请求异常被空回调吞掉');
    }
    // 删除临时文件失败无需打断主流程。菜单取消由 appToast 通过 fail 送回。
    if (owner && node.type === 'Property' && node.key.name === 'fail' && node.value.body
      && !['unlink', 'showActionSheet'].includes(call?.callee.property?.name)
      && (node.value.body.body?.length === 0 || bareReturn(node.value.body))) fail('请求失败回调为空');
    eachChild(node, child => visit(child, node, owner, call, node.type === 'BlockStatement' ? node : block, fn));
  }
  visit(ast);
  return { problems, actions };
}

for (const example of [
  'if (!this.data.canEdit) return;',
  'if (result.status !== "success") { return; }',
  'try { await callCloud() } catch (_) {}',
  'callFunction({fail(){}})',
  'callFunction({success: response => { showShortToast(response.message) }})',
  'callFunction({ name: "saveAdmin" }).catch(() => {})',
  'callFunction({success(r){ if (r.status === "success") close(); }})',
  'callFunction({name: "saveAdmin"}).then(r => { if (r.status === "success") close(); })',
  'const r = await callCloud(); if (r.status === "success") close();'
]) assert.ok(audit('async function saveForm(){' + example + '}').problems.length, example);
assert.equal(audit('function refresh(){ showShortToast(reply.message); }').problems.length, 1);
assert.equal(audit('async function processItem(){ try { await callFunction({name:"resetExample"}) } catch (_) {} }').problems.length, 1);
assert.equal(audit('async function processItem(){ try { await this.callCloud(endpoint) } catch (_) {} }').problems.length, 1);
assert.deepEqual(Array.from(boundHandlers('<view wx:if="{{n > 1}}" bindtap="runAction"></view>')), ['runAction']);
bindings.add('runAction');
assert.equal(audit('function runAction(){ if (!this.data.canEdit) return; }').problems.length, 1);
bindings.clear();
assert.deepEqual(audit(`async function submit() {
  if (busy || !answer.confirm || !isCurrent()) return;
  if (!canEdit) return showActionIssue('forbidden');
  try { await callCloud() } catch (e) { if (!e.silent) showActionIssue('unknown'); }
}`).problems, []);

let files = 0;
let actions = 0;
const errors = [];
const scripts = [];
function walk(dir) {
  for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, item.name);
    if (item.isDirectory()) {
      if (!['package-resources', 'locales', 'tests', 'test'].includes(item.name)) walk(file);
    } else if (item.name.endsWith('.wxml')) {
      for (const name of boundHandlers(fs.readFileSync(file, 'utf8'))) bindings.add(name);
    } else if (item.name.endsWith('.js') && !item.name.endsWith('.test.js')) scripts.push(file);
  }
}
walk(root);
for (const file of scripts) {
  const result = audit(fs.readFileSync(file, 'utf8'), file.replaceAll('\\', '/'));
  actions += result.actions;
  files++;
  for (const row of result.problems) errors.push(`${path.relative(root, file)}:${row.line} ${row.owner || '<callback>'} ${row.reason}`);
}
console.log(`检查小程序 ${files} 个生产 JS 源文件、${bindings.size} 个绑定事件名、${actions} 个操作函数，发现 ${errors.length} 处缺失提示的可疑分支。`);
if (errors.length) {
  console.error(errors.join('\n'));
  process.exitCode = 1;
}
