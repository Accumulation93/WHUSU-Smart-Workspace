// 由 scripts/sync-shared-modules.js 从唯一源生成，请勿直接修改；修改唯一源后重新运行 node scripts/sync-shared-modules.js --write
'use strict';

function text(value) {
  return String(value == null ? '' : value).trim();
}

function parseDecimal(value, maximum) {
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  const input = text(value);
  return /^\d+(?:\.\d{1,3})?$/.test(input) && Number(input) <= maximum ? Number(input) : null;
}

function buildRows(targets, copy) {
  const rows = [[copy.targetCode, copy.targetLabel, copy.score]];
  for (const target of targets) {
    const label = text(target.label);
    rows.push(['T-' + target.id, /^[=+@-]/.test(label) ? "'" + label : label, '']);
  }
  return rows;
}

function parseRows(table, copy) {
  const reject = error => ({ rows: [], error });
  if (!Array.isArray(table) || !Array.isArray(table[0])) return reject(copy.invalidTable);
  const header = buildRows([], copy)[0];
  if (header.some((name, i) => text(table[0][i]) !== name) || table[0].slice(3).some(text)) {
    return reject(copy.invalidTable);
  }
  const seen = new Set();
  const rows = [];
  for (let i = 1; i < table.length; i++) {
    const row = table[i];
    if (!Array.isArray(row) || row.slice(3).some(text)) return reject(copy.invalidRow(i + 1));
    if (!text(row[2])) continue;
    const code = text(row[0]);
    const targetId = code.slice(2);
    const score = parseDecimal(row[2], 1000000);
    if (!code.startsWith('T-') || !targetId || targetId.length > 64 || score === null) {
      return reject(copy.invalidRow(i + 1));
    }
    if (seen.has(targetId)) return reject(copy.duplicateRow(i + 1));
    seen.add(targetId);
    rows.push({ targetId, score, rowNumber: i + 1 });
  }
  return rows.length ? { rows, error: '' } : reject(copy.invalidTable);
}

const sharedModule = Object.freeze({ buildRows, parseRows, parseDecimal });

export { buildRows, parseRows, parseDecimal };
export default sharedModule;
