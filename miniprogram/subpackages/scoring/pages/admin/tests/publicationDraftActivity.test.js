'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const appToast = require('../../../../../utils/appToast');
const extension = require('../../../../../locales/zh-CN/scoringExtension');
global.wx = { getStorageSync: () => '', getSystemInfoSync: () => ({ windowWidth: 390 }) };
global.Behavior = definition => definition;
const workbench = require('../adminWorkbenchBehavior');
delete global.Behavior;
const tick = () => new Promise(resolve => setImmediate(resolve));
const event = id => ({ currentTarget: { dataset: { id } } });
const change = (page, index) => page.onPublicationActivityChange({ detail: { value: index } });
const toggle = (page, value) => page.onPublicationToggle({ detail: { value } });
const creation = { canOpen: false, canCreate: true };
const existing = { canOpen: true, canCreate: false };
const exportOnly = { canOpen: false, canCreate: false, canExport: true };

function publication(id) {
  const publicationId = 'pub-' + id;
  const rule = { publicationId, natureIds: ['n'], granteeDepartmentId: 'd1', granteeIdentityId: 'i1' };
  return {
    status: 'success', publication: { activityId: id, id: publicationId, isPublished: false },
    targetKind: id === 'a' ? 'person' : 'object', access: { update: true, delete: true },
    configurationCandidates: {
      departments: [{ id: 'd1', name: 'D1' }, { id: 'd2', name: 'D2' }],
      identities: [{ id: 'i1', name: 'I1', natureIds: ['n'] }], natures: [{ id: 'n', name: 'N' }]
    },
    viewRules: [{ ...rule, id: 'view', clauses: [{ natureIds: ['n'], scopeType: 'own_results', displayMode: 'score' }] }],
    meritRules: [{ ...rule, id: 'merit', clauses: [{ natureIds: ['n'], scopeType: 'all_people', quotaLimit: 1 }] }],
    meritListDesignations: [], assignmentCandidates: []
  };
}

async function fixture(t, candidates, writes = {}) {
  const list = candidates.map((item, i) => ({ id: ['a', 'b', 'c'][i], name: 'Activity ' + i, ...item }));
  const mixins = [...workbench.behaviors, workbench];
  const defaults = Object.assign({}, ...mixins.map(mixin => mixin.data));
  const calls = [], dialogs = [], notices = [];
  const page = {
    ...Object.assign({}, ...mixins.map(mixin => mixin.methods)),
    _pageVisible: true, _pageVisibilityGeneration: 1, confirm: true,
    data: {
      ...JSON.parse(JSON.stringify(defaults)),
      activeTab: 'publications', scoringWorkspace: true, hasPermission: true, authorizationEnforced: true,
      actionCapabilities: { 'scoring.publications.create': true, 'scoring.publications.update': true, 'scoring.publications.delete': true }
    },
    setData(patch, callback) {
      for (const [key, value] of Object.entries(patch)) {
        const parts = key.split('.');
        const field = parts.pop();
        parts.reduce((target, part) => target[part], this.data)[field] = value;
      }
      if (callback) callback();
    },
    async callCloud(name, data) {
      calls.push({ name, ...structuredClone(data) });
      if (name === 'listScorePublicationActivities') return { status: 'success', list, currentActivityId: 'a' };
      if (name === 'getResultPublication') return writes[name] ? writes[name](data) : publication(data.activityId);
      if (name === 'getMeritListSummary') return { status: 'success', groups: [] };
      if (!writes[name]) throw new Error(name);
      return writes[name](data, list);
    }
  };
  global.getCurrentPages = () => [page];
  t.after(() => { delete global.getCurrentPages; });
  t.mock.method(appToast, 'showToast', options => notices.push(options.title));
  t.mock.method(appToast, 'showModal', options => {
    dialogs.push(options);
    if (page.confirm !== null) options.success({ confirm: page.confirm, cancel: !page.confirm });
  });
  await page.loadPublicationActivityOptions();
  return { page, calls, dialogs, notices };
}

test('首次创建公示，未改动或还原开关直接切换；修改后取消保留，确认才清空', async t => {
  const { page, calls, dialogs } = await fixture(t, [creation, creation, exportOnly]);
  await change(page, 1);
  assert.equal(page.data.publicationForm.activityId, 'b');
  toggle(page, true);
  toggle(page, false);
  await change(page, 0);
  assert.equal(dialogs.length, 0);
  toggle(page, true);
  page.confirm = false;
  await change(page, 1);
  assert.equal(dialogs.length, 1);
  assert.equal(dialogs[0].title, extension.switchActivityTitle);
  assert.equal(dialogs[0].content, extension.switchActivityConfirm);
  assert.equal(page.data.publicationForm.activityId, 'a');
  assert.equal(page.data.publicationForm.isPublished, true);
  page.confirm = true;
  await change(page, 1);
  assert.equal(dialogs.length, 2);
  assert.equal(page.data.publicationForm.activityId, 'b');
  assert.equal(page.data.publicationForm.isPublished, false);
  await change(page, 2);
  assert.equal(page.data.publicationCanCreate, false);
  assert.equal(page.data.publicationExportOnly, true);
  await change(page, 0);
  assert.equal(dialogs.length, 2);
  assert.deepEqual(calls.map(call => call.name), ['listScorePublicationActivities']);
});

test('已有公示与首建活动来回切换，保留各自的修改判断', async t => {
  const { page, dialogs } = await fixture(t, [existing, creation]);
  toggle(page, true);
  page.confirm = false;
  await change(page, 1);
  assert.equal(page.data.publicationForm.id, 'pub-a');
  toggle(page, false);
  await change(page, 1);
  assert.equal(page.data.publicationCanCreate, true);
  await change(page, 0);
  assert.equal(dialogs.length, 1);
  assert.equal(page.data.publicationForm.id, 'pub-a');
});

for (const candidate of [creation, existing]) {
  test('公示开关保存期间再次修改时，回读保留新输入并继续提醒未保存 ' + (candidate.canOpen ? 'update' : 'create'), async t => {
    let finish;
    const pending = new Promise(resolve => { finish = resolve; });
    const saved = publication('a');
    const { page, calls, dialogs } = await fixture(t, [candidate, existing], {
      getResultPublication: ({ activityId }) => activityId === 'a' ? structuredClone(saved) : publication(activityId),
      saveResultPublication: async (data, list) => {
        await pending;
        saved.publication.isPublished = data.isPublished;
        Object.assign(list[0], existing);
        return { status: 'success', id: saved.publication.id };
      }
    });
    toggle(page, true);
    const writing = page.savePublication();
    toggle(page, false);
    finish();
    await writing;
    assert.equal(saved.publication.isPublished, true);
    assert.equal(page.data.publicationForm.id, saved.publication.id);
    assert.equal(page.data.publicationForm.isPublished, false);
    assert.equal(calls.filter(call => call.name === 'saveResultPublication').length, 1);
    page.confirm = false;
    await change(page, 1);
    assert.equal(dialogs.length, 1);
    assert.equal(page.data.publicationForm.activityId, 'a');
    toggle(page, true);
    await change(page, 1);
    assert.equal(page.data.publicationForm.activityId, 'b');
    assert.equal(dialogs.length, 1);
  });
}

for (const type of ['View', 'Merit']) {
  const ruleName = 'Pub' + type + 'Rule';
  const form = 'pub' + type + 'RuleForm';
  const rule = event(type.toLowerCase());
  const saveRule = 'save' + ruleName;
  const listKey = type === 'View' ? 'viewRules' : 'meritRules';
  for (const scenario of ['same', 'another', 'otherEditor', 'toggle', 'unchanged']) {
    test(saveRule + ' 只重置本次已保存且没有继续编辑的表单 ' + scenario, async t => {
      let finish;
      const pending = new Promise(resolve => { finish = resolve; });
      const saved = publication('a');
      saved[listKey].push({ ...saved[listKey][0], id: 'another' });
      const { page, calls, dialogs } = await fixture(t, [existing, creation], {
        getResultPublication: () => structuredClone(saved),
        [saveRule]: async data => {
          await pending;
          Object.assign(saved[listKey][0], data);
          return { status: 'success', id: data.id };
        }
      });
      page['edit' + ruleName](rule);
      page['on' + ruleName + 'DeptChange']({ detail: { value: 1 } });
      const save = page[saveRule]();
      await tick();
      await page[saveRule]();
      assert.equal(calls.filter(call => call.name === saveRule).length, 1);
      assert.equal(calls.at(-1).granteeDepartmentId, 'd2');
      if (scenario === 'another') page['edit' + ruleName](event('another'));
      if (scenario === 'same') page['on' + ruleName + 'DeptChange']({ detail: { value: 0 } });
      if (scenario === 'otherEditor') {
        const other = type === 'View' ? 'Merit' : 'View';
        page['onPub' + other + 'RuleDeptChange']({ detail: { value: 1 } });
      }
      if (scenario === 'toggle') toggle(page, true);
      finish();
      await save;
      assert.equal(page.data['pub' + type + 'RuleList'][0].granteeDepartmentId, 'd2');
      assert.equal(calls.filter(call => call.name === 'getResultPublication').length, 2);
      if (scenario === 'same' || scenario === 'another') {
        assert.equal(page.data[form].id, scenario === 'same' ? type.toLowerCase() : 'another');
        assert.equal(page.data[form].granteeDepartmentId, 'd1');
      } else {
        assert.equal(page.data[form].id, '');
      }
      if (scenario === 'otherEditor') {
        assert.equal(page.data[type === 'View' ? 'pubMeritRuleForm' : 'pubViewRuleForm'].granteeDepartmentId, 'd2');
      }
      assert.equal(page.data.publicationForm.isPublished, scenario === 'toggle');
      page.confirm = false;
      await change(page, 1);
      assert.equal(dialogs.length, scenario === 'unchanged' ? 0 : 1);
      assert.equal(page.data.publicationForm.activityId, scenario === 'unchanged' ? 'b' : 'a');
    });
  }

  for (const method of ['save' + ruleName, 'delete' + ruleName, 'batchSave' + ruleName + 's',
    'batchDelete' + ruleName + 's', 'generate' + ruleName + 's']) {
    test(method + ' 在切换活动后完成，不能清空新输入、重新读取或弹出旧提示', async t => {
      let finish;
      const pending = new Promise(resolve => { finish = resolve; });
      const { page, calls, notices } = await fixture(t, [existing, existing], { [method]: () => pending });
      page['edit' + ruleName](rule);
      page['toggle' + ruleName + 'Selection'](rule);
      const save = page[method](rule);
      await tick();
      assert.equal(calls.filter(call => call.name === method).length, 1);
      await change(page, 1);
      page['on' + ruleName + 'DeptChange']({ detail: { value: 1 } });
      const before = structuredClone(page.data[form]);
      assert.equal(before.granteeDepartmentId, 'd2');
      const reads = calls.length;
      finish({ status: 'success', count: 1, createdCount: 1 });
      await save;
      await tick();
      assert.equal(page.data.publicationForm.id, 'pub-b');
      assert.deepEqual(page.data[form], before);
      assert.equal(calls.length, reads);
      assert.deepEqual(notices, []);
      assert.equal(!!page.data.loadingMap[method], false);
      assert.equal(page.data.pubBatchRunning, false);
    });
  }
}

test('删除确认晚于活动切换时不再发起原操作', async t => {
  const { page, calls, dialogs } = await fixture(t, [existing, existing]);
  page.confirm = null;
  await page.deletePubViewRule(event('view'));
  await change(page, 1);
  await dialogs[0].success({ confirm: true });
  assert.equal(calls.some(call => call.name === 'deletePubViewRule'), false);
});

test('保存途中切走又返回原活动，原请求失败不影响重新输入的规则', async t => {
  let fail;
  const pending = new Promise((resolve, reject) => { fail = reject; });
  const { page, notices } = await fixture(t, [existing, existing], { savePubViewRule: () => pending });
  page.editPubViewRule(event('view'));
  const save = page.savePubViewRule();
  await tick();
  await change(page, 1);
  await change(page, 0);
  page.onPubViewRuleDeptChange({ detail: { value: 1 } });
  fail(new Error('offline'));
  await save;
  assert.equal(page.data.pubViewRuleForm.granteeDepartmentId, 'd2');
  assert.deepEqual(notices, []);
  assert.equal(page.data.loadingMap.savePubViewRule, false);
});
