import { onBeforeUnmount, onMounted } from 'vue';

const fields = 'input:is(:not([type]), [type="text"], [type="password"], [type="email"], [type="number"], [type="tel"], [type="search"], [type="url"]), textarea, [contenteditable="true"]';

export function usePageFieldViewport() {
  const viewport = window.visualViewport;
  if (!viewport) return;
  let field;
  let frame;
  let origin;

  function release() {
    if (!origin) return;
    document.documentElement.style.removeProperty('--ui-page-keyboard-space');
    if (field?.isConnected && origin.width === window.innerWidth) {
      window.scrollTo({ top: origin.top, behavior: 'instant' });
    }
    origin = null;
  }

  function fit() {
    frame = 0;
    if (document.activeElement !== field) {
      release();
      field = null;
      viewport.removeEventListener('resize', schedule);
      viewport.removeEventListener('scroll', schedule);
      return;
    }
    const space = Math.round(window.innerHeight - viewport.height);
    if (viewport.scale !== 1 || space <= 0) {
      release();
      return;
    }
    origin ??= { top: window.scrollY, width: window.innerWidth };
    document.documentElement.style.setProperty('--ui-page-keyboard-space', space + 'px');
    const gap = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--ui-inline-gap'));
    const bar = document.querySelector('.shell-bar')?.getBoundingClientRect().bottom || 0;
    const top = Math.max(viewport.offsetTop, bar) + gap;
    const bottom = viewport.offsetTop + viewport.height - gap;
    const rect = field.getBoundingClientRect();
    const shift = rect.top < top || rect.height > bottom - top ? rect.top - top : Math.max(0, rect.bottom - bottom);
    if (Math.abs(shift) >= 1) window.scrollBy({ top: shift, behavior: 'instant' });
  }

  function schedule() {
    if (!frame) frame = requestAnimationFrame(fit);
  }

  function focus(event) {
    const node = event.target;
    if (!node.matches(fields) || node.inputMode === 'none' || node.closest('[role="dialog"]') || node.readOnly) return;
    if (!field) {
      viewport.addEventListener('resize', schedule);
      viewport.addEventListener('scroll', schedule);
    }
    field = node;
    schedule();
  }

  function blur(event) {
    if (field === event.target) schedule();
  }

  onMounted(() => {
    document.addEventListener('focusin', focus);
    document.addEventListener('focusout', blur);
  });
  onBeforeUnmount(() => {
    cancelAnimationFrame(frame);
    document.removeEventListener('focusin', focus);
    document.removeEventListener('focusout', blur);
    viewport.removeEventListener('resize', schedule);
    viewport.removeEventListener('scroll', schedule);
    release();
  });
}
