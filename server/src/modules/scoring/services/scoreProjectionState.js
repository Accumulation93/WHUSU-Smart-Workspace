'use strict';

const { createHash } = require('node:crypto');
const model = require('../models/scoreProjection');
const codec = require('./scoreProjectionCodec');

const digest = bytes => createHash('sha256').update(bytes).digest();
const keyOf = (target, rule, template) => target + '||' + rule + '||' + template;
const sameRevision = (a, b) => a && b && a.org === b.org && a.global === b.global;

function completeResult(row) {
  return row && typeof row.hasFinalScore === 'boolean' && Number.isInteger(row.contributorCount)
    && Number.isInteger(row.expectedComponentCount) && Number.isInteger(row.missingComponentCount)
    && (row.hasFinalScore ? Number.isFinite(row.finalScore) && !row.missingComponentCount : row.finalScore === null);
}

// 每次按源记录的真实顺序重建完成情况和授权范围，永不缓存某位管理员可见的答卷名单。
class ScoreProjection {
  constructor(connection, orgId, activityId, source, { data, stored }) {
    this.stored = stored;
    this.writtenTargets = 0;
    this.connection = connection;
    this.orgId = orgId;
    this.activityId = activityId;
    this.revision = source.revision;
    this.manifest = source.manifest;
    this.previous = new Map(data?.targets);
    this.oldFacts = new Map(data?.facts);
    this.verified = !data;
    this.checksum = data ? source.saved.checksum.toString('hex') : '';
    this.offset = 0;
    this.facts = new Map();
    this.reused = new Map();
    this.groups = new Map();
    this.dependencies = new Map();
    this.repair = Boolean(source.saved && sameRevision(source.saved, this.revision));
    this.dirty = data?.damaged || !sameRevision(data?.revision, this.revision) || this.oldFacts.size !== this.manifest.length;
    this.readCount = 0;
  }

  async batch(size) {
    const page = this.manifest.slice(this.offset, this.offset + size);
    this.offset += page.length;
    const missing = [];
    for (const { id, stamp } of page) {
      const old = this.oldFacts.get(id);
      if (old && old.stamp === stamp && old.fact.recordId === id) {
        this.facts.set(id, old);
      } else missing.push(id);
    }
    if (missing.length) this.dirty = true;
    this.readCount += missing.length;
    const records = new Map((await model.changed(this.connection, this.orgId, this.activityId, missing))
      .map(row => [row.id, row]));
    return page.map(({ id, stamp }) => {
      const saved = this.facts.get(id);
      if (saved) return { ...saved.target, id, fact: saved.fact };
      const record = records.get(id);
      if (!record) throw Object.assign(new Error(), { code: 'scoring_source_changed' });
      return { ...record, stamp };
    });
  }

  remember(record, fact) {
    const { target_id, target_assignment_id, target_person_id, target_context_snapshot } = record;
    let context = target_context_snapshot;
    if (typeof context === 'string') {
      try { context = JSON.parse(context); } catch { context = null; }
    }
    // 只对新读到的上下文去除学号，不重复遍历所有已保存答卷的逐题字段。
    const [targetContext, participant] = JSON.parse(JSON.stringify([context, fact.target],
      (key, value) => key === 'studentId' || key === 'student_id' ? undefined : value));
    const target = { target_id, target_assignment_id, target_person_id, target_context_snapshot: targetContext };
    this.facts.set(record.id, { stamp: record.stamp, fact: { ...fact, target: participant }, target });
  }

  // 只把已生效的答卷纳入成绩依赖。补齐最后一份或撤回时，整组的依赖随之变化。
  plan(candidates, mixed, weights, expected, authoritative) {
    const dependencies = new Map();
    const ensure = id => {
      if (!dependencies.has(id)) dependencies.set(id, { inputs: [], groups: new Set(), objectives: [] });
      return dependencies.get(id);
    };
    for (const row of candidates) {
      if (row.requireAll && row.completion.missing) continue;
      const dep = ensure(row.targetId);
      const stamp = this.facts.get(row.recordId).stamp;
      for (const template of row.templates) {
        const key = keyOf(row.targetId, row.ruleId, template.templateId);
        dep.groups.add(key);
        dep.inputs.push([key, row.recordId, stamp, template.weight, mixed.has(row.ruleId + '::' + template.templateId)]);
      }
    }
    for (const item of weights.objectiveItems || []) {
      for (const id of item.targetIds) {
        ensure(id).objectives.push([item.id, item.name, item.categoryName, item.weight, item.scores.get(id) ?? null]);
      }
    }
    if (dependencies.size !== this.previous.size) this.dirty = true;
    for (const [id, dep] of dependencies) {
      // 后台与管理端读取应评模板的顺序不同。只排序权重表副本，保留实际答卷与客观项的次序。
      const plan = [...(expected.get(id) || [])].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
      const key = digest(JSON.stringify([dep.inputs, dep.objectives, authoritative, expected.has(id), plan])).toString('hex');
      this.dependencies.set(id, key);
      const cached = this.previous.get(id);
      if (cached?.key !== key || !completeResult(cached.row) || cached.groups?.length !== dep.groups.size
        || (cached.row.objectiveItems?.length || 0) !== dep.objectives.length
        || !cached.groups.every(g => g && g.targetId === id && Number.isFinite(g.averageScore)
          && Number.isFinite(g.contributionScore) && dep.groups.delete(keyOf(id, g.ruleId, g.templateId)))) {
        this.dirty = true;
        continue;
      }
      this.reused.set(id, cached.row);
      for (const group of cached.groups) this.groups.set(keyOf(id, group.ruleId, group.templateId), group);
    }
  }

  group(key) {
    return this.groups.get(key);
  }

  async persist(result) {
    if (!this.dirty) return false;
    return codec.persist(this, result);
  }
}

async function open(connection, orgId, activityId, verify) {
  const source = await model.read(connection, orgId, activityId);
  const data = await codec.decode(source, orgId, activityId, verify);
  return new ScoreProjection(connection, orgId, activityId, source, data);
}

module.exports = { open, sameRevision };
