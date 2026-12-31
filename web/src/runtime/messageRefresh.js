import { onMounted, onBeforeUnmount } from 'vue';

export function useMessageRefresh(refresh, invalidate, poll = refresh) {
  let timer;
  let running;
  let disposed = false;
  async function run(read = refresh) {
    if (disposed || document.hidden || running) return;
    const request = {};
    running = request;
    try { await read(); } finally {
      if (running === request) running = null;
    }
  }
  function visibility() {
    clearInterval(timer);
    if (document.hidden) {
      running = null;
      invalidate();
      return;
    }
    run();
    timer = setInterval(() => run(poll), 30000);
  }
  onMounted(() => {
    document.addEventListener('visibilitychange', visibility);
    if (!document.hidden) timer = setInterval(() => run(poll), 30000);
  });
  onBeforeUnmount(() => {
    disposed = true;
    clearInterval(timer);
    document.removeEventListener('visibilitychange', visibility);
  });
}
