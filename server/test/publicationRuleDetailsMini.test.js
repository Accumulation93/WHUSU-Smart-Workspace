'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('只读公示规则组件展开不同规则、再次收起，不修改规则内容或发起保存', () => {
  const base = path.resolve(__dirname, '../../miniprogram/subpackages/scoring/pages/admin');
  let component;
  const file = path.join(base, 'components/publicationRuleDetails/publicationRuleDetails.js');
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), {
    Component: value => { component = value; }, require: require('node:module').createRequire(file)
  });
  const context = { module: { exports: {} }, Behavior: value => value, wx: {}, require(name) {
    if (name.endsWith('/operationEvents') || name.includes('/locales/')) return require(path.resolve(base, 'modules', name));
    if (name === './editorNavigation') return require(path.join(base, 'modules/editorNavigation'));
    return {};
  } };
  vm.runInNewContext(fs.readFileSync(path.join(base, 'modules/publicationBehavior.js'), 'utf8'), context);
  const rules = [{ id: 'view-rule', clauses: [{ scopeType: 'same_department_all' }] }, { id: 'merit-rule', clauses: [{ quotaLimit: 2 }] }];
  const before = JSON.stringify(rules);
  const page = { data: { expandedPublicationRuleId: '', rules }, setData(patch) { Object.assign(this.data, patch); }, callCloud() { assert.fail('只读展开不能发起保存'); } };
  const host = id => ({ triggerEvent(event) {
    assert.equal(event, 'toggle');
    context.module.exports.methods.togglePublicationRuleDetails.call(page, { currentTarget: { dataset: { id } } });
  } });
  component.methods.toggleDetails.call(host('view-rule'));
  assert.equal(page.data.expandedPublicationRuleId, 'view-rule');
  component.methods.toggleDetails.call(host('merit-rule'));
  assert.equal(page.data.expandedPublicationRuleId, 'merit-rule');
  component.methods.toggleDetails.call(host('merit-rule'));
  assert.equal(page.data.expandedPublicationRuleId, '');
  assert.equal(JSON.stringify(rules), before);
});
