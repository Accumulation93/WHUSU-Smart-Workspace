// 由 scripts/sync-shared-modules.js 从唯一源生成，请勿直接修改；修改唯一源后重新运行 node scripts/sync-shared-modules.js --write
'use strict';

import optionTool from './scoringScoreOptions.js';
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
  let total = 0;
  for (let i = 0; i < questions.length; i++) {
    const value = values[i];
    const q = questions[i];
    const score = typeof value === 'number' || typeof value === 'string' ? optionTool.parseNumber(value) : null;
    if (score === null || score < q.minValue || score > q.maxValue) return fail(i);
    if (q.scoreOptions && q.scoreOptions.length) {
      if (!q.scoreOptions.includes(score)) return fail(i);
    } else if (Math.round((score - q.startValue) * 100) % Math.round(q.stepValue * 100) !== 0) return fail(i);
    answers.push(score);
    total += score * q.weight;
  }
  return { answers, score: Math.round((total + Math.sign(total) * Number.EPSILON) * 1000) / 1000, invalidIndex: -1 };
}

function buildRows(targets, copy, questions) {
  const columns = questions && questions.length
    ? questions.map((q, i) => copy.questionHeader(i + 1, q.question)) : [copy.score];
  const rows = [[copy.targetCode, copy.targetLabel, ...columns]];
  for (const target of targets) {
    const label = text(target.label);
    rows.push(['T-' + target.id, /^[=+@-]/.test(label) ? "'" + label : label, ...columns.map(() => '')]);
  }
  return rows;
}

function parseRows(table, copy, questions) {
  const reject = error => ({ rows: [], error });
  if (!Array.isArray(table) || !Array.isArray(table[0])) return reject(copy.invalidTable);
  const header = buildRows([], copy, questions)[0];
  if (header.some((name, i) => text(table[0][i]) !== name) || table[0].slice(header.length).some(text)) {
    return reject(copy.invalidTable);
  }
  const seen = new Set();
  const rows = [];
  for (let i = 1; i < table.length; i++) {
    const row = table[i];
    if (!Array.isArray(row) || row.slice(header.length).some(text)) return reject(copy.invalidRow(i + 1));
    const cells = row.slice(2, header.length);
    if (!cells.some(text)) continue;
    const code = text(row[0]);
    const targetId = code.slice(2);
    if (!code.startsWith('T-') || !targetId || targetId.length > 64) return reject(copy.invalidRow(i + 1));
    if (seen.has(targetId)) return reject(copy.duplicateRow(i + 1));
    seen.add(targetId);
    if (questions && questions.length) {
      const parsed = parseAnswers(questions.map((_, n) => cells[n]), questions);
      if (parsed.invalidIndex >= 0) return reject(copy.invalidAnswers(i + 1, parsed.invalidIndex + 1));
      rows.push({ targetId, answers: parsed.answers, score: parsed.score, rowNumber: i + 1 });
    } else {
      const score = parseDecimal(row[2], 1000000);
      if (score === null) return reject(copy.invalidRow(i + 1));
      rows.push({ targetId, score, rowNumber: i + 1 });
    }
  }
  return rows.length ? { rows, error: '' } : reject(copy.invalidTable);
}

const sharedModule = Object.freeze({ buildRows, parseRows, parseDecimal, parseAnswers });

export { buildRows, parseRows, parseDecimal, parseAnswers };
export default sharedModule;
