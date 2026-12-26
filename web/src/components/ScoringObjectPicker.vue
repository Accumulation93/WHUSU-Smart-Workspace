<template>
  <ObjectSelectionDialog v-bind="$props" :title="title || text.chooseObjects"
    :with-groups="!Array.isArray(filters)" option-class="object-option" :search-label="text.objectSearch" :no-match="text.noMatchingObjects"
    :empty-text="emptyText || text.emptyObjects"
    :count-label="count => text.selectedObjectCount.replace('{count}', count)"
    @cancel="$emit('cancel')" @selectionchange="$emit('selectionchange', $event)" @confirm="$emit('confirm', $event)">
    <template #default="scope"><slot v-bind="scope" /></template>
    <template v-if="$slots.footerFeedback" #footerFeedback><slot name="footerFeedback" /></template>
  </ObjectSelectionDialog>
</template>
<script setup>
import ObjectSelectionDialog from './ObjectSelectionDialog.vue';
import text from '@/locales/zh-CN/shared/scoringExtension.js';
defineProps({ title: String, emptyText: String, busy: Boolean, confirmDisabled: Boolean, emitSelectionChange: Boolean, options: Array, filters: Array, value: Array });
defineEmits(['cancel', 'confirm', 'selectionchange']);
</script>
