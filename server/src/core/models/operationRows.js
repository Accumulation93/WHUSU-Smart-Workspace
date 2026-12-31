'use strict';

const { currentTransaction, recordChange } = require('../../utils/operationContext');

// 只接收模型挑出的状态字段。以事务对象为键，不能以会被连接池复用的连接本身为键。
function trackLockedRows(entity) {
  const transactions = new WeakMap();

  function remember(connection, id, snapshot) {
    const tx = currentTransaction(connection);
    if (!tx) return;
    let rows = transactions.get(tx);
    if (!rows) {
      rows = new Map();
      transactions.set(tx, rows);
    }
    rows.set(id, snapshot);
  }

  function created(connection, id, after) {
    remember(connection, id, after);
    recordChange({ entity, id, action: 'create', before: { exists: false }, after }, connection);
  }

  function updated(connection, id, result, action, patch) {
    const rows = transactions.get(currentTransaction(connection));
    const before = rows?.get(id);
    if (!before || !result?.affectedRows || result.changedRows === 0) return;
    const after = { ...before };
    for (const [field, value] of Object.entries(patch)) {
      if (value !== undefined) after[field] = value;
    }
    // 同一笔借用可能先改时间、再改状态、再推进步骤。每次记录均接续上次已写入的结果。
    rows.set(id, after);
    recordChange({ entity, id, action, before, after }, connection);
  }

  return { remember, created, updated };
}

module.exports = { trackLockedRows };
