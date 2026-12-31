'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { loadPeople, peopleModel } = require('../shared/organizationPeople');
const copy = require('../shared/locales/zh-CN/workspaceInsights');
const c = copy.hr;
const incomplete = new Error('incomplete');
const role = (department, identity, workGroup) => ({ department, identity, workGroup });
const batch = (count, membershipStatus, ...assignments) => ({ count, membershipStatus, assignments });
const load = groups => loadPeople(async () => ({ status: 'success', groups }), copy, incomplete);
const compare = model => Object.fromEntries(model.comparison.items.map(item => [item.label, item.value]));
const highlights = model => Object.fromEntries(model.highlights.map(item => [item.label, item.value]));
const lead = role('North', 'Lead', 'One');
const member = role('West', 'Member', 'One');
const groups = [
  batch(7, 'active', lead, lead, role('North', 'Deputy', 'One'), member),
  batch(3, 'left', role('North', 'Lead', 'Two')),
  batch(5, 'active', member),
  batch(2, 'active')
];

test('首页只调用一次组织人事汇总，保留全量卡片，联合筛选不能拼接兼任的不同角色', async () => {
  const calls = [];
  const source = await loadPeople(async (name, data) => {
    calls.push({ name, data });
    return { status: 'success', groups };
  }, copy, incomplete);
  const full = peopleModel(source, {}, copy);
  assert.equal(full.total, 17);
  assert.equal(full.trend, null);
  assert.equal(full.selection.group, 'department');
  assert.deepEqual(compare(full), { North: 10, West: 12, [c.unassigned]: 2 });
  assert.deepEqual(highlights(full), {
    [c.activeCount]: 14, [c.leftCount]: 3, [c.departmentCount]: 2, [c.teamCount]: 3
  });
  assert.equal(full.note, c.multiple);
  const impossible = peopleModel(source, { department: 'West', identity: 'Lead' }, copy);
  assert.equal(impossible.total, 0);
  const active = peopleModel(source, { group: 'identity', status: 'active', department: 'North' }, copy);
  assert.equal(active.total, 7);
  assert.deepEqual(compare(active), { Lead: 7, Deputy: 7, Member: 0, [c.unassigned]: 0 });
  assert.equal(active.note, c.multiple);
  assert.deepEqual(highlights(active), {
    [c.activeCount]: 7, [c.leftCount]: 0, [c.departmentCount]: 1, [c.teamCount]: 1
  });
  const former = peopleModel(source, { status: 'left' }, copy);
  assert.equal(former.total, 3);
  assert.equal(former.note, undefined);
  assert.deepEqual(source.card, { title: c.cardTitle, metric: c.metric(17), label: c.tab(17), note: c.basis });
  assert.deepEqual(calls, [{ name: 'getOrganizationPeopleOverview', data: {} }]);
});

test('同名职能组只在重名时注明部门，成员在同组兼任只计一次', async () => {
  const source = await load(groups);
  const north = c.teamName('One', 'North'), west = c.teamName('One', 'West');
  const all = peopleModel(source, { group: 'team' }, copy);
  assert.deepEqual(compare(all), { [north]: 7, [west]: 12, Two: 3, [c.unassigned]: 2 });
  const selected = peopleModel(source, { group: 'department', team: north }, copy);
  assert.equal(selected.total, 7);
  assert.equal(selected.note, undefined);
  const unknown = peopleModel(source, { group: 'department', team: c.unassigned }, copy);
  assert.deepEqual(highlights(unknown), { [c.activeCount]: 2, [c.leftCount]: 0 });
  assert.equal(unknown.total, 2);
});

test('状态、任职字段不可见时不猜测，已失效的筛选和内部信息不进入看板', async () => {
  const source = await load([batch(7, 'active', lead), batch(3, '', member), batch(2, 'unknown')]);
  const model = peopleModel(source, { status: 'active', group: 'status', range: 7 }, copy);
  assert.equal(model.total, 12);
  assert.equal(model.selection.status, undefined);
  assert.equal(model.selection.range, undefined);
  assert.deepEqual(highlights(model), { [c.departmentCount]: 2, [c.teamCount]: 2, [c.identityCount]: 2 });
  const activeOnly = peopleModel(await load([batch(4, 'active'), batch(2, 'left')]), {}, copy);
  assert.deepEqual(compare(activeOnly), { [c.active]: 4, [c.left]: 2 });
  const hidden = await load([{
    ...batch(3, '', { personId: 'masked', name: 'masked', studentId: 'masked' }),
    id: 'masked', name: 'masked', studentId: 'masked', profile: { text: 'masked' }
  }]);
  const count = peopleModel(hidden, {}, copy);
  assert.equal(count.total, 3);
  assert.deepEqual(count.controls, []);
  assert.deepEqual(count.highlights, []);
  assert.deepEqual(count.comparison.items, []);
  assert.doesNotMatch(JSON.stringify(hidden), /masked|personId|studentId|profile/);
  assert.doesNotMatch(JSON.stringify(count), /batch|assignment|personId|studentId|masked/);
});

test('空目录可展示零，百万成员组合不按人数扩展', async () => {
  const empty = await load([]);
  assert.equal(empty.card.label, c.tab(0));
  assert.equal(peopleModel(empty, {}, copy).total, 0);
  const source = await load([batch(5000000, 'active', lead, member), batch(50001, 'left', member)]);
  assert.equal(source.rows.length, 3);
  const model = peopleModel(source, { group: 'status' }, copy);
  assert.equal(model.total, 5050001);
  assert.deepEqual(compare(model), { [c.active]: 5000000, [c.left]: 50001 });
  assert.ok(JSON.stringify(model).length < 2048);
});

test('微信和网页对所有部门、身份、状态组合与逐人筛选结果一致', async () => {
  const mini = require('../miniprogram/utils/organizationPeople');
  const web = await import('../web/src/shared/organizationPeople.js');
  // 独立列出 17 人的归属作为对照，不由接口的汇总数字生成。
  const people = [0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 2, 2, 2, 2, 2, 3, 3].map(index => groups[index]);
  const read = async () => ({ status: 'success', groups });
  const original = await load(groups);
  for (const client of [mini, web]) {
    const source = await client.loadPeople(read, copy, incomplete);
    for (const department of ['', 'North', 'West', c.unassigned]) {
      for (const identity of ['', 'Lead', 'Deputy', 'Member', c.unassigned]) {
        for (const status of ['', 'active', 'left']) {
          const selection = { department, identity, status, group: 'team' };
          const matches = people.filter(person => (!status || person.membershipStatus === status)
            && (person.assignments.length ? person.assignments : [{}]).some(item =>
              (!department || (item.department || c.unassigned) === department)
              && (!identity || (item.identity || c.unassigned) === identity)));
          const model = client.peopleModel(source, selection, copy);
          assert.equal(model.total, matches.length);
          assert.deepEqual(model, peopleModel(original, selection, copy));
        }
      }
    }
  }
});

test('不完整响应不能变为空目录，拒绝或中断后不尝试其他接口', async () => {
  for (const partial of [{}, { groups: [], partial: true }, { groups: [], hasMore: true },
    { groups: [batch(2, 'active')], totals: { total: 3 } }, { groups: [null] },
    { groups: [batch(1, '', null)] }, { groups: [{ count: 2 }] }, { groups: [batch(-1, '')] },
    { groups: [batch(0.5, '')] }, { groups: [batch(1, '', { identity: 3 })] },
    { groups: [batch(Number.MAX_SAFE_INTEGER, ''), batch(1, '')] }]) {
    await assert.rejects(loadPeople(async () => ({ status: 'success', ...partial }), copy, incomplete), error => error === incomplete);
  }
  const denied = new Error('forbidden');
  await assert.rejects(loadPeople(async () => { throw denied; }, copy, incomplete), error => error === denied);
});
