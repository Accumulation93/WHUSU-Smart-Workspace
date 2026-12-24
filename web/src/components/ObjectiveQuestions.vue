<template>
  <div v-for="(question, index) in questions" :key="index" class="list-row person-summary-row objective-question">
    <strong class="list-row-title">{{ ui.questionHeader(index + 1, question.question) }}</strong>
    <span v-if="question.scoreLabel" class="muted break-all">{{ question.scoreLabel }}</span>
    <div class="row row-wrap">
      <span class="chip chip-blue">{{ ui.questionWeight(question.weight) }}</span>
      <span class="chip chip-sky">{{ question.scoreOptions?.length ? ui.questionOptions(question.scoreOptions)
        : ui.questionRange(question.minValue, question.maxValue, question.stepValue, question.startValue) }}</span>
    </div>
    <label v-if="values" class="field">
      <span class="field-label">{{ ui.score }}</span>
      <select v-if="question.scoreOptions?.length" class="field-input" :disabled="busy" :value="values[index]"
        @change="emit('answer', index, $event.target.value)">
        <option value="">{{ ui.missing }}</option>
        <option v-for="value in question.scoreOptions" :key="value" :value="value">{{ value }}</option>
      </select>
      <input v-else class="field-input" :inputmode="question.minValue < 0 ? 'text' : 'decimal'" :disabled="busy" :value="values[index]"
        @input="emit('answer', index, $event.target.value)" />
    </label>
  </div>
</template>
<script setup>
import ui from '@/locales/zh-CN/shared/objectiveScoring.js';
defineProps({ questions: Array, values: Array, busy: Boolean });
const emit = defineEmits(['answer']);
</script>
