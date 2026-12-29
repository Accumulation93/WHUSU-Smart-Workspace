<template>
  <div class="page stack">
    <WorkspaceHero
      :page-name="homeCopy.hr"
      :person-name="displayName"
      :identity-name="roleLine"
      :organization-name="orgName"
      @switch="goWorkRole"
    />
    <AuthorizedManagementTabs v-slot="{ hasPrimaryTabs, access }" sub-app="hr" :business-label="homeCopy.hr" :blocked="saving">
    <div v-if="canViewDirectory(access)" class="tabs" :class="hasPrimaryTabs ? 'workspace-secondary-tabs' : 'workspace-primary-tabs'" role="tablist"><button class="tab" :class="{ 'tab-active': hrTab === 'profile' }" :disabled="saving" @click="hrTab = 'profile'">{{ directoryCopy.profile }}</button><button class="tab" :class="{ 'tab-active': hrTab === 'directory' }" :disabled="saving" @click="hrTab = 'directory'">{{ directoryCopy.title }}</button></div>
    <ContactDirectory v-if="hrTab === 'directory' && canViewDirectory(access)" :initial-key="String(route.query.contactKey || '')" />
    <form v-else class="card stack" @submit.prevent="save" @input="saveNotice = ''" @change="saveNotice = ''">
      <div class="panel-head">
        <span class="section-title">{{ homeCopy.hr }}</span>
        <span v-if="profileData && !loadNotice && !fieldsNotApplicable" class="chip chip-sky">{{ profileStatus.modeText || homeCopy.noTemplate }}</span>
      </div>
      <template v-if="!fieldsNotApplicable">
        <p v-if="profileData?.template?.description" class="muted">{{ profileData.template.description }}</p>
        <span v-if="profileStatus.statusText && !loadNotice && profileStatus.statusText !== saveNotice" class="chip chip-sky">{{ profileStatus.statusText }}</span>
        <span v-if="profileStatus.completenessText && !loadNotice" class="chip chip-sky">{{ profileStatus.completenessText }}</span>
        <p v-if="profileData?.auditStatus === 'pending' && !loadNotice" class="muted">{{ homeCopy.profilePending }}</p>
        <p v-if="profileData?.rejectionReason" class="notice-line"><strong>{{ homeCopy.rejectionReasonLabel }}</strong> {{ profileData.rejectionReason }}</p>
      </template>
      <div v-if="fields.length" class="profile-fields">
        <div v-for="field in fields" :key="field.key" class="list-row" :class="{ 'profile-field-wide': !['name', 'studentId'].includes(field.key) }">
          <div class="list-row-main stack-tight">
            <span class="soft">{{ field.label }}</span>
            <span class="list-row-title break-all">{{ field.value }}</span>
          </div>
        </div>
      </div>
      <p class="muted">{{ homeCopy.profileManagedByAdmin }}</p>
      <div v-if="loading" class="empty-state"><AppLoading :text="homeCopy.loadingProfile" /></div>
      <p v-if="loadNotice" class="notice-line" role="alert">{{ loadNotice }}</p>
      <button v-if="loadNotice" type="button" class="btn btn-secondary" @click="load()">{{ homeCopy.reloadProfile }}</button>
      <div v-if="profileData && !fieldsNotApplicable" class="stack">
      <p v-if="!loading && !loadNotice && !profileData.template?.fields?.length" class="empty-state">{{ homeCopy.noExtraProfile }}</p>
      <div v-for="field in profileData.template?.fields || []" :key="field.id" class="field">
        <label class="field-label" :for="['date', 'datetime'].includes(field.type) ? undefined : 'profile-' + field.id">{{ field.label }} <span v-if="field.required">*</span></label>
        <HrDateField v-if="['date', 'datetime'].includes(field.type)" v-model="values[field.id]" :type="field.type" :label="field.label" :required="field.required" :disabled="readonly || saving || loading || !!loadNotice" />
        <WrappingSelect v-else-if="field.type === 'sequence'" :label="values[field.id] || homeCopy.select">
          <select :id="'profile-' + field.id" v-model="values[field.id]" :required="field.required" :disabled="readonly || saving || loading || !!loadNotice">
            <option value="">{{ homeCopy.select }}</option>
            <option v-for="option in field.options" :key="option" :value="option">{{ option }}</option>
          </select>
        </WrappingSelect>
        <input v-else :id="'profile-' + field.id" v-model="values[field.id]" class="field-input" :type="inputType(field)"
          :required="field.required" :disabled="readonly || saving || loading || !!loadNotice" :step="field.type === 'number' ? (field.allowDecimal ? 'any' : '1') : undefined"
          :min="field.type === 'number' ? field.minValue : undefined" :max="field.type === 'number' ? field.maxValue : undefined" />
        <span v-if="field.hint" class="muted">{{ field.hint }}</span>
      </div>
      <p v-if="saveNotice" class="notice-line" :class="{ 'notice-line-info': saveConfirmed }" role="status">{{ saveNotice }}</p>
      <button v-if="!readonly && profileData.template?.fields?.length" class="btn btn-primary" type="submit" :disabled="saving || loading || !!loadNotice">
        <AppLoading v-if="saving" compact />{{ profileData.template.editMode === 'audit' ? homeCopy.submitReview : homeCopy.saveProfile }}
      </button>
      </div>
    </form>
    </AuthorizedManagementTabs>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { useRouter, useRoute } from 'vue-router';
import WorkspaceHero from '@/components/WorkspaceHero.vue';
import { hasCapability } from '@/shared/authorizationAccessView.js';
import AuthorizedManagementTabs from '@/components/AuthorizedManagementTabs.vue';
import ContactDirectory from '@/components/ContactDirectory.vue';
import directoryCopy from '@/locales/zh-CN/shared/contactDirectory.js';
import WrappingSelect from '@/components/WrappingSelect.vue';
import HrDateField from '@/components/HrDateField.vue';
import copy from '@/locales/zh-CN/index.js';
import homeLocale from '@/locales/zh-CN/shared/home.js';
import personnelCopy from '@/locales/zh-CN/shared/adminPersonnel.js';
import profileStatusView from '@/shared/hrProfileStatusView.js';
import { callApi, errorText, requireSuccess } from '@/runtime/api.js';
import { roleLabelOf, session } from '@/runtime/session.js';

const router = useRouter();
const route = useRoute();
const canViewDirectory = access => session.identityModel !== 'unified' || hasCapability(access, 'contacts.entries.read', false);
const hrTab = ref(route.query.tab === 'directory' ? 'directory' : 'profile');
watch(() => route.query.tab, tab => { if (tab === 'directory') hrTab.value = 'directory'; });
const homeCopy = homeLocale.text;
const loading = ref(true);
const loadNotice = ref('');
const fields = ref([]);
const profileData = ref(null);
const fieldsNotApplicable = computed(() => profileData.value?.profileFieldsNotApplicable === true);
const values = ref({});
const saving = ref(false);
const saveNotice = ref('');
const saveConfirmed = ref(false);
const profileStatus = computed(() => profileStatusView.describeProfile(profileData.value, homeCopy));
const readonly = computed(() => !profileStatus.value.editable);
let generation = 0;
onBeforeUnmount(() => { generation++; });
function inputType(field) {
  return { number: 'number', phone: 'tel', email: 'email' }[field.type] || 'text';
}
async function save() {
  if (saving.value || readonly.value || loading.value || loadNotice.value || !profileData.value?.template?.fields?.length) return;
  const request = generation;
  const context = session.context?.contextId;
  saving.value = true;
  saveNotice.value = '';
  saveConfirmed.value = false;
  try {
    const submitted = { ...values.value };
    const result = requireSuccess(await callApi('submitUserHrProfile', { values: submitted }));
    if (request !== generation || context !== session.context?.contextId) return;
    await load(result.mode || 'submitted');
  } catch (error) {
    if (request !== generation || context !== session.context?.contextId) return;
    if (error.code === 'self_profile_form_changed') loadNotice.value = personnelCopy.selfProfileFormChanged;
    else if (error.code === 'self_profile_empty') saveNotice.value = personnelCopy.selfProfileEmpty;
    else if (['invalid_params', 'invalid_request', 'rate_limited'].includes(error.status)) saveNotice.value = errorText(error, homeCopy.saveFailed);
    else loadNotice.value = errorText(error, homeCopy.saveFailed);
  } finally {
    if (request === generation) saving.value = false;
  }
}

const displayName = computed(() => {
  const context = session.context || {};
  return context.name || (session.user && session.user.name) || '';
});
const orgName = computed(() => (session.context && session.context.organizationName) || '');
const roleLine = computed(() => {
  const context = session.context;
  if (!context) return '';
  return context.assignmentLabel || context.identityName || roleLabelOf(context);
});

function goWorkRole() {
  router.push({ name: 'workRole' });
}

async function load(savedMode = '') {
  const request = ++generation;
  const contextId = session.context?.contextId;
  loading.value = true;
  loadNotice.value = '';
  saveNotice.value = '';
  try {
    const result = requireSuccess(await callApi('getUserHrProfile', {}));
    if (request !== generation || contextId !== session.context?.contextId) return;
    profileData.value = result;
    values.value = { ...result.values, ...(result.auditStatus === 'pending' ? result.pendingValues : {}) };
    if (savedMode) {
      saveConfirmed.value = true;
      const status = profileStatus.value.statusText;
      saveNotice.value = status && status !== homeCopy.profileStatusUnknown ? status
        : savedMode === 'direct' ? homeCopy.profileReviewApproved
        : savedMode === 'audit' ? homeCopy.profileReviewPending : homeCopy.profileSent;
    }
    const profile = result.profile || result.user || {};
    const context = session.context || {};
    fields.value = [
      { key: 'name', label: copy.hr.nameLabel, value: profile.name || displayName.value },
      { key: 'studentId', label: homeCopy.studentId, value: profile.studentId || '' },
      { key: 'department', label: homeCopy.belongingDepartment, value: profile.department || context.department || '' },
      { key: 'identity', label: copy.hr.identityLabel, value: profile.identity || profile.identityName || context.identityCategoryName || context.identityName || '' },
      { key: 'workGroup', label: homeCopy.workDivision, value: profile.workGroup || context.workGroup || '' }
    ].filter(field => !['workGroup', 'department'].includes(field.key) || field.value);
  } catch (error) {
    if (request !== generation || contextId !== session.context?.contextId) return;
    if (error.statusCode === 403 || ['forbidden', 'org_access_denied', 'permission_denied'].includes(error.status)) {
      profileData.value = null;
      values.value = {};
      fields.value = [];
    }
    if (savedMode === 'submitted') {
      saveConfirmed.value = true;
      saveNotice.value = homeCopy.profileSent;
    }
    loadNotice.value = savedMode === 'direct' ? homeCopy.profileSavedReadFailed
      : savedMode === 'audit' ? homeCopy.profileSubmittedReadFailed : errorText(error, copy.errors.requestFailed);
  } finally {
    if (request === generation) {
      loading.value = false;
      saving.value = false;
    }
  }
}

watch(() => session.context?.contextId, () => { fields.value = []; profileData.value = null; values.value = {}; saveNotice.value = ''; load(); }, { immediate: true });
</script>
<style scoped>
form.card { overflow-wrap: anywhere; }
.profile-fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--ui-field-gap); }
.profile-field-wide { grid-column: 1 / -1; }
</style>
