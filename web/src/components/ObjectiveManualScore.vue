<template>
  <GlassDialog :title="ui.openImport" :busy="busy" @close="emit('cancel')">
    <strong class="section-title break-all">{{ target.label }}</strong>
    <div class="row row-wrap">
      <strong class="break-all">{{ activity.name }}</strong>
      <strong class="break-all">{{ item.name }}</strong>
      <span class="chip chip-sky">{{ ui.currentScore }} {{ target.score ?? ui.missing }}</span>
    </div>
    <template v-if="questions.length">
      <p class="muted">{{ ui.questionHint }}</p>
      <ObjectiveQuestions :questions="questions" :values="values" :busy="busy" @answer="setAnswer" />
    </template>
    <label v-else class="field">
      <span class="field-label">{{ ui.score }}</span>
      <input v-model="single" class="field-input" inputmode="decimal" :disabled="busy" />
    </label>
    <template #footer>
      <button type="button" class="btn btn-secondary" :disabled="busy" @click="emit('cancel')">{{ ui.cancel }}</button>
      <button type="button" class="btn btn-primary" :disabled="busy" @click="submit">{{ ui.save }}</button>
    </template>
  </GlassDialog>
</template>
<script setup>
import { ref } from 'vue';
import GlassDialog from './GlassDialog.vue';
import ObjectiveQuestions from './ObjectiveQuestions.vue';
import ui from '@/locales/zh-CN/shared/objectiveScoring.js';
import { parseAnswers, parseDecimal } from '@/shared/objectiveScoreTable.js';
const props = defineProps({ activity: Object, item: Object, target: Object, busy: Boolean });
const emit = defineEmits(['save', 'cancel', 'notice']);
const questions = props.item.questions || [];
const values = ref(questions.map((_, index) => String(props.target.answers?.[index] ?? '')));
const single = ref(String(props.target.score ?? ''));
function setAnswer(index, value) { values.value[index] = value; }
function submit() {
  document.activeElement?.blur();
  const row = { targetId: props.target.id, rowNumber: 2 };
  if (questions.length) {
    const { answers, score, invalidIndex } = parseAnswers(values.value, questions);
    if (invalidIndex >= 0) return emit('notice', ui.invalidAnswer(invalidIndex + 1, questions[invalidIndex].question));
    row.answers = answers;
    row.score = score;
  } else {
    row.score = parseDecimal(single.value, 1000000);
    if (row.score === null) return emit('notice', ui.invalidScore);
  }
  emit('save', row);
}
</script>
