import { mockScoringActivities, expectScoringLocation } from './scoring-fixtures.js';
import { expect, test } from '@playwright/test';
import { mockApi } from './fixtures.js';
import copy from '../../src/locales/zh-CN/index.js';
import scoreCopy from '../../src/locales/zh-CN/shared/generated/subpackages/scoring/pages/score/score.js';
import feedback from '../../src/locales/zh-CN/shared/requestFeedback.js';
import extension from '../../src/locales/zh-CN/shared/scoringExtension.js';

const target = { id: 'assignment-target', assignmentId: 'assignment-target', name: 'Score target', department: 'Department', identity: 'Identity', isScored: false };
function form(score = '') {
  return { status: 'success', readOnly: false,
    currentActivity: { id: 'activity', name: 'Activity' },
    scorer: { id: 'person-scorer', assignmentId: 'assignment-scorer' }, target,
    rule: { templateConfigSignature: 'signature' },
    existingRecord: score === '' ? null : { id: 'record', revisionNumber: 1 },
    templateBundle: { name: 'Questions', questions: [{ id: 'q1', templateId: 'template', templateName: 'Questions',
      questionIndex: 1, question: 'Question', minValue: 0, maxValue: 10, startValue: 0, stepValue: 0.5, score }] } };
}

test('target card navigation submits the selected assignment and rereads saved scores', async ({ page }) => {
  await mockApi(page);
  await mockScoringActivities(page);
  let saved = '';
  const reads = [];
  await page.route('**/api/getRateTargets', route => route.fulfill({ json: { status: 'success', currentActivity: { id: 'activity', name: 'Activity' }, targets: [{ ...target, isScored: saved !== '' }] } }));
  await page.route('**/api/getScoreFormData', route => {
    reads.push(route.request().postDataJSON());
    return route.fulfill({ json: form(saved) });
  });
  await page.route('**/api/submitScoreRecord', route => {
    const body = route.request().postDataJSON();
    expect(body).toEqual({ clientRequestId: expect.any(String), scorerId: 'person-scorer', scorerAssignmentId: 'assignment-scorer',
      targetId: 'assignment-target', activityId: 'activity', activityName: 'Activity', templateConfigSignature: 'signature',
      answers: [{ questionIndex: 1, score: 8.5, isUnknown: false }], existingRecordId: '', existingRecordRevision: 0 });
    saved = body.answers[0].score;
    return route.fulfill({ json: { status: 'success' } });
  });
  await page.goto('/web/scoring/tasks?activityId=activity');
  await page.locator('.target-card').filter({ hasText: target.name }).click();
  await expectScoringLocation(page, '/web/scoring/fill/assignment-target', 'activity');
  await page.locator('.score-input').fill('8.5');
  await page.getByRole('button', { name: scoreCopy.copy_4d39b37cc5 }).click();
  await expectScoringLocation(page, '/web/scoring/tasks', 'activity');
  await expect(page.locator('.target-card')).toContainText(copy.scoring.scoreStatusScored);
  await expect(page.locator('.toast-layer').getByText(copy.scoring.submitDone)).toHaveCount(0);
  await page.locator('.target-card').filter({ hasText: target.name }).click();
  await expect(page.locator('.score-input')).toHaveValue('8.5');
  expect(reads).toEqual([{ targetId: target.id, activityId: 'activity' }, { targetId: target.id, activityId: 'activity' }]);
  await expect(page.getByText(copy.scoring.existingRecordNotice)).toHaveCount(0);
});

test('switching after submission keeps the selected activity on return and follows browser history', async ({ page }) => {
  await mockApi(page);
  await mockScoringActivities(page);
  const first = { id: 'activity', name: 'First' };
  const second = { id: 'second', name: 'Second', isCurrent: true };
  const selected = route => route.request().postDataJSON().activityId === second.id ? second : first;
  const reads = [];
  let saved = '';
  let release;
  const delayed = new Promise(resolve => { release = resolve; });
  await page.route('**/api/listAccessibleScoreActivities', route => route.fulfill({ json: { status: 'success', list: [first, second] } }));
  await page.route('**/api/getRateTargets', async route => {
    const currentActivity = selected(route);
    reads.push(currentActivity.id);
    if (currentActivity === second && reads.filter(id => id === second.id).length === 3) await delayed;
    return route.fulfill({ json: { status: 'success', currentActivity,
      targets: [{ ...target, name: currentActivity.name, isScored: currentActivity === first && saved !== '' }] } });
  });
  await page.route('**/api/getScoreFormData', route => route.fulfill({ json: { ...form(), currentActivity: selected(route) } }));
  await page.route('**/api/submitScoreRecord', route => {
    const body = route.request().postDataJSON();
    expect(body.activityId).toBe(first.id);
    saved = body.answers[0].score;
    return route.fulfill({ json: { status: 'success' } });
  });
  const card = page.locator('.target-card');
  const selector = page.locator('.scoring-directory .scoring-activity-select select');
  await page.goto('/web/scoring/tasks?activityId=activity&source=portal#tasks');
  await expect(card).toContainText(first.name);
  await card.click();
  await page.locator('.score-input').fill('8');
  await page.getByRole('button', { name: scoreCopy.copy_4d39b37cc5 }).click();
  await expect(card).toContainText(copy.scoring.scoreStatusScored);
  await selector.selectOption(second.id);
  await expect(card).toContainText(second.name);
  await card.click();
  await expectScoringLocation(page, '/web/scoring/fill/assignment-target', second.id);
  await expect(page.locator('.score-input')).toBeVisible();
  await page.locator('.shell-back').click();
  await expect(selector).toBeEnabled();
  await expect(card).toContainText(second.name);
  await expect(selector).toHaveValue(second.id);
  await expect(page).toHaveURL('/web/scoring/tasks?activityId=second&source=portal#tasks');
  await page.goBack();
  await expect(card).toContainText(first.name);
  await page.goForward();
  await expect.poll(() => reads.at(-1)).toBe(second.id);
  await page.goBack();
  await expect(card).toContainText(first.name);
  const response = page.waitForResponse(r => r.url().endsWith('/api/getRateTargets') && r.request().postDataJSON().activityId === second.id);
  release();
  await (await response).finished();
  await expect(selector).toHaveValue(first.id);
  await expect(card).toContainText(first.name);
  expect(reads).toEqual(['activity', 'activity', 'second', 'second', 'activity', 'second', 'activity']);
});

test('restoring an unknown answer ignores only its hidden temporary score', async ({ page }) => {
  await mockApi(page);
  await mockScoringActivities(page);
  const data = form(0);
  const questions = data.templateBundle.questions;
  questions.push({ ...questions[0], id: 'q2', questionIndex: 2, question: 'Another question', score: 8 });
  Object.assign(questions[0], { allowUnknown: true, isUnknown: true });
  await page.route('**/api/getRateTargets', route => route.fulfill({ json: { status: 'success', targets: [{ ...target, isScored: true }] } }));
  await page.route('**/api/getScoreFormData', route => route.fulfill({ json: data }));
  await page.goto('/web/scoring/tasks?activityId=activity');
  await page.locator('.target-card').click();
  const toggle = page.locator('.unknown-answer-button');
  const input = page.locator('.score-question').first().locator('.score-input');
  const other = page.locator('.score-question').last().locator('.score-input');
  const back = page.locator('.shell-back');
  const dialog = page.getByRole('dialog');
  await toggle.click();
  await input.fill('7');
  await toggle.click();
  await toggle.click();
  await expect(input).toHaveValue('7');
  await input.fill('0');
  await back.click();
  await expect(dialog).toContainText(scoreCopy.unsavedScoreLeaveWarning);
  await dialog.getByRole('button', { name: copy.common.cancel, exact: true }).click();
  await toggle.click();
  await other.fill('9');
  await back.click();
  await expect(dialog).toContainText(scoreCopy.unsavedScoreLeaveWarning);
  await dialog.getByRole('button', { name: copy.common.cancel, exact: true }).click();
  await other.fill('8.0');
  await back.click();
  await expect(page.locator('.target-card')).toBeVisible();
  await expectScoringLocation(page, '/web/scoring/tasks', 'activity');
  await expect(dialog).toHaveCount(0);
});

test('a confirmed score with a failed directory refresh shows the receipt exactly once', async ({ page }) => {
  await mockApi(page);
  await mockScoringActivities(page);
  let writes = 0;
  await page.route('**/api/getScoreFormData', route => route.fulfill({ json: form() }));
  await page.route('**/api/getRateTargets', route => route.fulfill({ json: { status: 'unavailable' } }));
  await page.route('**/api/submitScoreRecord', route => {
    expect(route.request().postDataJSON().targetId).toBe(target.id);
    writes++;
    return route.fulfill({ json: { status: 'success' } });
  });
  await page.goto('/web/scoring/fill/assignment-target?activityId=activity');
  await page.locator('.score-input').fill('8');
  await page.getByRole('button', { name: scoreCopy.copy_4d39b37cc5 }).click();
  await expectScoringLocation(page, '/web/scoring/tasks', 'activity');
  await expect(page.locator('.toast-layer').getByText(copy.scoring.submitDone)).toBeVisible();
  await expect(page.getByRole('button', { name: scoreCopy.retryLoad })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: scoreCopy.retryLoad })).toBeVisible();
  await expect(page.locator('.toast')).toHaveCount(0);
  expect(writes).toBe(1);
});

test('failed target reads show a retry instead of a false empty directory', async ({ page }) => {
  await mockApi(page);
  await mockScoringActivities(page);
  let count = 0;
  await page.route('**/api/getRateTargets', route => route.fulfill({ json: ++count === 1
    ? { status: 'unavailable', message: 'Directory unavailable' }
    : { status: 'success', currentActivity: { name: 'Activity' }, targets: [target] } }));
  await page.goto('/web/scoring/tasks?activityId=activity');
  await expect(page.getByText(feedback.readFailed)).toBeVisible();
  await expect(page.getByText('Directory unavailable')).toHaveCount(0);
  await expect(page.getByText(copy.scoring.activityEmpty, { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: scoreCopy.retryLoad }).click();
  await expect(page.getByText(target.name)).toBeVisible();
});

test('parallel directory and publication failures share one retry and recover each failed read', async ({ page }, info) => {
  await mockApi(page);
  await mockScoringActivities(page);
  const reads = { getRateTargets: 0, getPublicResults: 0, getPublicMeritList: 0 };
  for (const name of Object.keys(reads)) {
    await page.route('**/api/' + name, route => route.fulfill({ json: ++reads[name] === 1
      ? { status: 'unavailable' } : name === 'getRateTargets' ? { status: 'success', targets: [target] } : { status: 'not_published' } }));
  }
  await page.goto('/web/scoring/tasks?activityId=activity');
  const notice = page.getByRole('alert');
  await expect(notice.locator('strong')).toHaveCount(3);
  await expect(notice.locator('.notice-line')).toHaveText([feedback.readFailed]);
  await expect(page.locator('.scoring-stats, .targets-card')).toHaveCount(0);
  const retry = page.getByRole('button', { name: scoreCopy.retryLoad, exact: true });
  await expect(retry).toHaveCount(1);
  await expect(notice).toHaveCSS('opacity', '1');
  await page.screenshot({ path: info.outputPath('one-retry.png'), animations: 'disabled' });
  await retry.click();
  await expect(page.getByText(target.name)).toBeVisible();
  await expect(notice).toHaveCount(0);
  expect(Object.values(reads)).toEqual([2, 2, 2]);
});

test('form load retry stays on page and draft navigation can be cancelled', async ({ page }) => {
  await mockApi(page);
  await mockScoringActivities(page);
  await page.route('**/api/getRateTargets', route => route.fulfill({ json: { status: 'success', currentActivity: { name: 'Activity' }, targets: [target] } }));
  let count = 0;
  await page.route('**/api/getScoreFormData', route => route.fulfill({ json: ++count === 1
    ? { status: 'unavailable', message: 'Form unavailable' } : form(5) }));
  await page.goto('/web/scoring/tasks?activityId=activity');
  await page.locator('.target-card').filter({ hasText: target.name }).click();
  await expect(page.getByText(copy.scoring.loadFailed)).toBeVisible();
  await expect(page.getByText('Form unavailable')).toHaveCount(0);
  await page.getByRole('button', { name: scoreCopy.retryLoad }).click();
  const input = page.locator('.score-input');
  await input.fill('7');
  await page.locator('.shell-back').click();
  await expect(page.getByRole('dialog')).toContainText(scoreCopy.unsavedScoreLeaveWarning);
  await page.getByRole('dialog').getByRole('button', { name: copy.common.cancel, exact: true }).click();
  await expect(input).toHaveValue('7');
  await expect(page).toHaveTitle(copy.scoring.fillTitle);
  await input.fill('5.0');
  await page.locator('.shell-back').click();
  await expectScoringLocation(page, '/web/scoring/tasks', 'activity');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});


test('a concurrent first submission leaves the draft intact until the scorer confirms leaving', async ({ page }) => {
  await mockApi(page);
  await mockScoringActivities(page);
  let reads = 0, writes = 0;
  await page.route('**/api/getScoreFormData', route => route.fulfill({json:form(++reads === 1 ? '' : 4)}));
  await page.route('**/api/submitScoreRecord', route => {
    writes++;
    return route.fulfill({json:{status:'score_revision_conflict'}});
  });
  await page.goto('/web/scoring/fill/assignment-target?activityId=activity');
  const input = page.locator('.score-input');
  await input.fill('9');
  await page.locator('.keyboard-actions .btn-primary').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('alert')).toHaveText(copy.scoring.revisionConflict);
  await dialog.getByRole('button', { name: copy.common.cancel, exact: true }).click();
  await expect(input).toHaveValue('9');
  await expect(input).toBeDisabled();
  await expect(page.locator('.score-keyboard')).toHaveCount(0);
  await expect(page.getByRole('button',{name:scoreCopy.copy_4d39b37cc5,exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:copy.scoring.actionBackToTasks,exact:true}).click();
  await expect(dialog).toContainText(scoreCopy.unsavedScoreLeaveWarning);
  await dialog.getByRole('button', { name: copy.common.cancel, exact: true }).click();
  await expect(input).toHaveValue('9');
  expect([reads,writes]).toEqual([1,1]);
});

test('revision review merges separate edits and requires consent to replace a conflicting score', async ({ page }, info) => {
  await mockApi(page);
  await mockScoringActivities(page);
  const review = extension.scoreReview;
  const writes = [];
  let reads = 0;
  await page.route('**/api/getRateTargets', route => route.fulfill({ json: {
    status: 'success', currentActivity: { id: 'activity', name: 'Activity' }, targets: [target]
  } }));
  await page.route('**/api/getScoreFormData', route => {
    const original = ++reads === 1;
    const result = form(original ? 8 : 4);
    result.existingRecord = { ...result.existingRecord, templateConfigSignature: 'signature', revisionNumber: original ? 1 : 2 };
    const [first] = result.templateBundle.questions;
    Object.assign(first, { isUnknown: false, globalQuestionIndex: 1 });
    result.templateBundle.questions.push(
      { ...first, id: 'q2', questionIndex: 2, globalQuestionIndex: 2, question: 'Question 2', score: original ? 5 : 0,
        isUnknown: !original, allowUnknown: true },
      { ...first, id: 'q3', questionIndex: 3, globalQuestionIndex: 3, question: 'Question 3', score: 10 }
    );
    return route.fulfill({ json: result });
  });
  await page.route('**/api/submitScoreRecord', route => {
    writes.push(route.request().postDataJSON());
    return route.fulfill({ json: { status: writes.length === 1 ? 'score_revision_conflict' : 'success' } });
  });
  await page.goto('/web/scoring/fill/assignment-target?activityId=activity');
  const inputs = page.locator('.score-input');
  const submit = page.locator('.keyboard-actions .btn-primary');
  const dialog = page.getByRole('dialog');
  const action = name => dialog.getByRole('button', { name, exact: true }).click();
  await inputs.nth(1).fill('0');
  await inputs.last().fill('7');
  await submit.click();
  await expect(dialog).toContainText(review.conflict);
  await dialog.screenshot({ path: info.outputPath('score-revision-conflict.png'), scale: 'css' });
  expect([reads, writes.length]).toEqual([1, 1]);
  expect(writes[0]).toMatchObject({ existingRecordId: 'record', existingRecordRevision: 1, checkRecordRevision: true });
  await action(copy.common.cancel);
  await expect(inputs.nth(1)).toBeDisabled();
  await page.getByRole('button', { name: review.check, exact: true }).click();
  await expect(dialog).toContainText(review.ready);
  await action(copy.common.confirm);
  await expect(inputs.nth(0)).toHaveValue('4');
  await expect(inputs.nth(1)).toHaveValue('0');
  await expect(inputs.nth(2)).toHaveValue('7');
  const compared = page.locator('.score-question').nth(1).getByRole('status');
  await expect(compared).toContainText(extension.unknownRatio.fill.selected);
  await expect(compared).toContainText(scoreCopy.scoreValue.replace('{value}', '0'));
  await expect(compared).toBeInViewport({ ratio: 1 });
  await expect.poll(() => compared.evaluate(element => {
    const title = element.closest('.score-question').querySelector('.ui-question-title').getBoundingClientRect();
    const header = document.querySelector('.shell-bar').getBoundingClientRect();
    const keys = document.querySelector('.score-keyboard').getBoundingClientRect();
    return title.top >= header.bottom && (keys.left > title.right || element.getBoundingClientRect().bottom <= keys.top);
  })).toBe(true);
  await page.screenshot({ path: info.outputPath('score-revision-compare.png'), scale: 'css' });
  await submit.click();
  await expect(dialog).toContainText(review.confirm.replace('{count}', '1'));
  await action(copy.common.cancel);
  expect([reads, writes.length]).toEqual([2, 1]);
  await submit.click();
  await action(copy.common.confirm);
  await expectScoringLocation(page, '/web/scoring/tasks', 'activity');
  expect(writes).toHaveLength(2);
  expect(writes[1]).toMatchObject({ existingRecordId: 'record', existingRecordRevision: 2, checkRecordRevision: true,
    answers: [{ score: 4, isUnknown: false }, { score: 0, isUnknown: false }, { score: 7, isUnknown: false }] });
  expect(writes[1].clientRequestId).not.toEqual(writes[0].clientRequestId);
});

test('lost score responses only reread the original activity and matching complete answers', async ({ page }, info) => {
  await mockApi(page);
  await mockScoringActivities(page);
  await page.route('**/api/getRateTargets', route => route.fulfill({json:{status:'success',currentActivity:{id:'activity',name:'Activity'},targets:[target]}}));
  const reads = [], writes = [];
  const variants = ['initial', 'otherScore', 'otherUnknown', 'wrongTarget', 'wrongActivity', 'incomplete', 'stale', 'confirmed'];
  await page.route('**/api/getScoreFormData', route => {
    const mode = variants[reads.length];
    reads.push(route.request().postDataJSON());
    const result = form(mode === 'initial' ? 5 : mode === 'otherScore' ? 4 : 9);
    const first = result.templateBundle.questions[0];
    first.isUnknown = false;
    if (mode !== 'incomplete') result.templateBundle.questions.push({
      ...first, questionIndex:2, id:'q2', question:'Question 2', score:0, allowUnknown:true,
      isUnknown:mode !== 'initial' && mode !== 'otherUnknown'
    });
    if (mode !== 'initial' && mode !== 'stale') result.existingRecord.revisionNumber = 2;
    if (mode === 'wrongTarget') result.target = {...target, assignmentId:'other'};
    if (mode === 'wrongActivity') result.currentActivity.id = 'other';
    return route.fulfill({json:result});
  });
  await page.route('**/api/submitScoreRecord', route => {
    writes.push(route.request().postDataJSON());
    return route.abort('connectionreset');
  });
  await page.goto('/web/scoring/fill/assignment-target?activityId=activity');
  await page.locator('.score-input').first().fill('9');
  await page.locator('.unknown-answer-button').click();
  await page.locator('.keyboard-actions .btn-primary').click();
  const dialog = page.getByRole('dialog');
  for (const variant of variants.slice(1,-1)) {
    await expect(dialog.getByRole('alert')).toHaveText(feedback.writeResultUnknown);
    await expect(dialog.getByRole('alert')).toBeInViewport();
    await expect(page.locator('.score-input')).toHaveValue('9');
    await expect(page.locator('.unknown-answer-button')).toHaveAttribute('aria-pressed','true');
    expect(writes).toHaveLength(1);
    if (variant === 'otherScore') {
      await dialog.screenshot({path:info.outputPath('pending-score.png'),scale:'css'});
      await dialog.getByRole('button',{name:copy.common.cancel,exact:true}).click();
      await expect(page.locator('.score-input')).toBeDisabled();
      await expect(page.locator('.score-keyboard')).toHaveCount(0);
      await expect(page.getByRole('button',{name:scoreCopy.copy_4d39b37cc5,exact:true})).toHaveCount(0);
      await page.getByRole('button',{name:feedback.refreshAction,exact:true}).click();
    } else await dialog.getByRole('button',{name:feedback.refreshAction,exact:true}).click();
  }
  await expectScoringLocation(page, '/web/scoring/tasks', 'activity');
  expect(writes).toHaveLength(1);
  expect(reads).toEqual(variants.map(() => ({activityId:'activity',targetId:target.id})));
});
