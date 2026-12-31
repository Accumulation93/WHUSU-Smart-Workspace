'use strict';

// 两栏各自合并在途请求。通知回执只会使通知读取失效，不能丢弃已经发出的待办请求。
function readPanels(page, session, only, counts, read) {
  if (page._isPageVisible === false) return Promise.resolve();
  const jobs = [];
  const loading = {};
  if (counts) only = 'notification';
  for (const notification of [false, true]) {
    const prefix = notification ? 'notification' : 'todo';
    if ((only && only !== prefix) || (notification && page._notificationWriting)) continue;
    const key = notification ? '_notificationRead' : '_todoRead';
    const pending = page[key];
    if (pending && pending.current()) {
      jobs.push(pending.promise);
      continue;
    }
    const resume = notification && page._refreshNotificationOnShow;
    if (notification) {
      page._refreshNotificationOnShow = false;
      loading.notificationLoading = !page.data.notifications.length;
      loading.notificationRefreshing = true;
      if (counts) Object.assign(loading, counts);
    } else loading.todoLoading = !page.data.todos.length;
    const request = session.beginRequest(page, prefix + 'Overview');
    const scope = page._scopeVersion;
    const revision = page._messageRevision || 0;
    const entry = {};
    const current = () => page[key] === entry && page._isPageVisible !== false
      && scope === page._scopeVersion && session.isRequestCurrent(page, request)
      && (!notification || revision === (page._messageRevision || 0));
    entry.current = current;
    page[key] = entry;
    entry.promise = (async () => {
      try { await read(notification, current, resume); }
      finally { if (page[key] === entry) page[key] = null; }
    })();
    jobs.push(entry.promise);
  }
  if (Object.keys(loading).length) page.setData(loading);
  return Promise.all(jobs);
}

function retryPanel(data) {
  const todo = data.todoError || data.todoPartial;
  const notification = data.notificationError || data.notificationPartial;
  if (todo && !notification) return 'todo';
  if (notification && !todo) return 'notification';
  return '';
}

// 后台切回时沿用写入标识，禁止重复提交。原回执已不属于当前页面时，只按当前范围补读。
async function writeNotification(page, session, request, send, refresh) {
  const snapshot = session.getSnapshot();
  const pending = { interrupted: false };
  page._notificationWriting = pending;
  page._notificationFingerprint = '';
  try {
    return await send(request);
  } finally {
    if (page._notificationWriting === pending) {
      page._notificationWriting = null;
      if (pending.interrupted && session.isCurrent(snapshot)) {
        if (page._isPageVisible) await refresh(page);
        else page._refreshNotificationOnShow = true;
      }
    }
  }
}

module.exports = { readPanels, retryPanel, writeNotification };
