'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// 与 UI 审计共用分词器，保留条件属性中的比较符并跳过 WXS。
const audit = fs.readFileSync(path.resolve(__dirname, '../ui-audit.js'), 'utf8');
const scanner = {};
vm.runInNewContext(audit.slice(audit.indexOf('function tokenizeWxml('), audit.indexOf('function scanWxml(')), scanner);

function attr(tag, key) {
  const marker = ' ' + key + '="';
  const index = tag.indexOf(marker);
  if (index < 0) return '';
  const start = index + marker.length;
  return tag.slice(start, tag.indexOf('"', start));
}

// 仅用于测试双层循环。省略 wx:for-index 时，内层的 index 会覆盖外层。
function loopFixture(source, outerList, innerList) {
  const tags = scanner.tokenizeWxml(source).map(token => token.raw);
  function tag(marker) {
    const result = tags.find(raw => raw.includes(marker));
    assert.ok(result, marker);
    return result;
  }
  const outer = tag('wx:for="{{' + outerList + '}}"');
  const inner = tag('wx:for="{{' + innerList + '}}"');
  function read(element, key, outerIndex, innerIndex, data = {}) {
    const value = attr(element, key);
    assert.ok(value, key + ' ' + element);
    if (!value.startsWith('{{')) return value;
    return vm.runInNewContext('(' + value.slice(2, -2) + ')', {
      ...data, [attr(outer, 'wx:for-index') || 'index']: outerIndex, [attr(inner, 'wx:for-index') || 'index']: innerIndex
    });
  }
  return { tag, inner, read };
}

module.exports = { loopFixture };
