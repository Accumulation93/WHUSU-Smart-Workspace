'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { describeConfiguration } = require('../../shared/organizationCopyPresentation');
const { copiedConfigurationDestination } = require('../../shared/organizationCopyPresentation');
const ui = require('../../shared/locales/zh-CN/authorization');
const text = ui.configurationCopy;
const detailText = {
  nature: require('../../shared/locales/zh-CN/identityNatureRelations'),
  scoring: require('../../shared/locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/templateBehavior'),
  unknownRatio: require('../../shared/locales/zh-CN/scoringExtension').unknownRatio,
  scoreOptions: require('../../shared/locales/zh-CN/scoringExtension').scoreOptions
};
const render = (kind, value) => describeConfiguration(kind, value, ui, detailText);
const structuredRows = value => value.sections.flatMap(section => section.rows.concat(section.groups.flatMap(group => group.rows)));
const lines = value => value.sections.flatMap(section => section.lines).join('\n');

test('15 类副本只进入白名单编辑入口，场地使用目标场地而不是来源场地', () => {
  const kinds = ['venue.purposes','hr.departments','hr.identities','hr.workGroups','hr.assignmentNatures','audit.templates',
    'scoring.templates','venue.approvals','venue.bookingRules','venue.bookingWindows','venue.openRules','venue.activityRules',
    'hr.directoryRules','calendar.rules','authorization.schemes'];
  for (const kind of kinds) {
    const target = copiedConfigurationDestination({kind,state:'applied',resultId:'result',payload:{venueId:'source'},activation:{venueId:'target'}});
    assert.ok(target,kind); assert.match(target.path,/^\/subpackages\//);
    if (target.query.venueId) assert.equal(target.query.venueId,'target');
  }
  assert.equal(copiedConfigurationDestination({kind:'venue.openRules',state:'applied',resultId:'result',payload:{venueId:'source'}}),null);
  assert.equal(copiedConfigurationDestination({kind:'hr.departments',state:'draft',resultId:'result'}),null);
  assert.equal(copiedConfigurationDestination({kind:'unknown',state:'applied',resultId:'result'}),null);
  assert.equal(copiedConfigurationDestination({kind:'hr.departments',state:'applied',resultId:'../invalid'}),null);
});

test('共享周期预览保留每天时间、日期边界和次数，明确影响全部组织', () => {
  const base = { name: '', sourceVenueName: '会议室', timeStart: '16:30', timeEnd: '18:30' };
  const monthly = render('venue.activityRules', { ...base, cycleType: 'monthly', cycleValues: {
    values: [4, 20], periodMode: 'count', periodStartDate: '2026-11-01', periodStartTime: '08:00', repeatCount: 12 } });
  assert.equal(monthly.name, text.unnamed);
  assert.ok(lines(monthly).includes('4 日、20 日'));
  assert.ok(lines(monthly).includes(text.periodCount('2026-11-01', '08:00', 12)));
  assert.ok(lines(monthly).includes('16:30—18:30'));
  assert.ok(lines(monthly).includes(text.directSharedNotice));
  const yearly = render('venue.openRules', { ...base, cycleType: 'yearly', cycleValues: { values: [{ m: 2, dStart: 28, dEnd: 29 }],
    periodMode: 'range', periodStartDate: '2026-01-01', periodEndDate: '2028-12-31' } });
  assert.ok(lines(yearly).includes('2 月 28—29 日'));
  assert.ok(lines(yearly).includes(text.periodRange('2026-01-01', '00:00', '2028-12-31', '23:59')));
  const weekly = render('venue.openRules', { ...base, cycleType: 'weekly', cycleValues: [1, 7] });
  assert.ok(lines(weekly).includes('周一、周日'));
  assert.ok(lines(weekly).includes(text.unlimitedPeriod));
});

test('审核及场地流程显示每步动作和条件，不泄漏内部关联编号', () => {
  const scope = { conditionType: 'identity_scope', departmentScope: 'specific', specificDepartmentId: 'ref-1', identityScope: 'own', workGroupScope: 'all' };
  const preview = render('audit.templates', { name: '报销', description: '审批说明', references: [{ token: 'ref-1', label: '事务部' }],
    starterConditions: [scope], steps: [{ name: '复核', actionType: 'either', allowApproverDesignation: false,
      conditions: [scope, { conditionType: 'submitter' }] }] });
  assert.ok(lines(preview).includes('签名或盖章'));
  assert.ok(lines(preview).includes('事务部'));
  assert.ok(lines(preview).includes(text.submitter));
  assert.ok(!lines(preview).includes('ref-1'));
  const venue = render('venue.approvals', { venueReference: 'ref-venue', references: [{ token: 'ref-venue', label: '会议室' }],
    allowUserSelect: true, allowDesignateFirst: false, allowDesignateNext: true, steps: [{ name: '审批', approvalMode: 'admin_any', rules: [] }] });
  assert.ok(lines(venue).includes(text.anyAdmin));
  assert.ok(lines(venue).includes(text.summaryRow(text.designateFirst, text.no)));
  assert.ok(lines(venue).includes(text.summaryRow(text.designateNext, text.yes)));
});

test('通讯录和日程明确展示不同人群、资料列和动作', () => {
  const rule = { name: '成员规则', audience: [{ type: 'people', personIds: ['ref-person'] }],
    targets: [{ type: 'scope', sameDepartment: true }, { type: 'self' }], fieldIds: ['ref-field'], actions: ['assign', 'cancel'] };
  const references = [{ token: 'ref-person', label: '甲' }, { token: 'ref-field', label: '联系电话' }];
  const directory = render('hr.directoryRules', { rule, references });
  assert.ok(lines(directory).includes('甲'));
  assert.ok(lines(directory).includes('联系电话'));
  assert.ok(lines(directory).includes(text.sameAsViewer));
  const calendar = render('calendar.rules', { rule, references });
  assert.ok(lines(calendar).includes(text.sameAsOrganizer));
  assert.ok(lines(calendar).includes(text.calendarActions.cancel));
  assert.ok(!lines(calendar).includes('联系电话'));
});

test('字典、事由、题目、权限方案各自保留内容和正确的生效提示', () => {
  for (const kind of ['hr.departments', 'hr.identities', 'hr.workGroups', 'hr.assignmentNatures']) {
    assert.equal(render(kind, { name: '字典', description: '说明' }).notice, text.configurationNotice);
  }
  assert.ok(lines(render('venue.purposes', { text: '会议', sortOrder: 3 })).includes(text.summaryRow(text.sortOrder, 3)));
  assert.ok(lines(render('scoring.templates', { questions: [{ question: '题目', scoreLabel: '标准', minValue: 0, startValue: 5, maxValue: 10, stepValue: 0.5 }] }))
    .includes(text.scoreRange(0, 5, 10, 0.5)));
  const scoringTemplate = render('scoring.templates', {
    unknownRatioRules: [{ scopeType: 'record', maxPercent: 25 }],
    questions: [{ question: '题目', scoreLabel: '标准', weight: 2, allowUnknown: true, minValue: 0, startValue: 5, maxValue: 10, stepValue: 0.5 }]
  });
  const rows = structuredRows(scoringTemplate);
  assert.ok(rows.some(row => row.key === 'weight' && row.values[0] === '2'));
  assert.ok(rows.some(row => row.key === 'allowUnknown' && row.values[0] === detailText.unknownRatio.template.allowUnknownEnabled));
  assert.ok(rows.some(row => row.key === 'unknownRatio-record' && row.values[0] === '25%'));
  const discrete = render('scoring.templates', {
    questions: [{ question: '离散题目', scoreLabel: '', minValue: 0, startValue: 0, maxValue: 8, stepValue: 1,
      scoreOptions: [0, 2, 3, 5, 8], weight: 1, allowUnknown: false }]
  });
  assert.ok(lines(discrete).includes('可选分数：0、2、3、5、8'));
  assert.ok(structuredRows(discrete).some(row => row.key === 'scoreOptions'
    && row.label === '可选分数' && row.values.join(',') === '0,2,3,5,8'));
  assert.equal(structuredRows(discrete).some(row => row.key === 'stepValue'), false);
  const scheme = render('authorization.schemes', { capabilities: ['venue.bookings.read'] });
  assert.equal(scheme.notice, text.schemeNotice);
  assert.ok(lines(scheme).includes(ui.capabilityLabel(ui.resources['venue.bookings'], ui.actions.read)));
  assert.equal(render('', undefined).name, text.unnamed);
});

function adapterFixtures() {
  const scope = { conditionType: 'identity_scope', natureIds: ['private-nature'], departmentScope: 'specific', specificDepartmentId: 'private-department', identityScope: 'own', workGroupScope: 'all' };
  const refs = [{ token: 'private-nature', kind: 'nature', label: '长期任职' }, { token: 'private-department', kind: 'department', label: '事务部' }];
  const rule = { name: '成员规则', audience: [{ type: 'scope', natureIds: ['private-nature'], departmentIds: ['private-department'] }], targets: [{ type: 'scope', sameNature: true, sameDepartment: true }], fieldIds: [] };
  const audienceRefs = [{ token: 'private-nature', kind: 'natureIds', label: '长期任职', fieldType: '' }, { token: 'private-department', kind: 'departmentIds', label: '事务部', fieldType: '' }];
  return {
    'venue.purposes': { text: '会议', sortOrder: 0 },
    'hr.departments': { name: '事务部', description: '' },
    'hr.identities': { name: '负责人', description: '职责说明', natureReferences: [{ id: 'private-nature', name: '长期任职' }] },
    'hr.workGroups': { name: '会务组', description: '', sourceDepartmentId: 'private-department', sourceDepartmentName: '事务部' },
    'hr.assignmentNatures': { name: '长期任职', description: '' },
    'audit.templates': { name: '报销', description: '完整说明', starterConditions: [scope], steps: [{ name: '复核', actionType: 'pass', allowApproverDesignation: false, conditions: [scope] }], references: refs },
    'venue.approvals': { name: '场地审批', venueReference: 'private-venue', allowUserSelect: false, allowDesignateFirst: true, allowDesignateNext: false,
      steps: [{ name: '复核', approvalMode: 'hr_rule', rules: [{ ...scope, identityScope: 'same' }] }], references: [{ token: 'private-venue', kind: 'venue', label: '会议室' }, ...refs] },
    'venue.bookingRules': { name: '审批规则', ruleType: 'person', sortOrder: 1, venueReference: 'private-venue', assignmentReference: 'private-assignment',
      references: [{ token: 'private-venue', kind: 'venue', label: '会议室' }, { token: 'private-assignment', kind: 'assignments', label: '甲 · 事务部 · 负责人' }] },
    'venue.bookingWindows': { name: '会议室', open: { mode: 'days', days: 7 }, deadline: { mode: 'duration', hours: 1, minutes: 30 } },
    'venue.openRules': { name: '开放时间', sourceVenueId: 'private-venue', sourceVenueName: '会议室', cycleType: 'weekly', cycleValues: [1, 7], timeStart: '09:00', timeEnd: '18:00' },
    'venue.activityRules': { name: '例会', sourceVenueId: 'private-venue', sourceVenueName: '会议室', cycleType: 'monthly', cycleValues: { values: [4, 20], periodMode: 'count', periodStartDate: '2026-11-01', periodStartTime: '08:00', repeatCount: 12 }, timeStart: '16:30', timeEnd: '18:30' },
    'scoring.templates': { name: '考核', description: '评分说明', questions: [{ question: '工作表现', scoreLabel: '分值说明', minValue: 0, startValue: 0, maxValue: 10, stepValue: 0.25 }] },
    'authorization.schemes': { name: '场地查看', capabilities: ['venue.bookings.read'] },
    'hr.directoryRules': { rule: { ...rule, fieldIds: ['private-field'] }, references: [...audienceRefs, { token: 'private-field', kind: 'fieldIds', label: '联系电话', fieldType: 'text' }] },
    'calendar.rules': { rule: { ...rule, actions: ['assign', 'cancel'] }, references: audienceRefs }
  };
}

for (const [kind, fixture] of Object.entries(adapterFixtures())) test('真实适配器规范化后生成完整表格结构：' + kind, () => {
  const dbPath = require.resolve('../src/config/db');
  require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: { query() { throw new Error('unexpected_database_access'); } } };
  const adapter = require('../src/core/models/organizationConfigCopy').batchSupport.adapter(kind);
  const payload = adapter.normalize(fixture), preview = render(kind, { ...payload, privateExtra: 'private-secret' });
  assert.ok(preview.sections.length > 0); assert.ok(structuredRows(preview).length > 0);
  for (const section of preview.sections) {
    assert.ok(Array.isArray(section.rows)); assert.ok(Array.isArray(section.groups)); assert.ok(Array.isArray(section.lines));
    assert.ok(section.rows.length || section.groups.length, section.title);
    assert.equal(new Set(section.rows.map(row => row.key)).size, section.rows.length);
    for (const group of section.groups) { assert.ok(group.title); assert.ok(group.rows.length); assert.equal(new Set(group.rows.map(row => row.key)).size, group.rows.length); }
  }
  for (const row of structuredRows(preview)) {
    assert.ok(row.label); assert.ok(row.values.length > 0); assert.ok(row.values.every(value => typeof value === 'string'));
    assert.ok(['text', 'list', 'status'].includes(row.kind));
  }
  assert.ok(!JSON.stringify(preview).includes('private-')); assert.ok(!JSON.stringify(preview).includes('[object Object]'));
  const legacy = describeConfiguration(kind, payload, ui); assert.ok(Array.isArray(legacy.sections));
});

test('字典即使无说明也有名称，身份性质区分已有、待配置和历史未记录', () => {
  for (const kind of ['hr.departments', 'hr.identities', 'hr.workGroups', 'hr.assignmentNatures']) {
    const rows = structuredRows(render(kind, { name: '字典', description: '' }));
    assert.deepEqual(rows.find(row => row.key === 'name').values, ['字典']); assert.equal(rows.some(row => row.key === 'description'), false);
  }
  const natureRow = value => structuredRows(render('hr.identities', value)).find(row => row.key === 'natures');
  assert.deepEqual(natureRow({ name: '身份' }).values, [detailText.nature.natureMissing]);
  assert.deepEqual(natureRow({ name: '身份', natureReferences: [] }).values, [detailText.nature.pending]);
  assert.deepEqual(natureRow({ name: '身份', natureReferences: [{ id: 'private-a', name: '甲、乙' }, { id: 'private-b', name: '丙：丁' }] }).values, ['甲、乙', '丙：丁']);
});

test('流程条件按组逐维度显示并保留不限性质，名单标点不会被反向拆分', () => {
  const condition = { conditionType: 'person', assignmentIds: 'private-a,private-b', natureIds: null };
  const value = render('audit.templates', { starterConditions: [condition], steps: [{ name: '复核', actionType: 'either', allowApproverDesignation: false, conditions: [{ conditionType: 'submitter', natureIds: null }] }],
    references: [{ token: 'private-a', label: '甲、乙 · 负责人' }, { token: 'private-b', label: '丙：丁 · 成员' }] });
  const group = value.sections[0].groups[0]; assert.equal(group.title, ui.alternativeGroup(1));
  assert.deepEqual(group.rows.find(row => row.key === 'assignments').values, ['甲、乙 · 负责人', '丙：丁 · 成员']);
  assert.deepEqual(group.rows.find(row => row.key === 'nature').values, [detailText.nature.legacyScope]);
  assert.equal(value.sections[1].rows.find(row => row.key === 'designation').kind, 'status');
  assert.deepEqual(value.sections[1].groups[0].rows.find(row => row.key === 'person').values, [text.submitter]);
});

test('通讯录与日程的性质和同性质关系分别使用真实语义', () => {
  for (const kind of ['hr.directoryRules', 'calendar.rules']) {
    const value = render(kind, adapterFixtures()[kind]);
    assert.deepEqual(value.sections[0].groups[0].rows.find(row => row.key === 'nature').values, ['长期任职']);
    assert.deepEqual(value.sections[1].groups[0].rows.find(row => row.key === 'nature').values, [kind === 'calendar.rules' ? detailText.nature.calendarSameNature : detailText.nature.directorySameNature]);
    assert.equal(value.sections[1].groups[0].rows.find(row => row.key === 'nature').kind, 'status');
  }
});

test('评分分值独立成行，零值及小数不丢失或被摘要替代', () => {
  const value = render('scoring.templates', adapterFixtures()['scoring.templates']);
  const question = value.sections.find(section => section.title === text.question(1));
  assert.equal(question.rows.length, 7);
  assert.deepEqual(question.rows.find(row => row.key === 'minValue').values, ['0']);
  assert.deepEqual(question.rows.find(row => row.key === 'startValue').values, ['0']);
  assert.deepEqual(question.rows.find(row => row.key === 'stepValue').values, ['0.25']);
  assert.equal(question.rows.find(row => row.key === 'scoreLabel').label, detailText.scoring.copy_fd0da10351);
});

test('时间规则分别保留周期标签、日期列表、每日时段及完整生效范围', () => {
  const rows = structuredRows(render('venue.activityRules', adapterFixtures()['venue.activityRules']));
  assert.deepEqual(rows.find(row => row.key === 'cycle').values, [text.cycles.monthly]);
  assert.deepEqual(rows.find(row => row.key === 'cycleValues').values, [text.monthDay(4), text.monthDay(20)]);
  assert.deepEqual(rows.find(row => row.key === 'period').values, [text.periodCount('2026-11-01', '08:00', 12)]);
  assert.deepEqual(rows.find(row => row.key === 'dailyTime').values, [text.timeRange('16:30', '18:30')]);
  const legacy = structuredRows(render('venue.activityRules', { ...adapterFixtures()['venue.activityRules'], cycleType: 'repeat', cycleValues: { startDate: '2026-11-01', startTime: '09:00', endDate: '2026-11-01', endTime: '10:00', intervalValue: 2, intervalUnit: 'week', repeatCount: 3 } }));
  assert.equal(legacy.some(row => row.key === 'dailyTime'), false);
  assert.deepEqual(legacy.find(row => row.key === 'interval').values, [text.legacyRepeat(2, text.intervalUnits.week, 3)]);
});
