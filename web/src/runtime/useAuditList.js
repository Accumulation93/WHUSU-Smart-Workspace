import { onBeforeUnmount, ref } from 'vue';
import copy from '@/locales/zh-CN/index.js';
import { createLocalError, errorText, requireSuccess } from './api.js';
import { auditRequests } from './auditRequests.js';
import { session } from './session.js';

const pageSize = 50;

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
  let previousContext;
  let previousStatus;

  onBeforeUnmount(() => {
    generation++;
    requests.dispose();
  });

  async function read(append) {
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
    const current = () => request === generation && context === session.context;
    const offset = append ? nextOffset : 0;
    loading.value = !append;
    appending.value = append;
    loadNotice.value = '';
    moreNotice.value = '';
    try {
      // These endpoints have no total. Peek one row ahead without consuming it.
      const payload = { limit: pageSize + 1, offset };
      if (filter) payload.status = filter;
      const result = requireSuccess(await requests.call(method, payload), copy.audit.loadFailed);
      if (!current()) return;
      const found = result[collection];
      if (!Array.isArray(found)) throw createLocalError(copy.audit.loadFailed);
      const page = found.slice(0, pageSize);
      const byId = new Map(append ? rows.value.map(row => [row.id, row]) : []);
      for (const row of page) byId.set(row.id, row);
      rows.value = Array.from(byId.values());
      nextOffset = offset + page.length;
      hasMore.value = found.length > pageSize;
    } catch (error) {
      if (!current()) return;
      if (error.status === 'forbidden' || error.statusCode === 401 || error.statusCode === 403) {
        rows.value = [];
        hasMore.value = false;
      }
      const notice = append && hasMore.value ? moreNotice : loadNotice;
      notice.value = errorText(error, copy.audit.loadFailed);
    } finally {
      if (current()) {
        loading.value = false;
        appending.value = false;
      }
    }
  }

  return { rows, loading, appending, loadNotice, moreNotice, hasMore, load: () => read(false), loadMore: () => read(true) };
}
