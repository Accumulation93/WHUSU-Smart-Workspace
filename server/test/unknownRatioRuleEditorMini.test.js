'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { loopFixture } = require('../../scripts/lib/wxmlLoopFixture');

test('不了解比例组件按所选模板更新草稿且不改写输入数组', () => {
  const file = path.resolve(__dirname, '../../miniprogram/subpackages/scoring/pages/admin/components/unknownRatioRuleEditor/unknownRatioRuleEditor.js');
  let definition;
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), {
    Component(value) { definition = value; },
    require: require('node:module').createRequire(file)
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
  const wxml = fs.readFileSync(path.join(path.dirname(file), 'unknownRatioRuleEditor.wxml'), 'utf8');
  const { inner, read } = loopFixture(wxml, 'displayPolicies', 'item.templates');
  const template = host.data.displayPolicies[1].templates[0];
  definition.methods.toggleTemplate.call(host, { currentTarget: { dataset: {
    policyIndex: read(inner, 'data-policy-index', 1, 0),
    templateId: read(inner, 'data-template-id', 1, 0, { template })
  } } });
  assert.equal(events[0].name, 'update');
  assert.deepStrictEqual(JSON.parse(JSON.stringify(events[0].detail.value)).map(p => p.templateIds),
    [['template-a'], ['template-a']], '点击第二条规则中的第一个模板不应取消第一条规则的选中状态');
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

test('评分人总上限跟随整个规则草稿，活动上限独立，取消模板编辑仍保留原值', () => {
  const root = path.resolve(__dirname, '../../miniprogram/subpackages/scoring/pages/admin');
  const file = path.join(root, 'components/unknownRatioRuleEditor/unknownRatioRuleEditor');
  let definition;
  const events = [];
  vm.runInNewContext(fs.readFileSync(file + '.js', 'utf8'), {
    Component(value) { definition = value; }, require: require('node:module').createRequire(file + '.js')
  });
  const old = { templateId: 's' };
  const objective = { templateId: 'o', mode: 'objective' };
  const clauses = [{templateConfigs: [old]}, {templateConfigs: [objective]}];
  const page = {
    ...definition.methods,
    data: { ...definition.data, policies: [], clauses, clauseEditingIndex: -1, templateEditingIndex: -1,
      templateId: '', templateMode: 'subjective', templateConfigs: [], scorerTotalPercent: '23' },
    setData(patch) { Object.assign(this.data, patch); },
    triggerEvent(name, detail) { events.push({ name, detail }); }
  };
  const update = (patch, scorer, local) => {
    Object.assign(page.data, patch);
    const observer = Object.entries(definition.observers || {}).find(([key]) => key.includes('templateMode'));
    assert.ok(observer);
    observer[1].call(page);
    assert.equal(page.data.hasSubjectiveScoring, scorer);
    assert.equal(page.data.hasSubjective, local);
    assert.equal(page.data.scorerTotalPercent, '23');
  };
  update({}, true, false);
  update({clauseEditingIndex: 1, templateConfigs: [objective], templateMode: 'objective', templateId: 'o'}, true, false);
  update({clauseEditingIndex: 0, templateConfigs: [old], templateEditingIndex: 0, templateId: 's'}, false, false);
  page.onScorerTotalInput({detail:{value:'120'}});
  page.onActivityTotalInput({detail:{value:'14.5'}});
  page.saveActivity();
  assert.deepEqual(events.map(e => e.name), ['update','saveactivity']);
  assert.equal(events[0].detail.field, 'activityTotal');
  update({templateId:'',templateMode:'subjective',templateEditingIndex:-1}, true, true);
  update({clauses:[clauses[1]],clauseEditingIndex:-1,templateConfigs:[]}, false, false);
  update({templateId:'s'}, true, false);
  update({templateMode:'objective'}, false, false);
  update({clauses:[],templateId:''}, true, false);
  // 部分微信环境会把嵌套数组转换为连续数字键对象。
  update({clauses:[{templateConfigs:{0:old,1:objective}}]}, true, false);
  update({clauses:[{templateConfigs:{0:objective}}]}, false, false);
  update({clauses:[],templateConfigs:{0:old}}, true, true);
  update({templateConfigs:{0:objective},templateEditingIndex:0,templateMode:'subjective',templateId:'o',
    policies:[{maxPercent:'16',templateIds:{0:'o'}}]}, true, true);
  assert.equal(page.data.displayPolicies[0].templates[0].selected,true);
  const toggle = () => page.toggleTemplate({currentTarget:{dataset:{policyIndex:0,templateId:'o'}}});
  toggle();
  assert.equal(events.length,3);
  assert.deepEqual(Array.from(events[2].detail.value[0].templateIds),[]);
  update({templateMode:'objective'},false,false);
  toggle();
  assert.equal(events.length,3);
  assert.equal(old.mode, undefined);
  const ui = fs.readFileSync(file + '.wxml','utf8');
  const parent = fs.readFileSync(path.join(root,'adminWorkbenchContent.wxml'),'utf8');
  const block = parent.slice(parent.indexOf('<unknown-ratio-rule-editor'),parent.indexOf('/>',parent.indexOf('<unknown-ratio-rule-editor')));
  assert.ok(!block.includes('wx:if'));
  for (const key of ['clauses','clauseEditingIndex','clauseTemplateConfigEditingIndex','clauseTemplateId','clauseTemplateMode']) {
    assert.ok(block.includes('{{ruleForm.'+key+'}}'));
  }
  assert.ok(ui.includes('wx:if="{{hasSubjectiveScoring}}"'));
  assert.ok(ui.includes('wx:if="{{activityAllowed}}"'));
  assert.ok(ui.includes('wx:if="{{showClause && hasSubjective}}"'));
});
