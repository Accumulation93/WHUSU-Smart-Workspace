const localeCopy = require('../../locales/zh-CN/generated/components/workspace-hero/workspace-hero');
const { portal } = require('../../locales/zh-CN/main');
const eventBus = require('../../utils/eventBus');
const { navigateToTrustedRoute } = require('../../utils/trustedNavigation');
const orgSession = require('../../utils/orgSession');
const authContext = require('../../utils/authContext');
const identityCardCopy = require('../../locales/zh-CN/identityCard');

function getActiveWorkContext() {
  const activeContextId = String(orgSession.getSnapshot().contextId || '');
  const workContexts = authContext.getWorkContexts();
  if (!activeContextId || !Array.isArray(workContexts)) return {};
  return workContexts.find(function(item) {
    return String(item && item.contextId || '') === activeContextId;
  }) || {};
}

function getWorkContextName(profile, role, workContext) {
  if (!profile || !profile.name || !role) return '';
  const context = workContext || {};
  // 兼容目录仅含 contexts 时，name 可能是姓名。只排除这个模糊字段，保留同名的真实岗位、身份。
  const name = String(context.name || '').trim();
  const contextLabel = name === String(profile.name).trim() ? '' : name;
  if (role === 'admin' && contextLabel) return contextLabel;
  const assignment = profile.assignmentLabel || context.assignmentLabel || contextLabel;
  if (assignment) return assignment;
  const active = authContext.getActiveWorkContext() || {};
  const identity = active.assignmentLabel || active.identityName || active.label
    || context.identityCategoryName || profile.identityCategoryName;
  if (identity) return identity;
  if (role === 'admin') {
    const isSuper = profile.accountType === 'super_admin' || context.accountType === 'super_admin'
      || profile.adminLevel === 'super_admin' || context.adminLevel === 'super_admin';
    return isSuper ? localeCopy.copy_ccd219e5f1 : localeCopy.copy_c01a9aef59;
  }
  return role === 'user' ? portal.workContext.user : '';
}

function getProfile() {
  const session = orgSession.getSnapshot();
  const role = String(session.role || '');
  const profile = authContext.getRuntimeProfile(role) || {};
  const workContext = getActiveWorkContext();
  return {
    role: role,
    name: profile.name || '',
    workContextName: getWorkContextName(profile, role, workContext),
    organizationName: String(session.orgName || '')
  };
}

Component({
  behaviors: [require('../../utils/operationEvents').use('!refresh')],
  properties: {
    appName: {
      type: String,
      value: localeCopy.copy_0cb5ae8471
    },
    pageName: {
      type: String,
      value: ''
    },
    tone: {
      type: String,
      value: 'blue',
      observer: 'refresh'
    }
  },

  data: {
    identityCardCopy,
    localeCopy,
    personName: '',
    identityName: '',
    identityDetail: '',
    organizationName: '',
    resolvedTone: 'blue',
    signedIn: false
  },

  lifetimes: {
    attached: function () {
      this._refreshBound = this.refresh.bind(this);
      eventBus.on('auth:selectionChanged', this._refreshBound);
      eventBus.on('auth:contextChanged', this._refreshBound);
      eventBus.on('org:changed', this._refreshBound);
      this.refresh();
    },

    detached: function () {
      if (!this._refreshBound) return;
      eventBus.off('auth:selectionChanged', this._refreshBound);
      eventBus.off('auth:contextChanged', this._refreshBound);
      eventBus.off('org:changed', this._refreshBound);
      this._refreshBound = null;
    }
  },

  pageLifetimes: {
    show: function () {
      this.refresh();
    }
  },

  methods: {
    onIdentityCardTap: function() {
      if (!this.data.signedIn) return;
      const pages = getCurrentPages();
      if (pages.length && pages[pages.length - 1].route === 'subpackages/org/pages/identityCard/identityCard') return;
      navigateToTrustedRoute('/subpackages/org/pages/identityCard/identityCard');
    },
    refresh: function () {
      const profile = getProfile();
      this.setData({
        resolvedTone: profile.role === 'admin' ? 'admin' : profile.role === 'user' ? 'blue' : this.data.tone === 'admin' ? 'admin' : 'blue',
        personName: profile.name,
        identityName: profile.workContextName || localeCopy.copy_0c1ba11af0,
        identityDetail: '',
        organizationName: profile.organizationName || localeCopy.copy_6d7a32c169,
        signedIn: Boolean(profile.name)
      });
    },

    onSwitchTap: function () {
      const pages = getCurrentPages();
      const current = pages.length ? pages[pages.length - 1] : null;
      if (current && current.route === 'subpackages/org/pages/identitySwitch/identitySwitch') {
        wx.pageScrollTo({ scrollTop: 0, duration: 220 });
        return;
      }
      navigateToTrustedRoute('/subpackages/org/pages/identitySwitch/identitySwitch');
    }
  }
});
