// Shared API wrapper — provides callCloud() to all behaviors via this.callCloud()
// Must be registered FIRST in the behaviors array
const { callFunction } = require('../../../../../utils/api');
const orgSession = require('../../../../../utils/orgSession');

module.exports = Behavior({
  methods: {
    callCloud(name, data = {}, requestOptions = {}) {
      if (this._pageVisible === false) return Promise.reject({ status: 'request_cancelled', silent: true });
      const visibilityGeneration = this._pageVisibilityGeneration;
      const organizationSnapshot = orgSession.getSnapshot();
      return callFunction({ name, data, timeout: requestOptions.timeout }).then((result) => {
        // 仅原草稿的活动保存可以暂存回执，页面恢复并重新核实身份后再处理。其他请求仍随页面隐藏失效。
        const keepReceipt = name === 'saveScoreActivity' && this._activitySave
          && this._activitySave === requestOptions.activityReceipt && this._activitySave.id === data.id
          && this._activitySave.revision === this._activityDraftRevision;
        if (!orgSession.isCurrent(organizationSnapshot)
          || (!keepReceipt && (this._pageVisible === false || this._pageVisibilityGeneration !== visibilityGeneration))) {
          return Promise.reject({ status: 'request_cancelled', silent: true });
        }
        return result;
      });
    }
  }
});
