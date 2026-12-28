<template>
  <div class="page stack">
    <WorkspaceHero
      :page-name="copy.audit.createTitle"
      :person-name="displayName"
      :identity-name="roleLine"
      :organization-name="orgName"
      @switch="goWorkRole"
    />

    <section class="card stack">
      <div class="panel-head">
        <span class="section-title">{{ copy.audit.createTitle }}</span>
        <button type="button" class="btn-quiet" :disabled="submitting" @click="goBack">{{ copy.audit.actionBackToList }}</button>
      </div>

      <p v-if="loadNotice" ref="notice" class="notice-line" role="alert">{{ loadNotice }}</p>

      <div v-if="loadingTemplates" class="empty-state"><AppLoading :text="copy.common.loading" /></div>
      <button v-else-if="!templates.length && loadNotice" type="button" class="btn-quiet" @click="loadTemplates">{{ signing.retry }}</button>
      <div v-else-if="!templates.length" class="empty-state">{{ copy.audit.createNoTemplate }}</div>

      <template v-else-if="!closed">
        <div class="stack-tight">
          <span class="field-label">{{ copy.audit.createTemplateLabel }}</span>
          <div class="list">
            <button
              v-for="template in templates"
              :key="template.id"
              type="button"
              class="template-row"
              :class="{ 'template-row-active': templateId === template.id }"
              :disabled="submitting"
              :aria-pressed="templateId === template.id"
              @click="selectTemplate(template)"
            >
              <span class="list-row-title break-all">{{ template.name }}</span>
              <span v-if="template.description" class="muted break-all">{{ template.description }}</span>
              <span class="soft">{{ nativeCopy.stepCount(template.stepCount) }}</span>
            </button>
          </div>
        </div>

        <AuditStepPreview v-if="templateId" :items="steps" :loading="previewLoading" :error="previewError"
          :disabled="submitting" @retry="previewSteps" />

        <label class="field">
          <span class="field-label">{{ copy.audit.createTitleLabel }}</span>
          <input
            v-model="title"
            :disabled="submitting"
            class="field-input"
            type="text"
            :placeholder="copy.audit.createTitlePlaceholder"
          />
        </label>

        <label class="field">
          <span class="field-label">{{ copy.audit.createDescLabel }}</span>
          <textarea
            v-model="description"
            :disabled="submitting"
            class="field-input field-textarea"
            :placeholder="copy.audit.createDescPlaceholder"
          ></textarea>
        </label>

        <div class="stack-tight">
          <span class="field-label">{{ copy.audit.createFilesLabel }}</span>
          <FileInput
            class="field-input"
            :disabled="submitting"
            multiple
            @change="onFilesPicked"
          />
          <div v-if="files.length" class="list">
            <div v-for="(file, index) in files" :key="file.key" class="list-row">
              <div class="list-row-main stack-tight">
                <span class="list-row-title break-all">{{ file.name }}</span>
                <span class="soft">{{ fileSizeText(file.size) }}</span>
              </div>
              <div class="list-row-actions">
                <button type="button" class="btn-quiet btn-quiet-danger" :disabled="submitting" @click="removeFile(index)">
                  {{ copy.audit.createRemoveFile }}
                </button>
              </div>
            </div>
          </div>
        </div>

        <button type="button" class="btn btn-primary" :disabled="!ready" @click="submit">
          {{ submitting ? copy.audit.createSubmitting : copy.audit.createSubmit }}
        </button>
      </template>
    </section>
  </div>
</template>

<script setup>
import FileInput from '@/components/FileInput.vue';
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
import { onBeforeRouteLeave, useRouter } from 'vue-router';
import AuditStepPreview from '@/components/AuditStepPreview.vue';
import nativeCopy from '@/locales/zh-CN/shared/generated/subpackages/audit/pages/submissionDetail/submissionDetail.js';
import signing from '@/locales/zh-CN/shared/auditSigning.js';
import WorkspaceHero from '@/components/WorkspaceHero.vue';
import copy from '@/locales/zh-CN/index.js';
import { callApi, createResultError, errorText, requireSuccess } from '@/runtime/api.js';
import { MAX_AUDIT_FILE_BYTES, auditResultUnknown, readFileAsBase64 } from '@/runtime/audit.js';
import { roleLabelOf, session } from '@/runtime/session.js';

const router = useRouter();

const templates = ref([]);
const loadingTemplates = ref(true);
const templateId = ref('');
const steps = ref([]);
const previewLoading = ref(false);
const previewError = ref('');
let previewRequest = 0;
const title = ref('');
const description = ref('');
const files = ref([]);
const submitting = ref(false);
const loadNotice = ref('');
const notice = ref(null);
const closed = ref(false);
const ready = computed(() => !submitting.value && !closed.value && !previewLoading.value && steps.value.length > 0);
function showIssue(message) {
  loadNotice.value = message;
  nextTick(() => notice.value?.scrollIntoView({ block: 'center' }));
}
let fileSeed = 0;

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

function fileSizeText(size) {
  const value = Number(size || 0);
  if (!value) return '';
  return value >= 1024 * 1024
    ? (value / (1024 * 1024)).toFixed(1) + 'MB'
    : Math.max(1, Math.round(value / 1024)) + 'KB';
}

function selectTemplate(template) {
  if (submitting.value || closed.value || (templateId.value === template.id && !previewError.value)) return;
  templateId.value = template.id;
  previewSteps();
}

async function previewSteps() {
  if (submitting.value || closed.value || !templateId.value) return;
  const request = ++previewRequest;
  steps.value = [];
  previewLoading.value = true;
  previewError.value = '';
  try {
    const result = await callApi('previewTemplateSteps', { templateId: templateId.value });
    if (request !== previewRequest) return;
    if (result.status === 'success' && Array.isArray(result.steps) && result.steps.length) {
      steps.value = result.steps;
    } else {
      previewError.value = nativeCopy.copy_3a89b81529;
    }
  } catch (error) {
    if (request === previewRequest) previewError.value = errorText(error, nativeCopy.copy_3a89b81529);
  } finally {
    if (request === previewRequest) previewLoading.value = false;
  }
}

function onFilesPicked(event) {
  const picked = Array.from(event.target.files || []);
  const accepted = [];
  for (const file of picked) {
    if (file.size > MAX_AUDIT_FILE_BYTES) {
      loadNotice.value = copy.audit.createFileTooLarge;
      continue;
    }
    accepted.push({ key: 'file-' + (++fileSeed), name: file.name, size: file.size, file });
  }
  files.value = files.value.concat(accepted);
  event.target.value = '';
}

function removeFile(index) {
  files.value = files.value.filter((_, current) => current !== index);
}

async function loadTemplates() {
  loadingTemplates.value = true;
  loadNotice.value = '';
  try {
    const result = requireSuccess(await callApi('listAvailableFlowTemplates', {}), copy.audit.loadFailed);
    templates.value = Array.isArray(result.templates) ? result.templates : [];
    if (templates.value.length === 1) selectTemplate(templates.value[0]);
  } catch (error) {
    templates.value = [];
    loadNotice.value = errorText(error, copy.audit.loadFailed);
  } finally {
    loadingTemplates.value = false;
  }
}

async function submit() {
  if (!ready.value) return;
  if (!title.value.trim()) {
    showIssue(copy.audit.createTitleRequired);
    return;
  }
  if (!files.value.length) {
    showIssue(copy.audit.createFilesRequired);
    return;
  }
  loadNotice.value = '';
  submitting.value = true;
  let sent = false;
  try {
    // 先逐个上传附件拿到服务端标识，再随申请一起提交，这条链路与小程序一致。
    const serverFiles = [];
    for (const item of files.value) {
      const base64 = await readFileAsBase64(item.file);
      const uploadResult = await callApi('uploadAuditFile', {
        fileBase64: base64,
        fileName: item.name,
        mimeType: item.file.type || ''
      });
      if (uploadResult.status !== 'success') {
        throw createResultError(uploadResult, copy.audit.actionFailed);
      }
      serverFiles.push({
        fileId: uploadResult.fileId,
        fileName: uploadResult.fileName,
        mimeType: uploadResult.mimeType,
        fileSize: uploadResult.fileSize,
        fileHash: uploadResult.fileHash,
        fileToken: uploadResult.fileToken
      });
    }
    sent = true;
    const created = await callApi('startAuditSubmission', {
      templateId: templateId.value,
      title: title.value.trim(),
      description: description.value,
      files: serverFiles,
      stepOverrides: []
    });
    if (created.status !== 'success') {
      throw createResultError(created, copy.audit.actionFailed);
    }
    closed.value = true;
    await router.replace({ name: 'auditMySubmissions' });
  } catch (error) {
    if (sent && auditResultUnknown(error)) {
      closed.value = true;
      showIssue(nativeCopy.copy_8831c65b75);
    } else {
      showIssue(errorText(error, copy.audit.actionFailed));
    }
  } finally {
    submitting.value = false;
  }
}

function goBack() {
  router.push({ name: 'auditMySubmissions' });
}

onMounted(loadTemplates);
onBeforeRouteLeave(() => session.status !== 'authenticated' || !submitting.value || closed.value);
onBeforeUnmount(() => { previewRequest++; });
</script>

<style scoped>
.panel-head > .btn-quiet {
  flex-shrink: 0;
}

.template-row {
  display: flex;
  flex-direction: column;
  gap: var(--ui-label-gap);
  width: 100%;
  padding: var(--ui-list-padding-y) var(--ui-list-padding-x);
  text-align: left;
  cursor: pointer;
}

.field-textarea {
  min-height: 84px;
  line-height: 1.5;
  resize: vertical;
}
</style>
