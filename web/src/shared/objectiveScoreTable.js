// 由 scripts/sync-shared-modules.js 从唯一源生成，请勿直接修改；修改唯一源后重新运行 node scripts/sync-shared-modules.js --write
'use strict';

import optionTool from './scoringScoreOptions.js';
import scoreArithmetic from './scoreArithmetic.js';
function text(value) {
  return String(value == null ? '' : value).trim();
}

function parseDecimal(value, maximum) {
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  const input = text(value);
  return /^\d+(?:\.\d{1,3})?$/.test(input) && Number(input) <= maximum ? Number(input) : null;
}

function parseAnswers(values, questions) {
  const fail = invalidIndex => ({ answers: [], score: null, invalidIndex });
  if (!Array.isArray(values) || !Array.isArray(questions) || !questions.length || values.length !== questions.length) return fail(0);
  const answers = [];
  const total = scoreArithmetic.createScoreSum();
  for (let i = 0; i < questions.length; i++) {
    const value = values[i];
    const q = questions[i];
    const score = typeof value === 'number' || typeof value === 'string' ? optionTool.parseNumber(value) : null;
    const weight = Number(q && q.weight);
    if (score === null || !Number.isFinite(weight) || weight <= 0 || score < q.minValue || score > q.maxValue) return fail(i);
    if (q.scoreOptions && q.scoreOptions.length) {
      if (!q.scoreOptions.includes(score)) return fail(i);
    } else if (Math.round((score - q.startValue) * 100) % Math.round(q.stepValue * 100) !== 0) return fail(i);
    answers.push(score);
    total.add(score, weight);
  }
  return { answers, score: total.value(), invalidIndex: -1 };
}

// 名单列逐项导出，不能回退到可能包含内部标识的 label。避免电子表格将名称、题目解释成公式。
function safeCell(value) {
  const cell = text(value).replace(/\r\n?/g, '\n');
  return /^[=+@-]/.test(cell) ? "'" + cell : cell;
}

function entryType(target, copy) {
  return Object.prototype.hasOwnProperty.call(copy.sourceTypes, target.sourceType)
    ? copy.sourceTypes[target.sourceType] : copy.customEntry;
}

// 派生任务的候选已按当前录入人裁剪。人事调整不改变评分版本，不能再用旧名单取交集。
// 独立配置项的管理员可能收到完整目录，仍须在录入时按手工选定的范围筛选。
function entryScopeMatches(item, targets) {
  if (!item.ruleId || item.scope !== 'selected') return true;
  const ids = new Set(item.targetIds);
  return ids.size === targets.length && targets.every(row => ids.delete(row.id)
    && (!item.scopeField || text(row[item.scopeField]) === item.scopeLabel));
}

function refreshedEntry(items, item, targets) {
  const latest = items.find(row => row.id === item.id && row.activityId === item.activityId);
  return latest && latest.ruleId === item.ruleId && latest.canImport && latest.revision === item.revision
    && latest.locked === item.locked && entryScopeMatches(latest, targets) ? latest : null;
}

// 分数共用同一版本。遇到版本冲突时仅接受同一份任务的新版本，不能把旧答案套进另一份题目或名单。
function sameEntryTask(item, latest, activity, nextActivity, data) {
  if (!nextActivity || nextActivity.locked || nextActivity.id !== activity.id || nextActivity.targetKind !== activity.targetKind
    || !latest || !latest.canImport || latest.locked || !Number.isSafeInteger(latest.revision)
    || latest.revision <= item.revision || latest.revision !== data.revision) return false;
  const fields = ['id', 'activityId', 'ruleId', 'clauseId', 'categoryId', 'name', 'templateId', 'templateSignature', 'scope', 'weight'];
  if (fields.some(key => latest[key] !== item[key])
    || JSON.stringify(latest.questions || []) !== JSON.stringify(item.questions || [])) return false;
  const ids = new Set(item.targetIds);
  return Array.isArray(latest.targetIds) && ids.size === latest.targetIds.length
    && latest.targetIds.every(id => ids.delete(id)) && entryScopeMatches(latest, data.targets);
}

// 只复用已核实的原行。单人录入从原名单取核对码，批量录入复查每条已解析行的核对码。
function reviewEntryRows(rows, targets, manualTarget) {
  const byId = new Map(targets.map(row => [row.id, row]));
  const entries = [];
  let overwritten = 0;
  for (const row of rows) {
    const target = byId.get(row.targetId);
    const code = manualTarget ? manualTarget.matchCode : row.matchCode;
    if (!target || !/^R[A-F0-9]{16}$/.test(code) || target.matchCode !== code) return null;
    if (target.score != null) overwritten++;
    entries.push({ ...target, incoming: row.score, incomingAnswers: row.answers });
  }
  return { entries, overwritten };
}

function entryRows(targets, copy, targetKind) {
  return targets.map(row => ({
    ...row,
    entryTypeLabel: targetKind === 'object' ? entryType(row, copy) : '',
    entryLabel: row.name || row.label
  }));
}

function columns(copy, questions, targetKind) {
  const labels = targetKind === 'object'
    ? [copy.entryName, copy.entryType, copy.groupName, copy.description, copy.matchCode]
    : [copy.memberName, copy.department, copy.workGroup, copy.identity, copy.workNature, copy.description, copy.matchCode];
  const scores = questions && questions.length
    ? questions.map((q, i) => safeCell(questions.length === 1 && text(q.question) && !labels.includes(text(q.question))
      ? q.question : copy.questionHeader(i + 1, q.question))) : [copy.score];
  return { header: labels.concat(scores), offset: labels.length };
}

function details(target, copy, targetKind) {
  const fields = targetKind === 'object'
    ? [target.name, entryType(target, copy), target.groupName]
    : [target.name, target.department, target.workGroup || target.work_group,
      target.identity || target.identityCategory, target.assignmentNatureLabel];
  return fields.concat(target.description, target.matchCode).map(safeCell);
}

function buildRows(targets, copy, questions, targetKind) {
  const { header, offset } = columns(copy, questions, targetKind);
  const blanks = header.slice(offset).map(() => '');
  const codes = new Set();
  const rows = [header];
  for (const target of targets) {
    if (!text(target.name)) throw new Error(copy.missingName);
    if (!/^R[A-F0-9]{16}$/.test(target.matchCode) || codes.has(target.matchCode)) throw new Error(copy.missingMatchCode);
    codes.add(target.matchCode);
    rows.push(details(target, copy, targetKind).concat(blanks));
  }
  return rows;
}

function parseRows(table, copy, questions, targets, targetKind) {
  const reject = error => ({ rows: [], error });
  if (!Array.isArray(table) || !Array.isArray(table[0])) return reject(copy.invalidTable);
  const { header, offset } = columns(copy, questions, targetKind);
  if (header.some((name, i) => text(table[0][i]) !== name) || table[0].slice(header.length).some(text)) {
    return reject(copy.invalidTable);
  }
  // 核对码只在当前有权录入的名单里查找；同码、错表、岗位变更均不按行号或姓名猜测。
  const directory = new Map();
  for (const target of targets || []) {
    const code = target.matchCode;
    if (!/^R[A-F0-9]{16}$/.test(code)) return reject(copy.missingMatchCode);
    directory.set(code, directory.has(code) ? null : target);
  }
  const seen = new Set();
  const rows = [];
  for (let i = 1; i < table.length; i++) {
    const row = table[i];
    if (!Array.isArray(row) || row.slice(header.length).some(text)) return reject(copy.invalidRow(i + 1));
    const cells = row.slice(offset, header.length);
    if (!cells.some(text)) continue;
    const matchCode = text(row[offset - 1]);
    const target = directory.get(matchCode);
    if (target === null) return reject(copy.ambiguousRow(i + 1));
    if (!target || !target.id || !text(target.name) ||
      details(target, copy, targetKind).some((expected, j) => text(row[j]).replace(/\r\n?/g, '\n') !== expected)) {
      return reject(copy.outOfScope(i + 1));
    }
    const targetId = target.id;
    if (seen.has(targetId)) return reject(copy.duplicateRow(i + 1));
    seen.add(targetId);
    if (questions && questions.length) {
      const parsed = parseAnswers(questions.map((_, n) => cells[n]), questions);
      if (parsed.invalidIndex >= 0) return reject(copy.invalidAnswers(i + 1, parsed.invalidIndex + 1));
      rows.push({ targetId, matchCode, answers: parsed.answers, score: parsed.score, rowNumber: i + 1 });
    } else {
      const score = parseDecimal(cells[0], 1000000);
      if (score === null) return reject(copy.invalidRow(i + 1));
      rows.push({ targetId, matchCode, score, rowNumber: i + 1 });
    }
  }
  return rows.length ? { rows, error: '' } : reject(copy.invalidTable);
}

const sharedModule = Object.freeze({ buildRows, parseRows, parseDecimal, parseAnswers, entryRows, entryScopeMatches, refreshedEntry, sameEntryTask, reviewEntryRows });

export { buildRows, parseRows, parseDecimal, parseAnswers, entryRows, entryScopeMatches, refreshedEntry, sameEntryTask, reviewEntryRows };
export default sharedModule;
