<template>
  <GlassDialog :title="ui.openImport" :busy="busy" @close="emit('cancel')">
    <strong class="section-title break-all">{{ target.entryLabel }}</strong>
    <AssignmentTags v-if="target.roleView" :assignment="target.roleView" :work-group-label="target.roleView.workGroupName" />
    <div v-if="target.entryTypeLabel" class="row row-wrap">
      <span class="chip chip-sky ui-static-badge">{{ target.entryTypeLabel }}</span>
      <span v-if="target.groupName" class="chip ui-static-badge">{{ target.groupName }}</span>
    </div>
    <span v-if="target.description" class="field-hint break-all">{{ target.description }}</span>
    <div class="row row-wrap">
      <strong class="break-all">{{ activity.name }}</strong>
      <strong class="break-all">{{ ui.scopedName(item.name, item.scopeLabel) }}</strong>
      <span class="chip chip-sky ui-static-badge">{{ ui.currentScore }} {{ target.score ?? ui.missing }}</span>
    </div>
    <template v-if="questions.length">
      <ObjectiveQuestions ref="fields" :questions="questions" :values="values" :busy="busy" :invalid-index="invalidIndex" @answer="setAnswer" />
    </template>
    <label v-else class="field">
      <span class="field-label">{{ ui.score }}</span>
      <input ref="singleField" v-model="single" class="field-input" inputmode="decimal" :disabled="busy"
        :aria-invalid="invalidIndex === 0" @input="invalidIndex = -1" />
    </label>
    <template #footer>
      <button type="button" class="btn btn-secondary" :disabled="busy" @click="emit('cancel')">{{ ui.cancel }}</button>
      <button type="button" class="btn btn-primary" :disabled="busy" @click="submit">{{ ui.save }}</button>
    </template>
  </GlassDialog>
</template>
<script setup>
import { ref, watch } from 'vue';
import GlassDialog from './GlassDialog.vue';
import AssignmentTags from './AssignmentTags.vue';
import ObjectiveQuestions from './ObjectiveQuestions.vue';
import ui from '@/locales/zh-CN/shared/objectiveScoring.js';
import { parseAnswers, parseDecimal } from '@/shared/objectiveScoreTable.js';
const props = defineProps({ activity: Object, item: Object, target: Object, busy: Boolean, noticeOpen: Boolean });
const emit = defineEmits(['save', 'cancel', 'notice']);
const questions = props.item.questions || [];
const values = ref(questions.map((_, index) => String(props.target.answers?.[index] ?? '')));
const single = ref(String(props.target.score ?? ''));
const fields = ref(null);
const singleField = ref(null);
const invalidIndex = ref(-1);
function setAnswer(index, value) {
  values.value[index] = value;
  if (index === invalidIndex.value) invalidIndex.value = -1;
}
function flag(index, message) {
  invalidIndex.value = index;
  emit('notice', message);
}
watch(() => props.noticeOpen, open => {
  if (open || props.busy || invalidIndex.value < 0) return;
  const field = questions.length ? fields.value?.getField(invalidIndex.value) : singleField.value;
  const body = field?.closest('.dialog-body');
  if (!body || !field.isConnected) return;
  field.focus({ preventScroll: true });
  const target = field.closest('.objective-question') || field;
  const rect = (target.offsetHeight > body.clientHeight ? field : target).getBoundingClientRect();
  const visible = body.getBoundingClientRect();
  if (rect.top < visible.top || rect.bottom > visible.bottom) body.scrollTop += rect.top - visible.top;
}, { flush: 'post' });
function submit() {
  document.activeElement?.blur();
  const row = { targetId: props.target.id, rowNumber: 2 };
  if (questions.length) {
    const { answers, score, invalidIndex } = parseAnswers(values.value, questions);
    if (invalidIndex >= 0) return flag(invalidIndex, ui.invalidAnswer(invalidIndex + 1, questions[invalidIndex].question));
    row.answers = answers;
    row.score = score;
  } else {
    row.score = parseDecimal(single.value, 1000000);
    if (row.score === null) return flag(0, ui.invalidScore);
  }
  emit('save', row);
}
</script>
