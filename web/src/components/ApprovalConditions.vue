<template>
  <div v-if="value.groups.length" class="stack">
    <p v-if="value.hint" class="muted">{{ value.hint }}</p><p v-if="value.valuesHint" class="muted">{{ value.valuesHint }}</p>
    <section v-for="group in value.groups" :key="group.title" class="list-row stack-tight">
      <strong v-if="showGroupTitle">{{ group.title }}</strong>
      <strong v-if="group.hasPeople" class="break-all">{{ group.text }}</strong>
      <p v-else>{{ group.text }}</p>
      <div v-for="row in group.rows" :key="row.key" class="field">
        <span class="field-label">{{ row.label }}</span>
        <template v-if="row.workGroups?.length">
          <WorkGroupLabel v-for="item in row.workGroups" :key="item.id" :name="item.displayName" :department="item.departmentName" />
        </template>
        <span v-else>{{ row.value }}</span>
      </div>
      <p v-if="group.notice" class="notice-line">{{ group.notice }}</p>
    </section>
  </div>
</template>
<script setup>
import WorkGroupLabel from './WorkGroupLabel.vue';
defineProps({value:{type:Object,required:true},showGroupTitle:{type:Boolean,default:true}});
</script>
