<template>
  <Teleport to="body">
    <div class="dialog-layer" :class="{ 'dialog-layer-compact': short && compactHeading }" :style="viewportStyle" @click.self="close">
      <section ref="panel" class="dialog glass-dialog" :class="{ 'glass-dialog-compact': compact, 'glass-dialog-short': short }" role="dialog" aria-modal="true" :aria-label="title" tabindex="-1">
        <header class="dialog-header">
          <span ref="heading" class="dialog-heading stack-tight" :class="{ 'dialog-heading-limited': compactHeading }" :tabindex="headingOverflow ? 0 : undefined"><span v-if="eyebrow" class="dialog-eyebrow">{{ eyebrow }}</span><span class="dialog-title">{{ title }}</span></span>
          <button type="button" class="btn-quiet" :disabled="busy" @click="close">{{ ui.close }}</button>
        </header>
        <div v-if="$slots.toolbar" :class="short || scrollToolbar ? 'dialog-body' : 'dialog-contents'">
          <div class="dialog-toolbar"><slot name="toolbar" /></div>
          <div :class="short || scrollToolbar ? 'dialog-contents' : 'dialog-body'"><slot /></div>
        </div>
        <div v-else class="dialog-body"><slot /></div>
        <footer v-if="$slots.footer" class="dialog-footer"><slot name="footer" /></footer>
      </section>
    </div>
  </Teleport>
</template>

<script>
const stack = [];
let previousOverflow = '';
</script>
<script setup>
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import ui from '@/locales/zh-CN/shared/personnelPicker.js';
const props = defineProps({ title: { type: String, required: true }, eyebrow: String, busy: Boolean, compact: Boolean, scrollToolbar: Boolean, compactHeading: Boolean });
const emit = defineEmits(['close']);
const panel = ref(null);
const heading = ref(null);
const headingOverflow = ref(false);
let headingObserver;
const viewport = window.visualViewport;
const viewportStyle = ref({});
const short = ref(false);
function revealField(body, field) {
  const bounds = body.getBoundingClientRect();
  const rect = field.getBoundingClientRect();
  if (rect.top < bounds.top || rect.height > bounds.height) body.scrollTop += rect.top - bounds.top;
  else if (rect.bottom > bounds.bottom) body.scrollTop += rect.bottom - bounds.bottom;
}

watch(() => short.value || props.scrollToolbar, async () => {
  const previous = panel.value?.querySelector('.dialog-body');
  const anchor = previous?.querySelector('[data-dialog-anchor]');
  if (!anchor || stack.at(-1) !== identity) return;
  const field = document.activeElement;
  const bounds = previous.getBoundingClientRect();
  const rect = previous.contains(field) ? field.getBoundingClientRect() : null;
  const visible = rect && rect.top < bounds.bottom && rect.bottom > bounds.top;
  const offset = bounds.top - anchor.getBoundingClientRect().top;
  const atEnd = previous.scrollTop > 0 && previous.scrollTop + previous.clientHeight >= previous.scrollHeight - 1;
  await nextTick();
  const body = anchor.closest('.dialog-body');
  if (!body || body === previous || !anchor.isConnected || stack.at(-1) !== identity) return;
  if (atEnd) body.scrollTop = body.scrollHeight;
  else if (offset > 0) body.scrollTop += anchor.getBoundingClientRect().top - body.getBoundingClientRect().top + offset;
  if (visible && field === document.activeElement && body.contains(field)) revealField(body, field);
});

function fitViewport() {
  const active = viewport && viewport.scale === 1;
  const height = active ? Math.min(viewport.height, window.innerHeight) : window.innerHeight;
  const top = active ? viewport.offsetTop : 0;
  const focus = document.activeElement;
  const scroller = focus?.closest('[data-dialog-anchor]')?.closest('.dialog-body');
  const scrolledAway = scroller && scroller.scrollTop > 0 &&
    focus.getBoundingClientRect().bottom <= scroller.getBoundingClientRect().top;
  short.value = height <= 480;
  viewportStyle.value = { top: top + 'px', height: height + 'px' };
  nextTick(() => {
    const field = document.activeElement;
    const body = panel.value?.querySelector('.dialog-body');
    if (stack.at(-1) !== identity || !body?.contains(field) || !field.matches('input,textarea,select,[contenteditable="true"]')) return;
    if (scrolledAway && field === focus) return;
    revealField(body, field);
  });
}
const identity = {};
let previousFocus;
function close() { if (!props.busy) emit('close'); }
function keyboard(event) {
  if (stack.at(-1) !== identity) return;
  if (event.key === 'Escape') { event.preventDefault(); close(); }
  if (event.key !== 'Tab') return;
  const elements = [...panel.value.querySelectorAll('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex="0"]')]
    .filter(element => element.getClientRects().length);
  if (!elements.length) { event.preventDefault(); panel.value.focus(); return; }
  const first = elements[0];
  const last = elements.at(-1);
  if (event.shiftKey && (document.activeElement === first || document.activeElement === panel.value)) {
    event.preventDefault(); last.focus();
  } else if (!event.shiftKey && (document.activeElement === last || document.activeElement === panel.value)) {
    event.preventDefault(); first.focus();
  }
}
onMounted(async () => {
  fitViewport();
  const measure = () => {
    const node = heading.value;
    headingOverflow.value = !!node && node.scrollHeight > node.clientHeight + 1;
  };
  measure();
  headingObserver = new ResizeObserver(measure);
  headingObserver.observe(heading.value);
  headingObserver.observe(heading.value.querySelector('.dialog-title'));
  window.addEventListener('resize', fitViewport);
  viewport?.addEventListener('resize', fitViewport);
  viewport?.addEventListener('scroll', fitViewport);
  previousFocus = document.activeElement;
  if (!stack.length) { previousOverflow = document.body.style.overflow; document.body.style.overflow = 'hidden'; }
  stack.push(identity);
  document.addEventListener('keydown', keyboard);
  await nextTick();
  panel.value?.focus();
});
onBeforeUnmount(() => {
  headingObserver?.disconnect();
  window.removeEventListener('resize', fitViewport);
  viewport?.removeEventListener('resize', fitViewport);
  viewport?.removeEventListener('scroll', fitViewport);
  document.removeEventListener('keydown', keyboard);
  const index = stack.indexOf(identity);
  if (index >= 0) stack.splice(index, 1);
  if (!stack.length) document.body.style.overflow = previousOverflow;
  if (previousFocus?.isConnected) previousFocus.focus();
});
</script>

<style scoped>
.dialog-layer-compact { padding-block: var(--ui-label-gap); }
.glass-dialog { overflow: hidden; max-height: 100%; }
.glass-dialog-compact { max-width: var(--ui-dialog-compact-max-width); }
.dialog-body { overscroll-behavior: contain; }
.dialog-contents { display: contents; }
.dialog-body > :deep(*), .dialog-body > .dialog-contents > :deep(*) { flex-shrink: 0; }
.dialog-heading { min-width: 0; font-size: var(--ui-dialog-title-size); line-height: var(--ui-leading-heading); max-height: 4lh; overflow-y: auto; overscroll-behavior: contain; }
.dialog-header > .btn-quiet { flex: none; }
.dialog-eyebrow { color: var(--ui-blue-700); font-size: var(--ui-type-caption); }
.glass-dialog-short { padding-block: var(--ui-inline-gap); gap: var(--ui-inline-gap); }
.glass-dialog-short .dialog-heading, .dialog-heading-limited { max-height: 2lh; }
.dialog-heading:focus-visible { outline: 2px solid var(--ui-blue-700); outline-offset: -2px; }
</style>
