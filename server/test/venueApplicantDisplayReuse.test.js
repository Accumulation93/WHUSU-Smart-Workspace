'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');

const db = require.resolve('../src/config/db');
require.cache[db] = { loaded: true, exports: {
  query() { assert.fail('申请人已有完整展示资料，不应查询现任资料'); }
} };
const { getBookingCreators } = require('../src/modules/venue/models/venueBooking');
const { toAssignmentSnapshot, bookingApplicantDisplay } = require('../src/modules/venue/services/venueAssignmentContext');

test('借用列表整页 200 条记录各读取一次完整申请资料，保留借用时的名称和编号', async () => {
  let reads = 0;
  const bookings = Array.from({ length: 200 }, (_, index) => {
    const snapshot = JSON.stringify(toAssignmentSnapshot({
      personName: '成员' + index, personId: 'p' + index, organizationId: 'org',
      departmentName: '学习部', departmentId: 'd', identityCategoryName: '学员', identityCategoryId: 'i',
      workGroupName: '活动组', workGroupId: 'g', assignmentId: 'a' + index
    }));
    return {
      id: 'booking' + index, creator_type: 'user', creator_org_id: 'org', user_hr_id: 'hr' + index,
      get creator_context_snapshot() { reads++; return snapshot; }
    };
  });
  const creators = await getBookingCreators(bookings);
  assert.equal(reads, bookings.length);
  assert.equal(creators.size, bookings.length);
  bookings.forEach((booking, index) => {
    const name = '成员' + index;
    assert.deepEqual(creators.get(booking.id), {
      name, rawName: name,
      applicant: {
        name, department: '学习部', identity: '学员', workGroup: '活动组',
        departmentId: 'd', identityCategoryId: 'i', workGroupId: 'g',
        assignmentId: 'a' + index, assignmentLabel: '学员 · 学习部 · 活动组'
      }
    });
  });
});

test('同名成员、同人兼任和同一人的旧单按借用编号分别展示', async () => {
  const bookings = ['p1', 'p2', 'p1', 'p1'].map((personId, index) => ({
    id: 'booking' + index, creator_type: 'user', creator_org_id: 'org', user_hr_id: 'hr' + personId,
    creator_context_snapshot: {
      personId, organizationId: 'org', personName: '同名成员', departmentName: '部门' + index,
      identityCategoryName: '身份' + index, assignmentId: 'a' + index, departmentId: 'd' + index,
      identityCategoryId: index === 2 ? '' : 'i' + index
    }
  }));
  const creators = await getBookingCreators(bookings);
  assert.deepEqual([...creators.values()].map(({ applicant }) => [applicant.assignmentId, applicant.assignmentLabel]), [
    ['a0', '身份0 · 部门0'], ['a1', '身份1 · 部门1'], ['', '身份2 · 部门2'], ['a3', '身份3 · 部门3']
  ]);
});

test('旧单仍使用原组织历史名称和旧身份字段，缺项时不从当前资料补编号', () => {
  const old = {
    creator_type: 'user', creator_org_id: 'org',
    creator_context_snapshot: JSON.stringify({
      org_id: 'org', name: '历史成员', department: '原部门', department_id: 'd',
      identityCategory: '原身份', identityName: '旧别名', workGroup: '原组'
    })
  };
  assert.deepEqual(bookingApplicantDisplay(old, null), {
    name: '历史成员', department: '原部门', identity: '原身份', workGroup: '原组',
    departmentId: '', identityCategoryId: '', workGroupId: '', assignmentId: '',
    assignmentLabel: '原身份 · 原部门 · 原组'
  });
  const empty = bookingApplicantDisplay(null, null);
  assert.deepEqual(bookingApplicantDisplay({ ...old, creator_type: 'admin' }, null), empty);
  assert.deepEqual(bookingApplicantDisplay({ ...old, creator_org_id: 'new' }, null), empty);
  assert.deepEqual(bookingApplicantDisplay({ ...old, creator_context_snapshot: null }, null), empty);
});
