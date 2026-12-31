'use strict';

// 只读离散事件的类型、时间戳与源码中的方法名。不接收触摸轨迹、键盘或表单内容。
const types = /^(?:tap|longpress|longtap|change|confirm|cancel|submit)$/;
const ignored = new Set([
  'noop', 'respond', 'onDialogFieldTap', 'onKeyboardTap', 'onKeyboardBackspace',
  'onPhysicalConfirm', 'onKbKey', 'onKbBackspace', 'onKbConfirm'
]);
const fixed = {
  enter: 'page_show', leave: 'page_hide', showDialog: 'change', confirmDialog: 'confirm',
  cancelDialog: 'cancel', requestRejected: 'failure', networkFailure: 'failure'
};
const dashboards = {
  panel: {
    summary: 'scoreBoardSummary', progress: 'scoreBoardProgress', scores: 'scoreBoardScores',
    records: 'scoreBoardRecords', objective: 'scoreBoardObjective', unknown: 'scoreBoardUnknown',
    scorers: 'scoreBoardScorers', tasks: 'scoreBoardTasks', comparison: 'scoreBoardComparison'
  },
  dimension: {
    department: 'compareByDepartment', workGroup: 'compareByWorkGroup',
    identity: 'compareByIdentity', groupName: 'compareByGroup'
  },
  metric: {
    mean: 'compareMean', progress: 'compareProgress', records: 'compareRecords',
    objective: 'compareObjective', scorers: 'compareScorers', tasks: 'compareTasks'
  }
};

// 只接受看板模型校验后的枚举。没有对应名称时不上传标签、位置或筛选值。
function dashboard(section, key) {
  const map = dashboards[section];
  if (map && typeof key === 'string' && Object.prototype.hasOwnProperty.call(map, key)) {
    signal(map[key], 'change');
  }
}
// 自定义组件会向外转发事件，只记录组件内部的原始手势。
const eligible = (type, name, tag) => types.test(type) && !ignored.has(name)
  && /^(?:view|text|button|picker|picker-view|switch|checkbox-group|radio-group|slider|image|scroll-view|cover-view|cover-image|input|textarea|form|icon|navigator|rich-text|canvas)$/.test(tag);

function current() {
  const pages = getCurrentPages();
  return pages[pages.length - 1];
}

function origin() {
  try {
    const page = current();
    return page && { route: page.route };
  } catch (_) { return null; }
}

// 不在模块间共享全局页面装饰器。各分包的声明使用相同的原生 Behavior，队列属于 App 实例。
function signal(action, kind, page, stamp) {
  try {
    const app = getApp();
    if (app && app._operations) app._operations.record(action, kind || fixed[action], page || current(), stamp);
  } catch (_) {}
}

function flush(leaving) {
  try {
    const app = getApp();
    if (app && app._operations) app._operations.flush(leaving);
  } catch (_) {}
}

// 清单在构建时根据每个声明的静态 WXML 方法生成，! 开头表示列出当前声明中需跳过的方法。
function use(selection) {
  const skip = selection[0] === '!';
  const names = new Set((skip ? selection.slice(1) : selection).split(' '));
  function definitionFilter(fields) {
    const methods = fields.methods || fields;
    for (const action of Object.keys(methods)) {
      const fn = methods[action];
      if (typeof fn !== 'function' || names.has(action) === skip || ignored.has(action) || action in fixed) continue;
      methods[action] = function() {
        try {
          const event = arguments[0];
          const delegated = action === 'choose' && this.properties && this.properties.ownerTracksChoice;
          if (!delegated && event && Number.isFinite(event.timeStamp) && typeof event.type === 'string' && types.test(event.type)) {
            const type = event.type;
            const kind = type === 'tap' || type === 'longpress' || type === 'longtap' ? 'tap'
              : type === 'cancel' || type === 'confirm' ? type : 'change';
            signal(action, kind, null, event.timeStamp);
          }
        } catch (_) {}
        return fn.apply(this, arguments);
      };
    }
  }
  return typeof Behavior === 'function' ? Behavior({ definitionFilter }) : { definitionFilter };
}

function create(session, send) {
  const prefix = (Math.random().toString(36).slice(2) + '00000000').slice(0, 8);
  const owners = new WeakMap();
  let sequence = 0;
  let batch;
  function schedule(group, delayed) {
    if (group.timer || group.busy || !group.events.length) return;
    group.timer = setTimeout(() => {
      group.timer = null;
      if (group === batch) flush();
    }, !delayed && group.events.length >= 16 ? 0 : 10000);
  }

  function flush(leaving = false) {
    const group = batch;
    if (!group) return;
    if (leaving) batch = null;
    clearTimeout(group.timer);
    group.timer = null;
    if (!group.events.length || (group.busy && !leaving)) return;
    let events;
    try {
      if (!session.isCurrent(group.session)) return;
      group.busy = true;
      // 未发出的事件保留在队列。网络层已接收的批次不重发，也不触发登录或业务缓存刷新。
      events = group.events.splice(0, 16);
      send(events, () => {
        group.busy = false;
        if (batch === group) schedule(group);
      });
    } catch (_) {
      if (events && group.busy) group.events = events.concat(group.events);
      group.busy = false;
      if (batch === group) schedule(group, true);
    }
  }

  function record(action, kind, page, stamp) {
    const route = page && page.route;
    if (!route || route === 'subpackages/main/pages/login/login'
      || !/^subpackages\/[\w/-]{1,83}$/.test(route) || !/^[a-zA-Z_$][\w$]{0,63}$/.test(action)) return;
    if (!batch || !session.isCurrent(batch.session)) {
      const active = session.getSnapshot();
      if (!active.token || !active.orgId || !active.contextId || !active.role) return;
      batch = { session: active, events: [], marker: {} };
    }
    const group = batch;
    // 切换组织后才卸载的页面仍属于原会话，不能把它的关闭动作记在新账号上。
    if (action === 'enter') {
      if (owners.get(page) === group.marker) return;
      owners.set(page, group.marker);
    } else if (action === 'leave') {
      const previous = owners.get(page);
      owners.delete(page);
      if (previous && previous !== group.marker) return;
    }
    if (stamp !== undefined) {
      if (group.stamp === stamp && group.route === route) return;
      group.stamp = stamp;
      group.route = route;
    }
    const at = Date.now();
    const eventId = 'mp-' + at.toString(36) + '-' + prefix + '-' + (++sequence);
    if (group.events.length >= 128) return;
    group.events.push({ eventId, at, kind, page: route, action });
    if (group.events.length === 16) {
      clearTimeout(group.timer);
      group.timer = null;
    }
    schedule(group);
  }
  return { record, flush };
}

module.exports = { use, create, signal, flush, origin, fixed, eligible, dashboards, dashboard };
