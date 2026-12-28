<template>
  <button type="button" class="btn btn-secondary" :disabled="disabled || pending" @click="open">{{ picker.choose }}</button>
  <DictionaryPicker v-if="draft" :title="copy.workGroup" :options="draft.options" :filters="draft.filters"
    :value="draft.value" @cancel="reset" @confirm="commit" />
</template>

<script setup>
import { onBeforeUnmount, ref, shallowRef, watch } from 'vue';
import DictionaryPicker from './DictionaryPicker.vue';
import auth from '@/locales/zh-CN/shared/authorization.js';
import picker from '@/locales/zh-CN/shared/personnelPicker.js';
import scoring from '@/locales/zh-CN/shared/scoringExtension.js';
import directory from '@/shared/contactDirectoryView.js';
import { confirmAction } from '@/runtime/notify.js';

const props = defineProps({
  clause: { type: Object, required: true },
  copy: { type: Object, required: true },
  departments: { type: Array, default: () => [] },
  groups: { type: Map, required: true },
  disabled: Boolean
});
const emit = defineEmits(['confirm']);
const draft = shallowRef(null);
const pending = ref(false);
const labels = () => ({ copy: props.copy, auth, picker, groupMismatch: scoring.participantScope.groupMismatch });
const catalog = () => ({ departments: props.departments, workGroups: Array.from(props.groups.values()) });
let revision = 0;
function reset() {
  revision++;
  draft.value = null;
  pending.value = false;
}
watch([() => props.disabled, () => props.clause, () => props.groups, () => props.departments], reset);
watch(() => draft.value || pending.value ? JSON.stringify(props.clause) : '', (value, previous) => {
  if (previous && value && previous !== value) reset();
});
onBeforeUnmount(reset);

function open() {
  if (!props.disabled && !pending.value) draft.value = directory.groupPicker(catalog(), props.clause, labels());
}
async function commit(ids) {
  if (!draft.value || props.disabled || pending.value) return;
  const change = directory.groupPickerChange(catalog(), props.clause, ids, labels());
  if (!change) return;
  draft.value = null;
  if (!change.patch) return;
  if (change.dialog) {
    const was = revision;
    pending.value = true;
    const accepted = await confirmAction(change.dialog);
    if (was !== revision) return;
    pending.value = false;
    if (!accepted || props.disabled) return;
  }
  emit('confirm', change.patch);
}
</script>
