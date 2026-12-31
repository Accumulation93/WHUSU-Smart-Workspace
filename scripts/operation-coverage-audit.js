'use strict';

// 只解析注册语法，不加载服务端入口、依赖、中间件或数据库。
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const assert = require('node:assert/strict');

if (!process.execArgv.includes('--expose-internals')) {
  const child = spawnSync(process.execPath, ['--expose-internals', __filename, ...process.argv.slice(2)], { stdio: 'inherit' });
  process.exit(child.status ?? 1);
}
const acorn = require('internal/deps/acorn/acorn/dist/acorn');
const root = path.resolve(__dirname, '../server/src');
const parse = text => acorn.parse(text, { ecmaVersion: 'latest', locations: true });
const verbs = new Set(['get', 'post', 'put', 'patch', 'delete', 'all', 'head', 'options']);
const modules = new Set(['audit', 'auth', 'authorization', 'calendar', 'files', 'hr', 'messages', 'organization', 'scoring', 'system', 'venue']);

function walk(node, visit) {
  if (!node || !node.type) return;
  visit(node);
  for (const child of Object.values(node)) {
    if (Array.isArray(child)) child.forEach(item => walk(item, visit));
    else if (child && child.type) walk(child, visit);
  }
}

function literal(node) {
  if (node?.type === 'Literal' && typeof node.value === 'string') return node.value;
  if (node?.type === 'TemplateLiteral' && !node.expressions.length) return node.quasis[0].value.cooked;
  return null;
}

function required(node) {
  return node?.type === 'CallExpression' && node.callee.name === 'require' ? literal(node.arguments[0]) : null;
}

// 以实际挂载关系为准。数组别名逐个登记，未知写法拒绝通过，避免漏掉动态接口。
function inventory(read) {
  const routes = [];
  const files = new Set();
  function scan(file, prefix, parents) {
    assert.ok(!parents.includes(file), '循环挂载 ' + file);
    files.add(file);
    const tree = parse(read(file));
    const imports = new Map();
    const routers = new Set(['app', 'router']);
    walk(tree, node => {
      if (node.type !== 'VariableDeclarator' || !node.id.name) return;
      const ref = required(node.init);
      if (ref) imports.set(node.id.name, ref);
      if (node.init?.callee?.property?.name === 'Router' || routers.has(node.init?.name)) routers.add(node.id.name);
    });
    walk(tree, node => {
      if (node.type !== 'CallExpression' || node.callee.type !== 'MemberExpression' || !routers.has(node.callee.object.name)) return;
      const at = file + ':' + node.loc.start.line;
      const method = node.callee.computed ? literal(node.callee.property) : node.callee.property.name;
      const [target, ...handlers] = node.arguments;
      if (!method || method === 'route') throw new Error(at + ' 无法核对动态或链式注册');
      if (method !== 'use' && !verbs.has(method)) return;
      if (method === 'use' && !handlers.length) {
        // 全局中间件没有路径；未声明前缀的子路由仍需核查。
        const ref = required(target) || imports.get(target?.name);
        if (ref && ref.includes('/routes/')) mount(ref, prefix);
        return;
      }
      const paths = target?.type === 'ArrayExpression' ? target.elements : [target];
      assert.ok(paths.length, at + ' 空路径列表');
      for (const entry of paths) {
        const value = literal(entry);
        assert.ok(value && /^\/[a-zA-Z0-9._/-]*$/.test(value), at + ' 无法静态核对路由路径');
        const url = (prefix + value).replace(/\/$/, '');
        if (method === 'use') {
          // index.js 末尾的 404 处理器不是业务接口。
          if (url === '/api' && handlers.length === 1 && isNotFound(handlers[0])) continue;
          for (const handler of handlers) {
            const ref = required(handler) || imports.get(handler.name);
            assert.ok(ref, at + ' 无法确认挂载来源 ' + url);
            mount(ref, url);
          }
        } else if (url.startsWith('/api/')) routes.push({ url, method, at, file });
      }
      function mount(ref, url) {
        const child = path.posix.normalize(path.posix.join(path.posix.dirname(file), ref));
        assert.ok(ref.startsWith('.') && !child.startsWith('..'), at + ' 路由必须位于服务端源码中');
        scan(child.endsWith('.js') ? child : child + '.js', url, parents.concat(file));
      }
    });
  }
  scan('index.js', '', []);
  return { routes, files };
}

function isNotFound(handler) {
  const body = handler.body;
  const statement = body?.type === 'BlockStatement' && body.body.length === 1 ? body.body[0] : null;
  const call = (statement?.expression || statement?.argument || body)?.callee?.object;
  return call?.callee?.property?.name === 'status' && call.arguments[0]?.value === 404;
}

function readCatalog(source) {
  const data = JSON.parse(source);
  const tree = parse('(' + source + ')');
  walk(tree, node => {
    if (node.type !== 'ObjectExpression') return;
    const keys = new Set();
    for (const field of node.properties) {
      const key = field.key.value;
      assert.ok(!keys.has(key), '分类目录含重复键 ' + key);
      keys.add(key);
    }
  });
  return data;
}

// 这是防止人工登记时把写操作降为读取的独立校验。运行时逐个查表，不依赖命名推断。
const special = {
  system: ['ping', 'health', 'admin/health'],
  telemetry: ['operationEvents'],
  export: ['buildTableFile', 'getAuditFile', 'downloadAuditFile', 'calendarFeed'],
  upload: ['parseTableFile', 'parseObjectiveScoreFile', 'previewHrTableImport', 'uploadAuditFile'],
  auth: ['userLogin', 'adminLogin', 'activateOrganization', 'confirmAutoBind', 'bindUserInfo', 'bindAdminInfo',
    'unbindRole', 'unbindHrWechat', 'adminUnbindUser'],
  read: ['auth/contexts', 'admin/auth/audit', 'admin/auth/security', 'admin/listMyOrganizations', 'prepareOrganizationConfigurationBatch']
};
// 个人身份目录的两种方法都只读。其余三项 GET 只读，POST 还可能变更账号或策略。
const paired = new Set(['/api/auth/contexts', '/api/admin/auth/claims', '/api/admin/auth/recoveries', '/api/admin/auth/policy']);
const ordinary = new Set(['ping', 'health', 'getTimeConfig', 'listOrganizations', 'getCurrentOrganization',
  'listDepartments', 'listIdentities', 'listWorkGroups', 'listAssignmentNatures', 'listScoreTemplates',
  'listVenues', 'listVenueOpenRules', 'listVenuesForBooking', 'listVenueBookingPurposes']);
function expectedKind(name) {
  for (const [kind, names] of Object.entries(special)) if (names.includes(name)) return kind;
  if (/^(?:admin\/)?auth\//.test(name)) return 'auth';
  if (/^export[A-Z]/.test(name)) return 'export';
  if (/^(get|list|preview|check|resolve|verify)[A-Z]/.test(name)) return 'read';
  if (/^(apply|approve|batch|bootstrap|cancel|change|copy|create|delete|direct|duplicate|enable|end|generate|import|manage|mark|merge|publish|reactivate|receive|reject|remove|resubmit|review|revoke|save|set|share|start|submit|switch|toggle|update|withdraw)[A-Z]/.test(name)) return 'write';
  return null;
}

function audit(routes, catalog) {
  const issues = [];
  const paths = new Map();
  const counts = { module: {}, kind: {}, method: {}, sensitive: {} };
  function add(group, key) { group[key] = (group[key] || 0) + 1; }
  for (const { url, method, at, file } of routes) {
    const normalized = url.toLowerCase();
    const seen = paths.get(normalized) || { url, methods: new Set() };
    if (seen.url !== url || seen.methods.has(method) || seen.methods.has('all') || (method === 'all' && seen.methods.size)) {
      issues.push(at + ' 重复注册或路径冲突 ' + url);
    }
    seen.methods.add(method);
    paths.set(normalized, seen);
    add(counts.method, method);
    const entry = catalog[url];
    if (!entry) { issues.push(at + ' 路由未登记 ' + url); continue; }
    const directory = /^modules\/([^/]+)\/routes\//.exec(file);
    const moduleName = file === 'modules/audit/routes/notification.js' ? 'messages' : directory?.[1];
    if (moduleName && entry.module !== moduleName) issues.push(at + ' 业务模块不符 ' + url);
  }
  for (const { url, methods } of paths.values()) {
    if (methods.has('all') && url !== '/api/auth/security') issues.push('新增不限方法的路由需核对 ' + url);
    if (methods.size > 1 && (!paired.has(url) || methods.size !== 2 || !methods.has('get') || !methods.has('post'))) {
      issues.push('新增共用路径的方法需核对 ' + url);
    }
  }
  for (const [url, entry] of Object.entries(catalog)) {
    if (paths.get(url.toLowerCase())?.url !== url) issues.push('目录中的接口未挂载 ' + url);
    if (!entry || !modules.has(entry.module) || typeof entry.sensitive !== 'boolean'
      || Object.keys(entry).sort().join(',') !== 'kind,module,sensitive') {
      issues.push('模块或字段不合法 ' + url);
      continue;
    }
    const name = url.slice(5);
    const expected = expectedKind(name);
    if (!expected || entry.kind !== expected) issues.push('操作分类不符 ' + url + ' ' + (expected || '需核实操作类型'));
    if (!entry.sensitive && !ordinary.has(name)) issues.push('遗漏敏感标记 ' + url);
    if (typeof entry.kind === 'string' && expected === entry.kind) add(counts.kind, entry.kind);
    add(counts.module, entry.module);
    add(counts.sensitive, entry.sensitive);
  }
  if (!paths.get('/api/operationevents')?.methods.has('post')) issues.push('缺少 POST /api/operationEvents');
  return { issues, registered: routes.length, unique: paths.size, counts };
}

function run(read, data) {
  const { routes, files } = inventory(read);
  return { files: files.size, ...audit(routes, readCatalog(data)) };
}

if (process.argv.includes('--self-test')) {
  const fixtures = {
    'index.js': "app.get('/api/health', ok); app.use('/api', require('./routes/example')); app.use('/api',(req,res)=>res.status(404).json({}));",
    'routes/example.js': "router.post(['/approveStep','/rejectStep'], action); router.all('/auth/security', secure); router.post('/operationEvents', events); router.post('/getScoreResults', read); router.get('/calendarFeed', download); router.get('/auth/contexts', send); router.post('/auth/contexts', send); // router.post('/ignored', noop)"
  };
  const read = file => fixtures[file];
  const catalog = {
    '/api/health': { module: 'system', kind: 'system', sensitive: false },
    '/api/operationEvents': { module: 'system', kind: 'telemetry', sensitive: true },
    '/api/auth/security': { module: 'auth', kind: 'auth', sensitive: true },
    '/api/auth/contexts': { module: 'auth', kind: 'read', sensitive: true },
    '/api/approveStep': { module: 'audit', kind: 'write', sensitive: true },
    '/api/rejectStep': { module: 'audit', kind: 'write', sensitive: true },
    '/api/getScoreResults': { module: 'scoring', kind: 'read', sensitive: true },
    '/api/calendarFeed': { module: 'calendar', kind: 'export', sensitive: true }
  };
  const good = run(read, JSON.stringify(catalog));
  assert.deepEqual(good.issues, []);
  assert.equal(good.registered, 9);
  assert.equal(good.unique, 8);
  for (const url of Object.keys(catalog)) {
    const drop = { ...catalog };
    delete drop[url];
    assert.ok(run(read, JSON.stringify(drop)).issues.some(message => message.includes(url)));
  }
  for (const patch of [{ kind: 'read' }, { sensitive: false }, { module: 'unknown' }, { sensitive: 'true' }]) {
    const changed = { ...catalog, '/api/rejectStep': { ...catalog['/api/rejectStep'], ...patch } };
    assert.ok(run(read, JSON.stringify(changed)).issues.length);
  }
  assert.throws(() => readCatalog('{"key":1,"key":2}'), /重复键/);
  const append = code => run(file => read(file) + (file === 'index.js' ? '\n' + code : ''), JSON.stringify(catalog));
  for (const code of ["app.post(dynamic, mutate)", "app.post('/api/:id', mutate)", "app[method]('/api/x', mutate)", "app.post(['/api/x', dynamic], mutate)"]) {
    assert.throws(() => append(code), /无法/);
  }
  assert.ok(append("app.post('/api/approveStep', mutate)").issues.length);
  assert.ok(append("app.get('/api/approveStep', read)").issues.some(message => message.includes('共用路径')));
  const selected = { getAuditFile: 'export', getAuditFilePreview: 'read', verifySignatureChain: 'read',
    previewHrTableImport: 'upload', importHrTable: 'write', batchSaveRateRules: 'write', generatePubViewRules: 'write',
    prepareOrganizationConfigurationBatch: 'read', copyOrganizationConfigurationBatch: 'write', saveAdminPermissions: 'write' };
  for (const [name, kind] of Object.entries(selected)) assert.equal(expectedKind(name), kind, name);
  console.log('操作分类检查自测通过');
} else {
  const read = file => fs.readFileSync(path.join(root, file), 'utf8');
  const report = run(read, read('config/operationRoutes.json'));
  console.log(JSON.stringify(report, null, 2));
  if (report.issues.length) process.exitCode = 1;
}
