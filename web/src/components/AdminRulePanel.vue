<template>
  <div class="stack">
    <section v-if="subjective && (loadNotice || loading || (!selectedActivity && !objectivePending && !objectiveBusy))" class="card stack"><AppLoading v-if="loading && !loadNotice" /><p v-else role="alert">{{ loadNotice || messages.copy_4e36c10a9e }}</p><button v-if="loadNotice" type="button" class="btn-quiet" :disabled="loading || busy" @click="load">{{ personnel.dictionaryRetry }}</button></section>
    <section ref="categoryEditor" class="card stack">
      <span class="section-title">{{ ui.copy_557a7fc9dc }}</span>
      <ScoringActivitySelect contained inline-label :activities="combinedActivities" :value="selectedActivity" :disabled="activitySwitchBlocked" @change="selectActivity" />
      <div v-if="objective?.editor && canConfigureObjective" class="stack">
        <span class="chip chip-blue">{{ modeCopy.legacyCategoryLabel }}</span>
        <ObjectiveScoreEditor ref="objectiveEditor" :key="objectiveVersion" :activity="objective.activity" :item="objective.editor.item"
          :category="objective.editor.category" :items="objective.items" :options="objective.editor.options" :busy="objective.busy || busy"
          @picking="picking = $event" @notice="objective.notice = $event" @save="objective.save" @cancel="cancelObjective" />
      </div>
      <template v-if="showSubjectiveEditor">
      <label class="field"><span class="field-label">{{ extension.scorerScope }}</span>
        <select :value="form.scorerSelection === 'assignments' ? 'assignments' : supportsScope ? 'criteria' : 'conditions'"
          class="field-input" :aria-label="extension.scorerScope" :disabled="blocked" @change="setScorerMode($event.target.value)">
          <option :value="supportsScope ? 'criteria' : 'conditions'">{{ supportsScope ? scopeCopy.conditions : extension.scorerByConditions }}</option>
          <option value="assignments">{{ scopeCopy.assignments }}</option>
        </select>
      </label>
      <div v-if="form.scorerSelection === 'assignments'" class="stack-tight">
        <div class="panel-head"><span class="chip chip-blue ui-static-badge">{{ scopeCopy.assignmentCount(scorerPeople.length) }}</span>
          <button type="button" class="btn-quiet" :disabled="blocked" @click="scorerPicker=true">{{ extension.chooseScorers }}</button></div>
        <div v-if="scorerPeople.length" class="rule-scroll"><ReadonlyPersonTable :people="scorerPeople" /></div>
      </div>
      <ScoringParticipantScope v-else-if="supportsScope" :model-value="form.scorerCriteria || blankCriteria()"
        :dictionaries="dictionaries" :disabled="blocked" @picking="scopePicking = $event" @update:model-value="setScorerCriteria" />
      <template v-else>
      <div v-if="form.scorerSelection!=='assignments'" class="field"><span class="field-label">{{ relations.nature }}</span><ScoringGuidance v-if="form.legacyNature">{{ relations.legacyScopeHelp }}</ScoringGuidance><div class="rule-actions"><button v-for="nature in natures" :key="nature.id" type="button" class="selection-option-card compact-choice" :class="{'selection-option-card-selected':(form.natureIds||[]).includes(nature.id)}" :disabled="blocked" :aria-pressed="(form.natureIds||[]).includes(nature.id)" @click="toggleNature(nature.id,false)">{{ nature.name }}</button></div></div>
      <label v-if="form.scorerSelection!=='assignments'" class="field"><span class="field-label">{{ ui.copy_2c2a412327 }}</span><select v-model="form.scorerDepartmentId" class="field-input" :aria-label="ui.copy_2c2a412327" :disabled="blocked" @change="form.scorerDepartment=departments.find(row=>row.id===form.scorerDepartmentId)?.name || ''"><option value="">{{ ui.copy_eada426deb }}</option><option v-for="department in departments" :key="department.id" :value="department.id">{{ department.name }}</option></select></label>
      <label v-if="form.scorerSelection!=='assignments'" class="field"><span class="field-label">{{ ui.copy_bf4cf396ad }}</span><select v-model="form.scorerIdentityId" class="field-input" :aria-label="ui.copy_bf4cf396ad" :disabled="blocked || !form.natureIds?.length" @change="form.scorerIdentity=identities.find(row=>row.id===form.scorerIdentityId)?.name || ''"><option value="">{{ form.natureIds?.length ? relations.selectIdentity : relations.chooseNatureFirst }}</option><option v-for="identity in scorerIdentities" :key="identity.id" :value="identity.id">{{ identity.name }}</option></select></label>
      </template>
      <div class="rule-actions"><button type="button" class="btn btn-primary" :disabled="blocked" @click="save">{{ ui.saveScorerCategory }}</button><button type="button" class="btn btn-secondary" :disabled="blocked" @click="reset">{{ ui.createScorerCategory }}</button><button v-if="canUpdateRecord" type="button" class="btn btn-secondary" :disabled="blocked" @click="apply">{{ ui.applyToSelectedScorerCategories }}</button><button v-if="canCreateRecord" type="button" class="btn btn-secondary" :disabled="blocked" @click="generate">{{ ui.copy_40f8a2873c }}</button></div>

      <div v-if="!isObject" class="switch-row"><div class="stack-tight"><span class="field-label">{{ ui.copy_b2c24eb575 }}</span></div><UiSwitch :checked="form.allowSelfAssessment" :label="ui.copy_b2c24eb575" :disabled="blocked" @change="form.allowSelfAssessment=$event.target.checked" /></div>
      <div v-if="canCreateRecord || canUpdateRecord" class="ratio-activity-row">
        <label class="field"><span class="field-label">{{ extension.unknownRatio.policy.activityTotal.label }}</span><input v-model="activityUnknownRatioMaxPercent" class="field-input ratio-percent" inputmode="decimal" :aria-label="extension.unknownRatio.policy.activityTotal.label" :placeholder="extension.unknownRatio.policy.percentPlaceholder" :disabled="blocked" /></label>
        <button type="button" class="btn btn-secondary ratio-activity-save" :disabled="blocked" @click="saveActivityUnknownRatioPolicy">{{ extension.unknownRatio.policy.activityTotal.save }}</button>
      </div>
      <label v-if="hasSubjectiveScoring" class="field"><span class="field-label">{{ extension.unknownRatio.policy.scorerTotal.label }}</span><input v-model="form.scorerUnknownRatioMaxPercent" class="field-input ratio-percent" inputmode="decimal" :aria-label="extension.unknownRatio.policy.scorerTotal.label" :placeholder="extension.unknownRatio.policy.percentPlaceholder" :disabled="blocked" /></label>
      <p v-if="actionNotice" role="alert">{{ actionNotice }}</p>
      </template>
    </section>
    <section v-if="showSubjectiveEditor" class="card stack">
      <div class="panel-head"><span class="list-row-title">{{ isObject ? extension.objectScopeTitle : ui.copy_ec62916da5 }}</span><button type="button" class="btn-quiet" :disabled="blocked" @click="openClause()">{{ isObject ? extension.addObjectScopeRule : ui.copy_80708ed559 }}</button></div>
      <p v-if="!form.clauses.length" class="empty-state">{{ isObject ? extension.objectRuleRequired : ui.copy_1f4cbedfa9 }}</p>
      <div v-else class="list rule-scroll target-list" role="region" tabindex="0"
        :aria-label="isObject ? extension.objectScopeTitle : ui.copy_ec62916da5">
        <article v-for="(clause,index) in form.clauses" :key="index" class="list-row rule-row stack">
          <ScoringWorkGroups v-if="!isObject && scopedGroups(clause.targetCriteria)" :criteria="clause.targetCriteria" :dictionaries="dictionaries" />
          <strong v-else>{{ isObject ? scopeLabel(clause.scopeType) : targetSummary(clause) }}</strong>
          <ReadonlyPersonTable v-if="clause.scopeType === 'assignments'" :people="peopleFor(clause.targetAssignmentIds)" />
          <div class="row row-wrap"><span v-for="id in clause.objectIds" :key="id" class="chip chip-sky"><WorkGroupLabel :name="objectsById.get(id)?.name || extension.targetUnavailable" :department="objectsById.get(id)?.departmentName" /></span><span v-for="name in clause.groupNames" :key="name" class="chip chip-sky">{{ name || extension.noGroup }}</span><span class="chip" :class="clause.requireAllComplete ? 'chip-orange' : 'chip-green'">{{ clause.requireAllComplete ? ui.copy_096f7b8d26 : ui.copy_cfe99b2433 }}</span></div>
          <div v-for="config in clause.templateConfigs" :key="config.templateId" class="stack-tight"><strong>{{ config.templateName }}</strong><div class="row row-wrap"><span class="chip chip-sky">{{ config.mode === 'objective' ? modeCopy.categoryTitle : modeCopy.subjectiveTitle }}</span><span class="chip chip-blue ui-static-badge">{{ ui.copy_30e235fb56 }} {{ config.weight }}</span><span class="chip chip-sky ui-static-badge">{{ ui.copy_b06b169d19 }} {{ config.sortOrder }}</span><span v-if="config.calculationMethod==='trim_extremes' && config.trimHighCount != null && config.trimLowCount != null" class="chip chip-orange ui-static-badge">{{ trimLabel(config) }}</span></div></div>
          <div class="card-actions"><button type="button" class="btn-quiet" :disabled="blocked" @click="openClause(index)">{{ ui.copy_e040ae3016 }}</button><button type="button" class="btn-quiet btn-quiet-danger" :disabled="blocked" @click="removeClause(index)">{{ ui.copy_acc985cabc }}</button></div>
        </article>
      </div>
    </section>
    <section v-if="showSubjectiveEditor && form.isRuleClauseEditorVisible" ref="clauseEditor" class="card stack">
      <div class="panel-head">
        <span class="list-row-title">{{ form.clauseEditingIndex >= 0 ? (isObject ? extension.objectScopeEditorTitle : ui.copy_7616809fea) : (isObject ? extension.addObjectScopeRule : ui.copy_80708ed559) }}</span>
        <button type="button" class="btn-quiet" :disabled="blocked" @click="openConfig(form.clauseTemplateConfigs.length)">{{ ui.copy_104a8f33bb }}</button>
      </div>
      <label class="field"><span class="field-label">{{ isObject ? extension.objectScopeField : ui.copy_4a52d5ce73 }}</span><select :value="scopeDisplay" @change="setClauseMode($event.target.value)" class="field-input" :aria-label="isObject ? extension.objectScopeField : ui.copy_4a52d5ce73" :disabled="blocked"><option v-for="scope in scopeOptions" :key="scope.value" :value="scope.value">{{ scope.label }}</option></select></label>
      <div v-if="!isObject && form.clauseScope === 'assignments'" class="stack-tight">
        <div class="panel-head"><span class="chip chip-blue ui-static-badge">{{ scopeCopy.assignmentCount(targetPeople.length) }}</span>
          <button type="button" class="btn-quiet" :disabled="blocked" @click="targetPicker=true">{{ scopeCopy.chooseTargets }}</button></div>
        <div v-if="targetPeople.length" class="rule-scroll"><ReadonlyPersonTable :people="targetPeople" /></div>
      </div>
      <ScoringParticipantScope v-else-if="!isObject && supportsScope" target
        :scorer-departments="form.scorerSelection === 'assignments' ? null : form.scorerCriteria?.departmentIds"
        :model-value="form.clauseTargetCriteria || blankCriteria()" :dictionaries="dictionaries"
        :disabled="blocked" @picking="scopePicking = $event" @update:model-value="setTargetCriteria" />
      <template v-else-if="!isObject">
      <div v-if="!isObject" class="field"><span class="field-label">{{ relations.nature }}</span><ScoringGuidance v-if="form.clauseNatureIds===null">{{ relations.legacyScopeHelp }}</ScoringGuidance><div class="rule-actions"><button v-for="nature in natures" :key="nature.id" type="button" class="selection-option-card compact-choice" :class="{'selection-option-card-selected':(form.clauseNatureIds||[]).includes(nature.id)}" :disabled="blocked" :aria-pressed="(form.clauseNatureIds||[]).includes(nature.id)" @click="toggleNature(nature.id,true)">{{ nature.name }}</button></div></div>
      <label v-if="!isObject" class="field"><span class="field-label">{{ ui.copy_ca92a29121 }}</span><select v-model="form.clauseTargetIdentityId" class="field-input" :aria-label="ui.copy_ca92a29121" :disabled="blocked || !form.clauseNatureIds?.length" @change="form.clauseTargetIdentity=identities.find(row=>row.id===form.clauseTargetIdentityId)?.name || ''"><option value="">{{ form.clauseNatureIds?.length ? relations.selectIdentity : relations.chooseNatureFirst }}</option><option v-for="identity in targetIdentities" :key="identity.id" :value="identity.id">{{ identity.name }}</option></select></label>
      </template>
      <div v-if="isObject && form.clauseScope==='specific_objects'" class="stack"><div class="row row-wrap rule-scroll"><span v-for="id in form.clauseObjectIds" :key="id" class="chip chip-blue"><WorkGroupLabel :name="objectsById.get(id)?.name || extension.targetUnavailable" :department="objectsById.get(id)?.departmentName" /></span></div><button class="btn btn-secondary" :disabled="blocked" @click="objectPicker=true">{{ extension.chooseObjects }}</button></div>
      <div v-if="isObject && form.clauseScope==='object_groups'" class="stack-tight">
        <span class="muted">{{ controls.selectedItems(form.clauseGroupNames.length) }}</span>
        <button type="button" class="btn btn-secondary" :disabled="blocked" @click="objectPicker='groups'">{{ extension.chooseObjectGroups }}</button>
      </div>
      <div class="switch-row"><div class="stack-tight"><span class="field-label">{{ ui.copy_6a286f4221 }}</span></div><UiSwitch :checked="form.clauseRequireAllComplete" :label="ui.copy_6a286f4221" :disabled="blocked" @change="form.clauseRequireAllComplete=$event.target.checked" /></div>
      <span v-if="configs.length || state.configIndex>=0" class="list-row-title">{{ ui.copy_2f04d84ba3 }}</span>
      <div ref="configPane" class="config-pane stack" :class="{ 'rule-scroll': state.configIndex < 0 }">
        <div v-for="(config,index) in configs" :key="config.key" class="stack">
          <article class="list-row rule-row stack-tight" :data-question-key="config.key" :class="{'rule-dragging':drag.state.active && drag.state.source===index}">
            <div class="row"><button type="button" class="btn-quiet drag-handle" :disabled="blocked" :aria-label="config.templateName" @pointerdown="drag.down($event,index)" @pointermove="drag.move" @pointerup="drag.up" @pointercancel="drag.cancel" @lostpointercapture="drag.cancel">≡</button><button type="button" class="btn-quiet" :disabled="blocked || index===0" @click="moveConfig(index,index-1)">↑</button><button type="button" class="btn-quiet" :disabled="blocked || index===configs.length-1" @click="moveConfig(index,index+1)">↓</button></div>
            <strong>{{ config.templateName }}</strong><div class="row row-wrap"><span class="chip chip-sky">{{ config.mode === 'objective' ? modeCopy.categoryTitle : modeCopy.subjectiveTitle }}</span><span class="chip chip-blue ui-static-badge">{{ ui.copy_30e235fb56 }} {{ config.weight }}</span><span class="chip chip-sky ui-static-badge">{{ ui.copy_b06b169d19 }} {{ config.sortOrder }}</span></div>
            <div class="card-actions"><button type="button" class="btn-quiet" :disabled="blocked" @click="openConfig(index)">{{ ui.copy_e040ae3016 }}</button><button type="button" class="btn-quiet btn-quiet-danger" :disabled="blocked" @click="removeConfig(index)">{{ ui.copy_acc985cabc }}</button></div>
          </article>
          <RuleTemplateEditor v-if="state.configIndex===index" :form="form" :templates="templates" :disabled="blocked" @save="saveConfig" @cancel="cancelConfig" />
        </div>
      </div>
      <RuleTemplateEditor v-if="state.configIndex===configs.length" :form="form" :templates="templates" :disabled="blocked" @save="saveConfig" @cancel="cancelConfig" />
      <section v-if="subjectiveConfigs.length" class="list-row rule-row stack">
        <strong>{{ extension.unknownRatio.policy.title }}</strong>
        <label class="field"><span class="field-label">{{ extension.unknownRatio.policy.clauseAll.label }}</span><input v-model="form.clauseUnknownRatioMaxPercent" class="field-input ratio-percent" inputmode="decimal" :aria-label="extension.unknownRatio.policy.clauseAll.label" :placeholder="extension.unknownRatio.policy.percentPlaceholder" :disabled="blocked" /></label>
        <div class="panel-head ratio-add"><div class="stack-tight"><strong>{{ extension.unknownRatio.policy.partial.title }}</strong></div><button type="button" class="btn btn-secondary" :disabled="blocked || form.clauseUnknownRatioSubsetPolicies.length >= 20" @click="addPartialRatioPolicy">{{ extension.unknownRatio.policy.partial.add }}</button></div>
        <article v-for="(policy,policyIndex) in form.clauseUnknownRatioSubsetPolicies" :key="policyIndex" class="list-row rule-row stack-tight">
          <div class="panel-head"><strong>{{ extension.unknownRatio.fill.limit }}</strong><button type="button" class="btn-quiet btn-quiet-danger" :disabled="blocked" @click="removePartialRatioPolicy(policyIndex)">{{ extension.unknownRatio.policy.partial.remove }}</button></div>
          <input v-model="policy.maxPercent" class="field-input ratio-percent" :aria-label="extension.unknownRatio.fill.limit" inputmode="decimal" :placeholder="extension.unknownRatio.policy.percentPlaceholder" :disabled="blocked" />
          <span class="field-label">{{ extension.unknownRatio.policy.partial.templateSelection }}</span>
          <div class="rule-actions">
            <button v-for="config in subjectiveConfigs" :key="config.templateId" type="button" class="selection-option-card compact-choice" :class="{'selection-option-card-selected':policy.templateIds.includes(config.templateId)}" :aria-pressed="policy.templateIds.includes(config.templateId)" :disabled="blocked" @click="togglePartialTemplate(policyIndex,config.templateId)">{{ config.templateName }}</button>
          </div>
        </article>
      </section>
      <p v-if="editNotice" role="alert">{{ editNotice }}</p>
      <div class="rule-actions"><button type="button" class="btn btn-secondary" :disabled="blocked" @click="saveClause">{{ isObject ? (form.clauseEditingIndex>=0 ? extension.saveObjectScope : extension.addObjectScope) : (form.clauseEditingIndex>=0 ? ui.copy_374780cd3d : ui.copy_8d32562588) }}</button><button type="button" class="btn btn-secondary" :disabled="blocked" @click="cancelClause">{{ isObject ? copy.common.cancel : ui.copy_6dd2900f2a }}</button></div>
    </section>
    <section class="card stack">
      <div class="panel-head"><span class="list-row-title">{{ ui.copy_fd2708bef0 }}</span><span v-if="!incomplete" class="muted category-count">{{ filtered.length + objectiveCount }} / {{ rows.length + objectiveCount }}</span></div>
      <template v-if="subjectiveActivity">
      <span v-if="objectiveCount" class="muted">{{ modeCopy.subjectiveScopeHint }}</span>
      <div class="rule-actions"><label class="field"><span class="field-label">{{ ui.copy_1a978b0d52 }}</span><select v-model="state.filters.department" class="field-input" :aria-label="ui.copy_1a978b0d52" :disabled="blocked"><option value="">{{ messages.copy_31d4595959 }}</option><option v-for="name in filterDepartments" :key="name">{{ name }}</option></select></label><label class="field"><span class="field-label">{{ ui.copy_12367d56b7 }}</span><select v-model="state.filters.identity" class="field-input" :aria-label="ui.copy_12367d56b7" :disabled="blocked"><option value="">{{ messages.copy_31d4595959 }}</option><option v-for="name in filterIdentities" :key="name">{{ name }}</option></select></label></div>
      <div class="rule-actions"><button type="button" class="btn btn-secondary" :disabled="blocked" @click="toggleAll">{{ allSelected ? ui.copy_cc82c2aee6 : ui.copy_e1d94e445d }}</button><button type="button" class="btn btn-secondary" :disabled="blocked" @click="invert">{{ ui.reverseFilteredRules }}</button><button type="button" class="btn btn-secondary" :disabled="blocked" @click="state.filters={department:'',identity:''}">{{ ui.copy_cec32bdb96 }}</button></div>
      </template>
      <div class="list rule-scroll category-list" role="region" tabindex="0" :aria-label="ui.copy_fd2708bef0">
        <article v-for="row in filtered" :key="'subjective:' + row.id" class="selection-option-card rule-row stack-tight" :class="{'selection-option-card-selected':state.selected.includes(row.id)}" role="checkbox" :aria-checked="state.selected.includes(row.id)" :aria-disabled="blocked" tabindex="0" @click="toggle(row.id)" @keydown.enter.self.prevent="toggle(row.id)" @keydown.space.self.prevent="toggle(row.id)">
          <div class="category-scope">
            <span class="category-role">{{ ui.copy_b9b9929aee }}</span>
            <ScoringWorkGroups v-if="scopedGroups(row.scorerCriteria)" :criteria="row.scorerCriteria" :dictionaries="dictionaries" />
            <strong v-else>{{ scorerSummary(row) }}</strong>
          </div>
          <ReadonlyPersonTable v-if="row.scorerSelection==='assignments'" :people="peopleFor(row.scorerAssignmentIds)" /><span class="chip chip-blue ui-static-badge">{{ isObject ? extension.objectScopeRuleCount.replace('{count}', row.clauses.length) : row.clauses.length + ' ' + ui.copy_7c4117217c }}</span>
          <div v-if="row.scorerUnknownRatioPolicy" class="row row-wrap"><span class="chip chip-sky ui-static-badge">{{ extension.unknownRatio.policy.summary.scorerTotal({ maxPercent: row.scorerUnknownRatioPolicy.maxPercent }) }}</span></div>
          <div v-for="(clause,clauseIndex) in row.clauses" :key="clauseIndex" class="category-scope">
            <span class="category-role">{{ isObject ? extension.targets : ui.copy_00ed459adb }}</span>
            <ScoringWorkGroups v-if="!isObject && scopedGroups(clause.targetCriteria)" :criteria="clause.targetCriteria" :dictionaries="dictionaries" />
            <span v-else class="chip chip-sky scope-chip">{{ isObject || !supportsScope ? scopeLabel(clause.scopeType) : targetSummary(clause) }}</span>
            <span v-for="(policy,policyIndex) in clause.unknownRatioPolicies || []" :key="policyIndex" class="chip chip-sky ui-static-badge category-policy">{{ policySummary(policy,clause) }}</span>
          </div>
          <div class="card-actions" @click.stop><button type="button" class="btn-quiet" :disabled="blocked" v-if="canUpdateRecord" @click="edit(row)">{{ ui.copy_e040ae3016 }}</button><button type="button" class="btn-quiet btn-quiet-danger" :disabled="blocked" v-if="canDeleteRecord" @click="remove(row)">{{ ui.copy_acc985cabc }}</button></div>
        </article>
        <p v-if="!filtered.length && rows.length && !loadNotice && !loading" class="muted">{{ modeCopy.noMatchingSubjective }}</p>
        <ObjectiveScoring v-if="objectiveAccess" ref="objective" management :take-initial="takeObjective"
          :activity-id="selectedActivity" :disabled="busy || picking || disabled || state.pending" :discard-editor="discardEditor"
          @edit="openObjective" @busy="objectiveBusy = $event" @unavailable="emit('unavailable')" />
        <p v-if="!rows.length && !objectiveCount && !incomplete" class="empty-state">{{ ui.copy_9511306804 }}</p>
      </div>
    </section>
    <DictionaryPicker v-if="objectPicker==='groups'" :title="extension.chooseObjectGroups" :options="objectGroups"
      :value="form.clauseGroupNames" @cancel="objectPicker=false" @confirm="form.clauseGroupNames=$event;objectPicker=false" />
    <ScoringObjectPicker v-else-if="objectPicker" :options="objectChoices" :filters="objectFilters" :value="form.clauseObjectIds" @cancel="objectPicker=false" @confirm="form.clauseObjectIds=$event;objectPicker=false" />
    <PersonnelPicker v-if="targetPicker" mode="assignment" :title="scopeCopy.chooseTargets"
      :options="assignments" :value="targetPeople" @cancel="targetPicker=false"
      @confirm="form.clauseTargetAssignmentIds=$event.map(row=>row.assignmentId);targetPicker=false" />
    <PersonnelPicker v-if="scorerPicker" mode="assignment" :title="extension.chooseScorers" :options="assignments" :value="scorerPeople" @cancel="scorerPicker=false" @confirm="form.scorerAssignmentIds=$event.map(row=>row.assignmentId);scorerPicker=false" />
    <Teleport to="body"><article v-if="drag.state.active" class="list-row question-ghost rule-row" :style="drag.state.style"><strong>{{ drag.state.question.templateName }}</strong></article></Teleport>
  </div>
</template>
<script setup>
function trimLabel({ trimHighCount: high, trimLowCount: low }) {
  if (high > 0 && low > 0) return ui.trimSummary.replace('{high}', high).replace('{low}', low);
  if (high > 0) return ui.trimHighest.replace('{high}', high);
  if (low > 0) return ui.trimLowest.replace('{low}', low);
  return ui.keepScores;
}
import ScoringParticipantScope from './ScoringParticipantScope.vue';
import { blankCriteria, forScorer, forTarget, validateCriteria, criteriaSummary, scorerPayload } from '@/runtime/scoringParticipantScope.js';
import { scoringObjectChoices, workGroupIndex } from '@/runtime/objectPickerFilters.js';
import ScoringGuidance from './ScoringGuidance.vue';
import DictionaryPicker from './DictionaryPicker.vue';
import controls from '@/locales/zh-CN/shared/controlLayout.js';
import ScoringWorkGroups from './ScoringWorkGroups.vue';
import ScoringObjectPicker from './ScoringObjectPicker.vue';
import WorkGroupLabel from './WorkGroupLabel.vue';
import { objectChoiceFilters } from '@/shared/scoringObjectChoices.js';
import objectPickerCopy from '@/locales/zh-CN/shared/personnelPicker.js';
import PersonnelPicker from './PersonnelPicker.vue';
import ReadonlyPersonTable from './ReadonlyPersonTable.vue';
import ScoringActivitySelect from './ScoringActivitySelect.vue';
import ObjectiveScoring from './ObjectiveScoring.vue';
import ObjectiveScoreEditor from './ObjectiveScoreEditor.vue';
import modeCopy from '@/locales/zh-CN/shared/objectiveScoring.js';
import extension from '@/locales/zh-CN/shared/scoringExtension.js';
import { useAdminCapability, useAdminAuthorizationAccess } from '@/runtime/adminCapabilities.js';
const authorizationAccess = useAdminAuthorizationAccess();
const canDeleteRecord = useAdminCapability('scoring.rules.delete', 'scoring.rules.delete');
const canCreateRecord = useAdminCapability('scoring.rules', 'scoring.rules.create');
const canUpdateRecord = useAdminCapability('scoring.rules', 'scoring.rules.update');
const canWriteRecord = useAdminCapability('scoring.rules', () => props.state.form.id ? 'scoring.rules.update' : 'scoring.rules.create');
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import UiSwitch from './UiSwitch.vue';
import RuleTemplateEditor from './RuleTemplateEditor.vue';
import ui from '@/locales/zh-CN/shared/generated/subpackages/scoring/pages/admin/admin.js';
import messages from '@/locales/zh-CN/shared/generated/subpackages/scoring/pages/admin/modules/ruleBehavior.js';
import personnel from '@/locales/zh-CN/shared/adminPersonnel.js';
import relations from '@/locales/zh-CN/shared/identityNatureRelations.js';
import copy from '@/locales/zh-CN/index.js';
import { callApi, requireSuccess, errorText } from '@/runtime/api.js';
import { showToast, confirmAction } from '@/runtime/notify.js';
import { session } from '@/runtime/session.js';
import { RULE_SCOPE_OPTIONS, emptyRuleForm, normalizeClauseForEdit, createTemplateConfig, buildRuleClausesForSave, buildRuleClausesForBatchApply, buildPendingTemplateConfigForSave, refreshTemplateConfigSortOrder, getScopeLabel, buildScorerUnknownRatioPolicy } from '@/runtime/scoringRuleForm.js';
import { useQuestionDrag } from '@/runtime/questionDrag.js';
const props=defineProps({disabled:Boolean,state:{type:Object,required:true},subjective:Boolean,objectiveAccess:Boolean,objectivePending:Boolean,takeObjective:Function});
const emit=defineEmits(['busy','unavailable']);
const form=computed(()=>props.state.form),configs=computed(()=>form.value.clauseTemplateConfigs);
const isSubjective = config => config.mode !== 'objective';
const subjectiveConfigs = computed(() => configs.value.filter((config, index) =>
  index === form.value.clauseTemplateConfigEditingIndex ? form.value.clauseTemplateMode !== 'objective' : isSubjective(config)));
const hasSubjectiveScoring = computed(() => {
  const clauses = form.value.clauses.filter((_, index) => index !== form.value.clauseEditingIndex);
  if (clauses.some(clause => clause.templateConfigs.some(isSubjective)) || subjectiveConfigs.value.length) return true;
  if (form.value.clauseTemplateId) return form.value.clauseTemplateMode !== 'objective';
  return !clauses.length && !configs.value.length;
});
const rows=ref([]),departments=ref([]),identities=ref([]),templates=ref([]),activity=ref(null),loading=ref(false),busy=ref(false),loadNotice=ref(''),actionNotice=ref(''),editNotice=ref('');
const activityUnknownRatioMaxPercent=ref('');
const categoryEditor=ref(null),clauseEditor=ref(null),configPane=ref(null);
const natures=ref([]),objects=ref([]),assignments=ref([]),objectPicker=ref(false),scorerPicker=ref(false);
const isObject=computed(()=>activity.value?.targetKind==='object');
const objectScopes=[{value:'all_objects',label:extension.allObjects},{value:'object_groups',label:extension.objectGroups},{value:'specific_objects',label:extension.specifiedObjects}];
const scopeCopy = extension.participantScope;
const supportsScope = ref(false), workGroups = ref([]), targetPicker = ref(false);
const newModes = ['criteria', 'assignments'].map(value => ({ value, label: getScopeLabel(value) }));
const scopeOptions = computed(() => isObject.value ? objectScopes : supportsScope.value ? [...newModes,...RULE_SCOPE_OPTIONS] : RULE_SCOPE_OPTIONS);
const scopeDisplay = computed(() => supportsScope.value && !isObject.value &&
  form.value.clauseScope === 'all_people' && form.value.clauseNatureIds?.length
  ? 'criteria' : form.value.clauseScope);
const indexed = list => new Map(list.map(item => [item.id, item]));
const dictionaries = computed(() => ({
  natureIds: indexed(natures.value), departmentIds: indexed(departments.value),
  identityIds: indexed(identities.value), workGroupIds: workGroupIndex({ departments: departments.value, workGroups: workGroups.value })
}));
const assignmentMap = computed(() => new Map(assignments.value.map(item => [item.assignmentId, item])));
const scopedGroups = value => Array.isArray(value?.workGroupIds) && value.workGroupIds.length > 0;
function scorerSummary(row) {
  if (row.scorerSelection === 'assignments') return scopeCopy.assignmentCount(row.scorerAssignmentIds.length);
  if (!supportsScope.value) return row.scorerDepartment + ' / ' + row.scorerIdentity;
  if (row.scorerSelection !== 'criteria') {
    const parts = [row.scorerDepartment || dictionaries.value.departmentIds.get(row.scorerDepartmentId)?.name,
      row.scorerIdentity || dictionaries.value.identityIds.get(row.scorerIdentityId)?.name];
    if (row.natureIds?.length) parts.unshift(scopeCopy.values(row.natureIds.map(id => dictionaries.value.natureIds.get(id)?.name || relations.natureMissing)));
    return scopeCopy.summary(parts.filter(Boolean));
  }
  return criteriaSummary(forScorer(row), dictionaries.value);
}
function targetSummary(clause) {
  if (clause.scopeType === 'assignments') return scopeCopy.assignmentCount(clause.targetAssignmentIds.length);
  return criteriaSummary(forTarget(clause), dictionaries.value);
}
function setScorerMode(mode) {
  if (blocked.value) return;
  form.value.scorerSelection = mode;
  if (mode === 'criteria' && !form.value.scorerCriteria) form.value.scorerCriteria = blankCriteria();
}
function setScorerCriteria(value) {
  form.value.scorerSelection = 'criteria';
  form.value.scorerCriteria = value;
}
function setTargetCriteria(value) {
  form.value.clauseScope = 'criteria';
  form.value.clauseTargetCriteria = value;
}
function setClauseMode(mode) {
  if (blocked.value) return;
  form.value.clauseScope = mode;
  if (!supportsScope.value || isObject.value || mode === 'assignments' || mode === 'criteria') return;
  const criteria = forTarget({ scopeType: mode });
  if (mode !== 'all_people' && form.value.clauseTargetCriteria?.natureIds !== 'same') {
    criteria.natureIds = form.value.clauseTargetCriteria?.natureIds ?? null;
  }
  if (criteria.identityIds && Array.isArray(form.value.clauseTargetCriteria?.identityIds)) {
    criteria.identityIds = form.value.clauseTargetCriteria.identityIds.slice();
  }
  form.value.clauseTargetCriteria = criteria;
  form.value.clauseNatureIds = criteria.natureIds;
  form.value.clauseTargetIdentityId = criteria.identityIds?.[0] || '';
  form.value.clauseTargetIdentity = dictionaries.value.identityIds.get(form.value.clauseTargetIdentityId)?.name || '';
  if (criteria.identityIds?.length > 1) form.value.clauseScope = 'criteria';
}
function validatePeople(ids, missing) {
  if (!ids?.length) return missing;
  return ids.some(id => !assignmentMap.value.has(id)) ? scopeCopy.unavailable : '';
}
function validateScorer(row) {
  if (row.scorerSelection === 'assignments') return validatePeople(row.scorerAssignmentIds, extension.scorersRequired);
  if (row.scorerSelection === 'criteria') return validateCriteria(row.scorerCriteria, dictionaries.value);
  if (!supportsScope.value && !row.natureIds?.length) return relations.selectNatureRequired;
  if (!row.scorerDepartmentId || !row.scorerIdentityId) return messages.copy_f6ace868f2;
  return supportsScope.value ? validateCriteria(forScorer(row), dictionaries.value) : '';
}
function validateTargets(clauses) {
  if (isObject.value) return '';
  for (const clause of clauses) {
    if (clause.scopeType === 'assignments') {
      const error = validatePeople(clause.targetAssignmentIds, scopeCopy.targetsRequired);
      if (error) return error;
    } else if (supportsScope.value) {
      const error = validateCriteria(forTarget(clause), dictionaries.value, true);
      if (error) return error;
    } else if (!clause.natureIds?.length) return relations.selectNatureRequired;
  }
  return '';
}
const objectChoices = computed(() => scoringObjectChoices(objects.value, dictionaries.value.workGroupIds));
const objectsById = computed(() => indexed(objectChoices.value));
const objectFilters = computed(() => objectChoiceFilters(objectChoices.value, objectPickerCopy.department, extension, departments.value));
const objectGroups=computed(()=>[...new Set(objects.value.map(row=>row.groupName || ''))].map(id=>({id,name:id || extension.noGroup})));
function peopleFor(ids){return (ids||[]).map(id=>{const person=assignmentMap.value.get(id);return person?{...person,positions:[{identityCategory:person.identityCategory||person.identity,department:person.department,workGroup:person.workGroup}]}:{assignmentId:id,name:extension.unavailableAssignment};});}
function policySummary(policy,clause){if(policy.scopeType==='clause_all')return extension.unknownRatio.policy.summary.clauseAll({maxPercent:policy.maxPercent});const ids=new Set(policy.templateIds||[]);const names=(clause.templateConfigs||[]).filter(item=>ids.has(item.templateId)).map(item=>item.templateName||extension.targetUnavailable).join('、');return extension.unknownRatio.policy.summary.partial({templateNames:names||extension.targetUnavailable,maxPercent:policy.maxPercent});}
const scorerPeople=computed(()=>peopleFor(form.value.scorerAssignmentIds));
const targetPeople = computed(() => peopleFor(form.value.clauseTargetAssignmentIds));


const scorerIdentities=computed(()=>identities.value.filter(item=>(item.natureIds||[]).some(id=>(form.value.natureIds||[]).includes(id))));
const targetIdentities=computed(()=>identities.value.filter(item=>(item.natureIds||[]).some(id=>(form.value.clauseNatureIds||[]).includes(id))));
async function toggleNature(id,target){
  if(blocked.value)return;
  const expected=scope(),baseline=JSON.stringify(form.value);
  const field=target?'clauseNatureIds':'natureIds',identityField=target?'clauseTargetIdentityId':'scorerIdentityId',nameField=target?'clauseTargetIdentity':'scorerIdentity';
  const selected=form.value[field]||[],next=selected.includes(id)?selected.filter(value=>value!==id):selected.concat(id);
  const chosen=identities.value.find(item=>item.id===form.value[identityField]);
  if(chosen&&!(chosen.natureIds||[]).some(value=>next.includes(value))){
    if(!await confirmAction({title:relations.incompatibleSelectionTitle,body:[relations.incompatibleSelectionHelp,chosen.name].join('\n'),confirmText:relations.clearIncompatibleSelection,cancelText:copy.common.cancel}))return;
    if(!current(expected)||baseline!==JSON.stringify(form.value))return;
    form.value[identityField]='';form.value[nameField]='';
  }
  form.value[field]=next;
}
const picking = ref(false), scopePicking = ref(false), objectiveBusy = ref(false);
const blocked=computed(()=>props.disabled || objectiveBusy.value || picking.value || loading.value || busy.value || !!loadNotice.value || !activity.value || props.state.pending);
const activitySwitchBlocked=computed(()=>props.disabled || objectiveBusy.value || picking.value || loading.value || busy.value || props.state.pending);
const drag=useQuestionDrag(configPane,configs,blocked,moveConfig,{get pageScroll(){return props.state.configIndex >= 0;}});
function filterNames(row, department) {
  const key = department ? 'departmentIds' : 'identityIds';
  if (row.scorerSelection === 'assignments') {
    return (row.scorerAssignmentIds || []).map(id => assignmentMap.value.get(id)?.[department ? 'department' : 'identity']).filter(Boolean);
  }
  if (row.scorerSelection !== 'criteria') return [department ? row.scorerDepartment : row.scorerIdentity].filter(Boolean);
  const values = row.scorerCriteria[key];
  if (department && !values && row.scorerCriteria.workGroupIds) {
    return row.scorerCriteria.workGroupIds.map(id => dictionaries.value.workGroupIds.get(id)?.departmentId)
      .map(id => dictionaries.value.departmentIds.get(id)?.name).filter(Boolean);
  }
  return (values || []).map(id => dictionaries.value[key].get(id)?.name).filter(Boolean);
}
const filterIndex = computed(() => rows.value.map(row => ({
  row, departments: filterNames(row, true), identities: filterNames(row, false)
})));
const filtered = computed(() => filterIndex.value.filter(item =>
  (!props.state.filters.department || item.departments.includes(props.state.filters.department))
  && (!props.state.filters.identity || item.identities.includes(props.state.filters.identity))).map(item => item.row));
const filterDepartments=computed(()=>[...new Set(filterIndex.value.flatMap(item=>item.departments))].filter(Boolean).sort((a,b)=>a.localeCompare(b,'zh-CN')));
const filterIdentities=computed(()=>[...new Set(filterIndex.value.flatMap(item=>item.identities))].filter(Boolean).sort((a,b)=>a.localeCompare(b,'zh-CN')));
const allSelected=computed(()=>filtered.value.length>0 && filtered.value.every(row=>props.state.selected.includes(row.id)));
const scopeLabel=getScopeLabel;let generation=0,disposed=false,seed=0;
const scope=()=>[session.context?.organizationId,session.context?.contextId].join('|');const current=expected=>!disposed && expected===scope();
function withKey(config){return {...createTemplateConfig(config),key:++seed};}
function freshForm() {
  return emptyRuleForm(supportsScope.value);
}
function reset(){Object.assign(form.value,freshForm());targetPicker.value=false;objectPicker.value=false;scorerPicker.value=false;props.state.configIndex=-1;actionNotice.value='';editNotice.value='';}
async function reveal(editor){await nextTick();editor.value?.scrollIntoView({block:'nearest'});}
const activityOptions=ref([]);
const objective = ref(null), objectiveVersion = ref(0), objectiveEditor = ref(null);
const combinedActivities = computed(() => {
  const list = new Map(activityOptions.value.map(row => [row.id, row]));
  for (const row of objective.value?.activities || []) if (!list.has(row.id)) list.set(row.id, row);
  return [...list.values()];
});
const selectedActivity = computed(() => combinedActivities.value.find(row => row.id === props.state.activityId)?.id
  || activity.value?.id || (loading.value ? '' : combinedActivities.value[0]?.id || ''));
const subjectiveActivity = computed(() => props.subjective && !!activity.value && activity.value.id === selectedActivity.value);
const showSubjectiveEditor = computed(() => props.subjective && canWriteRecord.value && !objective.value?.editor
  && (subjectiveActivity.value || !objective.value?.activity));
const canConfigureObjective = computed(() => !!objective.value?.activity?.canManage && !objective.value.activity.locked);
const objectiveCount = computed(() => objective.value?.categoryCount || 0);
const incomplete = computed(() => !selectedActivity.value || loading.value || loadNotice.value || props.objectivePending
  || (props.objectiveAccess && (!objective.value || objectiveBusy.value || objective.value.loadError)));
function openObjective() {
  objectiveVersion.value++;
  reveal(categoryEditor);
}
async function discardEditor() {
  if (!objectiveEditor.value?.dirty) return true;
  const expected = scope();
  const confirmed = await confirmAction({ title: modeCopy.categoryTitle, body: modeCopy.discardConfirm, confirmText: modeCopy.confirmDiscard, cancelText: modeCopy.cancel });
  return confirmed && current(expected);
}
defineExpose({ discardEditor });
async function cancelObjective() {
  if (await discardEditor()) objective.value?.cancel();
}
async function selectActivity(id) {
  if (activitySwitchBlocked.value || id === selectedActivity.value || !combinedActivities.value.some(row => row.id === id)) return;
  const confirmed = (!objectiveEditor.value?.dirty && (!canWriteRecord.value || JSON.stringify(form.value) === JSON.stringify(freshForm())))
    || await confirmAction({ title: extension.switchActivityTitle, body: extension.switchActivityConfirm, confirmText: extension.confirmSwitch, cancelText: extension.cancelSwitch });
  if (!confirmed || activitySwitchBlocked.value) return;
  objective.value?.cancel();
  reset();
  props.state.activityId = id;
  props.state.selected = [];
  props.state.filters = { department: '', identity: '' };
  rows.value = [];
  activity.value = null;
  if (props.subjective) await load();
}
async function load(){
  if (!props.subjective) return;
  const request=++generation,expected=scope();loading.value=true;
  try{
    const enforced=authorizationAccess.value?.mode==='enforced';
    const [activities,departmentData,identityData,templateData]=await Promise.all([callApi('listAccessibleScoreActivities',{purpose:'rules'}).then(requireSuccess),enforced?{departments:[]}:callApi('listDepartments',{}).then(requireSuccess),enforced?{identities:[]}:callApi('listIdentities',{}).then(requireSuccess),enforced?{list:[]}:callApi('listScoreTemplates',{}).then(requireSuccess)]);if(!current(expected)||request!==generation)return;
    if(!Array.isArray(activities.list)||!Array.isArray(departmentData.departments)||!Array.isArray(identityData.identities)||!Array.isArray(templateData.list))throw new Error();
    activityOptions.value=activities.list;const active=activities.list.find(row=>row.id===props.state.activityId) || (objective.value?.activities.some(row => row.id === props.state.activityId) ? null : activities.list.find(row=>row.isCurrent===true) || activities.list[0] || null);
    const result=active?requireSuccess(await callApi('listRateRules',{activityId:active.id})):{rules:[]};if(!current(expected)||request!==generation)return;
    if(!Array.isArray(result.rules)||result.rules.some(row=>!row?.id || !Array.isArray(row.clauses)||row.clauses.some(clause=>![...RULE_SCOPE_OPTIONS,...objectScopes,...newModes].some(option=>option.value===clause?.scopeType)||!Array.isArray(clause.templateConfigs))))throw new Error();
    supportsScope.value = Array.isArray(result.configurationCandidates?.workGroups);
    workGroups.value = result.configurationCandidates?.workGroups || [];
    if (result.rules.some(row => (row.scorerSelection === 'criteria' && !row.scorerCriteria)
      || (row.scorerSelection === 'assignments' && !Array.isArray(row.scorerAssignmentIds))
      || row.clauses.some(c => (c.scopeType === 'criteria' && !c.targetCriteria)
        || (c.scopeType === 'assignments' && !Array.isArray(c.targetAssignmentIds)))
      || !['conditions','criteria','assignments'].includes(row.scorerSelection || 'conditions') ||
      (!supportsScope.value && (row.scorerSelection === 'criteria' || row.clauses.some(c => ['criteria', 'assignments'].includes(c.scopeType)))))) throw new Error();
    natures.value=result.configurationCandidates?.assignmentNatures||[];objects.value=result.configurationCandidates?.objects||[];assignments.value=result.configurationCandidates?.assignments||[];
    if(active && (props.state.activityId!==active.id || (supportsScope.value && !form.value.id && !form.value.scorerCriteria))){reset();props.state.activityId=active?.id||'';props.state.selected=[];props.state.filters={department:'',identity:''};}
    activity.value=active;activityUnknownRatioMaxPercent.value=result.activityUnknownRatioPolicy?String(result.activityUnknownRatioPolicy.maxPercent):'';departments.value=enforced?(result.configurationCandidates?.departments||[]):departmentData.departments;identities.value=enforced?(result.configurationCandidates?.identities||[]):identityData.identities;templates.value=enforced?(result.configurationCandidates?.templates||[]):templateData.list;rows.value=result.rules;props.state.selected=props.state.selected.filter(id=>rows.value.some(row=>row.id===id));loadNotice.value='';
    if(props.state.pending){props.state.pending=false;if(props.state.resetAfterRead){reset();props.state.resetAfterRead=false;}}
  }catch(error){if(current(expected)&&request===generation)loadNotice.value=errorText(error,messages.copy_58d149dfbb);}finally{if(current(expected)&&request===generation)loading.value=false;}
}
function toggle(id){if(blocked.value)return;props.state.selected=props.state.selected.includes(id)?props.state.selected.filter(value=>value!==id):props.state.selected.concat(id);}
function toggleAll(){if(blocked.value)return;const selected=new Set(props.state.selected);for(const row of filtered.value){if(allSelected.value)selected.delete(row.id);else selected.add(row.id);}props.state.selected=[...selected];}
function invert(){if(blocked.value)return;for(const row of filtered.value)toggle(row.id);}
function clearConfig(){Object.assign(form.value,{clauseTemplateId:'',clauseTemplateName:'',clauseTemplateMode:'subjective',clauseTemplateWeight:'1',clauseCalculationMethod:'weighted_average',clauseTrimHighCount:0,clauseTrimLowCount:0,clauseTemplateConfigEditingIndex:-1});props.state.configIndex=-1;}
function cancelConfig(){if(blocked.value)return;clearConfig();editNotice.value='';}
function cancelClause(){if(blocked.value)return;const blank=freshForm();for(const key of Object.keys(blank).filter(key=>(key.startsWith('clause') && key!=='clauses')||key.startsWith('is')))form.value[key]=blank[key];clearConfig();editNotice.value='';}
async function openClause(index=-1){if(blocked.value)return;cancelClause();form.value.isRuleClauseEditorVisible=true;if(isObject.value)form.value.clauseScope='all_objects';else if(supportsScope.value)form.value.clauseScope='criteria';if(index>=0){const clause=normalizeClauseForEdit(form.value.clauses[index]);const clauseAll=clause.unknownRatioPolicies.find(policy=>policy.scopeType==='clause_all');Object.assign(form.value,{clauseTargetCriteria:forTarget(clause),clauseTargetAssignmentIds:clause.targetAssignmentIds || [],clauseObjectIds:clause.objectIds || [],clauseGroupNames:clause.groupNames || [],clauseNatureIds:clause.natureIds,clauseEditingIndex:index,clauseScope:clause.scopeType,clauseTargetIdentityId:clause.targetIdentityId,clauseTargetIdentity:clause.targetIdentity,clauseRequireAllComplete:clause.requireAllComplete,clauseUnknownRatioMaxPercent:clauseAll?String(clauseAll.maxPercent):'',clauseUnknownRatioSubsetPolicies:clause.unknownRatioPolicies.filter(policy=>policy.scopeType==='clause_templates').map(policy=>({maxPercent:String(policy.maxPercent),templateIds:(policy.templateIds||[]).slice()})),clauseTemplateConfigs:clause.templateConfigs.map(withKey)});}await reveal(clauseEditor);}
function addPartialRatioPolicy(){if(blocked.value || form.value.clauseUnknownRatioSubsetPolicies.length>=20)return;form.value.clauseUnknownRatioSubsetPolicies.push({maxPercent:'',templateIds:[]});}
function removePartialRatioPolicy(index){if(blocked.value)return;form.value.clauseUnknownRatioSubsetPolicies.splice(index,1);}
function togglePartialTemplate(policyIndex,templateId){if(blocked.value)return;const policy=form.value.clauseUnknownRatioSubsetPolicies[policyIndex];if(!policy)return;const selected=new Set(policy.templateIds||[]);if(selected.has(templateId))selected.delete(templateId);else selected.add(templateId);policy.templateIds=[...selected];}
async function openConfig(index){if(blocked.value)return;clearConfig();props.state.configIndex=index;const config=configs.value[index];if(config)Object.assign(form.value,{clauseTemplateId:config.templateId,clauseTemplateName:config.templateName,clauseTemplateMode:config.mode,clauseTemplateWeight:config.weight,clauseCalculationMethod:config.calculationMethod,clauseTrimHighCount:config.trimHighCount,clauseTrimLowCount:config.trimLowCount,clauseTemplateConfigEditingIndex:index});await nextTick();clauseEditor.value?.querySelector('.template-editor')?.scrollIntoView({block:'nearest'});}
function saveConfig(){
  if(blocked.value)return;const pending=buildPendingTemplateConfigForSave(form.value);if(pending.status!=='ready'){editNotice.value=pending.message||messages.copy_0752b95158;return;}const config=pending.config,index=props.state.configIndex;
  if(configs.value.some((item,i)=>i!==index && item.templateId===config.templateId)){editNotice.value=messages.copy_6a36edd369;return;}
  if(!Number.isInteger(config.trimHighCount)||config.trimHighCount<0||!Number.isInteger(config.trimLowCount)||config.trimLowCount<0){editNotice.value=copy.errors.requestFailed;return;}
  if(index<configs.value.length)configs.value[index]=withKey(config);else configs.value.push(withKey(config));form.value.clauseTemplateConfigs=refreshTemplateConfigSortOrder(configs.value);clearConfig();editNotice.value='';
  const ids = new Set(subjectiveConfigs.value.map(row => row.templateId));
  if (!ids.size) form.value.clauseUnknownRatioMaxPercent = '';
  form.value.clauseUnknownRatioSubsetPolicies = form.value.clauseUnknownRatioSubsetPolicies.flatMap(policy => {
    const templateIds = policy.templateIds.filter(id => ids.has(id));
    return templateIds.length || (!policy.templateIds.length && ids.size) ? [{ ...policy, templateIds }] : [];
  });
}
function moveConfig(from,to){if(blocked.value)return;const [config]=configs.value.splice(from,1);configs.value.splice(to,0,config);form.value.clauseTemplateConfigs=refreshTemplateConfigSortOrder(configs.value);clearConfig();}
function removeConfig(index){if(blocked.value)return;const removed=configs.value[index];configs.value.splice(index,1);form.value.clauseTemplateConfigs=refreshTemplateConfigSortOrder(configs.value);if(removed){form.value.clauseUnknownRatioSubsetPolicies=form.value.clauseUnknownRatioSubsetPolicies.map(policy=>({...policy,templateIds:(policy.templateIds||[]).filter(id=>id!==removed.templateId)})).filter(policy=>policy.templateIds.length);}clearConfig();}
async function saveClause() {
  if (blocked.value) return;
  if (!isObject.value && !supportsScope.value && !form.value.clauseNatureIds?.length) {
    editNotice.value = relations.selectNatureRequired;
    return;
  }
  if (!isObject.value && !supportsScope.value && form.value.clauseScope !== 'all_people' &&
      !form.value.clauseScope.endsWith('_all') && !form.value.clauseTargetIdentityId) {
    editNotice.value = messages.copy_7151fd51a0;
    return;
  }
  const result = buildRuleClausesForSave(form.value);
  const message = result.ok ? validateTargets(result.clauses) : result.message;
  if (message) { editNotice.value = message; return; }
  const index = form.value.clauseEditingIndex;
  if (index < 0 && result.clauses.length === form.value.clauses.length) {
    editNotice.value = messages.copy_7aed7111ba;
    return;
  }
  const added = result.clauses[index >= 0 ? index : result.clauses.length - 1];
  if (!added?.templateConfigs.length) { editNotice.value = messages.copy_0752b95158; return; }
  const previous = form.value.clauses[index];
  if (!isObject.value && previous && !await confirmTargetNatureChange(previous, added)) return;
  form.value.clauses = result.clauses;
  cancelClause();
}
function removeClause(index){if(blocked.value)return;form.value.clauses.splice(index,1);if(form.value.clauseEditingIndex===index)cancelClause();else if(form.value.clauseEditingIndex>index)form.value.clauseEditingIndex--;}
async function edit(row){if(blocked.value || !await discardEditor() || blocked.value)return;objective.value?.cancel();reset();Object.assign(form.value,{id:row.id,scorerCriteria:forScorer(row),scorerSelection:row.scorerSelection || 'conditions',scorerAssignmentIds:row.scorerAssignmentIds || [],natureIds:row.natureIds??(supportsScope.value?null:[]),legacyNature:(!row.scorerSelection || row.scorerSelection==='conditions') && row.natureIds==null,scorerDepartmentId:row.scorerDepartmentId,scorerDepartment:row.scorerDepartment,scorerIdentityId:row.scorerIdentityId,scorerIdentity:row.scorerIdentity,allowSelfAssessment:row.allowSelfAssessment!==false,scorerUnknownRatioMaxPercent:row.scorerUnknownRatioPolicy?String(row.scorerUnknownRatioPolicy.maxPercent):'',clauses:row.clauses.map(normalizeClauseForEdit)});await reveal(categoryEditor);}
async function write(name,data,{resetForm=false,success=messages.copy_d2758f01a6}={}){if(blocked.value)return;const expected=scope();busy.value=true;actionNotice.value='';try{let payload=data,result=null;while(true){result=await callApi(name,payload);if(result?.status!=='rescore_required')break;const impact=result.impact||{};const confirmed=await confirmAction({title:extension.rescoreRequiredTitle,body:extension.rescoreRequiredBody(impact),confirmText:extension.rescoreRequiredConfirm,cancelText:copy.common.cancel,danger:true});if(!confirmed||!current(expected))return;payload={...data,confirmRescore:true,rescoreToken:impact.rescoreToken};}requireSuccess(result);if(!current(expected))return;props.state.pending=true;props.state.resetAfterRead=resetForm;await Promise.all([load(),objective.value?.reload()]);if(current(expected) && loadNotice.value)showToast(success);}catch(error){if(current(expected))actionNotice.value=errorText(error,messages.copy_215e3c57da);}finally{if(current(expected))busy.value=false;}}
async function confirmScope(values){const expected=scope(),baseline=JSON.stringify(form.value);const confirmed=await confirmAction({title:relations.legacyScopeChangeTitle,body:relations.legacyScopeChangeHelp(natures.value.filter(item=>values.includes(item.id)).map(item=>item.name)),confirmText:relations.confirmScopeChange,cancelText:copy.common.cancel});return confirmed&&current(expected)&&baseline===JSON.stringify(form.value);}
async function confirmTargetNatureChange(previous, next) {
  const natures = forTarget(next).natureIds;
  if (previous.scopeType === 'assignments' || forTarget(previous).natureIds !== null ||
      !Array.isArray(natures) || !natures.length) return true;
  return confirmScope(natures);
}
async function save() {
  if (blocked.value) return;
  const draft = form.value;
  const result = buildRuleClausesForSave(draft);
  const message = validateScorer(draft) || result.message || validateTargets(result.clauses);
  if (message || !result.ok || !result.clauses.length) {
    actionNotice.value = message || messages.copy_b9e48da987;
    return;
  }
  if (result.clauses.some(clause => !clause.templateConfigs.length)) {
    actionNotice.value = messages.copy_0752b95158;
    return;
  }
  const ratio = buildScorerUnknownRatioPolicy(result.clauses.some(clause =>
    clause.templateConfigs.some(isSubjective)) ? draft.scorerUnknownRatioMaxPercent : null);
  if (!ratio.ok) { actionNotice.value = ratio.message; return; }
  const selectedNatures = draft.scorerSelection === 'criteria' ? draft.scorerCriteria.natureIds : draft.natureIds;
  if (draft.scorerSelection !== 'assignments' && draft.legacyNature && selectedNatures?.length &&
      !await confirmScope(selectedNatures)) return;
  const previous = draft.clauses[draft.clauseEditingIndex];
  if (!isObject.value && previous && !await confirmTargetNatureChange(previous, result.clauses[draft.clauseEditingIndex])) return;
  return write('saveRateRule', { ...scorerPayload(draft), activityId: activity.value.id, activityName: activity.value.name,
    scorerUnknownRatioPolicy: ratio.policy, clauses: result.clauses }, { resetForm: true });
}
function saveActivityUnknownRatioPolicy(){if(blocked.value)return;const ratio=buildScorerUnknownRatioPolicy(activityUnknownRatioMaxPercent.value);if(!ratio.ok){actionNotice.value=ratio.message;return;}return write('saveActivityUnknownRatioPolicy',{activityId:activity.value.id,maxPercent:ratio.policy?ratio.policy.maxPercent:null},{success:messages.copy_d2758f01a6});}
function apply() {
  if (blocked.value) return;
  const result = buildRuleClausesForBatchApply(form.value);
  const selected = rows.value.filter(row => props.state.selected.includes(row.id));
  if (!selected.length) { actionNotice.value = messages.copy_78e3986a7f; return; }
  const message = result.message || validateTargets(result.clauses) || selected.map(validateScorer).find(Boolean);
  if (!result.ok || message) { actionNotice.value = message; return; }
  return write('batchSaveRateRules', {
    rules: selected.map(row => ({ ...scorerPayload(row), activityId: activity.value.id, activityName: activity.value.name,
      clauses: result.clauses, mode: 'replace' }))
  }, { success: messages.copy_3bf6e80d99 });
}
function generate(){return write('generateRateTargetRules',{activityId:activity.value?.id},{success:messages.copy_7ca6a5ec8a});}
async function remove(row){if(blocked.value)return;const target={id:row.id,label:row.scorerSelection === 'assignments' ? scopeCopy.summary([scorerSummary(row), scopeCopy.values(peopleFor(row.scorerAssignmentIds).map(person => scopeCopy.summary([person.name, person.assignmentLabel].filter(Boolean))))]) : scorerSummary(row)},expected=scope();busy.value=true;let confirmed=false;try{confirmed=await confirmAction({title:messages.copy_492761e445,body:target.label+'\n'+messages.copy_06219d4706,danger:true,confirmText:copy.common.confirm,cancelText:copy.common.cancel});}finally{if(current(expected))busy.value=false;}if(confirmed && current(expected) && !props.disabled)return write('deleteRateRule',{id:target.id},{success:messages.copy_5398fec054});}
watch(scope, () => {
  generation++;
  rows.value = [];
  assignments.value = [];
  props.state.selected = [];
  props.state.filters = {department:'',identity:''};
  reset();
});
watch(()=>busy.value||objectiveBusy.value||picking.value||scopePicking.value||drag.state.active||scorerPicker.value||targetPicker.value||objectPicker.value,value=>emit('busy',value),{flush:'sync'});watch([scope,()=>props.subjective],load,{immediate:true});onBeforeUnmount(()=>{disposed=true;generation++;emit('busy',false);});
</script>
<style scoped>
.scope-chip { max-width:100%;white-space:normal;overflow-wrap:anywhere; }
.category-scope { display:grid; grid-template-columns:calc(4 * var(--ui-type-label)) minmax(0,1fr); align-items:center; gap:var(--ui-inline-gap); }
.category-role { color:var(--ui-text-muted); font-size:var(--ui-type-label); font-weight:700; }
.category-scope > .chip { justify-self:start; }
.category-policy { grid-column:1 / -1; }
.rule-row strong { overflow-wrap:anywhere; }
.rule-scroll {
  min-width:0; max-height:var(--ui-template-list-max-height);
  overflow-y:auto; overscroll-behavior:contain;
}
.rule-scroll > * { flex-shrink:0; min-width:0; }
.rule-scroll .chip { max-width:100%;white-space:normal;overflow-wrap:anywhere; }
.rule-scroll .rule-row > .chip { align-self:flex-start; }
.rule-scroll .rule-row > * { min-width:0;flex-shrink:0; }
.rule-row { flex-direction:column;align-items:stretch;flex:none;min-width:0; }
.ratio-activity-row { display:grid;grid-template-columns:minmax(0,1fr) auto;gap:var(--ui-inline-gap);align-items:end; }
.ratio-activity-row .field { min-width:0; }
.ratio-percent { min-width:0; text-align:center; padding-inline:var(--ui-inline-gap); }
.ratio-percent::placeholder { text-align:center; color:var(--ui-text-muted); }
.ratio-activity-save { margin:0;white-space:nowrap; }
.ratio-add .btn { width:auto;flex:none; }
.rule-actions { display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--ui-inline-gap); }
@media (max-width: 519px) {
  .ratio-add ~ .rule-row > .rule-actions { display:flex; flex-wrap:wrap; }
  .ratio-add ~ .rule-row .compact-choice {
    flex:1 0 max-content;
    width:auto;
    min-width:calc((100% - var(--ui-inline-gap)) / 2);
    max-width:100%;
    word-break:break-all;
    text-wrap:balance;
  }
  .config-pane ~ .rule-actions > .btn { padding-inline:var(--ui-inline-gap); }
}
.switch-row { display:flex;align-items:center;justify-content:space-between;gap:var(--ui-inline-gap); }
.switch-row > .stack-tight { min-width:0; }
.config-pane { min-width:0; }
.drag-handle { touch-action:none; }
.rule-dragging { opacity:var(--ui-disabled-opacity); }
.question-ghost { position:fixed;z-index:var(--ui-template-drag-layer);pointer-events:none;box-sizing:border-box; }
</style>
