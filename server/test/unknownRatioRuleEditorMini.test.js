'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('不了解比例组件按所选模板更新草稿且不改写输入数组', () => {
  const file = path.resolve(__dirname, '../../miniprogram/subpackages/scoring/pages/admin/components/unknownRatioRuleEditor/unknownRatioRuleEditor.js');
  let definition;
  const locale = require('../../miniprogram/locales/zh-CN/scoringExtension');
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), {
    Component(value) { definition = value; },
    require() { return locale; }
  });
  const policies = [
    { maxPercent: '10', templateIds: ['template-a'] },
    { maxPercent: '20', templateIds: [] }
  ];
  const templateConfigs = [
    { templateId: 'template-a', templateName: '模板甲' },
    { templateId: 'template-b', templateName: '模板乙' },
    { templateId: 'template-o', templateName: 'Objective', mode: 'objective' }
  ];
  const events = [];
  const host = {
    data: {
      policies,
      templateConfigs,
      displayPolicies: []
    },
    setData(patch) { Object.assign(this.data, patch); },
    triggerEvent(name, detail) { events.push({ name, detail }); }
  };
  definition.methods.refreshDisplayPolicies.call(host);
  assert.deepStrictEqual(host.data.displayPolicies.map(item => item.templates.map(template => template.selected)), [
    [true, false],
    [false, false]
  ]);
  definition.methods.toggleTemplate.call(host, { currentTarget: { dataset: { policyIndex: 0, templateId: 'template-o' } } });
  assert.equal(events.length, 0);
  definition.methods.toggleTemplate.call(host, {
    currentTarget: { dataset: { policyIndex: 1, templateId: 'template-b' } }
  });
  assert.equal(events[0].name, 'update');
  assert.deepStrictEqual(JSON.parse(JSON.stringify(events[0].detail.value))[1].templateIds, ['template-b']);
  assert.deepStrictEqual(policies[1].templateIds, [], '组件不能直接修改父级传入的数据');
  definition.methods.onPolicyPercentInput.call(host, {
    currentTarget: { dataset: { index: 0 } },
    detail: { value: '12.5' }
  });
  assert.equal(events[1].detail.value[0].maxPercent, '12.5');
  definition.methods.onScorerTotalInput.call(host, { detail: { value: '30' } });
  assert.deepStrictEqual(JSON.parse(JSON.stringify(events[2].detail)), { field: 'scorerTotal', value: '30' });
});

test('不了解比例组件将重叠模板保留为多条独立政策', () => {
  const adminUtils = require('../../miniprogram/subpackages/scoring/pages/admin/modules/adminUtils');
  const form = {
    ...adminUtils.emptyRuleForm(),
    clauseScope: 'all_people',
    clauseTemplateConfigs: [
      adminUtils.createTemplateConfig({ templateId: 'a', sortOrder: 1 }),
      adminUtils.createTemplateConfig({ templateId: 'b', sortOrder: 2 }),
      adminUtils.createTemplateConfig({ templateId: 'c', sortOrder: 3 })
    ],
    clauseUnknownRatioSubsetPolicies: [
      { templateIds: ['a', 'b'], maxPercent: '10' },
      { templateIds: ['b', 'c'], maxPercent: '15' }
    ]
  };
  const result = adminUtils.buildRuleClausesForSave(form);
  assert.equal(result.ok, true);
  assert.deepStrictEqual(result.clauses[0].unknownRatioPolicies.map(policy => policy.templateIds), [
    ['a', 'b'],
    ['b', 'c']
  ]);
});
