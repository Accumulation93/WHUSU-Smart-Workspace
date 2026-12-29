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

test('范围编辑标题按新增和编辑分别显示一次，条件值列优先保留空间', () => {
  const start = rules.indexOf('id="scoring-rule-clause-editor"');
  assert.ok(start > 0);
  const title = rules.slice(start, rules.indexOf('bindtap="openTemplateConfigEditor"', start));
  for (const key of ['objectScopeEditorTitle', 'copy_7616809fea', 'addObjectScopeRule', 'copy_80708ed559']) {
    assert.equal(title.split(key).length, 2);
  }
  assert.ok(!title.includes('status-chip'));
  assert.ok(styles.includes('grid-template-columns: minmax(0, 6em) minmax(4em, 1fr) minmax(0, 3fr)'));
  assert.ok(styles.includes('.scoring-rules-section .rule-criterion-line > .field-label { margin: 0; padding-left: 0; min-width: 0; }'));
});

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
  const panel = read('../components/activityPanel/activityPanel.wxss');
  assert.match(styles, /@import\s+['"]\.\.\/\.\.\/\.\.\/main\/styles\/scoring-lists\.wxss['"];/);
  assert.match(panel, /@import\s+['"](?:\.\.\/){5}main\/styles\/scoring-lists\.wxss['"];/);
  const listStyles = read('../../../../main/styles/scoring-lists.wxss');
  const blocks = Array.from(listStyles.matchAll(/\.scoring-catalog-scroll\s*,\s*\.scoring-rules-section \.rule-bounded-scroll\s*\{([^}]+)\}/g), m => m[1]);
  assert.equal(blocks.length, 3);
  assert.match(blocks[0], /\bheight:\s*auto/);
  for (const block of blocks) assert.match(block, /max-height:\s*min\(\d+vh,\s*\d+px\)/);
});

test('被评范围的去极值说明可换行，题目名称保留可读宽度', () => {
  assert.match(styles, /\.scoring-rules-section \.rule-template-row\s*\{[^}]*flex-wrap:\s*wrap/);
  assert.match(styles, /\.rule-template-row > \.rule-template-name\s*\{[^}]*flex:\s*1 1 10em/);
});

function setupTemplateEditor(t, selector = '.template-config-inline-edit') {
  const previous = { wx: global.wx, Behavior: global.Behavior };
  t.after(() => Object.assign(global, previous));
  const ticks = [], queries = [], scrolls = [];
  global.Behavior = definition => definition;
  global.wx = {
    nextTick: callback => ticks.push(callback),
    pageScrollTo: ({ scrollTop }) => scrolls.push(scrollTop),
    getWindowInfo: () => ({ windowWidth: 390, windowHeight: 844, statusBarHeight: 42 })
  };
  const configs = Array.from({ length: 12 }, (_, index) => ({
    templateId: String(index + 1), mode: index % 2 ? 'objective' : 'subjective', sortOrder: index + 1
  }));
  const page = {
    ...require('../modules/ruleBehavior').methods,
    data: { activeTab: 'rules', ruleForm: { clauseTemplateConfigs: configs } },
    setData(patch) { Object.assign(this.data, patch); },
    createSelectorQuery() {
      return {
        select(value) { assert.equal(value, selector); return this; },
        boundingClientRect() { return this; }, selectViewport() { return this; }, scrollOffset() { return this; },
        exec(done) { queries.push(done); }
      };
    }
  };
  const measure = () => { while (ticks.length) ticks.shift()(); };
  const flush = (rect = { top: 2370 }, scrollTop = 180) => {
    measure();
    while (queries.length) queries.shift()([rect, { scrollTop }]);
  };
  return { page, scrolls, measure, flush };
}

test('长模板列表新增和编辑都定位到当前表单，切走页签后不再滚动', t => {
  const { page, scrolls, flush } = setupTemplateEditor(t);
  assert.equal(tags.filter(tag => tag.includes('class="template-config-inline-edit"')).length, 2);
  page.openTemplateConfigEditor();
  flush();
  assert.equal(page.data.clauseTemplateInlineEditIndex, 12);
  assert.deepEqual(scrolls, [2464]);
  page.editClauseTemplateConfig({ currentTarget: { dataset: { index: 11 } } });
  flush();
  assert.equal(page.data.ruleForm.clauseTemplateMode, 'objective');
  assert.deepEqual(scrolls, [2464, 2464]);
  page.openTemplateConfigEditor();
  page.data.activeTab = 'templates';
  flush();
  assert.equal(scrolls.length, 2);
});

test('模板新增和编辑完整可见时保持原位，上下沿被挡时才滚动', t => {
  const { page, scrolls, flush } = setupTemplateEditor(t);
  const edit = () => page.editClauseTemplateConfig({ currentTarget: { dataset: { index: 11 } } });
  page.openTemplateConfigEditor();
  flush({ top: 198, bottom: 530 });
  edit();
  flush({ top: 86, bottom: 844 });
  assert.deepEqual(scrolls, []);
  edit();
  flush({ top: 50, bottom: 420 });
  page.openTemplateConfigEditor();
  flush({ top: 510, bottom: 870 });
  assert.deepEqual(scrolls, [144, 604]);
});

test('取消、保存、删除或上移后返回的旧模板坐标不再滚动页面', t => {
  const { page, scrolls, measure, flush } = setupTemplateEditor(t);
  for (const method of ['cancelClauseTemplateConfigInline', 'saveClauseTemplateConfigInline',
    'moveClauseTemplateConfigUp', 'removeClauseTemplateConfig']) {
    const event = { currentTarget: { dataset: { index: 11 } } };
    page.editClauseTemplateConfig(event);
    measure();
    page[method](event);
    assert.equal(page.data.clauseTemplateInlineEditIndex, method === 'moveClauseTemplateConfigUp' ? 10 : -1);
    flush({ top: 844, bottom: 1208 }, 500);
    assert.deepEqual(scrolls, [], method);
  }
});

test('其他评分编辑器仍按原方式对齐顶栏', t => {
  const { page, scrolls, flush } = setupTemplateEditor(t, '#scoring-rule-editor');
  require('../modules/editorNavigation').revealScoringEditor(page, '#scoring-rule-editor');
  flush({ top: 198, bottom: 530 });
  assert.deepEqual(scrolls, [292]);
});

test('类别筛选和重置回到名单开头，勾选和重复点击不改变当前位置', t => {
  const { page } = setupTemplateEditor(t);
  page.data.isSuperAdmin = true;
  const { emptyRuleFilters } = require('../modules/adminUtils');
  const pane = tags.find(tag => tag.includes('rule-category-scroll'));
  const rows = Array.from({length:36}, (_, i) => ({
    id:'c'+i, scorerSelection:'conditions', scorerDepartment:'D'+(i%3), scorerIdentity:'I'+Math.floor(i/3)
  }));
  const filter = (field, value) => page.onRuleFilterChange({currentTarget:{dataset:{field}},detail:{value}});
  page.setRuleListState(rows,['c35'],emptyRuleFilters());
  let position = page.data.ruleCategoryScrollTop || 0;
  function expectReset() {
    assert.notEqual(page.data.ruleCategoryScrollTop,position);
    position = page.data.ruleCategoryScrollTop;
    assert.ok(position >= 0 && position < 1);
  }
  filter('department',page.data.ruleFilterOptions.departments.indexOf('D2'));
  assert.equal(page.data.ruleListView.length,12);
  expectReset();
  filter('identity',page.data.ruleFilterOptions.identities.indexOf('I11'));
  assert.equal(page.data.ruleListView[0].id,'c35');
  expectReset();
  page.resetRuleFilters();
  expectReset();
  page.toggleRuleSelection({currentTarget:{dataset:{id:'c4'}}});
  assert.deepEqual(page.data.selectedRuleIds,['c35','c4']);
  assert.equal(page.data.ruleCategoryScrollTop,position);
  page.resetRuleFilters();
  assert.equal(page.data.ruleCategoryScrollTop,position);
  assert.ok(pane.includes('scroll-top="{{ruleCategoryScrollTop || 0}}"'));
});

test('旧客观类别不参与普通规则筛选和勾选，筛空后可清除，只有更新权限能选规则', t => {
  const { walkElements } = require('../../../../../../scripts/lib/wxmlElements');
  const { page } = setupTemplateEditor(t);
  const data = page.data;
  Object.assign(data, { loadingMap: {}, authorizationEnforced: true, actionCapabilities: { 'scoring.rules.update': true },
    subjectiveAvailable: true, objectiveEditing: false, objectiveCategories: [] });
  const conditions = {};
  walkElements(rules, (node, chain) => {
    const key = node.attrs.bindtap || node.attrs.bindchange;
    if (key) conditions[key] = [...chain, node].map(part => part.attrs['wx:if']).filter(Boolean);
  });
  const visible = key => conditions[key].every(exp => vm.runInNewContext(exp.slice(2,-2), data));
  const all = 'toggleSelectAllRules', flip = 'reverseSelectVisibleRules', reset = 'resetRuleFilters';
  page.setRuleListState([]);
  for (const categories of [[], [{id:'legacy'}]]) {
    data.objectiveCategories = categories;
    for (const key of [all, flip, reset, 'onRuleFilterChange', 'applyClausesToSelectedRules']) assert.equal(visible(key), false, key);
    page.toggleSelectAllRules();
    page.reverseSelectVisibleRules();
    assert.deepEqual(data.selectedRuleIds, []);
  }
  page.setRuleListState(['1','2'].map(id => ({id, scorerDepartment:'D'+id, scorerIdentity:'I'+id})));
  assert.equal(visible(all), true);
  assert.equal(visible(reset), false);
  const filter = (field,value) => page.onRuleFilterChange({ currentTarget:{dataset:{field}},detail:{value} });
  filter('department',1);
  page.toggleSelectAllRules();
  assert.deepEqual(data.selectedRuleIds,['1']);
  filter('identity',2);
  assert.equal(data.ruleListView.length,0);
  assert.equal(visible(all),false);
  assert.equal(visible(flip),false);
  assert.equal(visible(reset),true);
  page.resetRuleFilters();
  assert.equal(data.ruleListView.length,2);
  page.reverseSelectVisibleRules();
  assert.deepEqual(data.selectedRuleIds,['2']);
  data.actionCapabilities = { 'scoring.rules.delete':true };
  assert.equal(visible(all),false);
  const notices = [];
  const toast = require('../../../../../utils/appToast');
  const feedback = require('../../../../../locales/zh-CN/requestFeedback');
  t.mock.method(toast, 'showModal', options => notices.push(options.content));
  page.toggleRuleSelection({ currentTarget:{dataset:{id:''}} });
  assert.deepEqual(notices, []);
  page.toggleSelectAllRules();
  page.reverseSelectVisibleRules();
  page.toggleRuleSelection({ currentTarget:{dataset:{id:'1'}} });
  assert.deepEqual(notices, Array(3).fill(feedback.forbidden));
  assert.deepEqual(data.selectedRuleIds,['2']);
});
