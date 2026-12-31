'use strict';

const canonical = require('../../utils/sortedJsonValue');

const crypto = require('node:crypto');
const pool = require('../../config/db');
const { transaction } = require('./organizationConfigCopyLock');
const legacy = require('./organizationConfigCopy');
const venueCopied = require('./venueCopiedConfiguration');
const { adapter, SOURCE_TABLES, checkReference, identifier, version, parse, digest, fail, audit, permitted, candidateData } = legacy.batchSupport;
const MAX_ITEMS = 100;
const MAX_TARGETS = 100;
const REFERENCE_KINDS = Object.freeze({ department: 'hr.departments', identity: 'hr.identities',
  workGroup: 'hr.workGroups', nature: 'hr.assignmentNatures' });
function nameOf(payload) { return payload.name || payload.text || (payload.rule && payload.rule.name) || ''; }
function array(value, max) {
  if (!Array.isArray(value) || !value.length || value.length > max) fail('config_copy_invalid');
  return value;
}
function hash(value) { return digest(canonical(value)); }
function token(value) {
  if (!process.env.AUTH_IDENTITY_SECRET) fail('config_copy_conflict');
  return crypto.createHmac('sha256', process.env.AUTH_IDENTITY_SECRET).update(JSON.stringify(canonical(value))).digest('hex');
}
function validToken(actual, expected) {
  return typeof actual === 'string' && /^[a-f0-9]{64}$/.test(actual)
    && crypto.timingSafeEqual(Buffer.from(actual), Buffer.from(expected));
}
async function readItems(connection, id) {
  const [rows] = await connection.query('SELECT * FROM organization_config_batch_items WHERE batch_id=? ORDER BY position FOR SHARE', [id]);
  if (!rows.length || rows.length > MAX_ITEMS) fail('config_copy_invalid');
  return rows.map(row => {
    const payload = adapter(row.kind).normalize(parse(row.payload_json));
    if (digest(payload) !== row.payload_hash) fail('config_copy_invalid');
    return { id: row.id, kind: row.kind, sourceRecordId: row.source_record_id, payload, name: nameOf(payload), payloadHash: row.payload_hash };
  });
}
async function authorizeItems(connection, reference, guard, items, outgoing, create = false) {
  for (const item of items) {
    await guard(connection, reference, item.kind, outgoing ? 'share' : 'receive', outgoing ? item.sourceRecordId : '');
    if (outgoing) {
      await guard(connection, reference, item.kind, 'read', item.sourceRecordId);
      if (adapter(item.kind).globalVenue) await guard(connection, reference, 'venue.sharedConfiguration', 'configure', item.payload.sourceVenueId);
    }
    if (create) await guard(connection, reference, item.kind, 'create', '');
  }
}
async function readBatch(connection, id, reference, guard, outgoing = false, create = false) {
  const [rows] = outgoing
    ? await connection.query(`SELECT b.* FROM organization_config_batches b
      WHERE b.id=? AND b.source_org_id=? FOR UPDATE`, [id, reference.organizationId])
    : await connection.query(`SELECT b.*,r.state,r.version AS draft_version,r.share_version,r.result_json,
      r.application_hash,r.received_at,r.request_id AS receive_request_id FROM organization_config_batches b
      JOIN organization_config_batch_recipients r ON r.batch_id=b.id
      WHERE b.id=? AND r.org_id=? FOR UPDATE`, [id, reference.organizationId]);
  if (!rows.length) fail('config_copy_missing');
  rows[0].source_name = (await connection.query('SELECT name FROM organizations WHERE id=?', [rows[0].source_org_id]))[0][0].name;
  const items = await readItems(connection, id);
  await authorizeItems(connection, reference, guard, items, outgoing, create);
  return { batch: rows[0], items };
}
async function activation(connection, reference, guard, item) {
  if (!item.resultId || !venueCopied.supported(item.kind)
    || !await permitted(guard, connection, reference, item.kind, 'read', item.resultId)
    || !await permitted(guard, connection, reference, item.kind, 'update', item.resultId)) return null;
  const selected = adapter(item.kind);
  const current = await venueCopied.read(connection, reference.organizationId, item.kind, item.resultId, selected);
  if (selected.globalVenue && !await permitted(guard, connection, reference, 'venue.sharedConfiguration', 'configure', current.venueId)) return null;
  return { enabled: current.enabled, revision: current.revision, venueId: current.venueId, venueName: current.venueName,
    shared: selected.globalVenue === true, payload: current.payload };
}
async function present(connection, reference, guard, batch, items, outgoing, details = true) {
  const result = batch.result_json ? parse(batch.result_json) : {};
  const outputItems = [];
  for (const item of items) {
    const output = { id: item.id, kind: item.kind, sourceRecordId: item.sourceRecordId, name: item.name,
      payload: item.payload, resultId: outgoing ? null : result[item.id] || null, activation: null };
    if (!outgoing && details) output.activation = await activation(connection, reference, guard, output);
    outputItems.push(output);
  }
  const targets = outgoing ? (await connection.query(`SELECT r.org_id AS id,o.name,r.state FROM organization_config_batch_recipients r
    JOIN organizations o ON o.id=r.org_id WHERE r.batch_id=? ORDER BY o.name,r.org_id`, [batch.id]))[0] : [];
  return { id: batch.id, version: Number(batch.version), draftVersion: Number(batch.draft_version || 1), legacy: false,
    state: batch.state === 'applied' ? 'applied' : batch.enabled !== 1 ? 'revoked' : batch.state || 'available',
    enabled: batch.enabled === 1, shareAvailable: batch.enabled === 1 && (!batch.share_version || Number(batch.share_version) === Number(batch.version)),
    createdAt: batch.created_at, receivedAt: batch.received_at || null, sourceOrganizationName: batch.source_name,
    targetOrganizations: targets, items: outputItems, itemCount: outputItems.length };
}
async function sourceWorkspace(reference, guard) {
  const items = [];
  let organizations = [];
  // 沿用逐记录授权目录，跨页直到读完；任何一页失败都不冒充完整目录。
  for (const kind of Object.keys(SOURCE_TABLES)) {
    let after = '';
    do {
      const pageGuard = guard.fresh ? guard.fresh() : guard;
      const page = await legacy.workspace({ kind, tab: 'source', after }, reference, pageGuard);
      if (page.organizations.length) organizations = page.organizations;
      await transaction(reference, {}, async connection => {
        const guardSource = guard.fresh ? guard.fresh() : guard;
        const selected = adapter(kind);
        const authorize = async row => {
          await guardSource(connection, reference, kind, 'read', row.id);
          await guardSource(connection, reference, kind, 'share', row.id);
        };
        let pageData;
        if (selected.sourcePage) {
          for (const row of page.items) await authorize(row);
          pageData = await selected.sourcePage(connection, reference.organizationId, page.items.map(row => row.id));
        }
        for (const row of page.items) {
          if (!pageData) await authorize(row);
          const payload = pageData ? pageData.get(row.id) : selected.normalize(await selected.source(connection, reference.organizationId, row.id));
          if (selected.globalVenue) await guardSource(connection, reference, 'venue.sharedConfiguration', 'configure', payload.sourceVenueId);
          items.push({ id: row.id, sourceRecordId: row.id, kind, name: row.name || nameOf(payload), payload, sourceRevision: digest(payload) });
        }
      });
      after = page.next;
    } while (after);
  }
  return { items, organizations, kinds: Object.keys(SOURCE_TABLES), next: '', maxItems: MAX_ITEMS, maxTargets: MAX_TARGETS };
}
async function share(input, reference, guard) {
  checkReference(reference, guard);
  const requestId = identifier(input.requestId);
  const items = array(input.items, MAX_ITEMS).map(item => {
    if (!item || typeof item !== 'object') fail('config_copy_invalid');
    adapter(item.kind);
    if (typeof item.sourceRevision !== 'string' || !/^[a-f0-9]{64}$/.test(item.sourceRevision)) fail('config_copy_conflict');
    return { kind: item.kind, sourceRecordId: identifier(item.sourceRecordId), sourceRevision: item.sourceRevision };
  });
  const targets = array(input.targetOrganizationIds, MAX_TARGETS).map(identifier).sort();
  if (new Set(targets).size !== targets.length || targets.includes(reference.organizationId)
    || new Set(items.map(item => item.kind + ':' + item.sourceRecordId)).size !== items.length) fail('config_copy_invalid');
  const requestHash = hash({ items, targets, contextId: reference.contextId });
  return transaction(reference, { targetOrganizationIds: targets }, async connection => {
    const [existing] = await connection.query('SELECT id,version,request_hash FROM organization_config_batches WHERE source_org_id=? AND request_id=? FOR UPDATE', [reference.organizationId, requestId]);
    if (existing.length) {
      const saved = await readBatch(connection, existing[0].id, reference, guard, true);
      if (existing[0].request_hash !== requestHash) fail('config_copy_conflict');
      return { id: saved.batch.id, version: Number(saved.batch.version), legacy: false };
    }
    const snapshots = [];
    for (const item of items) {
      await guard(connection, reference, item.kind, 'share', item.sourceRecordId);
      await guard(connection, reference, item.kind, 'read', item.sourceRecordId);
      const selected = adapter(item.kind);
      const payload = selected.normalize(await selected.source(connection, reference.organizationId, item.sourceRecordId));
      if (selected.globalVenue) await guard(connection, reference, 'venue.sharedConfiguration', 'configure', payload.sourceVenueId);
      if (digest(payload) !== item.sourceRevision) fail('config_copy_conflict');
      snapshots.push({ ...item, payload });
    }
    const id = crypto.randomUUID();
    await connection.query(`INSERT INTO organization_config_batches(id,source_org_id,request_id,request_hash,created_by_context_id)
      VALUES (?,?,?,?,?)`, [id, reference.organizationId, requestId, requestHash, reference.contextId]);
    for (let index = 0; index < snapshots.length; index++) {
      const item = snapshots[index];
      await connection.query(`INSERT INTO organization_config_batch_items(id,batch_id,position,kind,source_record_id,payload_json,payload_hash)
        VALUES (?,?,?,?,?,?,?)`, [crypto.randomUUID(), id, index, item.kind, item.sourceRecordId, JSON.stringify(item.payload), item.sourceRevision]);
    }
    for (const orgId of targets) await connection.query('INSERT INTO organization_config_batch_recipients(batch_id,org_id) VALUES (?,?)', [id, orgId]);
    await audit(connection, reference, 'share_batch', id);
    return { id, version: 1, legacy: false };
  });
}
async function receive(input, reference, guard) {
  checkReference(reference, guard);
  if (input.legacy === true) {
    const shareId = identifier(input.id), expected = version(input.version), requestId = identifier(input.requestId);
    return transaction(reference, { shareId }, async connection => {
      const [shares] = await connection.query('SELECT * FROM organization_config_shares WHERE target_org_id=? AND id=? FOR UPDATE', [reference.organizationId, shareId]);
      const source = shares[0];
      if (!source || source.enabled !== 1 || Number(source.version) !== expected) fail('config_copy_unavailable');
      await guard(connection, reference, source.kind, 'receive', '');
      const payload = adapter(source.kind).normalize(parse(source.payload_json));
      if (digest(payload) !== source.payload_hash) fail('config_copy_invalid');
      const [requests] = await connection.query('SELECT share_id FROM organization_config_copy_drafts WHERE org_id=? AND request_id=? FOR UPDATE', [reference.organizationId, requestId]);
      if (requests.length && requests[0].share_id !== shareId) fail('config_copy_conflict');
      const [existing] = await connection.query('SELECT id,version,state FROM organization_config_copy_drafts WHERE org_id=? AND share_id=? ORDER BY created_at,id LIMIT 1 FOR UPDATE', [reference.organizationId, shareId]);
      if (existing.length) return { id: existing[0].id, version: expected, draftVersion: Number(existing[0].version), state: existing[0].state, legacy: true };
      const id = crypto.randomUUID();
      await connection.query(`INSERT INTO organization_config_copy_drafts(id,org_id,share_id,share_version,kind,payload_json,payload_hash,request_id,created_by_context_id)
        VALUES (?,?,?,?,?,?,?,?,?)`, [id, reference.organizationId, shareId, expected, source.kind, JSON.stringify(payload), source.payload_hash, requestId, reference.contextId]);
      await audit(connection, reference, 'receive_draft', id);
      return { id, version: expected, draftVersion: 1, state: 'draft', legacy: true };
    });
  }
  const id = identifier(input.id), expected = version(input.version), requestId = identifier(input.requestId);
  return transaction(reference, { batchId: id }, async connection => {
    const { batch } = await readBatch(connection, id, reference, guard);
    if (Number(batch.version) !== expected || batch.enabled !== 1) fail('config_copy_unavailable');
    const [requests] = await connection.query('SELECT batch_id FROM organization_config_batch_recipients WHERE org_id=? AND request_id=? FOR UPDATE', [reference.organizationId, requestId]);
    if (requests.length && requests[0].batch_id !== id) fail('config_copy_conflict');
    if (batch.state !== 'available') return { id, version: expected, draftVersion: Number(batch.draft_version), state: batch.state, legacy: false };
    await connection.query(`UPDATE organization_config_batch_recipients SET state='draft',share_version=?,request_id=?,received_at=UTC_TIMESTAMP(3)
      WHERE batch_id=? AND org_id=?`, [expected, requestId, id, reference.organizationId]);
    await audit(connection, reference, 'receive_batch', id);
    return { id, version: expected, draftVersion: 1, state: 'draft', legacy: false };
  });
}
async function revoke(input, reference, guard) {
  checkReference(reference, guard);
  if (input.legacy === true) return legacy.revoke(input, reference, guard);
  const id = identifier(input.id), expected = version(input.version);
  return transaction(reference, { batchId: id }, async connection => {
    const { batch } = await readBatch(connection, id, reference, guard, true);
    if (batch.enabled === 0 && Number(batch.version) === expected + 1) return { id, version: expected + 1 };
    if (Number(batch.version) !== expected) fail('config_copy_conflict');
    await connection.query('UPDATE organization_config_batches SET enabled=0,version=version+1,updated_at=UTC_TIMESTAMP(3) WHERE id=? AND source_org_id=?', [id, reference.organizationId]);
    await audit(connection, reference, 'revoke_batch', id);
    return { id, version: expected + 1 };
  });
}
async function detail(input, reference, guard) {
  checkReference(reference, guard);
  if (input.legacy === true) return legacyDetail(input, reference, guard);
  return transaction(reference, { batchId: identifier(input.id) }, async connection => {
    const outgoing = input.tab === 'outgoing';
    const { batch, items } = await readBatch(connection, identifier(input.id), reference, guard, outgoing);
    return present(connection, reference, guard, batch, items, outgoing);
  });
}
async function candidates(input, reference, guard) {
  checkReference(reference, guard);
  if (input.legacy === true) return legacy.candidates({ id: input.id }, reference, guard);
  return transaction(reference, { batchId: identifier(input.id) }, async connection => {
    const { batch, items } = await readBatch(connection, identifier(input.id), reference, guard, false, true);
    if (batch.state !== 'draft') fail('config_copy_conflict');
    const item = items.find(row => row.id === identifier(input.itemId));
    if (!item) fail('config_copy_missing');
    const result = await candidateData(connection, reference, guard, item.kind, item.payload);
    for (const [kind, sourceKind] of Object.entries(REFERENCE_KINDS)) {
      if (!Object.hasOwn(result.choices, kind)) continue;
      result.choices[kind].push(...items.filter(row => row.kind === sourceKind && row.id !== item.id)
        .map(row => ({ id: 'batch:' + row.id, batchItemId: row.id, name: row.name })));
    }
    return result;
  });
}

function dependencies(value, result = new Set()) {
  if (typeof value === 'string' && value.startsWith('batch:')) result.add(identifier(value.slice(6)));
  else if (Array.isArray(value)) value.forEach(item => dependencies(item, result));
  else if (value && typeof value === 'object') Object.values(value).forEach(item => dependencies(item, result));
  return result;
}
function replaceReferences(value, results) {
  if (typeof value === 'string' && value.startsWith('batch:')) {
    const result = results[value.slice(6)];
    if (!result) fail('config_copy_reference');
    return result;
  }
  if (Array.isArray(value)) return value.map(item => replaceReferences(item, results));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, replaceReferences(item, results)]));
  return value;
}
function plans(input, items) {
  const submitted = array(input.items, MAX_ITEMS);
  if (submitted.some(item => !item || typeof item !== 'object')) fail('config_copy_reference');
  if (submitted.length !== items.length || new Set(submitted.map(item => item.itemId)).size !== items.length) fail('config_copy_reference');
  const byId = new Map(items.map(item => [item.id, item]));
  const pending = submitted.map(item => {
    if (!item || !byId.has(item.itemId)) fail('config_copy_reference');
    const references = item.references || {};
    const dependenciesSet = dependencies(references);
    for (const dep of dependenciesSet) if (!byId.has(dep) || dep === item.itemId) fail('config_copy_reference');
    return { ...byId.get(item.itemId), references, dependencies: dependenciesSet };
  });
  const ordered = [], done = new Set();
  while (pending.length) {
    const index = pending.findIndex(item => [...item.dependencies].every(dep => done.has(dep)));
    if (index < 0) fail('config_copy_reference');
    const [item] = pending.splice(index, 1);
    ordered.push(item); done.add(item.id);
  }
  return ordered;
}
function stablePreview(value, resultIds) {
  if (typeof value === 'string') {
    const item = Object.keys(resultIds).find(key => resultIds[key] === value);
    return item ? 'batch:' + item : value;
  }
  if (Array.isArray(value)) return value.map(item => stablePreview(item, resultIds)).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value)
    .map(([key, item]) => [key, stablePreview(item, resultIds)]));
  return value;
}
async function executePlan(connection, reference, guard, ordered, direct = false) {
  const resultIds = {}, createdIds = {}, reviews = [], evidence = [];
  let canApply = true;
  for (const item of ordered) {
    try {
      let created = true;
      const selected = adapter(item.kind);
      if (item.dependencies.size) {
        const candidates = await candidateData(connection, reference, guard, item.kind, item.payload);
        const kindsByToken = new Map(candidates.references.map(entry => [entry.token, entry.kind]));
        for (const [key, value] of Object.entries(item.references)) {
          const expectedKind = ['natureIds', 'natureMapping'].includes(key) && item.kind === 'hr.identities'
            ? 'hr.assignmentNatures' : REFERENCE_KINDS[kindsByToken.get(key)];
          for (const dep of dependencies(value)) {
            if (!expectedKind || ordered.find(row => row.id === dep).kind !== expectedKind) fail('config_copy_reference');
          }
        }
      }
      const mapping = selected.references(replaceReferences(item.references, resultIds));
      if (selected.globalVenue) await guard(connection, reference, 'venue.sharedConfiguration', 'configure', mapping.venueId);
      if (item.kind === 'hr.identities') {
        if (direct) {
          const [existing] = await connection.query('SELECT id FROM identities WHERE org_id=? AND name=? FOR UPDATE', [reference.organizationId, item.payload.name]);
          // 直接复制只新建普通素材，不能把同名身份合并成一次未经确认的授权变更。
          if (existing.length) fail('config_copy_duplicate');
        }
        const identity = require('./identityNature');
        const prepared = await identity.previewForCopy(connection, { newId: crypto.randomUUID(),
          organizationId: reference.organizationId, authorizationReference: reference, name: item.payload.name,
          description: item.payload.description, natureIds: mapping.natureIds });
        const review = prepared.preview;
        created = review.mode === 'create';
        const natures = review.natureIds.length ? (await connection.query('SELECT id,name FROM assignment_natures WHERE org_id=? AND id IN (?) ORDER BY name,id', [reference.organizationId, review.natureIds]))[0] : [];
        const { impactToken: _impactToken, ...visibleReview } = review;
        // 既有合并对象的主键及完整授权/业务影响不能丢；只归一本事务新建的随机主键。
        reviews.push({ itemId: item.id, ...stablePreview({ ...visibleReview, id: created ? '' : review.id }, createdIds), natureNames: natures.map(row => row.name) });
        evidence.push({ itemId: item.id, facts: stablePreview(prepared.evidence, createdIds) });
        if (review.descriptionConflict && !mapping.descriptionChoice) canApply = false;
        mapping.impactToken = review.impactToken;
        if (!mapping.descriptionChoice) mapping.descriptionChoice = 'existing';
      }
      resultIds[item.id] = await selected.create(connection, reference.organizationId, item.payload, mapping, reference);
      if (direct) await useNormalCreationState(connection, reference, item, resultIds[item.id], selected);
      if (created) createdIds[item.id] = resultIds[item.id];
    } catch (error) {
      if (direct && error.code === 'config_copy_duplicate') error.copyItem = { kind: item.kind, name: item.name || nameOf(item.payload) };
      throw error;
    }
  }
  return { resultIds, identityPreviews: reviews, evidence, canApply };
}

async function useNormalCreationState(connection, reference, item, id, selected) {
  // 旧适配器保持旧客户端行为；直接复制与目标子应用普通新建一致，不增加复制专用启用步骤。
  if (venueCopied.supported(item.kind)) {
    const state = await venueCopied.read(connection, reference.organizationId, item.kind, id, selected, true);
    await venueCopied.enable(connection, reference.organizationId, item.kind, id, state);
  } else if (item.kind === 'audit.templates') {
    await connection.query('UPDATE audit_flow_templates SET is_active=1 WHERE org_id=? AND id=?', [reference.organizationId, id]);
  } else if (item.kind === 'hr.directoryRules') {
    await connection.query('UPDATE hr_contact_directory_rules SET enabled=1 WHERE org_id=? AND id=?', [reference.organizationId, id]);
  } else if (item.kind === 'calendar.rules') {
    await connection.query('UPDATE calendar_rules SET enabled=1 WHERE org_id=? AND id=?', [reference.organizationId, id]);
  }
  // 权限角色沿用正常新建的草稿状态；复制不创建分配，也不自动发布权限。
}

async function directEditors(connection, reference, guard, items) {
  const editors = [];
  for (const item of items) {
    const choices = await candidateData(connection, reference, guard, item.kind, item.payload);
    for (const [kind, sourceKind] of Object.entries(REFERENCE_KINDS)) {
      if (!Object.hasOwn(choices.choices, kind)) continue;
      choices.choices[kind].push(...items.filter(row => row.kind === sourceKind && row.id !== item.id)
        .map(row => ({ id: 'batch:' + row.id, batchItemId: row.id, name: row.name })));
    }
    const references = {};
    if (item.kind === 'hr.workGroups') {
      const department = items.find(row => row.kind === 'hr.departments' && row.sourceRecordId === item.payload.sourceDepartmentId);
      if (department) references.departmentId = 'batch:' + department.id;
    } else if (item.kind === 'hr.identities' && Object.hasOwn(item.payload, 'natureReferences')) {
      references.natureMapping = {};
      for (const source of item.payload.natureReferences) {
        const nature = items.find(row => row.kind === 'hr.assignmentNatures' && row.sourceRecordId === source.id);
        if (nature) references.natureMapping[source.id] = 'batch:' + nature.id;
      }
      references.natureIds = [...new Set(Object.values(references.natureMapping))].sort();
      choices.requiresNatureSelection = item.payload.natureReferences.length === 0;
    }
    editors.push({ itemId: item.id, candidates: choices, references });
  }
  return editors;
}

async function directLegacy(connection, input, reference, guard, create) {
  const id = identifier(input.id);
  const [rows] = await connection.query(`SELECT s.*,o.name AS source_name FROM organization_config_shares s
    JOIN organizations o ON o.id=s.source_org_id WHERE s.id=? AND s.target_org_id=? FOR UPDATE`, [id, reference.organizationId]);
  if (!rows.length) fail('config_copy_missing');
  const share = rows[0], payload = adapter(share.kind).normalize(parse(share.payload_json));
  if (digest(payload) !== share.payload_hash) fail('config_copy_invalid');
  const items = [{ id, kind: share.kind, sourceRecordId: share.source_record_id, payload, name: nameOf(payload) }];
  await authorizeItems(connection, reference, guard, items, false, create);
  const [drafts] = await connection.query('SELECT * FROM organization_config_copy_drafts WHERE org_id=? AND share_id=? ORDER BY created_at,id FOR UPDATE', [reference.organizationId, id]);
  if (drafts.length > 1) fail('config_copy_conflict');
  const draft = drafts[0];
  const batch = { ...share, source_name: share.source_name, state: draft ? draft.state : 'available',
    draft_version: draft ? draft.version : 1, share_version: draft ? draft.share_version : share.version,
    received_at: draft ? draft.created_at : null, result_json: draft && draft.result_id ? { [id]: draft.result_id } : {},
    application_hash: draft ? draft.application_hash : null, receive_request_id: draft ? draft.request_id : null };
  return { batch, items, draft };
}

async function prepare(input, reference, guard) {
  checkReference(reference, guard);
  const id = identifier(input.id), legacyInput = input.legacy === true;
  return transaction(reference, legacyInput ? { shareId: id } : { batchId: id }, async connection => {
    const data = legacyInput ? await directLegacy(connection, input, reference, guard, true)
      : await readBatch(connection, id, reference, guard, false, true);
    const batch = await present(connection, reference, guard, data.batch, data.items, false, false);
    batch.legacy = legacyInput;
    if (batch.state !== 'applied' && !batch.shareAvailable) fail('config_copy_unavailable');
    return { batch, editors: batch.state === 'applied' ? [] : await directEditors(connection, reference, guard, data.items) };
  });
}

async function copyDirect(input, reference, guard) {
  checkReference(reference, guard);
  const id = identifier(input.id), expected = version(input.version), requestId = identifier(input.requestId), legacyInput = input.legacy === true;
  return transaction(reference, legacyInput ? { shareId: id } : { batchId: id }, async connection => {
    const data = legacyInput ? await directLegacy(connection, input, reference, guard, true)
      : await readBatch(connection, id, reference, guard, false, true);
    const { batch, items } = data;
    const ordered = plans(input, items);
    const applicationHash = hash({ direct: true, items: ordered.map(item => ({ id: item.id, references: item.references })) });
    if (batch.state === 'applied') {
      if (batch.receive_request_id === requestId && batch.application_hash !== applicationHash) fail('config_copy_conflict');
      return { id, state: 'applied', resultIds: parse(batch.result_json), legacy: legacyInput };
    }
    if (!['available', 'draft'].includes(batch.state) || Number(batch.version) !== expected) fail('config_copy_conflict');
    if (batch.enabled !== 1 || (batch.share_version && Number(batch.share_version) !== expected)) fail('config_copy_unavailable');
    const [requests] = legacyInput
      ? await connection.query('SELECT share_id AS id FROM organization_config_copy_drafts WHERE org_id=? AND request_id=? FOR UPDATE', [reference.organizationId, requestId])
      : await connection.query('SELECT batch_id AS id FROM organization_config_batch_recipients WHERE org_id=? AND request_id=? FOR UPDATE', [reference.organizationId, requestId]);
    if (requests.some(row => row.id !== id)) fail('config_copy_conflict');
    const editors = await directEditors(connection, reference, guard, items);
    for (const editor of editors) {
      const submitted = ordered.find(item => item.id === editor.itemId).references;
      // 可证明的批内依赖不能被客户端偷偷改指向别的对象。
      for (const [key, value] of Object.entries(editor.references)) {
        if (key === 'natureIds') continue;
        if (key === 'natureMapping') {
          for (const [source, target] of Object.entries(value)) if (!submitted.natureMapping || submitted.natureMapping[source] !== target) fail('config_copy_reference');
        } else if (submitted[key] !== value) fail('config_copy_reference');
      }
    }
    const execution = await executePlan(connection, reference, guard, ordered, true);
    if (!execution.canApply) fail('config_copy_reference');
    if (legacyInput) {
      if (data.draft) {
        await connection.query(`UPDATE organization_config_copy_drafts SET state='applied',result_id=?,application_hash=?,request_id=?,version=version+1,updated_at=UTC_TIMESTAMP(3)
          WHERE org_id=? AND id=?`, [execution.resultIds[id], applicationHash, requestId, reference.organizationId, data.draft.id]);
      } else {
        await connection.query(`INSERT INTO organization_config_copy_drafts(id,org_id,share_id,share_version,kind,payload_json,payload_hash,request_id,created_by_context_id,state,result_id,application_hash)
          VALUES (?,?,?,?,?,?,?,?,?,'applied',?,?)`, [crypto.randomUUID(), reference.organizationId, id, expected, items[0].kind,
          JSON.stringify(items[0].payload), batch.payload_hash, requestId, reference.contextId, execution.resultIds[id], applicationHash]);
      }
    } else {
      await connection.query(`UPDATE organization_config_batch_recipients SET state='applied',version=version+1,share_version=?,request_id=?,
        result_json=?,application_hash=?,received_at=COALESCE(received_at,UTC_TIMESTAMP(3)),applied_at=UTC_TIMESTAMP(3) WHERE batch_id=? AND org_id=?`,
      [expected, requestId, JSON.stringify(execution.resultIds), applicationHash, id, reference.organizationId]);
    }
    await audit(connection, reference, 'copy_batch', id);
    return { id, state: 'applied', resultIds: execution.resultIds, legacy: legacyInput };
  });
}
async function runApplication(input, reference, guard, preview) {
  checkReference(reference, guard);
  if (input.legacy === true) return legacyApplication(input, reference, guard, preview);
  const id = identifier(input.id), expected = version(input.version);
  const rollback = {};
  try {
    return await transaction(reference, { batchId: id }, async connection => {
      const { batch, items } = await readBatch(connection, id, reference, guard, false, true);
      const ordered = plans(input, items);
      const applicationHash = hash(ordered.map(item => ({ id: item.id, references: item.references })));
      if (!preview && batch.state === 'applied' && Number(batch.draft_version) === expected + 1 && batch.application_hash === applicationHash) {
        return { id, state: 'applied', draftVersion: expected + 1, resultIds: parse(batch.result_json), legacy: false };
      }
      if (batch.state !== 'draft' || Number(batch.draft_version) !== expected) fail('config_copy_conflict');
      if (batch.enabled !== 1 || Number(batch.share_version) !== Number(batch.version)) fail('config_copy_unavailable');
      const execution = await executePlan(connection, reference, guard, ordered);
      const expectedToken = token({ id, expected, reference, applicationHash, reviews: execution.identityPreviews, evidence: execution.evidence });
      if (preview) throw { rollback, result: { previewToken: execution.canApply ? expectedToken : '',
        identityPreviews: execution.identityPreviews, canApply: execution.canApply } };
      if (!execution.canApply || !validToken(input.previewToken, expectedToken)) fail('config_copy_conflict');
      await connection.query(`UPDATE organization_config_batch_recipients SET state='applied',version=version+1,result_json=?,application_hash=?,applied_at=UTC_TIMESTAMP(3)
        WHERE batch_id=? AND org_id=?`, [JSON.stringify(execution.resultIds), applicationHash, id, reference.organizationId]);
      await audit(connection, reference, 'apply_batch', id);
      return { id, state: 'applied', draftVersion: expected + 1, resultIds: execution.resultIds, legacy: false };
    });
  } catch (error) { if (error.rollback === rollback) return error.result; throw error; }
}
async function enable(input, reference, guard) {
  checkReference(reference, guard);
  if (input.legacy === true) return legacy.enable(input, reference, guard);
  return transaction(reference, { batchId: identifier(input.id) }, async connection => {
    const { batch, items } = await readBatch(connection, identifier(input.id), reference, guard);
    if (batch.state !== 'applied') fail('config_copy_conflict');
    const item = items.find(row => row.id === identifier(input.itemId));
    if (!item || !venueCopied.supported(item.kind)) fail('config_copy_missing');
    const resultId = parse(batch.result_json)[item.id], selected = adapter(item.kind);
    await guard(connection, reference, item.kind, 'read', resultId);
    await guard(connection, reference, item.kind, 'update', resultId);
    const state = await venueCopied.read(connection, reference.organizationId, item.kind, resultId, selected, true);
    if (selected.globalVenue) await guard(connection, reference, 'venue.sharedConfiguration', 'configure', state.venueId);
    if (state.revision !== input.revision) fail('config_copy_conflict');
    await venueCopied.enable(connection, reference.organizationId, item.kind, resultId, state);
    if (!state.enabled) await audit(connection, reference, 'enable_batch_item', item.id);
    return { id: input.id, itemId: item.id, resultId, enabled: true };
  });
}

// 历史单项只投影为单项批次，不回写历史载荷，也不为新批次生成可被旧接口拆开的记录。
async function legacyDetail(input, reference, guard) {
  const id = identifier(input.id);
  if (input.tab === 'incoming') {
    return transaction(reference, { shareId: id }, async connection => {
      const data = await directLegacy(connection, input, reference, guard, false);
      const result = await present(connection, reference, guard, data.batch, data.items, false, data.batch.state === 'applied');
      return { ...result, legacy: true };
    });
  }
  if (input.tab === 'drafts') {
    const data = await legacy.detail({ id }, reference, guard);
    return { id, legacy: true, version: data.version, draftVersion: data.version, state: data.state, enabled: data.shareAvailable,
      shareAvailable: data.shareAvailable, createdAt: data.createdAt, receivedAt: data.receivedAt,
      sourceOrganizationName: data.sourceOrganizationName, targetOrganizations: [],
      itemCount: 1, items: [{ id, kind: data.kind, name: nameOf(data.payload), payload: data.payload, resultId: data.resultId, activation: data.activation }] };
  }
  return transaction(reference, { shareId: id }, async connection => {
    const outgoing = input.tab === 'outgoing';
    const [rows] = await connection.query(`SELECT s.*,o.name AS source_name,t.name AS target_name FROM organization_config_shares s
      JOIN organizations o ON o.id=s.source_org_id JOIN organizations t ON t.id=s.target_org_id
      WHERE s.id=? AND ${outgoing ? 's.source_org_id' : 's.target_org_id'}=?`, [id, reference.organizationId]);
    if (!rows.length) fail('config_copy_missing');
    const row = rows[0], payload = adapter(row.kind).normalize(parse(row.payload_json));
    if (digest(payload) !== row.payload_hash) fail('config_copy_invalid');
    await authorizeItems(connection, reference, guard, [{ kind: row.kind, sourceRecordId: row.source_record_id, payload }], outgoing);
    return { id, legacy: true, version: Number(row.version), draftVersion: 1, enabled: row.enabled === 1,
      state: row.enabled === 1 ? 'available' : 'revoked', shareAvailable: row.enabled === 1, createdAt: row.created_at,
      sourceOrganizationName: row.source_name, targetOrganizations: outgoing ? [{ id: row.target_org_id, name: row.target_name }] : [],
      itemCount: 1, items: [{ id, kind: row.kind, sourceRecordId: row.source_record_id, name: nameOf(payload), payload, resultId: null, activation: null }] };
  });
}
async function legacyApplication(input, reference, guard, preview) {
  const id = identifier(input.id), expected = version(input.version), rollback = {};
  if (!Array.isArray(input.items) || input.items.length !== 1 || !input.items[0] || input.items[0].itemId !== id) fail('config_copy_reference');
  const references = input.items[0].references || {};
  if (dependencies(references).size) fail('config_copy_reference');
  try {
    return await transaction(reference, { draftId: id }, async connection => {
      const [drafts] = await connection.query('SELECT * FROM organization_config_copy_drafts WHERE org_id=? AND id=? FOR UPDATE', [reference.organizationId, id]);
      const draft = drafts[0];
      if (!draft) fail('config_copy_missing');
      await guard(connection, reference, draft.kind, 'receive', '');
      await guard(connection, reference, draft.kind, 'create', '');
      const applicationHash = hash({ batchWrapper: true, references });
      if (!preview && draft.state === 'applied' && Number(draft.version) === expected + 1 && draft.application_hash === applicationHash) {
        return { id, state: 'applied', draftVersion: expected + 1, legacy: true, resultIds: { [id]: draft.result_id } };
      }
      if (draft.state !== 'draft' || Number(draft.version) !== expected) fail('config_copy_conflict');
      const [shares] = await connection.query('SELECT enabled,version,payload_hash FROM organization_config_shares WHERE target_org_id=? AND id=? FOR SHARE', [reference.organizationId, draft.share_id]);
      if (!shares.length || shares[0].enabled !== 1 || Number(shares[0].version) !== Number(draft.share_version)
        || shares[0].payload_hash !== draft.payload_hash) fail('config_copy_unavailable');
      const payload = adapter(draft.kind).normalize(parse(draft.payload_json));
      if (digest(payload) !== draft.payload_hash) fail('config_copy_invalid');
      const execution = await executePlan(connection, reference, guard, [{ id, kind: draft.kind, payload, references, dependencies: new Set() }]);
      const previewToken = token({ reference, id, expected, applicationHash, reviews: execution.identityPreviews, evidence: execution.evidence });
      if (preview) throw { rollback, result: { previewToken: execution.canApply ? previewToken : '', canApply: execution.canApply, identityPreviews: execution.identityPreviews } };
      if (!execution.canApply || !validToken(input.previewToken, previewToken)) fail('config_copy_conflict');
      await connection.query(`UPDATE organization_config_copy_drafts SET state='applied',result_id=?,application_hash=?,version=version+1,updated_at=UTC_TIMESTAMP(3)
        WHERE org_id=? AND id=?`, [execution.resultIds[id], applicationHash, reference.organizationId, id]);
      await audit(connection, reference, 'apply', id);
      return { id, state: 'applied', draftVersion: expected + 1, legacy: true, resultIds: execution.resultIds };
    });
  } catch (error) { if (error.rollback === rollback) return error.result; throw error; }
}
async function workspace(input, reference, guard) {
  checkReference(reference, guard);
  if (input.tab === 'source') return sourceWorkspace(reference, guard);
  if (!['incoming', 'drafts', 'outgoing'].includes(input.tab)) fail('config_copy_invalid');
  const after = input.after ? identifier(input.after) : '';
  const outgoing = input.tab === 'outgoing';
  const rows = await pool.withTransaction(async connection => {
    const modern = outgoing
      ? 'SELECT id,0 AS legacy FROM organization_config_batches WHERE source_org_id=? AND id>?'
      : `SELECT batch_id AS id,0 AS legacy FROM organization_config_batch_recipients WHERE org_id=? AND batch_id>?
        ${input.tab === 'drafts' ? "AND state IN ('draft','applied')" : ''}`;
    const old = input.tab === 'drafts'
      ? 'SELECT id,1 AS legacy FROM organization_config_copy_drafts WHERE org_id=? AND id>?'
      : `SELECT s.id,1 AS legacy FROM organization_config_shares s WHERE ${outgoing ? 's.source_org_id' : 's.target_org_id'}=?
        AND s.id>?`;
    // 合并排序与游标比较使用同一个数据库排序规则，不混用 JavaScript 的区域排序。
    return (await connection.query(`SELECT id,legacy FROM (${modern} UNION ALL ${old}) entries ORDER BY id LIMIT 31`,
      [reference.organizationId, after, reference.organizationId, after]))[0];
  });
  const items = [];
  for (const row of rows.slice(0, 30)) {
    try { items.push(await detail({ id: row.id, tab: input.tab, legacy: Boolean(row.legacy) }, reference, guard.fresh ? guard.fresh() : guard)); }
    catch (error) { if (error.code !== 'authorization_forbidden') throw error; }
  }
  return { items, next: rows.length > 30 ? rows[29].id : '', kinds: Object.keys(SOURCE_TABLES) };
}
module.exports = { workspace, share, receive, revoke, detail, candidates, enable, prepare, copyDirect,
  preview: (input, reference, guard) => runApplication(input, reference, guard, true),
  apply: (input, reference, guard) => runApplication(input, reference, guard, false) };
