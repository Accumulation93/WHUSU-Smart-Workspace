'use strict';

const crypto = require('crypto');
const pool = require('../../config/db');
const operationContext = require('../../utils/operationContext');
const { normalizePolicy, normalizeSubjects } = require('../services/authorizationPolicy');
const { CATALOG } = require('../services/authorizationCatalog');
const candidates = require('./authorizationCandidates');
const { describeRuleImpact, describeDelegationImpact } = require('../services/authorizationImpact');
const grants = require('./authorizationGrantSources');
const roleBackfill = require('./authorizationRoleBackfill');
const relationshipRole = require('./authorizationRelationshipRole');
const legacyVerification = require('./authorizationLegacyVerification');
const allocationCompatibility = require('./authorizationAllocationCompatibility');
const policyStorage = require('./authorizationPolicyStorage');
const parse = value => typeof value === 'string' ? JSON.parse(value) : value;

function fail(code) { throw Object.assign(new Error(code), { code }); }
function name(value) {
  if (typeof value !== 'string' || !value.trim() || Array.from(value.trim()).length > 80) fail('invalid_authorization_name');
  return value.trim();
}
function revision(value) {
  if (!Number.isSafeInteger(value) || value < 1) fail('authorization_conflict');
  return value;
}
function decode(row) {
  return { id: row.id, name: row.name, version: Number(row.version), schemeId: row.scheme_id,
    sourceKind: row.source_kind, sourceRef: row.source_ref, policy: parse(row.allocation_policy_json || row.policy_json) };
}
function checkGuard(guard) {
  if (!guard || typeof guard.authorize !== 'function' || typeof guard.validateChange !== 'function'
    || typeof guard.validateReferences !== 'function') fail('authorization_guard_required');
}

async function lockOrganization(connection, orgId) {
  const [orgs] = await connection.query('SELECT id FROM organizations WHERE id = ? FOR SHARE', [orgId]);
  if (!orgs.length) fail('authorization_organization_missing');
  await connection.query('INSERT IGNORE INTO authorization_organizations (org_id) VALUES (?)', [orgId]);
  const [rows] = await connection.query('SELECT * FROM authorization_organizations WHERE org_id = ? FOR UPDATE', [orgId]);
  return rows[0];
}

async function read(connection, orgId, lock = false, unified = false, includeInactiveSources = false) {
  const suffix = lock ? ' FOR SHARE' : '';
  const [state] = await connection.query('SELECT mode, revision FROM authorization_organizations WHERE org_id = ?' + suffix, [orgId]);
  const [rules] = await connection.query('SELECT * FROM authorization_rules WHERE org_id = ? ORDER BY created_at, id' + suffix, [orgId]);
  const result = { mode: state[0] ? state[0].mode : 'shadow', revision: state[0] ? Number(state[0].revision) : 0,
    rules: rules.map(decode), disabledBasic: new Set() };
  if (result.mode === 'enforced') result.rules = await legacyVerification.project(connection, orgId, rules, result.rules, lock);
  if (unified) {
    const runtime = await grants.readGrantSources(connection, orgId, await listDelegations(connection, orgId, lock), lock, result.rules);
    const effective = runtime.filterRules(result.rules);
    if (includeInactiveSources) {
      const effectiveIds = new Set(effective.map(rule => rule.id));
      result.persistedRules = result.rules.map(rule => ({ ...rule, sourceActive: effectiveIds.has(rule.id) }));
      result.grantRuntime = runtime;
    }
    result.rules = effective;
    result.relationshipRole = await relationshipRole.read(connection, orgId, lock);
  }
  return result;
}

async function setBasicCapability(input, orgId, guard) {
  checkGuard(guard);
  fail('authorization_upgrade_required');
}

// 业务规则和版本由专表保存，变更记录只关联经办人、动作和目标。
async function recordChange(connection, actor, orgId, action, targetId) {
  if (!actor || !actor.contextId || actor.organizationId !== orgId) fail('authorization_actor_missing');
  await connection.query(`INSERT INTO authorization_changes
    (id, org_id, actor_context_id, action, target_id)
    VALUES (?, ?, ?, ?, ?)`, [crypto.randomUUID(), orgId, actor.contextId, action, targetId]);
  if (!operationContext.currentAudit()) return;
  let entity;
  if (action === 'scheme_draft') entity = 'authorization_scheme';
  else if (['delegation_create', 'delegation_update', 'delegation_delete'].includes(action)) entity = 'authorization_delegation';
  else if (['rule_create', 'rule_update', 'rule_delete', 'scheme_rule_update'].includes(action)) entity = 'authorization_rule';
  else return;
  operationContext.recordChange({ entity, id: targetId, action }, connection);
}

async function publishedCapabilities(connection, orgId, schemeId) {
  const [rows] = await connection.query(`SELECT v.capabilities_json FROM authorization_schemes s
    JOIN authorization_scheme_versions v ON v.org_id = s.org_id AND v.scheme_id = s.id AND v.version = s.published_version
    WHERE s.org_id = ? AND s.id = ? AND ${roleBackfill.activeRole('s')} FOR SHARE`, [orgId, schemeId]);
  if (!rows.length) fail('authorization_scheme_unpublished');
  const capabilities = parse(rows[0].capabilities_json).filter(key => !CATALOG.get(key)?.businessOnly);
  if (!capabilities.length) fail('authorization_scheme_unpublished');
  return capabilities;
}

async function listDelegations(connection, orgId, lock = false) {
  const [rows] = await connection.query('SELECT * FROM authorization_delegations WHERE org_id = ? ORDER BY id'
    + (lock ? ' FOR SHARE' : ''), [orgId]);
  return rows.map(decodeDelegation);
}

function decodeDelegation(row) {
  return { id: row.id, organizationId: row.org_id, name: row.name, version: Number(row.version),
    enabled: Boolean(row.enabled), subjects: parse(row.subjects_json), envelope: parse(row.envelope_json) };
}

async function listSchemes(connection, orgId) {
  const relationship = await relationshipRole.read(connection, orgId);
  const [retired] = await connection.query(`SELECT target_id FROM authorization_changes WHERE org_id=?
    AND action='business_role_retire' AND JSON_EXTRACT(after_json,'$.retired')=CAST('true' AS JSON)`, [orgId]);
  const retiredIds = new Set(retired.map(row => row.target_id));
  const [rows] = await connection.query(`SELECT s.*, v.capabilities_json AS published_capabilities_json
    FROM authorization_schemes s LEFT JOIN authorization_scheme_versions v
      ON v.org_id = s.org_id AND v.scheme_id = s.id AND v.version = s.published_version
    WHERE s.org_id = ? AND ${roleBackfill.activeRole('s')} ORDER BY s.name, s.id`, [orgId]);
  return rows.filter(row => row.id !== relationship?.schemeId).map(row => {
    const draft = parse(row.draft_capabilities_json);
    const published = row.published_capabilities_json == null ? [] : parse(row.published_capabilities_json);
    return { id: row.id, name: row.name, version: Number(row.version), publishedVersion: Number(row.published_version),
      capabilities: draft.filter(key => !CATALOG.get(key)?.businessOnly),
      publishedCapabilities: published.filter(key => !CATALOG.get(key)?.businessOnly),
      hasRetiredCapabilities: draft.some(key => CATALOG.get(key)?.businessOnly),
      hiddenRetiredRole: retiredIds.has(row.id) || (draft.length + published.length > 0
        && draft.concat(published).every(key => CATALOG.get(key)?.businessOnly)) };
  }).filter(role => role.capabilities.length || role.publishedCapabilities.length || !role.hiddenRetiredRole)
    .map(({ hiddenRetiredRole: _hidden, ...role }) => role);
}

async function prepareRuleChange(connection, input, orgId, guard) {
  const ruleName = name(input.name);
  const id = input.id || crypto.randomUUID();
  const normalized = normalizePolicy(Object.assign({}, input.policy, { id, organizationId: orgId }), CATALOG);
  const actor = await guard.authorize(connection);
  if (!actor || actor.organizationId !== orgId || !actor.contextId) fail('authorization_actor_missing');
  const state = await lockOrganization(connection, orgId);
  if (Number(state.revision) !== revision(input.expectedRevision)) fail('authorization_conflict');
  const [rows] = await connection.query('SELECT * FROM authorization_rules WHERE id = ? AND org_id = ? FOR UPDATE', [id, orgId]);
  if (input.id && (!rows[0] || Number(rows[0].version) !== revision(input.version))) fail('authorization_conflict');
  const stored = rows.map(decode);
  const [before = null] = state.mode === 'enforced' ? await legacyVerification.project(connection, orgId, rows, stored, true) : stored;
  if (state.mode === 'enforced' && input.bindingModel === 'role' && !input.schemeId) fail('authorization_role_required');
  if (input.schemeId) {
    const relationship = await relationshipRole.read(connection, orgId, true);
    if (relationship?.schemeId === input.schemeId) fail('authorization_forbidden');
    normalized.capabilities = await publishedCapabilities(connection, orgId, input.schemeId);
  }
  const policy = normalizePolicy(normalized, CATALOG);
  if (policy.capabilities.some(key => CATALOG.get(key)?.businessOnly)) fail('authorization_forbidden');
  if (input.assignmentMode !== undefined && !['snapshot', 'dynamic'].includes(input.assignmentMode)) fail('invalid_authorization_selection');
  if (input.assignmentMode === 'snapshot' && !policy.subjects.every(subject => subject.kind === 'assignments')) fail('invalid_authorization_selection');
  if (input.assignmentMode === 'dynamic' && !policy.subjects.every(subject => subject.kind === 'assignmentScope')) fail('invalid_authorization_selection');
  await guard.validateReferences(connection, policy);
  const source = await guard.validateChange(connection, before && before.policy, policy);
  const generatedRole = !input.schemeId && state.mode === 'enforced'
    ? await roleBackfill.selectRole(connection, orgId, { id, policy }, before?.schemeId) : null;
  const schemeId = input.schemeId || generatedRole?.id || null;
  const after = { id, name: ruleName, policy, schemeId, version: before ? before.version + 1 : 1 };
  return { actor, state, before, after, source, generatedRole };
}

async function snapshotToken(connection, input, orgId, change) {
  if (input.assignmentMode !== 'snapshot') return undefined;
  const assignments = [...new Set(change.after.policy.subjects.flatMap(subject => subject.ids))].sort();
  const directory = await candidates.read(connection, orgId, { role: 'user', assignmentIds: assignments });
  if (directory.assignments.length !== assignments.length) fail('authorization_stale_reference');
  const records = directory.assignments
    .map(item => [item.assignmentId, item.personId, item.natureId, item.departmentId, item.identityCategoryId, item.workGroupId])
    .sort((left, right) => left[0].localeCompare(right[0]));
  const { id, ...policy } = change.after.policy;
  const digest = [change.actor.contextId, orgId, Number(change.state.revision), change.before?.id, change.after.name,
    input.schemeId || null, change.after.version, policy, records];
  return crypto.createHash('sha256').update(JSON.stringify(digest)).digest('hex');
}

async function previewRule(input, orgId, guard) {
  checkGuard(guard);
  return pool.withTransaction(async connection => {
    const change = await prepareRuleChange(connection, input, orgId, guard);
    const directory = await candidates.read(connection, orgId, { unified: change.actor.unifiedAuthorization === true });
    return { revision: Number(change.state.revision), rule: change.after,
      previewToken: await snapshotToken(connection, input, orgId, change),
      impact: describeRuleImpact(change.before && change.before.policy, change.after.policy, directory, orgId) };
  });
}

async function retireLegacyVerificationLink(connection, orgId, rule) {
  if (rule?.sourceKind !== 'legacy_verification') return;
  // 防止回退版本在规则被撤销或改变后，再通过旧名单放行。
  await connection.query(`DELETE permission FROM audit_verification_permissions AS permission
    JOIN authorization_rules AS rule_row ON rule_row.org_id = permission.org_id AND rule_row.source_ref = permission.id
    WHERE rule_row.org_id = ? AND rule_row.id = ? AND rule_row.source_kind = 'legacy_verification'`, [orgId, rule.id]);
}

async function saveRule(input, orgId, guard) {
  checkGuard(guard);
  return pool.withTransaction(async connection => {
    const change = await prepareRuleChange(connection, input, orgId, guard);
    const { actor, before, after, source, generatedRole } = change;
    if (input.assignmentMode === 'snapshot'
      && input.previewToken !== await snapshotToken(connection, input, orgId, change)) fail('authorization_stale_reference');
    const { id, name: ruleName, policy, schemeId } = after;
    const encoded = policyStorage.encode(policy);
    const usesAllocationColumn = policyStorage.extended(policy) || before && policyStorage.extended(before.policy);
    if (generatedRole) await roleBackfill.bind(connection, orgId, after, actor.contextId, generatedRole);
    if (before) {
      await retireLegacyVerificationLink(connection, orgId, before);
      const manualBinding = before.sourceKind === 'legacy_verification' ? ", source_kind = 'manual', source_ref = NULL" : '';
      await connection.query(`UPDATE authorization_rules SET name = ?, policy_json = ?, scheme_id = ?, version = version + 1${manualBinding}
        ${usesAllocationColumn ? ', allocation_policy_json = ?' : ''}
        WHERE org_id = ? AND id = ? AND version = ?`, [ruleName, encoded.legacy, schemeId,
        ...(usesAllocationColumn ? [encoded.allocation] : []), orgId, id, before.version]);
    } else {
      await connection.query(`INSERT INTO authorization_rules (id, org_id, name, policy_json, scheme_id${usesAllocationColumn ? ', allocation_policy_json' : ''})
        VALUES (?, ?, ?, ?, ?${usesAllocationColumn ? ', ?' : ''})`, [id, orgId, ruleName, encoded.legacy, schemeId,
        ...(usesAllocationColumn ? [encoded.allocation] : [])]);
    }
    await grants.persistSource(connection, orgId, 'rule', id, source);
    if (before) await allocationCompatibility.sync(connection, orgId, before, policy, ruleName);
    await recordChange(connection, actor, orgId, before ? 'rule_update' : 'rule_create', id);
    return after;
  });
}

async function prepareRuleDeletion(connection, input, orgId, guard) {
  if (!Array.isArray(input.rules) || !input.rules.length || input.rules.length > 500
    || input.rules.some(item => !item || typeof item !== 'object' || typeof item.id !== 'string')
    || new Set(input.rules.map(item => item.id)).size !== input.rules.length) fail('invalid_authorization_selection');
    const actor = await guard.authorize(connection);
    if (!actor || actor.organizationId !== orgId || !actor.contextId) fail('authorization_actor_missing');
    const state = await lockOrganization(connection, orgId);
    if (Number(state.revision) !== revision(input.expectedRevision)) fail('authorization_conflict');
    const [rows] = await connection.query('SELECT * FROM authorization_rules WHERE org_id = ? AND id IN (?) ORDER BY id FOR UPDATE',
      [orgId, input.rules.map(item => item.id)]);
    const byId = new Map(rows.map(row => [row.id, row]));
    const requested = input.rules.map(item => {
      const row = byId.get(item.id);
      if (!row || Number(row.version) !== revision(item.version)) fail('authorization_conflict');
      return row;
    });
    const stored = requested.map(decode);
    const selected = state.mode === 'enforced' ? await legacyVerification.project(connection, orgId, requested, stored, true) : stored;
    for (const before of selected) {
      // 删除禁止也是扩大权限；必须检查旧规则是否仍在委托范围，不能只验证新值。
      await guard.validateChange(connection, before.policy, null);
    }
    return { actor, state, selected };
}

async function previewRuleDeletion(input, orgId, guard) {
  checkGuard(guard);
  return pool.withTransaction(async connection => {
    const { actor, state, selected } = await prepareRuleDeletion(connection, input, orgId, guard);
    const directory = await candidates.read(connection, orgId, { unified: actor.unifiedAuthorization === true });
    const rules = selected.map(rule => ({ id: rule.id, name: rule.name,
      impact: describeRuleImpact(rule.policy, null, directory, orgId) }));
    const roles = new Map();
    for (const rule of rules) {
      for (const role of rule.impact.roles) roles.set(role.role + ':' + role.subjectId, role.personId);
    }
    return { revision: Number(state.revision), rules, roleCount: roles.size, peopleCount: new Set(roles.values()).size };
  });
}

async function deleteRules(input, orgId, guard) {
  checkGuard(guard);
  return pool.withTransaction(async connection => {
    const { actor, selected } = await prepareRuleDeletion(connection, input, orgId, guard);
    for (const before of selected) {
      await retireLegacyVerificationLink(connection, orgId, before);
      await allocationCompatibility.remove(connection, orgId, before);
      await connection.query('DELETE FROM authorization_rules WHERE org_id = ? AND id = ?', [orgId, before.id]);
      await recordChange(connection, actor, orgId, 'rule_delete', before.id);
    }
    return { count: selected.length };
  });
}

function normalizeCapabilities(input, allowEmpty = false) {
  if (!Array.isArray(input) || (!allowEmpty && !input.length) || input.length > CATALOG.size
    || input.some(key => typeof key !== 'string' || !CATALOG.has(key) || CATALOG.get(key).businessOnly)) fail('invalid_authorization_capabilities');
  return [...new Set(input)].sort();
}

async function saveScheme(input, orgId, guard, transactionConnection = null) {
  checkGuard(guard);
  const schemeName = name(input.name);
  const write = async connection => {
    const actor = await guard.authorize(connection);
    if (!actor || actor.organizationId !== orgId || !actor.contextId) fail('authorization_actor_missing');
    await lockOrganization(connection, orgId);
    const id = input.id || crypto.randomUUID();
    const [rows] = await connection.query(`SELECT s.* FROM authorization_schemes s
      WHERE s.org_id = ? AND s.id = ? AND ${roleBackfill.activeRole('s')} FOR UPDATE`, [orgId, id]);
    const before = rows[0] || null;
    if (input.id && (!before || Number(before.version) !== revision(input.version))) fail('authorization_conflict');
    const relationship = before ? await relationshipRole.read(connection, orgId, true) : null;
    const isRelationshipRole = relationship?.schemeId === id;
    if (isRelationshipRole) fail('authorization_forbidden');
    const capabilities = normalizeCapabilities(input.capabilities, true);
    await guard.validateChange(connection, before, { kind: 'scheme', capabilities });
    if (await roleBackfill.roleNameExists(connection, orgId, schemeName, id)) fail('authorization_duplicate_scheme_name');
    if (before) {
      await connection.query('UPDATE authorization_schemes SET name = ?, draft_capabilities_json = ?, version = version + 1 WHERE org_id = ? AND id = ?',
        [schemeName, JSON.stringify(capabilities), orgId, id]);
    } else {
      await connection.query('INSERT INTO authorization_schemes (id, org_id, name, draft_capabilities_json) VALUES (?, ?, ?, ?)',
        [id, orgId, schemeName, JSON.stringify(capabilities)]);
    }
    const after = { id, name: schemeName, capabilities, version: before ? Number(before.version) + 1 : 1,
      publishedVersion: before ? Number(before.published_version) : 0 };
    await recordChange(connection, actor, orgId, 'scheme_draft', id);
    return after;
  };
  return transactionConnection ? write(transactionConnection) : pool.withTransaction(write);
}

async function prepareSchemePublication(connection, input, orgId, guard) {
    const actor = await guard.authorize(connection);
    if (!actor || actor.organizationId !== orgId || !actor.contextId) fail('authorization_actor_missing');
    const state = await lockOrganization(connection, orgId);
    if (Number(state.revision) !== revision(input.expectedRevision)) fail('authorization_conflict');
    const [rows] = await connection.query(`SELECT s.* FROM authorization_schemes s
      WHERE s.org_id = ? AND s.id = ? AND ${roleBackfill.activeRole('s')} FOR UPDATE`, [orgId, input.id]);
    const scheme = rows[0];
    if (!scheme || Number(scheme.version) !== revision(input.version)) fail('authorization_conflict');
    let capabilities = parse(scheme.draft_capabilities_json);
    if (input.restoreVersion != null) {
      const [versions] = await connection.query('SELECT capabilities_json FROM authorization_scheme_versions WHERE org_id = ? AND scheme_id = ? AND version = ?',
        [orgId, input.id, revision(input.restoreVersion)]);
      if (!versions.length) fail('authorization_conflict');
      capabilities = parse(versions[0].capabilities_json);
    }
    const relationship = await relationshipRole.read(connection, orgId, true);
    const isRelationshipRole = relationship?.schemeId === scheme.id;
    if (isRelationshipRole) fail('authorization_forbidden');
    capabilities = normalizeCapabilities(capabilities, true);
    await guard.validateChange(connection, scheme, { kind: 'scheme', capabilities });
    const [linked] = await connection.query('SELECT * FROM authorization_rules WHERE org_id = ? AND scheme_id = ? ORDER BY id FOR UPDATE', [orgId, input.id]);
    const stored = linked.map(decode);
    const currentlyEffective = state.mode === 'enforced' ? await legacyVerification.project(connection, orgId, linked, stored, true) : stored;
    const next = [];
    for (let index = 0; index < stored.length; index++) {
      const before = currentlyEffective[index];
      const policy = normalizePolicy(Object.assign({}, before.policy, { capabilities }), CATALOG);
      const usesHistoricalSubjects = before !== stored[index];
      await guard.validateReferences(connection, usesHistoricalSubjects ? { ...policy, subjects: [] } : policy);
      await guard.validateChange(connection, before.policy, policy);
      next.push({ before, policy, storedPolicy: { ...stored[index].policy, capabilities: policy.capabilities } });
    }
    return { actor, state, scheme, capabilities, next, relationship: isRelationshipRole ? relationship : null };
}

async function previewScheme(input, orgId, guard) {
  checkGuard(guard);
  return pool.withTransaction(async connection => {
    const { state, scheme, capabilities, next, relationship } = await prepareSchemePublication(connection, input, orgId, guard);
    const directory = await candidates.read(connection, orgId);
    const roles = new Map();
    const rules = next.map(item => {
      const impact = describeRuleImpact(item.before.policy, item.policy, directory, orgId);
      for (const role of impact.roles) {
        const key = role.role + ':' + role.subjectId;
        if (!roles.has(key)) {
          const { before, after, ...identity } = role;
          roles.set(key, Object.assign(identity, { ruleIds: [] }));
        }
        roles.get(key).ruleIds.push(item.before.id);
      }
      return { id: item.before.id, name: item.before.name, before: item.before.policy,
        after: item.policy, peopleCount: impact.peopleCount, roleCount: impact.roleCount };
    });
    return { revision: Number(state.revision), schemeId: scheme.id, capabilities,
      relationshipRoleAssignment: relationship ? {
        ...relationshipRole.assignment(relationship, orgId), beforeCapabilities: relationship.capabilities, afterCapabilities: capabilities
      } : null,
      rules, roles: [...roles.values()], roleCount: roles.size,
      peopleCount: new Set([...roles.values()].map(item => item.personId)).size };
  });
}

async function schemeVersions(input, orgId, guard) {
  checkGuard(guard);
  return pool.withTransaction(async connection => {
    const actor = await guard.authorize(connection);
    if (!actor || actor.organizationId !== orgId || !actor.contextId) fail('authorization_actor_missing');
    const [schemes] = await connection.query('SELECT * FROM authorization_schemes WHERE org_id = ? AND id = ?', [orgId, input.id]);
    if (!schemes[0]) fail('authorization_conflict');
    const scheme = schemes[0];
    await guard.validateChange(connection, scheme, { kind: 'scheme', capabilities: parse(scheme.draft_capabilities_json) }, true);
    const [rows] = await connection.query(`SELECT version, capabilities_json, created_at AS published_at FROM authorization_scheme_versions
      WHERE org_id = ? AND scheme_id = ? ORDER BY version DESC`, [orgId, input.id]);
    const versions = [];
    for (const row of rows) {
      const capabilities = parse(row.capabilities_json);
      // 委托范围收窄后，历史方案也不得成为读取越界配置的入口。
      try { await guard.validateChange(connection, { draft_capabilities_json: row.capabilities_json }, { kind: 'scheme', capabilities }, true); }
      catch (error) { if (error.code === 'authorization_forbidden') continue; throw error; }
      versions.push({ version: Number(row.version), capabilities,
        blockedCapabilityKeys: actor.unifiedAuthorization === true
          ? capabilities.filter(key => CATALOG.get(key)?.classification === 'special') : [],
        publishedAt: row.published_at instanceof Date ? row.published_at.toISOString() : row.published_at });
    }
    return { id: scheme.id, publishedVersion: Number(scheme.published_version), versions };
  });
}

async function writePublishedScheme(connection, orgId, actor, scheme, capabilities, draft = capabilities) {
  const version = Number(scheme.published_version) + 1;
  await connection.query(`INSERT INTO authorization_scheme_versions
    (id, org_id, scheme_id, version, capabilities_json, actor_context_id) VALUES (?, ?, ?, ?, ?, ?)`,
  [crypto.randomUUID(), orgId, scheme.id, version, JSON.stringify(capabilities), actor.contextId]);
  await connection.query(`UPDATE authorization_schemes SET published_version = ?, draft_capabilities_json = ?, version = version + 1
    WHERE org_id = ? AND id = ?`, [version, JSON.stringify(draft), orgId, scheme.id]);
  return version;
}

async function publishScheme(input, orgId, guard) {
  checkGuard(guard);
  return pool.withTransaction(async connection => {
    const { actor, scheme, capabilities, next, relationship } = await prepareSchemePublication(connection, input, orgId, guard);
    // 全部引用通过后才更新，任一失败整批回滚，发布历史只追加。
    const version = await writePublishedScheme(connection, orgId, actor, scheme, capabilities);
    // 大批量联动规则可能超出单次操作的明细上限，先记录发布动作和方案编号。
    const action = input.restoreVersion == null ? 'scheme_publish' : 'scheme_restore';
    if (operationContext.currentAudit()) operationContext.recordChange({
      entity: 'authorization_scheme', id: scheme.id, action
    }, connection);
    if (relationship) await relationshipRole.syncExclusions(connection, orgId, relationship.enabled ? capabilities : []);
    for (const item of next) {
      const encoded = policyStorage.encode(item.storedPolicy);
      const usesAllocationColumn = policyStorage.extended(item.storedPolicy) || policyStorage.extended(item.before.policy);
      await connection.query(`UPDATE authorization_rules SET policy_json = ?, version = version + 1
        ${usesAllocationColumn ? ', allocation_policy_json = ?' : ''} WHERE org_id = ? AND id = ?`,
      [encoded.legacy, ...(usesAllocationColumn ? [encoded.allocation] : []), orgId, item.before.id]);
      await allocationCompatibility.sync(connection, orgId, item.before, item.storedPolicy);
      await recordChange(connection, actor, orgId, 'scheme_rule_update', item.before.id);
    }
    await recordChange(connection, actor, orgId, action, scheme.id);
    return { id: scheme.id, version: Number(scheme.version) + 1, publishedVersion: version, affectedRules: next.length };
  });
}

async function prepareDelegationChange(connection, input, orgId, guard) {
  const delegationName = name(input.name);
  const id = input.id || crypto.randomUUID();
  const envelope = normalizePolicy(Object.assign({}, input.envelope, { id, organizationId: orgId }), CATALOG);
  if (envelope.effect !== 'allow' || typeof input.enabled !== 'boolean'
    || envelope.capabilities.some(key => CATALOG.get(key).delegation)) fail('invalid_authorization_delegation');
  const audience = { organizationId: orgId, subjects: normalizeSubjects(input.subjects),
    capabilities: [], scopes: [], fields: null };
  const actor = await guard.authorize(connection);
  if (!actor || actor.organizationId !== orgId || !actor.contextId || (!actor.isSuper && actor.unifiedAuthorization !== true)) fail('authorization_forbidden');
  if (actor.unifiedAuthorization !== true && audience.subjects.some(subject => subject.kind !== 'adminGrants')
    && envelope.capabilities.some(key => CATALOG.get(key).governance)) fail('invalid_authorization_delegation');
  if (input.allowRedelegation !== undefined && (typeof input.allowRedelegation !== 'boolean' || actor.unifiedAuthorization !== true)) {
    fail('invalid_authorization_delegation');
  }
  const state = await lockOrganization(connection, orgId);
  if (Number(state.revision) !== revision(input.expectedRevision)) fail('authorization_conflict');
  const [rows] = await connection.query('SELECT * FROM authorization_delegations WHERE org_id = ? AND id = ? FOR UPDATE', [orgId, id]);
  const before = rows[0] ? decodeDelegation(rows[0]) : null;
  if (input.id && (!before || before.version !== revision(input.version))) fail('authorization_conflict');
  if (envelope.capabilities.some(key => CATALOG.get(key).systemControlled
    && !(before && before.envelope.capabilities.includes(key)))) fail('invalid_authorization_delegation');
  if (envelope.subjects.some(subject => subject.kind === 'adminGrants')
    && envelope.scopes.some(scope => Object.values(scope.dimensions || {}).includes('same'))) fail('invalid_authorization_delegation');
  await guard.validateReferences(connection, audience);
  await guard.validateReferences(connection, envelope);
  if (before && actor.unifiedAuthorization === true) {
    const runtime = await grants.readGrantSources(connection, orgId, [], true);
    Object.assign(before, runtime.sources.get('delegation:' + id));
  }
  const after = { id, organizationId: orgId, name: delegationName, subjects: audience.subjects, envelope, enabled: input.enabled,
    version: before ? before.version + 1 : 1 };
  if (actor.unifiedAuthorization !== true) return { actor, state, before, after };
  // 旧客户端参数仍可接收；有效分配权本身就包含同边界内授予分配权的资格。
  after.allowRedelegation = true;
  const source = await guard.validateDelegationChange(connection, before, after);
  return { actor, state, before, after: { ...after, parentDelegationId: source?.parentDelegationId || null }, source };
}

async function previewDelegation(input, orgId, guard) {
  checkGuard(guard);
  return pool.withTransaction(async connection => {
    const { actor, state, before, after } = await prepareDelegationChange(connection, input, orgId, guard);
    const directory = await candidates.read(connection, orgId, { unified: actor.unifiedAuthorization === true });
    return { revision: Number(state.revision), delegation: after,
      impact: describeDelegationImpact(before, after, directory, orgId) };
  });
}

async function saveDelegation(input, orgId, guard) {
  checkGuard(guard);
  return pool.withTransaction(async connection => {
    const { actor, before, after, source } = await prepareDelegationChange(connection, input, orgId, guard);
    const { id, name: delegationName, subjects, envelope, enabled } = after;
    if (before) {
      await connection.query(`UPDATE authorization_delegations SET name = ?, subjects_json = ?, envelope_json = ?, enabled = ?, version = version + 1
        WHERE org_id = ? AND id = ?`, [delegationName, JSON.stringify(subjects), JSON.stringify(envelope), enabled ? 1 : 0, orgId, id]);
    } else {
      await connection.query(`INSERT INTO authorization_delegations (id, org_id, name, subjects_json, envelope_json, enabled)
        VALUES (?, ?, ?, ?, ?, ?)`, [id, orgId, delegationName, JSON.stringify(subjects), JSON.stringify(envelope), enabled ? 1 : 0]);
    }
    await grants.persistSource(connection, orgId, 'delegation', id, source);
    await recordChange(connection, actor, orgId, before ? 'delegation_update' : 'delegation_create', id);
    return after;
  });
}

async function prepareDelegationDeletion(connection, input, orgId, guard) {
    const actor = await guard.authorize(connection);
  if (!actor || actor.organizationId !== orgId || !actor.contextId || (!actor.isSuper && actor.unifiedAuthorization !== true)) fail('authorization_forbidden');
    const state = await lockOrganization(connection, orgId);
    if (Number(state.revision) !== revision(input.expectedRevision)) fail('authorization_conflict');
    const [rows] = await connection.query('SELECT * FROM authorization_delegations WHERE org_id = ? AND id = ? FOR UPDATE', [orgId, input.id]);
    if (!rows[0] || Number(rows[0].version) !== revision(input.version)) fail('authorization_conflict');
  const before = decodeDelegation(rows[0]);
  if (actor.unifiedAuthorization === true) {
    const runtime = await grants.readGrantSources(connection, orgId, [], true);
    Object.assign(before, runtime.sources.get('delegation:' + before.id));
    before.allowRedelegation = before.allowRedelegation === true;
    if (!actor.isSuper) await guard.validateDelegationChange(connection, before, null);
  }
  return { actor, state, before };
}

async function previewDelegationDeletion(input, orgId, guard) {
  checkGuard(guard);
  return pool.withTransaction(async connection => {
    const { actor, state, before } = await prepareDelegationDeletion(connection, input, orgId, guard);
    const directory = await candidates.read(connection, orgId, { unified: actor.unifiedAuthorization === true });
    return { revision: Number(state.revision), delegation: before,
      impact: describeDelegationImpact(before, null, directory, orgId) };
  });
}

async function deleteDelegation(input, orgId, guard) {
  checkGuard(guard);
  return pool.withTransaction(async connection => {
    const { actor, before } = await prepareDelegationDeletion(connection, input, orgId, guard);
    await connection.query('DELETE FROM authorization_delegations WHERE org_id = ? AND id = ?', [orgId, input.id]);
    await recordChange(connection, actor, orgId, 'delegation_delete', before.id);
    return { id: input.id };
  });
}

module.exports = { read, setBasicCapability, previewRule, saveRule, previewRuleDeletion, deleteRules, saveScheme, previewScheme, schemeVersions, publishScheme, listDelegations, listSchemes,
  saveDelegation, previewDelegation, previewDelegationDeletion, deleteDelegation, lockOrganization, recordChange };
