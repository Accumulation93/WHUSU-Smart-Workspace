'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const tick = () => new Promise(resolve => setImmediate(resolve));
async function main() {
  let scope = 1, finish;
  const calls = [], opened = [];
  const session = { getSnapshot: () => scope, isCurrent: value => value === scope };
  const exports = {};
  vm.runInNewContext(fs.readFileSync(path.join(root, 'miniprogram/utils/personLinks.js'), 'utf8'), {
    module: exports, Promise, Map,
    require: name => name === './orgSession' ? session : name === './trustedNavigation' ? { navigateToTrustedRoute: url => opened.push(url) } : {
      callFunction: async input => { calls.push(input); return new Promise(resolve => { finish = () => resolve({status:'success',links:input.data.references.map(ref=>({ref:ref.kind+':'+ref.id,target:{kind:'contact',key:ref.id}}))}); }); }
    }
  });
  const links = exports.exports;
  const pending = Array.from({length:201},(_,index)=>links.resolve({kind:'hr',id:String(index % 150)}));
  await tick(); assert.equal(calls.length,1); assert.equal(calls[0].data.references.length,100);
  finish(); await tick(); assert.equal(calls.length,2); finish(); await tick(); assert.equal(calls.length,3); finish();
  assert((await Promise.all(pending)).every(Boolean));
  const stale = links.resolve({kind:'hr',id:'stale'}); await tick(); scope++; finish(); assert.equal(await stale,null);
  links.open({kind:'contact',key:'trusted'}); links.open({kind:'hr',hrId:'member'});
  assert(opened[0].endsWith('subApp=hr&tab=directory&contactKey=trusted'));
  assert(opened[1].endsWith('subApp=hr&tab=hrInfo&hrId=member'));
  let definition, resolveLookup;
  const lookups = [];
  vm.runInNewContext(fs.readFileSync(path.join(root,'miniprogram/components/person-link/person-link.js'),'utf8'), {
    Component: value => { definition=value; },
    require: name => name.endsWith('/operationEvents') ? require('../../miniprogram/utils/operationEvents') : name.endsWith('orgSession') ? session : { resolve: ref=>{lookups.push(ref);return new Promise(resolve=>{resolveLookup=resolve;});}, open: target=>opened.push(target) }
  });
  const component = { properties:{name:'同名',assignmentId:'assignment'},data:{},...definition.methods,setData(patch){Object.assign(this.data,patch);} };
  definition.lifetimes.attached.call(component); component.clear(); resolveLookup({kind:'contact',key:'late'}); await tick(); assert.equal(component.data.available,false);
  definition.pageLifetimes.show.call(component); resolveLookup({kind:'contact',key:'visible'}); await tick(); assert.equal(component.data.available,true);
  const before=opened.length; const click=component.open(); resolveLookup(null); await click; assert.equal(opened.length,before); assert.equal(component.data.available,false);
  assert(lookups.every(ref=>ref.kind==='assignment' && ref.id==='assignment'));
  console.log('PASS 人员跳转批次上限、串行请求、角色变化、离页丢弃、点击撤权及两类目标入口');
  await checkResultReordering();
}

async function checkResultReordering() {
  let scope = 1, definition;
  const session = { getSnapshot: () => scope, isCurrent: value => value === scope };
  const requests = [], opened = [];
  const api = {
    callFunction({ name, data }) {
      assert.equal(name, 'resolvePersonLinks');
      return new Promise((resolve, reject) => requests.push({ refs: data.references, resolve, reject }));
    }
  };
  const mod = {};
  vm.runInNewContext(fs.readFileSync(path.join(root, 'miniprogram/utils/personLinks.js'), 'utf8'), {
    module: mod,
    require: name => name === './orgSession' ? session : name === './api' ? api
      : { navigateToTrustedRoute: url => opened.push(url) }
  });
  vm.runInNewContext(fs.readFileSync(path.join(root, 'miniprogram/components/person-link/person-link.js'), 'utf8'), {
    Component: value => { definition = value; },
    require: name => name.endsWith('/operationEvents') ? require('../../miniprogram/utils/operationEvents') : name.endsWith('orgSession') ? session : mod.exports
  });
  assert.equal(definition.properties.linkBatch.name, 'Number');
  const observe = Object.values(definition.observers)[0];
  assert.ok(Object.keys(definition.observers)[0].includes('linkBatch'));
  const mount = (assignmentId, linkBatch) => {
    const row = { properties: { assignmentId, linkBatch }, data: {}, ...definition.methods,
      setData(patch) { Object.assign(this.data, patch); } };
    definition.lifetimes.attached.call(row);
    return row;
  };
  const bind = (row, patch) => {
    Object.assign(row.properties, patch);
    observe.call(row);
  };
  const respond = async result => {
    await tick();
    assert.equal(requests.length, 1, '当前只应有一次待处理的人员查询');
    const request = requests.shift();
    if (result instanceof Error) request.reject(result);
    else request.resolve(result || { status: 'success', links: request.refs.map(({ kind, id }) => ({
      ref: kind + ':' + id, target: { kind: 'hr', hrId: 'member-' + id }
    })) });
    await tick();
    return request.refs;
  };

  // 微信会在同一批卡片重排后再次通知属性观察器，组件实例和人员引用都没有变化。
  const rows = ['r9', 'r6', 'r3', 'r0'].map(id => mount(id, 1));
  await tick();
  rows.forEach(row => bind(row, {}));
  assert.equal((await respond()).length, 4);
  for (const order of [[3, 0, 2, 1], [0, 1, 2, 3], [3, 0, 2, 1], [0, 1, 2, 3]]) {
    order.forEach(index => bind(rows[index], {}));
    await tick();
    assert.equal(requests.length, 0);
    assert.ok(rows.every(row => row.data.available));
  }
  const row = rows[0];
  bind(row, { linkBatch: 2 });
  await tick();
  bind(row, { assignmentId: 'r8' });
  assert.equal((await respond())[0].id, 'r9');
  assert.equal(row.data.available, false, '旧人员的迟到结果不得恢复链接');
  assert.equal((await respond())[0].id, 'r8');
  bind(row, { assignmentId: '', hrId: 'r8' });
  assert.equal((await respond())[0].kind, 'hr');
  scope++;
  await row.open();
  assert.equal(opened.length, 0);
  bind(row, {});
  await respond();
  const click = row.open();
  await respond();
  await click;
  assert.equal(opened.length, 1);
  assert.ok(opened[0].endsWith('hrId=member-r8'));
  definition.pageLifetimes.hide.call(row);
  bind(row, {});
  await tick();
  assert.equal(requests.length, 0);
  definition.pageLifetimes.show.call(row);
  await respond();
  const revoked = row.open();
  await respond({ status: 'success', links: [] });
  await revoked;
  bind(row, {});
  await tick();
  assert.equal(opened.length, 1);
  assert.equal(row.data.available, false);
  assert.equal(requests.length, 0, '成功返回空链接，同一批排序不重复查询');

  bind(row, { linkBatch: 3 });
  await respond(new Error('offline'));
  bind(row, {});
  await respond({ status: 'failed' });
  bind(row, {});
  await respond();
  assert.equal(row.data.available, true);
  const legacy = mount('r8', 0);
  await respond();
  bind(legacy, {});
  await respond();
  assert.equal(legacy.data.available, true);

  // 正常空结果、排队时已失效、成功后会话已变均不属于读取失败。
  const ref = { kind: 'assignment', id: 'r9' };
  let failures = 0;
  const lookup = () => mod.exports.resolve(ref, () => { failures++; });
  const expired = lookup();
  scope++;
  assert.equal(await expired, null);
  assert.equal(requests.length, 0);
  assert.equal(failures, 0, '离开原会话，未发出请求');
  const late = lookup();
  await tick();
  scope++;
  await respond();
  assert.equal(await late, null);
  assert.equal(failures, 0, '离开原会话，丢弃成功回包');
  const empty = lookup();
  await respond({ status: 'success', links: [] });
  assert.equal(await empty, null);
  assert.equal(failures, 0);
  const failed = lookup(), oldCall = mod.exports.resolve(ref);
  await respond(new Error('offline'));
  assert.equal(await failed, null);
  assert.equal(await oldCall, null);
  assert.equal(failures, 1, '读取失败只通知提供了回调的调用方');
  console.log('PASS 成绩重排复用同批人员链接，跨批次、人员、角色、重新显示和点击复查，失败可重试，旧页面保持原行为');
}
main().catch(error=>{console.error(error);process.exitCode=1;});
