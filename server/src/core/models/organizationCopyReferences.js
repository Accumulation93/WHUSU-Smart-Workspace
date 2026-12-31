'use strict';

const ID = /^[A-Za-z0-9_-]{1,64}$/;
function invalidReference() {
  const code = 'config_copy_reference';
  throw Object.assign(new Error(code), { code });
}

function emptyReferences(raw) {
  if (raw != null && (typeof raw !== 'object' || Array.isArray(raw) || Object.keys(raw).length)) invalidReference();
  return {};
}

function sortedReferences(raw, limit) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) invalidReference();
  const keys = Object.keys(raw);
  if (keys.length > limit) invalidReference();
  return Object.fromEntries(keys.sort().map(key => {
    if (!ID.test(key) || typeof raw[key] !== 'string' || !ID.test(raw[key])) invalidReference();
    return [key, raw[key]];
  }));
}

// 索引由调用方在锁定目标组织字典后构建，不跨组织或事务复用。
function targetResolver(mapping, indexes) {
  return (kind, token) => {
    const id = mapping[token];
    if (!indexes[kind].has(id)) invalidReference();
    return id;
  };
}

module.exports = { ID, emptyReferences, sortedReferences, targetResolver };
