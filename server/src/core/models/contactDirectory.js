'use strict';

const pool = require('../../config/db');
const { generateId } = require('../../utils/helpers');
const identity = require('./unifiedIdentity');
const identityNature = require('./identityNature');
const { assignmentPredicate } = require('./identityNatureEligibility');
const { lockOrganizationDictionaryWrites } = require('../services/dictionaryUsage');
const policy = require('../services/contactDirectoryPolicy');
const copy = require('../../locales/zh-CN/contactDirectory');
const { hmac } = require('../services/identityCrypto');
const crypto = require('crypto');
const { personReference } = require('../services/personReference');
const parse = value => typeof value === 'string' ? JSON.parse(value) : value;
const placeholders = values => values.map(() => '?').join(',');

function decode(row) {
  return { id: row.id, name: row.name, version: row.version, enabled: Boolean(row.enabled),
    audience: parse(row.audience_json), targets: parse(row.targets_json), fieldIds: parse(row.field_ids_json) };
}
async function catalog(connection, orgId, lock = false, referencedIds = null, onlyPersonId = null) {
  const suffix = lock ? ' FOR SHARE' : '';
  const departments = (await connection.query('SELECT id, name FROM departments WHERE org_id = ? ORDER BY id' + suffix, [orgId]))[0];
  const identities = await identityNature.decorate(connection, orgId, (await connection.query('SELECT id, name FROM identities WHERE org_id = ? ORDER BY id' + suffix, [orgId]))[0]);
  const natures = (await connection.query('SELECT id, name FROM assignment_natures WHERE org_id = ? ORDER BY id' + suffix, [orgId]))[0];
  const workGroups = (await connection.query('SELECT id, name, department_id AS departmentId FROM work_groups WHERE org_id = ? ORDER BY id' + suffix, [orgId]))[0];
  const fields = (await connection.query(`SELECT f.id, f.label, f.type FROM org_hr_profile_template_snapshot_fields f
    JOIN org_hr_profile_template_snapshots s ON s.id = f.snapshot_id
    WHERE s.org_id = ? AND f.is_active = 1 ORDER BY f.id${suffix}`, [orgId]))[0]
    // 自定义资料也不能以改列名的方式开放受保护的身份/认证列。
    .filter(field => !/(学号|学生号|student.?id|password|口令|密码|恢复码|认证码|openid|身份证)/i.test(field.label));
  // 规则校验或只读回显仅需要点名的成员。先按组织取得成员再查人，避免 FOR SHARE 扫描并锁住其他组织的自然人。
  const memberIds = onlyPersonId ? new Set([onlyPersonId]) : referencedIds;
  const members = memberIds && !memberIds.size ? [] : (await connection.query(`SELECT p.id AS personId, p.name, m.id AS membershipId, m.legacy_hr_id AS hrId
    FROM organization_memberships m STRAIGHT_JOIN persons p ON p.id = m.person_id AND p.status = 'active'
    WHERE m.org_id = ? AND m.status = 'active'${memberIds ? ' AND p.id IN (?)' : ''} ORDER BY p.id${suffix}`,
    memberIds ? [orgId, [...memberIds]] : [orgId]))[0];
  // 私人日程只需要本人的岗位快照；只读规则回显仍然不加载岗位。
  const assignments = referencedIds ? [] : (await connection.query(`SELECT a.id, a.membership_id AS membershipId, a.assignment_kind AS nature,
    a.department_id AS departmentId, a.identity_id AS identityCategoryId, a.work_group_id AS workGroupId,
    n.name AS assignmentNatureName, d.name AS departmentName, i.name AS identityCategoryName, w.name AS workGroupName
    FROM membership_assignments a
    JOIN organization_memberships m ON m.id = a.membership_id AND m.org_id = a.org_id AND m.status = 'active'
    JOIN assignment_natures n ON n.id = a.assignment_kind COLLATE utf8mb4_unicode_ci
      AND n.org_id = a.org_id COLLATE utf8mb4_unicode_ci
    JOIN departments d ON d.id = a.department_id AND d.org_id = a.org_id
    JOIN identities i ON i.id = a.identity_id AND i.org_id = a.org_id
    LEFT JOIN work_groups w ON w.id = a.work_group_id AND w.org_id = a.org_id AND w.department_id = a.department_id
    WHERE a.org_id = ? AND a.status = 'active' AND (a.work_group_id IS NULL OR a.work_group_id = '' OR w.id IS NOT NULL)
      AND (${assignmentPredicate('a')})${onlyPersonId ? ' AND m.person_id = ?' : ''}
    ORDER BY a.id${suffix}`, onlyPersonId ? [orgId, onlyPersonId] : [orgId]))[0];
  const byMembership = new Map();
  for (const assignment of assignments) {
    const list = byMembership.get(assignment.membershipId) || [];
    list.push(assignment);
    byMembership.set(assignment.membershipId, list);
  }
  const people = members.map(member => Object.assign({}, member, { assignments: byMembership.get(member.membershipId) || [] }));
  return { natures, natureIds: natures.map(row => row.id), departments, identities, workGroups, fields, people,
    departmentIds: departments.map(row => row.id), identityCategoryIds: identities.map(row => row.id), workGroupIds: workGroups.map(row => row.id) };
}
async function list(connection, orgId, scope) {
  if (scope) return (await connection.query('SELECT r.* FROM hr_contact_directory_rules r WHERE r.org_id = ? AND (' + scope.sql + ') ORDER BY r.created_at, r.id', [orgId, ...scope.params]))[0].map(decode);
  return (await connection.query('SELECT * FROM hr_contact_directory_rules WHERE org_id = ? ORDER BY created_at, id', [orgId]))[0].map(decode);
}
async function configuration(orgId, authorize) {
  return pool.withTransaction(async connection => {
    const authorization = await authorize(connection, { action: 'read', ids: [] });
    const stored = await list(connection, orgId, authorization && authorization.scope);
    const canCreate = !authorization || authorization.can('create', '');
    if (authorization && !stored.length && !authorization.can('read', '') && !canCreate) throw new policy.DirectoryError('forbidden');
    const rules = stored.map(rule => authorization ? { ...rule, canUpdate: authorization.can('update', rule.id), canDelete: authorization.can('delete', rule.id) } : rule);
    const needsCandidates = canCreate || rules.some(rule => rule.canUpdate);
    const references = needsCandidates ? null : new Set(rules.flatMap(policy.referenceIds));
    const data = await catalog(connection, orgId, false, references);
    const people = data.people.filter(person => !references || references.has(person.personId))
      .map(person => ({ personId: person.personId, name: person.name,
      assignments: needsCandidates ? person.assignments.map(assignment => ({ id: assignment.id, nature: assignment.nature, departmentId: assignment.departmentId,
        identityCategoryId: assignment.identityCategoryId, workGroupId: assignment.workGroupId,
        departmentName: assignment.departmentName, identityCategoryName: assignment.identityCategoryName, workGroupName: assignment.workGroupName })) : [] }));
    return { rules, canCreate, people, fields: data.fields,
      natures: data.natures, departments: data.departments, identities: data.identities, workGroups: data.workGroups };
  });
}
async function save(input, orgId, authorize) {
  let rule = policy.normalizeRule(input);
  return pool.withTransaction(async connection => {
    await authorize(connection, { action: rule.id ? 'update' : 'create', ids: [rule.id || ''] });
    if (rule.id) {
      const [previous] = await connection.query('SELECT * FROM hr_contact_directory_rules WHERE id=? AND org_id=?', [rule.id, orgId]);
      if (!previous.length) throw new policy.DirectoryError('conflict');
      rule = policy.normalizeRule(input, decode(previous[0]));
    }
    const references = policy.referenceIds(rule);
    await identity.lockActiveBusinessSubjects(connection, references.map(personId => ({ personId, organizationId: orgId })));
    await lockOrganizationDictionaryWrites(orgId, connection);
    const data = await catalog(connection, orgId, true, new Set(references));
    policy.validateReferences(rule, data);
    if (rule.id) {
      const [result] = await connection.query(`UPDATE hr_contact_directory_rules SET name = ?, audience_json = ?, targets_json = ?,
        field_ids_json = ?, enabled = ?, version = version + 1 WHERE id = ? AND org_id = ? AND version = ?`,
      [rule.name, JSON.stringify(rule.audience), JSON.stringify(rule.targets), JSON.stringify(rule.fieldIds), rule.enabled ? 1 : 0, rule.id, orgId, rule.version]);
      if (result.affectedRows !== 1) throw new policy.DirectoryError('conflict');
    } else {
      rule.id = generateId();
      await connection.query(`INSERT INTO hr_contact_directory_rules (id, org_id, name, audience_json, targets_json, field_ids_json, enabled)
        VALUES (?, ?, ?, ?, ?, ?, ?)`, [rule.id, orgId, rule.name, JSON.stringify(rule.audience), JSON.stringify(rule.targets), JSON.stringify(rule.fieldIds), rule.enabled ? 1 : 0]);
    }
    return decode((await connection.query('SELECT * FROM hr_contact_directory_rules WHERE id = ? AND org_id = ?', [rule.id, orgId]))[0][0]);
  });
}
async function batch(input, orgId, authorize) {
  if (!input || !['enable', 'disable', 'delete'].includes(input.action) || !Array.isArray(input.rules) || !input.rules.length || input.rules.length > 500) throw new policy.DirectoryError('invalidRule');
  const ids = new Set();
  input.rules.forEach(rule => {
    if (!rule || typeof rule.id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(rule.id) || !Number.isSafeInteger(rule.version) || rule.version < 1 || ids.has(rule.id)) throw new policy.DirectoryError('invalidRule');
    ids.add(rule.id);
  });
  return pool.withTransaction(async connection => {
    await authorize(connection, { action: input.action === 'delete' ? 'delete' : 'update', ids: [...ids] });
    await lockOrganizationDictionaryWrites(orgId, connection);
    const rows = (await connection.query(`SELECT * FROM hr_contact_directory_rules WHERE org_id = ? AND id IN (${placeholders(input.rules)}) ORDER BY id FOR UPDATE`, [orgId, ...ids]))[0];
    const versions = new Map(input.rules.map(rule => [rule.id, rule.version]));
    if (rows.length !== ids.size || rows.some(row => row.version !== versions.get(row.id))) throw new policy.DirectoryError('conflict');
    if (input.action === 'enable') {
      const rules = rows.map(row => policy.normalizeRule(decode(row)));
      const data = await catalog(connection, orgId, true, new Set(rules.flatMap(policy.referenceIds)));
      rules.forEach(rule => policy.validateReferences(rule, data));
    }
    if (input.action === 'delete') await connection.query(`DELETE FROM hr_contact_directory_rules WHERE org_id = ? AND id IN (${placeholders(rows)})`, [orgId, ...ids]);
    else await connection.query(`UPDATE hr_contact_directory_rules SET enabled = ?, version = version + 1 WHERE org_id = ? AND id IN (${placeholders(rows)})`, [input.action === 'enable' ? 1 : 0, orgId, ...ids]);
    return { count: rows.length };
  });
}
function contactKey(actor, item, nonce) {
  return nonce + hmac(JSON.stringify(['contact-directory-v1', actor.organizationId, actor.contextId,
    actor.personId, actor.assignmentId || '', nonce, item.person.personId, item.assignment && item.assignment.id]));
}
async function read(actor, options = {}) {
  const detail = options.key !== undefined;
  if (detail && (typeof options.key !== 'string' || !/^[a-f0-9]{96}$/.test(options.key))) throw new policy.DirectoryError('contactUnavailable');
  const nonce = detail ? options.key.slice(0, 32) : crypto.randomBytes(16).toString('hex');
  return pool.withTransaction(async connection => {
    const filterEntries = options.authorizeEntries ? await options.authorizeEntries(connection) : entries => entries;
    const rules = (await list(connection, actor.organizationId)).filter(rule => rule.enabled);
    const empty = () => { if (detail) throw new policy.DirectoryError('contactUnavailable'); return { groups: [] }; };
    if (!rules.length) return empty();
    const data = await catalog(connection, actor.organizationId);
    const viewerPerson = data.people.find(person => person.personId === actor.personId);
    if (!viewerPerson) return empty();
    const viewer = { personId: actor.personId, assignment: viewerPerson.assignments.find(assignment => assignment.id === actor.assignmentId) || null };
    // 当前岗位已失效时，不得悄悄改用其他岗位匹配。
    if (actor.assignmentId && !viewer.assignment) return empty();
    let visible = policy.grants(rules, data.people, viewer, data);
    visible = filterEntries(visible);
    if (options.references) {
      const targets = new Map();
      const needsReference = options.references.some(ref => ref.kind === 'reference');
      for (const item of visible) {
        const personKey = 'person:' + item.person.personId;
        const keys = ['hr:' + item.person.hrId, personKey];
        if (needsReference && !targets.has(personKey)) keys.push('reference:' + personReference(actor.organizationId, item.person.personId));
        if (item.assignment) keys.push('assignment:' + item.assignment.id);
        for (const key of keys) if (!targets.has(key)) targets.set(key, item);
      }
      // 历史岗位只用于识别同一个人；跳转目标仍必须是当前获授权的岗位。
      const historicalIds = [...new Set(options.references.filter(ref => ref.kind === 'assignment' && !targets.has('assignment:' + ref.id)).map(ref => ref.id))];
      if (historicalIds.length) {
        const rows = (await connection.query(`SELECT a.id, m.person_id AS personId FROM membership_assignments a
          JOIN organization_memberships m ON m.id = a.membership_id AND m.org_id = a.org_id
          WHERE a.org_id = ? AND a.id IN (${placeholders(historicalIds)})`, [actor.organizationId, ...historicalIds]))[0];
        for (const row of rows) {
          const target = targets.get('person:' + row.personId);
          if (target) targets.set('assignment:' + row.id, target);
        }
      }
      // 同一可见岗位可能由多种引用命中，只为本次实际返回的岗位生成跳转键。
      const contacts = new Map();
      return { links: options.references.map(({ kind, id }) => {
        const ref = kind + ':' + id;
        const item = targets.get(ref);
        if (!item) return { ref, target: null };
        if (!contacts.has(item)) contacts.set(item, { kind: 'contact', key: contactKey(actor, item, nonce) });
        return { ref, target: contacts.get(item) };
      }) };
    }
    let relatedPositions = [];
    if (detail) {
      const selected = visible.find(item => contactKey(actor, item, nonce) === options.key);
      if (!selected) throw new policy.DirectoryError('contactUnavailable');
      const tupleOf = item => JSON.stringify([item.assignment && item.assignment.nature, item.assignment && item.assignment.departmentId, item.assignment && item.assignment.identityCategoryId, item.assignment && item.assignment.workGroupId]);
      const relatedTuples = new Set([tupleOf(selected)]);
      relatedPositions = visible.filter(item => {
        if (item.person.personId !== selected.person.personId || relatedTuples.has(tupleOf(item))) return false;
        relatedTuples.add(tupleOf(item));
        return true;
      }).map(item => ({
        key: contactKey(actor, item, nonce), hasAssignment: Boolean(item.assignment),
        departmentName: item.assignment ? item.assignment.departmentName : '',
        identityCategoryName: item.assignment ? item.assignment.identityCategoryName : '',
        workGroupName: item.assignment ? item.assignment.workGroupName || '' : '',
        label: item.assignment ? [item.assignment.departmentName, item.assignment.identityCategoryName, item.assignment.workGroupName].filter(Boolean).join(' · ') : copy.noPosition
      }));
      visible = [selected];
    }
    if (!visible.length) return { groups: [] };
    const hrIds = Array.from(new Set(visible.map(item => item.person.hrId)));
    const fieldIds = options.summaryOnly === true && !detail ? [] : Array.from(new Set(visible.flatMap(item => item.fieldIds)));
    const values = fieldIds.length ? (await connection.query(`SELECT r.hr_id AS hrId, v.field_id AS fieldId, v.field_value AS value
      FROM hr_profile_records r JOIN hr_profile_record_values v ON v.record_id = r.id AND v.org_id = r.org_id
      WHERE r.org_id = ? AND v.is_pending = 0 AND r.hr_id IN (${placeholders(hrIds)}) AND v.field_id IN (${placeholders(fieldIds)})`,
    [actor.organizationId, ...hrIds, ...fieldIds]))[0] : [];
    const byValue = new Map(values.map(row => [JSON.stringify([row.hrId, row.fieldId]), row.value]));
    const fieldById = new Map(data.fields.map(field => [field.id, field]));
    const groups = new Map();
    const relations = new Map();
    const seen = new Set();
    for (const item of visible) {
      const assignment = item.assignment;
      const tuple = JSON.stringify([item.person.personId, assignment && assignment.nature, assignment && assignment.departmentId, assignment && assignment.identityCategoryId, assignment && assignment.workGroupId]);
      if (seen.has(tuple)) continue;
      seen.add(tuple);
      const department = assignment ? assignment.departmentName : copy.noPosition;
      const groupKey = assignment ? assignment.departmentId : '';
      const group = groups.get(groupKey) || { key: generateId(), name: department, hasAssignment: Boolean(assignment), items: [] };
      const card = { key: detail ? options.key : contactKey(actor, item, nonce), name: item.person.name, departmentName: department, hasAssignment: Boolean(assignment),
        assignmentNature: assignment ? assignment.nature || '' : '', assignmentNatureName: assignment ? assignment.assignmentNatureName || '' : '',
        departmentId: assignment ? assignment.departmentId || '' : '', identityCategoryId: assignment ? assignment.identityCategoryId || '' : '',
        identityCategoryName: assignment ? assignment.identityCategoryName : '', workGroupName: assignment ? assignment.workGroupName || '' : '',
        workGroupId: assignment ? assignment.workGroupId || '' : '',
        fields: (options.summaryOnly === true && !detail ? [] : item.fieldIds).map(id => ({ label: fieldById.get(id).label, type: fieldById.get(id).type,
          value: String(byValue.get(JSON.stringify([item.person.hrId, id])) || '') })), relatedKeys: [] };
      group.items.push(card);
      groups.set(groupKey, group);
      const related = relations.get(item.person.personId) || [];
      related.push(card);
      relations.set(item.person.personId, related);
    }
    relations.forEach(cards => cards.forEach(card => { card.relatedKeys = cards.filter(other => other !== card).map(other => other.key); }));
    if (detail) return { contact: Object.assign(Array.from(groups.values())[0].items[0], { relatedPositions }) };
    return { groups: Array.from(groups.values()) };
  });
}
async function personReferences(connection, personId, orgId, lock = false) {
  const exists = (await connection.query('SELECT 1 FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = ?', ['hr_contact_directory_rules']))[0];
  if (!exists.length) return [];
  const rows = (await connection.query(`SELECT * FROM hr_contact_directory_rules WHERE (? = '' OR org_id = ?)
    AND (JSON_CONTAINS(JSON_EXTRACT(audience_json, '$[*].personIds[*]'), JSON_QUOTE(?))
      OR JSON_CONTAINS(JSON_EXTRACT(targets_json, '$[*].personIds[*]'), JSON_QUOTE(?)))${lock ? ' FOR UPDATE' : ''}`, [orgId, orgId, personId, personId]))[0];
  return rows;
}
async function deletionImpact(connection, personId, orgId, lock) {
  return (await personReferences(connection, personId, orgId, lock)).map(row => ({ type: 'directory_rule', id: row.id, name: row.name,
    reference: 'specified_person', wouldDisable: !policy.removePerson(decode(row), personId).enabled }));
}
async function cleanupPerson(connection, personId, orgId) {
  const rows = await personReferences(connection, personId, orgId, true);
  for (const row of rows) {
    const cleaned = policy.removePerson(decode(row), personId);
    await connection.query(`UPDATE hr_contact_directory_rules SET audience_json = ?, targets_json = ?, enabled = ?, version = version + 1
      WHERE id = ? AND org_id = ?`, [JSON.stringify(cleaned.audience), JSON.stringify(cleaned.targets), cleaned.enabled ? 1 : 0, row.id, row.org_id]);
  }
  return rows.length;
}
async function resolveLinks(actor, references, authorize, authorizeEntries) {
  if (!Array.isArray(references) || references.length > 100 || references.some(ref => !ref || !['hr', 'assignment', 'person', 'reference'].includes(ref.kind) || typeof ref.id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(ref.id))) throw new policy.DirectoryError('invalidRule');
  if (actor.role !== 'admin') {
    const result = await read(actor, { references, summaryOnly: true, authorizeEntries });
    return { links: result.links || [] };
  }
  return pool.withTransaction(async connection => {
    await authorize(connection);
    const rows = (await connection.query(`SELECT m.legacy_hr_id AS hrId, m.person_id AS personId, a.id AS assignmentId
      FROM organization_memberships m LEFT JOIN membership_assignments a ON a.membership_id = m.id AND a.org_id = m.org_id
      WHERE m.org_id = ?`, [actor.organizationId]))[0];
    const targets = new Map();
    const needsReference = references.some(ref => ref.kind === 'reference');
    for (const row of rows) {
      if (!row.hrId) continue;
      const target = { kind: 'hr', hrId: row.hrId };
      targets.set('hr:' + row.hrId, target);
      targets.set('person:' + row.personId, target);
      targets.set('assignment:' + row.assignmentId, target);
      if (needsReference) targets.set('reference:' + personReference(actor.organizationId, row.personId), target);
    }
    return { links: references.map(ref => ({ ref: ref.kind + ':' + ref.id, target: targets.get(ref.kind + ':' + ref.id) || null })) };
  });
}
module.exports = { catalog, configuration, save, batch, read, resolveLinks, cleanupPerson, deletionImpact };
