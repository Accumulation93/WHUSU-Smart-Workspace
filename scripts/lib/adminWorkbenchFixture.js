'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');

global.Behavior = value => value;
global.wx = { getStorageSync() {}, getSystemInfoSync: () => ({ windowWidth: 390 }) };
const admin = path.resolve(__dirname, '../../miniprogram/subpackages/scoring/pages/admin');
const session = { role: 'admin', contextId: 'A', token: 'session', orgId: 'org' };
const empty = { status: 'success', activities: [], items: [] };
const assigned = { status: 'success', activities: [{ id: 'a' }],
  items: [{ activityId: 'a', canImport: true, targetCount: 2 }] };

function workbench(subApp, capabilities, directory = empty, embeddedWorkbench = false) {
  const file = path.join(admin, 'adminWorkbenchBehavior.js');
  const localRequire = createRequire(file);
  const calls = [];
  const state = { capabilities, directory, session, calls, accessReads: 0, mode: 'enforced',
    profile: { id: 'one', adminLevel: 'admin' } };
  const context = {
    module: { exports: {} }, Behavior: value => value, clearTimeout, setTimeout,
    require(name) {
      if (name.endsWith('/authContext')) return { getRuntimeProfile: () => state.profile, refreshCatalog: async () => {} };
      if (name.endsWith('/orgSession')) return {
        getSnapshot: () => state.session, isCurrent: value => value === state.session,
        consume: () => ({ snapshot: state.session, changed: true }), invalidateRequests() {}
      };
      if (name.endsWith('/authorizationAccess')) return {
        readCurrentAuthorizationAccess: async () => {
          state.accessReads++;
          if (state.accessError) throw state.accessError;
          return { mode: state.mode, grantedCapabilities: state.capabilities };
        }
      };
      if (name.endsWith('/api')) return { callFunction({ name }) { calls.push(name); return state.directory; } };
      return localRequire(name);
    }
  };
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), context, { filename: file });
  const definition = context.module.exports;
  const page = {
    ...definition.methods,
    _pageVisible: true, _subApp: subApp,
    data: { ...definition.data, embeddedWorkbench },
    setData(patch) { Object.assign(this.data, patch); },
    triggerEvent(name) { calls.push(name); },
    bindDialogKeyboard() {}, unbindDialogKeyboard() {}, clearScoreResultsState() {}, updateHrFormOptions() {},
    _boundOnOrgChanged() {}
  };
  for (const name of ['loadDepartmentList', 'loadIdentityList', 'loadWorkGroupList', 'loadActivityList',
    'loadTemplateList', 'loadRuleList', 'loadScoreResults', 'loadPublicationActivityOptions', 'loadHrList',
    'loadHrProfileAdminData', 'loadAuthPolicy', 'loadHrGovernanceDirectory', 'loadAdminList', 'loadSystemConfig',
    'loadOrganizations', 'loadAuditSubmissions']) {
    page[name] = async () => { calls.push(name); };
  }
  return Object.assign(state, { page, data: page.data });
}

module.exports = { admin, workbench, empty, assigned, session };
