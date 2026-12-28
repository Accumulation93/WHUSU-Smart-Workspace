const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

test('长权限名可换行，折叠标题给版本和箭头留出位置', () => {
  const css = fs.readFileSync(path.join(__dirname, '../../miniprogram/subpackages/org/pages/authorization/authorization.wxss'), 'utf8');
  assert.match(css, /\.authorization-disclosure > view:first-child\s*\{[^}]*min-width:\s*0/);
  const headings = css.match(/\.permission-section-title,\s*\.permission-page \.authorization-chip,\s*\.permission-page \.authorization-label\s*\{([^}]+)\}/);
  assert.ok(headings);
  assert.match(headings[1], /overflow-wrap:\s*anywhere/);
  assert.match(headings[1], /white-space:\s*normal/);
});
