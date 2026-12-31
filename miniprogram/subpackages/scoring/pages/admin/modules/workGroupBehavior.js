const showActionIssue = require('../../../../../utils/actionFeedback');
const appToast = require('../../../../../utils/appToast');
const localeCopy = require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/workGroupBehavior');
// Behavior: workGroup tab — auto-extracted from admin.js
// Zero functional changes. All methods preserved exactly.
const utils = require('./adminUtils');
const { emptyWorkGroupForm } = utils;
const orgSession = require('../../../../../utils/orgSession');
const personnelCopy = require('../../../../../locales/zh-CN/adminPersonnel');
const { createResultError, getErrorText } = require('../../../../../utils/api');

module.exports = Behavior({
  behaviors: [require('../../../../../utils/operationEvents').use('deleteWorkGroup editWorkGroup onWorkGroupDepartmentChange saveWorkGroup startCreateWorkGroup')],
  methods: {
    async loadWorkGroupList() {
      const management = this.data.authorizationEnforced && this.data.activeTab === 'workGroups';
      const request = orgSession.beginRequest(this, 'workGroupList');
      this.setLoading('workGroups', true);
      try {
        const result = management ? await this.callCloud('listAuthorizedDictionary', { kind: 'work_group' }) : await this.callCloud('listWorkGroups');
        if (!orgSession.isRequestCurrent(this, request)) return;
        if (result.status !== 'success') {
          throw createResultError(result, personnelCopy.dictionaryLoadFailed.workGroups.description);
        }
        const workGroups = (management ? result.list || [] : result.workGroups || []).map((item) => {
          const department = this.data.departmentList.find(d => (
            (item.departmentId && d.id === item.departmentId) || (item.departmentCode && d.code === item.departmentCode)
          ));
          return {
            ...item,
            departmentCode: item.departmentCode || (department ? department.code : ''),
            departmentName: item.departmentName || (department ? department.name : '')
          };
        });
        this.setData({
          [management ? 'managedWorkGroupList' : 'workGroupList']: workGroups
        });
        this.setDictionaryLoadSuccess('workGroups');
      } catch (error) {
        if (!orgSession.isRequestCurrent(this, request) || (error && error.silent)) return;
        this.setDictionaryLoadFailure(
          'workGroups',
          personnelCopy.dictionaryLoadFailed.workGroups.description
        );
      } finally {
        if (orgSession.isRequestCurrent(this, request)) this.setLoading('workGroups', false);
      }
    },

    retryWorkGroupList() {
      return this.loadWorkGroupList();
    },

    onWorkGroupFieldInput(e) {
      const { field } = e.currentTarget.dataset;
      const rawValue = e.detail.value;
      const value = field === 'description' ? rawValue : rawValue.trim();
      this.setData({
        workGroupForm: {
          ...this.data.workGroupForm,
          [field]: value
        }
      });
    },

    onWorkGroupDepartmentChange(e) {
      const index = Number(e.detail.value);
      const department = this.data.departmentList[index];
      if (!department) {
        return;
      }

      this.setData({
        workGroupForm: {
          ...this.data.workGroupForm,
          departmentId: department.id,
          departmentCode: department.code,
          departmentName: department.name
        }
      });
    },

    startCreateWorkGroup() {
      this.setData({
        workGroupForm: emptyWorkGroupForm(),
        activeTab: 'workGroups'
      });
    },

    editWorkGroup(e) {
      const index = Number(e.currentTarget.dataset.index);
      const item = (this.data.authorizationEnforced ? this.data.managedWorkGroupList || [] : this.data.workGroupList)[index];
      if (this.data.authorizationEnforced && (!item || !item.canUpdate)) return showActionIssue('changed');
      if (!item) {
        return;
      }

      this.setData({
        workGroupForm: {
          id: item.id,
          name: item.name,
          departmentId: item.departmentId,
          departmentCode: item.departmentCode,
          departmentName: item.departmentName,
          description: item.description || ''
        },
        activeTab: 'workGroups'
      });
    },

    async saveWorkGroup() {
      const form = this.data.workGroupForm;
      if (!form.name) {
        appToast.showToast({
          title: localeCopy.copy_ce1f5597c6,
          icon: 'none'
        });
        return;
      }

      this.setLoading('saveWorkGroup', true);
      try {
        const result = await this.callCloud('saveWorkGroup', {
          id: form.id,
          name: form.name,
          departmentId: form.departmentId,
          departmentCode: form.departmentCode,
          description: form.description
        });

        if (result.status !== 'success') {
          appToast.showToast({
            title: getErrorText(createResultError(result, localeCopy.copy_215e3c57da)),
            icon: 'none'
          });
          return;
        }

        this.setData({ workGroupForm: emptyWorkGroupForm() });
        await this.loadWorkGroupList();
        this.updateWorkGroupOptions();
        appToast.showToast({
          title: localeCopy.copy_4fdb08add2,
          icon: 'success'
        });
      } catch (error) {
        appToast.showToast({
          title: getErrorText(error),
          icon: 'none'
        });
      } finally {
        this.setLoading('saveWorkGroup', false);
      }
    },

    async deleteWorkGroup(e) {
      const { id } = e.currentTarget.dataset;
      if (!id) {
        return;
      }
      const target = ((this.data.authorizationEnforced ? this.data.managedWorkGroupList : this.data.workGroupList) || []).find((item) => String(item.id) === String(id));
      if (this.data.authorizationEnforced && (!target || !target.canDelete)) return showActionIssue('changed');

      const confirm = await new Promise((resolve) => {
        appToast.showModal({
          title: localeCopy.copy_2bc5d4cf83,
          content: [target && target.name, localeCopy.copy_e9870f418c].filter(Boolean).join('\n\n'),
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
        const result = await this.callCloud('deleteWorkGroup', { id });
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

        await this.loadWorkGroupList();
        this.updateWorkGroupOptions();
        appToast.showToast({
          title: localeCopy.copy_1d828c61a6,
          icon: 'success'
        });
      } catch (error) {
        appToast.showToast({
          title: getErrorText(error),
          icon: 'none'
        });
      }
    },

    updateHrFormOptions() {
      const departmentOptions = this.data.departmentList.map(item => item.name);
      const identityOptions = this.data.identityList.map(item => item.name);

      this.setData({
        departmentOptions,
        identityOptions
      });

      this.updateWorkGroupOptions();
    },

    updateWorkGroupOptions() {
      const { departmentId, department } = this.data.hrForm;
      if (!departmentId && !department) {
        this.setData({ workGroupOptions: [localeCopy.copy_54e953f1bb] });
        return;
      }

      const departmentObj = this.data.departmentList.find(d => d.id === departmentId || d.name === department);
      if (!departmentObj) {
        this.setData({ workGroupOptions: [localeCopy.copy_54e953f1bb] });
        return;
      }

      const deptIdStr = String(departmentObj.id);
      const workGroupOptions = [localeCopy.copy_54e953f1bb, ...this.data.workGroupList
        .filter(wg => String(wg.departmentId) === deptIdStr)
        .map(wg => wg.name)];

      this.setData({ workGroupOptions });
    },

    onHrDepartmentChange(e) {
      const index = Number(e.detail.value);
      const department = this.data.departmentOptions[index];
      const departmentObj = this.data.departmentList[index] || {};

      this.setData({
        hrForm: {
          ...this.data.hrForm,
          departmentId: departmentObj.id || '',
          department,
          workGroupId: '',
          workGroup: ''
        }
      });

      this.updateWorkGroupOptions();
    },

    onHrIdentityChange(e) {
      const index = Number(e.detail.value);
      const identity = this.data.identityOptions[index];
      const identityObj = this.data.identityList[index] || {};

      this.setData({
        hrForm: {
          ...this.data.hrForm,
          identityId: identityObj.id || '',
          identity
        }
      });
    },

    onHrWorkGroupChange(e) {
      const index = Number(e.detail.value);
      if (index === 0) {
        this.setData({
          hrForm: {
            ...this.data.hrForm,
            workGroupId: '',
            workGroup: ''
          }
        });
        return;
      }

      const workGroup = this.data.workGroupOptions[index];
      const departmentObj = this.data.departmentList.find(d => d.id === this.data.hrForm.departmentId || d.name === this.data.hrForm.department) || {};
      const deptIdStr = String(departmentObj.id);
      const filteredList = this.data.workGroupList.filter(wg => String(wg.departmentId) === deptIdStr);
      const workGroupObj = filteredList[index - 1] || {};

      this.setData({
        hrForm: {
          ...this.data.hrForm,
          workGroupId: workGroupObj.id || '',
          workGroup
        }
      });
    }
  }
});
