'use strict';

const { createHash } = require('node:crypto');
const { deflateSync, inflateSync } = require('node:zlib');
const { setImmediate: yieldTurn } = require('node:timers/promises');
const model = require('../models/scoreProjection');
const parts = require('../models/scoreProjectionParts');

const digest = bytes => createHash('sha256').update(bytes).digest();
const keyOf = id => digest('target:' + id).toString('hex');
const listKey = list => digest('required:' + JSON.stringify(list)).toString('hex');

function completeFact(id, row, targetId) {
  const f = row?.fact;
  return row?.target && f?.recordId === id && f.targetId === targetId && f.target?.participantId === targetId
    && Array.isArray(f.templates) && f.templates.length && Array.isArray(f.signatures)
    && f.signatures.length === f.templates.length && Number.isInteger(f.questionCount)
    && f.templates.reduce((n, t) => n + (Array.isArray(t?.questionAnswers) ? t.questionAnswers.length : NaN), 0) === f.questionCount;
}

// 按目录校验独立分块。失效的部分回读原答卷；定期全量复核只保留旧校验值用于写入比对。
async function decode(source, orgId, activityId, verify) {
  const entries = model.directory(source.saved, orgId, activityId);
  const sums = new Map();
  const targets = new Map();
  const requirements = new Map();
  const facts = new Map();
  const lists = new Map();
  const keys = new Set();
  let damaged = !entries || entries.size !== source.blocks.length;
  let index = 0;
  for (const { partKey, checksum, payload } of source.blocks) {
    if (++index % 32 === 0) await yieldTurn();
    keys.add(partKey);
    if (!digest(payload).equals(checksum)) {
      damaged = true;
      continue;
    }
    const sum = checksum.toString('hex');
    sums.set(partKey, sum);
    if (verify || !entries) continue;
    if (entries.get(partKey) !== sum) {
      damaged = true;
      continue;
    }
    try {
      const block = JSON.parse(inflateSync(payload, { maxOutputLength: 64 * 1024 * 1024 }).toString());
      if (Array.isArray(block.required)) {
        if (listKey(block.required) !== partKey) throw new Error();
        requirements.set(partKey, block.required);
        continue;
      }
      const { id, records, result } = block;
      if (!id || keyOf(id) !== partKey || !Array.isArray(records)
        || !records.every(([rid, row]) => completeFact(rid, row, id))) throw new Error();
      lists.set(id, records);
      if (result) targets.set(id, result);
    } catch { damaged = true; }
  }
  for (const records of lists.values()) {
    for (const [id, row] of records) {
      const required = requirements.get(row.requirementKey);
      if (!required || facts.has(id)) {
        damaged = true;
        continue;
      }
      row.fact.required = required;
      facts.set(id, row);
    }
  }
  const stored = { keys, sums, lists, requirements, baseChecksum: source.saved?.checksum || null };
  const data = entries && !verify ? { targets, facts, revision: source.saved, damaged } : null;
  return { stored, data };
}

// 每个被评人独立保存。必评名单按内容共享，既不在每份答卷里复制，也不把大名单塞入目录。
async function persist(state, result) {
  const { stored, orgId, activityId, revision } = state;
  const records = new Map(), targets = new Map();
  for (const [id, row] of result.finalScoreMap) {
    targets.set(id, { key: state.dependencies.get(id), row, groups: [] });
    records.set(id, []);
  }
  for (const group of result.calculationGroups) targets.get(group.targetId).groups.push(group);
  // 同一批内缓存命中和缺失记录的装入顺序不同，必须按答卷原顺序编码。
  for (const { id } of state.manifest) {
    const row = state.facts.get(id);
    if (!row) continue;
    const target = row.fact.targetId;
    if (!records.has(target)) records.set(target, []);
    records.get(target).push([id, row]);
  }

  const entries = new Map();
  const changed = [];
  function encode(partKey, data) {
    const payload = deflateSync(JSON.stringify(data), { level: 1 });
    const checksum = digest(payload);
    const sum = checksum.toString('hex');
    entries.set(partKey, sum);
    if (stored.sums.get(partKey) !== sum) changed.push({ partKey, checksum, payload });
  }
  let index = 0;
  for (const [id, rows] of records) {
    if (++index % 32 === 0) await yieldTurn();
    const partKey = keyOf(id);
    const old = stored.lists.get(id);
    const unchanged = old?.length === rows.length && rows.every(([, row], i) => old[i][1] === row)
      && (state.reused.has(id) || !state.previous.has(id) && !targets.has(id));
    for (const [, row] of rows) {
      const required = row.fact.required;
      const key = row.requirementKey || listKey(required);
      row.requirementKey = key;
      if (!entries.has(key)) {
        if (stored.requirements.has(key)) entries.set(key, stored.sums.get(key));
        else encode(key, { required });
      }
    }
    if (unchanged) {
      entries.set(partKey, stored.sums.get(partKey));
      continue;
    }
    const before = changed.length;
    const packed = rows.map(([rid, row]) => {
      const { required, ...fact } = row.fact;
      return [rid, { stamp: row.stamp, target: row.target, requirementKey: row.requirementKey, fact }];
    });
    encode(partKey, { id, records: packed, result: targets.get(id) });
    if (changed.length > before) state.writtenTargets++;
  }

  const removed = [...stored.keys].filter(key => !entries.has(key));
  const payload = Buffer.from(JSON.stringify({
    orgId, activityId, revision, format: model.FORMAT, entries: [...entries].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
  }));
  const checksum = digest(payload);
  const saved = await parts.saveParts(orgId, activityId, revision, checksum, payload, state.verified,
    stored.baseChecksum, changed, removed);
  state.checksum = saved ? checksum.toString('hex') : '';
  return saved;
}

module.exports = { decode, persist };
