<template>
  <aside ref="surface" class="score-controls" :class="question.isDiscrete ? 'score-pager' : 'score-keyboard'" :aria-label="question.isDiscrete ? ui.copy_ad5ba99be4 : ui.copy_acc0866449">
    <button v-if="collapsed" type="button" class="btn btn-secondary keyboard-expand" :disabled="disabled" @click="$emit('expand')">⌨ {{ ui.copy_fa906e8178 }} ▲</button>
    <template v-else>
      <div class="keyboard-row keyboard-navigation">
        <button type="button" class="btn btn-secondary" :disabled="disabled || index <= 0" @click="$emit('navigate', -1)"><span class="key-symbol">◀</span>{{ ui.copy_e00c90cadd }}</button>
        <output class="keyboard-value ui-static-badge">{{ unknown ? extension.unknownRatio.fill.selected : value === '' ? ui.questionNumber.replace('{index}', index + 1) : ui.scoreValue.replace('{value}', value) }}</output>
        <button type="button" class="btn btn-primary" :disabled="disabled || index >= count - 1" @click="$emit('navigate', 1)">{{ ui.copy_2699b9317a }}<span class="key-symbol">▶</span></button>
      </div>
      <template v-if="!question.isDiscrete">
        <div class="keyboard-row keyboard-actions">
          <button v-if="scores.length" type="button" class="btn btn-secondary keyboard-toggle" role="switch" :aria-checked="mode === 'quick'" :disabled="disabled" @click="mode = mode === 'quick' ? 'numpad' : 'quick'"><span aria-hidden="true" class="keyboard-toggle-track"><span /></span>{{ ui.copy_acc0866449 }}</button>
          <span v-else />
          <button type="button" class="btn btn-primary" :disabled="disabled" @click="$emit('submit')">{{ ui.copy_e507a2cd28 }}<span class="key-symbol">✓</span></button>
          <button type="button" class="btn btn-secondary" :disabled="disabled" @click="$emit('collapse')"><span class="key-symbol">▼</span>{{ ui.copy_8ec888d575 }}</button>
        </div>
        <div v-if="mode === 'quick' && scores.length" class="keyboard-quick">
          <div v-for="(row, rowIndex) in scoreRows" :key="rowIndex" class="keyboard-row">
            <button v-for="score in row" :key="score" type="button" class="btn btn-secondary" :disabled="disabled" @click="$emit('quick', score)">{{ score }}</button>
          </div>
        </div>
        <div v-else class="keyboard-numpad">
          <button v-for="key in digits" :key="key" type="button" class="btn btn-secondary" :disabled="disabled" @click="$emit('input', key)">{{ key }}</button>
          <div class="keyboard-edit-keys">
            <button v-if="allowsNegativeScore(question)" type="button" class="btn btn-secondary" :disabled="disabled"
              :aria-label="extension.scoreKeyboard.toggleSign" @click="$emit('input', '-')">{{ extension.scoreKeyboard.signKey }}</button>
            <button v-for="key in editKeys" :key="key" type="button" class="btn btn-secondary" :disabled="disabled" @click="$emit('input', key)">{{ key === 'backspace' ? '⌫' : key }}</button>
          </div>
        </div>
      </template>
    </template>
  </aside>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import ui from '@/locales/zh-CN/shared/generated/subpackages/scoring/pages/score/score.js';
import extension from '@/locales/zh-CN/shared/scoringExtension.js';
import { allowsNegativeScore, quickScores } from '@/runtime/scoringInput.js';
const props = defineProps({ question: { type: Object, required: true }, value: { type: String, default: '' }, index: Number, count: Number, collapsed: Boolean, disabled: Boolean, unknown: Boolean });
const emit = defineEmits(['navigate', 'submit', 'collapse', 'expand', 'quick', 'input', 'height']);
const surface = ref(null);
const mode = ref('quick');
const scores = computed(() => quickScores(props.question));
const digits = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
const editKeys = ['.', '0', 'backspace'];
const scoreRows = computed(() => {
  const count = Math.ceil(scores.value.length / 5);
  if (!count) return [];
  const base = Math.floor(scores.value.length / count);
  const remainder = scores.value.length % count;
  let position = 0;
  return Array.from({ length: count }, (_, index) => {
    const size = base + (index < remainder ? 1 : 0);
    const row = scores.value.slice(position, position + size); position += size; return row;
  });
});
watch(scores, values => { if (!values.length) mode.value = 'numpad'; }, { immediate: true });
let observer;
onMounted(() => { observer = new ResizeObserver(() => emit('height', surface.value?.getBoundingClientRect().height || 0)); observer.observe(surface.value); });
onBeforeUnmount(() => { observer?.disconnect(); emit('height', 0); });
</script>

<style scoped>
.score-controls { position: fixed; inset-inline: 0; bottom: var(--score-inset-bottom); z-index: 80; background: var(--ui-score-keyboard-bg); border: var(--ui-score-keyboard-border); box-shadow: var(--ui-score-keyboard-shadow); backdrop-filter: var(--ui-surface-blur); padding-bottom: env(safe-area-inset-bottom); max-height: calc((100dvh - var(--score-inset-bottom)) / 2); display: flex; flex-direction: column; overflow-y: auto; }
.score-controls > .keyboard-row, .keyboard-expand { flex: none; }
.keyboard-quick, .keyboard-numpad { min-height: 0; overflow-y: auto; overscroll-behavior-y: contain; }
.keyboard-row { display: flex; gap: var(--ui-score-key-gap); padding: var(--ui-score-key-gap) var(--ui-score-key-padding); }
.keyboard-row > * { flex: 1; min-width: 0; }
.keyboard-navigation { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); }
.keyboard-row .btn { min-height: var(--ui-score-key-height); padding: var(--ui-compact-padding-y) var(--ui-compact-padding-x); }
.keyboard-value { padding-inline: var(--ui-score-key-gap); }
.keyboard-numpad { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--ui-score-key-gap); padding: var(--ui-score-key-padding); }
.keyboard-numpad .btn { min-height: var(--ui-score-number-height); }
.keyboard-edit-keys { display: flex; grid-column: span 3; gap: var(--ui-score-key-gap); }
.keyboard-edit-keys .btn { flex: 1; min-width: 0; padding-inline: var(--ui-score-key-gap); }
.keyboard-expand { width: 100%; }
.keyboard-toggle { gap: var(--ui-score-key-gap); }
.keyboard-toggle-track { width: var(--ui-score-switch-width); height: var(--ui-score-switch-height); border-radius: var(--ui-score-switch-height); background: var(--ui-score-switch-off); flex-shrink: 0; padding: var(--ui-score-switch-inset); display: flex; }
.keyboard-toggle-track > span { width: var(--ui-score-switch-thumb); height: var(--ui-score-switch-thumb); border-radius: 50%; background: var(--ui-field-bg); }
.keyboard-toggle[aria-checked="true"] .keyboard-toggle-track { background: var(--ui-compact-primary-bg); justify-content: flex-end; }
@media (max-width: 899px) and (max-height: 560px) {
  .keyboard-actions { padding-block: 0; }
  .keyboard-actions .keyboard-toggle { flex: 1.5; }
  .keyboard-numpad { padding-block: var(--ui-score-key-gap); }
  .keyboard-numpad .btn { min-height: var(--ui-score-key-height); padding-block: var(--ui-compact-padding-y); }
}
@media (max-width: 519px) and (max-height: 390px) {
  .score-controls { max-height: calc((100dvh - var(--score-inset-bottom)) * 0.44); }
  .keyboard-numpad { grid-template-columns: repeat(6, minmax(0, 1fr)); padding-bottom: 0; }
}
@media (min-width: 520px) and (max-width: 899px) and (max-height: 560px) and (min-aspect-ratio: 3/2) {
  .keyboard-row { padding-inline: var(--ui-compact-padding-y); }
  .keyboard-row .btn { padding-inline: calc(var(--ui-score-key-gap) / 2); }
  .keyboard-actions .keyboard-toggle { flex: 1.8; }
  .key-symbol { display: none; }
  .keyboard-toggle { flex-wrap: wrap; }
}
@media (min-width: 900px) {
  .keyboard-actions { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .keyboard-actions .keyboard-toggle { padding-inline: var(--ui-label-gap); }
}
@media (min-width: 900px), (min-width: 520px) and (max-height: 560px) and (min-aspect-ratio: 3/2) {
  .score-controls { position: sticky; inset: auto; top: calc(var(--ui-navbar-height) + var(--ui-card-gap)); grid-column: 2; grid-row: 2 / span 4; border-radius: var(--ui-score-keyboard-radius); max-height: calc(100dvh - var(--ui-navbar-height) - var(--ui-card-gap) * 2 - var(--score-inset-bottom)); }
}
</style>
