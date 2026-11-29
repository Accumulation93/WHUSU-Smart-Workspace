'use strict';

const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');

function pageForHttp(post, organizationId, requests) {
  const file = path.resolve(__dirname, '../../../miniprogram/subpackages/org/pages/organizationCopy/organizationCopy.js');
  const localRequire = createRequire(file);
  let definition;
  const versions = new Map();
  const api = async ({ name, data }) => {
    requests.push({ name, organizationId, data: JSON.parse(JSON.stringify(data)) });
    return post(name, data, organizationId);
  };
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), {
    Page(value) { definition = value; }, wx: { pageScrollTo() {} },
    require(name) {
      if (name.endsWith('/utils/api')) return {
        callFunction: api, showShortToast() {}, getErrorText: error => error.message,
        createResultError: result => Object.assign(new Error(result.status), { code: result.status }),
        createLocalError: message => new Error(message)
      };
      if (name.endsWith('/utils/authorizationAccess')) return { readCurrentAuthorizationAccess: () => api({ name: 'getCurrentAuthorizationAccess', data: {} }) };
      if (name.endsWith('/utils/navigationBarMetrics')) return { getNavigationBarMetrics: () => ({ totalHeight: 88 }) };
      if (name.endsWith('/utils/orgSession')) return {
        consume: () => ({ changed: false, snapshot: { role: 'admin', organizationId } }),
        getSnapshot: () => organizationId, isCurrent: value => value === organizationId,
        beginRequest(_page, key) { const version = (versions.get(key) || 0) + 1; versions.set(key, version); return { key, version }; },
        isRequestCurrent(_page, value) { return versions.get(value.key) === value.version; },
        invalidateRequests() { versions.clear(); }
      };
      return localRequire(name);
    }
  }, { filename: file });
  const page = Object.assign({}, definition, {
    data: JSON.parse(JSON.stringify(definition.data)),
    setData(values) {
      for (const [key, value] of Object.entries(values)) {
        const parts = key.replace(/\[(\d+)\]/g, '.$1').split('.');
        let target = this.data;
        for (const part of parts.slice(0, -1)) target = target[part];
        target[parts.at(-1)] = value;
      }
    }
  });
  // 仅捕获原生事件内部启动的 Promise；请求参数仍由生产页面方法原样生成。
  const confirm = page.confirm;
  page.confirm = function() { this.pendingConfirmation = confirm.call(this); return this.pendingConfirmation; };
  page.onLoad(); page._active = true;
  return page;
}

module.exports = async function organizationCopyPageHttp(post, admin) {
  const requests = [];
  const event = dataset => ({ currentTarget: { dataset } });
  await admin.query("INSERT INTO departments(id,org_id,name,description) VALUES ('ui-copy-department','a','页面提交部门','页面参数'); INSERT INTO work_groups(id,org_id,name,description,department_id) VALUES ('ui-copy-group','a','页面提交职能组','','ui-copy-department')");
  const source = pageForHttp(post, 'a', requests);
  await source.load();
  assert.equal(source.data.ready, true, source.data.notice);
  source.toggleItem(event({ key: 'hr.departments:ui-copy-department' }));
  source.toggleItem(event({ key: 'hr.workGroups:ui-copy-group' }));
  source.startShare(event({}));
  source.toggleOrganization(event({ id: 'b' }));
  source.toggleOrganization(event({ id: 'c' }));
  source.share();
  assert(source.data.confirmation);
  assert.equal(requests.filter(row => row.name === 'shareOrganizationConfigurationBatch').length, 0);
  await source.confirm();
  assert.equal(source.data.tab, 'outgoing', source.data.notice);
  const shares = requests.filter(row => row.name === 'shareOrganizationConfigurationBatch');
  assert.equal(shares.length, 1);
  assert.deepEqual(shares[0].data.targetOrganizationIds.slice().sort(), ['b', 'c']);
  assert.deepEqual(shares[0].data.items.map(item => item.kind).sort(), ['hr.departments', 'hr.workGroups']);
  assert(shares[0].data.items.every(item => /^[a-f0-9]{64}$/.test(item.sourceRevision)));
  const [batches] = await admin.query('SELECT id FROM organization_config_batches WHERE source_org_id=? AND request_id=?', ['a', shares[0].data.requestId]);
  assert.equal(batches.length, 1);
  const batchId = batches[0].id;

  const target = pageForHttp(post, 'b', requests);
  target.setData({ tab: 'incoming' });
  await target.load();
  assert.equal(target.data.ready, true, target.data.notice);
  const index = target.data.items.findIndex(item => item.id === batchId);
  assert(index >= 0);
  target.receive(event({ index }));
  await target.pendingConfirmation;
  assert.equal(target.data.batchDraft.state, 'draft', target.data.notice);
  assert.equal(target.data.detailItems.length, 2);
  const department = target.data.detailItems.find(item => item.kind === 'hr.departments');
  const groupIndex = target.data.detailItems.findIndex(item => item.kind === 'hr.workGroups');
  const referenceIndex = target.data.detailItems[groupIndex].references.findIndex(item => item.token === 'departmentId');
  const choices = target.data.detailItems[groupIndex].references[referenceIndex].choices;
  const choiceIndex = choices.findIndex(item => item.id === 'batch:' + department.id);
  assert(choiceIndex >= 0);
  target.chooseReference({ ...event({ itemIndex: groupIndex, index: referenceIndex }), detail: { value: choiceIndex } });
  assert.equal(target.data.complete, true);
  await target.applyDraft();
  assert.equal(target.data.previewReady, true, target.data.notice);
  assert.equal((await admin.query("SELECT COUNT(*) n FROM departments WHERE org_id='b' AND name='页面提交部门'"))[0][0].n, 0);
  await target.applyDraft();
  assert(target.data.confirmation);
  await target.confirm();
  assert.equal(target.data.batchDraft.state, 'applied', target.data.notice);
  const applications = requests.filter(row => row.name === 'applyOrganizationConfigurationBatch');
  assert.equal(applications.length, 1);
  assert.equal(applications[0].data.items.length, 2);
  assert.equal(applications[0].data.items.find(item => item.itemId !== department.id).references.departmentId, 'batch:' + department.id);
  const savedDepartment = target.data.detailItems.find(item => item.kind === 'hr.departments').resultId;
  const savedGroup = target.data.detailItems.find(item => item.kind === 'hr.workGroups').resultId;
  const [readback] = await admin.query('SELECT g.name,g.department_id,d.name AS department_name FROM work_groups g JOIN departments d ON d.org_id=g.org_id AND d.id=g.department_id WHERE g.org_id=? AND g.id=?', ['b', savedGroup]);
  assert.equal(readback[0].name, '页面提交职能组');
  assert.equal(readback[0].department_name, '页面提交部门');
  assert.equal(readback[0].department_id, savedDepartment);
  assert.equal((await admin.query('SELECT state FROM organization_config_batch_recipients WHERE batch_id=? AND org_id=?', [batchId, 'c']))[0][0].state, 'available');
  source.onUnload(); target.onUnload();
};
