// 由 scripts/sync-shared-modules.js 从唯一源生成，请勿直接修改；修改唯一源后重新运行 node scripts/sync-shared-modules.js --write
'use strict';

// 只展示适配器白名单字段；结构直接来自配置，不解析旧摘要，也不暴露内部编号。
function describeConfiguration(kind, payload, ui, detailText) {
  const text = ui.configurationCopy, p = payload || {}, details = detailText || {};
  const nature = details.nature || {}, scoring = details.scoring || {}, unknown = details.unknownRatio || {},
    scoreOptionsCopy = details.scoreOptions || {};
  const sections = [];
  const refs = new Map((p.references || []).map(item => [item.token, item.label]));
  const namedValues = value => (Array.isArray(value) ? value : String(value || '').split(',')).filter(Boolean)
    .map(id => refs.get(id) || text.missingReference);
  const names = value => namedValues(value).join(text.listSeparator);
  const row = (label, value) => text.summaryRow(label, value);
  const flag = value => value ? text.yes : text.no;
  const field = (key, label, value, type) => {
    const values = (Array.isArray(value) ? value : [value]).filter(item => item !== '' && item != null && ['string', 'number', 'boolean'].includes(typeof item)).map(String);
    return label && values.length ? { key, label, values, kind: type || 'text' } : null;
  };
  const add = (title, lines, rows, groups) => sections.push({ key: 'section-' + sections.length, title,
    lines: lines.filter(value => value !== '' && value != null).map(String), rows: (rows || []).filter(Boolean), groups: groups || [] });
  const dimensions = [['department', 'Department'], ['identity', 'Identity'], ['workGroup', 'WorkGroup']];
  const conditionGroup = (condition, index, describe) => ({ key: 'condition-' + index, title: ui.alternativeGroup(index + 1), rows: describe(condition).filter(Boolean) });
  function flowCondition(c) {
    if (c.conditionType === 'submitter') return text.submitter;
    if (c.conditionType === 'person') return row(text.referenceKinds.assignments, names(c.assignmentIds));
    return dimensions.map(([lower, upper]) => row(text.referenceKinds[lower],
      c[lower + 'Scope'] === 'specific' ? names(c['specific' + upper + 'Id'])
        : c[lower + 'Scope'] === 'all' ? text.all : text.sameAsApplicant)).join(text.conditionAnd);
  }
  function flowRows(c) {
    let rows;
    if (c.conditionType === 'submitter') rows = [field('person', text.referenceKinds.person, text.submitter, 'status')];
    else if (c.conditionType === 'person') rows = [field('assignments', text.referenceKinds.assignments, namedValues(c.assignmentIds), 'list')];
    else rows = dimensions.map(([lower, upper]) => {
      const scope = c[lower + 'Scope'];
      return field(lower, text.referenceKinds[lower], scope === 'specific' ? namedValues(c['specific' + upper + 'Id'])
        : scope === 'all' ? text.all : ['own', 'same'].includes(scope) ? text.sameAsApplicant : text.missingReference, scope === 'specific' ? 'list' : 'status');
    });
    rows.push(field('nature', text.referenceKinds.nature, c.natureIds == null ? nature.legacyScope || text.all : namedValues(c.natureIds), c.natureIds == null ? 'status' : 'list'));
    return rows;
  }
  function audience(c) {
    if (c.type === 'self') return text.self;
    if (c.type === 'people') return row(text.referenceKinds.person, names(c.personIds));
    return [['departmentIds', 'sameDepartment', 'department'], ['identityCategoryIds', 'sameIdentity', 'identity'],
      ['workGroupIds', 'sameWorkGroup', 'workGroup']].filter(([key, same]) => c[same] || (c[key] || []).length)
      .map(([key, same, label]) => row(text.referenceKinds[label], c[same]
        ? (kind === 'calendar.rules' ? text.sameAsOrganizer : text.sameAsViewer) : names(c[key]))).join(text.conditionAnd);
  }
  function audienceRows(c) {
    if (c.type === 'self') return [field('person', text.referenceKinds.person, text.self, 'status')];
    if (c.type === 'people') return [field('person', text.referenceKinds.person, namedValues(c.personIds), 'list')];
    return [['natureIds', 'sameNature', 'nature'], ['departmentIds', 'sameDepartment', 'department'], ['identityCategoryIds', 'sameIdentity', 'identity'],
      ['workGroupIds', 'sameWorkGroup', 'workGroup']].filter(([key, same]) => c[same] || (c[key] || []).length).map(([key, same, label]) => {
      const sameValue = label === 'nature' ? (kind === 'calendar.rules' ? nature.calendarSameNature : nature.directorySameNature) : '';
      return field(label, text.referenceKinds[label], c[same] ? sameValue || (kind === 'calendar.rules' ? text.sameAsOrganizer : text.sameAsViewer) : namedValues(c[key]), c[same] ? 'status' : 'list');
    });
  }
  const dictionary = ['hr.departments', 'hr.identities', 'hr.workGroups', 'hr.assignmentNatures'].includes(kind);
  if (dictionary) {
    const rows = [field('name', ui.fieldLabels.name, p.name), field('description', text.description, p.description)];
    if (kind === 'hr.identities') rows.push(field('natures', nature.applicableNatures || text.referenceKinds.nature,
      !Array.isArray(p.natureReferences) ? nature.natureMissing || text.missingReference : p.natureReferences.length
        ? p.natureReferences.map(item => item.name || text.missingReference) : nature.pending || text.missingReference,
      Array.isArray(p.natureReferences) && p.natureReferences.length ? 'list' : 'status'));
    add(text.content, [p.name, p.description], rows);
  } else if (p.description) add(text.description, [p.description], [field('description', text.description, p.description)]);
  if (kind === 'venue.purposes') add(text.content, [p.text, row(text.sortOrder, p.sortOrder)], [field('text', ui.fieldLabels.text, p.text), field('sortOrder', text.sortOrder, p.sortOrder)]);
  if (kind === 'hr.workGroups') add(text.sourceDepartment, [p.sourceDepartmentName], [field('department', text.sourceDepartment, p.sourceDepartmentName)]);
  if (kind === 'audit.templates') {
    add(text.starters, (p.starterConditions || []).map((c, index) => text.conditionGroup(index + 1, flowCondition(c))), [],
      (p.starterConditions || []).map((c, index) => conditionGroup(c, index, flowRows)));
    (p.steps || []).forEach((step, index) => add(text.step(index + 1, step.name), [
      row(text.action, text.auditActions[step.actionType]), row(text.designation, flag(step.allowApproverDesignation)),
      ...(step.conditions || []).map((c, position) => text.conditionGroup(position + 1, flowCondition(c)))
    ], [field('action', text.action, text.auditActions[step.actionType], 'status'), field('designation', text.designation, flag(step.allowApproverDesignation), 'status')],
    (step.conditions || []).map((c, position) => conditionGroup(c, position, flowRows))));
  }
  if (kind === 'venue.approvals') {
    add(text.flowOptions, [row(text.referenceKinds.venue, names(p.venueReference)), row(text.userSelect, flag(p.allowUserSelect)),
      row(text.designateFirst, flag(p.allowDesignateFirst)), row(text.designateNext, flag(p.allowDesignateNext))],
    [field('venue', text.referenceKinds.venue, namedValues(p.venueReference), 'list'), field('userSelect', text.userSelect, flag(p.allowUserSelect), 'status'),
      field('designateFirst', text.designateFirst, flag(p.allowDesignateFirst), 'status'), field('designateNext', text.designateNext, flag(p.allowDesignateNext), 'status')]);
    (p.steps || []).forEach((step, index) => add(text.step(index + 1, step.name), step.approvalMode === 'admin_any'
      ? [text.anyAdmin] : (step.rules || []).map((c, position) => text.conditionGroup(position + 1, flowCondition(c))),
    step.approvalMode === 'admin_any' ? [field('approvers', text.referenceKinds.assignments, text.anyAdmin, 'status')] : [],
    step.approvalMode === 'admin_any' ? [] : (step.rules || []).map((c, position) => conditionGroup(c, position, flowRows))));
  }
  if (kind === 'venue.bookingRules') {
    const links = [['identityReference', 'identity'], ['assignmentReference', 'assignments'], ['departmentReference', 'department'], ['workGroupReference', 'workGroup']].filter(([key]) => p[key]);
    add(text.content, [row(text.bookingRuleType, text.bookingRuleTypes[p.ruleType]), row(text.referenceKinds.venue, names(p.venueReference)),
      ...links.map(([key, label]) => row(text.referenceKinds[label], names(p[key])))],
    [field('ruleType', text.bookingRuleType, text.bookingRuleTypes[p.ruleType], 'status'), field('venue', text.referenceKinds.venue, namedValues(p.venueReference), 'list'),
      ...links.map(([key, label]) => field(label, text.referenceKinds[label], namedValues(p[key]), 'list')), field('sortOrder', text.sortOrder, p.sortOrder)]);
  }
  if (kind === 'venue.bookingWindows') {
    const advance = (value, fallback) => !value || value.mode === 'none' ? fallback
      : value.mode === 'days' ? text.advanceDays(value.days) : text.advanceDuration(value.hours, value.minutes);
    const open = advance(p.open, text.noOpenLimit), deadline = advance(p.deadline, text.atBookingStart);
    add(text.content, [row(text.sourceVenue, p.name), row(text.bookingOpen, open), row(text.bookingDeadline, deadline)],
      [field('venue', text.sourceVenue, p.name), field('open', text.bookingOpen, open), field('deadline', text.bookingDeadline, deadline)]);
  }
  if (kind === 'scoring.templates') {
    if (unknown.template && Array.isArray(p.unknownRatioRules) && p.unknownRatioRules.length) {
      add(unknown.template.title, [], p.unknownRatioRules.map(rule => field(
        'unknownRatio-' + rule.scopeType,
        unknown.scopes[rule.scopeType],
        String(rule.maxPercent) + '%'
      )));
    }
    (p.questions || []).forEach((q, index) => {
      const options = Array.isArray(q.scoreOptions) ? q.scoreOptions.filter(value => Number.isFinite(Number(value))) : [];
      const scoreSummary = options.length
        ? scoreOptionsCopy.template.preview({ scores: options.map(String).join(text.listSeparator) })
        : text.scoreRange(q.minValue, q.startValue, q.maxValue, q.stepValue);
      const scoreRows = options.length
        ? [field('scoreOptions', scoreOptionsCopy.fill.label, options.map(String), 'list')]
        : [field('minValue', scoring.copy_e24b33ba5f, q.minValue), field('startValue', scoring.copy_4366ed3bb6, q.startValue),
          field('maxValue', scoring.copy_8ca6566932, q.maxValue), field('stepValue', scoring.copy_4b62966880, q.stepValue)];
      add(text.question(index + 1), [q.question, q.scoreLabel, scoreSummary],
        [field('question', scoring.copy_1af596e2ba, q.question), field('scoreLabel', scoring.copy_fd0da10351, q.scoreLabel),
          field('weight', unknown.template && unknown.template.questionWeight, q.weight),
          field('allowUnknown', unknown.template && unknown.template.allowUnknown, q.allowUnknown
            ? unknown.template && unknown.template.allowUnknownEnabled
            : unknown.template && unknown.template.allowUnknownDisabled),
          ...scoreRows]);
    });
  }
  if (kind === 'authorization.schemes') {
    const capabilities = (p.capabilities || []).map(key => { const position = key.lastIndexOf('.');
      return ui.capabilityLabel(ui.resources[key.slice(0, position)] || text.unknownCapability, ui.actions[key.slice(position + 1)] || text.unknownCapability); });
    add(text.capabilities, capabilities, [field('capabilities', text.capabilities, capabilities, 'list')]);
  }
  if (kind === 'hr.directoryRules' || kind === 'calendar.rules') {
    const rule = p.rule || {};
    add(text.audience, (rule.audience || []).map((c, index) => text.conditionGroup(index + 1, audience(c))), [], (rule.audience || []).map((c, index) => conditionGroup(c, index, audienceRows)));
    add(kind === 'hr.directoryRules' ? text.directoryTargets : text.calendarTargets, (rule.targets || []).map((c, index) => text.conditionGroup(index + 1, audience(c))), [], (rule.targets || []).map((c, index) => conditionGroup(c, index, audienceRows)));
    if (kind === 'calendar.rules') {
      const actions = (rule.actions || []).map(action => text.calendarActions[action] || text.unknownCapability);
      add(text.action, actions, [field('actions', text.action, actions, 'list')]);
    } else {
      const values = (rule.fieldIds || []).length ? namedValues(rule.fieldIds) : [text.basicFieldsOnly];
      add(text.fields, [(rule.fieldIds || []).length ? names(rule.fieldIds) : text.basicFieldsOnly], [field('fields', text.fields, values, 'list')]);
    }
  }
  if (kind === 'venue.openRules' || kind === 'venue.activityRules') {
    const meta = Array.isArray(p.cycleValues) ? { values: p.cycleValues, periodMode: 'none' } : p.cycleValues || {};
    let days = [];
    if (p.cycleType === 'weekly') days = (meta.values || []).map(day => text.weekdays[day - 1]);
    if (p.cycleType === 'monthly') days = (meta.values || []).map(text.monthDay);
    if (p.cycleType === 'yearly') days = (meta.values || []).map(value => text.yearDays(value.m, value.dStart || value.d, value.dEnd || value.d));
    const legacyPeriod = ['range', 'datetime_range', 'repeat'].includes(p.cycleType);
    const period = legacyPeriod ? text.periodRange(meta.startDate, meta.startTime || p.timeStart, meta.endDate, meta.endTime || p.timeEnd)
      : meta.periodMode === 'range' ? text.periodRange(meta.periodStartDate, meta.periodStartTime || '00:00', meta.periodEndDate, meta.periodEndTime || '23:59')
      : meta.periodMode === 'count' ? text.periodCount(meta.periodStartDate, meta.periodStartTime || '00:00', meta.repeatCount) : text.unlimitedPeriod;
    const daily = ['datetime_range', 'repeat'].includes(p.cycleType) ? '' : text.timeRange(p.timeStart, p.timeEnd);
    const interval = p.cycleType === 'repeat' ? text.legacyRepeat(meta.intervalValue, text.intervalUnits[meta.intervalUnit], meta.repeatCount) : '';
    add(text.sharedTime, [row(text.sourceVenue, p.sourceVenueName), row(text.cycle, [text.cycles[p.cycleType], days.join(text.listSeparator)].filter(Boolean).join(text.listSeparator)),
      daily ? row(text.dailyTime, daily) : '', period, interval, text.directSharedNotice],
    [field('venue', text.sourceVenue, p.sourceVenueName), field('cycle', text.cycle, text.cycles[p.cycleType], 'status'),
      field('cycleValues', ui.fieldLabels.cycleValues, days, 'list'), field('dailyTime', text.dailyTime, daily),
      field('period', ui.conditions, period), field('interval', text.cycle, interval), field('description', text.description, text.directSharedNotice)]);
  }
  return { name: p.name || p.text || (p.rule && p.rule.name) || text.unnamed,
    notice: kind === 'venue.bookingWindows' ? text.windowNotice : kind === 'authorization.schemes' ? text.schemeNotice
      : ['audit.templates', 'venue.approvals', 'venue.bookingRules', 'venue.openRules', 'venue.activityRules', 'hr.directoryRules', 'calendar.rules'].includes(kind)
        ? text.draftNotice : text.configurationNotice, sections };
}

function copiedConfigurationDestination(draft) {
  if (!draft || draft.state !== 'applied' || !/^[A-Za-z0-9_-]{1,64}$/.test(draft.resultId || '')) return null;
  const query = { copyKind: draft.kind, copyId: draft.resultId };
  const adminKinds = {
    'hr.departments': ['hr', 'departments'], 'hr.identities': ['hr', 'identities'],
    'hr.workGroups': ['hr', 'workGroups'], 'audit.templates': ['audit', 'auditTemplates'],
    'scoring.templates': ['scoring', 'templates'], 'hr.directoryRules': ['hr', 'hrInfo']
  };
  if (adminKinds[draft.kind]) {
    query.subApp = adminKinds[draft.kind][0]; query.tab = adminKinds[draft.kind][1];
    return { name: 'adminConsole', path: '/subpackages/scoring/pages/admin/admin', query };
  }
  if (draft.kind === 'authorization.schemes') return { name: 'authorizationEditor',
    path: '/subpackages/org/pages/authorizationEditor/authorizationEditor', query: { kind: 'scheme', id: draft.resultId } };
  if (draft.kind === 'calendar.rules') return { name: 'calendar', path: '/subpackages/workspace/pages/calendarRules/calendarRules', query };
  if (draft.kind === 'hr.assignmentNatures') return { name: 'assignmentNatures', path: '/subpackages/org/pages/assignmentNatures/assignmentNatures', query };
  if (draft.kind === 'venue.purposes') return { name: 'venueManage', path: '/subpackages/venue/pages/venueManage/venueManage', query: Object.assign(query, { tab: 'purposes' }) };
  const venueTabs = { 'venue.approvals': 'booking', 'venue.bookingRules': 'booking', 'venue.bookingWindows': 'bookingWindow',
    'venue.openRules': 'open', 'venue.activityRules': 'activity' };
  if (venueTabs[draft.kind] && draft.activation && /^[A-Za-z0-9_-]{1,64}$/.test(draft.activation.venueId || '')) {
    return { name: 'venueManage', path: '/subpackages/venue/pages/venueManage/venueManage',
      query: Object.assign(query, { tab: 'venue', venueId: draft.activation.venueId, rulesTab: venueTabs[draft.kind] }) };
  }
  return null;
}

function copyGroupLimits(payload, ref, mapping) {
  const groups = ref.kind === 'workGroup';
  const limits = [];
  function list(value) {
    return Array.isArray(value) ? value : String(value || '').split(',').filter(Boolean);
  }
  function restrict(departments, workGroups) {
    if (!list(workGroups).includes(ref.token)) return;
    const ids = list(departments).map(token => mapping[token]).filter(Boolean);
    if (ids.length) limits.push(new Set(ids));
  }
  if (groups) {
    const data = payload || {};
    restrict(data.departmentReference, data.workGroupReference);
    const rule = data.rule || {};
    for (const clause of (rule.audience || []).concat(rule.targets || [])) {
      if (!clause.sameDepartment && !clause.sameWorkGroup) restrict(clause.departmentIds, clause.workGroupIds);
    }
    const condition = row => {
      if (row.departmentScope === 'specific' && row.workGroupScope === 'specific') {
        restrict(row.specificDepartmentId, row.specificWorkGroupId);
      }
    };
    (data.starterConditions || []).forEach(condition);
    for (const step of data.steps || []) (step.conditions || step.rules || []).forEach(condition);
  }
  return limits;
}

function copyReferenceOptions(payload, ref, mapping, choices, batchDepartment, batchLabel, groupLabels, qualify) {
  const groups = ref.kind === 'workGroup';
  const limits = copyGroupLimits(payload, ref, mapping);
  const labels = groups && groupLabels && qualify ? groupLabels(choices.map(choice => ({
    name: choice.workGroupName || choice.name, departmentId: choice.departmentId,
    departmentName: choice.workGroupName && choice.departmentId && !choice.batchItemId ? choice.departmentName : ''
  })), qualify) : null;
  const rows = [];
  for (const [index, choice] of choices.entries()) {
    const batchId = choice.batchItemId || (String(choice.id).startsWith('batch:') ? choice.id.slice(6) : '');
    const raw = choice.workGroupName || choice.name;
    const name = (batchId ? batchLabel + ' · ' : '') + (labels && labels[index] || raw);
    if (!groups) {
      rows.push({ id: choice.id, name });
      continue;
    }
    const department = batchId ? batchDepartment(batchId) : { id: choice.departmentId, name: choice.departmentName };
    if (batchId && !department) continue;
    const legacy = !batchId && choice.departmentId == null;
    if (!legacy && limits.some(ids => !ids.has(department.id))) continue;
    const row = { id: choice.id, name, departmentId: department.id || '', departmentName: department.name || '' };
    if (!batchId && name !== raw) row.originalName = raw;
    rows.push(row);
  }
  return rows;
}

function copyDepartmentOptions(rows, payload, ref, mapping, choices, label) {
  if (ref.kind !== 'workGroup' || rows.some(row => !row.departmentId)) return [];
  const limits = copyGroupLimits(payload, ref, mapping);
  const departments = new Map();
  if (limits.length) {
    for (const option of choices) {
      if (limits.every(ids => ids.has(option.id))) departments.set(option.id, option.name);
    }
  }
  for (const row of rows) {
    if (row.departmentId && row.departmentName) departments.set(row.departmentId, row.departmentName);
  }
  const options = Array.from(departments, ([id, name]) => ({ id, name }));
  if (!options.length) return [];
  const filter = { key: 'departmentId', label, options };
  if (limits.length && options.length === 1) filter.defaultId = options[0].id;
  return [filter];
}
const sharedModule = Object.freeze({ describeConfiguration, copiedConfigurationDestination, copyReferenceOptions, copyDepartmentOptions });

export { describeConfiguration, copiedConfigurationDestination, copyReferenceOptions, copyDepartmentOptions };
export default sharedModule;
