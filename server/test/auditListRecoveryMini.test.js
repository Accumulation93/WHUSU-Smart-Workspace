'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const { createRequire } = require('node:module');

function mount(name, options = {}) {
  const file = path.resolve(__dirname, '../../miniprogram/subpackages/audit/pages', name, name + '.js');
  const local = createRequire(file);
  const session = { token: 'current', contextId: 'a' };
  const calls = [], notices = [], routes = [];
  const channels = new Map();
  let page, answer;
  const scope = {
    getSnapshot: () => session,
    consume: () => ({ changed: false, snapshot: session }),
    beginRequest(owner, channel) {
      const request = { channel, context: session.contextId };
      channels.set(channel, request);
      return request;
    },
    isRequestCurrent: (owner, request) => channels.get(request.channel) === request && session.contextId === request.context,
    invalidateRequests() { channels.clear(); }
  };
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), {
    Page(value) { page = value; }, setTimeout, clearTimeout, clearInterval, console,
    wx: { nextTick() {}, stopPullDownRefresh() {}, redirectTo: options.redirectTo },
    require(id) {
      if (options.authContext && id.endsWith('/authContext')) return options.authContext;
      if (id.endsWith('/orgSession')) return scope;
      if (options.prepare && id.endsWith('/auditInk')) return { prepareSignatureWidths: options.prepare };
      if (id.endsWith('/eventBus')) return { emit() {} };
      if (id.endsWith('/navigationBarMetrics')) return { getNavigationBarMetrics: () => ({ totalHeight: 88 }) };
      if (id.endsWith('/appToast')) return options.appToast || { showModal: value => notices.push(value.content) };
      if (id.endsWith('/trustedNavigation')) return {
        navigateToTrustedRoute: url => routes.push(url), reLaunchTrustedRoute: url => routes.push(url)
      };
      if (id.endsWith('/api')) return {
        async callFunction(request) { calls.push(request); return answer(request); },
        getErrorText: local(id).getErrorText, showShortToast: value => notices.push(value),
        formatAuditTime: value => value, formatAuditDetailTime: value => value
      };
      return local(id);
    }
  }, { filename: file });
  Object.assign(page, {
    _visible: true, _pageActive: true, bindDialogKeyboard() {}, unbindDialogKeyboard() {},
    _formatTime: () => '14:00',
    setData(patch, done) {
      for (const [key, value] of Object.entries(patch)) {
        const row = key.match(/^(items|submissions)\[(\d+)\]$/);
        if (row) this.data[row[1]][Number(row[2])] = value;
        else this.data[key] = value;
      }
      if (done) done();
    }
  });
  Object.assign(page.data, { hasActiveAssignment: true, submissionId: 'case' });
  return { page, session, calls, notices, routes, respond(fn) { answer = fn; },
    markup: fs.readFileSync(file.slice(0, -3) + '.wxml', 'utf8') };
}

test('我的审批仅用当时一致且完整的岗位标注同名组，残缺或不一致的记录保留原文', async () => {
  const view = mount('myApprovalHistory');
  const { page, markup, routes } = view;
  function step(id, department, workGroup = '宣传组') {
    return { operatorAssignmentId:id, operatorContextSnapshot:{
      assignmentId:id, identityCategory:'职委', department, workGroup,
      assignmentLabel:['职委', department, workGroup].join(' · ')
    } };
  }
  const a = step('a', '学习部'), b = step('b', '文体部');
  const legacy = [
    {operatorContextSnapshot:{assignmentLabel:'旧岗位说明'}},
    {...a, operatorAssignmentId:'replaced'},
    {operatorAssignmentId:'a',operatorContextSnapshot:{...a.operatorContextSnapshot,department:''}},
    {operatorAssignmentId:'a',operatorContextSnapshot:{...a.operatorContextSnapshot,assignmentLabel:'流转期间的临时岗位'}},
    step('c', '外联部', '外联部 · 交流组'),
    {operatorAssignmentId:'a',operatorContextSnapshot:{...a.operatorContextSnapshot,workGroup:''}}
  ];
  const rows = [{id:'both',mySteps:[a,b,a,step('d','实践部','宣传 · 文案组')]},
    ...legacy.map((item, i)=>({id:'old-'+i,mySteps:[item]})),
    {id:'missing',mySteps:[{}]}, {id:'admin',mySteps:[{operatorContextSnapshot:{role:'admin'}}]}];
  const raw = JSON.stringify(rows);
  page.data.activeWorkContext = { department:'现任部门', identityCategory:'现任身份' };
  view.respond(()=>({status:'success',items:rows}));
  await page.loadData();
  assert.equal(JSON.stringify(rows),raw);
  const [first,...other] = page.data.items;
  const processed = page.data.localeCopy.processedWithAssignment;
  assert.deepEqual(Array.from(first.handledAssignments, role=>Array.from(role.tags,tag=>tag.text)), [
    [processed('职委'),'学习部','宣传组'],[processed('职委'),'文体部','宣传组'],[processed('职委'),'实践部','宣传 · 文案组']
  ]);
  for (let i=0;i<legacy.length;i++) {
    const [role]=other[i].handledAssignments;
    assert.equal(role.tags.length,0);
    assert.equal(role.text,processed(legacy[i].operatorContextSnapshot.assignmentLabel));
  }
  assert.equal(other[legacy.length].hasLegacyAssignmentSnapshot,true);
  assert.equal(other[legacy.length+1].hasLegacyAssignmentSnapshot,false);
  assert.ok(markup.includes('ui-role-tag ui-role-tag-{{tag.kind}}'));
  page.viewDetail({currentTarget:{dataset:{id:first.id}}});
  assert.deepEqual(routes,['/subpackages/audit/pages/submissionDetail/submissionDetail?id=both']);
});

test('未登录直接打开四页只返回登录，不读取受保护内容', () => {
  for (const name of ['mySubmissions', 'myApprovalHistory', 'pendingApprovals', 'submissionDetail']) {
    const view = mount(name);
    view.session.token = '';
    if (name === 'submissionDetail') view.page.onLoad({ id: 'case' });
    view.page.onShow();
    assert.deepEqual(view.routes, ['/subpackages/main/pages/login/login']);
    assert.equal(view.calls.length, 0);
  }
});

// 仅跨页的两条记录时间相同。两次查询的输入顺序不同，按 SQL 明确指定的列稳定排序。
function tiedListModel(size, history) {
  const file = path.resolve(__dirname, '../src/modules/audit/models/auditSubmission.js');
  const local = createRequire(file);
  const module = { exports: {} };
  const rows = Array.from({ length: size + 1 }, (_, i) => ({
    id: 'case-' + String(i).padStart(3, '0'), time: Math.max(0, size - i - 1)
  }));
  const returned = [];
  const connection = {
    async query(sql, params) {
      if (sql.includes('FROM audit_read_cursors') || sql.includes('SELECT e.submission_id')) return [[]];
      const [limit, offset] = sql.includes('OFFSET ?') ? params.slice(-2) : [params.at(-1), 0];
      assert.equal(limit, size);
      const order = sql.split('ORDER BY ')[1].split(' LIMIT')[0].split(',').map(item => item.trim());
      assert.equal(order[0].replace(/^s\./, ''), history ? 'my_last_action_at DESC' : 'created_at DESC');
      const input = offset ? rows.slice().reverse() : rows.slice();
      input.sort((a, b) => b.time - a.time || (order[1] === 's.id DESC' ? b.id.localeCompare(a.id) : 0));
      const batch = input.slice(offset, offset + limit);
      returned.push(...batch.map(item => item.id));
      return [batch];
    }
  };
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), {
    module, require(id) {
      if (id.endsWith('/db')) return { withTransaction: work => work(connection) };
      if (id.endsWith('/orgContext')) return { getCurrentOrgId: async () => 'org' };
      if (id.endsWith('/authorizationSession')) return { createAuthorizationSession: async () => ({
        mode: 'enforced', queryScope: () => ({ sql: 's.org_id=?', params: ['org'] })
      }) };
      if (id.endsWith('/auditSchemaCapabilities')) return {};
      return local(id);
    }
  }, { filename: file });
  return { model: module.exports, returned };
}

for (const [name, field, size] of [['mySubmissions', 'submissions', 50], ['myApprovalHistory', 'items', 100]]) {
  test(name + ' 同秒记录跨越分页边界时不得重复返回或在页面去重后漏项', async () => {
    const view = mount(name);
    const history = name === 'myApprovalHistory';
    const { model, returned } = tiedListModel(size, history);
    view.respond(async request => {
      assert.equal(request.name, history ? 'listMyApprovalHistory' : 'listMySubmissions');
      const { limit, offset } = request.data;
      const rows = history
        ? (await model.getOwnHistory('assignment', limit, offset, {})).rows
        : (await model.getOwnList({ submittedBy: 'hr', submittedAssignmentId: 'assignment', limit, offset }, {})).submissions;
      return { status: 'success', [field]: rows.map(row => ({ id: row.id })) };
    });
    await view.page.loadData();
    await view.page.onReachBottom();
    assert.deepEqual(view.calls.map(call => call.data.offset), [0, size]);
    assert.equal(view.page.data.loadError, '');
    assert.deepEqual([returned.length, new Set(returned).size, view.page.data[field].length], [size + 1, size + 1, size + 1]);
    assert.deepEqual(Array.from(view.page.data[field], row => row.id), returned);
  });

  test(name + ' 翻页失败保留已有行，重试不重复，拒绝访问清除旧列表', async () => {
    const view = mount(name);
    const { page, calls, notices } = view;
    const rows = Array.from({ length: size }, (_, index) => ({ id: 'case-' + index, isUnread: false }));
    view.respond(() => ({ status: 'success', [field]: rows }));
    await page.loadData();
    if (name === 'mySubmissions') {
      assert.equal(page.data.hasUnread, false);
      await page.markAllRead();
      assert.equal(calls.length, 1);
    }
    let reject;
    view.respond(() => new Promise((resolve, fail) => { reject = fail; }));
    const nextPage = page.onReachBottom();
    page.onReachBottom();
    assert.equal(calls.length, 2);
    reject(new Error('private-error'));
    await nextPage;
    assert.equal(page.data[field].length, size);
    assert.equal(page.data.loading, false);
    assert.ok(page.data.loadError && !page.data.loadError.includes('private-error'));
    assert.equal(notices.length, 1);
    page.onReachBottom();
    assert.equal(calls.length, 2);
    view.respond(() => ({ status: 'success', [field]: [rows[size - 1], { id: 'last', isUnread: true }] }));
    await page.retryList();
    assert.deepEqual(calls.map(call => call.data.offset), [0, size, size]);
    assert.equal(page.data[field].length, size + 1);
    assert.equal(page.data[field][size].id, 'last');
    if (name === 'mySubmissions') assert.equal(page.data.hasUnread, true);
    assert.equal(page.data.loadError, '');
    page.onReachBottom();
    assert.equal(calls.length, 3);
    view.respond(() => ({ status: 'forbidden' }));
    await page.loadData();
    assert.ok(page.data.loadError);
    assert.equal(page.data[field].length, 0);
    view.respond(() => ({ status: 'success', [field]: [] }));
    await page.retryList();
    assert.equal(calls.at(-1).data.offset, 0);
    assert.equal(page.data.loadError, '');
    assert.ok(view.markup.includes('bindtap="retryList"'));
    assert.ok(view.markup.includes('wx:elif="{{!' + field + '.length}}"'));
  });
}

test('全部已读在离页或换岗后不提示、不刷新旧列表，也不结束其他页面的加载', async () => {
  for (const outcome of ['forbidden', 'http', 'success']) {
    for (const leave of ['hide', 'switch']) {
      let resolve, reject, hidden = 0;
      const view = mount('mySubmissions', { appToast: { showLoading() {}, hideLoading() { hidden++; } } });
      view.page.data.hasUnread = true;
      view.respond(() => new Promise((done, fail) => { resolve = done; reject = fail; }));
      const pending = view.page.markAllRead();
      if (leave === 'hide') view.page.onHide();
      else view.session.contextId = 'next';
      if (outcome === 'http') reject({ statusCode: 403 });
      else resolve({ status: outcome });
      await pending;
      assert.deepEqual(view.calls.map(item => item.name), ['markAllSubmissionsRead']);
      assert.deepEqual(view.notices, []);
      assert.equal(hidden, 0);
    }
  }
});

test('全部已读本页被拒仍有提示，成功时仅回读一次并核对未读状态', async () => {
  const feedback = require('../../miniprogram/locales/zh-CN/requestFeedback');
  let hidden = 0;
  const { page, respond, calls, notices } = mount('mySubmissions', { appToast: { showLoading() {}, hideLoading() { hidden++; } } });
  page.data.hasUnread = true;
  respond(() => ({ status: 'forbidden' }));
  await page.markAllRead();
  assert.deepEqual(notices, [feedback.forbidden]);
  assert.equal(page.data.hasUnread, true);
  respond(request => request.name === 'markAllSubmissionsRead' ? { status: 'success' }
    : { status: 'success', submissions: [{ id: 'case', isUnread: false }] });
  await Promise.all([page.markAllRead(), page.markAllRead()]);
  assert.deepEqual(calls.map(item => item.name), ['markAllSubmissionsRead', 'markAllSubmissionsRead', 'listMySubmissions']);
  assert.equal(page.data.hasUnread, false);
  assert.equal(hidden, 2);
});

test('三处审批列表只在标题与单号不同时追加单号', () => {
  for (const name of ['mySubmissions', 'myApprovalHistory', 'pendingApprovals']) {
    const { markup } = mount(name);
    assert.ok(markup.includes('{{item.title || item.submissionNumber}}'));
    assert.ok(markup.includes('wx:if="{{item.title && item.submissionNumber && item.title !== item.submissionNumber}}"'));
  }
});

test('待审批轮询同数量不冒充列表刷新，数量变化读回列表，离页废弃迟到计数', async () => {
  const { page, respond, calls } = mount('pendingApprovals');
  const pending = [{ id: 's', submissionId: 'first' }];
  let time = '14:00';
  page._formatTime = () => time;
  respond(() => ({ status: 'success', pending }));
  await page.loadData();
  time = '14:01';
  respond(() => ({ status: 'success', count: 1, latestAt: '2026-12-01T06:01:00Z' }));
  await page.checkForUpdates();
  assert.equal(page.data.lastUpdateTime, '14:00');
  assert.deepEqual(calls.map(item => item.name), ['listPendingApprovals', 'checkPendingCount']);
  respond(request => request.name === 'checkPendingCount'
    ? { status: 'success', count: 0 } : { status: 'success', pending: [] });
  await page.checkForUpdates();
  assert.equal(page.data.lastUpdateTime, time);
  assert.equal(page.data.pending.length, 0);
  assert.equal(calls.length, 4);
  let finish;
  respond(() => new Promise(resolve => { finish = resolve; }));
  const polling = page.checkForUpdates();
  page.onHide();
  finish({ status: 'success', count: 1 });
  await polling;
  assert.equal(calls.length, 5);
  assert.equal(page.data.pending.length, 0);
});

test('待审批刷新失败后不显示已办完，拒绝跳转到旧记录，下一次成功可恢复', async () => {
  const view = mount('pendingApprovals');
  const { page, calls, routes, notices } = view;
  const e = { currentTarget: { dataset: { submissionId: 'case' } } };
  const ready = { status: 'success', pending: [{ id: 'step', submissionId: 'case', actionType: 'pass', sortOrder: 1, round: 1 }] };
  view.respond(() => ready);
  await page.loadData();
  assert.equal(page.data.pending.length, 1);
  view.respond(() => ({ status: 'forbidden' }));
  await page.loadData();
  assert.ok(page.data.loadError);
  assert.equal(page.data.lastUpdateTime, '');
  page.viewDetail(e);
  assert.equal(routes.length, 0);
  await page.checkForUpdates();
  assert.equal(calls.length, 2);
  view.respond(() => ({ status: 'success' }));
  await page.loadData();
  assert.ok(page.data.loadError);
  assert.equal(notices.length, 2);
  view.respond(() => ready);
  await page.loadData();
  page.viewDetail(e);
  assert.equal(page.data.loadError, '');
  assert.ok(routes[0].endsWith('?id=case'));
  assert.ok(view.markup.includes('wx:elif="{{!pending.length}}"'));
});

test('离开列表或切换角色后，迟到的读取失败不弹消息', async () => {
  for (const name of ['myApprovalHistory', 'pendingApprovals', 'mySubmissions', 'submissionDetail']) {
    const { page, session, respond, notices } = mount(name);
    let reject;
    respond(() => new Promise((resolve, fail) => { reject = fail; }));
    const pending = name === 'submissionDetail' ? page.loadDetail() : page.loadData();
    if (name === 'submissionDetail') session.contextId = 'b';
    else page.onHide();
    reject(new Error('private-error'));
    await pending;
    assert.equal(notices.length, 0);
  }
});

test('审批详情只标注首次提交人当时的完整岗位，旧记录与自定义岗位保留原文', async () => {
  const { page, respond, markup } = mount('submissionDetail');
  const role = { assignmentId: 'old', personId: 'a', department: '学习部', identityCategory: '职委',
    workGroup: '文编 · 活动组', assignmentLabel: '职委 · 学习部 · 文编 · 活动组' };
  const first = { eventType: 'submit', operatorName: '甲', operatorPersonId: 'a', operatorAssignmentId: 'old',
    operatorContextSnapshot: role };
  const retry = { eventType: 'resubmit', operatorName: '乙', operatorPersonId: 'b', operatorAssignmentId: 'new' };
  const current = { submittedPersonId: 'b', submittedAssignmentId: 'new',
    submittedContextSnapshot: { ...role, assignmentId: 'new', personId: 'b' } };
  async function read(events, data = {}) {
    respond(() => ({ status: 'success', submission: { id: 'case', status: 'approved', ...data }, events, steps: [], files: [] }));
    await page.loadDetail();
    assert.equal(page.data.detailReadError, '');
    return Array.from(page.data.submission.submittedAssignmentTags, tag => [tag.kind, tag.text]);
  }
  const tags = [['identity', page.data.localeCopy.submittedWithAssignment('职委')], ['department', '学习部'], ['workGroup', '文编 · 活动组']];
  assert.deepEqual(await read([first, retry], current), tags);
  assert.equal(page.data.submission.submitter.personId, 'a');
  assert.deepEqual(await read([], current), tags);
  assert.match(markup, /wx:for="{{submission.submittedAssignmentTags}}"[^>]+ui-role-tag-{{item.kind}}/);
  for (const snapshot of [
    { assignmentLabel: role.assignmentLabel }, { ...role, personId: 'b' }, { ...role, assignmentId: 'other' },
    { ...role, workGroup: '' }, { ...role, assignmentLabel: '自定义 · 岗位说明' },
    { ...role, departmentName: role.department, department: '另一部门' },
    { ...role, workGroupName: role.workGroup, workGroup: '另一组' },
    { ...role, identity: '学员' },
    { ...role, workGroup: '学习部 · 文编组', assignmentLabel: '职委 · 学习部 · 学习部 · 文编组' }
  ]) {
    assert.deepEqual(await read([{ ...first, operatorContextSnapshot: snapshot }]), []);
    assert.equal(page.data.submission.submittedAssignmentText, page.data.localeCopy.submittedWithAssignment(snapshot.assignmentLabel));
  }
  assert.deepEqual(await read([{ ...first, operatorContextSnapshot: null }, retry], current), []);
  assert.equal(page.data.submission.submittedAssignmentText, page.data.localeCopy.submissionRoleMissing);
  assert.deepEqual(await read([{ ...first, operatorContextSnapshot: { role: 'admin' } }]), []);
  assert.equal(page.data.submission.submittedAssignmentText, '');
});

test('详情初次读取失败可重试，零步骤不显示虚构进度，审批成功后只重新读取', async () => {
  const { page, respond, calls, markup } = mount('submissionDetail');
  respond(() => ({ status: 'success' }));
  await page.loadDetail();
  assert.ok(page.data.detailReadError);
  assert.equal(page.data.loading, false);
  assert.ok(markup.includes('wx:elif="{{detailReadError}}"'));
  const ready = { status: 'success', submission: { id: 'case', status: 'approved' }, steps: [], events: [], files: [] };
  respond(() => ready);
  await page.loadDetail();
  assert.equal(page.data.detailReadError, '');
  assert.equal(page.data.flowProgressText, '');
  assert.equal(page.data.flowProgressPercent, 0);
  assert.equal(page.data.rawStepCount, 0);
  assert.ok(markup.includes('wx:if="{{rawStepCount && submission.status'));
  page.data.pendingActionRead = true;
  respond(() => ({ status: 'error' }));
  await page.loadDetail();
  assert.equal(page.data.detailReadError, page.data.signingCopy.pendingRead);
  respond(() => ({ ...ready, steps: [{ id: 'step', round: 1, status: 'approved', sortOrder: 1 }] }));
  await page.loadDetail();
  assert.equal(page.data.flowProgressPercent, 100);
  assert.equal(page.data.rawStepCount, 1);
  assert.equal(page.data.pendingActionRead, false);
  assert.ok(calls.every(item => item.name === 'getSubmissionDetail' && item.data.submissionId === 'case'));
});

test('发起审批和两处指定人窗口只标注当前岗位，旧摘要不拆分，缺岗不能选人', async () => {
  const selection = { contextId: 'a', organizationId: 'org' };
  const role = { ...selection, assignmentId: 'a', department: '学习部', identityCategoryName: '职委',
    workGroup: '文编组', assignmentLabel: '职委 · 学习部 · 文编组' };
  let rows = [role];
  const { page, markup, respond, calls } = mount('submissionDetail', { authContext: {
    getWorkContexts: () => rows, getSelection: () => selection, getRuntimeProfile: () => null
  } });
  respond(() => ({ status: 'success', approvers: [officer] }));
  for (const editing of [false, true]) {
    if (editing) await page.openEditPersonPicker();
    else await page.openPersonPicker();
    assert.deepEqual(Array.from(page.data.activeWorkContext.tags, tag => tag.text), ['学习部', '文编组', '职委']);
    if (editing) page.closeEditPersonPicker();
    else page.closePersonPicker();
  }
  assert.equal(markup.split('wx:for="{{activeWorkContext.tags}}"').length - 1, 3);
  assert.equal(markup.split('slot="extra"').length - 1, 2);
  rows = [{ ...role, assignmentLabel: '部门 · 自定义说明' }];
  assert.equal(page.refreshActiveWorkContext().tags.length, 0);
  assert.equal(page.data.activeWorkContext.assignmentLabel, '部门 · 自定义说明');
  rows = [{ ...role, departmentName: role.department, department: '其他部门' }];
  assert.equal(page.refreshActiveWorkContext().tags.length, 0);
  rows = [{ ...role, organizationId: 'other' }];
  assert.equal(page.refreshActiveWorkContext().tags.length, 0);
  rows = [];
  await page.openPersonPicker();
  assert.equal(page.data.hasActiveAssignment, false);
  assert.equal(page.data.personPickerVisible, false);
  assert.equal(calls.length, 2);
});

test('我的申请仅用同一当前岗位的完整字段展示标签，旧摘要保留原文，切岗清空旧标签', () => {
  const selection = { contextId: 'a', organizationId: 'org' };
  const role = { ...selection, assignmentId: 'job', department: '文体部', identityCategoryName: '学员',
    workGroup: '文体部 · 文编 · 活动组', assignmentLabel: '学员 · 文体部 · 文体部 · 文编 · 活动组' };
  let contexts = [{ ...role, contextId: 'b', assignmentId: 'other' }, role], profile = {};
  const { page, markup } = mount('mySubmissions', { authContext: {
    getWorkContexts: () => contexts, getSelection: () => selection, getRuntimeProfile: () => profile
  } });
  const read = () => {
    page.refreshActiveWorkContext();
    return Array.from(page.data.activeWorkContext.tags, tag => [tag.kind, tag.text]);
  };
  const tags = [['department', '文体部'], ['workGroup', '文编 · 活动组'], ['identity', '学员']];
  assert.deepEqual(read(), tags);
  assert.match(markup, /wx:for="{{activeWorkContext.tags}}"[^>]+ui-role-tag-{{item.kind}}/);
  contexts = [{ ...selection, assignmentId: 'job', assignmentLabel: role.assignmentLabel }];
  for (const changed of [{ assignmentId: 'other' }, { organizationId: 'else' }, { contextId: 'b' }, { workGroup: '' }]) {
    profile = { ...role, ...changed };
    assert.deepEqual(read(), []);
    assert.equal(page.data.activeWorkContext.assignmentLabel, role.assignmentLabel);
  }
  profile = role;
  assert.deepEqual(read(), tags);
  contexts = [{ ...role, assignmentLabel: '原始 · 摘要 · 保留' }];
  assert.deepEqual(read(), []);
  assert.equal(page.data.activeWorkContext.assignmentLabel, '原始 · 摘要 · 保留');
  contexts = [];
  profile = {};
  assert.deepEqual(read(), []);
  assert.equal(page.data.hasActiveAssignment, false);
});

test('我的申请保留工作角色状态，未读标记跟随标题首行且不随平板宽度放大', () => {
  const style = fs.readFileSync(path.resolve(__dirname, '../../miniprogram/subpackages/audit/pages/mySubmissions/mySubmissions.wxss'), 'utf8');
  const rule = selector => style.split(selector + ' {')[1].split('}')[0];
  const chip = rule('.submission-context-row > .audit-chip');
  assert.ok(chip.includes('flex: none;') && chip.includes('white-space: nowrap;'));
  const dot = rule('.unread-dot');
  assert.ok(dot.includes('align-self: flex-start;') && dot.includes('var(--ui-leading-heading)'));
  assert.ok(dot.includes('width: 8px;') && dot.includes('height: 8px;'));
  assert.ok(rule('.audit-submission-unread').includes('border-left: 3px solid'));
});

test('三处纵向错误卡的重试按钮不继承横向按钮基准宽度', () => {
  for (const name of ['myApprovalHistory', 'mySubmissions', 'submissionDetail']) {
    const style = fs.readFileSync(path.resolve(__dirname, '../../miniprogram/subpackages/audit/pages', name, name + '.wxss'), 'utf8');
    const selector = name === 'submissionDetail' ? '.detail-read-error' : '.audit-empty-state';
    const rule = style.split(selector + ' > .secondary-btn {')[1].split('}')[0];
    assert.ok(rule.includes('flex: none;') && rule.includes('box-sizing: border-box;'));
    assert.ok(rule.includes('min-width: 100%;') && rule.includes('max-width: 100%;'));
  }
});

function rejectionDialog() {
  const view = mountApproval(async () => {});
  Object.assign(view.page.data, { canApproveCurrentStep: true, rejectionReason: 'draft'.repeat(80),
    pendingSignatures: [{ id: 'material' }] });
  view.page._signingDraft = { locked: false, materials: [{ id: 'material' }] };
  view.page.openStepDraft = () => ({ locked: false, materials: [] });
  view.open = () => view.page.openReject({ currentTarget: { dataset: { stepId: 'step' } } });
  view.inline = () => view.page.confirmApprovalDirect({ currentTarget: { dataset: { action: 'reject' } } });
  return view;
}

test('流程驳回弹窗带入长理由，取消恢复正文草稿和待用签名，取消后迟到的确认无效', async () => {
  const { page, open, calls } = rejectionDialog();
  const original = page.data.rejectionReason;
  const signatures = page.data.pendingSignatures;
  open();
  assert.equal(page.data.rejectionReason, original);
  page.onRejectionReasonInput({ detail: { value: 'edited' } });
  page.closeApproval();
  await page.confirmApproval();
  assert.equal(page.data.rejectionReason, original);
  assert.equal(page.data.pendingSignatures, signatures);
  assert.equal(calls.length, 0);
  open();
  assert.equal(page.data.rejectionReason, original);
});

test('弹窗驳回只发送一次，提交与读回期间不可重复发起，确认成功后读回原申请', async () => {
  const { page, open, inline, calls, respond, notices } = rejectionDialog();
  let finish, read;
  respond(req => new Promise(resolve => { if (req.name === 'rejectStep') finish = resolve; else read = resolve; }));
  open();
  page.onRejectionReasonInput({ detail: { value: 'edited' } });
  const pending = page.confirmApproval();
  page.closeApproval();
  assert.equal(page.data.approvalVisible, true);
  await page.confirmApproval();
  await inline();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].name, 'rejectStep');
  assert.deepEqual({ ...calls[0].data }, { submissionId: 'case', stepId: 'step', rejectionReason: 'edited' });
  finish({ status: 'success' });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(page.data.approvalVisible, false);
  assert.equal(page.data.pendingActionRead, true);
  assert.equal(page._signingDraft.locked, true);
  open();
  await inline();
  await page.confirmApproval();
  assert.deepEqual(calls.map(req => req.name), ['rejectStep', 'getSubmissionDetail']);
  assert.equal(calls[1].data.submissionId, 'case');
  read({ status: 'success', submission: { id: 'case', status: 'rejected' }, steps: [], events: [], files: [] });
  await pending;
  assert.equal(page.data.submission.status, 'rejected');
  assert.equal(page.data.loading, false);
  assert.equal(page.data.pendingActionRead, false);
  assert.equal(page.data.rejectionReason, '');
  assert.equal(notices.length, 0, '已读到驳回状态，无需确认成功');
});

test('驳回空白理由本地阻止，明确拒绝后可改再交，成功读回失败只允许重读', async () => {
  const { page, open, inline, respond, calls, notices } = rejectionDialog();
  open();
  page.onRejectionReasonInput({ detail: { value: '  \n ' } });
  await page.confirmApproval();
  assert.equal(calls.length, 0);
  assert.equal(notices.length, 1);
  page.onRejectionReasonInput({ detail: { value: 'first' } });
  respond(() => ({ status: 'invalid_params' }));
  await page.confirmApproval();
  assert.equal(page.data.loading, false);
  assert.equal(page.data.approvalVisible, true);
  assert.equal(page.data.rejectionReason, 'first');
  assert.equal(notices.length, 2);
  page.onRejectionReasonInput({ detail: { value: 'second' } });
  respond(req => ({ status: req.name === 'rejectStep' ? 'success' : 'error' }));
  await page.confirmApproval();
  assert.equal(calls[1].data.rejectionReason, 'second');
  assert.equal(page.data.pendingActionRead, true);
  assert.equal(page.data.signingReadFailed, true);
  open();
  await inline();
  assert.deepEqual(calls.map(req => req.name), ['rejectStep', 'rejectStep', 'getSubmissionDetail']);
});

test('驳回结果不明先刷新，同一岗位和待办保留草稿，其他申请或步骤不带入', async () => {
  for (const change of ['same', 'context', 'step', 'submission']) {
    const { page, open, inline, respond, calls, session, notices } = rejectionDialog();
    open();
    page.onRejectionReasonInput({ detail: { value: 'edited' } });
    respond(() => { throw new Error('timeout'); });
    await page.confirmApproval();
    assert.equal(page.data.approvalVisible, false);
    assert.equal(page.data.signingReadFailed, true);
    assert.equal(notices.length, 1);
    assert.equal(page.data.detailReadError, require('../../miniprogram/locales/zh-CN/requestFeedback').writeResultUnknown);
    open();
    await inline();
    assert.equal(calls.length, 1);
    if (change === 'context') session.contextId = 'b';
    if (change === 'submission') page.data.submissionId = 'other';
    const stepId = change === 'step' ? 'another' : 'step';
    respond(() => ({ status: 'success', submission: { id: page.data.submissionId, status: 'in_progress', currentStepIndex: 1 },
      steps: [{ id: stepId, status: 'pending', sortOrder: 1, round: 1, actionType: 'pass' }],
      canApproveCurrentStep: true, userIsApprover: true, events: [], files: [] }));
    await page.loadDetail();
    assert.equal(page.data.signingReadFailed, false);
    assert.equal(page.data.rejectionReason, change === 'same' ? 'edited' : '');
    assert.deepEqual(calls.map(req => req.name), ['rejectStep', 'getSubmissionDetail']);
  }
});

test('流程驳回时申请、步骤或岗位变化废弃旧弹窗，变更前请求的迟到结果不回写', async () => {
  for (const change of ['context', 'step', 'submission']) {
    for (const submitted of [false, true]) {
      const { page, open, respond, calls, session, notices } = rejectionDialog();
      let finish;
      respond(() => new Promise(resolve => { finish = resolve; }));
      open();
      const pending = submitted && page.confirmApproval();
      if (change === 'context') session.contextId = 'b';
      if (change === 'step') page.data.activeApprovalStepId = 'another';
      if (change === 'submission') page.data.submissionId = 'another';
      if (submitted) {
        finish({ status: 'success' });
        await pending;
        assert.equal(notices.length, 0);
        assert.deepEqual(calls.map(req => req.name), ['rejectStep']);
      } else {
        await page.confirmApproval();
        assert.equal(page.data.approvalVisible, false);
        assert.equal(page.data.rejectionReason, '');
        assert.equal(calls.length, 0);
      }
    }
  }
});

function mountApproval(prepare) {
  const view = mount('submissionDetail', { prepare });
  Object.assign(view.page, { releaseDialogScrollLock() {}, ensureActiveAssignment: () => true,
    _getApprovalMaterialWarning: () => '', signingMaterials: () => [] });
  Object.assign(view.page.data, { activeApprovalStepId: 'step', approvalComment: 'ok' });
  return view;
}

test('审批准备期间离页或切换岗位不发审批，卸载后旧拒绝结果不再提示或回读', async () => {
  for (const leave of ['hide', 'unload', 'switch']) {
    let finish;
    const { page, session, calls, notices } = mountApproval(() => new Promise(resolve => { finish = resolve; }));
    const pending = page.confirmApprovalDirect({ currentTarget: { dataset: { action: 'approve' } } });
    if (leave === 'hide') page.onHide();
    else if (leave === 'unload') page.onUnload();
    else session.contextId = 'b';
    finish();
    await pending;
    assert.equal(calls.length, 0);
    assert.equal(notices.length, 0);
  }
  let finish;
  const { page, calls, notices, respond } = mountApproval();
  page.data.rejectionReason = 'reason';
  respond(() => new Promise(resolve => { finish = resolve; }));
  const pending = page.confirmApprovalDirect({ currentTarget: { dataset: { action: 'reject' } } });
  page.onUnload();
  finish({ status: 'success' });
  await pending;
  assert.equal(notices.length, 0);
  assert.deepEqual(calls.map(req => req.name), ['rejectStep']);
});

test('普通审批成功后等待原申请详情读回，读回期间重复点击不重发', async () => {
  const { page, calls, respond } = mountApproval(async () => {});
  let finish;
  const event = { currentTarget: { dataset: { action: 'approve' } } };
  respond(req => req.name === 'approveStep' ? { status: 'success' } : new Promise(resolve => { finish = resolve; }));
  const pending = page.confirmApprovalDirect(event);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(page.data.loading, true);
  await page.confirmApprovalDirect(event);
  assert.deepEqual(calls.map(req => req.name), ['approveStep', 'getSubmissionDetail']);
  assert.equal(calls[0].data.stepId, 'step');
  assert.equal(calls[0].data.submissionId, 'case');
  assert.equal(calls[1].data.submissionId, 'case');
  finish({ status: 'success', submission: { id: 'case', status: 'approved' }, steps: [], events: [], files: [] });
  await pending;
  assert.equal(page.data.loading, false);
  assert.equal(page.data.pendingActionRead, false);
  assert.equal(page.data.submission.status, 'approved');
});

const picker = require('../../miniprogram/components/personnel-picker/personnelPickerModel');
const officer = { id: 'h', name: 'A', eligibleAssignments: [
  { assignmentId: 'a', identityCategory: 'Leader', department: 'Office', workGroup: 'Group', workGroupId: 'g1', assignmentLabel: 'Leader' },
  { assignmentId: 'b', identityCategory: 'Member', department: 'Team', workGroup: 'Group', workGroupId: 'g2', assignmentLabel: 'Member' }
] };
function mountApprovers() {
  const view = mount('submissionDetail');
  const { page } = view;
  page.ensureActiveAssignment = () => true;
  page.data.nextStepInfo = { allowApproverDesignation: true };
  page.data.selectedTemplateId = 't';
  page.data.templatePreviewSteps = [{ stepIndex: 1, allowApproverDesignation: true }];
  view.respond(() => ({ status: 'success', approvers: [officer] }));
  return view;
}

test('指定审批按岗位联动部门、身份和同名组，显式空范围与无岗位编号的旧记录都不能变成人员编号', async () => {
  const { page, respond } = mountApprovers();
  respond(() => ({ status: 'success', approvers: [officer,
    { id: 'empty', eligibleAssignments: [], assignmentId: 'retired', department: 'Office' },
    { id: 'legacy', department: 'Office' },
    { id: 'owner', assignmentId: 'old', identityCategory: 'Member' }] }));
  await page.openDesignateNextPersonPicker();
  const rows = picker.normalizeOptions(page.data.personPickerEligibleList, 'assignment');
  assert.deepEqual(Array.from(rows, row => row.assignmentId), ['a', 'b', 'old']);
  assert.deepEqual(Array.from(picker.optionNames(rows, 'identityCategoryName')), ['Leader', 'Member']);
  const groups = picker.workGroupOptions(rows, 'All', 'Office');
  assert.deepEqual(Array.from(groups.slice(1), group => group.workGroupId), ['g1']);
  assert.deepEqual(Array.from(picker.filterOptions(rows, { workGroup: groups[1], identity: 'Leader' }), row => row.assignmentId), ['a']);
  assert.equal(picker.filterOptions(rows, { workGroup: groups[1], department: 'Team' }).length, 0);
});

test('同人双岗指定、重开、取消和移除按岗位处理，失效岗位交给共享组件提示后再确认', async () => {
  const { page, respond, markup } = mountApprovers();
  await page.openDesignateNextPersonPicker();
  const selected = picker.normalizeOptions(page.data.personPickerEligibleList, 'assignment');
  page.confirmSharedPersonPicker({ detail: { keys: ['a', 'b'], items: selected } });
  assert.deepEqual(Array.from(page.data.designatedNextPersons, row => row.assignmentId), ['a', 'b']);
  assert.deepEqual(Array.from(page.data.designatedNextPersons[1].roleTags, tag => tag.text), ['Team', 'Group', 'Member']);
  assert.ok(markup.includes('value="{{personPickerSelectedIds}}" selectionLevel="assignment"'));
  assert.ok(markup.includes('wx:for="{{item.roleTags}}"'));
  respond(() => ({ status: 'success', approvers: [{ ...officer, eligibleAssignments: [officer.eligibleAssignments[1]] }] }));
  await page.openDesignateNextPersonPicker();
  assert.deepEqual(Array.from(page.data.personPickerSelectedIds), ['a', 'b']);
  page.closePersonPicker();
  page.confirmSharedPersonPicker({ detail: { keys: [], items: [] } });
  assert.equal(page.data.designatedNextPersons.length, 2);
  page.removeDesignatedNextPerson({ currentTarget: { dataset: { assignmentId: 'a' } } });
  assert.deepEqual(Array.from(page.data.designatedNextPersons, row => row.assignmentId), ['b']);
  await page.openDesignateNextPersonPicker();
  page.confirmSharedPersonPicker({ detail: { keys: [], items: [] } });
  assert.equal(page.data.designatedNextPersons.length, 0);
});

test('审批人读取中离页不会卡住，重开模板后保留两个真实岗位，拒绝访问不覆盖已选', async () => {
  const args = { currentTarget: { dataset: { stepIndex: 1 } } };
  for (const editing of [false, true]) {
    const { page, respond } = mountApprovers();
    let finish;
    respond(() => new Promise(resolve => { finish = resolve; }));
    const loading = editing ? page.openEditPersonPicker() : page.openTemplateStepPersonPicker(args);
    page.onHide();
    finish({ status: 'success', approvers: [officer] });
    await loading;
    const prefix = editing ? 'editPersonPicker' : 'personPicker';
    assert.equal(page.data[prefix + 'Visible'], false);
    assert.equal(page.data[prefix + 'Loading'], false);
  }
  const { page, respond } = mountApprovers();
  await page.openTemplateStepPersonPicker(args);
  page.confirmSharedPersonPicker({ detail: { keys: ['a', 'b'], items: picker.normalizeOptions([officer], 'assignment') } });
  const first = page.data.templateStepOverrides[0];
  assert.deepEqual(Array.from(first.personHrIds), ['h']);
  assert.deepEqual(Array.from(first.assignmentIds), ['a', 'b']);
  await page.openTemplateStepPersonPicker(args);
  assert.deepEqual(Array.from(page.data.personPickerSelectedIds), ['a', 'b']);
  page.closePersonPicker();
  respond(() => ({ status: 'forbidden' }));
  await page.openTemplateStepPersonPicker(args);
  assert.equal(page.data.personPickerVisible, false);
  assert.deepEqual(Array.from(page.data.templateStepOverrides[0].assignmentIds), ['a', 'b']);
});

test('模板指定和下一步审批的移除按钮共用不收缩的最小点击区域', () => {
  const source = fs.readFileSync(path.resolve(__dirname, '../../miniprogram/subpackages/audit/pages/submissionDetail/submissionDetail.wxss'), 'utf8');
  const rule = source.replaceAll('\r','').split('.approval-designate-remove,\n.tpl-step-person-remove {')[1].split('}')[0];
  for (const prop of ['flex: none', 'align-items: center', 'justify-content: center', 'min-width: var(--ui-compact-height)', 'min-height: var(--ui-compact-height)']) {
    assert.ok(rule.includes(prop), prop);
  }
});

for (const mode of ['template', 'ad_hoc']) {
  test('新申请成功仅展示详情，跳转失败原页回读且连点只提交一份 ' + mode, async () => {
    let redirect;
    const view = mount('submissionDetail', { redirectTo(value) { redirect = value; } });
    const { page, respond, calls, notices } = view;
    page.ensureActiveAssignment = () => true;
    const file = { fileName: 'report.pdf', mimeType: 'application/pdf', base64: 'JVBERi0xLjQ=' };
    const step = { name: '初审', approverType: 'person', approverHrId: 'person', approverAssignmentId: 'assignment' };
    Object.assign(page.data, {
      action: 'create', submissionId: '', createTitle: '申请', createDesc: '活动', createMode: mode,
      selectedTemplateId: 'blueprint', uploadedFiles: [file], adHocSteps: [step],
      templateStepOverrides: [{ stepIndex: 1, personHrIds: ['person'], assignmentIds: ['assignment'] }]
    });
    let record;
    const write = mode === 'template' ? 'startAuditSubmission' : 'startAdHocAudit';
    respond(({ name, data }) => {
      if (name === 'uploadAuditFile') return { status: 'success', fileId: 'file', fileToken: 'ticket', fileName: data.fileName, mimeType: data.mimeType };
      if (name === write) {
        assert.equal(data.files[0].fileToken, 'ticket');
        if (mode === 'template') {
          assert.equal(data.templateId, 'blueprint');
          assert.equal(data.stepOverrides[0].assignmentIds[0], 'assignment');
        } else assert.equal(data.steps[0].approverAssignmentId, 'assignment');
        record = { id: 'new-id', title: data.title, description: data.description, status: 'in_progress', type: mode };
        return { status: 'success', id: record.id };
      }
      if (name === 'markSubmissionRead') return { status: 'success' };
      assert.equal(name, 'getSubmissionDetail');
      assert.equal(data.submissionId, record.id);
      return { status: 'success', userIsSubmitter: true, submission: record, steps: [], files: [{ id: 'file', fileName: file.fileName }] };
    });
    await Promise.all([page.submitAudit(), page.submitAudit()]);
    assert.ok(redirect.url.endsWith('?id=new-id'));
    await page.submitAudit();
    redirect.fail();
    await new Promise(resolve => setImmediate(resolve));
    await page.submitAudit();
    assert.deepEqual(calls.map(call => call.name), ['uploadAuditFile', write, 'getSubmissionDetail', 'markSubmissionRead']);
    assert.equal(page.data.action, 'view');
    assert.equal(page.data.submission.status, 'in_progress');
    assert.equal(page.data.submission.title, '申请');
    assert.equal(page.data.files[0].fileName, file.fileName);
    assert.equal(page.data.loading, false);
    assert.deepEqual(notices, []);
  });
}

async function mountSubmitter() {
  const view = mount('submissionDetail');
  const { page, respond } = view;
  page.ensureActiveAssignment = () => true;
  Object.assign(page.data, { action: 'view', allIdentities: [{}] });
  const record = {
    status: 'success', userIsSubmitter: true,
    submission: { id: 'case', status: 'withdrawn', title: 'Old', type: 'ad_hoc', updatedAt: 'initial' },
    files: [{ id: 'existing', fileName: 'plan.pdf' }],
    steps: [1, 2].map(round => ({ id: 's' + round, round, name: 'Round ' + round, sortOrder: 1,
      actionType: 'pass', approverType: 'identity', approverIdentityId: 'office', status: 'superseded' }))
  };
  const read = ({ name }) => name === 'getSubmissionDetail' ? structuredClone(record) : { status: 'success' };
  respond(read);
  await page.loadDetail();
  assert.equal(page.data.canUpdateSubmission, true);
  const mutations = () => view.calls.filter(call => ['resubmitAudit','updateAuditSubmission','withdrawSubmission'].includes(call.name));
  return { ...view, record, read, mutations };
}

test('重提明确缺少原件时定位附件，移除并替换后可手动再提交', async () => {
  const { page, record, read, respond, mutations, notices } = await mountSubmitter();
  const signing = require('../../shared/locales/zh-CN/auditSigning');
  respond(input => input.name === 'resubmitAudit'
    ? { status: 'original_required', originalFileId: 'existing', message: 'untrusted' } : read(input));
  await page.resubmit();
  assert.deepEqual(notices, [signing.missingOriginalFile.replace('{0}', '1').replace('{1}', 'plan.pdf')]);
  assert.equal(page.data.canUpdateSubmission, true);
  assert.equal(page.data.loading, false);
  assert.equal(mutations().length, 1);
  respond(input => input.name === 'resubmitAudit' ? { status: 'original_required' } : read(input));
  await page.resubmit();
  assert.equal(notices[1], signing.originalRequired);
  page.enterEditMode();
  page.removeEditFile({ currentTarget: { dataset: { index: 0 } } });
  page.data.editNewFiles = [{ fileName: 'new.pdf', mimeType: 'application/pdf', base64: 'JVBERi0xLjQ=' }];
  respond(input => {
    if (input.name === 'uploadAuditFile') return { status: 'success', fileId: 'new', fileToken: 'ticket', fileName: 'new.pdf', mimeType: 'application/pdf' };
    if (input.name === 'updateAuditSubmission') {
      assert.equal(input.data.retainedFileIds.length, 0);
      assert.equal(input.data.files[0].fileToken, 'ticket');
      record.files = [{ id: 'new', fileName: 'new.pdf' }];
    }
    if (input.name === 'resubmitAudit') record.submission.status = 'in_progress';
    return read(input);
  });
  await page.saveEdit();
  assert.equal(page.data.files[0].id, 'new');
  assert.equal(mutations().length, 3);
  await page.resubmit();
  assert.equal(page.data.submission.status, 'in_progress');
  assert.equal(mutations().length, 4);
  assert.equal(notices.length, 2);
});

test('申请人编辑时不提交旧版本，保存和重提都在回读前关编辑区，重复点击各只写一次', async () => {
  const { page, record, read, respond, mutations, notices, markup } = await mountSubmitter();
  assert.ok(markup.includes('wx:if="{{!editMode && (canUpdateSubmission || canWithdrawSubmission)}}"'));
  assert.ok(markup.includes('wx:if="{{editMode && canUpdateSubmission}}"'));
  page.enterEditMode();
  page.onEditTitleInput({ detail: { value: 'Updated' } });
  page.onEditDescInput({ detail: { value: 'Description' } });
  page.enterEditMode();
  await page.resubmit();
  await page.withdraw();
  assert.equal(mutations().length, 0);
  assert.equal(page.data.editTitle, 'Updated');
  assert.deepEqual(Array.from(page.data.editSteps, step => step.name), ['Round 2']);
  for (const [action, name] of [['saveEdit','updateAuditSubmission'],['resubmit','resubmitAudit']]) {
    let unlock;
    const gate = new Promise(resolve => { unlock = resolve; });
    respond(async input => {
      if (input.name === name) {
        const { data } = input;
        if (name === 'updateAuditSubmission') {
          Object.assign(record.submission, { title: data.title, description: data.description, updatedAt: 'saved' });
          record.steps.push({ ...record.steps.at(-1), id: 'new', status: 'draft', round: 0, name: 'Revision' });
        } else {
          record.submission.status = 'in_progress';
          record.submission.updatedAt = 'submitted';
          record.steps = [{ ...record.steps.at(-1), status: 'pending', round: 3 }];
        }
        return { status: 'success' };
      }
      if (input.name === 'getSubmissionDetail') await gate;
      return read(input);
    });
    const write = page[action]();
    await page[action]();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(page.data.loading, true);
    assert.equal(page.data.editMode, false);
    assert.equal(page.data.pendingActionRead, true);
    assert.equal(page.data.canUpdateSubmission, false);
    page.enterEditMode();
    await page.resubmit();
    await page.saveEdit();
    await page.withdraw();
    const entries = mutations().filter(entry => entry.name === name);
    assert.equal(entries.length, 1);
    const params = entries[0].data;
    assert.equal(params.submissionId, 'case');
    if (name === 'updateAuditSubmission') {
      assert.equal(params.description, 'Description');
      assert.deepEqual(Array.from(params.retainedFileIds), ['existing']);
      assert.deepEqual(Array.from(params.steps, step => step.approverIdentityId), ['office']);
    }
    unlock();
    await write;
    assert.equal(page.data.loading, false);
    assert.equal(page.data.pendingActionRead, false);
    assert.equal(page.data.submission.title, 'Updated');
    assert.equal(page.data.submission.description, 'Description');
    if (name === 'updateAuditSubmission') {
      page.enterEditMode();
      assert.deepEqual(Array.from(page.data.editSteps, step => step.name), ['Revision']);
      assert.equal(page.data.rawStepCount, 2);
      assert.equal(page.data.flowTimeline.some(node => node.id === 'new'), false);
      page.cancelEdit();
    }
  }
  assert.equal(page.data.canUpdateSubmission, false);
  assert.equal(page.data.canWithdrawSubmission, true);
  assert.equal(page.data.submission.status, 'in_progress');
  page.enterEditMode();
  await page.saveEdit();
  await page.resubmit();
  assert.equal(page.data.editMode, false);
  assert.equal(mutations().length, 2);
  assert.deepEqual(notices, []);
});

test('申请人保存后回读失败只允许重新读取，恢复后依新状态开放操作', async () => {
  const { page, respond, read, record, mutations, notices } = await mountSubmitter();
  page.enterEditMode();
  respond(({ name }) => name === 'updateAuditSubmission' ? { status: 'success' } : { status: 'error' });
  await page.saveEdit();
  assert.equal(page.data.pendingActionRead, true);
  assert.equal(page.data.editMode, false);
  assert.equal(page.data.detailReadError, page.data.signingCopy.pendingRead);
  assert.equal(notices.at(-1), page.data.signingCopy.pendingRead);
  page.enterEditMode();
  await page.saveEdit();
  await page.resubmit();
  assert.equal(mutations().length, 1);
  respond(read);
  record.submission.status = 'approved';
  await page.loadDetail();
  assert.equal(page.data.pendingActionRead, false);
  assert.equal(page.data.canUpdateSubmission, false);
  assert.equal(page.data.canWithdrawSubmission, false);
  assert.equal(mutations().length, 1);
});

test('申请人校验被拒保留修改，超时先核对再恢复同一份未变的草稿，不自动重发', async () => {
  const { page, respond, read, mutations, notices } = await mountSubmitter();
  page.enterEditMode();
  page.onEditTitleInput({ detail: { value: 'Retain this' } });
  respond(() => ({ status: 'invalid_params' }));
  await page.saveEdit();
  assert.ok(notices[0]);
  assert.equal(page.data.editMode, true);
  assert.equal(page.data.editTitle, 'Retain this');
  assert.equal(page.data.loading, false);
  respond(() => { throw new Error('Timeout'); });
  await page.saveEdit();
  assert.equal(page.data.detailReadError, page.data.localeCopy.copy_215e3c57da);
  await page.saveEdit();
  await page.resubmit();
  assert.equal(mutations().length, 2);
  respond(read);
  await page.loadDetail();
  assert.equal(page.data.detailReadError, '');
  assert.equal(page.data.editMode, true);
  assert.equal(page.data.editTitle, 'Retain this');
  assert.equal(mutations().length, 2);
});

test('申请人取消指定后只按已保存的岗位重新提交，候选范围不能当作已指定人', async () => {
  const { page, respond, read, record, mutations } = await mountSubmitter();
  Object.assign(record.submission, { type: 'template', templateId: 't' });
  const draft = { ...record.steps[0], round: 0, status: 'draft', id: 'draft', allowApproverDesignation: true };
  draft.stepConditionsJson = JSON.stringify([
    { conditionType: 'person', personHrIds: 'a,b', assignmentIds: 'first,second' },
    { conditionType: 'person', personHrIds: 'b', assignmentIds: 'second', designationOverride: true }
  ]);
  record.steps.push(draft);
  await page.loadDetail();
  page.enterEditMode();
  page.data.templateStepOverrides = [{ stepIndex: 1, personHrIds: ['a'], assignmentIds: ['first'] }];
  page.cancelEdit();
  respond(input => {
    if (input.name === 'resubmitAudit') record.submission.status = 'in_progress';
    return read(input);
  });
  await page.resubmit();
  assert.equal(mutations().length, 1);
  assert.deepEqual(structuredClone(mutations()[0].data.stepOverrides),
    [{ stepIndex: 1, personHrIds: ['b'], assignmentIds: ['second'] }]);
});

test('申请人切换组织后丢弃迟到的上传结果，不能向新组织提交原草稿', async () => {
  const { page, respond, session, mutations } = await mountSubmitter();
  page.enterEditMode();
  page.data.editNewFiles = [{ fileName: 'new.pdf', fileId: 'local' }];
  let finish;
  respond(() => new Promise(resolve => { finish = resolve; }));
  const saving = page.saveEdit();
  session.contextId = 'other';
  finish({ status: 'success', fileId: 'uploaded' });
  await saving;
  assert.equal(mutations().length, 0);
});

test('申请人重提成功后若只读到旧轮的撤回详情，保持只读，新轮再次被驳回才允许修改', async () => {
  const { page, record, mutations } = await mountSubmitter();
  await page.resubmit();
  assert.equal(page.data.pendingActionRead, true);
  assert.equal(page.data.detailReadError, page.data.signingCopy.pendingRead);
  page.enterEditMode();
  await page.resubmit();
  assert.equal(mutations().length, 1);
  record.submission.status = 'rejected';
  record.steps.push({ ...record.steps.at(-1), status: 'rejected', round: 3, id: 'third' });
  await page.loadDetail();
  assert.equal(page.data.pendingActionRead, false);
  assert.equal(page.data.canUpdateSubmission, true);
  page.enterEditMode();
  assert.equal(page.data.editMode, true);
});

test('申请人重新提交超时后未确认时不得再送；回读审核中记录后不能改旧申请', async () => {
  const { page, record, read, mutations, respond } = await mountSubmitter();
  respond(() => { throw new Error('Timeout'); });
  await page.resubmit();
  assert.equal(page.data.detailReadError, page.data.localeCopy.copy_e6f444764d);
  await page.resubmit();
  await page.loadDetail();
  assert.equal(page.data.detailReadError, page.data.localeCopy.copy_e6f444764d);
  record.submission.status = 'in_progress';
  respond(read);
  await page.loadDetail();
  assert.equal(page.data.canUpdateSubmission, false);
  assert.equal(page.data.detailReadError, '');
  await page.resubmit();
  assert.equal(mutations().length, 1);
});
