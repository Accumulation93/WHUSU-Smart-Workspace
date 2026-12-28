'use strict';

const assert = require('assert');
const Module = require('module');
const fs = require('fs');
const path = require('path');

let activeContext = null;
let session = {
  role: 'user',
  contextId: 'context-user',
  orgName: '武汉大学学生会'
};
let profile = {
  name: '成员甲',
  assignmentLabel: '主席团成员 · 主席团'
};
let workContexts = [{
  contextId: 'context-user',
  role: 'user',
  name: '主席团成员 · 主席团',
  assignmentLabel: '主席团成员 · 主席团'
}];

global.wx = { pageScrollTo() {} };
let definition;
global.Component = function(componentDefinition) { definition = componentDefinition; };

const originalLoad = Module._load;
Module._load = function(request, parent, isMain) {
  if (request === '../../utils/orgSession') return { getSnapshot() { return session; } };
  if (request === '../../utils/authContext') {
    return {
      getRuntimeProfile(role) { return role === session.role ? profile : null; },
      getActiveWorkContext() { return activeContext; },
      getWorkContexts() { return workContexts; }
    };
  }
  if (request === '../../utils/eventBus') return { on() {}, off() {} };
  if (request === '../../utils/trustedNavigation') return { navigateToTrustedRoute() {}, reLaunchTrustedRoute() {} };
  return originalLoad.call(this, request, parent, isMain);
};
require('../miniprogram/components/workspace-hero/workspace-hero');
Module._load = originalLoad;

assert(definition && definition.methods && definition.methods.refresh, 'workspace hero 必须注册 refresh');

function refresh() {
  let patch;
  definition.methods.refresh.call({ setData(value) { patch = value; } });
  return patch;
}

const userView = refresh();
assert.strictEqual(userView.personName, '成员甲');
assert.strictEqual(userView.identityName, '主席团成员 · 主席团');

session = { role: 'admin', contextId: 'context-admin', orgName: '第四十三届学生会' };
profile = { name: '管理员甲', adminLevel: 'super_admin' };
workContexts = [{ contextId: 'context-admin', role: 'admin', name: '超级管理员' }];

const adminView = refresh();
assert.strictEqual(adminView.personName, '管理员甲');
assert.strictEqual(adminView.identityName, '超级管理员');
assert.strictEqual(adminView.organizationName, '第四十三届学生会');

// 旧目录的 name 可能是自然人姓名。明确的岗位或身份即使和姓名相同也应保留。
workContexts[0].name = '  管理员甲  ';
assert.strictEqual(refresh().identityName, '超级管理员');
profile = { name: '管理员甲', accountType: 'super_admin' };
assert.strictEqual(refresh().identityName, '超级管理员');
profile = { name: '管理员甲', adminLevel: 'admin' };
assert.strictEqual(refresh().identityName, '管理员');
activeContext = { identityName: '活动审核主管' };
assert.strictEqual(refresh().identityName, '活动审核主管');
activeContext = { identityName: '管理员甲' };
assert.strictEqual(refresh().identityName, profile.name);
activeContext = null;
workContexts[0].assignmentLabel = '管理员甲';
assert.strictEqual(refresh().identityName, profile.name);

session = { role: 'user', contextId: 'context-user', orgName: '演示组织' };
profile = { name: '成员甲', accountType: 'user' };
workContexts = [{ contextId: 'context-user', role: 'user', name: '成员甲' }];
assert.strictEqual(refresh().identityName, '普通用户');
activeContext = { identityName: '暂未分配岗位' };
assert.strictEqual(refresh().identityName, activeContext.identityName);
profile.assignmentLabel = '成员甲';
assert.strictEqual(refresh().identityName, profile.assignmentLabel);
profile.assignmentLabel = '职委 · 演示部';
assert.strictEqual(refresh().identityName, profile.assignmentLabel);

const projectRoot = path.resolve(__dirname, '..');
const workspaceTemplate = fs.readFileSync(
  path.join(projectRoot, 'miniprogram/subpackages/workspace/pages/home/home.wxml'),
  'utf8'
);
const messageTemplate = fs.readFileSync(
  path.join(projectRoot, 'miniprogram/subpackages/message/pages/messageCenter/messageCenter.wxml'),
  'utf8'
);
assert.match(workspaceTemplate, /<workspace-hero\b[^>]*\btone="\{\{heroTone \|\| 'blue'\}\}"/,
  '业务工作台 Hero 主题应独立于管理页签的旧版路由条件');
assert.match(messageTemplate, /tone="\{\{isAdminRole \? 'admin' : 'blue'\}\}"/,
  '消息中心 Hero 必须按当前角色切换主题');

delete global.Component;
delete global.wx;

console.log('共享工作角色 Hero 统一会话展示测试通过');
