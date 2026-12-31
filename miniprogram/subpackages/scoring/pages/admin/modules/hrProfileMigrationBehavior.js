const appToast = require('../../../../../utils/appToast');
const showActionIssue = require('../../../../../utils/actionFeedback');
const orgSession = require('../../../../../utils/orgSession');
const valueValidation = require('../../../../../utils/hrValueValidation');
const validationCopy = require('../../../../../locales/zh-CN/hrValueValidation');
const copy = require('../../../../../locales/zh-CN/hrProfileMigration');
const feedback = require('../../../../../locales/zh-CN/requestFeedback');
const { showShortToast, getErrorText, formatHrProfileValue } = require('./adminUtils');

function sameNameMatch(source, targetFields) {
  const label = String(source.label || '').trim().toLowerCase();
  if (!label) return null;
  const matches = (targetFields || []).filter((target) => String(target.label || '').trim().toLowerCase() === label);
  return matches.length === 1 ? matches[0] : null;
}

function buildFieldPlan(sourceFields, targetFields) {
  const used = new Set();
  return (sourceFields || []).map((source) => {
    const targetOptions = (targetFields || []).filter((target) => target.type === 'text' || target.type === source.type || source.type === 'text');
    const suggested = sameNameMatch(source, targetOptions);
    const target = suggested && !used.has(suggested.id) ? suggested : null;
    if (target) used.add(target.id);
    return {
      sourceFieldId: source.id,
      label: source.label,
      typeLabel: source.type,
      action: target ? 'copy' : 'skip',
      targetTemplateFieldId: target ? target.id : '',
      targetOptions: targetOptions.map((item) => ({ id: item.id, displayLabel: item.label })),
      targetIndex: target ? targetOptions.findIndex((item) => item.id === target.id) : 0,
      conflictPolicy: 'keep'
    };
  });
}

function detailPersonId(data) {
  const profile = data.detailHrProfile || {};
  if (profile.personId) return profile.personId;
  const row = (data.hrProfileRows || []).find(item => item.id === data.detailHrId);
  return row && row.personId || '';
}

module.exports = Behavior({
  behaviors: [require('../../../../../utils/operationEvents').use('toggleOrgProfileGroup')],
  methods: {
    onCrossOrgSourceChangeEvent(e) {
      this.onCrossOrgSourceChange({ detail: { value: e.detail.index } });
    },

    onCrossOrgFieldActionEvent(e) {
      this.onCrossOrgFieldActionChange({
        currentTarget: { dataset: { index: e.detail.index } },
        detail: { value: e.detail.action }
      });
    },

    onCrossOrgTargetEvent(e) {
      this.onCrossOrgTargetChange({
        currentTarget: { dataset: { index: e.detail.index } },
        detail: { value: e.detail.targetIndex }
      });
    },

    onCrossOrgConflictEvent(e) {
      this.onCrossOrgConflictChange({
        currentTarget: { dataset: { index: e.detail.index } },
        detail: { value: e.detail.policy }
      });
    },

    onCrossOrgBatchConflictEvent(e) {
      this.batchCrossOrgConflict({ currentTarget: { dataset: { policy: e.detail.policy } } });
    },

    onCrossOrgApproveEvent(e) {
      this.reviewCrossOrgMigrationRequest({ currentTarget: { dataset: { id: e.detail.id, action: 'approve' } } });
    },

    onCrossOrgRejectEvent(e) {
      this.reviewCrossOrgMigrationRequest({ currentTarget: { dataset: { id: e.detail.id, action: 'reject' } } });
    },

    onCrossOrgCancelEvent(e) {
      this.cancelCrossOrgMigrationRequest({ currentTarget: { dataset: { id: e.detail.id } } });
    },

    openCrossOrgMigration() {
      if (!this.data.canRequestProfileMigration && !this.data.canExecuteProfileMigration) return showActionIssue('forbidden');
      const request = orgSession.beginRequest(this, 'crossOrgMigration');
      this.setData({ crossOrgMigrationVisible: true, crossOrgMigrationLoading: true });
      this.callCloud('getCrossOrgMigrationContext', {})
        .then((result) => {
          if (!orgSession.isRequestCurrent(this, request)) return;
          if (result.status !== 'success') return showShortToast(result.message || copy.failed);
          this.setData({
            crossOrgMigrationOrgs: result.visibleOrgs || [],
            crossOrgMigrationTargetOrgName: ((result.visibleOrgs || []).find(org => org.id === result.targetOrgId) || {}).name || orgSession.getSnapshot().orgName || '',
            crossOrgMigrationMembers: [], crossOrgMigrationSelectedMembers: [],
            canDirectCrossOrgMigration: Boolean(result.canDirect),
            crossOrgMigrationSourceOrgId: '',
            crossOrgMigrationSourceFields: [],
            crossOrgMigrationTargetFields: [],
            crossOrgMigrationFieldPlan: [],
            crossOrgMigrationReport: null,
            crossOrgMigrationConflicts: [],
            crossOrgMigrationToken: ''
          });
        })
        .catch((error) => { if (orgSession.isRequestCurrent(this, request)) showShortToast(getErrorText(error, copy.failed)); })
        .then(() => { if (orgSession.isRequestCurrent(this, request)) this.setData({ crossOrgMigrationLoading: false }); });
    },

    closeCrossOrgMigration() {
      orgSession.beginRequest(this, 'crossOrgMigration');
      this.setData({
        crossOrgMigrationVisible: false,
        crossOrgMigrationMembers: [], crossOrgMigrationSelectedMembers: [],
        crossOrgMigrationLoading: false, crossOrgMigrationSubmitting: false,
        crossOrgMigrationSourceOrgId: '',
        crossOrgMigrationFieldPlan: [],
        crossOrgMigrationReport: null,
        crossOrgMigrationConflicts: [],
        crossOrgMigrationToken: ''
      });
    },

    onCrossOrgSourceChange(e) {
      if (this.data.crossOrgMigrationSubmitting) return;
      const index = Number(e.detail.value);
      const org = (this.data.crossOrgMigrationOrgs || [])[index] || {};
      const sourceOrgId = org.id || '';
      const request = orgSession.beginRequest(this, 'crossOrgMigration');
      this.setData({
        crossOrgMigrationSourceOrgId: sourceOrgId,
        crossOrgMigrationSourceIndex: index,
        crossOrgMigrationSourceOrgName: org.name || '',
        crossOrgMigrationLoading: true,
        crossOrgMigrationMembers: [], crossOrgMigrationSelectedMembers: [],
        crossOrgMigrationFieldPlan: [], crossOrgMigrationToken: '',
        crossOrgMigrationReport: [], crossOrgMigrationConflicts: []
      });
      this.callCloud('getCrossOrgMigrationContext', { sourceOrgId })
        .then((result) => {
          if (!orgSession.isRequestCurrent(this, request)) return;
          if (result.status !== 'success') return showShortToast(result.message || copy.failed);
          const plan = buildFieldPlan(result.sourceFields || [], result.targetFields || []);
          this.setData({
            crossOrgMigrationSourceFields: result.sourceFields || [],
            crossOrgMigrationMembers: (result.members || []).map(item => ({ id: item.personId, personId: item.personId, name: item.name })),
            crossOrgMigrationSelectedMembers: [],
            crossOrgMigrationTargetFields: result.targetFields || [],
            crossOrgMigrationFieldPlan: plan,
            crossOrgMigrationReport: null,
            crossOrgMigrationConflicts: [],
            crossOrgMigrationToken: ''
          });
          if (!plan.length) showShortToast(copy.noSourceFields);
        })
        .catch((error) => { if (orgSession.isRequestCurrent(this, request)) showShortToast(getErrorText(error, copy.failed)); })
        .then(() => { if (orgSession.isRequestCurrent(this, request)) this.setData({ crossOrgMigrationLoading: false }); });
    },

    resolveCrossOrgPersonIds() {
      if (Array.isArray(this.data.crossOrgMigrationSelectedMembers)) return this.data.crossOrgMigrationSelectedMembers.map(item => item.personId).filter(Boolean);
      const selected = new Set(this.data.selectedHrMemberIds || []);
      const rows = (this._hrProfileFilteredRows && this._hrProfileFilteredRows.length)
        ? this._hrProfileFilteredRows
        : (this.data.hrProfileRows || []);
      const ids = [];
      rows.forEach((row) => {
        if (selected.has(row.id) && row.personId) ids.push(row.personId);
      });
      return Array.from(new Set(ids));
    },
    onCrossOrgMembersChange(e) {
      this.setData({ crossOrgMigrationSelectedMembers: e.detail.items || [], crossOrgMigrationToken: '', crossOrgMigrationReport: [], crossOrgMigrationConflicts: [] });
    },

    async previewCrossOrgMigration() {
      if (this.data.crossOrgMigrationLoading || this.data.crossOrgMigrationSubmitting) return;
      if (!this.data.canRequestProfileMigration && !this.data.canExecuteProfileMigration) return showActionIssue('forbidden');
      const sourceOrgId = this.data.crossOrgMigrationSourceOrgId;
      if (!sourceOrgId) return showShortToast(copy.sourceOrgPlaceholder);
      const personIds = this.resolveCrossOrgPersonIds();
      if (!personIds.length) return showShortToast(copy.noMembers);
      const fieldActions = (this.data.crossOrgMigrationFieldPlan || []).map((item) => ({
        sourceFieldId: item.sourceFieldId,
        action: item.action,
        targetTemplateFieldId: item.targetTemplateFieldId,
        conflictPolicy: item.conflictPolicy || 'keep'
      }));
      const request = orgSession.beginRequest(this, 'crossOrgMigration');
      this.setData({ crossOrgMigrationLoading: true, crossOrgMigrationToken: '' });
      try {
        const result = await this.callCloud('previewCrossOrgMigration', { sourceOrgId, personIds, fieldActions });
        if (!orgSession.isRequestCurrent(this, request)) return;
        if (result.status !== 'success' && result.status !== 'mapping_blocked') {
          return showShortToast(result.message || copy.failed);
        }
        this.setData({
          crossOrgMigrationToken: result.status === 'success' && !(result.blockers || []).length ? result.switchToken || '' : '',
          crossOrgMigrationReport: result.status === 'mapping_blocked'
            ? (result.blockers || []).map((item,index) => valueValidation.detail(item,index,validationCopy))
            : [],
          crossOrgMigrationConflicts: (result.conflicts || []).map((item, index) => Object.assign({}, item, { _key: 'c' + index })),
          crossOrgMigrationSummary: result.summary || null
        });
      } catch (error) {
        if (orgSession.isRequestCurrent(this, request)) showShortToast(getErrorText(error, copy.failed));
      } finally {
        if (orgSession.isRequestCurrent(this, request)) this.setData({ crossOrgMigrationLoading: false });
      }
    },

    closeCrossOrgMigrationReport() {
      this.setData({ crossOrgMigrationReport: [], crossOrgMigrationToken: '' });
    },

    onCrossOrgFieldActionChange(e) {
      const index = Number(e.currentTarget.dataset.index);
      const action = e.detail.value === 'copy' ? 'copy' : 'skip';
      const plan = (this.data.crossOrgMigrationFieldPlan || []).slice();
      if (!plan[index]) return;
      plan[index] = Object.assign({}, plan[index], {
        action,
        targetTemplateFieldId: action === 'copy' ? plan[index].targetTemplateFieldId : '',
        conflictPolicy: action === 'copy' ? (plan[index].conflictPolicy || 'keep') : 'keep'
      });
      this.setData({ crossOrgMigrationFieldPlan: plan, crossOrgMigrationToken: '' });
    },

    onCrossOrgTargetChange(e) {
      const index = Number(e.currentTarget.dataset.index);
      const targetIndex = Number(e.detail.value);
      const plan = (this.data.crossOrgMigrationFieldPlan || []).slice();
      if (!plan[index]) return;
      const option = plan[index].targetOptions[targetIndex] || {};
      plan[index] = Object.assign({}, plan[index], {
        targetIndex,
        targetTemplateFieldId: option.id || '',
        action: option.id ? 'copy' : 'skip'
      });
      this.setData({ crossOrgMigrationFieldPlan: plan, crossOrgMigrationToken: '' });
    },

    onCrossOrgConflictChange(e) {
      const index = Number(e.currentTarget.dataset.index);
      const policy = e.detail.value === 'overwrite' ? 'overwrite' : 'keep';
      const conflicts = (this.data.crossOrgMigrationConflicts || []).slice();
      if (!conflicts[index]) return;
      conflicts[index] = Object.assign({}, conflicts[index], { conflictPolicy: policy });
      this.setData({ crossOrgMigrationConflicts: conflicts, crossOrgMigrationToken: '' });
    },

    batchCrossOrgConflict(e) {
      const policy = e.currentTarget.dataset.policy === 'overwrite' ? 'overwrite' : 'keep';
      const conflicts = (this.data.crossOrgMigrationConflicts || []).map((item) => Object.assign({}, item, { conflictPolicy: policy }));
      this.setData({ crossOrgMigrationConflicts: conflicts, crossOrgMigrationToken: '' });
    },

    buildCrossOrgFieldActions() {
      return (this.data.crossOrgMigrationFieldPlan || []).map((item) => {
        const overrides = (this.data.crossOrgMigrationConflicts || [])
          .filter((conflict) => conflict.sourceFieldId === item.sourceFieldId);
        const policy = overrides.length && overrides.every((conflict) => conflict.conflictPolicy === 'overwrite')
          ? 'overwrite' : 'keep';
        return {
          sourceFieldId: item.sourceFieldId,
          action: item.action,
          targetTemplateFieldId: item.targetTemplateFieldId,
          conflictPolicy: policy
        };
      });
    },

    async applyCrossOrgMigration() {
      if (this.data.crossOrgMigrationLoading || this.data.crossOrgMigrationSubmitting) return;
      if (this.data.canDirectCrossOrgMigration ? !this.data.canExecuteProfileMigration : !this.data.canRequestProfileMigration) return showActionIssue('forbidden');
      const sourceOrgId = this.data.crossOrgMigrationSourceOrgId;
      const personIds = this.resolveCrossOrgPersonIds();
      if (!sourceOrgId || !personIds.length) return showShortToast(copy.noMembers);
      if (!this.data.crossOrgMigrationToken || (this.data.crossOrgMigrationReport || []).length) return showShortToast(copy.failed);
      const direct = Boolean(this.data.canDirectCrossOrgMigration);
      const name = direct ? 'applyCrossOrgMigration' : 'submitCrossOrgMigrationRequest';
      const request = orgSession.beginRequest(this, 'crossOrgMigration');
      this.setData({ crossOrgMigrationSubmitting: true });
      try {
        const result = await this.callCloud(name, {
          sourceOrgId,
          personIds,
          fieldActions: this.buildCrossOrgFieldActions(),
          switchToken: this.data.crossOrgMigrationToken
        });
        if (!orgSession.isRequestCurrent(this, request)) return;
        if (result.status !== 'success') return showShortToast(result.message || copy.failed);
        showShortToast(direct ? copy.success : copy.submitted, 'success');
        this.closeCrossOrgMigration();
        this.loadCrossOrgMigrationRequests();
      } catch (error) {
        if (orgSession.isRequestCurrent(this, request)) showShortToast(getErrorText(error, copy.failed));
      } finally {
        if (orgSession.isRequestCurrent(this, request)) this.setData({ crossOrgMigrationSubmitting: false });
      }
    },

    async loadCrossOrgMigrationRequests(event) {
      if (this._pageVisible === false) return;
      if (!this.data.canReadProfileMigration) {
        if (event) showActionIssue('forbidden');
        return;
      }
      const request = orgSession.beginRequest(this, 'crossOrgRequests');
      try {
        const result = await this.callCloud('listCrossOrgMigrationRequests', {});
        if (this._pageVisible === false || !orgSession.isRequestCurrent(this, request)) return;
        if (result.status !== 'success') throw result;
        this.setData({
          crossOrgMyRequests: result.myRequests || [],
          crossOrgPendingRequests: result.pendingForMe || []
        });
      } catch (error) {
        if (event && this._pageVisible !== false && orgSession.isRequestCurrent(this, request)) {
          showShortToast(getErrorText(error, copy.failed));
        }
      }
    },

    async reviewCrossOrgMigrationRequest(e) {
      if (!this.data.canApproveProfileMigration) return showActionIssue('forbidden');
      const id = e.currentTarget.dataset.id;
      const action = e.currentTarget.dataset.action;
      if (action === 'reject') {
        const that = this;
        appToast.showModal({
          title: copy.reject,
          editable: true,
          placeholderText: copy.rejectReasonPlaceholder,
          success(res) {
            const reason = String(res.content || '').trim();
            if (!res.confirm) return;
            if (!reason) return showShortToast(copy.rejectReasonPlaceholder);
            that.submitCrossOrgReview(id, 'reject', reason);
          }
        });
        return;
      }
      this.submitCrossOrgReview(id, 'approve', '');
    },

    async submitCrossOrgReview(id, action, reason) {
      if (!this.data.canApproveProfileMigration) return showActionIssue('forbidden');
      try {
        const result = await this.callCloud('reviewCrossOrgMigrationRequest', { id, action, reason });
        if (result.status !== 'success') return showShortToast(result.message || copy.failed);
        showShortToast(copy.reviewed, 'success');
        this.loadCrossOrgMigrationRequests();
      } catch (error) {
        showShortToast(getErrorText(error, copy.failed));
      }
    },

    async cancelCrossOrgMigrationRequest(e) {
      if (!this.data.canRequestProfileMigration) return showActionIssue('forbidden');
      const id = e.currentTarget.dataset.id;
      try {
        const result = await this.callCloud('cancelCrossOrgMigrationRequest', { id });
        if (result.status !== 'success') return showShortToast(result.message || copy.failed);
        showShortToast(copy.cancelled, 'success');
        this.loadCrossOrgMigrationRequests();
      } catch (error) {
        showShortToast(getErrorText(error, copy.failed));
      }
    },

    async loadPersonOrgProfiles(personId = detailPersonId(this.data)) {
      const hrId = this.data.detailHrId;
      const detailId = this._hrPersonDetailRequestId;
      const sameDetail = () => this._pageVisible !== false && this.data.hasPermission !== false
        && this.data.showHrPersonDetail && !this.data.loadingDetailHr
        && this.data.isSuperAdmin && this.data.canBrowseHrInfo && this._hrPersonDetailRequestId === detailId
        && this.data.detailHrId === hrId && detailPersonId(this.data) === personId;
      if (!hrId || !personId || !sameDetail()) return;
      const request = orgSession.beginRequest(this, 'hrPersonOrgProfiles');
      const current = () => sameDetail() && orgSession.isRequestCurrent(this, request);
      this.setData({ personOrgProfilesLoading: true, personOrgProfilesPersonId: personId });
      try {
        const result = await this.callCloud('getPersonOrgProfiles', { personId });
        if (!current()) return;
        if (!result || result.status !== 'success' || result.personId !== personId || !Array.isArray(result.groups)) throw result;
        const groups = result.groups.map((group) => Object.assign({}, group, {
          fields: (group.fields || []).map((field) => Object.assign({}, field, {
            value: formatHrProfileValue(field.type, field.value),
            pendingValue: formatHrProfileValue(field.type, field.pendingValue)
          }))
        }));
        const local = groups.find(group => group.isCurrent);
        this.setData({
          personOrgProfilesLoading: false,
          personOrgProfiles: groups,
          currentOrgName: local ? local.orgName : '',
          otherOrgProfileGroups: groups.filter((group) => !group.isCurrent).map((group) => Object.assign({}, group, {
            expanded: false
          }))
        });
      } catch (error) {
        if (!current()) return;
        this.setData({ personOrgProfilesLoading: false });
        if (error && error.silent) return;
        appToast.showModal({
          title: copy.orgProfilesTitle, content: feedback.partialRead, confirmText: feedback.retryAction,
          success: answer => {
            if (answer.confirm && current()) this.loadPersonOrgProfiles(personId);
          }
        });
      }
    },

    toggleOrgProfileGroup(e) {
      if (e.currentTarget.dataset.org === 'current') {
        this.setData({ orgProfileCurrentExpanded: !this.data.orgProfileCurrentExpanded });
        return;
      }
      const index = Number(e.currentTarget.dataset.index);
      const groups = (this.data.otherOrgProfileGroups || []).slice();
      if (!groups[index]) return;
      groups[index] = Object.assign({}, groups[index], { expanded: !groups[index].expanded });
      this.setData({ otherOrgProfileGroups: groups });
    },

    openPersonOrgProfiles() {
      const personId = detailPersonId(this.data);
      if (!personId) return showShortToast(copy.failed);
      return this.loadPersonOrgProfiles(personId);
    },

    togglePersonOrgProfile(e) {
      const index = Number(e.currentTarget.dataset.index);
      const groups = (this.data.personOrgProfiles || []).slice();
      if (!groups[index]) return;
      groups[index] = Object.assign({}, groups[index], { expanded: !groups[index].expanded });
      this.setData({ personOrgProfiles: groups });
    }
  }
});
