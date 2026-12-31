const appToast = require('../../../../../utils/appToast');
const showActionIssue = require('../../../../../utils/actionFeedback');
const localeCopy = require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/settingsBehavior');
// Behavior: settings tab — auto-extracted from admin.js
// Zero functional changes. All methods preserved exactly.
const orgSession = require('../../../../../utils/orgSession');
const dateTime = require('../../../../../utils/dateTime');
const { createResultError, getErrorText } = require('../../../../../utils/api');

function canRenameOrganization(page, id) {
  return page.data.isSuperAdmin || Boolean(id && id === page.data.currentOrganizationId && page.data.canRenameOwnOrganization);
}

module.exports = Behavior({
  behaviors: [require('../../../../../utils/operationEvents').use('!applySystemDefaultOrganization loadOrganizations loadSystemConfig onOrgFieldInput resolveCurrentOrganizationName')],
  data: { settingsCopy: localeCopy },
  methods: {
    applySystemDefaultOrganization(organizationId, organizationName) {
      this.setData({
        systemDefaultOrganizationId: organizationId,
        systemDefaultOrganizationName: organizationName
      });
    },

    async loadSystemConfig() {
      if (this.data.authorizationEnforced && !this.data.isSuperAdmin
        && (orgSession.getSnapshot().role !== 'admin' || !this.data.actionCapabilities['system.settings.read'])) return;
      const request = orgSession.beginRequest(this, 'systemConfig');
      this.setLoading('settings', true);
      try {
        const result = await this.callCloud('getSystemConfig');
        if (!orgSession.isRequestCurrent(this, request)) return;
        if (result.status === 'success' && result.config) {
          const timezone = result.config.timezone;
          const timezoneIndex = this.data.timezoneOptions.findIndex(function (item) {
            return item.value === timezone;
          });
          this.setData({
            systemConfig: { timezone: timezone },
            canReadSystemTimezone: Number.isInteger(timezone),
            canEditSystemTimezone: Number.isInteger(timezone) && (this.data.authorizationEnforced
              ? result.config.canUpdateTimezone === true : true),
            timezoneIndex: timezoneIndex >= 0 ? timezoneIndex : 20,
            systemDefaultOrganizationId: result.config.currentOrganization || null
          });
          this.resolveCurrentOrganizationName();
        }
      } catch (e) {
        if (!orgSession.isRequestCurrent(this, request) || (e && e.silent)) return;
      } finally {
        if (orgSession.isRequestCurrent(this, request)) this.setLoading('settings', false);
      }
    },

    onTimezoneChange(e) {
      if (!this.data.canEditSystemTimezone) return showActionIssue('forbidden');
      const idx = Number(e.detail.value);
      const option = this.data.timezoneOptions[idx];
      if (option) {
        this.setData({
          timezoneIndex: idx,
          systemConfig: { timezone: option.value }
        });
      }
    },

    async saveSystemConfig() {
      if (!this.data.canEditSystemTimezone) return showActionIssue('forbidden');
      const request = orgSession.beginRequest(this, 'saveSystemConfig');
      this.setLoading('saveSystemConfig', true);
      try {
        const result = await this.callCloud('saveSystemConfig', {
          timezone: this.data.systemConfig.timezone
        });
        if (!orgSession.isRequestCurrent(this, request)) return;
        if (result.status === 'success') {
          dateTime.setSystemTimezoneConfig(result.systemTimezoneOffset, result.timezoneConfigVersion);
          appToast.showToast({ title: localeCopy.copy_c1add6c36e, icon: 'success' });
        } else {
          appToast.showToast({ title: result.message || localeCopy.copy_215e3c57da, icon: 'none' });
        }
      } catch (e) {
        if (!orgSession.isRequestCurrent(this, request)) return;
        appToast.showToast({ title: localeCopy.copy_215e3c57da, icon: 'none' });
      } finally {
        if (orgSession.isRequestCurrent(this, request)) this.setLoading('saveSystemConfig', false);
      }
    },

    async loadOrganizations() {
      if (!this.data.canReadOrganizations) {
        const id = this.data.currentOrganizationId;
        const own = this.data.organizationList.find(organization => organization.id === id);
        this.setData({ organizationList: this.data.canRenameOwnOrganization && id
          ? [own || { id, name: this.data.currentOrganizationName }] : [] });
        return;
      }
      const request = orgSession.beginRequest(this, 'organizationList');
      try {
        const result = await this.callCloud('listOrganizations');
        if (!orgSession.isRequestCurrent(this, request)) return;
        if (result.status === 'success' && this.data.canReadOrganizations) {
          const list = result.list || [];
          this.setData({ organizationList: this.data.isSuperAdmin ? list : list.filter(item => item.id === this.data.currentOrganizationId) });
          this.resolveCurrentOrganizationName();
        }
      } catch (e) {
        if (!orgSession.isRequestCurrent(this, request) || (e && e.silent)) return;
      }
    },

    resolveCurrentOrganizationName() {
      const orgId = this.data.systemDefaultOrganizationId;
      if (!orgId) {
        this.setData({ systemDefaultOrganizationName: '' });
        return;
      }
      const org = this.data.organizationList.find(function (o) { return o.id === orgId; });
      this.setData({ systemDefaultOrganizationName: org ? org.name : '' });
    },

    openOrgForm(e) {
      const id = e && e.currentTarget && e.currentTarget.dataset.id;
      if (!canRenameOrganization(this, id)) return showActionIssue('forbidden');
      if (id) {
        const org = this.data.organizationList.find(function (o) { return o.id === id; });
        if (!org) return;
        this.setData({ orgFormVisible: true, orgFormData: { id, name: org.name } });
      } else {
        this.setData({ orgFormVisible: true, orgFormData: { name: '' } });
      }
    },

    closeOrgForm() {
      this.setData({ orgFormVisible: false, orgFormData: { name: '' } });
    },

    onOrgFieldInput(e) {
      this.setData({
        orgFormData: { ...this.data.orgFormData, name: e.detail.value.trim() }
      });
    },

    async saveOrganization() {
      if (this.data.loadingMap.saveOrganization) return;
      if (!canRenameOrganization(this, this.data.orgFormData.id)) return showActionIssue('forbidden');
      if (!this.data.orgFormData.name) {
        appToast.showToast({ title: localeCopy.copy_a032183564, icon: 'none' });
        return;
      }
      const request = orgSession.beginRequest(this, 'saveOrganization');
      const data = this.data.orgFormData;
      this.setLoading('saveOrganization', true);
      try {
        const result = await this.callCloud('saveOrganization', data);
        if (!orgSession.isRequestCurrent(this, request)) return;
        if (result.status === 'success') {
          if (!this.data.canReadOrganizations && result.organization && result.organization.id === data.id && typeof result.organization.name === 'string') {
            this.setData({ organizationList: [result.organization] });
          }
          appToast.showToast({ title: localeCopy.copy_d41345ef29, icon: 'success' });
          this.closeOrgForm();
          await this.loadOrganizations();
        } else {
          appToast.showToast({ title: result.message || localeCopy.copy_215e3c57da, icon: 'none' });
        }
      } catch (e) {
        if (orgSession.isRequestCurrent(this, request)) appToast.showToast({ title: localeCopy.copy_215e3c57da, icon: 'none' });
      } finally {
        if (orgSession.isRequestCurrent(this, request)) this.setLoading('saveOrganization', false);
      }
    },

    async deleteOrganization(e) {
      if (!this.data.isSuperAdmin) return;
      const organizationId = e.currentTarget.dataset.id;
      if (!organizationId) return;
      const confirm = await new Promise(function (resolve) {
        appToast.showModal({
          title: localeCopy.copy_96a69f21ff,
          content: localeCopy.copy_c1360f875d,
          confirmText: localeCopy.copy_292043f789,
          cancelText: localeCopy.copy_4b213fd88a,
          success: function (res) { resolve(res.confirm); }
        });
      });
      if (!confirm) return;
      this.setLoading('deleteOrganization', true);
      appToast.showLoading({ title: localeCopy.copy_7946938ca9, mask: true });
      try {
        const result = await this.callCloud('deleteOrganization', { organizationId });
        if (result.status === 'success') {
          appToast.showToast({ title: localeCopy.copy_770ca6e54d, icon: 'success' });
          await this.loadOrganizations();
        } else {
          appToast.showToast({ title: result.message || localeCopy.copy_076bb5d383, icon: 'none' });
        }
      } catch (e) {
        appToast.showToast({ title: localeCopy.copy_076bb5d383, icon: 'none' });
      }
      appToast.hideLoading();
      this.setLoading('deleteOrganization', false);
    },

    async switchOrganization(e) {
      if (!this.data.isSuperAdmin) return;
      const { id, name } = e.currentTarget.dataset;
      if (!id || !name) return;
      const confirm = await new Promise(function (resolve) {
        appToast.showModal({
          title: localeCopy.setSystemDefaultOrganization,
          content: localeCopy.systemDefaultOrganizationHelp + '\n' + name,
          confirmText: localeCopy.copy_6616a4de3c,
          cancelText: localeCopy.copy_4b213fd88a,
          success: function (res) { resolve(res.confirm); }
        });
      });
      if (!confirm) return;

      this.setLoading('switchOrganization', true);
      appToast.showLoading({ title: localeCopy.settingDefaultOrganization, mask: true });

      try {
        const result = await this.callCloud('switchOrganization', {
          organizationId: id,
          organizationName: name
        });
        if (result.status === 'success') {
          appToast.showToast({ title: localeCopy.defaultOrganizationSaved(name), icon: 'success' });
          this.applySystemDefaultOrganization(id, name);
        } else {
          appToast.showToast({ title: getErrorText(createResultError(result, localeCopy.defaultOrganizationRejected)), icon: 'none' });
        }
      } catch (e) {
        appToast.showToast({ title: localeCopy.defaultOrganizationUnknown, icon: 'none' });
      }
      appToast.hideLoading();
      this.setLoading('switchOrganization', false);
    },

    async createAndSwitchOrganization() {
      if (!this.data.isSuperAdmin) return;
      if (!this.data.orgFormData.name) {
        appToast.showToast({ title: localeCopy.copy_a032183564, icon: 'none' });
        return;
      }
      const organizationName = this.data.orgFormData.name;
      const confirm = await new Promise(function (resolve) {
        appToast.showModal({
          title: localeCopy.setSystemDefaultOrganization,
          content: localeCopy.systemDefaultOrganizationHelp + '\n' + organizationName,
          confirmText: localeCopy.copy_d5f0842283,
          cancelText: localeCopy.copy_4b213fd88a,
          success: function (res) { resolve(res.confirm); }
        });
      }.bind(this));
      if (!confirm) return;

      this.setLoading('switchOrganization', true);
      appToast.showLoading({ title: localeCopy.copy_4706701186, mask: true });

      let createdOrganization = null;
      try {
        // 创建确认后立即保存已生成的编号，后续失败不能重复创建。
        const saveResult = await this.callCloud('saveOrganization', { name: organizationName });
        if (saveResult.status !== 'success') {
          appToast.hideLoading();
          appToast.showToast({ title: getErrorText(createResultError(saveResult)), icon: 'none' });
          this.setLoading('switchOrganization', false);
          return;
        }

        createdOrganization = saveResult.organization;
        this.setData({ orgFormData: { id: createdOrganization.id, name: organizationName } });
        await this.loadOrganizations();
        // 设置系统默认值，不切换当前会话。
        const result = await this.callCloud('switchOrganization', {
          organizationId: saveResult.organization.id,
          organizationName
        });
        if (result.status === 'success') {
          appToast.showToast({ title: localeCopy.defaultOrganizationSaved(organizationName), icon: 'success' });
          this.closeOrgForm();
          this.applySystemDefaultOrganization(saveResult.organization.id, organizationName);
        } else {
          appToast.showToast({ title: localeCopy.organizationCreatedDefaultRejected(organizationName), icon: 'none' });
        }
      } catch (e) {
        appToast.showToast({ title: createdOrganization ? localeCopy.organizationCreatedDefaultUnknown(organizationName) : getErrorText(e), icon: 'none' });
      }
      appToast.hideLoading();
      this.setLoading('switchOrganization', false);
    }
  }
});
