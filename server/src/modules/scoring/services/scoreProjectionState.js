'use strict';

const { createHash, timingSafeEqual } = require('node:crypto');
const { promisify } = require('node:util');
const { deflate, inflate } = require('node:zlib');
const model = require('../models/scoreProjection');

const compress = promisify(deflate);
const decompress = promisify(inflate);
const digest = bytes => createHash('sha256').update(bytes).digest();
const keyOf = (target, rule, template) => target + '||' + rule + '||' + template;
const sameRevision = (a, b) => a && b && a.org === b.org && a.global === b.global;

async function decode(saved, orgId, activityId) {
  if (!saved) return null;
  try {
    if (!timingSafeEqual(digest(saved.payload), saved.checksum)) return null;
    const bytes = await decompress(saved.payload, { maxOutputLength: 64 * 1024 * 1024 });
    const data = JSON.parse(bytes.toString());
    if (data.orgId !== orgId || data.activityId !== activityId || data.format !== model.FORMAT
      || !sameRevision(data.revision, saved) || !Array.isArray(data.facts) || !Array.isArray(data.targets)) return null;
    const required = new Map(data.requirements);
    for (const [, row] of data.facts) {
      row.fact.required = required.get(row.fact.completionKey);
      const { target, targetId, templates, signatures, questionCount } = row.fact;
      if (!Array.isArray(row.fact.required) || !row.target || !target || target.participantId !== targetId
        || !Array.isArray(templates) || !templates.length || !Array.isArray(signatures)
        || signatures.length !== templates.length || !Number.isInteger(questionCount)
        || templates.reduce((n, item) => n + item.questionAnswers.length, 0) !== questionCount) return null;
    }
    return data;
  } catch { return null; }
}

function completeResult(row) {
  return row && typeof row.hasFinalScore === 'boolean' && Number.isInteger(row.contributorCount)
    && Number.isInteger(row.expectedComponentCount) && Number.isInteger(row.missingComponentCount)
    && (row.hasFinalScore ? Number.isFinite(row.finalScore) && !row.missingComponentCount : row.finalScore === null);
}

// 每次按源记录的真实顺序重建完成情况和授权范围，永不缓存某位管理员可见的答卷名单。
class ScoreProjection {
  constructor(connection, orgId, activityId, source, data) {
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
    this.dirty = !sameRevision(data?.revision, this.revision) || this.oldFacts.size !== this.manifest.length;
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
      const key = digest(JSON.stringify([dep.inputs, dep.objectives, authoritative, expected.has(id),
        [...(expected.get(id) || [])]])).toString('hex');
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
    const targets = new Map();
    for (const [id, row] of result.finalScoreMap) {
      targets.set(id, { key: this.dependencies.get(id), row, groups: [] });
    }
    for (const group of result.calculationGroups) targets.get(group.targetId).groups.push(group);
    // 相同评分人的整组名单只存一份，避免 N 份答卷各自序列化 N 个必评人。
    const requirements = new Map();
    const facts = [];
    for (const [id, row] of this.facts) {
      const { required, ...fact } = row.fact;
      requirements.set(fact.completionKey, required);
      facts.push([id, { stamp: row.stamp, fact, target: row.target }]);
    }
    const encoded = JSON.stringify({
      orgId: this.orgId, activityId: this.activityId, revision: this.revision,
      format: model.FORMAT, requirements: [...requirements], facts, targets: [...targets]
    });
    const payload = await compress(encoded, { level: 1 });
    const checksum = digest(payload);
    this.checksum = checksum.toString('hex');
    return model.save(this.orgId, this.activityId, this.revision, checksum, payload, this.verified);
  }
}

async function open(connection, orgId, activityId, verify) {
  const source = await model.read(connection, orgId, activityId);
  const data = verify ? null : await decode(source.saved, orgId, activityId);
  return new ScoreProjection(connection, orgId, activityId, source, data);
}

module.exports = { open, sameRevision };
