<template>
  <section class="list-row template-editor stack">
    <label class="field"><span class="field-label">{{ ui.copy_5a49161fd7 }}</span><select v-model="form.clauseTemplateId" class="field-input" :aria-label="ui.copy_5a49161fd7" :disabled="disabled" @change="form.clauseTemplateName=templates.find(row=>row.id===form.clauseTemplateId)?.name || ''"><option value="">{{ ui.copy_961b3afe6a }}</option><option v-for="template in templates" :key="template.id" :value="template.id">{{ template.name }}</option></select></label>
    <div class="field template-mode" role="group" :aria-label="modeCopy.modeLabel">
      <span class="field-label">{{ modeCopy.modeLabel }}</span>
      <div class="editor-actions">
        <button v-for="option in modes" :key="option.value" type="button" class="selection-option-card"
          :class="{ 'selection-option-card-selected': form.clauseTemplateMode === option.value }"
          :aria-pressed="form.clauseTemplateMode === option.value" :disabled="disabled"
          @click="form.clauseTemplateMode = option.value">{{ option.label }}</button>
      </div>
    </div>
    <label class="field"><span class="field-label">{{ ui.copy_30e235fb56 }}</span><input v-model="form.clauseTemplateWeight" :aria-label="ui.copy_30e235fb56" class="field-input" inputmode="decimal" :disabled="disabled" /><span class="weight-help">{{ extension.templateWeightHelp }}</span></label>
    <template v-if="form.clauseTemplateMode !== 'objective'">
    <label class="field"><span class="field-label">{{ ui.copy_02151fbb6a }}</span><select v-model="form.clauseCalculationMethod" class="field-input" :aria-label="ui.copy_02151fbb6a" :disabled="disabled" @change="form.clauseTrimHighCount=0;form.clauseTrimLowCount=0"><option value="weighted_average">{{ ui.copy_cd3540aaf7 }}</option><option value="trim_extremes">{{ ui.copy_7cf822347d }}</option></select></label>
    <div v-if="form.clauseCalculationMethod === 'trim_extremes'" class="number-fields"><label class="field"><span class="field-label">{{ ui.copy_413624a39e }}</span><input v-model="form.clauseTrimHighCount" class="field-input" inputmode="numeric" :disabled="disabled" /></label><label class="field"><span class="field-label">{{ ui.copy_061e85a1bb }}</span><input v-model="form.clauseTrimLowCount" class="field-input" inputmode="numeric" :disabled="disabled" /></label></div>
    </template>
    <div class="editor-actions"><button type="button" class="btn btn-secondary" :disabled="disabled" @click="$emit('save')">{{ ui.copy_7e4100d002 }}</button><button type="button" class="btn btn-secondary" :disabled="disabled" @click="$emit('cancel')">{{ ui.copy_06dbb49961 }}</button></div>
  </section>
</template>
<script setup>
import ui from '@/locales/zh-CN/shared/generated/subpackages/scoring/pages/admin/admin.js';
import extension from '@/locales/zh-CN/shared/scoringExtension.js';
import modeCopy from '@/locales/zh-CN/shared/objectiveScoring.js';
const modes = [{ value: 'subjective', label: modeCopy.subjectiveTitle }, { value: 'objective', label: modeCopy.categoryTitle }];
defineProps({form:{type:Object,required:true},templates:Array,disabled:Boolean});defineEmits(['save','cancel']);
</script>
<style scoped>
.template-editor { flex-direction:column;align-items:stretch;min-width:0; }
.template-mode button { display:flex;align-items:center;justify-content:center;text-align:center; }
.template-mode .selection-option-card-selected { border:1px solid var(--ui-blue-500);color:var(--ui-chip-blue-text);font-weight:600; }
.weight-help { color:var(--ui-text-muted);font-size:var(--ui-type-meta);line-height:var(--ui-leading-body);overflow-wrap:anywhere; }
.number-fields,.editor-actions { display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--ui-inline-gap); }
</style>
