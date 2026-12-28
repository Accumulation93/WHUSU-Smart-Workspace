<template>
  <div v-for="(question, index) in questions" :key="index" class="list-row person-summary-row objective-question" :class="{ 'objective-answer': values }">
    <strong class="list-row-title">{{ ui.questionHeader(index + 1, question.question) }}</strong>
    <span v-if="question.scoreLabel" class="break-all" :class="values ? 'soft' : 'muted'">{{ question.scoreLabel }}</span>
    <div class="row row-wrap">
      <span class="chip chip-blue ui-static-badge">{{ ui.questionWeight(question.weight) }}</span>
      <span class="chip chip-sky ui-static-badge">{{ question.scoreOptions?.length ? ui.questionOptions(question.scoreOptions)
        : ui.questionRange(question.minValue, question.maxValue, question.stepValue, question.startValue) }}</span>
    </div>
    <label v-if="values" class="field">
      <span class="field-label">{{ ui.score }}</span>
      <select :ref="el => bindField(index, el)" :aria-invalid="index === invalidIndex" v-if="question.scoreOptions?.length" class="field-input" :disabled="busy" :value="values[index]"
        @change="emit('answer', index, $event.target.value)">
        <option value="">{{ ui.missing }}</option>
        <option v-for="value in question.scoreOptions" :key="value" :value="value">{{ value }}</option>
      </select>
      <input :ref="el => bindField(index, el)" :aria-invalid="index === invalidIndex" v-else class="field-input" :inputmode="question.minValue < 0 ? 'text' : 'decimal'" :disabled="busy" :value="values[index]"
        @input="emit('answer', index, $event.target.value)" />
    </label>
  </div>
</template>
<script setup>
import ui from '@/locales/zh-CN/shared/objectiveScoring.js';
defineProps({ questions: Array, values: Array, busy: Boolean, invalidIndex: Number });
const fields = new Map();
function bindField(index, field) {
  if (field) fields.set(index, field);
  else fields.delete(index);
}
defineExpose({ getField: index => fields.get(index) });
const emit = defineEmits(['answer']);
</script>
<style scoped>
.objective-answer + .objective-answer {
  margin-block-start: calc(var(--ui-list-gap) + var(--ui-inline-gap) - var(--ui-dialog-section-gap));
}
.objective-answer > .soft {
  font-size: var(--ui-type-caption);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
</style>
