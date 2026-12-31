'use strict';
const pool = require('../../../config/db');
const { memo } = require('../../../utils/requestWork');
const { policies } = require('./notificationPolicies');

// 日程每次只加载一次业务数据；按自然人核查实际参会资格，不构建通知展示列表。
async function calendarKeys(orgId, personId, now, permissions = {}, connection = pool) {
  const calendar = require('../../../core/models/calendar');
  const instances = await calendar.listForActor(connection, {organizationId:orgId,personId}, {
    from:new Date(now).toISOString(), to:new Date(now + 8 * 86400000).toISOString(), export:true
  }, permissions);
  const keys = [];
  const facts = new Map();
  let expiresAt = Infinity;
  for (const item of instances) {
    const starts = Date.parse(item.startAt), ends = Date.parse(item.endAt);
    if (ends <= now) continue;
    const due = (item.reminders || []).filter(minutes => starts - minutes * 60000 <= now);
    for (const minutes of item.reminders || []) {
      const at = starts - minutes * 60000;
      if (at > now) expiresAt = Math.min(expiresAt, at);
    }
    if (!due.length) continue;
    const key = ['calendar', item.id, item.occurrenceDate, Math.min(...due), starts].join(':');
    keys.push(key);
    facts.set(key, { businessTitle: item.title || '', startTime: item.startAt, endTime: item.endAt,
      location: item.location || '', allDay: Boolean(item.allDay) });
    if (item.startAtReviewStatus) facts.get(key).startTimeReviewStatus = item.startAtReviewStatus;
    if (item.endAtReviewStatus) facts.get(key).endTimeReviewStatus = item.endAtReviewStatus;
    if (item.allDay && Number.isFinite(Number(item.timezoneOffset)) && Number.isFinite(starts) && Number.isFinite(ends) && ends > starts) {
      const offset = Number(item.timezoneOffset) * 60000;
      Object.assign(facts.get(key), { startDate: new Date(starts + offset).toISOString().slice(0, 10),
        endDateInclusive: new Date(ends - 1 + offset).toISOString().slice(0, 10) });
    }
    expiresAt = Math.min(expiresAt, ends);
  }
  return { keys, expiresAt, facts };
}

async function prepare(actor, orgId, permissions = {}, connection = pool, reference) {
  const types = (await connection.query(`SELECT DISTINCT type FROM notifications
    WHERE org_id=? AND recipient_type=? AND recipient_id=? AND created_at>=DATE_SUB(NOW(),INTERVAL 30 DAY)
      AND type IN ('calendar_reminder','score_activity_started','score_deadline_24h')`, [orgId, actor.type, actor.id]))[0];
  const present = new Set(types.map(row => row.type));
  const now = Date.now();
  const calendar = present.has('calendar_reminder')
    ? await calendarKeys(orgId, actor.personId, now, permissions, connection)
    : { keys: [], expiresAt: Infinity };
  const scoring = [];
  const scoringFacts = new Map();
  let expiresAt = calendar.expiresAt;
  if (actor.assignmentId && (present.has('score_activity_started') || present.has('score_deadline_24h'))) {
    const data = require('./messageData');
    const { getUserScoringTasks } = require('../../scoring/services/scoringTaskService');
    const key = JSON.stringify([orgId, actor.id, actor.personId, actor.assignmentId]);
    const users = await memo('notificationScorers:' + key, () => data.listBoundUsersInOrg(orgId, actor));
    const user = users.find(value => value.person_id === actor.personId && value.id === actor.id
      && value.assignment_id === actor.assignmentId);
    if (user) {
      const allowed = await require('./todoAuthorization').prepareRelated(orgId, actor.contextId, reference);
      const { targetResource } = require('../../scoring/models/participationAuthorization');
      const tasks = await getUserScoringTasks(user, new Date(now), actor, target => allowed(targetResource(target, orgId)));
      for (const task of tasks) {
        scoring.push(task.activity.id);
        scoringFacts.set(task.activity.id, { businessTitle: task.activity.name || '', deadline: task.dueAt || null });
        if (task.dueAt) expiresAt = Math.min(expiresAt, new Date(task.dueAt).getTime() + 1);
      }
    }
  }
  return { calendar: calendar.keys, scoring: [...new Set(scoring)], expiresAt,
    calendarFacts: calendar.facts || new Map(), scoringFacts };
}
module.exports = { policies, prepare, calendarKeys };
