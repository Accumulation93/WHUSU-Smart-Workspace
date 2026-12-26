'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = file => fs.readFileSync(path.resolve(__dirname, file), 'utf8');
const source = read('../../../../../../scripts/ui-audit.js');
const scanner = {};
vm.runInNewContext(source.slice(source.indexOf('function tokenizeWxml('), source.indexOf('function scanWxml(')), scanner);
const markup = read('../adminWorkbenchContent.wxml');
const rules = markup.slice(markup.indexOf('class="section-stack scoring-rules-section"'), markup.indexOf('class="section-stack" wx:if="{{activeTab === \'results\'}}"'));
const styles = read('../adminWorkbenchStyles.wxss');
const tags = scanner.tokenizeWxml(rules).map(token => token.raw);

test('被评范围和类别各自滚动，新增、筛选及批量操作保持在外层', () => {
  const stack = [];
  const seen = new Set();
  const expected = new Map([
    ['wx:for="{{ruleForm.clauses}}"', 'rule-scope-scroll'],
    ['wx:for="{{ruleListView}}"', 'rule-category-scroll'],
    ['wx:for="{{objectiveCategories}}"', 'rule-category-scroll'],
    ['people="{{ruleScorerPeople}}"', 'rule-selection-scroll'],
    ['people="{{ruleTargetPeople}}"', 'rule-selection-scroll'],
    ['wx:for="{{ruleObjectNames}}"', 'rule-selection-scroll'],
    ['bindtap="openNewRuleClauseEditor"', null],
    ['bindchange="onRuleFilterChange"', null],
    ['bindtap="toggleSelectAllRules"', null],
    ['bindtap="openRuleScorerPicker"', null]
  ]);
  for (const tag of tags) {
    if (tag.startsWith('</scroll-view')) stack.pop();
    if (tag.startsWith('<scroll-view')) stack.push(tag);
    for (const [match, pane] of expected) {
      if (!tag.includes(match)) continue;
      seen.add(match);
      assert.equal(stack.length, pane ? 1 : 0, match);
      if (pane) {
        assert.ok(stack[0].includes(pane) && stack[0].includes('rule-bounded-scroll'), match);
        assert.match(stack[0], /\bscroll-y\b/);
        assert.doesNotMatch(stack[0], /medium-scroll|small-scroll/);
      }
    }
  }
  assert.deepEqual(seen, new Set(expected.keys()));
  assert.equal(stack.length, 0);
});

test('三档视口的名单都有限高，短名单自然收起', () => {
  const blocks = Array.from(styles.matchAll(/\.scoring-rules-section \.rule-bounded-scroll\s*\{([^}]+)\}/g), m => m[1]);
  assert.equal(blocks.length, 3);
  assert.match(blocks[0], /\bheight:\s*auto/);
  for (const block of blocks) assert.match(block, /max-height:\s*min\(\d+vh,\s*\d+px\)/);
});
