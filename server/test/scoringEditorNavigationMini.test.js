'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '../../miniprogram/subpackages/scoring/pages/admin');
const utils = require(path.join(root, 'modules/adminUtils'));

function harness() {
  const pending = [], scrolls = [], queries = [], notices = [], requests = [];
  const wx = { nextTick: fn => pending.push(fn), pageScrollTo: value => scrolls.push(value),
    showModal: value => notices.push(value), showToast: value => notices.push(value) };
  function load(file) {
    const filename = path.join(root, file);
    const context = { module: { exports: {} }, Behavior: value => value, Component: value => value, wx,
      require(name) {
        if (name.endsWith('/appToast')) return wx;
        if (name.endsWith('/actionFeedback')) return reason => notices.push(reason);
        if (name === './editorNavigation') return load('modules/editorNavigation.js');
        if (name.endsWith('/navigationBarMetrics')) return { getNavigationBarMetrics: () => ({ totalHeight: 64 }) };
        if (name.endsWith('/orgSession')) return { beginRequest: () => ({}), isRequestCurrent: () => true, isCurrent: () => true };
        return require(path.resolve(path.dirname(filename), name));
      } };
    vm.runInNewContext(fs.readFileSync(filename, 'utf8'), context, { filename });
    return context.module.exports;
  }
  function query(owner) {
    let selector;
    return { select(value) { selector = value; return this; }, boundingClientRect() { return this; },
      selectViewport() { return this; }, scrollOffset() { return this; },
      exec(fn) { queries.push({ owner, selector }); fn([{ top: -900 }, { scrollTop: 1800 }]); } };
  }
  const activity = load('modules/activityBehavior.js'), template = load('modules/templateBehavior.js'), rule = load('modules/ruleBehavior.js');
  const page = { ...activity.methods, ...template.methods, ...rule.methods,
    data: { ...activity.data, ...rule.data, authorizationEnforced: true,
      actionCapabilities: { 'scoring.rules.update': true }, activeTab: 'templates',
      activityList: [], templateList: [], ruleTemplateList: [], ruleList: [], selectedRuleIds: [], ruleFilters: utils.emptyRuleFilters(),
      activityForm: utils.emptyActivityForm(), templateForm: utils.emptyTemplateForm(), ruleForm: utils.emptyRuleForm(),
      currentActivityId: 'activity', currentActivityTargetKind: 'person', departmentList: [], identityList: [], loadingMap: {} },
    setData(patch) { for (const [key, value] of Object.entries(patch)) {
      const parts = key.replace(/\[(\d+)\]/g, '.$1').split('.'); let target = this.data;
      for (const part of parts.slice(0, -1)) target = target[part]; target[parts.at(-1)] = value;
    } }, setLoading(key, value) { this.data.loadingMap[key] = value; },
    createSelectorQuery: () => query('workbench'),
    selectComponent(selector) { assert.equal(selector, '#scoring-activity-panel'); return { createSelectorQuery: () => query('activityPanel') }; },
    async callCloud(name, body) { requests.push({ name, body }); return { status: 'success', list: [] }; }
  };
  return { page, pending, scrolls, queries, notices, requests, load, flush() { while (pending.length) pending.shift()(); } };
}

const completeTemplate = { id: 't1', name: 'Saved template', questions: [{ id: 'q1', question: 'Original question', minValue: 0, startValue: 0, maxValue: 10, stepValue: 1 }] };

for (const last of ['rules', 'templates']) test('rule candidates never replace editable templates when ' + last + ' finish last', async () => {
  const h = harness(); const resolve = {};
  h.page.callCloud = name => new Promise(done => { resolve[name] = done; });
  const templates = h.page.loadTemplateList(), rules = h.page.loadRuleList();
  const finishTemplates = () => resolve.listScoreTemplates({ status: 'success', list: [structuredClone(completeTemplate)] });
  const finishRules = () => resolve.listRateRules({ status: 'success', rules: [], configurationCandidates: { templates: [{ id: 't1', name: 'Summary only' }] } });
  if (last === 'rules') { finishTemplates(); await templates; finishRules(); } else { finishRules(); await rules; finishTemplates(); }
  await Promise.all([templates, rules]);
  h.page.editTemplate({ currentTarget: { dataset: { index: '0' } } }); h.flush();
  assert.equal(h.page.data.templateForm.questions[0].question, 'Original question');
  assert.equal(h.page.data.ruleTemplateList[0].name, 'Summary only');
  assert.equal(h.queries[0].selector, '#scoring-template-editor');
  assert.equal(h.scrolls[0].scrollTop, 836);
  h.page.onRuleTemplateChange({ detail: { value: '0' } });
  assert.equal(h.page.data.ruleForm.clauseTemplateId, 't1');
  h.page.data.questionInputValues = { 0: { question: 'Unsaved old draft' } };
  h.page.editTemplate({ currentTarget: { dataset: { index: '0' } } });
  let saved;
  h.page.callCloud = async (name, body) => {
    if (name === 'saveScoreTemplate') saved = structuredClone(body);
    return { status: 'success', list: [completeTemplate] };
  };
  await h.page.saveTemplate();
  assert.equal(saved.questions[0].question, 'Original question');
  assert.equal(h.page.data.templateList[0].questions[0].question, saved.questions[0].question);
});

test('restricted template summary cannot replace an existing draft with a blank question', () => {
  const h = harness(), draft = h.page.data.templateForm;
  h.page.data.templateList = [{ id: 'restricted', name: 'Summary' }];
  h.page.editTemplate({ currentTarget: { dataset: { index: '0' } } }); h.flush();
  assert.equal(h.page.data.templateForm, draft); assert.equal(h.notices.length, 1); assert.equal(h.scrolls.length, 0);
});

test('activity event forwarding opens the selected draft and measures the child component editor', async () => {
  const h = harness(); h.page.data.activityList = [{ id: 'a1', name: 'Selected activity' }];
  await h.page.onActivityPanelAction({ detail: { name: 'editActivity', dataset: { index: '0' } } }); h.flush();
  assert.equal(h.page.data.activityForm.id, 'a1'); assert.equal(h.queries[0].owner, 'activityPanel');
  assert.equal(h.queries[0].selector, '#scoring-activity-editor'); assert.equal(h.scrolls.length, 1);
});

test('rule editor navigation retains the actual selected rule and ignores stale navigation after leaving the tab', () => {
  const h = harness(); h.page.data.ruleList = [{ id: 'r1', scorerDepartmentId: 'd1', clauses: [] }];
  h.page.editRule({ currentTarget: { dataset: { id: 'r1' } } }); h.flush();
  assert.equal(h.page.data.ruleForm.id, 'r1'); assert.equal(h.queries[0].selector, '#scoring-rule-editor');
  h.page.openNewRuleClauseEditor(); h.page.data.activeTab = 'templates'; h.flush();
  assert.equal(h.scrolls.length, 1);
  h.page.editRule({ currentTarget: { dataset: { id: 'r1' } } }); h.page._pageVisible = false; h.flush();
  assert.equal(h.scrolls.length, 1);
});

test('legacy rule template options remain available after reading full template directory', async () => {
  const h = harness(); h.page.data.authorizationEnforced = false;
  h.page.callCloud = async () => ({ status: 'success', list: [completeTemplate] });
  await h.page.loadTemplateList(); h.page.onRuleTemplateChange({ detail: { value: '0' } });
  assert.equal(h.page.data.ruleForm.clauseTemplateName, completeTemplate.name);
});

test('publication rule and clause editors each reveal their own editor instead of leaving the list onscreen', () => {
  const h = harness(); Object.assign(h.page, h.load('modules/publicationBehavior.js').methods);
  Object.assign(h.page.data, { activeTab: 'publications', publicationForm: { id: 'p', activityId: 'a' },
    publicationAccess: { update: true }, publicationTargetKind: 'person',
    pubViewRuleList: [{ id: 'v', granteeDepartmentId: 'd', granteeIdentityId: 'i', clauses: [{ scopeType: 'all_people' }] }],
    pubMeritRuleList: [{ id: 'm', granteeDepartmentId: 'd', granteeIdentityId: 'i', clauses: [{ scopeType: 'all_people' }] }] });
  h.page._publicationLoadedActivity = 'a';
  h.page.data.actionCapabilities['scoring.publications.update'] = true;
  for (const [method, dataset, anchor] of [
    ['editPubViewRule', { id: 'v' }, '#scoring-view-rule-editor'],
    ['editPubViewClause', { index: '0' }, '#scoring-view-clause-editor'],
    ['editPubMeritRule', { id: 'm' }, '#scoring-merit-rule-editor'],
    ['editPubMeritClause', { index: '0' }, '#scoring-merit-clause-editor']
  ]) {
    h.page[method]({ currentTarget: { dataset } }); h.flush();
    assert.equal(h.queries.at(-1).selector, anchor);
  }
});
