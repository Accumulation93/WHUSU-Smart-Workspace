import { expect, test } from '@playwright/test';
import copy from '../../src/locales/zh-CN/index.js';
import labels from '../../src/locales/zh-CN/shared/auditConditions.js';
import signing from '../../src/locales/zh-CN/shared/auditSigning.js';
import feedback from '../../src/locales/zh-CN/shared/requestFeedback.js';
import detailCopy from '../../src/locales/zh-CN/shared/generated/subpackages/audit/pages/submissionDetail/submissionDetail.js';
import { CURRENT_CONTEXT, mockApi, submissionDetail } from './fixtures.js';

const detail = submissionDetail();
const named = { conditionType: 'person', personNames: [detail.events[1].operatorName, CURRENT_CONTEXT.name] };
const scope = { conditionType: 'identity_scope', natureIds: null, departmentScope: 'own', workGroupScope: 'all',
  identityScope: 'specific', identityNames: [CURRENT_CONTEXT.identityName] };
const steps = [
  { stepIndex: 1, actionType: 'pass', name: detail.steps[0].stepName, conditionFacts: [named] },
  { stepIndex: 2, actionType: 'either', name: detail.steps[1].stepName, conditionFacts: [scope, { conditionType: 'submitter' }] }
];

async function fill(page) {
  await page.goto('/web/audit/create');
  await page.getByLabel(copy.audit.createTitleLabel).fill('Demo');
  await page.setInputFiles('input[type="file"]', {
    name: 'application.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 test')
  });
  await expect(page.getByText('application.pdf')).toBeVisible();
  return page.getByRole('button', { name: copy.audit.createSubmit, exact: true });
}

test('step preview separates requirements, groups and people and does not leak raw IDs', async ({ page }, info) => {
  if (info.project.name === 'phone') await page.setViewportSize({ width: 320, height: 568 });
  await mockApi(page);
  await page.route('**/api/previewTemplateSteps', route => route.fulfill({ json: { status: 'success', steps } }));
  await page.goto('/web/audit/create');
  const preview = page.locator('.audit-preview');
  await expect(preview.locator('li')).toHaveCount(2);
  await expect(preview.locator('li :is(details, summary, [role="button"], [aria-expanded])')).toHaveCount(0);
  await expect(preview.getByText(detailCopy.stepNumber(1), { exact: true })).toBeVisible();
  await expect(preview.getByText(detailCopy.copy_c9695bb971, { exact: true })).toBeVisible();
  await expect(preview.getByText(signing.either, { exact: true })).toBeVisible();
  await expect(preview.getByText(labels.approvalAnyPerson)).toHaveCount(1);
  await expect(preview.locator('.audit-approver')).toHaveText(named.personNames);
  await expect(preview.locator('.audit-approver').first()).toHaveCSS('font-weight', '700');
  await expect(preview.getByText(CURRENT_CONTEXT.identityName, { exact: true })).toBeVisible();
  await expect(preview.getByText(labels.approvalAnyGroup)).toHaveCount(1);
  await expect(preview.getByText(labels.approvalSameRole)).toHaveCount(1);
  await expect(preview.getByText(labels.approvalAllWorkGroups)).toHaveCount(0);
  await expect(preview.getByText(labels.approvalSubmitterCondition)).toHaveCount(1);
  expect(await preview.evaluate(el => [el, ...el.querySelectorAll('*')].every(node => node.scrollWidth <= node.clientWidth + 1))).toBeTruthy();
  await preview.screenshot({ path: info.outputPath('steps.png'), animations: 'disabled' });
  await page.goto('/web/audit/submission/submission-1');
  const actor = page.locator('.audit-round .audit-approver').first();
  await expect(actor).toHaveText(named.personNames[0]);
  await expect(actor).toHaveCSS('font-weight', '700');
  await actor.locator('xpath=ancestor::*[contains(@class, "audit-round")][1]').screenshot({ path: info.outputPath('reviewed.png'), animations: 'disabled' });
});

test('a late preview never replaces the selected template and only a successful preview can submit', async ({ page }) => {
  const { calls } = await mockApi(page);
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  let attempts = 0;
  await page.route('**/api/listAvailableFlowTemplates', route => route.fulfill({ json: { status: 'success',
    templates: ['Alpha','Beta'].map(name => ({ name, id: name, stepCount: 1 })) } }));
  await page.route('**/api/previewTemplateSteps', async route => {
    const id = route.request().postDataJSON().templateId;
    if (id === 'Alpha') await gate;
    else if (!attempts++) return route.fulfill({ json: { status: 'error' } });
    await route.fulfill({ json: { status: 'success', steps: [{ stepIndex: 1, name: id + ' step', actionType: 'sign',
      conditions: [{ personHrIds: 'not-for-display' }], approverDesc: 'not-for-display' }] } });
  });
  const submit = await fill(page);
  await expect(submit).toBeDisabled();
  await page.getByRole('button', { name: /Alpha/ }).click();
  await page.getByRole('button', { name: /Beta/ }).click();
  await expect(submit).toBeDisabled();
  await page.getByRole('button', { name: signing.retry }).click();
  await expect(page.getByText('Beta step')).toBeVisible();
  const oldResponse = page.waitForResponse(response => response.url().endsWith('/previewTemplateSteps'));
  release();
  await oldResponse;
  await expect(page.getByText('Beta step')).toBeVisible();
  await expect(page.getByText('not-for-display')).toHaveCount(0);
  await expect(submit).toBeEnabled();
  expect(calls.some(x => x.name === 'startAuditSubmission')).toBe(false);
});

test('submit locks the form, reads the new list after acceptance and has no duplicate notice', async ({ page }) => {
  await mockApi(page);
  const written = [];
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  await page.route('**/api/startAuditSubmission', async route => {
    written.push(route.request().postDataJSON());
    await gate;
    await route.fulfill({ json: { status: 'success', id: 'created' } });
  });
  await page.route('**/api/listMySubmissions', route => route.fulfill({ json: {
    status: 'success', submissions: written.map(input => ({ id: 'created', title: input.title, status: 'in_progress' }))
  } }));
  const submit = await fill(page);
  await submit.evaluate(el => { el.click(); el.click(); });
  await expect.poll(() => written.length).toBe(1);
  await expect(page.getByLabel(copy.audit.createTitleLabel)).toBeDisabled();
  await expect(page.locator('input[type="file"]')).toBeDisabled();
  expect(written[0].files[0].fileId).toBe('uploaded-1');
  expect(written[0].templateId).toBe('template-1');
  release();
  await expect(page.locator('.audit-row-open').getByText('Demo')).toBeVisible();
  await expect(page.locator('.toast')).toHaveCount(0);
  await expect(submit).toHaveCount(0);
  expect(written.length).toBe(1);
});

test('a rejected application remains editable but a lost response closes submission without replay', async ({ page }) => {
  await mockApi(page);
  let attempts = 0;
  await page.route('**/api/startAuditSubmission', route => ++attempts === 1
    ? route.fulfill({ json: { status: 'invalid_params' } }) : route.abort());
  const submit = await fill(page);
  await submit.click();
  await expect(page.getByRole('alert')).toHaveText(feedback.invalidInput);
  await expect(page.getByLabel(copy.audit.createTitleLabel)).toHaveValue('Demo');
  await page.getByLabel(copy.audit.createTitleLabel).fill('Corrected');
  await submit.click();
  await expect(page.getByRole('alert')).toHaveText(detailCopy.createResultUnknown);
  await expect(submit).toHaveCount(0);
  await expect(page.getByLabel(copy.audit.createTitleLabel)).toHaveCount(0);
  expect(attempts).toBe(2);
});

test('incomplete uploads preserve both files and allow one creation after retry', async ({ page }, info) => {
  const { calls } = await mockApi(page);
  let uploads = 0;
  const writes = [];
  await page.route('**/api/uploadAuditFile', route => {
    uploads++;
    if (uploads === 2) return route.abort();
    if (uploads === 3) return route.fulfill({ json: { status: 'success', fileId: 'missing-ticket' } });
    return route.fallback();
  });
  await page.route('**/api/startAuditSubmission', route => {
    writes.push(route.request().postDataJSON());
    return route.fulfill({ json: { status: 'success', id: 'saved' } });
  });
  await page.route('**/api/listMySubmissions', route => route.fulfill({ json: {
    status: 'success', submissions: writes.map(row => ({ id: 'saved', title: row.title, status: 'in_progress' }))
  } }));
  const submit = await fill(page);
  await page.setInputFiles('input[type="file"]', {
    name: 'second.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 second')
  });
  for (const count of [2, 3]) {
    await submit.click();
    await expect.poll(() => uploads).toBe(count);
    await expect(page.getByRole('alert')).toContainText(detailCopy.copy_c363ddef77);
    await expect(page.getByRole('alert')).toContainText(detailCopy.copy_060a64d6e7);
    await expect(submit).toBeEnabled();
    await expect(page.getByLabel(copy.audit.createTitleLabel)).toHaveValue('Demo');
    await expect(page.getByText('application.pdf')).toBeVisible();
    await expect(page.getByText('second.pdf')).toBeVisible();
    expect(writes).toHaveLength(0);
    expect(calls.some(row => row.name === 'listMySubmissions')).toBe(false);
  }
  await page.screenshot({ path: info.outputPath('create-upload.png'), animations: 'disabled' });
  await submit.click();
  await expect(page.locator('.audit-row-open').getByText('Demo')).toBeVisible();
  expect(writes).toHaveLength(1);
  expect(writes[0].files.map(file => file.fileName)).toEqual(['application.pdf', 'second.pdf']);
});

test('unknown create results close the form and only read the unfiltered submissions', async ({ page }, info) => {
  const { calls } = await mockApi(page);
  const variants = [
    [408, 'timeout'], [503, 'invalid_params'], [200, 'error'], [200, 'request_in_progress'],
    [200, 'unrecognized_response'], [200, 'success'], [200, 'unexpected']
  ];
  const writes = [];
  let response;
  await page.route('**/api/startAuditSubmission', route => {
    writes.push(route.request().postDataJSON());
    return route.fulfill({ status: response[0], json: { status: response[1], message: 'raw-error' } });
  });
  for (const variant of variants) {
    response = variant;
    const submit = await fill(page);
    const before = writes.length;
    const listBefore = calls.filter(call => call.name === 'listMySubmissions').length;
    await submit.evaluate(el => { el.click(); el.click(); });
    await expect(page.getByRole('alert')).toHaveText(detailCopy.createResultUnknown);
    await expect(page.getByLabel(copy.audit.createTitleLabel)).toHaveCount(0);
    await expect(submit).toHaveCount(0);
    const list = page.getByRole('button', { name: copy.audit.tabMySubmissions, exact: true });
    await expect(list).toBeEnabled();
    if (response[0] === 408) await page.screenshot({ path: info.outputPath('create-unknown.png'), animations: 'disabled' });
    await list.click();
    await expect(page.locator('.audit-row-open').first()).toBeVisible();
    const reads = calls.filter(call => call.name === 'listMySubmissions');
    expect(reads).toHaveLength(listBefore + 1);
    expect(reads.at(-1).body.status || '').toBe('');
    expect(writes).toHaveLength(before + 1);
    expect(writes.at(-1).clientRequestId).toBeTruthy();
  }
});

test('withdrawal with a lost response requires a fresh read, never a second write', async ({ page }) => {
  await mockApi(page);
  let submitted = false, writes = 0;
  await page.route('**/api/getSubmissionDetail', route => {
    const result = submissionDetail({ userIsSubmitter: true, canApproveCurrentStep: false });
    if (submitted) result.submission.status = 'withdrawn';
    return route.fulfill({ json: result });
  });
  await page.route('**/api/withdrawSubmission', route => { writes++; submitted = true; return route.abort(); });
  await page.goto('/web/audit/submission/submission-1');
  const withdraw = page.getByRole('button', { name: copy.audit.actionWithdraw, exact: true });
  await withdraw.click();
  await page.getByRole('dialog').getByRole('button', { name: copy.audit.actionWithdraw }).click();
  await expect(page.getByRole('alert')).toContainText(detailCopy.copy_14ebfed982);
  await expect(withdraw).toBeDisabled();
  await page.getByRole('alert').getByRole('button', { name: signing.retry }).click();
  await expect(withdraw).toHaveCount(0);
  await expect(page.locator('.toast')).toHaveCount(0);
  expect(writes).toBe(1);
});
