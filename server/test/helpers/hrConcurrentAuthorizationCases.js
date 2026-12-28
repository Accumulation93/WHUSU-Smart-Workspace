'use strict';

const assert = require('node:assert/strict');

// 在查询或文件生成结束后，由隔离库的另一个连接提交变化。权限计算、触发器和写事务均使用真实实现。
async function during(owner, method, changes, request, expectedCalls) {
  const original = owner[method];
  let count = 0;
  try {
    owner[method] = async (...args) => {
      const result = await original(...args);
      const change = changes[count++];
      if (change) await change();
      return result;
    };
    const response = await request();
    assert.equal(count, expectedCalls, JSON.stringify({ code: response.code, status: response.data.status }));
    return response;
  } finally { owner[method] = original; }
}

function rejected(response, code, status) {
  assert.equal(response.code, code);
  assert.equal(response.data.status, status);
  assert.deepEqual(Object.keys(response.data).sort(), ['message', 'status']);
}

module.exports = async function hrConcurrentAuthorizationCases({ db, call, policy, writablePolicy }) {
  const fields = require('../../src/core/models/hrProfileField');
  const excel = require('../../src/utils/excelFile');
  const rename = name => () => db.query("UPDATE departments SET name=? WHERE id='hr-dept-a' AND org_id='hr-auth'", [name]);
  const changePolicy = next => () => db.query("UPDATE authorization_rules SET policy_json=? WHERE id='hr-policy' AND org_id='hr-auth'", [JSON.stringify(next)]);
  const changeHint = hint => () => db.query("UPDATE org_hr_profile_template_snapshot_fields SET hint=? WHERE snapshot_id='hr-snapshot' AND id='hr-phone'", [hint]);
  const person = { hrId: 'hr-target-row' };
  const list = () => call('listHrProfileAdminData');
  const detail = () => call('getHrPersonDetail', person);
  const download = () => call('exportHrAssignmentTable', { includeProfile: true, format: 'xlsx' });
  const save = () => call('saveHrPersonFull', { ...person, profileValues: { 'hr-phone': '777777' } });
  const afterFields = (changes, request, count) => during(fields, 'getByTemplateId', changes, request, count);
  const afterWorkbook = (change, count) => during(excel, 'buildWorkbookBuffer', [change], download, count);
  const readStored = async () => (await db.query(`SELECT v.field_value,
    (SELECT COUNT(*) FROM hr_profile_review_events e WHERE e.org_id=v.org_id AND e.record_id=v.record_id) AS events
    FROM hr_profile_record_values v WHERE v.org_id='hr-auth' AND v.record_id='hr-record' AND v.field_id='hr-phone' AND v.is_pending=0`))[0];
  const exportPolicy = { ...policy, capabilities: ['hr.people.read', 'hr.people.export'] };
  try {
    const directory = await afterFields([rename('并发新部门')], list, 2);
    assert.equal(directory.code, 200);
    assert.deepEqual(directory.data.rows.find(row => row.id === person.hrId).departments, ['并发新部门']);
    assert(!JSON.stringify(directory.data).includes('部门乙'));
    const busy = await afterFields([rename('并发更新一'), rename('部门甲')], list, 2);
    rejected(busy, 409, 'authorization_conflict');

    const limited = await afterFields([changePolicy({ ...policy, fields: ['name'] })], detail, 2);
    assert.equal(limited.code, 200);
    assert.equal(limited.data.profile.name, '被授权成员');
    assert.deepEqual(limited.data.values, {});
    assert(!JSON.stringify(limited.data).includes('123456'));
    const revoked = await afterFields([changePolicy({ ...policy, enabled: false })], detail, 1);
    rejected(revoked, 403, 'forbidden');

    await changePolicy(exportPolicy)();
    const downloadResult = await afterWorkbook(changePolicy({ ...exportPolicy, fields: ['name'] }), 2);
    assert.equal(downloadResult.code, 200);
    const book = new (require('exceljs').Workbook)();
    await book.xlsx.load(Buffer.from(downloadResult.data.fileBase64, 'base64'));
    const cells = JSON.stringify(book.worksheets[0].getSheetValues());
    assert(cells.includes('被授权成员'));
    assert(!cells.includes('123456') && !cells.includes('部门甲') && !cells.includes('private@example.test'));
    rejected(await afterWorkbook(changePolicy(writablePolicy), 1), 403, 'forbidden');

    const before = await readStored();
    assert.equal(before[0].field_value, '123456');
    rejected(await afterFields([changeHint('并发调整后的说明')], save, 1), 409, 'authorization_stale_reference');
    assert.deepEqual(await readStored(), before);
    rejected(await afterFields([async () => { await changeHint(null)(); await changePolicy(policy)(); }], save, 1), 403, 'forbidden');
    assert.deepEqual(await readStored(), before);
  } finally {
    await changePolicy(writablePolicy)();
    await rename('部门甲')();
    await changeHint(null)();
  }
};
