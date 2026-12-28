<template>
  <div v-if="entries.length > 1" class="tabs" :class="secondary ? 'workspace-secondary-tabs' : 'workspace-primary-tabs'">
    <button v-for="entry in entries" :key="entry.key" type="button" class="tab" :class="{ 'tab-active': active === entry.key }"
      :aria-current="active === entry.key ? 'page' : undefined" :disabled="blocked" @click="router.push({ name: entry.route })">
      {{ entry.label }}
    </button>
  </div>
  <slot v-if="selected" />
  <p v-else-if="!entries.length" class="card notice-line" role="status">{{ copy.errors.permissionDenied }}</p>
</template>

<script setup>
import { computed, watch } from 'vue';
import { useRouter } from 'vue-router';
import copy from '@/locales/zh-CN/index.js';
import { session } from '@/runtime/session.js';

const props = defineProps({ active: String, entries: { type: Array, required: true }, secondary: Boolean, blocked: Boolean });
const emit = defineEmits(['enter']);
const router = useRouter();
const selected = computed(() => props.entries.some(entry => entry.key === props.active));
watch([selected, () => props.entries[0]?.route, () => session.context?.contextId], ([allowed, fallback]) => {
  if (allowed) emit('enter');
  else if (fallback) router.replace({ name: fallback });
}, { immediate: true });
</script>
