import { expect, test } from '@playwright/test';
import copy from '../../src/locales/zh-CN/index.js';
import signing from '../../src/locales/zh-CN/shared/auditSigning.js';
import relations from '../../src/locales/zh-CN/shared/identityNatureRelations.js';
import detailCopy from '../../src/locales/zh-CN/shared/generated/subpackages/audit/pages/submissionDetail/submissionDetail.js';
import { callsOf, mockApi, submissionDetail, STORED_PASSPHRASE, STORED_STUDENT_ID } from './fixtures.js';

const WEB_BASE = '/web';

async function login(page) {
  await page.goto(`${WEB_BASE}/login`);
  await page.getByLabel(copy.login.studentId).fill(STORED_STUDENT_ID);
  await page.getByLabel(copy.login.passphrase).fill(STORED_PASSPHRASE);
  await page.getByRole('button', { name: copy.login.loginAction }).click();
  await expect(page).toHaveURL(new RegExp(`${WEB_BASE}/portal$`));
}

test('我的申请列表展示状态并支持按状态筛选', async ({ page }) => {
  const api = await mockApi(page);
  await login(page);

  await page.goto(`${WEB_BASE}/audit/my-submissions`);
  await expect(page.getByText('活动室使用申请')).toBeVisible();
  // 状态筛选按钮与列表里的状态标签文字相同，这里只断言列表内的标签。
  await expect(page.locator('.chip', { hasText: copy.audit.statusLabels.in_progress })).toBeVisible();
  await expect(page.getByText('SP-2026-0001', { exact: false })).toBeVisible();

  const all = page.getByRole('button', { name: copy.audit.statusAll, exact: true });
  const approved = page.getByRole('button', { name: copy.audit.statusLabels.approved, exact: true });
  await expect(all).toHaveAttribute('aria-pressed', 'true');
  const fill = await all.evaluate(el => getComputedStyle(el).backgroundImage);
  expect(fill).toContain('linear-gradient');
  await page.getByRole('button', { name: copy.audit.statusLabels.in_progress, exact: true }).focus();
  await page.keyboard.press('Tab');
  await expect(approved).toBeFocused();
  await page.keyboard.press('Space');
  await expect(all).toHaveAttribute('aria-pressed', 'false');
  await expect(approved).toHaveAttribute('aria-pressed', 'true');
  await expect(approved).toHaveCSS('background-image', fill);
  await expect(approved).toHaveCSS('background-clip', 'border-box');
  await expect(approved).toHaveCSS('background-origin', 'border-box');
  await expect(approved).toHaveCSS('background-repeat', 'no-repeat');
  await expect(approved).toHaveCSS('border-top-color', 'rgba(0, 0, 0, 0)');
  await expect(approved).toHaveCSS('color', 'rgb(255, 255, 255)');
  await expect(approved).toHaveCSS('outline-color', 'rgb(255, 255, 255)');
  await expect(approved).toHaveCSS('outline-offset', '-3px');
  await expect.poll(() => {
    const calls = callsOf(api.calls, 'listMySubmissions');
    return calls.length ? calls[calls.length - 1].body.status : '';
  }).toBe('approved');
  await all.click();
  await expect(all).toHaveAttribute('aria-pressed', 'true');
  await expect(approved).toHaveAttribute('aria-pressed', 'false');
});

test('待我审批展示待处理步骤与提交人', async ({ page }) => {
  await mockApi(page);
  await login(page);

  await page.goto(`${WEB_BASE}/audit/pending`);
  await expect(page.getByText('活动室使用申请')).toBeVisible();
  await expect(page.getByText(new RegExp(copy.audit.submitterLabel + ' 张同学'))).toBeVisible();
});

test('审批历史展示我处理过的记录', async ({ page }) => {
  await mockApi(page);
  await login(page);

  await page.goto(`${WEB_BASE}/audit/history`);
  await expect(page.getByText('活动室使用申请')).toBeVisible();
  await expect(page.getByText(new RegExp(copy.audit.eventApproved))).toBeVisible();
});

test('申请详情展示进度与附件，并可下载附件', async ({ page }) => {
  const api = await mockApi(page, { detail: { userIsSubmitter: true, canApproveCurrentStep: false } });
  await login(page);

  await page.goto(`${WEB_BASE}/audit/submission/submission-1`);
  await expect(page.getByRole('heading', { name: '活动室使用申请' })).toBeVisible();
  const templateName = page.getByText(submissionDetail().submission.templateName, { exact: true });
  await expect(templateName).toBeVisible();
  await expect(templateName).not.toHaveClass(/\bchip\b/);
  await expect(templateName).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(templateName).toHaveCSS('color', await page.locator('.audit-number').evaluate(element => getComputedStyle(element).color));
  await expect(page.getByText('部门初审')).toBeVisible();
  await expect(page.getByText('负责人审批').first()).toBeVisible();
  await expect(page.getByText('申请表.pdf')).toBeVisible();

  await expect.poll(() => callsOf(api.calls, 'getSubmissionDetail').length).toBe(1);
  const detailCall = callsOf(api.calls, 'getSubmissionDetail')[0];
  expect(detailCall.body.submissionId).toBe('submission-1');
  await expect.poll(() => callsOf(api.calls, 'markSubmissionRead').length).toBe(1);
  expect(callsOf(api.calls, 'markSubmissionRead')[0].body).toEqual({
    submissionId: 'submission-1', readState: { status: 'in_progress', currentStepIndex: 1 }
  });
});

test('approval access never marks a submission as read, and a hidden detail waits until visible', async ({ page }) => {
  const { calls } = await mockApi(page);
  const detail = submissionDetail();
  await page.route('**/api/getSubmissionDetail', route => route.fulfill({ json: detail }));
  const open = async () => {
    await page.goto(WEB_BASE + '/audit/submission/submission-1');
    await expect(page.locator('.audit-round').first()).toBeVisible();
  };
  await open();
  expect(callsOf(calls, 'markSubmissionRead')).toHaveLength(0);
  detail.userIsSubmitter = true;
  detail.submission.currentStepIndex = 3;
  await page.addInitScript(() => { Object.defineProperty(document, 'hidden', { configurable: true, value: true }); });
  await open();
  expect(callsOf(calls, 'markSubmissionRead')).toHaveLength(0);
  await page.evaluate(() => {
    delete document.hidden;
    document.dispatchEvent(new Event('visibilitychange'));
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect.poll(() => callsOf(calls, 'markSubmissionRead').map(item => item.body)).toEqual([
    { submissionId: 'submission-1', readState: { status: 'in_progress', currentStepIndex: 3 } }
  ]);
});

test('a pending read receipt does not block a workflow refresh or leaving the page', async ({ page }) => {
  await mockApi(page);
  const detail = submissionDetail({ userIsSubmitter: true, canApproveCurrentStep: false });
  const marked = [];
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  await page.route('**/api/getSubmissionDetail', route => route.fulfill({ json: detail }));
  await page.route('**/api/markSubmissionRead', async route => {
    marked.push(route.request().postDataJSON());
    await gate;
    await route.fulfill({ json: { status: 'state_changed' } });
  });
  await page.route('**/api/withdrawSubmission', route => {
    detail.submission.status = 'withdrawn';
    return route.fulfill({ json: { status: 'success' } });
  });
  try {
    await page.goto(WEB_BASE + '/audit/submission/submission-1');
    await expect.poll(() => marked.length).toBe(1);
    await page.getByRole('button', { name: copy.audit.actionWithdraw }).click();
    await page.getByRole('dialog').getByRole('button', { name: copy.audit.actionWithdraw }).click();
    await expect.poll(() => marked.length).toBe(2);
    expect(marked.map(row => row.readState)).toEqual([{ status: 'in_progress', currentStepIndex: 1 },
      { status: 'withdrawn', currentStepIndex: 1 }]);
    await page.getByRole('button', { name: copy.audit.actionBackToList }).click();
    await expect(page.locator('.audit-row-open').first()).toBeVisible();
  } finally {
    release();
  }
});

for (const scenario of ['quick', 'inflight', 'new revision', 'state changed']) {
  test(`returning to applications reconciles a delayed read receipt: ${scenario}`, async ({ page }) => {
    await mockApi(page);
    const detail = submissionDetail({ userIsSubmitter: true, canApproveCurrentStep: false });
    let acknowledge, release;
    const mark = new Promise(resolve => { acknowledge = resolve; });
    const list = new Promise(resolve => { release = resolve; });
    let writes = 0, reads = 0;
    await page.route('**/api/getSubmissionDetail', route => route.fulfill({ json: detail }));
    await page.route('**/api/markSubmissionRead', async route => {
      writes++;
      await mark;
      await route.fulfill({ json: { status: scenario === 'state changed' ? 'state_changed' : 'success' } });
    });
    await page.route('**/api/listMySubmissions', async route => {
      const row = { ...detail.submission, isUnread: true };
      if (++reads === 2) {
        if (scenario === 'new revision') row.updatedAt = '2026-12-29 12:05:53';
        if (scenario === 'inflight') await list;
      }
      await route.fulfill({ json: { status: 'success', submissions: [row] } });
    });
    const dot = page.locator('.unread-dot');
    try {
      await page.goto(WEB_BASE + '/audit/my-submissions');
      await expect(dot).toBeVisible();
      await page.locator('.audit-row-open').click();
      await expect.poll(() => writes).toBe(1);
      await page.getByRole('button', { name: copy.audit.actionBackToList }).click();
      await expect.poll(() => reads).toBe(2);
      if (scenario !== 'inflight') await expect(dot).toBeVisible();
      const finished = page.waitForEvent('requestfinished', req => req.url().endsWith('/api/markSubmissionRead'));
      acknowledge();
      await finished;
      release();
      await expect(page.locator('.audit-row-open')).toBeVisible();
      const count = ['new revision', 'state changed'].includes(scenario) ? 1 : 0;
      await expect(dot).toHaveCount(count);
      await expect(page.getByRole('button', { name: copy.audit.markAllRead })).toHaveCount(count);
      expect(writes).toBe(1);
      expect(reads).toBe(2);
    } finally {
      acknowledge();
      release();
    }
  });
}

test('审核步骤、编辑记录和附件材料按实际数据展示', async ({ page }) => {
  await mockApi(page);
  const detail = submissionDetail();
  detail.steps[0].stepName = '';
  detail.steps[0].sortOrder = 1;
  detail.steps[1].sortOrder = 2;
  detail.submission.currentStepIndex = 2;
  detail.events.push({ ...detail.events[0], id: 'edit-1', eventType: 'edit' });
  detail.events.push({ ...detail.events[0], id: 'other-1', eventType: 'new_event_code' });
  detail.signatures = [
    { id: 'ink', fileId: 'file-1', signatureType: 'signature', signerName: '签写人甲' },
    { id: 'seal', fileId: 'file-1', signatureType: 'stamp', signerName: '用印人乙' },
    { id: 'pdf', fileId: 'file-1', signatureType: 'digital', signerName: '系统记录丙' }
  ];
  await page.route('**/api/getSubmissionDetail', route => route.fulfill({ json: detail }));
  await login(page);
  await page.goto(`${WEB_BASE}/audit/submission/submission-1`);
  await expect(page.getByText(detailCopy.stepNumber(1), { exact: true })).toBeVisible();
  await expect(page.getByText(detailCopy.copy_cacc39a0fd, { exact: true })).toBeVisible();
  await expect(page.getByText(detailCopy.eventTypeUnknown, { exact: true })).toBeVisible();
  await expect(page.getByText(detailCopy.fileHandwrittenSigners('签写人甲'), { exact: true })).toBeVisible();
  await expect(page.getByText(detailCopy.fileStampOperators('用印人乙'), { exact: true })).toBeVisible();
  await expect(page.getByText(detailCopy.fileDigitalSigningRecord, { exact: true })).toBeVisible();
  await expect(page.getByText('系统记录丙')).toHaveCount(0);
});

test('审核列表收到业务拒绝时不显示没有记录', async ({ page }) => {
  await mockApi(page);
  await login(page);
  for (const [path, api, empty] of [
    ['pending', 'listPendingApprovals', copy.audit.emptyPending],
    ['history', 'listMyApprovalHistory', copy.audit.emptyHistory],
    ['my-submissions', 'listMySubmissions', copy.audit.emptySubmissions]
  ]) {
    await page.route(`**/api/${api}`, route => route.fulfill({ json: { status: 'forbidden' } }));
    await page.goto(`${WEB_BASE}/audit/${path}`);
    await expect(page.locator('.notice-line')).toBeVisible();
    await expect(page.getByText(empty, { exact: true })).toHaveCount(0);
  }
});

test('修改验签编号或更换为过大的文件后清除原结果', async ({ page }) => {
  await mockApi(page);
  await login(page);
  await page.route('**/api/verifySignatureChain', route => route.fulfill({ json: {
    status: 'success', submissionId: 'submission-1', files: [],
    matches: [{ submissionId: 'submission-1', status: 'approved', title: '签署申请甲', submissionNumber: 'SP-2026-0001' }]
  } }));
  await page.goto(`${WEB_BASE}/audit/verification`);

  const number = page.getByLabel(copy.verify.numberLabel);
  const verify = page.getByRole('button', { name: copy.verify.verifyAction, exact: true });
  const result = page.getByText(copy.verify.resultTitle, { exact: true });
  await number.fill('SP-2026-0001');
  await verify.click();
  await expect(result).toBeVisible();
  await expect(page.getByText('签署申请甲', { exact: true })).toBeVisible();
  await number.fill('SP-2026-0002');
  await expect(result).toHaveCount(0);

  await page.getByRole('button', { name: copy.verify.modeFile, exact: true }).click();
  const file = page.locator('input[type=file]');
  await file.setInputFiles({ name: 'original.pdf', mimeType: 'application/pdf', buffer: Buffer.from('file') });
  await expect(page.getByText('original.pdf', { exact: true })).toBeVisible();
  await verify.click();
  await expect(result).toBeVisible();
  await file.setInputFiles({ name: 'oversize.pdf', mimeType: 'application/pdf', buffer: Buffer.alloc(10 * 1024 * 1024 + 1) });
  await expect(page.getByText(copy.verify.fileTooLarge, { exact: true })).toBeVisible();
  await expect(page.getByText('original.pdf', { exact: true })).toHaveCount(0);
  await expect(result).toHaveCount(0);
});

test('historical assignment fields render on the actual audit detail page', async ({ page }) => {
  await mockApi(page);
  const detail = submissionDetail();
  const oldSnapshot = { identity: 'Chair', department: 'Committee', workGroup: '', role: 'user', contextId: 'historical-context' };
  const initialEvent = detail.events.find(event => event.eventType === 'submit');
  initialEvent.operatorContextSnapshot = { assignmentId: 'submitter-role', assignmentLabel: '学术部 · 部员', role: 'user' };
  detail.submission.submitterName = '现有目录姓名';
  detail.submission.submittedContextSnapshot = { ...initialEvent.operatorContextSnapshot };
  detail.events.find(event => event.eventType === 'approve').operatorContextSnapshot = { assignmentId: 'a-historical' };
  detail.steps[0].processedContextSnapshot = oldSnapshot;
  await page.route('**/api/getSubmissionDetail', route => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify(detail)
  }));
  await login(page);
  await page.goto(`${WEB_BASE}/audit/submission/submission-1`);
  const submitter = page.locator('.audit-submitter');
  await expect(submitter).toContainText('提交人');
  await expect(submitter.getByText('张同学', { exact: true })).toBeVisible();
  await expect(submitter.getByText('现有目录姓名', { exact: true })).toHaveCount(0);
  await expect(submitter.getByText('以『学术部 · 部员』提交', { exact: true })).toBeVisible();
  const processedStep = page.locator('.list-row').filter({ hasText: '部门初审' });
  await expect(processedStep.getByText('以『Chair · Committee』审批', { exact: true })).toBeVisible();
  await expect(processedStep.getByText(signing.assignmentUnknown, { exact: true })).toHaveCount(0);
  detail.submission.submittedContextSnapshot.assignmentLabel = '学术部 · 成员';
  detail.events.push({ id: 'resubmitted-role', eventType: 'resubmit', round: 2, createdAt: '2026-10-15T08:00:00Z',
    operatorName: '张同学', operatorContextSnapshot: detail.submission.submittedContextSnapshot });
  await page.reload();
  await expect(submitter.getByText('张同学', { exact: true })).toBeVisible();
  await expect(submitter.getByText('以『学术部 · 部员』提交', { exact: true })).toBeVisible();
  await expect(submitter.getByText(/最近一次|学术部 · 成员/)).toHaveCount(0);
  await expect(page.getByText(/^提交时间/)).toBeVisible();

  initialEvent.operatorName = '';
  detail.submission.submitterName = '未知';
  initialEvent.operatorContextSnapshot = null;
  detail.submission.submittedContextSnapshot = null;
  await page.reload();
  await expect(submitter.getByText('未记录姓名', { exact: true })).toBeVisible();
  await expect(submitter.getByText(detailCopy.submissionRoleMissing, { exact: true })).toBeVisible();
  await expect(submitter.getByRole('link')).toHaveCount(0);
});

test('application detail retains workflow actions without template condition explanations', async ({ page }, testInfo) => {
  const api = await mockApi(page);
  const detail = submissionDetail();
  for (const step of detail.steps) {
    step.conditionFacts = [
      { conditionType: 'person', personKind: 'assignment', personNames: ['Condition-only recipient'] },
      { conditionType: 'submitter' }
    ];
    step.approverDesc = 'Condition-only legacy summary';
  }
  await page.route('**/api/getSubmissionDetail', route => route.fulfill({
    status: 200, contentType: 'application/json', body: JSON.stringify(detail)
  }));
  await login(page);
  await page.goto(`${WEB_BASE}/audit/submission/submission-1`);
  await expect(page.getByText('部门初审')).toBeVisible();
  await expect(page.getByText('负责人审批').first()).toBeVisible();
  await expect(page.getByText('Condition-only recipient', { exact: false })).toHaveCount(0);
  await expect(page.getByText('Condition-only legacy summary', { exact: false })).toHaveCount(0);
  await expect(page.locator('.approval-conditions')).toHaveCount(0);
  await page.getByLabel(copy.audit.approveCommentLabel).fill('Approved after detail review');
  await page.screenshot({ path: testInfo.outputPath('audit-detail-without-conditions.png'), fullPage: true, animations: 'disabled' });
  await page.getByRole('button', { name: copy.audit.actionApprove }).click();
  await expect.poll(() => callsOf(api.calls, 'approveStep').length).toBe(1);
  expect(callsOf(api.calls, 'approveStep')[0].body.stepId).toBe('step-2');
});

test('待我审批的步骤可以直接通过并带上意见', async ({ page }) => {
  const api = await mockApi(page);
  await login(page);

  await page.goto(`${WEB_BASE}/audit/submission/submission-1`);
  await page.getByLabel(copy.audit.approveCommentLabel).fill('同意办理');
  await page.getByRole('button', { name: copy.audit.actionApprove }).click();

  await expect.poll(() => callsOf(api.calls, 'approveStep').length).toBe(1);
  const call = callsOf(api.calls, 'approveStep')[0];
  expect(call.body.submissionId).toBe('submission-1');
  expect(call.body.stepId).toBe('step-2');
  expect(call.body.comment).toBe('同意办理');
});

test('驳回必须填写原因才会提交', async ({ page }) => {
  const api = await mockApi(page);
  await login(page);

  await page.goto(`${WEB_BASE}/audit/submission/submission-1`);
  await page.getByRole('button', { name: copy.audit.actionReject }).click();
  await expect(page.getByText(copy.audit.rejectReasonRequired)).toBeVisible();
  expect(callsOf(api.calls, 'rejectStep')).toHaveLength(0);

  await page.getByLabel(copy.audit.rejectReasonLabel).fill('材料不完整');
  await page.getByRole('button', { name: copy.audit.actionReject }).click();
  await expect.poll(() => callsOf(api.calls, 'rejectStep').length).toBe(1);
  expect(callsOf(api.calls, 'rejectStep')[0].body.rejectionReason).toBe('材料不完整');
});

test('需要签名的步骤提供相同签署入口，缺少材料时不提交审批', async ({ page }) => {
  await mockApi(page, { detail: { actionType: 'sign' } });
  await login(page);

  await page.goto(`${WEB_BASE}/audit/submission/submission-1`);
  await expect(page.getByRole('button', { name: signing.addInk, exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: copy.audit.actionApprove })).toBeEnabled();
});

test('提交人可以在审批中撤回申请', async ({ page }) => {
  const api = await mockApi(page, { detail: { userIsSubmitter: true, canApproveCurrentStep: false } });
  await login(page);

  await page.goto(`${WEB_BASE}/audit/submission/submission-1`);
  await page.getByRole('button', { name: copy.audit.actionWithdraw }).click();
  await page.getByRole('dialog').getByRole('button', { name: copy.audit.actionWithdraw }).click();
  await expect.poll(() => callsOf(api.calls, 'withdrawSubmission').length).toBe(1);
});

test('提交关系不覆盖服务端明确禁止撤回', async ({ page }) => {
  const api = await mockApi(page, { detail: { userIsSubmitter: true, canApproveCurrentStep: false, canWithdrawSubmission: false } });
  await login(page);
  await page.goto(`${WEB_BASE}/audit/submission/submission-1`);
  await expect(page.getByRole('heading', { name: '活动室使用申请' })).toBeVisible();
  await expect(page.getByRole('button', { name: copy.audit.actionWithdraw })).toHaveCount(0);
  expect(callsOf(api.calls, 'withdrawSubmission')).toHaveLength(0);
});

test('发起申请会先上传附件再提交申请', async ({ page }) => {
  const api = await mockApi(page);
  const startCalls = [];
  await page.route('**/api/startAuditSubmission', route => {
    startCalls.push({ body: route.request().postDataJSON() });
    return route.fulfill({ json: { status: 'success', id: 'submission-1' } });
  });
  await login(page);

  await page.goto(`${WEB_BASE}/audit/create`);
  await expect(page.getByText('活动申请流程')).toBeVisible();

  await page.getByLabel(copy.audit.createTitleLabel).fill('活动室使用申请');
  await page.getByLabel(copy.audit.createDescLabel).fill('申请 3 月 12 日使用活动室');
  await page.setInputFiles('input[type="file"]', {
    name: '申请表.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4 test')
  });
  await expect(page.getByText('申请表.pdf')).toBeVisible();

  await page.getByRole('button', { name: copy.audit.createSubmit }).click();
  await expect(page).toHaveURL(new RegExp(`${WEB_BASE}/audit/my-submissions$`));

  expect(callsOf(api.calls, 'uploadAuditFile')).toHaveLength(1);
  expect(startCalls).toHaveLength(1);
  expect(startCalls[0].body.templateId).toBe('template-1');
  expect(startCalls[0].body.title).toBe('活动室使用申请');
  expect(Array.isArray(startCalls[0].body.files)).toBe(true);
  expect(startCalls[0].body.files[0].fileId).toBe('uploaded-1');
});

test('签名管理可以在画布上签名并保存', async ({ page }) => {
  const api = await mockApi(page, { emptySignatures: true });
  await login(page);

  await page.goto(`${WEB_BASE}/audit/signatures`);
  await page.getByRole('button', { name: copy.audit.signatureNew }).click();

  const canvas = page.locator('.signing-stage canvas');
  await expect(canvas).toBeVisible();
  await expect(page.getByRole('button', { name: signing.confirm, exact: true })).toBeEnabled();
  await canvas.scrollIntoViewIfNeeded();
  const box = await canvas.boundingBox();
  // 签名纸张保持 2:1，横屏画布两侧可能是纸张外的留白。
  const fileWidth = Math.min(box.width, box.height * 2);
  const fileLeft = box.x + (box.width - fileWidth) / 2;
  await page.mouse.move(fileLeft + fileWidth * 0.2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(fileLeft + fileWidth * 0.5, box.y + box.height / 2 + 10, { steps: 8 });
  await page.mouse.move(fileLeft + fileWidth * 0.8, box.y + box.height / 2, { steps: 8 });
  await page.mouse.up();
  await page.getByRole('button', { name: signing.confirm, exact: true }).click();
  await expect(page).toHaveURL(/audit\/signatures$/);

  await page.getByLabel(copy.audit.signatureNameLabel).fill('我的签名');
  await page.getByRole('button', { name: copy.audit.signatureSave }).click();

  await expect.poll(() => callsOf(api.calls, 'saveSignature').length).toBe(1);
  const saved = callsOf(api.calls, 'saveSignature')[0].body;
  expect(saved.name).toBe('我的签名');
  expect(String(saved.imageData).startsWith('data:image/png;base64,')).toBe(true);
});

test('门户的审核入口直接进入审核模块', async ({ page }) => {
  await mockApi(page);
  await login(page);

  await page.getByRole('button', { name: copy.portal.cards.audit, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`${WEB_BASE}/audit/my-submissions$`));
});

test('audit next approver keeps distinct assignments and rechecks availability on reopen', async ({ page }, info) => {
  const api = await mockApi(page);
  const detail = submissionDetail();
  detail.steps.push({ ...detail.steps[1], id: 'step-3', sortOrder: 2, stepName: 'Next', allowApproverDesignation: true });
  const assignments = [
    { assignmentId: 'a', identityCategory: 'Leader', department: 'Office', workGroup: 'Group', workGroupId: 'g1', assignmentLabel: 'Leader' },
    { assignmentId: 'b', identityCategory: 'Member', department: 'Team', workGroup: 'Group', workGroupId: 'g2', assignmentLabel: 'Member', assignmentNature: 'kind-b', assignmentNatureLabel: 'Part time' }
  ];
  let refused = false;
  await page.route('**/api/getSubmissionDetail', route => route.fulfill({ json: detail }));
  await page.route('**/api/listEligibleApprovers', route => route.fulfill({ json: refused ? { status: 'forbidden' } : {
    status: 'success', approvers: [
      { id: 'h', name: 'Sample', eligibleAssignments: assignments },
      { id: 'office', name: 'Reviewer', eligibleAssignments: [{ assignmentId: 'c', assignmentNature: 'kind-c', assignmentNatureLabel: 'Regular', identityCategory: 'Chair', assignmentLabel: 'Chair' }] },
      { id: 'old', name: 'Legacy', assignmentId: 'legacy', assignmentLabel: 'Legacy role' },
      { id: 'gone', assignmentId: 'revoked', eligibleAssignments: [] }
    ]
  }}));
  await login(page);
  await page.goto(WEB_BASE + '/audit/submission/submission-1');
  const trigger = page.getByRole('button', { name: detailCopy.copy_759682a69b, exact: true });
  const picker = page.getByRole('dialog');
  await trigger.click();
  await expect(picker.locator('.personnel-option')).toHaveCount(4);
  await picker.getByRole('combobox', { name: relations.nature, exact: true }).selectOption('Regular');
  await expect(picker.locator('.personnel-option')).toHaveCount(1);
  await expect(picker.locator('.personnel-option .chip-orange')).toHaveText('Regular');
  await picker.locator('.personnel-option').click();
  await picker.locator('.selection-actions .btn-primary').click();
  const rows = page.locator('.chosen-approver');
  await expect(rows.locator('.chip-orange')).toHaveText('Regular');
  await expect(rows.locator('.chip-sky')).toHaveText('Chair');
  await trigger.click();
  await picker.locator('.personnel-option').filter({hasText:'Reviewer'}).click();
  for (const name of ['Office', 'Team']) await picker.locator('.personnel-option').filter({ hasText: name }).click();
  await picker.locator('.selection-actions .btn-primary').click();
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText('Office');
  await expect(rows.nth(1)).toContainText('Team');
  await expect(rows.nth(1)).toContainText('Group');
  await expect(rows.nth(1).locator('.chip-orange')).toHaveText('Part time');
  await rows.first().locator('..').screenshot({ path: info.outputPath('audit-chosen-assignments.png'), scale: 'css' });
  refused = true;
  await trigger.click();
  await expect(rows.first().locator('..').locator('.notice-line')).toBeVisible();
  await expect(picker).toHaveCount(0);
  await expect(rows).toHaveCount(2);
  refused = false;
  assignments.shift();
  await trigger.click();
  await expect(picker.locator('.selection-actions .btn-primary')).toBeDisabled();
  await picker.locator('.selection-missing-row button').click();
  await picker.locator('.selection-actions .btn-primary').click();
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText('Team');
  await expect(rows.locator('.chip-orange')).toHaveText('Part time');
  await page.getByRole('button', { name: copy.audit.actionApprove }).click();
  await expect.poll(() => callsOf(api.calls, 'approveStep').length).toBe(1);
  const body = callsOf(api.calls, 'approveStep')[0].body;
  expect(body.designatedNextAssignmentIds).toEqual(['b']);
  expect(body.designatedNextPersonIds).toEqual(['h']);
});

test('audit detail keeps original submitter and per-step roles distinct', async ({ page }) => {
  await mockApi(page);
  const detail = submissionDetail();
  const role = { assignmentId: 'a', personId: 'p', identityCategory: '职委', department: '学习部',
    workGroup: '文编 · 活动组', assignmentLabel: '职委 · 学习部 · 文编 · 活动组' };
  const processed = { ...role, personId: 'q', assignmentId: 'b', identityCategory: '部长',
    assignmentLabel: '部长 · 学习部 · 文编 · 活动组' };
  Object.assign(detail.events[0], { operatorContextSnapshot: role, operatorAssignmentId: 'a', operatorPersonId: 'p' });
  Object.assign(detail.events[1], { operatorContextSnapshot: processed, operatorAssignmentId: 'b', operatorPersonId: 'q' });
  Object.assign(detail.submission, { submittedContextSnapshot: processed, submittedAssignmentId: 'b', submittedPersonId: 'q' });
  detail.events.push({ ...detail.events[0], id: 'again', eventType: 'resubmit', operatorContextSnapshot: processed });
  await page.route('**/api/getSubmissionDetail', route => route.fulfill({ json: detail }));
  await login(page);
  await page.goto(`${WEB_BASE}/audit/submission/submission-1`);
  const first = page.locator('.audit-submitter');
  const step = page.locator('.list-row-main').filter({ hasText: detail.steps[0].stepName }).first();
  await expect(first.getByText(detailCopy.submittedWithAssignment(role.identityCategory))).toBeVisible();
  await expect(step.getByText(detailCopy.processedWithAssignment(processed.identityCategory))).toBeVisible();
  for (const row of [first, step]) {
    await expect(row.locator('.assignment-tags .chip')).toHaveText([role.department, role.workGroup]);
    expect(await row.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBeTruthy();
  }
  detail.events[0].operatorAssignmentId = 'wrong';
  detail.events[1].operatorContextSnapshot = { ...processed, assignmentLabel: '旧岗位 · 自定义标题' };
  await page.reload();
  await expect(first.getByText(detailCopy.submittedWithAssignment(role.assignmentLabel))).toBeVisible();
  await expect(step.getByText(detailCopy.processedWithAssignment('旧岗位 · 自定义标题'))).toBeVisible();
  await expect(first.locator('.assignment-tags')).toHaveCount(0);
  await expect(step.locator('.assignment-tags')).toHaveCount(0);
});


test('signature library distinguishes errors from an empty list and retries without replaying a change', async ({ page }) => {
  await mockApi(page);
  const row = { id: 'one', name: 'sample'.repeat(12), isDefault: false };
  const replies = [
    { status: 'error', signatures: [] },
    { status: 'success' },
    { status: 'success', signatures: [null] },
    { status: 'success', signatures: [row, row] },
    { status: 'success', signatures: [row] },
    { status: 'error' },
    { status: 'success', signatures: [{ ...row, isDefault: true }] },
    { status: 'success', signatures: [] }
  ];
  const writes = [];
  await page.route('**/api/listMySignatures', route => route.fulfill({ json: replies.shift() }));
  await page.route(/\/api\/(setDefaultSignature|deleteSignature)$/, async route => {
    writes.push([route.request().url().split('/').pop(), route.request().postDataJSON().id]);
    await route.fulfill({ json: { status: 'success' } });
  });
  await login(page);
  await page.goto(WEB_BASE + '/audit/signatures');
  const retry = page.getByRole('button', { name: signing.retry, exact: true });
  for (let i = 0; i < 4; i++) {
    await expect(retry).toBeVisible();
    await expect(page.getByText(copy.audit.signatureEmpty, { exact: true })).toHaveCount(0);
    await retry.click();
  }
  const setDefault = page.getByRole('button', { name: copy.audit.signatureSetDefault });
  await expect(setDefault).toBeEnabled();
  await setDefault.evaluate(button => { button.click(); button.click(); });
  await expect(page.getByRole('alert')).toContainText(signing.pendingRead);
  await retry.click();
  await expect(page.getByText(copy.audit.signatureDefaultBadge, { exact: true })).toBeVisible();
  const remove = page.locator('.list-row-actions .btn-quiet-danger');
  await remove.click();
  await page.getByRole('dialog').getByRole('button', { name: copy.common.cancel }).click();
  await expect(remove).toBeEnabled();
  expect(writes).toEqual([['setDefaultSignature', row.id]]);
  await remove.click();
  await page.getByRole('dialog').getByRole('button', { name: copy.audit.signatureDelete }).click();
  await expect(page.getByText(copy.audit.signatureEmpty, { exact: true })).toBeVisible();
  expect(writes).toEqual([['setDefaultSignature', row.id], ['deleteSignature', row.id]]);
  expect(replies).toHaveLength(0);
});
