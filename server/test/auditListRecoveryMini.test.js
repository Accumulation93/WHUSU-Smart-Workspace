'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const { createRequire } = require('node:module');
const { EventEmitter } = require('node:events');

function mount(name, options = {}) {
  const file = path.resolve(__dirname, '../../miniprogram/subpackages/audit/pages', name, name + '.js');
  const local = createRequire(file);
  const session = { token: 'current', contextId: 'a' };
  const calls = [], notices = [], routes = [];
  const scrolls = [];
  const channels = new Map();
  const bus = options.bus || new EventEmitter();
  let page, answer;
  const scope = {
    getSnapshot: () => session,
    consume(owner) {
      const changed = Boolean(owner._activeOrgSnapshot && !scope.isCurrent(owner._activeOrgSnapshot));
      owner._activeOrgSnapshot = { ...session };
      return { changed, snapshot: owner._activeOrgSnapshot };
    },
    isCurrent: state => state.contextId === session.contextId && state.token === session.token,
    beginRequest(owner, channel) {
      const request = { channel, context: session.contextId, snapshot: { ...session } };
      channels.set(channel, request);
      return request;
    },
    isRequestCurrent: (owner, request) => channels.get(request.channel) === request && session.contextId === request.context,
    invalidateRequests() { channels.clear(); }
  };
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), {
    Page(value) { page = value; }, setTimeout, clearTimeout, clearInterval, console,
    wx: { nextTick: options.nextTick || (() => {}), stopPullDownRefresh() {}, redirectTo: options.redirectTo,
      pageScrollTo: input => scrolls.push(input) },
    require(id) {
      if (options.authContext && id.endsWith('/authContext')) return options.authContext;
      if (id.endsWith('/orgSession')) return scope;
      if (options.prepare && id.endsWith('/auditInk')) return { prepareSignatureWidths: options.prepare };
      if (id.endsWith('/eventBus')) return bus;
      if (id.endsWith('/navigationBarMetrics')) return { getNavigationBarMetrics: () => ({ totalHeight: 88 }) };
      if (id.endsWith('/appToast')) return options.appToast || { showModal: value => notices.push(value.content) };
      if (id.endsWith('/trustedNavigation')) return {
        navigateToTrustedRoute(url, callbacks) { routes.push(url); callbacks?.success?.(); },
        reLaunchTrustedRoute: url => routes.push(url)
      };
      if (id.endsWith('/api')) return {
        async callFunction(request) { calls.push(request); return answer(request); },
        createRequestId: local(id).createRequestId,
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
        const flag = key.match(/^submissions\[(\d+)\]\.isUnread$/);
        if (flag) { this.data.submissions[Number(flag[1])].isUnread = value; continue; }
        const row = key.match(/^(items|submissions)\[(\d+)\]$/);
        if (row) this.data[row[1]][Number(row[2])] = value;
        else this.data[key] = value;
      }
      if (done) done();
    }
  });
  Object.assign(page.data, { hasActiveAssignment: true, submissionId: 'case' });
  return { page, session, calls, notices, routes, scrolls, respond(fn) { answer = fn; },
    markup: fs.readFileSync(file.slice(0, -3) + '.wxml', 'utf8') };
}

test('快速返回我的申请时，迟到回执只更新同一会话、申请和进度，不覆盖后续刷新', async () => {
  const flush = () => new Promise(resolve => setImmediate(resolve));
  for (const scenario of ['quick', 'inflight', 'two', 'failed', 'state_changed', 'offline', 'step', 'status', 'updated', 'role', 'login']) {
    const bus = new EventEmitter();
    const list = mount('mySubmissions', { bus });
    const view = mount('submissionDetail', { bus });
    let acknowledge, fail, release;
    const mark = new Promise((resolve, reject) => { acknowledge = resolve; fail = reject; });
    const gate = new Promise(resolve => { release = resolve; });
    const row = { id: 'case', status: 'in_progress', currentStepIndex: 1, updatedAt: '2026-12-16 10:18:00' };
    view.respond(({ name }) => name === 'markSubmissionRead' ? mark
      : { status: 'success', submission: { ...row }, userIsSubmitter: true });
    await view.page.loadDetail();
    view.page.releaseDialogScrollLock = () => {};
    view.page.onUnload();
    const item = { ...row, isUnread: true };
    if (scenario === 'step') item.currentStepIndex++;
    if (scenario === 'status') item.status = 'approved';
    if (scenario === 'updated') item.updatedAt = '2026-12-17 11:18:00';
    if (scenario === 'role') list.session.contextId = view.session.contextId = 'b';
    if (scenario === 'login') list.session.token = view.session.token = 'new';
    list.page.refreshActiveWorkContext = () => {};
    list.respond(async () => {
      if (scenario === 'inflight') await gate;
      return { status: 'success', submissions: scenario === 'two' ? [item, { ...item, id: 'other' }] : [item] };
    });
    list.page.onShow();
    await flush();
    if (scenario !== 'inflight') assert.equal(list.page.data.hasUnread, true, scenario);
    if (scenario === 'offline') fail(new Error('offline'));
    else acknowledge({ status: ['failed', 'state_changed'].includes(scenario) ? scenario : 'success' });
    await flush();
    release();
    await flush();
    const shouldRead = ['quick', 'inflight', 'two'].includes(scenario);
    assert.equal(list.page.data.submissions[0].isUnread, !shouldRead, scenario);
    assert.equal(list.page.data.hasUnread, !shouldRead || scenario === 'two', scenario);
    if (scenario === 'two') assert.equal(list.page.data.submissions[1].isUnread, true);
    assert.equal(view.calls.filter(call => call.name === 'markSubmissionRead').length, 1, scenario);
    assert.equal(list.calls.length, 1, scenario);
    assert.deepEqual([...view.notices, ...list.notices], [], scenario);
    await list.page.loadData();
    assert.equal(list.page.data.submissions[0].isUnread, true, scenario);
    list.page.onUnload();
    assert.equal(bus.listenerCount('audit:submissionRead'), 0);
  }
});

test('普通步骤的操作类型始终为审批，已撤回、处理中、已通过与已驳回分别显示实际结果', async () => {
  const { page, respond, markup } = mount('submissionDetail');
  const copy = page.data.localeCopy;
  const record = {
    status: 'success', submission: { id: 'case', currentStepIndex: 1 },
    steps: [{ id: 'first', sortOrder: 1, round: 1, stepName: '部门初审', actionType: 'pass' },
      { id: 'next', sortOrder: 2, round: 1, stepName: '终审', actionType: 'pass', status: 'pending' }]
  };
  respond(() => structuredClone(record));
  for (const [status, stepStatus, result] of [
    ['withdrawn', 'pending', page.data.signingCopy.stopped],
    ['in_progress', 'pending', page.data.signingCopy.processing],
    ['approved', 'approved', copy.copy_8984f2dd04],
    ['rejected', 'rejected', copy.copy_70d7f7f742]
  ]) {
    record.submission.status = status;
    record.steps[0].status = stepStatus;
    record.steps[1].status = status === 'approved' ? 'approved' : 'pending';
    await page.loadDetail();
    const rows = page.data.flowRounds[0].nodes.filter(row => row.type === 'step');
    assert.deepEqual(Array.from(rows, row => row.actionLabel), [copy.copy_c9695bb971, copy.copy_c9695bb971]);
    assert.equal(rows[0].flowStatusLabel, result);
    if (status === 'in_progress') assert.equal(page.data.activeApprovalStep.actionLabel, copy.copy_c9695bb971);
  }
  const admin = require('../../miniprogram/locales/zh-CN/generated/subpackages/scoring/pages/admin/admin');
  const history = require('../../miniprogram/locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/auditBehavior');
  for (const labels of [copy, admin, history]) assert.equal(labels.copy_8e2f75159e, copy.copy_c9695bb971);
  assert.notEqual(copy.copy_c9695bb971, copy.copy_1bb7eb3e1a);
  assert.ok(markup.includes('✓ {{localeCopy.copy_1bb7eb3e1a}}</button>'));
});

test('审核步骤仅有摘要时不展开，意见、岗位、直接审批和驳回原因仍可查看', async () => {
  const { page, respond, markup } = mount('submissionDetail');
  const processedAt = '2035-10-09T01:00:00Z';
  const steps = [
    { processedContextSnapshot: { name: 'A' }, comment: '   ' },
    { processedContextSnapshot: { name: 'B', role: 'admin' } },
    { processedContextSnapshot: { assignmentLabel: 'Role' } },
    { processedContextSnapshot: { directApproval: true }, originalApproverNames: ['A', '  '] },
    { processedContextSnapshot: { directApproval: true }, originalApproverNames: [' ', ''] },
    { comment: 'On record' },
    { status: 'rejected', rejectionReason: 'Reason' },
    { status: 'pending' },
    { status: 'pending', processedContextSnapshot: { bypassedStep: true }, comment: 'stale' }
  ].map((data, i) => ({ id: 's' + i, round: 1, status: 'approved', processedAt, sortOrder: i + 1, ...data }));
  const events = [
    { id: 's', eventType: 'submit', round: 1, operatorName: ' ', createdAt: processedAt },
    { id: 'a', eventType: 'edit', round: 1, comment: 'Memo' },
    { id: 'b', eventType: 'edit', round: 1, operatorName: 'C' }
  ];
  respond(() => ({ status: 'success', submission: { id: 'case', status: 'in_progress', currentStepIndex: 8 }, steps, events }));
  await page.loadDetail();
  const nodes = page.data.flowRounds[0].nodes;
  const byType = type => Array.from(nodes.filter(node => node.type === type), node => node.hasDetails);
  assert.deepEqual(byType('lifecycle'), [false, true, true]);
  assert.deepEqual(byType('step'), [false, false, true, true, false, true, true, false, false]);
  assert.equal(nodes.find(node => node.id === 's3').originalApproversText, 'A');
  const tap = key => page.toggleFlowNode({ currentTarget: { dataset: { nodeKey: key } } });
  tap('step_s2');
  assert.equal(page.data.expandedNodeKey, 'step_s2');
  for (const key of ['step_s0', 'step_s7', 'lifecycle_submit', 'missing', '']) {
    tap(key);
    assert.equal(page.data.expandedNodeKey, 'step_s2');
  }
  tap('step_s2');
  assert.equal(page.data.expandedNodeKey, '');
  assert.ok(markup.includes('wx:elif="{{node.hasDetails}}" class="flow-node '));
  assert.ok(markup.includes('<view wx:else class="flow-node {{node.flowNodeClass}}">'));
  assert.equal(markup.split('bindtap="toggleFlowNode"').length - 1, 1);
  assert.ok(markup.includes('canApprove: !directStepId && hasActiveAssignment && canApproveCurrentStep'));
  assert.ok(markup.includes('catchtap="openApprove"') && markup.includes('catchtap="openReject"'));
});

test('流程快捷入口只定位审批操作，不提交、不改草稿，离开或步骤变化时不跳转', () => {
  const { page, calls, scrolls, markup } = mount('submissionDetail');
  const shortcuts = markup.slice(markup.indexOf('<view class="flow-actions"'), markup.indexOf('</template>'));
  assert.ok(shortcuts.includes('localeCopy.copy_7bc6908a17') && shortcuts.includes('localeCopy.copy_47a12cc974'));
  assert.doesNotMatch(shortcuts, /[✓✗]|copy_1bb7eb3e1a|copy_0c90eb0204/);
  assert.ok(markup.includes('node.id === activeApprovalStepId'));
  Object.assign(page.data, {
    navTopPx: 88, activeApprovalStepId: 's', canApproveCurrentStep: true,
    submission: { status: 'in_progress' }, rejectionReason: 'draft', approvalComment: 'comment'
  });
  let complete;
  page.createSelectorQuery = () => ({
    select(selector) { assert.equal(selector, '#active-approval-card'); return this; },
    boundingClientRect() {}, selectViewport() { return this; }, scrollOffset() {},
    exec(done) { complete = done; }
  });
  const initial = JSON.stringify(page.data);
  const go = () => page.openApprove({ currentTarget: { dataset: { stepId: 's' } } });
  const position = [{ top: -250 }, { scrollTop: 900 }];
  go();
  complete(position);
  assert.equal(scrolls[0].scrollTop, 554);
  assert.equal(JSON.stringify(page.data), initial);
  go();
  page.data.activeApprovalStepId = 'next';
  complete(position);
  page.data.activeApprovalStepId = 's';
  go();
  page._pageActive = false;
  complete(position);
  assert.equal(scrolls.length, 1);
  assert.equal(calls.length, 0);
});

test('旧轮次无可见步骤和签章时不展开，有签章时保留轮次入口', async () => {
  const { page, respond } = mount('submissionDetail');
  const steps = [1, 2].map(round => ({ id: 's' + round, round, sortOrder: 1, status: 'pending' }));
  const record = { status: 'success', submission: { id: 'case', status: 'in_progress', currentStepIndex: 1 }, steps };
  respond(() => record);
  await page.loadDetail();
  assert.equal(page.data.flowRounds[0].hasDetails, false);
  assert.equal(page.data.flowRounds[0].expanded, false);
  assert.equal(page.data.flowRounds[1].hasDetails, true);
  assert.equal(page.data.flowRounds[1].nodes[0].hasDetails, false);
  page.toggleFlowRound({ currentTarget: { dataset: { index: 0 } } });
  assert.ok(!Object.hasOwn(page.data, 'flowRounds[0].expanded'));
  record.signatures = [{ id: 'record', round: 1 }];
  await page.loadDetail();
  assert.equal(page.data.flowRounds[0].hasDetails, true);
  assert.equal(page.data.flowRounds[0].signatures.length, 1);
});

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

function filteredSubmissions(size) {
  const view = mount('mySubmissions');
  const source = Array.from({ length: size }, (_, i) => ({ id: String(i + 1), status: 'in_progress', isUnread: i === 0 }));
  view.page.data.statusFilter = 'in_progress';
  const read = ({ data: { status, offset, limit } }) => ({
    status: 'success',
    submissions: source.filter(item => item.status === status).slice(offset, offset + limit).map(item => ({ ...item }))
  });
  view.respond(read);
  return { ...view, source, read, ids: () => Array.from(view.page.data.submissions, item => item.id) };
}

test('从第 151 份申请返回时重读原范围，处理缩短、读取失败和切换身份，不带回旧内容', async () => {
  for (const scenario of ['same', 'shorter', 'retry', 'forbidden', 'role', 'login']) {
    const { page, session, respond, calls, source, read, scrolls, ids } = filteredSubmissions(151);
    page.refreshActiveWorkContext = () => {};
    page.data.statusFilterIndex = 3;
    await page.onShow();
    for (let i = 0; i < 3; i++) await page.onReachBottom();
    assert.equal(ids().length, 151);
    page.viewDetail({ currentTarget: { dataset: { id: '151' } } });
    page.onHide();
    source[0].title = 'Changed';
    if (scenario === 'shorter') source.splice(49);
    if (scenario === 'role') session.contextId = 'b';
    if (scenario === 'login') session.token = 'other';
    const switched = ['role', 'login'].includes(scenario);
    respond(request => {
      if (switched) return { status: 'success', submissions: [{ id: 'new' }] };
      if (scenario === 'forbidden') return { status: 'forbidden' };
      if (scenario === 'retry' && request.data.offset === 99) throw new Error('offline');
      return read(request);
    });
    const returning = page.onShow();
    assert.deepEqual(ids(), []);
    await returning;
    if (switched || scenario === 'forbidden') {
      assert.deepEqual(ids(), switched ? ['new'] : []);
      assert.equal(scrolls.length, 0);
      assert.equal(calls.at(-1).data.status, switched ? '' : 'in_progress');
      if (!switched) assert.ok(page.data.loadError);
      page.onUnload();
      continue;
    }
    if (scenario === 'retry') {
      assert.ok(page.data.loadError);
      assert.deepEqual(ids(), []);
      respond(read);
      await page.retryList();
    }
    assert.equal(page.data.statusFilterIndex, 3);
    assert.equal(page.data.submissions[0].title, 'Changed');
    assert.deepEqual(ids(), source.map(item => item.id));
    assert.deepEqual(scrolls.map(entry => entry.selector), ['#my-submission-' + (source.length - 1)]);
    assert.equal(calls.every(call => call.data.limit <= 100), true);
    await page.loadData();
    assert.equal(ids().length, Math.min(50, source.length));
    assert.equal(scrolls.length, 1);
    page.onUnload();
  }
});

test('审核中第 1 份办结后不漏第 51 份，无变化时每页只请求一次', async () => {
  for (const changed of [false, true]) {
    const { page, source, calls, ids } = filteredSubmissions(51);
    await page.loadData();
    assert.equal(page.data.submissions.length, 50);
    if (changed) source[0].status = 'approved';
    await page.onReachBottom();
    await page.onReachBottom();
    assert.deepEqual(ids(), source.filter(item => item.status === 'in_progress').map(item => item.id));
    assert.equal(page.data.hasUnread, !changed);
    assert.equal(page._nextOffset, 0);
    assert.deepEqual(calls.map(call => call.data.offset), changed ? [0, 50, 0] : [0, 50]);
  }
});

test('多页中多份申请办结后重读可见范围，继续翻页不重复', async () => {
  const { page, source, calls, ids } = filteredSubmissions(154);
  await page.loadData();
  await page.onReachBottom();
  for (const index of [0, 45, 81]) source[index].status = 'approved';
  await page.onReachBottom();
  const expected = source.filter(item => item.status === 'in_progress').map(item => item.id);
  assert.deepEqual(ids(), expected.slice(0, 150));
  await page.onReachBottom();
  assert.deepEqual(ids(), expected);
  assert.equal(page._nextOffset, 0);
  assert.deepEqual(calls.map(call => call.data.offset), [0, 50, 100, 0, 99, 150]);
  assert.ok(calls.every(call => call.data.limit <= 100));
});

test('核对两页之间又有申请办结时不拼接旧数据，重试后只展示仍在审核的申请', async () => {
  const { page, source, calls, respond, read, ids } = filteredSubmissions(103);
  await page.loadData();
  const previous = ids();
  source[0].status = 'approved';
  respond(input => {
    if (input.data.offset === 99) source[1].status = 'approved';
    return read(input);
  });
  await page.onReachBottom();
  assert.ok(page.data.loadError);
  assert.deepEqual(ids(), previous);
  assert.deepEqual(calls.map(call => call.data.offset), [0, 50, 0, 99]);
  await page.retryList();
  await page.onReachBottom();
  assert.equal(page.data.loadError, '');
  assert.deepEqual(ids(), source.slice(2).map(item => item.id));
  assert.equal(page._nextOffset, 0);
});

test('状态变动后的重读失败可重试，切换筛选后原请求不得覆盖新列表', async () => {
  const { page, source, calls, respond, read, ids } = filteredSubmissions(51);
  await page.loadData();
  const previous = ids();
  source[0].status = 'approved';
  respond(input => input.data.offset ? read(input) : { status: 'error' });
  await page.onReachBottom();
  assert.ok(page.data.loadError);
  assert.deepEqual(ids(), previous);
  let resume;
  respond(input => input.data.offset ? read(input) : new Promise(resolve => { resume = () => resolve(read(input)); }));
  const retry = page.retryList();
  await new Promise(resolve => setImmediate(resolve));
  respond(read);
  page.onStatusFilterChange({ detail: { value: page.data.statusValues.indexOf('approved') } });
  resume();
  await retry;
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(ids(), ['1']);
  assert.equal(page.data.loading, false);
  assert.equal(page.data.loadError, '');
  assert.deepEqual(calls.map(call => call.data.offset), [0, 50, 0, 50, 0, 0]);
});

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

test('待审批更换较早的一项、同一个人修改后重提均刷新一次，点击进入新申请', async () => {
  const { page, respond, calls, routes } = mount('pendingApprovals');
  const first = { id: 'step1', submissionId: 'first', createdAt: '2026-12-24T10:00:00Z' };
  const earlier = { id: 'step2', submissionId: 'old', createdAt: '2026-12-24T09:00:00Z' };
  const next = { ...earlier, id: 'step3', submissionId: 'new', title: '借用申请', round: 1 };
  let pendingRevision = 'a', pending = [first, earlier];
  respond(({ name }) => name === 'checkPendingCount'
    ? { status: 'success', pendingRevision, count: 2, latestAt: first.createdAt }
    : { status: 'success', pendingRevision, pending });
  await page.loadData();
  await page.checkForUpdates();
  pendingRevision = 'b';
  pending = [first, next];
  await page.checkForUpdates();
  assert.equal(page.data.pending[1].submissionId, 'new');
  for (const submissionId of ['old', 'new']) page.viewDetail({ currentTarget: { dataset: { submissionId } } });
  assert.equal(routes.length, 1);
  assert.ok(routes[0].endsWith('?id=new'));
  pendingRevision = 'c';
  pending = [first, { ...next, id: 'step4', title: '借用申请（修订）', round: 2 }];
  await page.checkForUpdates();
  assert.equal(page.data.pending[1].title, pending[1].title);
  assert.equal(page.data.pending[1].round, 2);
  await page.checkForUpdates();
  assert.equal(calls.filter(call => call.name === 'listPendingApprovals').length, 3);
});

test('旧版轮询只返回数量和时间时，首条时间变化仍会更新，未变化不重读', async () => {
  const { page, respond, calls } = mount('pendingApprovals');
  let first = { id: 'step1', submissionId: 'old', createdAt: '2026-12-24T10:00:00Z' };
  respond(({ name }) => name === 'checkPendingCount'
    ? { status: 'success', count: 1, latestAt: first.createdAt }
    : { status: 'success', pending: [first] });
  await page.loadData();
  first = { id: 'step2', submissionId: 'new', createdAt: '2026-12-24T10:01:00Z' };
  await page.checkForUpdates();
  await page.checkForUpdates();
  assert.equal(page.data.pending[0].submissionId, 'new');
  assert.equal(calls.length, 4);
});

test('手动刷新完成或切换角色后，不再处理较早发出的待审轮询', async () => {
  for (const switching of [false, true]) {
    const { page, respond, calls, session } = mount('pendingApprovals');
    let finish;
    respond(() => new Promise(resolve => { finish = resolve; }));
    const polling = page.checkForUpdates();
    if (switching) session.contextId = 'b';
    respond(() => ({ status: 'success', pending: [], pendingRevision: 'new' }));
    if (!switching) await page.onPullDownRefresh();
    finish({ status: 'success', count: 1, pendingRevision: 'old' });
    await polling;
    assert.equal(calls.length, switching ? 1 : 2);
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
    assert.equal(page.data.detailReadError, page.data.localeCopy.copy_0531ed9e78);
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

function approvalMaterialView() {
  const { page, markup } = mount('submissionDetail', { nextTick: fn => fn() });
  require('../../miniprogram/utils/auditSigningDrafts').store.reset();
  Object.assign(page.data, { activeApprovalStep: { id: 'step', actionType: 'sign' },
    canApproveCurrentStep: true, files: [{ id: 'a' }, { id: 'b' }] });
  const opened = [];
  page.openSigningWorkspace = (file, mode, id) => opened.push({ file, mode, id });
  for (const id of ['a', 'b']) {
    page.data.currentSignatureFileId = id;
    page.onSignatureConfirm({ detail: { imageData: 'material-' + id } });
  }
  const tap = row => ({ currentTarget: { dataset: { sigIdx: row, materialId: page.data.pendingSignatures[row]._idx } } });
  return { page, opened, markup, tap };
}

test('两份附件先后添加签名，自动定位的是各自新增的签名，点删除只删屏幕所选材料', () => {
  const { page, opened, markup, tap } = approvalMaterialView();
  const [second, first] = page.data.pendingSignatures;
  assert.deepEqual(opened, [{ file: 'a', mode: 'move', id: first._idx }, { file: 'b', mode: 'move', id: second._idx }]);
  page.openPlacement(tap(0));
  assert.equal(opened[2].id, second._idx);
  const remove = tap(0);
  page.removePendingSign(remove);
  page.removePendingSign(remove);
  assert.deepEqual(Array.from(page.signingMaterials(), row => row.fileId), ['a']);
  assert.equal(page.signingMaterials()[0].imageData, 'material-a');
  assert.equal(markup.split('data-material-id="{{sig._idx}}"').length - 1, 2);
});

test('管理员直接审批中、回执不明和回读期间均不允许移除或替换审批材料', () => {
  const { page, opened, tap } = approvalMaterialView();
  for (const flag of ['directApproving', 'loading', 'pendingActionRead', 'signingReadFailed']) {
    page.data[flag] = true;
    page.removePendingSign(tap(0));
    page.openPlacement(tap(0));
    page.addSignatureForFile({ currentTarget: { dataset: { fileId: 'b' } } });
    page.addStampForFile({ currentTarget: { dataset: { fileId: 'b' } } });
    assert.deepEqual(Array.from(page.signingMaterials(), row => row.fileId), ['a', 'b']);
    assert.equal(page.data.sigSourcePickerVisible, false);
    assert.equal(page.data.stampPickerVisible, false);
    assert.equal(opened.length, 2);
    page.data[flag] = false;
  }
});

async function approvalReceipt(direct, prepare = async () => {}) {
  const view = mount('submissionDetail', { prepare, appToast: { showModal(options) {
    if (options.showCancel === false) {
      view.noticeTitle = options.title;
      view.notices.push(options.content);
    } else options.success({ confirm: true });
  } } });
  const { page, respond } = view;
  require('../../miniprogram/utils/auditSigningDrafts').store.reset();
  page.ensureActiveAssignment = () => true;
  const step = { id: 'review', sortOrder: 1, round: 1, status: 'pending', actionType: 'pass' };
  const next = { ...step, id: 'next', sortOrder: 2, allowApproverDesignation: true };
  view.read = () => ({ status: 'success', userIsApprover: true, canApproveCurrentStep: true,
    canDirectApprove: direct, directApprovalSteps: [{ stepId: step.id, actionType: 'pass', index: 1 }],
    submission: { id: 'case', status: 'in_progress', currentStepIndex: 1 },
    steps: [{ ...step }, { ...next }], files: [], events: [] });
  respond(view.read);
  await page.loadDetail();
  page.onApprovalCommentInput({ detail: { value: 'first' } });
  if (!direct) {
    page.setData({ personPickerMode: 'designateNext', personPickerSelectedList: [{ id: 'person', assignmentId: 'role' }] });
    page.confirmPersonPicker();
  }
  view.submit = () => direct ? page.submitDirectApproval() : page.confirmApprovalDirect({ currentTarget: { dataset: { action: 'approve' } } });
  return view;
}

test('审批拒绝只补读一次，原步骤确已办理时才提示，下一步不带旧签章和指定人', async () => {
  for (const scenario of ['approved', 'rejected', 'next', 'withdrawn', 'bypassed', 'event', 'round', 'denied', 'file']) {
    const view = await approvalReceipt(false);
    const { page, calls, respond, submit, read, notices } = view;
    const original = page._signingDraft;
    original.materials.push({ signatureType: 'signature', fileId: 'one', imageData: 'draft' });
    const next = read();
    const step = next.steps[0];
    next.canApproveCurrentStep = ['next', 'round', 'file'].includes(scenario);
    if (scenario === 'round') {
      step.status = 'rejected';
      next.steps.push({ ...step, round: 2, id: 'other', status: 'pending' });
    } else if (scenario === 'next') {
      step.status = 'approved';
      next.submission.currentStepIndex = 2;
    } else if (scenario === 'withdrawn') next.submission.status = 'withdrawn';
    else if (scenario === 'file') next.files = [{ id: 'new', fileHash: 'new' }];
    else if (scenario !== 'denied') {
      next.submission.status = step.status = scenario === 'rejected' ? 'rejected' : 'approved';
      if (scenario === 'bypassed') step.processedContextSnapshot = { bypassedStep: true };
      if (scenario === 'event') next.events.push({ eventType: 'approve', stepId: step.id, round: 1,
        operatorContextSnapshot: JSON.stringify({ bypassedStep: true }) });
    }
    respond(({ name }) => name === 'approveStep' ? { status: 'forbidden' } : next);
    await submit();
    assert.equal(page.data.submission.status, next.submission.status, scenario);
    assert.equal(page.data.canApproveCurrentStep, next.canApproveCurrentStep, scenario);
    assert.equal(notices.includes(page.data.localeCopy.approvalAlreadyHandled), ['approved', 'rejected', 'next'].includes(scenario), scenario);
    if (scenario === 'next') assert.equal(view.noticeTitle, page.data.localeCopy.stepNumber(1));
    assert.equal(page.data.approvalComment, '', scenario);
    assert.equal(page.data.designatedNextPersons.length, 0, scenario);
    assert.equal(page.data.pendingSignatures.length, 0, scenario);
    assert.notEqual(original, page._signingDraft);
    if (scenario === 'denied') {
      assert.equal(notices[0], require('../../miniprogram/locales/zh-CN/requestFeedback').forbidden);
      assert.equal(original.locked, false);
    }
    assert.deepEqual(calls.map(req => req.name), ['getSubmissionDetail', 'approveStep', 'getSubmissionDetail']);
  }
});

test('弹窗驳回被拒后原步骤仍可办理，保留理由与取消前的正文，允许本人修改后提交', async () => {
  const { page, calls, respond, read, notices } = await approvalReceipt(false);
  const original = page._signingDraft;
  page.onRejectionReasonInput({ detail: { value: 'inline' } });
  page.openReject({ currentTarget: { dataset: { stepId: 'review' } } });
  page.onRejectionReasonInput({ detail: { value: 'edited' } });
  respond(({ name }) => name === 'rejectStep' ? { status: 'forbidden' } : read());
  await page.confirmApproval();
  assert.equal(page.data.approvalVisible, true);
  assert.equal(page.data.rejectionReason, 'edited');
  assert.equal(page._signingDraft, original);
  assert.equal(page.data.designatedNextPersons[0].assignmentId, 'role');
  assert.deepEqual(notices, [require('../../miniprogram/locales/zh-CN/requestFeedback').writeRejected]);
  page.closeApproval();
  assert.equal(page.data.rejectionReason, 'inline');
  page.onRejectionReasonInput({ detail: { value: 'corrected' } });
  const final = read();
  final.canApproveCurrentStep = false;
  final.steps[0].rejectionReason = 'corrected';
  final.submission.status = final.steps[0].status = 'rejected';
  respond(({ name }) => name === 'rejectStep' ? { status: 'success' } : final);
  await page.submitStepDecision('reject');
  assert.deepEqual(calls.map(req => req.name), ['getSubmissionDetail', 'rejectStep', 'getSubmissionDetail', 'rejectStep', 'getSubmissionDetail']);
  assert.equal(calls[3].data.rejectionReason, 'corrected');
  assert.equal(page.data.steps[0].rejectionReason, 'corrected');
});

test('复核断网、失权或关键信息不足时只允许重新读取，确认原步骤后才恢复意见和指定人', async () => {
  const feedback = require('../../miniprogram/locales/zh-CN/requestFeedback');
  for (const scenario of ['role', 'wrong', 'duplicate', 'missing', 'network', 'forbidden', 'not_found']) {
    const { page, calls, submit, respond, read, notices } = await approvalReceipt(false);
    const original = page._signingDraft;
    const partial = read();
    if (scenario === 'role') delete partial.canApproveCurrentStep;
    if (scenario === 'wrong') partial.submission.id = 'other';
    if (scenario === 'duplicate') partial.steps.push({ ...partial.steps[0], id: 'duplicate' });
    if (scenario === 'missing') partial.steps = [];
    if (scenario === 'network') partial.status = 'error';
    const unavailable = ['forbidden', 'not_found'].includes(scenario);
    if (unavailable) partial.status = scenario;
    respond(({ name }) => name === 'approveStep' ? { status: 'state_changed' } : partial);
    await submit();
    assert.deepEqual(notices, [unavailable ? feedback.resourceUnavailable : feedback.readFailed], scenario);
    assert.equal(page.data.signingReadFailed, true);
    assert.equal(page.data.detailReadError, notices[0]);
    await submit();
    await page.submitStepDecision('reject');
    respond(read);
    await page.loadDetail();
    assert.equal(page.data.detailReadError, '');
    assert.equal(page._signingDraft, original);
    assert.equal(page.data.approvalComment, 'first');
    assert.equal(page.data.designatedNextPersons[0].assignmentId, 'role');
    assert.deepEqual(calls.map(req => req.name), ['getSubmissionDetail', 'approveStep', 'getSubmissionDetail', 'getSubmissionDetail']);
  }
});

test('复核期间重复点击只发一次，换岗或离页后丢弃补读结果，直接处理拒绝不走普通审批复核', async () => {
  for (const change of ['switch', 'leave', 'step', 'submission', 'direct']) {
    const { page, calls, submit, respond, read, session, notices } = await approvalReceipt(change === 'direct');
    const pending = Promise.withResolvers();
    respond(({ name }) => name === 'getSubmissionDetail' ? pending.promise : { status: 'forbidden' });
    const decision = submit();
    await new Promise(resolve => setImmediate(resolve));
    if (change === 'direct') {
      await decision;
      assert.deepEqual(calls.map(req => req.name), ['getSubmissionDetail', 'directApproveSubmission']);
      continue;
    }
    await submit();
    if (change === 'switch') session.contextId = 'new';
    if (change === 'leave') { page.releaseDialogScrollLock = () => {}; page.onUnload(); }
    if (change === 'step') page.data.activeApprovalStepId = 'new';
    if (change === 'submission') page.data.submissionId = 'new';
    const done = read();
    done.canApproveCurrentStep = false;
    done.submission.status = done.steps[0].status = 'approved';
    pending.resolve(done);
    await decision;
    assert.equal(page.data.submission.status, 'in_progress');
    assert.deepEqual(notices, []);
    assert.deepEqual(calls.map(req => req.name), ['getSubmissionDetail', 'approveStep', 'getSubmissionDetail']);
  }
});

for (const direct of [false, true]) {
  const operation = direct ? 'directApproveSubmission' : 'approveStep';
  test(operation + ' 回执丢失后禁止修改、重复提交及改为驳回，只读刷新失败仍锁定，确认同一步未处理才恢复原稿', async () => {
    const { page, calls, respond, submit, read, notices } = await approvalReceipt(direct);
    respond(() => { throw direct ? { statusCode: 504 } : { errMsg: 'request:fail timeout', timedOut: true }; });
    await submit();
    const unknown = page.data.localeCopy.copy_0531ed9e78;
    assert.deepEqual(notices, [unknown]);
    assert.equal(page.data.detailReadError, unknown);
    assert.equal(page.data.signingReadFailed, true);
    assert.equal(calls[1].data.comment, 'first');
    assert.equal(calls[1].data.stepId, 'review');
    if (!direct) assert.deepEqual([...calls[1].data.designatedNextAssignmentIds], ['role']);
    page.onApprovalCommentInput({ detail: { value: 'second' } });
    page.removeDesignatedNextPerson({ currentTarget: { dataset: { assignmentId: 'role' } } });
    assert.equal(page.data.approvalComment, 'first');
    await submit();
    await page.submitStepDecision('reject');
    await page.submitStepDecision('approve');
    await page.loadDetail();
    assert.equal(page.data.detailReadError, unknown);
    await submit();
    respond(read);
    await page.loadDetail();
    assert.equal(page.data.detailReadError, '');
    assert.equal(page.data.signingReadFailed, false);
    assert.equal(page.data.approvalComment, 'first');
    if (!direct) assert.equal(page.data.designatedNextPersons[0].assignmentId, 'role');
    assert.deepEqual(calls.map(req => req.name), ['getSubmissionDetail', operation, 'getSubmissionDetail', 'getSubmissionDetail']);
  });

  test(operation + ' 明确拒绝可修改，成功后刷新失败不允许重交，刷新成功按服务器记录展示', async () => {
    const { page, calls, respond, submit, read } = await approvalReceipt(direct);
    respond(() => ({ status: 'invalid_params' }));
    await submit();
    assert.equal(page.data.signingReadFailed, false);
    page.onApprovalCommentInput({ detail: { value: 'corrected' } });
    respond(req => ({ status: req.name === operation ? 'success' : 'error' }));
    await submit();
    assert.equal(calls[2].data.comment, 'corrected');
    assert.equal(page.data.detailReadError, page.data.signingCopy.pendingRead);
    await submit();
    const done = read();
    done.canApproveCurrentStep = done.canDirectApprove = false;
    done.submission.status = done.steps[0].status = 'approved';
    done.steps[0].comment = calls[2].data.comment;
    respond(() => done);
    await page.loadDetail();
    assert.equal(page.data.steps[0].comment, 'corrected');
    assert.equal(page.data.approvalComment, '');
    assert.deepEqual(calls.map(req => req.name), ['getSubmissionDetail', operation, operation, 'getSubmissionDetail', 'getSubmissionDetail']);
  });
}

test('审批签署材料准备失败尚未提交，原稿继续可编辑', async () => {
  const { page, calls, submit } = await approvalReceipt(false, async () => { throw new Error('timeout'); });
  await submit();
  assert.equal(page.data.detailReadError, '');
  page.onApprovalCommentInput({ detail: { value: 'corrected' } });
  assert.equal(page.data.approvalComment, 'corrected');
  assert.deepEqual(calls.map(req => req.name), ['getSubmissionDetail']);
});

test('另一设备已经通过或驳回时，无论详情能否直接读回，都明确提示本次操作未重做', async () => {
  for (const action of ['approve', 'reject']) {
    for (const failRead of [false, true]) {
      const { page, calls, respond, read, notices } = await approvalReceipt(false);
      const prior = read();
      const key = action === 'approve' ? 'comment' : 'rejectionReason';
      prior.canApproveCurrentStep = false;
      prior.submission.status = prior.steps[0].status = action === 'approve' ? 'approved' : 'rejected';
      prior.steps[0][key] = 'other device';
      respond(req => req.name === 'getSubmissionDetail' ? (failRead ? { status: 'error' } : prior)
        : { status: 'success', idempotent: true });
      page.onRejectionReasonInput({ detail: { value: 'my reason' } });
      await page.submitStepDecision(action);
      assert.deepEqual(notices, [page.data.localeCopy.approvalAlreadyHandled]);
      if (failRead) {
        assert.equal(page.data.detailReadError, page.data.localeCopy.approvalAlreadyHandled);
        await page.submitStepDecision(action);
        respond(() => prior);
        await page.loadDetail();
      }
      assert.equal(page.data.steps[0][key], 'other device');
      assert.equal(page.data.approvalComment, '');
      assert.equal(page.data.rejectionReason, '');
      assert.deepEqual(calls.filter(req => req.name !== 'getSubmissionDetail').map(req => req.name), [action + 'Step']);
    }
  }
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

function mountAuditCreation(mode) {
  const dialogs = [];
  const view = mount('submissionDetail', { appToast: { showModal(dialog) { dialogs.push(dialog); } } });
  const { page } = view;
  page.ensureActiveAssignment = () => true;
  page.refreshActiveWorkContext = () => {};
  Object.assign(page.data, {
    action: 'create', submissionId: '', createTitle: '申请', createDesc: '活动', createMode: mode,
    selectedTemplateId: 'blueprint', templatePreviewSteps: [{ stepIndex: 1, actionType: 'pass' }],
    uploadedFiles: [{ fileName: 'report.pdf', mimeType: 'application/pdf', base64: 'JVBERi0xLjQ=' }],
    adHocSteps: [{ name: '初审', approverType: 'identity', approverIdentityId: 'office', actionType: 'pass' }]
  });
  return {
    ...view, dialogs, feedback: require('../../miniprogram/locales/zh-CN/requestFeedback'),
    upload: { status: 'success', fileId: 'file', fileToken: 'ticket', fileName: 'report.pdf' },
    write: mode === 'template' ? 'startAuditSubmission' : 'startAdHocAudit'
  };
}

for (const mode of ['template', 'ad_hoc']) {
  test('首次提交没有可靠回执时只允许查看本人申请，返回原页也不重新发起 ' + mode, async () => {
    for (const failure of [
      { timedOut: true }, { statusCode: 408, status: 'timeout' }, { statusCode: 503, status: 'invalid_params' },
      { status: 'error', message: 'internal-error' }, { status: 'network_failed' }, { status: 'request_in_progress' },
      { status: 'unrecognized_response' }, { status: 'unexpected' }, { status: 'success' }, { status: 'success', id: '  ' }, null
    ]) {
      const { page, feedback, upload, write, calls, respond, markup, dialogs, routes } = mountAuditCreation(mode);
      respond(({ name }) => {
        if (name === 'uploadAuditFile') return upload;
        if (failure && (failure.timedOut || failure.statusCode)) throw failure;
        return failure;
      });
      await Promise.all([page.submitAudit(), page.submitAudit()]);
      assert.equal(page.data.loading, false);
      assert.equal(page.data.createResultUnknown, true);
      assert.equal(dialogs[0].title, feedback.unknownTitle);
      assert.equal(dialogs[0].content, page.data.localeCopy.createResultUnknown);
      assert.ok(markup.includes('wx:if="{{createResultUnknown}}"'));
      assert.ok(markup.includes('bindtap="checkMySubmissions"'));
      await page.submitAudit();
      page.checkMySubmissions();
      assert.deepEqual(routes, ['/subpackages/audit/pages/mySubmissions/mySubmissions']);
      page.onHide();
      page.onShow();
      await page.submitAudit();
      assert.deepEqual(calls.map(call => call.name), ['uploadAuditFile', write]);
      assert.equal(dialogs.length, 1);
    }
  });

  test('创建后隐藏页面仅向原工作角色提示结果不明 ' + mode, async () => {
    for (const changed of [true, false]) {
      const { page, session, upload, respond, dialogs, calls } = mountAuditCreation(mode);
      respond(({ name }) => {
        if (name === 'uploadAuditFile') return upload;
        page.onHide();
        if (changed) session.contextId = 'different';
        throw new Error('lost');
      });
      await page.submitAudit();
      assert.equal(dialogs.length, 0);
      assert.equal(page.data.createResultUnknown, !changed);
      if (!changed) {
        page.onShow();
        assert.equal(dialogs[0].content, page.data.localeCopy.createResultUnknown);
        await page.submitAudit();
      }
      assert.equal(calls.length, 2);
    }
  });

  test('第二份附件中断或缺凭据不发创建，明确拒绝后仍可修改并成功 ' + mode, async () => {
    const { page, upload, write, calls, respond, dialogs, feedback } = mountAuditCreation(mode);
    page.data.uploadedFiles.push({ ...page.data.uploadedFiles[0], fileName: 'second.pdf' });
    let attempts = 0, uploads = 0;
    respond(({ name, data }) => {
      if (name === 'uploadAuditFile') {
        uploads++;
        if (uploads === 2) throw { timedOut: true };
        if (uploads === 3) return { status: 'success', fileId: 'no-ticket' };
        return { ...upload, fileId: 'file-' + uploads, fileName: data.fileName };
      }
      return ++attempts === 1 ? { status: 'invalid_params', message: 'raw-error' } : { status: 'success', id: 'saved' };
    });
    for (let i = 0; i < 2; i++) {
      await page.submitAudit();
      assert.equal(dialogs[i].title, page.data.localeCopy.copy_c363ddef77);
      assert.equal(dialogs[i].content, page.data.localeCopy.copy_060a64d6e7);
      assert.equal(attempts, 0);
      assert.equal(page.data.loading, false);
      assert.equal(page.data.createResultUnknown, false);
      assert.equal(page.data.uploadedFiles.length, 2);
    }
    await page.submitAudit();
    assert.equal(dialogs[2].content, feedback.invalidInput);
    assert.equal(page.data.createResultUnknown, false);
    page.onTitleInput({ detail: { value: '已修正' } });
    await page.submitAudit();
    const submissions = calls.filter(call => call.name === write);
    assert.equal(submissions.length, 2);
    assert.equal(submissions[1].data.title, '已修正');
    assert.deepEqual(Array.from(submissions[1].data.files, file => file.fileName), ['report.pdf', 'second.pdf']);
    assert.equal(page._createdSubmissionId, 'saved');
  });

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
      templatePreviewSteps: [{ stepIndex: 1, actionType: 'pass', allowApproverDesignation: true }],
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
        record = { id: 'new-id', title: data.title, description: data.description, status: 'in_progress', currentStepIndex: 1, type: mode };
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

async function mountSubmitter(options) {
  const view = mount('submissionDetail', options);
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

test('旧申请续审后只改标题仍保留前序步骤，保存的草稿优先于历史流程', async () => {
  const { page, record, read, respond, mutations } = await mountSubmitter();
  const step = (round, sortOrder, name, status) => ({ ...record.steps[0], id: round + '-' + sortOrder,
    round, sortOrder, name, status });
  record.steps = [
    step(1, 1, '部门初审', 'approved'), step(1, 2, '负责人审批', 'rejected'),
    step(2, 2, '负责人审批', 'approved'), step(1, 3, '归档核对', 'superseded'),
    step(2, 3, '归档核对', 'superseded')
  ];
  await page.loadDetail();
  assert.equal(page.data.flowProgressPercent, 67);
  page.enterEditMode();
  const expected = ['部门初审', '负责人审批', '归档核对'];
  assert.deepEqual(Array.from(page.data.editSteps, item => item.name), expected);
  page.onEditTitleInput({ detail: { value: '新标题' } });
  respond(input => {
    if (input.name === 'updateAuditSubmission') {
      record.submission.updatedAt = 'saved';
      record.submission.title = input.data.title;
      record.steps.push(...input.data.steps.map((item, index) => step(0, index + 1, item.name, 'draft')));
      return { status: 'success' };
    }
    return read(input);
  });
  await page.saveEdit();
  assert.deepEqual(Array.from(mutations()[0].data.steps, item => item.name), expected);
  assert.deepEqual(Array.from(page.editableSubmissionSteps(), item => item.round), [0, 0, 0]);
  assert.equal(page.data.rawStepCount, 5);
});

const flowTap = dataset => ({ currentTarget: { dataset } });
const settleFlow = () => new Promise(resolve => setImmediate(resolve));
const availableFlows = { status: 'success', templates: [
  { id: 'A', name: '行政审核', stepCount: 1 }, { id: 'B', name: '活动审核', stepCount: 1 }
] };
const previewFlow = id => ({ status: 'success', steps: [
  { stepIndex: 1, name: id, allowApproverDesignation: true, actionType: 'pass' }
] });

test('修改自定义申请时可以切模板、指定审核人并保存，切回自定义保留草稿和附件', async () => {
  const { page, calls, respond, read, record, mutations, notices, markup } = await mountSubmitter();
  respond(input => {
    const { name, data } = input;
    if (name === 'listAvailableFlowTemplates') return availableFlows;
    if (name === 'previewTemplateSteps') return previewFlow(data.templateId);
    if (name === 'listEligibleApprovers') return { status: 'success', approvers: [officer] };
    if (name === 'uploadAuditFile') return { status: 'success', fileId: 'new', fileName: 'new.pdf', fileToken: 'ticket' };
    if (name === 'updateAuditSubmission') {
      Object.assign(record.submission, { type: data.type, templateId: data.templateId, title: data.title });
      record.files.push({ id: 'new', fileName: 'new.pdf' });
    }
    return read(input);
  });
  page.enterEditMode();
  page.onEditTitleInput({ detail: { value: '已修订' } });
  page.data.editNewFiles = [{ fileName: 'new.pdf', mimeType: 'application/pdf', base64: 'JVBERi0xLjQ=' }];
  const previous = structuredClone(page.data.editSteps);
  page.onEditTypeChange(flowTap({ type: 'template' }));
  await settleFlow();
  assert.equal(page.data.flowTemplates.length, 2);
  assert.equal(markup.split('is="flowTemplatePicker"').length - 1, 2);
  assert.match(markup, /<template name="flowTemplatePicker">[\s\S]*?catchtap="onTemplateSelect"/);
  await page.saveEdit();
  assert.equal(notices.pop(), page.data.localeCopy.copy_0172f60994);
  assert.equal(calls.some(call => call.name === 'uploadAuditFile'), false);
  assert.equal(mutations().length, 0);
  page.onTemplateSelect(flowTap({ id: 'B' }));
  await settleFlow();
  assert.equal(page.data.editTemplateId, 'B');
  assert.equal(page.data.templatePreviewSteps[0].name, 'B');
  await page.openTemplateStepPersonPicker(flowTap({ stepIndex: 1 }));
  const designation = calls.find(call => call.name === 'listEligibleApprovers').data;
  assert.equal(designation.templateId, 'B');
  assert.ok(!designation.editSubmissionId);
  page.confirmSharedPersonPicker({ detail: { keys: ['a', 'b'], items: picker.normalizeOptions([officer], 'assignment') } });
  page.onEditTypeChange(flowTap({ type: 'ad_hoc' }));
  assert.deepEqual(structuredClone(page.data.editSteps), previous);
  page.onEditTypeChange(flowTap({ type: 'template' }));
  await settleFlow();
  assert.equal(calls.filter(call => call.name === 'previewTemplateSteps').length, 1);
  assert.equal(page.data.editTitle, '已修订');
  assert.equal(page.data.editNewFiles.length, 1);
  await page.saveEdit();
  assert.equal(mutations().length, 1);
  const saved = mutations()[0].data;
  assert.equal(saved.templateId, 'B');
  assert.equal(saved.steps, null);
  assert.deepEqual(Array.from(saved.retainedFileIds), ['existing']);
  assert.equal(saved.files[0].fileToken, 'ticket');
  assert.deepEqual(structuredClone(saved.stepOverrides), [{ stepIndex: 1, personHrIds: ['h'], assignmentIds: ['a', 'b'] }]);
  assert.equal(page.data.submission.templateId, 'B');
  assert.equal(page.data.submission.title, '已修订');
  assert.equal(page.data.files.length, 2);
  assert.equal(notices.length, 0);
});

test('取消编辑后旧模板目录不能写回，切回自定义保存不带模板或指定信息', async () => {
  const { page, respond, read, mutations } = await mountSubmitter();
  let finishList;
  respond(input => input.name === 'listAvailableFlowTemplates' ? new Promise(resolve => { finishList = resolve; }) : read(input));
  page.enterEditMode();
  page.onEditTypeChange(flowTap({ type: 'template' }));
  page.cancelEdit();
  finishList(availableFlows);
  await settleFlow();
  assert.equal(page.data.flowTemplates.length, 0);
  respond(input => {
    if (input.name === 'listAvailableFlowTemplates') return availableFlows;
    if (input.name === 'previewTemplateSteps') return previewFlow('A');
    return read(input);
  });
  page.enterEditMode();
  page.onEditTypeChange(flowTap({ type: 'template' }));
  await settleFlow();
  page.onTemplateSelect(flowTap({ id: 'A' }));
  await settleFlow();
  page.onEditTypeChange(flowTap({ type: 'ad_hoc' }));
  await page.saveEdit();
  const saved = mutations()[0].data;
  assert.equal(saved.type, 'ad_hoc');
  assert.equal(saved.steps[0].name, 'Round 2');
  assert.equal(saved.templateId, '');
  assert.equal(saved.stepOverrides.length, 0);
});

test('原模板失效且无模板可选时清除旧预览，列表失败可重试，空流程不得先上传', async () => {
  const { page, record, read, respond, calls, notices, mutations } = await mountSubmitter();
  Object.assign(record.submission, { type: 'template', templateId: 'unavailable' });
  await page.loadDetail();
  let list = { status: 'error' };
  respond(input => input.name === 'listAvailableFlowTemplates' ? list : read(input));
  page.enterEditMode();
  page.data.editNewFiles = [{ fileName: 'new.pdf', base64: 'JVBERi0xLjQ=' }];
  await settleFlow();
  assert.equal(notices.length, 1);
  assert.notEqual(notices[0], page.data.localeCopy.copy_ca5c78dc29);
  list = { status: 'success', templates: [] };
  page.onEditTypeChange(flowTap({ type: 'template' }));
  await settleFlow();
  assert.equal(page.data.editTemplateId, '');
  assert.equal(page.data.templatePreviewSteps.length, 0);
  await page.saveEdit();
  assert.equal(notices.at(-1), page.data.localeCopy.copy_ca5c78dc29);
  page.onEditTypeChange(flowTap({ type: 'ad_hoc' }));
  await page.saveEdit();
  assert.equal(notices.at(-1), page.data.localeCopy.copy_9167c33257);
  assert.equal(calls.some(call => call.name === 'uploadAuditFile' || call.name === 'previewTemplateSteps'), false);
  assert.equal(mutations().length, 0);
});

test('修改原模板沿用原申请校验，换模板清除旧指定，预览失败可重新点选同一项', async () => {
  const { page, record, read, respond, calls, mutations } = await mountSubmitter();
  Object.assign(record.submission, { type: 'template', templateId: 'A' });
  await page.loadDetail();
  let fail = true;
  respond(input => {
    if (input.name === 'listAvailableFlowTemplates') return availableFlows;
    if (input.name === 'previewTemplateSteps') return fail && input.data.templateId === 'B'
      ? { status: 'error' } : previewFlow(input.data.templateId);
    if (input.name === 'listEligibleApprovers') return { status: 'success', approvers: [officer] };
    return read(input);
  });
  page.enterEditMode();
  await settleFlow();
  await page.openTemplateStepPersonPicker(flowTap({ stepIndex: 1 }));
  assert.equal(calls.find(call => call.name === 'listEligibleApprovers').data.editSubmissionId, 'case');
  page.confirmSharedPersonPicker({ detail: { keys: ['a', 'b'], items: picker.normalizeOptions([officer], 'assignment') } });
  page.onTemplateSelect(flowTap({ id: 'B' }));
  await settleFlow();
  assert.equal(page.data.templateStepOverrides.length, 0);
  await page.saveEdit();
  assert.equal(mutations().length, 0);
  fail = false;
  page.onTemplateSelect(flowTap({ id: 'B' }));
  await settleFlow();
  assert.equal(page.data.templatePreviewSteps[0].name, 'B');
  assert.equal(page.data.templateStepOverrides[0].assignmentIds.length, 0);
});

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

for (const status of ['withdrawn', 'rejected']) {
  for (const change of ['附件', '步骤', '未写入']) {
    test(status + ' 保存结果未确认（' + change + '），主表时间相同也按实际回读处理编辑器', async () => {
      const { page, record, read, respond, mutations, notices } = await mountSubmitter();
      Object.assign(record.submission, { status, description: 'Memo' });
      const draft = { ...record.steps.at(-1), id: 'draft-1', round: 0, status: 'draft' };
      record.steps.push(draft);
      if (change === '步骤') record.steps.push({ ...draft, id: 'draft-2', sortOrder: 2, name: 'Review' });
      await page.loadDetail();
      page.enterEditMode();
      if (change === '步骤') {
        page.removeEditStep(flowTap({ index: 1 }));
      } else {
        page.removeEditFile(flowTap({ index: 0 }));
        page._attachmentContents = { local: 'JVBERi0xLjQ=' };
        page.setData({ editNewFiles: [{ fileId: 'local', fileName: 'plan.pdf', mimeType: 'application/pdf' }] });
      }
      respond(input => {
        if (input.name === 'uploadAuditFile') {
          return { status: 'success', fileId: 'upload', fileToken: 'token', fileName: input.data.fileName };
        }
        if (input.name === 'updateAuditSubmission') {
          if (change === '附件') record.files = [{ id: 'new-file', fileName: input.data.files[0].fileName }];
          if (change === '步骤') record.steps = record.steps.filter(step => step.round > 0).concat({ ...draft, id: 'new-step' });
          throw new Error('Timeout');
        }
        return read(input);
      });
      await page.saveEdit();
      assert.equal(page.data.detailReadError, page.data.localeCopy.copy_215e3c57da);
      const sent = mutations()[0].data;
      assert.equal(sent.title, 'Old');
      assert.equal(sent.description, 'Memo');
      assert.equal(sent.steps.length, 1);
      assert.equal(sent.files.length, change === '步骤' ? 0 : 1);
      assert.equal(sent.retainedFileIds.length, change === '步骤' ? 1 : 0);
      await page.saveEdit();
      await page.loadDetail();
      assert.equal(page.data.detailReadError, '');
      assert.equal(page.data.submission.updatedAt, 'initial');
      assert.equal(page.data.submission.status, status);
      assert.equal(page.data.editMode, change === '未写入');
      assert.equal(page.data.editNewFiles.length, change === '未写入' ? 1 : 0);
      assert.deepEqual(notices, [page.data.localeCopy.copy_215e3c57da]);
      if (change === '未写入') {
        assert.equal(page._attachmentContents.local, 'JVBERi0xLjQ=');
        assert.equal(page.data.editFiles.length, 0);
      } else {
        assert.equal(page._attachmentContents, null);
        await page.saveEdit();
        page.enterEditMode();
        assert.equal(page.data.editFiles[0].id, change === '附件' ? 'new-file' : 'existing');
        assert.equal(page.data.editSteps.length, 1);
      }
      assert.equal(mutations().length, 1);
    });
  }
}

test('回读时忽略旧轮次及返回顺序变化，同数量替换有效步骤或切换模板则关闭旧编辑器', async () => {
  for (const change of ['history', 'step', 'template', 'type']) {
    const { page, record, mutations, notices, respond, read } = await mountSubmitter();
    record.files.push({ id: 'other', fileName: 'second.pdf' });
    record.steps.push({ ...record.steps.at(-1), id: 'draft', round: 0, status: 'draft' });
    if (change === 'template') {
      Object.assign(record.submission, { type: 'template', templateId: 'original' });
      respond(input => {
        if (input.name === 'listAvailableFlowTemplates') return { status: 'success', templates: [{ id: 'original' }, { id: 'another' }] };
        if (input.name === 'previewTemplateSteps') return { status: 'success', steps: [record.steps.at(-1)] };
        return read(input);
      });
    }
    await page.loadDetail();
    page.enterEditMode();
    await settleFlow();
    page.onEditDescInput({ detail: { value: 'Local' } });
    record.files.reverse();
    record.steps[0].id = 'historical-change';
    if (change === 'step') record.steps.at(-1).id = 'other-draft';
    if (change === 'template') record.submission.templateId = 'another';
    if (change === 'type') Object.assign(record.submission, { type: 'template', templateId: 'another' });
    await page.loadDetail();
    assert.equal(page.data.editMode, change === 'history');
    assert.equal(page.data.editDesc, change === 'history' ? 'Local' : '');
    assert.equal(mutations().length, 0);
    assert.deepEqual(notices, []);
  }
});

async function mountVersionedSubmitter() {
  const decisions = [];
  const view = await mountSubmitter({ appToast: { showModal: async () => ({ confirm: decisions.shift() }) } });
  const { page, record } = view;
  record.editVersion = 'a'.repeat(64);
  await page.loadDetail();
  function changeRemote() {
    record.editVersion = 'b'.repeat(64);
    record.files.push({ id: 'other', fileName: 'remote.pdf' });
    record.steps.push({ ...record.steps.at(-1), id: 'revision', round: 0, status: 'draft', name: 'New flow' });
  }
  return { ...view, decisions, changeRemote };
}

test('撤回申请删去首步后，保存和重开均在重提前展示新步骤，原审批轮次单独保留', async () => {
  const { page, record, respond, read, mutations, markup } = await mountVersionedSubmitter();
  record.steps = ['部门初审', '终审'].map((stepName, index) => ({
    ...record.steps[index], sortOrder: index + 1, round: 1, stepName, status: 'pending'
  }));
  await page.loadDetail();
  assert.equal(page.data.latestRevision, null);
  respond(input => {
    if (input.name === 'updateAuditSubmission') {
      record.steps.push(...input.data.steps.map((row, index) => ({
        ...row, stepName: row.name, id: 'draft-' + index, sortOrder: index + 1, round: 0, status: 'draft'
      })));
      record.editVersion = 'b'.repeat(64);
    }
    if (input.name === 'resubmitAudit') {
      record.submission.status = 'in_progress';
      record.steps = record.steps.map(row => row.round === 0
        ? { ...row, round: 2, id: 'fresh', status: 'pending' } : { ...row, status: 'superseded' });
    }
    return read(input);
  });
  page.enterEditMode();
  page.removeEditStep(flowTap({ index: 0 }));
  await page.saveEdit();
  const checkPreview = data => {
    assert.equal(data.editMode, false);
    assert.equal(data.editConflict, null);
    assert.ok(data.hasSavedRevision);
    assert.deepEqual(Array.from(data.latestRevision.steps, row => row.previewName), ['终审']);
    assert.equal(data.latestRevision.count, data.localeCopy.stepCount(1));
    assert.deepEqual(Array.from(data.flowRounds, round => round.round), [1]);
    assert.deepEqual(Array.from(data.flowTimeline.filter(node => node.type === 'step'), node => node.stepName),
      ['部门初审', '终审']);
  };
  checkPreview(page.data);
  const reopened = mount('submissionDetail');
  reopened.respond(read);
  await reopened.page.loadDetail();
  checkPreview(reopened.page.data);
  page.enterEditMode();
  page.cancelEdit();
  checkPreview(page.data);
  assert.equal(mutations().length, 1);
  const detail = markup.slice(markup.indexOf('<!-- Flow Visualization -->'), markup.indexOf('bindtap="resubmit"'));
  assert.ok(detail.indexOf('flowRounds') < detail.indexOf('localeCopy.resubmitStepsTitle'));
  assert.ok(detail.includes('!editMode && hasSavedRevision'));
  assert.ok(markup.includes('readOnly: true, title: title, steps: latestRevision.steps'));
  await page.resubmit();
  assert.equal(page.data.latestRevision, null);
  assert.equal(page.data.hasSavedRevision, false);
  assert.deepEqual(Array.from(page.data.flowRounds, round => round.round), [1, 2]);
  assert.deepEqual(Array.from(page.editableSubmissionSteps(), row => row.stepName), ['终审']);
});

test('已保存的重提步骤只对获准重提的申请人展示，不沿用旧指定、候选名单或失去权限前的预览', async () => {
  const { page, record, mutations } = await mountVersionedSubmitter();
  Object.assign(record.submission, { type: 'template', templateId: 'A', status: 'rejected' });
  const current = { ...record.steps[1], id: 'saved', round: 0, status: 'draft', stepName: '复核',
    actionType: 'sign', conditionFacts: [{ conditionType: 'person', personNames: ['新指定'] }] };
  record.steps[1].conditionFacts = [{ conditionType: 'person', personNames: ['旧指定'] }];
  record.steps.push(current);
  await page.loadDetail();
  assert.equal(page.data.hasSavedRevision, true);
  assert.equal(page.data.latestRevision.steps[0].actionLabel, page.data.localeCopy.copy_49cbf30d6b);
  assert.deepEqual(Array.from(page.data.latestRevision.steps[0].conditionView.groups[0].people), ['新指定']);
  page.enterEditMode();
  assert.equal(page.data.editMode, true);
  for (const [userIsSubmitter, canUpdateSubmission, status] of [
    [true, false, 'rejected'], [false, true, 'withdrawn'], [true, true, 'draft'], [true, true, 'in_progress']
  ]) {
    Object.assign(record, { userIsSubmitter, canUpdateSubmission });
    record.submission.status = status;
    await page.loadDetail();
    assert.equal(page.data.hasSavedRevision, false);
    assert.equal(page.data.latestRevision, null);
  }
  assert.equal(mutations().length, 0);
});

test('本页草稿启用返回保护时，对照区从最新申请到放弃按钮独立滚动，普通编辑仍使用页面滚动', () => {
  const { markup } = mount('submissionDetail');
  const start = markup.indexOf('<scroll-view id="audit-conflict-scroll"');
  const end = markup.indexOf('</scroll-view>', start);
  assert.ok(start > 0 && end > start);
  const panel = markup.slice(start, end);
  assert.ok(panel.includes('wx:if="{{editConflict && !loading && !detailReadError}}" scroll-y '));
  assert.ok(panel.includes('height: calc(100vh - {{navTopPx}}px)'));
  let previous = -1;
  for (const item of ['is="submissionSummary"', 'is="submissionLatestSteps"', 'is="submissionMaterials"',
    'localeCopy.conflictDraftTitle', 'editConflict.files', 'id="audit-conflict-discard"', 'is="submissionFooter"']) {
    const index = panel.indexOf(item);
    assert.ok(index > previous, item);
    previous = index;
  }
  assert.ok(!panel.includes('<input') && !panel.includes('<textarea'));
  assert.ok(markup.indexOf('id="page-edit-title"') > end);
  assert.ok(markup.indexOf('<draft-leave-guard active="{{!!editConflict') > end);
});

test('两处修改同一份申请，过期时回读失败只可重试读取，恢复后保留本地稿与当前有效流程，放弃需要确认', async () => {
  const { page, changeRemote, read, respond, mutations, notices, decisions, markup } = await mountVersionedSubmitter();
  page.enterEditMode();
  page.onEditTitleInput({ detail: { value: 'Local title' } });
  page.onEditDescInput({ detail: { value: 'Local memo' } });
  page._attachmentContents = { local: 'JVBERi0xLjQ=' };
  page.setData({ editNewFiles: [{ fileId: 'local', fileName: 'local.pdf', mimeType: 'application/pdf' }] });
  changeRemote();
  respond(input => {
    if (input.name === 'uploadAuditFile') return { status: 'success', fileId: 'file-2', fileToken: 'token', fileName: input.data.fileName };
    if (input.name === 'updateAuditSubmission') return { status: 'state_changed' };
    return { status: 'error' };
  });
  await page.saveEdit();
  assert.equal(mutations()[0].data.editVersion, 'a'.repeat(64));
  assert.match(mutations()[0].data.editRequestId, /^[a-zA-Z0-9_-]{16,96}$/);
  assert.equal(page.data.detailReadError, page.data.localeCopy.conflictReadFailed);
  await page.saveEdit();
  assert.equal(mutations().length, 1);
  respond(read);
  await page.loadDetail();
  assert.equal(page.data.detailReadError, '');
  assert.equal(notices.at(-1), page.data.localeCopy.editConflict);
  assert.equal(page.data.editMode, true);
  assert.deepEqual(Array.from(page.data.latestRevision.steps, row => row.name), ['New flow']);
  assert.deepEqual(Array.from(page.data.files, row => row.fileName), ['plan.pdf', 'remote.pdf']);
  assert.deepEqual(Array.from(page.data.editConflict.files), ['plan.pdf', 'local.pdf']);
  assert.equal(page.data.editSteps[0].name, 'Round 2');
  page.cancelEdit();
  page.onEditTitleInput({ detail: { value: 'Late' } });
  page.removeEditNewFile(flowTap({ index: 0 }));
  page.removeEditStep(flowTap({ index: 0 }));
  await page.saveEdit();
  await page.resubmit();
  decisions.push(false, true);
  await page.discardConflictDraft();
  assert.equal(page.data.editTitle, 'Local title');
  assert.equal(page.data.editDesc, 'Local memo');
  assert.equal(page.data.editSteps.length, 1);
  assert.equal(page.data.editNewFiles.length, 1);
  assert.equal(page._attachmentContents.local, 'JVBERi0xLjQ=');
  await page.discardConflictDraft();
  assert.equal(page.data.editConflict, null);
  assert.equal(page._attachmentContents, null);
  assert.equal(page.data.editMode, false);
  assert.equal(mutations().length, 1);
  page.enterEditMode();
  assert.equal(page.data.editFiles.length, 2);
  assert.equal(page.data.editSteps[0].name, 'New flow');
  await page.saveEdit();
  assert.equal(mutations().length, 2);
  assert.equal(mutations()[1].data.editVersion, 'b'.repeat(64));
  assert.deepEqual(Array.from(mutations()[1].data.retainedFileIds), ['existing', 'other']);
  assert.ok(markup.includes('bindtap="discardConflictDraft"'));
  assert.ok(markup.includes('<draft-leave-guard active="{{!!editConflict'));
  assert.ok(markup.includes('user-select="{{true}}">{{editTitle}}'));
  assert.ok(markup.includes('user-select="{{true}}">{{editDesc}}'));
});

for (const result of ['applied', 'other', 'unchanged', 'locked']) {
  test('响应丢失时只用本次保存的版本和请求编号核对，结果 ' + result, async () => {
    const { page, changeRemote, record, read, respond, mutations, calls, notices } = await mountVersionedSubmitter();
    page.enterEditMode();
    page.onEditTitleInput({ detail: { value: 'Local title' } });
    respond(() => { throw Error('Timeout'); });
    await page.saveEdit();
    const sent = mutations()[0].data;
    assert.equal(sent.editVersion, 'a'.repeat(64));
    assert.ok(sent.editRequestId);
    if (result !== 'unchanged') changeRemote();
    record.editApplied = result === 'applied';
    if (record.editApplied) record.submission.title = sent.title;
    if (result === 'locked') {
      record.canUpdateSubmission = false;
      record.submission.status = 'in_progress';
      delete record.editVersion;
    }
    await page.loadDetail();
    assert.equal(page.data.detailReadError, page.data.localeCopy.copy_215e3c57da);
    respond(read);
    await page.loadDetail();
    const checks = calls.filter(c => c.name === 'getSubmissionDetail' && c.data.editRequestId);
    assert.equal(checks.length, 2);
    for (const { data } of checks) {
      assert.equal(data.editRequestId, sent.editRequestId);
      assert.equal(data.editVersion, sent.editVersion);
    }
    assert.equal(page.data.editMode, result === 'other' || result === 'unchanged');
    assert.equal(!!page.data.editConflict, result === 'other');
    if (result === 'other') {
      assert.equal(page.data.editTitle, 'Local title');
      assert.equal(notices.at(-1), page.data.localeCopy.editConflictUncertain);
    }
    if (result === 'applied') assert.equal(page.data.submission.title, 'Local title');
    if (result === 'unchanged') assert.equal(page.data.editTitle, 'Local title');
    if (result === 'locked') assert.equal(page.data.editTitle, '');
    assert.equal(mutations().length, 1);
  });
}

test('旧页面重提被拒时展示最新附件及步骤，用户再次点击后才使用新版本重提', async () => {
  const { page, record, read, changeRemote, respond, mutations, notices } = await mountVersionedSubmitter();
  changeRemote();
  respond(input => input.name === 'resubmitAudit' ? { status: 'state_changed' } : read(input));
  await page.resubmit();
  assert.equal(mutations().length, 1);
  assert.equal(mutations()[0].data.editVersion, 'a'.repeat(64));
  assert.equal('editRequestId' in mutations()[0].data, false);
  assert.equal(page.data.editConflict, null);
  assert.equal(page.data.files[1].fileName, 'remote.pdf');
  assert.equal(page.data.latestRevision.steps[0].name, 'New flow');
  assert.equal(notices.at(-1), page.data.localeCopy.resubmitConflict);
  respond(input => {
    if (input.name === 'resubmitAudit') {
      record.submission.status = 'in_progress';
      record.steps.push({ ...record.steps.at(-1), id: 'third', round: 3, status: 'pending' });
    }
    return read(input);
  });
  await page.resubmit();
  assert.equal(mutations().length, 2);
  assert.equal(mutations()[1].data.editVersion, 'b'.repeat(64));
  assert.equal(page.data.submission.status, 'in_progress');
  assert.equal(page.data.latestRevision, null);
});

test('修改模板首步指定，保存回读后使用最新版本与指定任职重新提交', async () => {
  const { page, record, read, respond, calls, mutations, notices } = await mountVersionedSubmitter();
  const expected = [{ stepIndex: 1, personHrIds: ['h'], assignmentIds: ['a'] }];
  const makeStep = (assignment, round) => ({
    stepName: 'Review', actionType: 'pass', sortOrder: 1, round, id: 'step-' + round,
    allowApproverDesignation: true, status: round === 0 ? 'draft' : 'pending',
    stepConditionsJson: JSON.stringify([
      { conditionType: 'person', personHrIds: 'h', assignmentIds: 'a,b' },
      { conditionType: 'person', personHrIds: 'h', assignmentIds: assignment, designationOverride: true }
    ])
  });
  Object.assign(record.submission, { type: 'template', templateId: 'A' });
  record.steps.push(makeStep('b', 0));
  respond(input => {
    const { name, data } = input;
    if (name === 'listAvailableFlowTemplates') return availableFlows;
    if (name === 'previewTemplateSteps') return previewFlow(data.templateId);
    if (name === 'listEligibleApprovers') return { status: 'success', approvers: [officer] };
    if (name === 'updateAuditSubmission') {
      record.editVersion = 'b'.repeat(64);
      record.steps = record.steps.filter(step => step.round !== 0).concat(makeStep(data.stepOverrides[0].assignmentIds[0], 0));
    } else if (name === 'resubmitAudit') {
      record.submission.status = 'in_progress';
      record.steps = record.steps.filter(step => step.round !== 0).concat(makeStep(data.stepOverrides[0].assignmentIds[0], 3));
      delete record.editVersion;
    }
    return read(input);
  });
  await page.loadDetail();
  page.enterEditMode();
  await settleFlow();
  await page.openTemplateStepPersonPicker(flowTap({ stepIndex: 1 }));
  assert.equal(calls.find(call => call.name === 'listEligibleApprovers').data.editSubmissionId, 'case');
  assert.deepEqual(Array.from(page.data.personPickerSelectedIds), ['b']);
  page.confirmSharedPersonPicker({ detail: { keys: ['a'], items: picker.normalizeOptions([officer], 'assignment') } });
  await page.saveEdit();
  assert.equal(page.data.editMode, false);
  assert.deepEqual(structuredClone(mutations()[0].data.stepOverrides), expected);
  assert.equal(mutations()[0].data.editVersion, 'a'.repeat(64));
  assert.equal(page.editableSubmissionSteps()[0].round, 0);
  await page.resubmit();
  assert.equal(mutations().length, 2);
  assert.equal(mutations()[1].name, 'resubmitAudit');
  assert.equal(mutations()[1].data.editVersion, 'b'.repeat(64));
  assert.deepEqual(structuredClone(mutations()[1].data.stepOverrides), expected);
  assert.equal(page.data.submission.status, 'in_progress');
  assert.equal(page.editableSubmissionSteps()[0].round, 3);
  assert.equal(JSON.parse(page.editableSubmissionSteps()[0].stepConditionsJson)[1].assignmentIds, 'a');
  assert.deepEqual(notices, []);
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

test('主动撤回直接重提或取消修改后只保留首步指定，驳回、旧接续和清除指定不沿用', async () => {
  const step = (round, sortOrder, status, selected) => ({
    id: round + '-' + sortOrder, round, sortOrder, status, allowApproverDesignation: true, actionType: 'pass',
    stepConditionsJson: JSON.stringify([
      { conditionType: 'person', personHrIds: 'b,c', assignmentIds: 'role-b,role-c' },
      ...(selected ? [{ conditionType: 'person', designationOverride: true, personHrIds: selected, assignmentIds: 'role-' + selected }] : [])
    ])
  });
  const first = step(2, 1, 'approved', 'b');
  const next = step(2, 2, 'pending', 'c');
  const rejected = { ...next, status: 'rejected' };
  for (const [name, steps, expected, status = 'withdrawn'] of [
    ['直接撤回', [step(2, 1, 'pending', 'b'), next], 'b'],
    ['首步办完后撤回', [first, next], 'b'],
    ['修改后取消', [first, next], 'b'],
    ['更早的驳回不影响本轮', [step(1, 1, 'rejected', 'c'), first, next], 'b'],
    ['驳回', [first, rejected], '', 'rejected'],
    ['驳回后撤回', [first, rejected], ''],
    ['旧版接续后撤回', [first, rejected, step(3, 2, 'pending', 'c')], ''],
    ['改过指定', [first, next, step(0, 1, 'draft', 'c')], 'c'],
    ['驳回后明确重新指定', [first, rejected, step(0, 1, 'draft', 'c')], 'c', 'rejected'],
    ['清除指定', [first, next, step(0, 1, 'draft')], ''],
    ['原始候选', [step(2, 1, 'pending'), next], '']
  ]) {
    const { page, record, respond, read, mutations } = await mountVersionedSubmitter();
    Object.assign(record.submission, { status, type: 'template', templateId: 'A' });
    record.steps = steps;
    respond(input => {
      if (input.name === 'listAvailableFlowTemplates') return availableFlows;
      if (input.name === 'previewTemplateSteps') return previewFlow(input.data.templateId);
      if (input.name === 'resubmitAudit') {
        record.submission.status = 'in_progress';
        record.steps = steps.filter(row => row.round > 0).concat(step(4, 1, 'pending', input.data.stepOverrides[0]?.personHrIds[0]));
      }
      return read(input);
    });
    await page.loadDetail();
    if (['修改后取消', '驳回后撤回', '旧版接续后撤回'].includes(name)) {
      page.enterEditMode();
      await settleFlow();
      assert.deepEqual(Array.from(page.data.templateStepOverrides[0].assignmentIds), expected ? ['role-' + expected] : [], name);
      page.cancelEdit();
    }
    await page.resubmit();
    assert.equal(mutations().length, 1, name);
    assert.deepEqual(structuredClone(mutations()[0].data.stepOverrides), expected
      ? [{ stepIndex: 1, personHrIds: [expected], assignmentIds: ['role-' + expected] }] : [], name);
    assert.equal(page.data.submission.status, 'in_progress', name);
  }
});

test('重提明确拒绝失效指定，保留已保存修改，改选后手动重提使用新指定', async () => {
  const { page, record, respond, read, mutations, notices } = await mountVersionedSubmitter();
  Object.assign(record.submission, { type: 'template', templateId: 'A' });
  const step = (personHrIds, assignmentIds, round) => ({
    id: 'step-' + round, sortOrder: 1, actionType: 'pass', round, status: round === 0 ? 'draft' : 'pending',
    allowApproverDesignation: true,
    stepConditionsJson: JSON.stringify([{ conditionType: 'person', personHrIds, assignmentIds, designationOverride: true }]),
    conditionFacts: [{ conditionType: 'person', personNames: personHrIds === 'h' ? [officer.name] : [] }]
  });
  record.steps.push(step('former', 'inactive', 0));
  respond(input => {
    const { name, data } = input;
    if (name === 'listAvailableFlowTemplates') return availableFlows;
    if (name === 'previewTemplateSteps') return previewFlow(data.templateId);
    if (name === 'listEligibleApprovers') return { status: 'success', approvers: [officer] };
    if (name === 'resubmitAudit' || name === 'updateAuditSubmission') {
      const selected = data.stepOverrides[0];
      if (selected.assignmentIds[0] === 'inactive') return { status: 'first_approver_unavailable' };
      const submit = name === 'resubmitAudit';
      record.steps = record.steps.filter(row => row.round > 0).concat(
        step(selected.personHrIds[0], selected.assignmentIds[0], submit ? 3 : 0));
      if (submit) record.submission.status = 'in_progress';
      else record.editVersion = 'b'.repeat(64);
    }
    return read(input);
  });
  await page.loadDetail();
  await page.resubmit();
  assert.equal(notices.at(-1), page.data.signingCopy.resubmitApproverUnavailable);
  assert.ok(notices.at(-1));
  assert.equal(page.data.detailReadError, '');
  assert.equal(page.data.hasSavedRevision, true);
  assert.equal(page.data.canUpdateSubmission, true);
  assert.equal(mutations().length, 1);
  page.enterEditMode();
  await settleFlow();
  page.onEditDescInput({ detail: { value: '补充说明' } });
  await page.saveEdit();
  assert.equal(notices.at(-1), page.data.signingCopy.saveApproverUnavailable);
  assert.ok(notices.at(-1));
  assert.equal(page.data.detailReadError, '');
  assert.equal(page.data.editMode, true);
  assert.equal(page.data.editDesc, '补充说明');
  assert.equal(page.data.editFiles[0].fileName, 'plan.pdf');
  assert.equal(page.data.templateStepOverrides[0].assignmentIds[0], 'inactive');
  await page.openTemplateStepPersonPicker(flowTap({ stepIndex: 1 }));
  page.confirmSharedPersonPicker({ detail: { keys: ['a'], items: picker.normalizeOptions([officer], 'assignment') } });
  await page.saveEdit();
  assert.deepEqual(Array.from(page.data.latestRevision.steps[0].conditionView.groups[0].people), [officer.name]);
  assert.equal(page.data.files[0].fileName, 'plan.pdf');
  await page.resubmit();
  assert.deepEqual(mutations().map(row => row.data.stepOverrides[0].assignmentIds[0]), ['inactive', 'inactive', 'a', 'a']);
  assert.equal(mutations()[2].data.description, '补充说明');
  assert.equal(page.data.submission.status, 'in_progress');
  assert.equal(page.data.latestRevision, null);
});

test('撤回后指派人任职失效但服务端未明确失败原因，按结果未知处理，不放宽范围重发', async () => {
  const { page, record, respond, read, mutations, notices } = await mountVersionedSubmitter();
  Object.assign(record.submission, { type: 'template', templateId: 'A' });
  Object.assign(record.steps.at(-1), {
    status: 'pending', allowApproverDesignation: true,
    stepConditionsJson: JSON.stringify([{ conditionType: 'person', personHrIds: 'b', assignmentIds: 'former', designationOverride: true }]),
    conditionFacts: [{ conditionType: 'person', personNames: [], unresolved: true }]
  });
  respond(input => input.name === 'resubmitAudit' ? { status: 'error' } : read(input));
  await page.loadDetail();
  await page.resubmit();
  assert.deepEqual(structuredClone(mutations()[0].data.stepOverrides), [{ stepIndex: 1, personHrIds: ['b'], assignmentIds: ['former'] }]);
  assert.equal(notices.at(-1), page.data.localeCopy.copy_e6f444764d);
  assert.equal(page.data.detailReadError, page.data.localeCopy.copy_e6f444764d);
  await page.resubmit();
  await page.loadDetail();
  assert.equal(mutations().length, 1);
  assert.equal(page.data.submission.status, 'withdrawn');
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
