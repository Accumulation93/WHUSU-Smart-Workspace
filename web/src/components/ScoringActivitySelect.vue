<template>
  <label class="field scoring-activity-select" :class="{ card: !contained }">
    <span :class="inlineLabel ? 'field-label' : 'section-title'">{{ text.activitySelect }}</span>
    <WrappingSelect :label="selectedName">
      <select class="field-input" :value="value" :disabled="disabled || !activities.length" @change="requestChange">
        <option v-if="!value" value="">{{ activities.length ? text.chooseActivity : text.noVisibleActivities }}</option>
        <option v-for="activity in activities" :key="activity.id" :value="activity.id">{{ activity.name }}</option>
      </select>
    </WrappingSelect>
  </label>
</template>

<script setup>
import { computed } from 'vue';
import WrappingSelect from './WrappingSelect.vue';
import text from '@/locales/zh-CN/shared/scoringExtension.js';
const props = defineProps({ activities: { type: Array, default: () => [] }, value: { type: String, default: '' }, disabled: Boolean, contained: Boolean, inlineLabel: Boolean });
const selectedName = computed(() => props.activities.find(item => item.id === props.value)?.name
  || (props.activities.length ? text.chooseActivity : text.noVisibleActivities));
const emit = defineEmits(['change']);
function requestChange(event) {
  const requestedValue = event.target.value;
  event.target.value = props.value;
  if (!props.disabled && requestedValue !== props.value) emit('change', requestedValue);
}
</script>

<style scoped>
.scoring-activity-select { min-width: 0; gap: var(--ui-field-gap); }
.scoring-activity-select .field-input { width: 100%; min-width: 0; }
</style>
