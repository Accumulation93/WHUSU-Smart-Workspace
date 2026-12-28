'use strict';

// [] 只表示成功读到空签名库。无效或重复的行不能作为可点选的模板。
function readSignatureTemplates(result) {
  if (!result || result.status !== 'success' || !Array.isArray(result.signatures)) return null;
  const ids = new Set();
  for (const row of result.signatures) {
    if (!row || typeof row.id !== 'string' || !row.id.trim() || ids.has(row.id)) return null;
    ids.add(row.id);
  }
  return result.signatures;
}

module.exports = { readSignatureTemplates };
