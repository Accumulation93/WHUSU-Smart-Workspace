<template>
  <div class="page stack">
    <WorkspaceHero
      :page-name="copy.audit.signatureTitle"
      :person-name="displayName"
      :identity-name="roleLine"
      :organization-name="orgName"
      @switch="goWorkRole"
    />

    <section class="card stack">
      <div class="stack-tight">
        <div class="panel-head">
          <span class="section-title">{{ copy.audit.signatureTitle }}</span>
          <button type="button" class="btn-quiet" :disabled="busy" @click="togglePad">
            {{ padVisible ? copy.audit.signatureCancel : copy.audit.signatureNew }}
          </button>
        </div>
        <span class="panel-note">{{ copy.audit.signaturePanelNote }}</span>
      </div>

      <div v-if="listError" class="notice-line row row-wrap" role="alert">
        <span>{{ listError }}</span>
        <button type="button" class="btn-quiet" :disabled="busy" @click="load()">{{ signing.retry }}</button>
      </div>
      <p v-if="actionError" class="notice-line" role="alert">{{ actionError }}</p>

      <div v-if="padVisible" class="stack-tight">
        <p class="soft">{{ copy.audit.signatureHint }}</p>
        <img v-if="newImage" class="signature-preview" :src="newImage" :alt="signing.padTitle" />
        <div class="row row-wrap">
          <button type="button" class="btn-quiet" :disabled="busy" @click="openPad">{{ signing.rewrite }}</button>
        </div>
        <label class="field">
          <span class="field-label">{{ copy.audit.signatureNameLabel }}</span>
          <input
            v-model="newName"
            :disabled="saving"
            class="field-input"
            type="text"
            :placeholder="copy.audit.signatureNamePlaceholder"
          />
        </label>
        <button type="button" class="btn btn-primary" :disabled="busy || !!listError" @click="save">
          <AppLoading v-if="saving" compact />{{ copy.audit.signatureSave }}
        </button>
      </div>

      <div v-if="loading" class="empty-state"><AppLoading :text="signing.signatureLoading" /></div>
      <div v-else-if="!listError && !signatures.length" class="empty-state">{{ copy.audit.signatureEmpty }}</div>
      <div v-else-if="!listError" class="list">
        <div v-for="signature in signatures" :key="signature.id" class="list-row">
          <div class="list-row-main stack-tight">
            <span class="row row-wrap">
              <span class="list-row-title">{{ signature.name }}</span>
              <span v-if="signature.isDefault" class="chip chip-green">{{ copy.audit.signatureDefaultBadge }}</span>
            </span>
            <img v-if="signature.imageData" class="signature-preview" :src="signature.imageData" :alt="signature.name" />
            <span class="soft">{{ detailTimeText(signature.createdAt, signature.createdAtReviewStatus) }}</span>
          </div>
          <div class="list-row-actions">
            <button
              v-if="!signature.isDefault"
              type="button"
              class="btn-quiet"
              :disabled="busy"
              @click="change(signature, false)"
            >
              {{ copy.audit.signatureSetDefault }}
            </button>
            <button type="button" class="btn-quiet btn-quiet-danger" :disabled="busy" @click="change(signature, true)">
              {{ copy.audit.signatureDelete }}
            </button>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import WorkspaceHero from '@/components/WorkspaceHero.vue';
import copy from '@/locales/zh-CN/index.js';
import { callApi, errorText, requireSuccess } from '@/runtime/api.js';
import { auditRequests } from '@/runtime/auditRequests.js';
import { detailTimeText } from '@/runtime/audit.js';
import { confirmAction } from '@/runtime/notify.js';
import { roleLabelOf, session } from '@/runtime/session.js';
import signing from '@/locales/zh-CN/shared/auditSigning.js';
import { signingDrafts, setSigningHandoff, getSigningHandoff } from '@/runtime/signingDrafts.js';

const router = useRouter();

const signatures = ref([]);
const loading = ref(false);
const saving = ref(false);
const requests = auditRequests();
const updating = ref(false);
const busy = computed(() => loading.value || saving.value || updating.value);
const listError = ref('');
const actionError = ref('');
let active = true;
const padVisible = ref(false);
const newName = ref('');

const newImage = ref('');

function openPad() {
  if (busy.value) return;
  const draft = signingDrafts.open('personal-signature-new');
  const handoff = {
    kind: 'template', draft, file: { id: 'personal-signature-new', fileName: signing.padTitle },
    pad: true, mode: 'pen', templateName: newName.value, back: { name: 'auditSignatures' }, result: null
  };
  handoff.confirm = exports => { handoff.result = exports; };
  setSigningHandoff(handoff);
  router.push({ name: 'auditSigning' });
}

let hasStroke = false;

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

function togglePad() {
  if (busy.value) return;
  padVisible.value = !padVisible.value;
  actionError.value = '';
  if (padVisible.value) {
    openPad();
  }
}

function validTemplates(rows) {
  if (!Array.isArray(rows)) return false;
  const ids = new Set();
  return rows.every(row => {
    const id = typeof row?.id === 'string' ? row.id.trim() : '';
    if (!id || ids.has(id) || typeof row.name !== 'string') return false;
    ids.add(id);
    return true;
  });
}

async function load(afterWrite = false) {
  if (!active || loading.value) return;
  signatures.value = [];
  loading.value = true;
  listError.value = '';
  try {
    const result = requireSuccess(await requests.call('listMySignatures', {}), signing.signatureFailed);
    if (!active) return;
    if (!validTemplates(result.signatures)) {
      listError.value = afterWrite ? signing.pendingRead : signing.signatureFailed;
      return;
    }
    signatures.value = result.signatures;
  } catch (error) {
    if (!active) return;
    listError.value = afterWrite ? signing.pendingRead : errorText(error, signing.signatureFailed) || signing.signatureFailed;
  } finally {
    loading.value = false;
  }
}

async function save() {
  if (!active || busy.value || listError.value) return;
  if (!newName.value.trim()) {
    actionError.value = copy.audit.signatureNameRequired;
    return;
  }
  if (!hasStroke) {
    actionError.value = copy.audit.signatureEmptyCanvas;
    return;
  }

  const imageData = newImage.value;
  saving.value = true;
  actionError.value = '';
  try {
    const result = await callApi('saveSignature', {
      name: newName.value.trim(),
      imageData,
      isDefault: signatures.value.length === 0
    });
    if (!active) return;
    requireSuccess(result, copy.audit.signatureSaveFailed);
    const transfer = getSigningHandoff();
    if (transfer?.kind === 'template') { transfer.result = null; transfer.draft.files = {}; }
    newImage.value = ''; hasStroke = false;
    newName.value = '';
    padVisible.value = false;
    await load(true);
  } catch (error) {
    actionError.value = errorText(error, copy.audit.signatureSaveFailed);
  } finally {
    saving.value = false;
  }
}

async function change(signature, removing) {
  if (!active || busy.value || listError.value || !signatures.value.includes(signature)) return;
  updating.value = true;
  try {
    if (removing) {
      const confirmed = await confirmAction({
        title: copy.audit.signatureDeleteConfirmTitle,
        body: copy.audit.signatureDeleteConfirmBody,
        confirmText: copy.audit.signatureDelete,
        cancelText: copy.common.cancel,
        danger: true
      });
      if (!confirmed || !active) return;
    }
    actionError.value = '';
    const result = removing
      ? await callApi('deleteSignature', { id: signature.id })
      : await callApi('setDefaultSignature', { id: signature.id });
    requireSuccess(result, copy.audit.signatureSaveFailed);
    if (!active) return;
    await load(true);
  } catch (error) {
    actionError.value = errorText(error, copy.audit.signatureSaveFailed);
  } finally {
    updating.value = false;
  }
}

onBeforeUnmount(() => {
  active = false;
  requests.dispose();
});

onMounted(()=>{const handoff=getSigningHandoff();if(handoff&&handoff.kind==='template'&&handoff.result){newImage.value=handoff.result[0].imageData;newName.value=handoff.templateName;padVisible.value=true;hasStroke=true;}load();});
</script>

<style scoped>
.signature-preview {
  display: block;
  max-width: min(100%, 200px);
  max-height: 90px;
  border-radius: var(--ui-list-radius);
  background: var(--ui-field-bg);
}

.panel-head > .btn-quiet {
  flex: none;
}

.notice-line > span {
  flex: 1 1 auto;
  min-width: 0;
  overflow-wrap: anywhere;
}

@media (max-width: 519px) {
  .list-row {
    flex-direction: column;
    align-items: stretch;
  }

  .list-row-actions {
    flex-wrap: wrap;
    justify-content: flex-end;
  }
}
</style>
