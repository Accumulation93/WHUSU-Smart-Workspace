const showActionIssue = require('../../../../../utils/actionFeedback');
const appToast = require('../../../../../utils/appToast');
const localeCopy = require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/departmentBehavior');
// Behavior: department tab — auto-extracted from admin.js
// Zero functional changes. All methods preserved exactly.
const utils = require('./adminUtils');
const { emptyDepartmentForm } = utils;
const orgSession = require('../../../../../utils/orgSession');
const personnelCopy = require('../../../../../locales/zh-CN/adminPersonnel');
const { createResultError, getErrorText } = require('../../../../../utils/api');

module.exports = Behavior({
  behaviors: [require('../../../../../utils/operationEvents').use('!loadDepartmentList onDepartmentFieldInput retryDepartmentList')],
  methods: {
    async loadDepartmentList(candidateOnly) {
      const management = this.data.authorizationEnforced && this.data.activeTab === 'departments' && candidateOnly !== true;
      const request = orgSession.beginRequest(this, 'departmentList');
      this.setLoading('departments', true);
      try {
        const result = management ? await this.callCloud('listAuthorizedDictionary', { kind: 'department' }) : await this.callCloud('listDepartments');
        if (!orgSession.isRequestCurrent(this, request)) return;
        if (result.status !== 'success') {
          throw createResultError(result, personnelCopy.dictionaryLoadFailed.departments.description);
        }
        this.setData({
          [management ? 'managedDepartmentList' : 'departmentList']: management ? result.list || [] : result.departments || []
        });
        this.setDictionaryLoadSuccess('departments');
      } catch (error) {
        if (!orgSession.isRequestCurrent(this, request) || (error && error.silent)) return;
        this.setDictionaryLoadFailure(
          'departments',
          personnelCopy.dictionaryLoadFailed.departments.description
        );
      } finally {
        if (orgSession.isRequestCurrent(this, request)) this.setLoading('departments', false);
      }
    },

    retryDepartmentList() {
      return this.loadDepartmentList();
    },

    onDepartmentFieldInput(e) {
      const { field } = e.currentTarget.dataset;
      const rawValue = e.detail.value;
      const value = field === 'description' ? rawValue : rawValue.trim();
      this.setData({
        departmentForm: {
          ...this.data.departmentForm,
          [field]: value
        }
      });
    },

    startCreateDepartment() {
      this.setData({
        departmentForm: emptyDepartmentForm(),
        activeTab: 'departments'
      });
    },

    editDepartment(e) {
      const index = Number(e.currentTarget.dataset.index);
      const item = (this.data.authorizationEnforced ? this.data.managedDepartmentList || [] : this.data.departmentList)[index];
      if (this.data.authorizationEnforced && (!item || !item.canUpdate)) return showActionIssue('changed');
      if (!item) {
        return;
      }

      this.setData({
        departmentForm: {
          id: item.id,
          name: item.name,
          description: item.description || ''
        },
        activeTab: 'departments'
      });
    },

    async saveDepartment() {
      const form = this.data.departmentForm;
      if (!form.name) {
        appToast.showToast({
          title: localeCopy.copy_2531b7527d,
          icon: 'none'
        });
        return;
      }

      this.setLoading('saveDepartment', true);
      try {
        const result = await this.callCloud('saveDepartment', {
          id: form.id,
          name: form.name,
          description: form.description
        });

        if (result.status !== 'success') {
          appToast.showToast({
            title: getErrorText(createResultError(result, localeCopy.copy_215e3c57da)),
            icon: 'none'
          });
          return;
        }

        this.setData({ departmentForm: emptyDepartmentForm() });
        await this.loadDepartmentList();
        await this.loadWorkGroupList();
        this.updateHrFormOptions();
        appToast.showToast({
          title: localeCopy.copy_89017791b3,
          icon: 'success'
        });
      } catch (error) {
        appToast.showToast({
          title: getErrorText(error),
          icon: 'none'
        });
      } finally {
        this.setLoading('saveDepartment', false);
      }
    },

    async deleteDepartment(e) {
      const { id } = e.currentTarget.dataset;
      if (!id) {
        return;
      }
      const target = ((this.data.authorizationEnforced ? this.data.managedDepartmentList : this.data.departmentList) || []).find((item) => String(item.id) === String(id));
      if (this.data.authorizationEnforced && (!target || !target.canDelete)) return showActionIssue('changed');

      const confirm = await new Promise((resolve) => {
        appToast.showModal({
          title: localeCopy.copy_21cc5de126,
          content: [target && target.name, localeCopy.copy_8fe7c4c171].filter(Boolean).join('\n\n'),
          confirmText: localeCopy.copy_7f31eec657,
          cancelText: localeCopy.copy_4b213fd88a,
          success: (res) => resolve(!!res.confirm),
          fail: () => resolve(false)
        });
      });

      if (!confirm) {
        return;
      }

      try {
        const result = await this.callCloud('deleteDepartment', { id });
        if (result.status !== 'success') {
          if (result.status === 'in_use' && this.openDictionaryUsageDialog(
            target && target.name,
            result.usages
          )) return;
          appToast.showToast({
            title: getErrorText(createResultError(result, localeCopy.copy_076bb5d383)),
            icon: 'none'
          });
          return;
        }

        await this.loadDepartmentList();
        await this.loadWorkGroupList();
        this.updateHrFormOptions();
        appToast.showToast({
          title: localeCopy.copy_e7dcd6f241,
          icon: 'success'
        });
      } catch (error) {
        appToast.showToast({
          title: getErrorText(error),
          icon: 'none'
        });
      }
    }
  }
});
