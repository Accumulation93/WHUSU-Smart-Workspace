'use strict';
const pool=require('../../config/db');
const calendar=require('./calendar');
const directory=require('./contactDirectory');
const sources=require('./calendarSources');
const occurrences=require('../services/calendarOccurrences');
const policy=require('../services/calendarPolicy');
const notifications=require('../../modules/audit/models/notification');
const {orgStorage}=require('../../utils/orgContext');
const {generateId}=require('../../utils/helpers');
const copy=require('../../locales/zh-CN/calendar');
const identity=require('./unifiedIdentity');
const {lockOrganizationDictionaryWrites}=require('../services/dictionaryUsage');

const REMINDER_BATCH_SIZE = 100;

async function deliverReminder(connection, orgId, eventId, item, starts, minutes, people, hrIds, adminIds) {
  const key = 'calendar:' + eventId + ':' + item.occurrenceDate + ':' + minutes + ':' + starts;
  const targetUrl = '/subpackages/workspace/pages/calendarDetail/calendarDetail?id=' + encodeURIComponent(eventId)
    + '&date=' + item.occurrenceDate;
  const startsAt = new Date(starts);
  let created = 0;
  for (let i = 0; i < people.length; i += REMINDER_BATCH_SIZE) {
    const recipients = people.slice(i, i + REMINDER_BATCH_SIZE);
    // 组织、日程及人员已在同一事务内锁定。用当前读获取并发任务刚刚提交的回执。
    const [sent] = await connection.query(
      `SELECT person_id FROM calendar_reminder_receipts
        WHERE org_id=? AND event_id=? AND person_id IN (?) AND occurrence_date=? AND minutes_before=? AND starts_at=?
        FOR UPDATE`,
      [orgId, eventId, recipients.map(person => person.personId), item.occurrenceDate, minutes, startsAt]);
    const sentIds = new Set(sent.map(row => row.person_id));
    const notices = [], receipts = [];
    for (const { personId } of recipients) {
      if (sentIds.has(personId)) continue;
      const hrId = hrIds.get(personId);
      const recipientType = hrId ? 'user' : 'admin';
      const recipientId = hrId || adminIds.get(personId);
      if (!recipientId) continue;
      notices.push({ id: generateId(), orgId, recipientType, recipientId, type: 'calendar_reminder',
        title: copy.reminderTitle, description: copy.reminderText.replace('{title}', item.title), category: 'system',
        targetType: 'calendar', targetId: eventId, targetUrl, eventKey: key + ':' + recipientType + ':' + recipientId });
      receipts.push([generateId(), orgId, eventId, personId, item.occurrenceDate, minutes, startsAt]);
    }
    if (!notices.length) continue;
    await notifications.batchCreate(notices, connection);
    await connection.query(
      'INSERT INTO calendar_reminder_receipts (id,org_id,event_id,person_id,occurrence_date,minutes_before,starts_at) VALUES ?',
      [receipts]);
    created += receipts.length;
  }
  return created;
}

// 每个组织独立事务；收据和通知同事务提交，重试不会重复投递。
async function processOrganization(orgId,now=Date.now()) {
  return orgStorage.run(orgId,()=>pool.withTransaction(async connection=>{
    const candidates=(await connection.query("SELECT creator_person_id FROM calendar_events WHERE org_id=? AND status='active'",[orgId]))[0];
    if(!candidates.length)return {created:0};
    const initial=await directory.catalog(connection,orgId);
    const ids=[...new Set(initial.people.map(person=>person.personId).concat(candidates.map(row=>row.creator_person_id)))].sort();
    const active=(await connection.query(`SELECT id FROM persons WHERE id IN (${ids.map(()=>'?').join(',')}) AND status='active' ORDER BY id`,ids))[0];
    const activeIds=new Set(active.map(row=>row.id));
    await identity.lockActiveBusinessSubjects(connection,active.map(row=>({personId:row.id,requireMembership:false})));
    await lockOrganizationDictionaryWrites(orgId,connection);
    const rows=(await connection.query("SELECT * FROM calendar_events WHERE org_id=? AND status='active' ORDER BY id FOR UPDATE",[orgId]))[0];
    if(!rows.length)return {created:0};
    const events=rows.map(calendar.decode), catalog=await directory.catalog(connection,orgId,true);
    const linked=await calendar.related(connection,events,orgId), offset=await calendar.timezone(connection);
    const from=new Date(now-86400000).toISOString(),to=new Date(now+8*86400000).toISOString();
    const external=await sources.read(connection,events,orgId,offset,from,to);
    const hrIds=new Map(catalog.people.map(person=>[person.personId,person.hrId]));
    const adminIds=new Map((await connection.query("SELECT person_id,legacy_admin_id FROM admin_grants WHERE org_id=? AND status='active' ORDER BY id",[orgId]))[0].map(row=>[row.person_id,row.legacy_admin_id]));
    const privateOwners = await calendar.loadPrivateOwners(connection, events, catalog);
    let created=0;
    for(const event of events) {
      const instances=event.sourceKind==='manual'?occurrences.expand(event.spec,linked.changes.get(event.id)||[],from,to):(external.get(event.sourceKind+':'+event.sourceId)||[]).map(item=>Object.assign({},event.spec,item));
      let base;
      for (const item of instances) {
        const starts = Date.parse(item.startAt), ends = Date.parse(item.endAt);
        if (ends <= now) continue;
        // 只补发过去 24 小时到期的提醒。无须固化名单或提醒时，不展开组织成员。
        const due = (item.reminders || []).filter(minutes => {
          const time = starts - minutes * 60000;
          return time <= now && time >= now - 86400000;
        });
        const running = starts <= now && ends > now;
        if (!running && !due.length) continue;
        if (!base) base = calendar.members(event, catalog, [], null, privateOwners).filter(person => activeIds.has(person.personId));
        const exits = linked.exits.get(event.id) || [];
        const people = exits.length
          ? base.filter(person => !policy.hasExited(exits, person.personId, item.occurrenceDate))
          : base;
        if (running) {
          await connection.query(`INSERT INTO calendar_occurrence_records (id,org_id,event_id,occurrence_date,starts_at,ends_at,spec_json,participants_json,version)
            VALUES (?,?,?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE id=id`,[generateId(),orgId,event.id,item.occurrenceDate,new Date(starts),new Date(ends),JSON.stringify(item),JSON.stringify(people),event.version]);
        }
        for (const minutes of due) {
          created += await deliverReminder(connection, orgId, event.id, item, starts, minutes, people, hrIds, adminIds);
        }
      }
    }
    return {created};
  }));
}
async function tick(now=Date.now()) {
  const organizations=(await pool.query("SELECT DISTINCT org_id FROM calendar_events WHERE status='active' ORDER BY org_id"))[0];
  let created=0;
  for(const row of organizations)created+=(await processOrganization(row.org_id,now)).created;
  return {created};
}
module.exports={tick,processOrganization};
