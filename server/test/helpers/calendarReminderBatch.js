'use strict';
const assert = require('node:assert/strict');

// 只在 calendarIntegration 创建的临时库里使用，实际执行提醒事务并回读两张表。
module.exports = async function checkCalendarBatch(root, pool, input) {
  const calendar = require('../../src/core/models/calendar');
  const reminders = require('../../src/core/models/calendarReminders');
  const people = Array.from({ length: 241 }, (_, i) => 'rem' + String(i).padStart(3, '0'));
  await root.query("INSERT INTO organizations(id,name) VALUES ('rem-org','提醒组')");
  await root.query("INSERT INTO departments(id,name,org_id) VALUES ('rem-d','提醒部门','rem-org')");
  await root.query("INSERT INTO identities(id,name,org_id) VALUES ('rem-i','成员','rem-org')");
  await root.query("INSERT INTO assignment_natures(id,org_id,name) VALUES ('rem-n','rem-org','组员')");
  await root.query("INSERT INTO identity_nature_links(org_id,identity_id,nature_id) VALUES ('rem-org','rem-i','rem-n')");
  await root.query('INSERT INTO persons(id,name,student_id,normalized_student_id) VALUES ?', [people.map(id => [id,id,id,id])]);
  await root.query('INSERT INTO hr_info(id,name,student_id,org_id) VALUES ?', [people.map(id => ['h'+id,id,id,'rem-org'])]);
  await root.query('INSERT INTO organization_memberships(id,person_id,legacy_hr_id,org_id) VALUES ?',
    [people.map(id => ['m'+id,id,'h'+id,'rem-org'])]);
  await root.query('INSERT INTO membership_assignments(id,membership_id,org_id,assignment_kind,department_id,identity_id) VALUES ?',
    [people.map(id => ['j'+id,'m'+id,'rem-org','rem-n','rem-d','rem-i'])]);
  const actor = { personId: people[0], organizationId: 'rem-org', assignmentId: 'j'+people[0], role:'user' };
  const event = await calendar.save({ ...input, startDate: '2026-12-15', endDate: '2026-12-15', visibility: 'organization',
    targets: [{ type: 'scope', sameDepartment: true }], reminders: [15], recurrence: { frequency: 'none' } },
  actor, async () => ({ manage: true }));
  const starts = Date.parse('2026-12-15T01:00:00Z');
  const due = starts - 15 * 60000;
  let failOnWrite = 0;
  const original = pool.withTransaction;
  const counts = { receiptRead:0, notification:0, receiptWrite:0 };
  pool.withTransaction = callback => original(async connection => {
    const query = connection.query;
    connection.query = function (sql, ...args) {
      if (sql.includes('FROM calendar_reminder_receipts')) counts.receiptRead++;
      if (sql.includes('INSERT INTO notifications')) counts.notification++;
      if (sql.includes('INSERT INTO calendar_reminder_receipts')) {
        counts.receiptWrite++;
        if (counts.receiptWrite === failOnWrite) throw new Error('rollback_batch');
      }
      return query.call(this, sql, ...args);
    };
    try { return await callback(connection); }
    finally { connection.query = query; }
  });
  try {
    const run = time => reminders.processOrganization('rem-org', time);
    assert.equal((await run(due - 1)).created, 0);
    assert.equal((await run(due)).created, people.length);
    const first = { ...counts };
    assert.equal((await run(due + 60000)).created, 0);
    const replay = counts.receiptRead - first.receiptRead;
    console.log('calendar reminder statements:', JSON.stringify({ people: people.length, first, replay }));
    const [receipts] = await root.query('SELECT person_id FROM calendar_reminder_receipts WHERE org_id=? AND event_id=? ORDER BY person_id', ['rem-org',event.id]);
    assert.deepEqual(receipts.map(row => row.person_id), people);
    const [rows] = await root.query('SELECT recipient_id,event_key FROM notifications WHERE org_id=? AND target_id=? ORDER BY recipient_id', ['rem-org',event.id]);
    assert.deepEqual(rows, people.map(id => ({ recipient_id: 'h'+id, event_key: 'calendar:'+event.id+':2026-12-15:15:'+starts+':user:h'+id })));
    assert.deepEqual(first, { receiptRead: 3, notification: 3, receiptWrite: 3 });
    assert.equal(replay, 3);

    // 运行中的场次即使已发过通知，也仍须固化当时的参与人名单。
    assert.equal((await run(starts)).created, 0);
    const [[occurrence]] = await root.query('SELECT participants_json FROM calendar_occurrence_records WHERE org_id=? AND event_id=?', ['rem-org',event.id]);
    assert.deepEqual(occurrence.participants_json.map(person => person.personId).sort(), people);

    const next = await calendar.save({ ...input, startDate:'2026-12-16', endDate:'2026-12-16', visibility:'organization',
      targets:[{ type:'scope', sameDepartment:true }], reminders:[15], recurrence:{ frequency:'none' } },
    actor, async () => ({ manage:true }));
    const nextDue = due + 86400000;
    const countBoth = async () => {
      const [[row]] = await root.query(
        `SELECT (SELECT COUNT(*) FROM calendar_reminder_receipts WHERE org_id=? AND event_id=?) AS receipts,
                (SELECT COUNT(*) FROM notifications WHERE org_id=? AND target_id=?) AS notices`,
        ['rem-org', next.id, 'rem-org', next.id]);
      return row;
    };
    failOnWrite = counts.receiptWrite + 2;
    await assert.rejects(run(nextDue), /rollback_batch/);
    assert.deepEqual(await countBoth(), { receipts:0, notices:0 });
    failOnWrite = 0;
    const concurrent = await Promise.all([run(nextDue), run(nextDue)]);
    assert.deepEqual(concurrent.map(value => value.created).sort((a,b) => a-b), [0, people.length]);
    assert.deepEqual(await countBoth(), { receipts:people.length, notices:people.length });
    assert.equal((await run(nextDue + 2*3600000)).created, 0);
    const series = await calendar.save({ ...input, startDate:'2026-12-17', endDate:'2026-12-17',
      visibility:'private', reminders:[15, 0], recurrence:{frequency:'daily', count:3} },
    actor, async () => ({ manage:false }));
    for (const day of [2, 3]) {
      const time = starts + day * 86400000;
      assert.equal((await run(time - 15 * 60000)).created, 1);
      assert.equal((await run(time)).created, 1);
      assert.equal((await run(time + 60000)).created, 0);
    }
    // 第三天只在活动结束后首次轮询。没有历史回执也不能补发过期提醒。
    assert.equal((await run(starts + 4 * 86400000 + 7200000)).created, 0);
    const [times] = await root.query(
      `SELECT DATE_FORMAT(occurrence_date,'%Y-%m-%d') AS on_date, minutes_before
         FROM calendar_reminder_receipts WHERE org_id=? AND event_id=? ORDER BY occurrence_date,minutes_before`,
      ['rem-org', series.id]);
    assert.deepEqual(times, ['2026-12-17','2026-12-18'].flatMap(on_date => [0,15].map(minutes_before => ({ on_date,minutes_before }))));
    const [[delivered]] = await root.query('SELECT COUNT(*) AS total FROM notifications WHERE org_id=? AND target_id=?',
      ['rem-org', series.id]);
    assert.equal(delivered.total, 4);
    console.log('PASS calendar reminder rollback, retry, simultaneous delivery, active roster, recurrence, multiple reminders and expiry');
  } finally {
    pool.withTransaction = original;
  }
};
