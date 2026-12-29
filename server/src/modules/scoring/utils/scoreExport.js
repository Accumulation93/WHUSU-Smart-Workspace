'use strict';

const { buildWorkbookBuffer, normalizeTableRows } = require('../../../utils/excelFile');

function csvCell(value) {
  if (Number.isFinite(value)) return String(value);
  // 只保护文本，负分仍然是可计算的数字。
  const text = /^[\s\x00-\x1f]*[=+@-]/.test(value) ? "'" + value : value;
  return /[",\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
}

// 旧版小程序即使请求 CSV 也依赖原来的 Excel 文本单元格和文档预览。
async function buildScoringExport(sheetName, publicHeaders, rows, request) {
  const table = [publicHeaders.map(header => header.label)];
  for (const row of rows) table.push(publicHeaders.map(header => row[header.key]));
  if (request.format === 'csv' && request.exportEncoding === 'csv-utf8-bom') {
    const lines = normalizeTableRows(table, { preserveNumbers: true })
      .map(row => row.map(csvCell).join(','));
    return { extension: 'csv', fileContent: '\uFEFF' + lines.join('\r\n') };
  }
  const preserveNumbers = request.format === 'excel' && request.exportEncoding === 'xlsx-numeric';
  const buffer = await buildWorkbookBuffer(sheetName, table, { preserveNumbers });
  return { extension: 'xlsx', fileContent: buffer.toString('base64') };
}

module.exports = { buildScoringExport };
