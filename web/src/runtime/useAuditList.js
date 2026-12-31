import { onBeforeUnmount, ref } from 'vue';
import copy from '@/locales/zh-CN/index.js';
import { createLocalError, errorText, requireSuccess } from './api.js';
import { auditRequests } from './auditRequests.js';
import { session } from './session.js';

const pageSize = 50;
const readListeners = new Set();

export function notifySubmissionRead(context, read) {
  if (context && context === session.context) readListeners.forEach(listener => listener(read));
}

function confirmsRow(row, read) {
  return row.isUnread && read && row.id === read.id && row.status === read.status
    && row.currentStepIndex === read.currentStepIndex && row.updatedAt === read.updatedAt;
}

export async function openMySubmission(router, origin) {
  const context = session.context;
  const { position } = router.options.history.state;
  const failure = await router.push({ name: 'auditSubmission', params: { id: origin.id } });
  if (failure || context !== session.context) return;
  // Only a direct return to this history entry can reuse its filter and range.
  const stop = router.afterEach((to, from, cancelled) => {
    if (cancelled) return;
    stop();
    if (context === session.context && from.name === 'auditSubmission' && from.params.id === origin.id
        && to.name === 'auditMySubmissions' && router.options.history.state.position === position) {
      to.meta.applicationReturn = origin;
    }
  });
}

export function useAuditList(method, collection, status) {
  const requests = auditRequests();
  const rows = ref([]);
  const loading = ref(true);
  const appending = ref(false);
  const loadNotice = ref('');
  const moreNotice = ref('');
  const hasMore = ref(false);
  let generation = 0;
  let nextOffset = 0;
  let nextSubmissionId;
  let previousContext;
  let previousStatus;
  let pendingReads;

  function applyReceipt(receipt) {
    if (previousContext !== session.context) return;
    pendingReads?.set(receipt.id, receipt);
    const row = rows.value.find(item => confirmsRow(item, receipt));
    if (row) row.isUnread = false;
  }

  if (method === 'listMySubmissions') readListeners.add(applyReceipt);

  onBeforeUnmount(() => {
    readListeners.delete(applyReceipt);
    generation++;
    requests.dispose();
  });

  async function read(append, count = pageSize) {
    if (append && (!hasMore.value || loading.value || appending.value)) return;
    const context = session.context;
    const filter = status?.value;
    if (context !== previousContext || filter !== previousStatus) {
      append = false;
      rows.value = [];
      hasMore.value = false;
      previousContext = context;
      previousStatus = filter;
    }
    const request = ++generation;
    if (method === 'listMySubmissions') pendingReads = new Map();
    const current = () => request === generation && context === session.context;
    const offset = append ? nextOffset : 0;
    loading.value = !append;
    appending.value = append;
    loadNotice.value = '';
    moreNotice.value = '';
    try {
      // A status change can move an application across the page boundary. Check
      // the previous page's extra row and rebuild the visible range at most once.
      const end = offset + Math.ceil(count / pageSize) * pageSize;
      let replace = !append;
      let cursor = offset;
      let expected = append && filter && nextSubmissionId;
      const page = [];
      while (cursor < end) {
        const take = Math.min(99, end - cursor); // API limit: 100 including the extra row.
        const payload = { limit: take + 1, offset: cursor };
        if (filter) payload.status = filter;
        const result = requireSuccess(await requests.call(method, payload), copy.audit.loadFailed);
        if (!current()) return;
        const found = result[collection];
        if (!Array.isArray(found)) throw createLocalError(copy.audit.loadFailed);
        if (expected && found[0]?.id !== expected) {
          if (replace) throw createLocalError(copy.audit.loadFailed);
          replace = true;
          expected = '';
          cursor = 0;
          continue;
        }
        page.push(...found.slice(0, take));
        expected = found[take]?.id;
        cursor += take;
        if (!expected) break;
      }
      const byId = new Map(replace ? [] : rows.value.map(row => [row.id, row]));
      for (const row of page) {
        if (confirmsRow(row, pendingReads?.get(row.id))) row.isUnread = false;
        byId.set(row.id, row);
      }
      rows.value = Array.from(byId.values());
      nextSubmissionId = expected;
      nextOffset = cursor;
      hasMore.value = Boolean(expected);
      return true;
    } catch (error) {
      if (!current()) return;
      if (error.status === 'forbidden' || error.statusCode === 401 || error.statusCode === 403) {
        rows.value = [];
        hasMore.value = false;
      }
      const notice = append && hasMore.value ? moreNotice : loadNotice;
      notice.value = errorText(error, copy.audit.loadFailed);
    } finally {
      if (request === generation) pendingReads = null;
      if (current()) {
        loading.value = false;
        appending.value = false;
      }
    }
  }

  return { rows, loading, appending, loadNotice, moreNotice, hasMore,
    load: () => read(false), loadMore: () => read(true), restore: count => read(false, count) };
}
