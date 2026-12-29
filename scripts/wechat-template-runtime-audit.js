'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { walkElements } = require('./lib/wxmlElements');

const ROOT = path.resolve(__dirname, '..');
const MINI_ROOT = path.join(ROOT, 'miniprogram');
const MAX_SINGLE_TEMPLATE_TAGS = 2375;
const failures = [];

function walk(dir, output) {
  const result = output || [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(fullPath, result);
    else if (entry.isFile() && entry.name.endsWith('.wxml')) result.push(fullPath);
  }
  return result;
}

function relativeMiniPath(file) {
  return path.relative(MINI_ROOT, file).replace(/\\/g, '/');
}

function report(file, message) {
  failures.push(relativeMiniPath(file) + ': ' + message);
}

// 新版 Windows 开发者工具将独立的 Glass-Easel 模块放在 Electron 资源包中。
// 仅在内存中读取安装目录内的编译器，不解包到工作区，也不修改开发者工具。
function readBundledCompiler(archive) {
  const fd = fs.openSync(archive, 'r');
  function read(offset, size) {
    if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(size)
        || size < 1 || size > 64 * 1024 * 1024) throw new Error('微信编译器资源位置无效');
    const bytes = Buffer.alloc(size);
    if (fs.readSync(fd, bytes, 0, size, offset) !== size) throw new Error('微信编译器资源不完整');
    return bytes;
  }
  try {
    const header = read(0, 16);
    const files = JSON.parse(read(16, header.readUInt32LE(12)).toString('utf8')).files;
    const entry = files.node_modules?.files['glass-easel-template-compiler']?.files['glass_easel_template_compiler.js'];
    if (!entry) throw new Error('微信开发者工具内找不到 Glass-Easel 模块，请设置 WECHAT_TEMPLATE_COMPILER_PATH');
    const source = read(8 + header.readUInt32LE(4) + Number(entry.offset), entry.size);
    const compiler = {};
    vm.compileFunction(source.toString('utf8'), ['exports'], { filename: archive })(compiler);
    return compiler;
  } finally {
    fs.closeSync(fd);
  }
}

function findCompiler() {
  const configured = String(process.env.WECHAT_TEMPLATE_COMPILER_PATH || '').trim();
  if (configured) return require(path.resolve(configured));
  for (const dir of [process.env['ProgramFiles(x86)'], process.env.ProgramFiles].filter(Boolean)) {
    const root = path.join(dir, 'Tencent', '微信web开发者工具');
    const archive = path.join(root, 'resources', 'app.asar');
    if (fs.existsSync(archive)) return readBundledCompiler(archive);
    const legacy = path.join(root, 'code', 'package.nw', 'node_modules', 'glass-easel-template-compiler', 'glass_easel_template_compiler.js');
    if (fs.existsSync(legacy)) return require(legacy);
  }
  return null;
}

const files = walk(MINI_ROOT);
const compiler = findCompiler();
for (const file of files) {
  const source = fs.readFileSync(file, 'utf8');
  const scripts = new Map();
  let tagCount = 0;
  walkElements(source, ({ name, attrs }) => {
    tagCount++;
    if (name !== 'wxs' || typeof attrs.src !== 'string') return;
    const scriptFile = attrs.src.startsWith('/')
      ? path.resolve(MINI_ROOT, attrs.src.slice(1))
      : path.resolve(path.dirname(file), attrs.src);
    if (!fs.existsSync(scriptFile)) report(file, '外部 WXS 不存在: ' + attrs.src);
    else scripts.set(relativeMiniPath(scriptFile), fs.readFileSync(scriptFile, 'utf8'));
  }, { includeWxsHeaders: true });
  if (tagCount > MAX_SINGLE_TEMPLATE_TAGS) {
    report(file, '单模板包含 ' + tagCount + ' 个元素，超过 ' + MAX_SINGLE_TEMPLATE_TAGS + ' 个硬上限；必须拆分自定义组件，避免 Glass-Easel 生成保留字变量');
  }
  if (!compiler) continue;
  for (const mode of ['开发', '生产']) {
    const group = mode === '开发' ? compiler.TmplGroup.newDev() : new compiler.TmplGroup();
    try {
      for (const [script, content] of scripts) group.addScript(script, content);
      const diagnostics = group.addTmpl(relativeMiniPath(file), source) || [];
      const errors = diagnostics.filter(function(item) {
        return item && (item.level === 'error' || item.error === true || item.severity === 'error');
      });
      if (errors.length) {
        report(file, mode + '模式 Glass-Easel 编译错误: ' + JSON.stringify(errors));
        continue;
      }
      const generated = group.getTmplGenObject(relativeMiniPath(file));
      new vm.Script(generated, { filename: relativeMiniPath(file) + '.generated.js' });
    } catch (error) {
      report(file, mode + '模式 Glass-Easel 生成代码无法解析: ' + error.message);
    } finally {
      group.free();
    }
  }
}

if (failures.length) {
  console.error('微信模板运行时审计失败（' + failures.length + ' 项）：');
  failures.forEach(function(item) { console.error('- ' + item); });
  process.exitCode = 1;
} else {
  console.log('微信模板运行时审计通过：' + files.length + ' 个 WXML；' + (compiler ? '已使用本机 Glass-Easel 按开发和生产两种模式生成并解析全部模板。' : '当前环境无 Glass-Easel，已执行模板复杂度硬门禁。'));
}
