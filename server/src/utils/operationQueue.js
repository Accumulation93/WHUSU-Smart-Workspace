'use strict';

const { outsideAudit } = require('./operationContext');
const { detached } = require('./requestWork');

// 与请求的事务和只读缓存隔离。每个实例最多占用一条写连接，队满优先保留关键变更。
function createQueue(insert, alert, { limit = 2048, wait = 150, retry = 250 } = {}) {
  const pending = [];
  let timer, active, closing = false;
  let failures = 0;
  function schedule(ms) {
    if (timer || active || closing) return;
    outsideAudit(() => detached(() => {
      timer = setTimeout(() => {
        timer = null;
        start();
      }, ms);
      timer.unref();
    }));
  }
  function enqueue(event) {
    if (pending.length >= limit || (event.kind !== 'critical' && pending.length >= limit * 0.875)) {
      alert('capacity', [event]);
      return false;
    }
    pending.push(event);
    schedule(pending.length >= 50 ? 0 : wait);
    return true;
  }
  async function flush() {
    const events = pending.slice(0, 50);
    try {
      await insert(events);
      pending.splice(0, events.length);
      failures = 0;
    } catch {
      // 保留原批次，用服务端追踪号和事件类别消除重复。持续失败时明确告警，绝不递归写流水。
      failures++;
      if (failures === 1) alert('retry', events);
      if (failures >= 4 || closing) {
        alert('failed', events);
        pending.splice(0, events.length);
        failures = 0;
      }
    }
  }
  function start() {
    if (!active && pending.length) {
      active = outsideAudit(() => detached(() => flush().finally(() => {
        active = null;
        if (pending.length) schedule(failures ? retry * 2 ** (failures - 1) : 0);
      })));
    }
    return active;
  }
  async function drain() {
    closing = true;
    clearTimeout(timer);
    while (pending.length || active) await start();
  }
  return { enqueue, drain };
}

module.exports = { createQueue };
