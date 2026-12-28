'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');
if (!process.execArgv.includes('--expose-internals')) {
  const child = spawnSync(process.execPath, ['--expose-internals', __filename], { stdio: 'inherit' });
  process.exit(child.status === null ? 1 : child.status);
}
const acorn = require('internal/deps/acorn/acorn/dist/acorn');
const root = path.resolve(__dirname, '..');
const locale = path.join(root, 'shared/locales/zh-CN');

// 同一个对象内，后写的模板可能悄悄覆盖先前的函数。不同子对象允许使用同名键。
function ensureUnique(source, file) {
  function visit(node) {
    if (!node || typeof node !== 'object') return;
    if (node.type === 'ObjectExpression') {
      const keys = new Map();
      for (const property of node.properties) {
        if (!property.key || property.computed && property.key.type !== 'Literal') continue;
        const name = String(property.key.type === 'Identifier' ? property.key.name : property.key.value);
        const line = property.loc.start.line;
        if (keys.has(name)) throw new Error(file + ':' + line + ' 重复声明 ' + name + '，首次出现在第 ' + keys.get(name) + ' 行');
        keys.set(name, line);
      }
    }
    Object.values(node).forEach(visit);
  }
  visit(acorn.parse(source, { ecmaVersion: 'latest', locations: true }));
}
assert.throws(() => ensureUnique("({count() {}, 'count': 'x'})", 'fixture'), /count/);
ensureUnique("({one: {count() {}}, two: {count: 'x'}})", 'fixture');
const files = fs.readdirSync(locale, { recursive: true }).filter(file => file.endsWith('.js'));
for (const file of files) ensureUnique(fs.readFileSync(path.join(locale, file), 'utf8'), file);

const context = { module: { exports: {} } };
vm.runInNewContext(fs.readFileSync(path.join(root, 'miniprogram/utils/copyFormat.wxs'), 'utf8'), context);
const fmt = context.module.exports;
const admin = require(path.join(locale, 'generated/subpackages/scoring/pages/admin/admin'));
const score = require(path.join(locale, 'generated/subpackages/scoring/pages/score/score'));
const migration = require(path.join(locale, 'hrProfileMigration'));
const pending = require(path.join(locale, 'generated/subpackages/audit/pages/pendingApprovals/pendingApprovals'));
const detail = require(path.join(locale, 'generated/subpackages/audit/pages/submissionDetail/submissionDetail'));
const hr = require(path.join(locale, 'generated/subpackages/scoring/pages/admin/modules/hrInfoBehavior'));
assert.equal(typeof score.scoreRange, 'string');
assert.ok(score.scoreRangeText(0, 2.5).includes('0'));
assert.equal(fmt.one(admin.stepNumber, 12), admin.stepLabel(12));
assert.equal(fmt.one(migration.selectedPeopleTemplate, 0), migration.selectedCount(0));
assert.equal(fmt.two(score.scoreRatio, 0, 4.5), '0 / 4.5 ' + fmt.unit(score.scoreValue));
assert.equal(fmt.two('{first} {second}', '{second}', 0), '{second} 0');
assert.match(pending.stepSummary(2, 'X', 9), /^第\s*9\s*轮.*第\s*2\s*步.*X$/);
assert.ok(detail.rejectedAt(3, 7).match(/3.*7/));
assert.ok(hr.importedRecordsWithIssues(8, 2).match(/8.*2/));
assert.ok(!hr.importedRecordsWithIssues(8, 2).includes(hr.importBlocked(2)));
assert.equal(score.questionError(1, 'X').split('\n')[1], 'X');
console.log('语言源同名键及动态模板验证通过，共检查 ' + files.length + ' 份语言源');
