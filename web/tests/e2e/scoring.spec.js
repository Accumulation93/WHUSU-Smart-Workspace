import scoreCopy from '../../src/locales/zh-CN/shared/generated/subpackages/scoring/pages/score/score.js';
import { expectScoringLocation } from './scoring-fixtures.js';
import { expect, test } from '@playwright/test';
import copy from '../../src/locales/zh-CN/index.js';
import homeCopy from '../../src/locales/zh-CN/shared/home.js';
import { STORED_PASSPHRASE, STORED_STUDENT_ID } from './fixtures.js';
import extension from '../../src/locales/zh-CN/shared/scoringExtension.js';

const WEB_BASE = '/web';

const SESSION = {
  status: 'success',
  context: {
    contextId: 'ctx-1',
    organizationId: 'org-1',
    organizationName: '测试组织',
    role: 'user',
    name: '测试用户',
    assignmentId: 'assignment-1',
    assignmentLabel: '综合事务 · 办公室',
    identityName: '综合事务'
  },
  contexts: [],
  workContexts: [],
  organizations: [],
  user: { name: '测试用户' },
  activeRole: 'user',
  activeOrg: { id: 'org-1', name: '测试组织' },
  systemTimezoneOffset: 8,
  timezoneConfigVersion: '1'
};

const TARGET = {
  id: 'hr-2',
  assignmentId: 'assignment-2',
  name: '张同学',
  department: '办公室',
  identity: '综合事务',
  workGroup: '',
  isScored: false,
  scoreStatus: 'pending'
};

const SCORED_TARGET = Object.assign({}, TARGET, { id: 'hr-3', name: '李同学', isScored: true, scoreStatus: 'scored' });

function scoreForm() {
  return {
    status: 'success',
    readOnly: false,
    scorer: { id: 'hr-1', assignmentId: 'assignment-1', name: '测试用户' },
    target: { id: 'hr-2', assignmentId: 'assignment-2', name: '张同学', department: '办公室', identity: '综合事务' },
    currentActivity: { id: 'activity-1', name: '2026 年度考核', participantGranularity: 'assignment' },
    existingRecord: null,
    rule: { id: 'rule-1', templateConfigSignature: 'sig-1' },
    templateBundle: {
      name: '工作表现',
      templates: [],
      questions: [
        {
          id: 'tpl-1_1',
          templateId: 'tpl-1',
          templateName: '工作表现',
          templateWeight: 1,
          questionIndex: 1,
          question: '工作完成情况',
          scoreLabel: '得分',
          minValue: 0,
          startValue: 0,
          maxValue: 10,
          stepValue: 0.5,
          score: ''
        },
        {
          id: 'tpl-1_2',
          templateId: 'tpl-1',
          templateName: '工作表现',
          templateWeight: 1,
          questionIndex: 2,
          question: '协作配合情况',
          scoreLabel: '得分',
          minValue: 0,
          startValue: 0,
          maxValue: 10,
          stepValue: 0.5,
          score: ''
        }
      ]
    }
  };
}

async function mockScoring(page, options) {
  const settings = options || {};
  const calls = [];
  await page.route('**/api/**', async (route) => {
    const request = route.request();
    const apiName = new URL(request.url()).pathname.replace('/api/', '');
    let body = {};
    try {
      body = request.postDataJSON() || {};
    } catch (_) {
      body = {};
    }
    calls.push({ name: apiName, body });
    const reply = (payload, status) => route.fulfill({
      status: status || 200,
      contentType: 'application/json',
      body: JSON.stringify(payload)
    });
    if (apiName === 'auth/contexts') return reply(SESSION);
    // 登录成功必须返回 login_success，页面据此进入门户。
    if (apiName === 'auth/password/session') {
      return reply(Object.assign({}, SESSION, { status: 'login_success' }));
    }
    if (apiName === 'listAccessibleScoreActivities') return reply({ status: 'success', list: [{ id: 'activity-1', name: '2026 年度考核', targetKind: 'person', isCurrent: true }] });
    if (apiName === 'getCurrentScoreActivity') return reply({ status: 'success', activity: { id: 'activity-1', name: '2026 年度考核' } });
    if (apiName === 'getRateTargets') {
      return reply({
        status: 'success',
        scorer: { id: 'hr-1' },
        rule: { id: 'rule-1' },
        currentActivity: { id: 'activity-1', name: '2026 年度考核' },
        targets: settings.emptyTargets ? [] : [TARGET, SCORED_TARGET]
      });
    }
    if (apiName === 'getScoreFormData') return reply(settings.form || scoreForm());
    if (apiName === 'submitScoreRecord' && settings.submitResponse) return reply(settings.submitResponse);
    return reply({ status: 'success' });
  });
  return calls;
}

async function login(page) {
  await page.goto(`${WEB_BASE}/login`);
  await page.getByLabel(copy.login.studentId).fill(STORED_STUDENT_ID);
  await page.getByLabel(copy.login.passphrase).fill(STORED_PASSPHRASE);
  await page.getByRole('button', { name: copy.login.loginAction }).click();
  await expect(page).toHaveURL(new RegExp(`${WEB_BASE}/portal$`));
}

test('评分任务列出待评与已评对象', async ({ page }) => {
  await mockScoring(page);
  await login(page);

  await page.goto(`${WEB_BASE}/scoring/tasks`);
  await expect(page.getByRole('combobox')).toBeVisible();
  await expect(page.getByRole('combobox')).toHaveValue('activity-1');
  await expect(page.getByRole('combobox').locator('option:checked')).toHaveText('2026 年度考核');
  await expect(page.getByText('张同学')).toBeVisible();
  await expect(page.locator('.target-card').getByText(copy.scoring.scoreStatusPending)).toBeVisible();
  await expect(page.getByText(copy.scoring.scoreStatusScored).first()).toBeVisible();
  await expect(page.locator('.target-card')).toHaveCount(2);
  await expect(page.getByText(copy.scoring.actionRewriteScore)).toHaveCount(0);
});

test('没有评分对象时给出空状态', async ({ page }) => {
  await mockScoring(page, { emptyTargets: true });
  await login(page);

  await page.goto(`${WEB_BASE}/scoring/tasks`);
  await expect(page.getByText(homeCopy.text.noVisibleTargets)).toBeVisible();
});

test('评分填写按题目校验并与服务端约定一致', async ({ page }) => {
  const calls = await mockScoring(page);
  await login(page);

  await page.goto(`${WEB_BASE}/scoring/fill/hr-2`);
  await expect(page.getByRole('heading', { name: '张同学' })).toBeVisible();
  await expect(page.getByText('工作完成情况', { exact: false })).toBeVisible();

  await expect(page.locator('.score-question .score-rule-line').first()).toContainText(extension.unknownRatio.fill.questionWeight + '1');
  await expect(page.locator('.score-question .ui-static-badge--index')).toHaveText(['1', '2']);
  await expect(page.locator('.score-question .ui-static-badge--score').first()).toHaveText(scoreCopy.scoreValue.replace('{value}', 10));
  const layout = await page.locator('.score-question').evaluateAll(cards => {
    const first=cards[0];
    const size=selector=>parseFloat(getComputedStyle(first.querySelector(selector)).fontSize);
    return {
      title:size('.list-row-title'), description:size('.score-description-text'),
      gap:cards[1].getBoundingClientRect().top-first.getBoundingClientRect().bottom,
      previous:parseFloat(getComputedStyle(first.parentElement).getPropertyValue('--ui-list-gap'))
    };
  });
  expect(layout.description).toBeLessThan(layout.title);
  expect(layout.gap).toBeGreaterThan(layout.previous);
  await expect(page.locator('.score-question .score-rule-line').first().locator('span').last()).toHaveText(scoreCopy.scoreStep(0.5));

  // 未填写完整时不得提交
  await page.getByRole('button', { name: scoreCopy.copy_4d39b37cc5 }).click();
  await expect(page.getByText(copy.scoring.questionRequired)).toBeVisible();
  expect(calls.filter((call) => call.name === 'submitScoreRecord')).toHaveLength(0);

  // 超出上限也要拦下
  const inputs = page.locator('.score-input');
  await inputs.nth(0).fill('20');
  await inputs.nth(1).fill('8');
  await page.getByRole('button', { name: scoreCopy.copy_4d39b37cc5 }).click();
  await expect(page.getByText(copy.scoring.questionRange.replace('{0}', '1').replace('{1}', '0').replace('{2}', '10'), { exact: true })).toBeVisible();

  // 合法分值与步长可以提交
  await inputs.nth(0).fill('9.5');
  await page.getByRole('button', { name: scoreCopy.copy_4d39b37cc5 }).click();
  await expectScoringLocation(page, `${WEB_BASE}/scoring/tasks`, 'activity-1');

  const submits = calls.filter((call) => call.name === 'submitScoreRecord');
  expect(submits).toHaveLength(1);
  expect(submits[0].body.activityId).toBe('activity-1');
  expect(submits[0].body.templateConfigSignature).toBe('sig-1');
  expect(submits[0].body.answers).toEqual([
    { questionIndex: 1, score: 9.5, isUnknown: false },
    { questionIndex: 2, score: 8, isUnknown: false }
  ]);
});

test('离散评分题只显示完整可选分数，不接受数字键盘输入', async ({ page }) => {
  const form = scoreForm();
  form.templateBundle.questions[0] = {
    ...form.templateBundle.questions[0],
    minValue: 0, startValue: 0, maxValue: 8, stepValue: 1,
    scoreOptions: [0, 2, 3, 5, 8], allowUnknown: true
  };
  form.templateBundle.questions[1] = {
    ...form.templateBundle.questions[1],
    scoreOptions: []
  };
  const calls = await mockScoring(page, { form });
  await login(page);
  await page.goto(`${WEB_BASE}/scoring/fill/hr-2`);
  await expect(page.getByText(extension.scoreOptions.template.preview({ scores: '0、2、3、5、8' }))).toBeVisible();
  const options = page.locator('.score-question').first().locator('.discrete-score-option');
  await expect(options).toHaveText(['0', '2', '3', '5', '8']);
  await expect(page.locator('.score-keyboard')).toHaveCount(0);
  await options.filter({ hasText: '3' }).click();
  await page.locator('.score-input').fill('8');
  await page.getByRole('button', { name: scoreCopy.copy_4d39b37cc5 }).first().click();
  const submissions = () => calls.filter(call => call.name === 'submitScoreRecord');
  await expect.poll(submissions).toHaveLength(1);
  const [submit] = submissions();
  expect(submit).toBeTruthy();
  expect(submit.body.answers).toEqual([{ questionIndex: 1, score: 3, isUnknown: false }, { questionIndex: 2, score: 8, isUnknown: false }]);

  await page.goto(`${WEB_BASE}/scoring/fill/hr-2`);
  await page.getByRole('button', { name: extension.unknownRatio.fill.select, exact: true }).first().click();
  await page.locator('.score-input').fill('8');
  await page.getByRole('button', { name: scoreCopy.copy_4d39b37cc5 }).first().click();
  await expect.poll(submissions).toHaveLength(2);
  expect(submissions().at(-1).body.answers[0]).toEqual({ questionIndex: 1, score: 0, isUnknown: true });
});

test('离散评分题的“不了解”可以直接切换回可选分数', async ({ page }) => {
  const form = scoreForm();
  form.templateBundle.questions[0] = {
    ...form.templateBundle.questions[0],
    minValue: 2, startValue: 2, maxValue: 8, stepValue: 1,
    scoreOptions: [2, 3, 5, 8], allowUnknown: true
  };
  const calls = await mockScoring(page, { form });
  await login(page);
  await page.goto(`${WEB_BASE}/scoring/fill/hr-2`);
  const question = page.locator('.score-question').first();
  const options = question.locator('.discrete-score-option');
  await question.getByRole('button', { name: extension.unknownRatio.fill.select, exact: true }).click();
  await expect(options).toHaveCount(4);
  await expect(options.first()).toBeVisible();
  await options.filter({ hasText: '5' }).click();
  await expect(question.getByRole('button', { name: extension.unknownRatio.fill.select, exact: true })).toBeVisible();
  await expect(options.filter({ hasText: '5' })).toHaveAttribute('aria-pressed', 'true');
  await page.locator('.score-input').fill('8');
  await page.getByRole('button', { name: scoreCopy.copy_4d39b37cc5 }).first().click();
  const submissions = () => calls.filter(call => call.name === 'submitScoreRecord');
  await expect.poll(submissions).toHaveLength(1);
  const [regular] = submissions();
  expect(regular.body.answers[0]).toEqual({ questionIndex: 1, score: 5, isUnknown: false });

  await page.reload();
  await page.locator('.score-question').first()
    .getByRole('button', { name: extension.unknownRatio.fill.select, exact: true }).click();
  await page.locator('.score-input').fill('8');
  await page.getByRole('button', { name: scoreCopy.copy_4d39b37cc5 }).first().click();
  await expect.poll(submissions).toHaveLength(2);
  const unknown = submissions().at(-1);
  expect(unknown.body.answers[0]).toEqual({ questionIndex: 1, score: 0, isUnknown: true });
});

test('unknown answers exclude their maximum and reopening never preselects a zero', async ({ page }) => {
  const form = scoreForm();
  const [first, second] = form.templateBundle.questions;
  Object.assign(first, { allowUnknown: true, isUnknown: true, score: '0' });
  Object.assign(second, { templateId: 'tpl-2', allowUnknown: true, questionWeight: 2, score: '0' });
  await mockScoring(page, { form });
  await login(page);
  await page.goto(`${WEB_BASE}/scoring/fill/hr-2`);
  const absent = page.getByText(extension.unknownRatio.fill.notScored, { exact: true });
  const total = page.locator('.score-summary .score-summary-value').last();
  const line = (value, max) => scoreCopy.scoreRatio.replace('{value}', value).replace('{max}', max);
  await expect(page.getByText(scoreCopy.copy_3e5a801039, { exact: true })).toHaveCount(2);
  await expect(absent).toHaveCount(2);
  await expect(page.locator('.score-summary-value').filter({ hasText: line(0, 20) })).toHaveCount(3);
  await expect(total).toHaveText(line(0, 20) + scoreCopy.unknownCountNote(1));
  const questions = page.locator('.score-question');
  await questions.last().locator('.unknown-answer-button').click();
  await expect(absent).toHaveCount(5);
  await expect(total).toHaveText(extension.unknownRatio.fill.notScored + scoreCopy.unknownCountNote(2));
  await questions.first().locator('.unknown-answer-button').click();
  await expect(questions.first().locator('.score-input')).toHaveValue('');
  await expect(absent).toHaveCount(2);
  await expect(page.getByText(line(scoreCopy.incompleteScore, 10), { exact: true })).toHaveCount(3);
  await expect(total).toHaveText(line(scoreCopy.incompleteScore, 10) + scoreCopy.unknownCountNote(1));
  await questions.first().locator('.score-input').fill('7');
  await expect(total).toHaveText(line(7, 10) + scoreCopy.unknownCountNote(1));
  await questions.last().locator('.unknown-answer-button').click();
  await expect(total).toHaveText(line(7, 30));
  await expect(page.locator('.score-summary-note')).toHaveCount(0);
});

test('score totals count the full maximum for blanks and invalid drafts and show zero only after completion', async ({page}) => {
  await mockScoring(page, {form:scoreForm()});
  await login(page);
  await page.goto(`${WEB_BASE}/scoring/fill/hr-2`);
  const total = page.locator('.score-summary .score-summary-value');
  const inputs = page.locator('.score-input');
  const ratio = value => scoreCopy.scoreRatio.replace('{value}', value).replace('{max}', 20);
  await expect(total).toHaveText(ratio(scoreCopy.incompleteScore));
  await expect(page.getByText(scoreCopy.copy_3e5a801039, { exact: true })).toHaveCount(0);
  await inputs.first().fill('0');
  await expect(total).toHaveText(ratio(scoreCopy.incompleteScore));
  await inputs.last().fill('15');
  await expect(total).toHaveText(ratio(scoreCopy.incompleteScore));
  await inputs.last().fill('0');
  await expect(total).toHaveText(ratio(0));
  await inputs.first().fill('8');
  await expect(total).toHaveText(ratio(8));
  await inputs.last().fill('');
  await expect(total).toHaveText(ratio(scoreCopy.incompleteScore));
  await expect(page.locator('.score-summary-value')).toHaveCount(1);
  await expect(page.locator('.score-summary-note, .unknown-answer-button')).toHaveCount(0);
});

test('historical answers without a template do not make the original score look like the maximum', async ({page}) => {
  const form = scoreForm();
  form.readOnly = true;
  form.readOnlyReason = 'historical_snapshot_degraded';
  form.templateBundle.degraded = true;
  Object.assign(form.templateBundle.questions[0], { score: '7', maxValue: 7 });
  Object.assign(form.templateBundle.questions[1], { score: '0', isUnknown: true });
  await mockScoring(page, {form});
  await login(page);
  await page.goto(`${WEB_BASE}/scoring/fill/hr-2`);
  await expect(page.locator('.score-question .value')).toHaveText([
    scoreCopy.scoreValue.replace('{value}', 7), extension.unknownRatio.fill.selected
  ]);
  await expect(page.locator('.score-question .soft, .score-summary-value, .score-summary')).toHaveCount(0);
  await expect(page.locator('.score-question .ui-static-badge--score')).toHaveCount(0);
});

test('评分页显示规则级比例并说明累计超限的适用范围', async ({ page }) => {
  const form = scoreForm();
  form.rule.unknownRatioPolicies = [
    { policyId: 'p-clause', scopeType: 'clause_templates', clauseId: 'c-1', templateIds: ['tpl-1'], maxPercent: 20 },
    { policyId: 'p-total', scopeType: 'scorer_total', clauseId: '', templateIds: ['tpl-1'], maxPercent: 25 }
  ];
  form.templateBundle.questions[0] = { ...form.templateBundle.questions[0], allowUnknown: true };
  const submitResponse = {
    status: 'unknown_ratio_exceeded', scopeType: 'scorer_total',
    unknownCount: 2, unknownEligibleCount: 4, unknownPercent: 50, unknownRatioLimit: 25
  };
  await mockScoring(page, { form, submitResponse });
  await login(page);
  await page.goto(`${WEB_BASE}/scoring/fill/hr-2`);
  await expect(page.getByText(extension.unknownRatio.results.applicableLimitsTitle, { exact: true })).toBeVisible();
  await expect(page.getByText(extension.unknownRatio.scopes.clause_templates + ' ≤ 20%', { exact: true })).toBeVisible();
  await page.locator('.score-question').first()
    .getByRole('button', { name: extension.unknownRatio.fill.select, exact: true }).click();
  await page.locator('.score-question').nth(1).locator('.score-input').fill('5');
  await page.getByRole('button', { name: scoreCopy.copy_4d39b37cc5 }).first().click();
  await expect(page.getByText(extension.unknownRatio.fill.exceeded.scorer_total({
    unknownCount: 2, eligibleCount: 4, actualPercent: 50, limitPercent: 25
  }), { exact: true })).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: copy.common.confirm }).click();
  await expect(page.locator('.score-question').nth(1)).toHaveClass(/score-question-current/);
});

test('template quota selects an applicable unknown answer only after dismissal and preserves the revision', async ({page}) => {
  const form = scoreForm();
  const [first, second] = form.templateBundle.questions;
  form.existingRecord = { id: 'saved', revisionNumber: 2, templateConfigSignature: 'sig-1' };
  form.templateBundle.questions = [
    { ...first, allowUnknown: true, isUnknown: true, score: 0 },
    { ...second, allowUnknown: false, score: 8 },
    { ...first, id: 'B-1', templateId: 'B', templateName: 'Beta', allowUnknown: true, score: 7 },
    { ...second, id: 'B-2', templateId: 'B', templateName: 'Beta', allowUnknown: true, score: 9 }
  ];
  form.rule.unknownRatioPolicies = [{ policyId: 'only-b', scopeType: 'clause_templates', templateIds: ['B'], maxPercent: 40 }];
  const settings = { form, submitResponse: {
    status: 'unknown_ratio_exceeded', scopeType: 'clause_templates', policyId: 'only-b',
    selectedTemplateIds: ['B'], templateName: 'Beta', unknownCount: 1, unknownEligibleCount: 2,
    unknownPercent: 50, unknownRatioLimit: 40
  } };
  const calls = await mockScoring(page, settings);
  await login(page);
  await page.goto(`${WEB_BASE}/scoring/fill/hr-2`);
  const list = page.locator('.score-question');
  await expect(list.nth(1).locator('.unknown-answer-button')).toHaveCount(0);
  await list.nth(2).locator('.unknown-answer-button').click();
  await expect(list.nth(3)).toHaveClass(/score-question-current/);
  const submit = page.locator('.keyboard-actions .btn-primary');
  await submit.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Beta');
  await expect(list.nth(3)).toHaveClass(/score-question-current/);
  await dialog.getByRole('button', { name: copy.common.confirm }).click();
  await expect(list.nth(2)).toHaveClass(/score-question-current/);
  await expect(list.nth(2).locator('.unknown-answer-button')).toBeFocused();
  const writes = () => calls.filter(call => call.name === 'submitScoreRecord');
  expect(writes()).toHaveLength(1);
  settings.submitResponse = { status: 'success', updated: true };
  await list.nth(2).locator('.unknown-answer-button').click();
  await list.nth(2).locator('.score-input').fill('0');
  await submit.click();
  await expectScoringLocation(page, `${WEB_BASE}/scoring/tasks`, 'activity-1');
  expect(writes()).toHaveLength(2);
  expect(writes()[1].body).toMatchObject({
    existingRecordId: 'saved', existingRecordRevision: 2,
    answers: [{ score: 0, isUnknown: true }, { score: 8, isUnknown: false },
      { score: 0, isUnknown: false }, { score: 9, isUnknown: false }]
  });
});
