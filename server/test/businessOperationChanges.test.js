'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
for (const key of ['DB_USER', 'DB_PASSWORD', 'JWT_SECRET', 'AUTH_IDENTITY_SECRET']) {
  process.env[key] ||= 'business-operation-changes-unit-' + key;
}

const pool = require('../src/config/db');
const { orgStorage } = require('../src/utils/orgContext');
const operations = require('../src/utils/operationContext');
const submission = require('../src/modules/audit/models/auditSubmission');
const step = require('../src/modules/audit/models/auditSubmissionStep');
const booking = require('../src/modules/venue/models/venueBooking');
const identity = require('../src/core/models/unifiedIdentity');
const adminPermission = require('../src/core/models/adminPermission');
const organization = require('../src/core/models/organization');
const calendar = require('../src/core/models/calendar');
const directory = require('../src/core/models/contactDirectory');

const actor = { organizationId: 'org-1', personId: 'actor', role: 'admin', adminLevel: 'super_admin' };
const privateText = 'SensitiveSample123';
const ok = { affectedRows: 1, changedRows: 1 };

test('旧认证及权限审计仅写入双方和操作，合并、撤岗及场地经办凭据仍能关联', async () => {
  const rows = [];
  const connection = { async query(sql, params) { rows.push({ sql, params }); return [ok]; } };
  await operations.runAudit('/api/admin/auth/security/passphrase', () => true, async () => {
    const state = operations.currentAudit();
    const entry = { connection, actorPersonId: 'actor', targetPersonId: 'target', organizationId: 'org-1',
      accountId: 'account', contextId: 'context', requestId: privateText, ip: '127.0.0.1',
      detail: { deviceKey: privateText, previousName: privateText, nextStudentId: privateText, comment: privateText,
        sourcePersonId: 'source', assignmentId: 'job', bookingId: 'booking', permissions: [privateText] } };
    for (const eventType of ['person_identity_corrected', 'admin_passphrase_configured', 'admin_session_revoked',
      'auth_policy_updated', 'persons_merged', 'membership_assignment_revoked', 'venue_booking_direct_approved']) {
      await identity.appendAuditEvent({ ...entry, eventType });
      const { params } = rows.at(-1);
      assert.deepEqual(params.slice(1, 10), [eventType, 'actor', 'target', null, 'org-1', null, state.traceId, null, 'success']);
    }
    assert.deepEqual(rows.map(row => JSON.parse(row.params[10])), [
      null, null, null, null, { sourcePersonId: 'source' }, { assignmentId: 'job' }, { bookingId: 'booking', assignmentId: 'job' }
    ]);
    await identity.appendAuditEvent({ ...entry, eventType: 'auth_context_activated' });
    assert.deepEqual(rows.at(-1).params.slice(4), [null, 'org-1', 'context', state.traceId, null, 'success', null]);
    await adminPermission.createAuditLog(connection, { id: 'log', orgId: 'org-1', operatorId: 'admin-1',
      targetAdminId: 'admin-2', action: 'partial_update', snapshot: { [privateText]: true } });
    assert.deepEqual(rows.at(-1).params, ['log', 'org-1', 'admin-1', 'admin-2', 'partial_update']);
    assert.deepEqual(state.changes, [{ entity: 'administrator', action: 'partial_update', id: 'admin-2' }]);
    assert.ok(!JSON.stringify(rows).includes(privateText));
  });
});

test('读取认证日志必须指定组织，仅投影必要字段且不展示超过九十天的历史业务凭据', async t => {
  let queries = 0;
  t.mock.method(pool, 'query', async (sql, params) => {
    queries++;
    assert.match(sql, /WHERE e\.organization_id = \? AND e\.created_at >= UTC_TIMESTAMP\(\) - INTERVAL \? DAY/);
    assert.doesNotMatch(sql, /e\.\*|detail_json|ip_hash|request_id/);
    assert.deepEqual(params, ['org-1', 90, 100]);
    return [[{ id: 'ok' }]];
  });
  assert.deepEqual(await identity.listAuditEvents('', 1), []);
  assert.deepEqual(await identity.listAuditEvents('org-1', 250), [{ id: 'ok' }]);
  assert.equal(queries, 1);
});

// 仅模拟数据库响应。每个用例复用同一连接，事务观察、提交记录及字段过滤都走正式实现。
function exercise(t, respond, work) {
  return operations.runAudit('/api/test', () => true, () => orgStorage.run(actor.organizationId, async () => {
    const state = operations.currentAudit();
    const conn = {
      async beginTransaction() {}, async rollback() {}, async commit() {},
      async query(sql, params) {
        if (sql.includes('information_schema.COLUMNS')) {
          const prefix = params[0] === 'audit_submissions' ? 'submitted' : 'processed';
          return [['_person_id', '_assignment_id', '_context_snapshot'].map(suffix => ({ COLUMN_NAME: prefix + suffix }))];
        }
        const rows = respond(sql, params);
        if (rows === undefined) assert.fail('unexpected SQL ' + sql);
        return [rows];
      }
    };
    operations.observeTransactions(conn);
    t.mock.method(pool, 'query', async () => assert.fail('unexpected query outside transaction'));
    t.mock.method(pool, 'withTransaction', async callback => {
      const before = state.changes.length;
      await conn.beginTransaction();
      try {
        const result = await callback(conn);
        assert.equal(state.changes.length, before);
        await conn.commit();
        return result;
      } catch (error) {
        await conn.rollback();
        throw error;
      }
    });
    await work(state);
    assert.equal(state.truncated, false);
    assert.ok(!JSON.stringify(state.changes).includes(privateText));
  }));
}

test('审核新建与驳回只保留状态、步骤及轮次，审批意见、表单和签章不进入变更记录', t =>
  exercise(t, (sql, params) => {
    assert.equal(params.at(-1), actor.organizationId);
    if (sql.includes('FROM audit_submission_steps')) return [{ id: 'step', status: 'pending', round: 0,
      sort_order: 2, action_type: 'sign', step_name: privateText }];
    if (sql.includes('FROM audit_submissions')) return [{ id: 'audit', status: 'in_progress',
      current_step_index: 2, previous_reject_step_index: null, type: 'template', title: privateText }];
    if (/^(INSERT INTO|UPDATE) audit_submission/.test(sql)) return ok;
  }, async state => {
    await pool.withTransaction(async conn => {
      await submission.create('audit', { submittedBy: 'member', submissionNumber: privateText, title: privateText,
        status: 'in_progress', currentStepIndex: 2, submittedContextSnapshot: { name: privateText } }, conn);
      await step.create('step', { submissionId: 'audit', sortOrder: 2, round: 0, stepName: privateText }, conn);
    });
    await pool.withTransaction(async conn => {
      await submission.getByIdForUpdate('audit', conn);
      await step.getByIdForUpdate('step', conn);
      await step.updateStatus('step', { status: 'rejected', comment: privateText, rejectionReason: privateText,
        processedContextSnapshot: { signature: privateText } }, conn);
      await submission.update('audit', { status: 'rejected', previousRejectStepIndex: 2 }, conn);
    });
    assert.equal(state.changes.length, 4);
    const [created, firstStep, rejected, result] = state.changes;
    assert.deepEqual(created.before, { exists: false });
    assert.deepEqual(created.after, result.before);
    assert.deepEqual(firstStep.after, rejected.before);
    assert.deepEqual(rejected.after, { status: 'rejected', stepIndex: 2, round: 0, type: 'sign' });
    assert.deepEqual(result.after, { status: 'rejected', currentStepIndex: 2, rejectStep: 2, type: 'template' });
  }));

test('场地借用连续改时、推进步骤、通过时各自接续上次状态，未更改行不记账', t =>
  exercise(t, (sql, params) => {
    if (sql.includes('FROM venue_bookings')) return [{ id: 'booking', status: 'pending', title: privateText,
      approval_current_step: 0, approval_total_steps: 2, approval_reject_step: null,
      time_start: '2026-12-10 09:00:00', time_end: '2026-12-10 11:00:00' }];
    if (sql.startsWith('UPDATE venue_bookings')) return params[0] === '2026-12-10 09:00:00' ? { affectedRows: 1, changedRows: 0 } : ok;
  }, async state => {
    await pool.withTransaction(async conn => {
      await booking.getByIdForUpdate('booking', conn);
      await booking.updateTimeStart('booking', '2026-12-10 09:00:00', conn);
      await booking.updateTimeStart('booking', '2026-12-10 09:30:00', conn);
      await booking.updateApprovalFlowState('booking', { currentStep: 1, totalSteps: 2, approvalFlowState: { name: privateText } }, conn);
      await booking.updateStatus('booking', 'approved', 'approver', privateText, conn);
    });
    assert.equal(state.changes.length, 3);
    const [start, progress, approval] = state.changes;
    assert.equal(start.before.timeStart, '2026-12-10T09:00:00.000Z');
    assert.equal(start.after.timeStart, '2026-12-10T09:30:00.000Z');
    assert.deepEqual(progress.before, start.after);
    assert.equal(progress.after.currentStep, 1);
    assert.deepEqual(approval.before, progress.after);
    assert.equal(approval.after.status, 'approved');
  }));

test('回滚后新事务不得沿用旧原值，连接复用且未锁行时不猜测原状态', t =>
  exercise(t, sql => {
    if (sql.startsWith('INSERT INTO venue_bookings') || sql.startsWith('UPDATE venue_bookings')) return ok;
  }, async state => {
    await assert.rejects(pool.withTransaction(async conn => {
      await booking.create('booking', { title: privateText, timeStart: '2026-12-10 09:00:00',
        timeEnd: '2026-12-10 11:00:00', approvalFlowSnapshot: { value: privateText } }, conn);
      assert.equal(operations.currentTransaction(conn).changes.length, 1);
      throw new Error('late failure');
    }), /late failure/);
    await pool.withTransaction(conn => booking.updateTimeStart('booking', '2026-12-10 09:30:00', conn));
    assert.equal(state.rolledBack, 1);
    assert.deepEqual(state.changes, []);
  }));

test('任职撤销、账号冻结及凭据撤销不保存个人凭据，拒绝冻结本人不记成功', t =>
  exercise(t, (sql, params) => {
    if (sql.includes('SELECT ma.*')) return [{ id: 'job', membership_id: 'membership', org_id: 'org-1',
      assignment_kind: privateText, department_id: 'd', identity_id: 'i', work_group_id: 'g', status: 'active' }];
    if (sql.includes('SELECT department_id, identity_id, work_group_id')) return [];
    if (sql.includes('FROM accounts a')) return [{ id: 'account', person_id: params[0], status: 'verified',
      token_version: 5, student_id: privateText, credential_hash: privateText }];
    if (/^(INSERT|UPDATE)/.test(sql)) return ok;
  }, async state => {
    await identity.revokeMembershipAssignment({ id: 'job', organizationId: actor.organizationId }, actor);
    await identity.setAccountFrozen('target', true, actor);
    await pool.withTransaction(conn => identity.revokeRecoveryCredential('account', 'passphrase', conn));
    await assert.rejects(identity.setAccountFrozen(actor.personId, true, actor), { code: 'self_freeze_forbidden' });
    await organization.update(actor.organizationId, privateText);
    assert.equal(state.rolledBack, 1);
    assert.equal(state.changes.length, 4);
    const [assignment, account, credential, org] = state.changes;
    assert.deepEqual(assignment, { entity: 'membership_assignment', action: 'revoke', id: 'job' });
    assert.deepEqual(account, { entity: 'account', action: 'freeze', id: 'account' });
    assert.deepEqual(credential, { entity: 'account_credential', action: 'revoke', id: 'account' });
    assert.deepEqual(org.after, { exists: true, nameChanged: true });
  }));

test('管理员授权与撤销关联同一管理员，不记录学号、姓名或微信绑定信息', t =>
  exercise(t, sql => {
    if (sql.includes('FROM admin_info')) return [{ id: 'administrator', admin_level: 'super_admin', org_id: '',
      student_id: privateText, name: privateText }];
    if (sql.includes('FROM persons p')) return [{ id: 'person' }];
    if (sql.includes('FROM admin_grants WHERE legacy_admin_id') || sql.includes('FROM accounts a')) return [];
    if (sql.includes('FROM admin_grants ag')) return [{ id: 'actual-grant', status: 'active', admin_level: 'super_admin',
      legacy_admin_id: 'administrator', account_status: 'verified', person_id: 'person' }];
    if (sql.includes('FROM admin_grants other')) return [{ person_id: 'person' }, { person_id: 'other' }];
    if (/^(INSERT|UPDATE)/.test(sql)) return ok;
  }, async state => {
    await pool.withTransaction(conn => identity.syncLegacyAdminGrant(conn, 'administrator'));
    await pool.withTransaction(conn => identity.revokeLegacyAdminGrant(conn, 'administrator'));
    assert.equal(state.changes.length, 2);
    const [grant, revoke] = state.changes;
    assert.equal(grant.id, 'administrator');
    assert.equal(revoke.id, grant.id);
    assert.deepEqual(grant, { entity: 'administrator', id: 'administrator', action: 'grant' });
    assert.deepEqual(revoke, { entity: 'administrator', id: 'administrator', action: 'revoke' });
  }));

test('账号恢复只记录实际送审的申请，不记录恢复编号或冻结账号的模拟回执', t => {
  let frozen = false;
  return exercise(t, sql => {
    if (sql.includes('FROM auth_bootstrap_sessions')) return [{ id: 'bootstrap', openid_hash: privateText }];
    if (sql.includes('FROM persons p')) return [{ person_id: 'person', account_id: 'account',
      account_status: frozen ? 'frozen' : 'verified' }];
    if (/^(INSERT|UPDATE)/.test(sql)) return ok;
  }, async state => {
    const input = { name: privateText, studentId: privateText, organizationId: actor.organizationId };
    const request = await identity.startRecovery('bootstrap', input);
    assert.equal(request.accepted, true);
    frozen = true;
    assert.equal((await identity.startRecovery('bootstrap', input)).accepted, true);
    assert.deepEqual(state.changes, [{ entity: 'account_recovery', id: 'account', action: 'request' }]);
    assert.ok(!JSON.stringify(state.changes).includes(request.recoveryRequestId));
  });
});

test('私人日程保存、改时及规则停用均记录版本，拒绝旧版本且不记录日程正文', t => {
  const authorize = async () => ({ manage: true });
  const input = { title: privateText, description: privateText, location: privateText, visibility: 'private',
    startDate: '2026-12-25', endDate: '2026-12-25', startTime: '09:00', endTime: '11:00' };
  let row;
  t.mock.method(identity, 'lockActiveBusinessSubjects', async () => {});
  t.mock.method(directory, 'catalog', async () => ({ people: [] }));
  return exercise(t, (sql, params) => {
    if (sql.includes('organization_dictionary_locks')) return [];
    if (sql.includes('SELECT timezone')) return [{ timezone: 8 }];
    if (sql.includes('FROM calendar_rules')) return sql.includes('FOR UPDATE') ? [{ id: 'rule', version: 3, enabled: 1 }] : [];
    if (sql.includes('INSERT INTO calendar_events')) {
      row = { id: params[0], org_id: params[1], creator_person_id: params[2], creator_context_json: params[3],
        visibility: params[4], spec_json: params[5], targets_json: params[6], version: 1, status: 'active', source_kind: 'manual' };
      return ok;
    }
    if (sql.includes('FROM calendar_events')) return [row];
    if (sql.startsWith('UPDATE calendar_events SET spec_json=')) {
      row.spec_json = params[0];
      row.version++;
      return ok;
    }
    if (sql.startsWith('INSERT INTO calendar_exceptions')) return ok;
    if (/^(UPDATE|DELETE FROM) calendar_/.test(sql)) return ok;
  }, async state => {
    const created = await calendar.save(input, actor, authorize);
    const edited = await calendar.save({ ...input, ...created, startTime: '10:00' }, actor, authorize);
    assert.equal(edited.version, 2);
    assert.equal(JSON.parse(row.spec_json).startAt, Date.parse('2026-12-25T02:00:00.000Z'));
    await calendar.save({ ...input, ...edited, scope: 'instance', occurrenceDate: input.startDate }, actor, authorize);
    await calendar.batchRules({ action: 'disable', rules: [{ id: 'rule', version: 3 }] }, actor, authorize);
    await assert.rejects(calendar.batchRules({ action: 'disable', rules: [{ id: 'rule', version: 2 }] }, actor, authorize),
      { code: 'conflict' });
    assert.equal(state.changes.length, 4);
    const [event, edit, instance, disabled] = state.changes;
    assert.equal(event.after.participantCount, 1);
    assert.equal(event.after.startAt, '2026-12-25T01:00:00.000Z');
    assert.equal(edit.before.startAt, event.after.startAt);
    assert.equal(edit.after.startAt, '2026-12-25T02:00:00.000Z');
    assert.equal(edit.after.version, edited.version);
    assert.deepEqual(instance.before, { version: 2, scope: 'instance' });
    assert.equal(instance.after.startAt, event.after.startAt);
    assert.equal(instance.after.version, 3);
    assert.deepEqual(disabled.before, { version: 3, enabled: true });
    assert.deepEqual(disabled.after, { version: 4, enabled: false });
  });
});
