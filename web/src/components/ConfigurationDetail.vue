<template>
  <div class="configuration-detail" :class="{ 'configuration-detail-compact': compact }">
    <section v-for="block in blocks" :key="block.key" class="configuration-detail-block">
      <h4 v-if="block.heading" class="configuration-detail-heading">{{ block.heading }}</h4>
      <table class="configuration-fields" :aria-label="block.title || block.heading">
        <caption v-if="block.title">{{ block.title }}</caption>
        <tbody><tr v-for="row in block.rows" :key="row.key">
          <th scope="row">{{ row.label }}</th>
          <td><div :class="row.kind === 'status' ? 'configuration-tags' : 'configuration-values'">
            <span v-for="(value, index) in row.values" :key="index" :class="row.kind === 'status' ? 'chip chip-blue' : 'configuration-value'">{{ value }}</span>
          </div></td>
        </tr></tbody>
      </table>
    </section>
  </div>
</template>
<script setup>
import { computed } from 'vue';
const props = defineProps({ sections: { type: Array, default: () => [] }, compact: Boolean });
const blocks = computed(() => props.sections.flatMap(section => {
  const values = [];
  if (section.rows?.length) values.push({ key: section.key, heading: section.title, rows: section.rows });
  for (const group of section.groups || []) values.push({ key: section.key + ':' + group.key,
    heading: values.length ? '' : section.title, title: group.title, rows: group.rows });
  return values;
}));
</script>
<style scoped>
.configuration-detail { display: flex; flex-direction: column; gap: var(--ui-field-gap); min-width: 0; font-size: var(--ui-type-body); }
.configuration-detail-compact { font-size: var(--ui-dialog-body-size); }
.configuration-detail-block { min-width: 0; }
.configuration-detail-heading { margin: 0 0 var(--ui-label-gap); color: var(--ui-text); font-size: inherit; line-height: var(--ui-leading-body); }
.configuration-fields { width: 100%; table-layout: fixed; border-collapse: separate; border-spacing: 0; border: var(--ui-list-border); border-radius: var(--ui-field-radius); background: var(--ui-field-bg); box-shadow: var(--ui-field-shadow); font-size: inherit; }
.configuration-fields caption { text-align: left; padding: var(--ui-label-gap) 0; color: var(--ui-text-muted); font-weight: 600; line-height: var(--ui-leading-body); }
.configuration-fields th, .configuration-fields td { padding: var(--ui-control-padding-y) var(--ui-field-gap); vertical-align: top; text-align: left; line-height: var(--ui-leading-body); white-space: pre-wrap; overflow-wrap: anywhere; }
.configuration-fields th { width: 36%; color: var(--ui-text-muted); font-weight: 500; border-right: var(--ui-list-border); background: var(--ui-list-bg); }
.configuration-fields td { color: var(--ui-text); }
.configuration-fields tr + tr > th, .configuration-fields tr + tr > td { border-top: var(--ui-list-border); }
.configuration-values { display: flex; flex-direction: column; min-width: 0; gap: var(--ui-label-gap); }
.configuration-value + .configuration-value { border-top: var(--ui-list-border); padding-top: var(--ui-label-gap); }
.configuration-tags { display: flex; flex-wrap: wrap; gap: var(--ui-label-gap); }
.configuration-tags > .chip { max-width: 100%; white-space: normal; overflow-wrap: anywhere; }
</style>
