'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const registry = require('../src/modules/scoring/models/scoringObjectRegistry');
const extension = require('../src/modules/scoring/models/activityExtension');

test('系统来源只返回权威名称，按组织及字段权限读取', async () => {
  let reads = 0;
  const connection = { query: async (sql, params) => { reads++; assert.match(sql, /s.org_id=\?/); assert.deepEqual(params, ['org', 'department']); return [[{id:'department',name:'Authoritative'}]]; } };
  const session = { check: input => { assert.deepEqual(input.requestedFields, ['name']); assert.equal(input.resource.organizationId, 'org'); return {allowed:true}; } };
  assert.deepEqual(await registry.resolveSource(connection, 'org', 'hr.departments', 'department', session), {sourceType:'hr.departments',sourceId:'department',name:'Authoritative'});
  await assert.rejects(registry.resolveSource(connection, 'org', 'hr.departments', 'department', {check:()=>({allowed:false})}), {code:'authorization_forbidden'});
  assert.equal(reads, 1);
  await assert.rejects(registry.resolveSource(connection, 'org', 'accounts', 'id', session), {code:'scoring_object_invalid'});
});

test('来源消失仅标记不可用，历史名称和自定义对象保留；分类型批量查询', async () => {
  let reads = 0;
  const rows = [{id:'a',sourceType:'hr.departments',sourceId:'alive',name:'Frozen'}, {id:'b',sourceType:'hr.departments',sourceId:'gone',name:'Old'}, {id:'c',sourceType:'custom',name:'Custom'}];
  const result = await registry.decorateTargets({query:async (sql, params)=>{ reads++; assert.deepEqual(params,['org',['alive','gone']]); return [[{id:'alive'}]]; }}, 'org', rows);
  assert.equal(reads,1);
  assert.deepEqual(result.map(row=>[row.name,row.isAvailable]), [['Frozen',true],['Old',false],['Custom',true]]);
});

test('已有来源不可替换，旧客户端遗漏来源字段仍保留绑定和名称', async () => {
  const connection = {query: async () => [[{id:'o',name:'Frozen',description:'',group_name:'',source_type:'hr.departments',source_id:'department'}]]};
  const existing = {id:'activity',target_kind:'object'};
  const preserved = await extension.prepare(connection,'org',existing,{objects:[{id:'o',name:'Forged'}]});
  assert.equal(preserved.list[0].name,'Frozen');
  assert.equal(preserved.list[0].sourceId,'department');
  await assert.rejects(extension.prepare(connection,'org',existing,{objects:[{id:'o',name:'Forged',sourceType:'custom'}]}),{code:'scoring_object_invalid'});
});
