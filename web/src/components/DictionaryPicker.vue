<template>
  <ObjectSelectionDialog v-bind="$props" preserve-missing option-class="dictionary-option"
    :search-label="ui.copy_d71ef091dd" :search-aria-label="ui.copy_cea1da7603" :no-match="ui.copy_cbbf92860a" :empty-text="emptyText || scoring.participantScope.empty"
    :count-label="controls.selectedItems" :confirm-label="confirmLabel || controls.confirmSelection"
    @cancel="$emit('cancel')" @confirm="$emit('confirm', $event)" />
</template>
<script setup>
import ObjectSelectionDialog from './ObjectSelectionDialog.vue';
import ui from '@/locales/zh-CN/shared/generated/subpackages/venue/pages/venueManage/venueManage.js';
import controls from '@/locales/zh-CN/shared/controlLayout.js';
import scoring from '@/locales/zh-CN/shared/scoringExtension.js';
defineProps({ title: String, emptyText: String, options: Array, filters: Array, value: Array, departments: Array, confirmLabel: String, busy: Boolean, single: Boolean });
defineEmits(['cancel', 'confirm']);
</script>
