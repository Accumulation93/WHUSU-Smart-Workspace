<template>
  <div ref="rail" class="compact-choice-strip" @focusin="revealChoice" @click="revealChoice">
    <slot />
  </div>
</template>

<script setup>
import { nextTick, ref, watch } from 'vue';

const props = defineProps({ filtered: Boolean });
const rail = ref(null);
watch(() => props.filtered, filtered => {
  if (!filtered && rail.value && !rail.value.contains(document.activeElement)) rail.value.scrollLeft = 0;
}, { flush: 'post' });

async function revealChoice(event) {
  const strip = event.currentTarget;
  const choice = event.target.closest('button');
  if (!choice || (event.type === 'focusin' && !choice.matches(':focus-visible'))) return;
  await nextTick();
  if (!strip.contains(choice)) return;
  const box = choice.getBoundingClientRect();
  const viewport = strip.getBoundingClientRect();
  const inset = parseFloat(getComputedStyle(strip).paddingLeft);
  if (box.left < viewport.left + inset) strip.scrollLeft += box.left - viewport.left - inset;
  else if (box.right > viewport.right - inset) strip.scrollLeft += box.right - viewport.right + inset;
}
</script>

<style scoped>
.compact-choice-strip {
  display: flex;
  align-items: center;
  gap: var(--ui-inline-gap);
  min-width: 0;
  padding: var(--ui-label-gap);
  overflow-x: auto;
}
.compact-choice-strip > :slotted(button) { flex: none; max-width: 100%; text-wrap: balance; }
</style>
