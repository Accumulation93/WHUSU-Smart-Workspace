'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const filename = path.resolve(__dirname, '../miniprogram/subpackages/scoring/pages/admin/modules/hrInfoBehavior.js');
const checked = [];
const issues = [];
const sandbox = { module: { exports: {} }, Behavior: value => value,
  require(name) {
    if (name.endsWith('/operationEvents')) return require('../miniprogram/utils/operationEvents');
    if (name.endsWith('/actionFeedback')) return reason => issues.push(reason);
    if (name.endsWith('/appToast')) return sandbox.wx;
    if (name.endsWith('/personnelViewModel') || name.endsWith('/workspaceInsights')) return require(path.resolve(path.dirname(filename), name));
    if (name === './adminUtils' || name === '../../../package-resources/subpackages/scoring/pages/admin/modules/adminUtils') {
      return { validateProfileField(field) { checked.push(field.id); return ''; } };
    }
    return {};
  }, wx: { showToast() { throw new Error('合法字段保存不应要求姓名或学号'); } } };
vm.runInNewContext(fs.readFileSync(filename, 'utf8'), sandbox, { filename });
const methods = sandbox.module.exports.methods;
async function run() {
  const content = fs.readFileSync(path.resolve(__dirname, '../miniprogram/subpackages/scoring/pages/admin/adminWorkbenchContent.wxml'), 'utf8');
  const tab = content.split('\n').find(line => line.includes('data-mode="profiles"') && line.includes('switchHrInfoMode'));
  assert(tab, '成员资料页签必须存在');
  const expression = tab.match(/wx:if="\{\{([^}]+)\}\}"/)[1];
  const { workbench } = require('./lib/adminWorkbenchFixture');
  const state = workbench('hr', ['auth.accounts.read', 'auth.policy.read']);
  await state.page.bootstrapPage();
  assert.equal(vm.runInNewContext(expression, state.data), true, '仅账号治理读取权限也必须能返回成员资料页签');
  assert.deepEqual([...state.data.hrInfoModes], ['profiles', 'policy']);
  state.capabilities = ['auth.policy.read'];
  await state.page.bootstrapPage();
  assert.equal(vm.runInNewContext(expression, state.data), false, '没有读取和操作权限时不显示成员资料页签');
  assert.equal(state.data.hrInfoMode, 'policy');
  let saved;
  const host = { data: { authorizationEnforced: true, canManageHrPeople: true, detailCanManagePeople: true,
    detailHrId: 'member', detailWritableFieldIds: ['phone'], detailHrValues: { phone: '123', private: 'hidden', _name: '', _studentId: '' },
    detailHrTemplate: { fields: [{ id: 'phone' }, { id: 'private', required: true }] } },
    async _saveHrPersonProfile(payload) { saved = JSON.parse(JSON.stringify(payload)); },
    setData(patch) { Object.assign(this.data, patch); } };
  await methods.saveHrPersonDetail.call(host);
  assert.deepEqual(saved, { hrId: 'member', profileValues: { phone: '123' } });
  assert.deepEqual(checked, ['phone']);
  methods.onDetailProfileFieldInput.call(host, { currentTarget: { dataset: { field: 'private' } }, detail: { value: 'changed' } });
  assert.equal(host.data.detailHrValues.private, 'hidden');
  assert.deepEqual(issues.splice(0), ['forbidden']);
  host.data.canManageHrPeople = false;
  methods.onDetailProfileFieldInput.call(host, { currentTarget: { dataset: { field: 'phone' } }, detail: { value: '456' } });
  assert.equal(host.data['detailHrValues.phone'], '456');
  saved = null;
  host.data.detailCanManagePeople = false;
  await methods.saveHrPersonDetail.call(host);
  assert.equal(saved, null);
  assert.deepEqual(issues, ['forbidden']);
  console.log('人事逐字段授权：仅发送获授列、无需姓名学号、只校验可写列、只读输入拒绝和撤权拒绝通过。');
}
run().catch(error => { console.error(error); process.exitCode = 1; });
