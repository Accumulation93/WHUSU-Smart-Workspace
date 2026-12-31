const pool = require('../../../config/db');
const { toAssignmentSnapshot, resolveBookingApplicantAssignments, bookingApplicantDisplay } = require('../services/venueAssignmentContext');
const { safeString } = require('../../../utils/helpers');
const identity = require('../../../core/models/unifiedIdentity');
const { toIsoUtc } = require('../../../utils/dateTime');
const changes = require('../../../core/models/operationRows').trackLockedRows('venue_booking');
const localeCopy = require('../../../locales/zh-CN/generated/modules/venue/routes/venueUser');

async function recordBookingAction(connection, id, actor, eventType, detail) {
  if (!actor || !actor.personId || !actor.contextId) throw new Error(localeCopy.copy_4e84385ce1);
  const [rows] = await connection.query('SELECT creator_org_id, approval_org_id FROM venue_bookings WHERE id = ? FOR UPDATE', [id]);
  const booking = rows[0];
  if (!booking || ![booking.creator_org_id, booking.approval_org_id].includes(actor.organizationId)) throw new Error(localeCopy.copy_d76adefd6d);
  const assignmentSnapshot = actor.type === 'user' && actor.assignment ? toAssignmentSnapshot(actor.assignment) : null;
  if (actor.type === 'user' && !assignmentSnapshot) throw new Error(localeCopy.copy_bba7f8b8ba);
  await identity.appendAuditEvent({connection,eventType,actorPersonId:actor.personId,
    organizationId:actor.organizationId,contextId:actor.contextId,
    detail:Object.assign({bookingId:id,actorSnapshot:{personId:actor.personId,contextId:actor.contextId,
      organizationId:actor.organizationId,role:actor.type,identityName:actor.name || '',
      adminGrantId:actor.type === 'admin' ? actor.adminGrantId || '' : '',
      adminLevel:actor.type === 'admin' ? actor.adminLevel || '' : '',assignmentSnapshot}},detail)});
}

// 日程和借用列表显示创建时资料、流程定义和已发生的审批。运行中的流程状态由管理列表另取。
const LIST_COLUMNS = `vb.id, vb.venue_id, vb.user_hr_id, vb.creator_person_id, vb.creator_assignment_id,
  vb.creator_admin_grant_id, vb.creator_context_snapshot, vb.creator_type, vb.creator_admin_id,
  vb.creator_org_id, vb.approval_org_id, vb.title, vb.description, vb.time_start, vb.time_end, vb.status,
  vb.approval_flow_id, vb.approval_flow_snapshot_json, vb.approval_current_step, vb.approval_total_steps,
  vb.approval_reject_step, vb.approval_snapshots_json, vb.approver_hr_id, vb.approval_comment, vb.created_at`;

// 借用记录已解绑组织 — 全局可见，跨组织冲突检测
/**
 * Get bookings for a venue, optionally filtered by datetime range.
 * @param {string} venueId
 * @param {object} [filters]
 * @param {string} [filters.status]
 * @param {string} [filters.timeFrom] - "YYYY-MM-DD HH:MM:SS" — return bookings ending after this
 * @param {string} [filters.timeTo]   - "YYYY-MM-DD HH:MM:SS" — return bookings starting before this
 */
async function getByVenueId(venueId, filters) {
  let sql = `SELECT ${LIST_COLUMNS} FROM venue_bookings vb WHERE venue_id = ?`;
  const params = [venueId];
  if (filters) {
    if (filters.status) { sql += ' AND status = ?'; params.push(filters.status); }
    if (Array.isArray(filters.statuses) && filters.statuses.length) {
      sql += ' AND status IN (?)';
      params.push(filters.statuses);
    }
    if (filters.timeFrom) { sql += ' AND time_end > ?'; params.push(filters.timeFrom); }
    if (filters.timeTo) { sql += ' AND time_start < ?'; params.push(filters.timeTo); }
  }
  sql += ' ORDER BY time_start ASC';
  const [rows] = await pool.query(sql, params);
  return rows;
}

// 只接收路由已筛选为可见详情的借用。岗位资料始终来自历史快照，旧记录只补姓名。
async function getBookingCreators(detailBookings) {
  const assignments = await resolveBookingApplicantAssignments(detailBookings);
  const creators = new Map();
  const adminBookingIds = [];
  const hrIds = new Set();
  for (const booking of detailBookings) {
    const applicant = bookingApplicantDisplay(booking, assignments.get(safeString(booking.id)));
    creators.set(booking.id, { applicant });
    if (booking.creator_type === 'admin') {
      if (booking.creator_admin_id) adminBookingIds.push(booking.id);
    } else if (!applicant.name && booking.user_hr_id) hrIds.add(booking.user_hr_id);
  }

  const admins = new Map();
  const members = new Map();
  if (adminBookingIds.length) {
    // 按可见借用逐条关联，不能把某一条旧单查到的管理员姓名复用到其他组织。
    const [rows] = await pool.query(
      `SELECT b.id AS booking_id, a.name
         FROM admin_info a
         JOIN venue_bookings b ON b.creator_admin_id = a.id
        WHERE b.id IN (?) AND b.creator_type = 'admin'
          AND (a.org_id = b.creator_org_id
               OR (a.org_id = '' AND a.admin_level = 'super_admin')
               OR b.creator_org_id = '')`,
      [adminBookingIds]
    );
    for (const row of rows) admins.set(row.booking_id, safeString(row.name));
  }
  if (hrIds.size) {
    try {
      const [rows] = await pool.query('SELECT id, org_id, name FROM hr_info WHERE id IN (?)', [[...hrIds]]);
      for (const row of rows) members.set(row.id, row);
    } catch (_) {
      // 与原列表一致，旧单补名失败时仍显示快照和借用时段。
    }
  }
  for (const booking of detailBookings) {
    const creator = creators.get(booking.id);
    if (booking.creator_type === 'admin') {
      creator.rawName = admins.get(booking.id) || '';
      creator.name = creator.rawName || localeCopy.copy_c01a9aef59;
    } else {
      const row = members.get(booking.user_hr_id);
      // 跨组织借用按创建组织取姓名，未记创建组织的历史单仍按全局唯一人事编号关联。
      const member = row && (!booking.creator_org_id || row.org_id === booking.creator_org_id) ? row : null;
      creator.rawName = creator.applicant.name || safeString(member?.name);
      creator.name = creator.applicant.name || (member ? member.name || localeCopy.copy_de00c3e48a : localeCopy.copy_e075eae47d);
    }
  }
  return creators;
}

// 只处理已获准展示的列表。历史审批人可能已离任，姓名以当时的快照为准。
async function fillBookingApproverNames(items) {
  const missing = [];
  const pairs = new Map();
  let hasApproverId = false;
  for (const item of items) {
    // 一个账号的待办可能来自多个组织，补查范围随每条借用的审批组织确定。
    const orgId = safeString(item.approvalOrgId);
    for (const snapshot of item.approvalProgress?.snapshots || item.snapshots || []) {
      if (snapshot.approverHrId) hasApproverId = true;
      if (snapshot.approverName) continue;
      const pair = [orgId, safeString(snapshot.approverHrId)];
      const key = JSON.stringify(pair);
      missing.push({ snapshot, key });
      if (orgId && pair[1]) pairs.set(key, pair);
    }
  }
  // 旧列表没有任何人事编号时保留原快照，混合列表中无编号的缺名项原样显示为空。
  if (!hasApproverId || !missing.length) return;
  const names = new Map();
  if (pairs.size) {
    try {
      const [rows] = await pool.query(
        'SELECT org_id, id, name FROM hr_info WHERE (org_id, id) IN (?)', [[...pairs.values()]]
      );
      for (const row of rows) names.set(JSON.stringify([row.org_id, row.id]), row.name || '');
    } catch (_) {
      // 补查失败不影响读取已保存的借用与审批进度。
      return;
    }
  }
  for (const { snapshot, key } of missing) snapshot.approverName = names.get(key) || '';
}

async function getByUserId(userHrId) {
  const [rows] = await pool.query(
    `SELECT ${LIST_COLUMNS}, v.name AS venue_name, v.location AS venue_location, h.name AS user_name
       FROM venue_bookings vb
       JOIN venues v ON vb.venue_id = v.id
       LEFT JOIN hr_info h ON h.id = vb.user_hr_id AND h.org_id = vb.creator_org_id
      WHERE vb.user_hr_id = ?
      ORDER BY vb.time_start DESC`,
    [userHrId]
  );
  return rows;
}

async function getByCreatorAssignment(organizationId, personId, assignmentId) {
  const [rows] = await pool.query(
    `SELECT ${LIST_COLUMNS}, v.name AS venue_name, v.location AS venue_location
       FROM venue_bookings vb JOIN venues v ON vb.venue_id = v.id
      WHERE vb.creator_org_id = ? AND vb.creator_person_id = ? AND vb.creator_assignment_id = ?
      ORDER BY vb.time_start DESC`,
    [organizationId, personId, assignmentId]
  );
  return rows;
}

async function getAll(filters) {
  let sql = 'SELECT vb.*, v.name AS venue_name, v.location AS venue_location FROM venue_bookings vb JOIN venues v ON vb.venue_id = v.id WHERE 1=1';
  const params = [];
  if (filters) {
    if (filters.venueId) { sql += ' AND vb.venue_id = ?'; params.push(filters.venueId); }
    if (filters.status) { sql += ' AND vb.status = ?'; params.push(filters.status); }
    if (filters.timeFrom) { sql += ' AND vb.time_end > ?'; params.push(filters.timeFrom); }
    if (filters.timeTo) { sql += ' AND vb.time_start < ?'; params.push(filters.timeTo); }
    if (filters.userHrId) { sql += ' AND vb.user_hr_id = ?'; params.push(filters.userHrId); }
  }
  sql += ' ORDER BY vb.time_start DESC LIMIT 200';
  const [rows] = await pool.query(sql, params);
  return rows;
}

async function getApprovalHistoryDetail(bookingId, orgId) {
  const [rows] = await pool.query(
    `SELECT b.*, v.name AS venue_name, v.location AS venue_location, h.name AS applicant_name
       FROM venue_bookings b
       LEFT JOIN venues v ON v.id = b.venue_id
       LEFT JOIN hr_info h ON h.id = b.user_hr_id AND h.org_id = b.creator_org_id
      WHERE b.id = ? AND b.approval_org_id = ?
      LIMIT 1`,
    [bookingId, orgId]
  );
  return rows[0] || null;
}

async function getById(id) {
  const [rows] = await pool.query(
    'SELECT vb.*, v.name AS venue_name, v.location AS venue_location FROM venue_bookings vb JOIN venues v ON vb.venue_id = v.id WHERE vb.id = ?',
    [id]
  );
  return rows[0] || null;
}

async function getByIdForUpdate(id, conn) {
  const [rows] = await conn.query(
    `SELECT vb.*, v.name AS venue_name, v.location AS venue_location
     FROM venue_bookings vb JOIN venues v ON vb.venue_id = v.id
     WHERE vb.id = ? FOR UPDATE`,
    [id]
  );
  const row = rows[0];
  if (row) changes.remember(conn, id, {
    status: row.status, currentStep: row.approval_current_step, stepCount: row.approval_total_steps,
    rejectStep: row.approval_reject_step, timeStart: toIsoUtc(row.time_start), timeEnd: toIsoUtc(row.time_end)
  });
  return rows[0] || null;
}

async function create(id, data, conn) {
  const {
    venueId,
    userHrId,
    creatorPersonId,
    creatorAssignmentId,
    creatorAdminGrantId,
    creatorContextSnapshot,
    creatorType,
    creatorAdminId,
    creatorOrgId,
    approvalOrgId,
    title,
    description,
    timeStart,
    timeEnd,
    status,
    approvalFlowId,
    approvalFlowState,
    approvalFlowSnapshot,
    approvalTotalSteps
  } = data;
  const db = conn || pool;
  const contextSnapshot = creatorContextSnapshot && typeof creatorContextSnapshot === 'object'
    ? JSON.stringify(creatorContextSnapshot)
    : creatorContextSnapshot || null;
  await db.query(
    `INSERT INTO venue_bookings
      (id, venue_id, user_hr_id, creator_person_id, creator_assignment_id,
       creator_admin_grant_id, creator_context_snapshot, creator_type, creator_admin_id,
       creator_org_id, approval_org_id, title, description, time_start, time_end, status,
       approval_flow_id, approval_flow_state_json, approval_flow_snapshot_json,
       approval_current_step, approval_total_steps)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, venueId, userHrId || null, creatorPersonId || null, creatorAssignmentId || null,
     creatorAdminGrantId || null, contextSnapshot, creatorType || 'user', creatorAdminId || null,
     creatorOrgId, approvalOrgId, title || '', description || '',
     timeStart, timeEnd, status || 'pending',
     approvalFlowId || null,
     approvalFlowState && typeof approvalFlowState === 'object'
       ? JSON.stringify(approvalFlowState)
       : approvalFlowState || null,
     approvalFlowSnapshot && typeof approvalFlowSnapshot === 'object'
       ? JSON.stringify(approvalFlowSnapshot)
       : approvalFlowSnapshot || null,
     0, approvalTotalSteps || 0]
  );
  changes.created(db, id, { status: status || 'pending', currentStep: 0, stepCount: approvalTotalSteps || 0,
    rejectStep: null, timeStart: toIsoUtc(timeStart), timeEnd: toIsoUtc(timeEnd) });
}

async function updateApprovalFlowState(id, data, conn) {
  const db = conn || pool;
  const fields = [];
  const values = [];
  if (data.approvalFlowState !== undefined) {
    fields.push('approval_flow_state_json = ?');
    values.push(typeof data.approvalFlowState === 'string' ? data.approvalFlowState : JSON.stringify(data.approvalFlowState));
  }
  if (data.approvalFlowId !== undefined) { fields.push('approval_flow_id = ?'); values.push(data.approvalFlowId || null); }
  if (data.currentStep !== undefined) { fields.push('approval_current_step = ?'); values.push(Number(data.currentStep) || 0); }
  if (data.totalSteps !== undefined) { fields.push('approval_total_steps = ?'); values.push(Number(data.totalSteps) || 0); }
  if (data.snapshotsJson !== undefined) { fields.push('approval_snapshots_json = ?'); values.push(data.snapshotsJson || null); }
  if (data.rejectStep !== undefined) { fields.push('approval_reject_step = ?'); values.push(data.rejectStep === null ? null : Number(data.rejectStep)); }
  if (!fields.length) return;
  values.push(id);
  const [result] = await db.query(`UPDATE venue_bookings SET ${fields.join(', ')} WHERE id = ?`, values);
  changes.updated(db, id, result, 'approval', {
    currentStep: data.currentStep === undefined ? undefined : Number(data.currentStep) || 0,
    stepCount: data.totalSteps === undefined ? undefined : Number(data.totalSteps) || 0,
    rejectStep: data.rejectStep == null ? data.rejectStep : Number(data.rejectStep)
  });
}

async function updateStatus(id, status, approverHrId, approvalComment, conn, actor) {
  if (status === 'cancelled') {
    if (!conn) return pool.withTransaction(connection => updateStatus(id,status,approverHrId,approvalComment,connection,actor));
    await recordBookingAction(conn,id,actor,'venue_booking_cancelled',{reason:approvalComment || ''});
    // 取消是独立动作，不能把原来的审批人改写成取消人。
    const [result] = await conn.query('UPDATE venue_bookings SET status = ? WHERE id = ?', [status,id]);
    changes.updated(conn, id, result, 'cancel', { status });
    return;
  }
  const db = conn || pool;
  const contextSnapshot = actor && actor.contextId ? JSON.stringify({
    contextId: actor.contextId,
    role: actor.type,
    identityName: actor.name || '',
    adminLevel: actor.adminLevel || '',
    assignmentId: actor.assignmentId || '',
    assignmentSnapshot: actor.assignment ? toAssignmentSnapshot(actor.assignment) : null,
    ...(actor.directApproval ? { directApproval: true } : {})
  }) : null;
  const [result] = await db.query(
    `UPDATE venue_bookings
        SET status = ?, approver_hr_id = ?, approver_person_id = ?,
            approver_assignment_id = ?, approver_admin_grant_id = ?,
            approver_context_snapshot = ?, approval_comment = ?
      WHERE id = ?`,
    [
      status,
      approverHrId || null,
      actor && actor.personId || null,
      actor && actor.assignmentId || null,
      actor && actor.adminGrantId || null,
      contextSnapshot,
      approvalComment || null,
      id
    ]
  );
  changes.updated(db, id, result, 'status', { status });
}

async function updateTimeEnd(id, timeEnd, conn, actor) {
  if (!conn) return pool.withTransaction(connection => updateTimeEnd(id,timeEnd,connection,actor));
  await recordBookingAction(conn,id,actor,'venue_booking_ended',{timeEnd});
  const [result] = await conn.query(
    'UPDATE venue_bookings SET time_end = ? WHERE id = ?',
    [timeEnd, id]
  );
  changes.updated(conn, id, result, 'end', { timeEnd: toIsoUtc(timeEnd) });
}

async function updateTimeStart(id, timeStart, conn) {
  const db = conn || pool;
  const [result] = await db.query(
    'UPDATE venue_bookings SET time_start = ? WHERE id = ?',
    [timeStart, id]
  );
  changes.updated(db, id, result, 'start', { timeStart: toIsoUtc(timeStart) });
}

/**
 * Check for booking conflicts — overlapping datetime range on the same venue.
 * Two bookings conflict if: existing.time_start < new.time_end AND existing.time_end > new.time_start
 * 跨组织全局冲突检测：任何组织的借用都占用时段
 * @param {string} venueId
 * @param {string} timeStart - DATETIME string for new booking start
 * @param {string} timeEnd   - DATETIME string for new booking end
 * @param {string} [excludeId] - booking ID to exclude (for approvals)
 * @param {*} [conn] - transaction connection
 */
async function findConflict(venueId, timeStart, timeEnd, excludeId, conn, forUpdate) {
  const db = conn || pool;
  let sql = `SELECT * FROM venue_bookings
    WHERE venue_id = ?
      AND status IN ('approved', 'pending')
      AND time_start < ? AND time_end > ?`;
  const params = [venueId, timeEnd, timeStart];
  if (excludeId) {
    sql += ' AND id != ?';
    params.push(excludeId);
  }
  sql += ' LIMIT 1';
  if (forUpdate) sql += ' FOR UPDATE';
  const [rows] = await db.query(sql, params);
  return rows[0] || null;
}

module.exports = {
  LIST_COLUMNS, getApprovalHistoryDetail, fillBookingApproverNames,
  getByVenueId, getBookingCreators, getByUserId, getByCreatorAssignment, getAll, getById, getByIdForUpdate, create,
  updateStatus, updateApprovalFlowState, updateTimeEnd, updateTimeStart, findConflict
};
