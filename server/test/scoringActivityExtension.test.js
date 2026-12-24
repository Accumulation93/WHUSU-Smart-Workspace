'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const extension = require('../src/modules/scoring/models/activityExtension');
test('可见范围按岗位检查，空指定不变成全体，超级管理员独立管理', () => {
  const row = { visibility_json: {mode:'specified',assignmentIds:[]} };
  const actor = {active:true,assignment:{id:'a'}};
  assert.equal(extension.visible(row,actor),false);
  assert.equal(extension.visible({...row,visibility_json:{mode:'specified',assignmentIds:['a']}},actor),true);
  assert.equal(extension.visible({...row,visibility_json:null},actor),true);
  assert.equal(extension.visible({...row,visibility_json:null},{active:true}),false);
  assert.equal(extension.visible(row,{active:true,isSuper:true}),true);
});
test('地理位置规则严格范围，关闭配置不保留坐标', () => {
  assert.deepEqual(extension.locationPolicy({enabled:false,latitude:30,longitude:114}),{enabled:false,latitude:null,longitude:null,radiusMeters:200});
  assert.deepEqual(extension.locationPolicy({enabled:true,latitude:30,longitude:114,radiusMeters:200}),{enabled:true,latitude:30,longitude:114,radiusMeters:200,coordinateType:'wgs84',name:'',address:''});
  for (const data of [{latitude:91,longitude:114,radiusMeters:200},{latitude:30,longitude:181,radiusMeters:200},{latitude:30,longitude:114,radiusMeters:49},{latitude:'30',longitude:114,radiusMeters:200}]) assert.throws(()=>extension.locationPolicy({enabled:true,...data}),{code:'scoring_location_policy_invalid'});
});

test('活动人群同组且同岗匹配，条件组和指定岗位取并集', () => {
  const row = { visibility_json: { mode:'specified', assignmentIds:['explicit'], conditionGroups:[
    { natureIds:['staff','liaison'], departmentIds:['department'], identityCategoryIds:['identity'], workGroupIds:[] },
    { workGroupIds:['group'] }
  ] } };
  const actor = { active:true, assignment:{id:'a',natureId:'staff',departmentId:'department',identityCategoryId:'identity'} };
  assert.equal(extension.visible(row,actor),true);
  assert.equal(extension.visible(row,{...actor,assignment:{...actor.assignment,departmentId:'other'}}),false);
  assert.equal(extension.visible(row,{...actor,assignment:{id:'other',workGroupId:'group'}}),true);
  assert.equal(extension.visible(row,{...actor,assignment:{id:'explicit'}}),true);
  assert.equal(extension.visible(row,{...actor,assignment:{id:'other'},assignments:[actor.assignment]}),false);
  for (const conditionGroups of [[{}], [{departmentIds:[]}], [{departmentIds:['']}], [{departmentIds:['x'],wrong:['y']}], null]) {
    assert.throws(()=>extension.visibility({mode:'specified',assignmentIds:[],conditionGroups}),{code:'scoring_visibility_invalid'});
  }
  assert.deepEqual(extension.visibility({mode:'specified',assignmentIds:[]}).conditionGroups,[]);
});

test('旧客户端改半径保留地图元数据，换坐标清除过时名称', async () => {
  const existing = { id:'activity',target_kind:'person',location_policy_json:{enabled:true,latitude:30,longitude:114,radiusMeters:200,coordinateType:'gcj02',name:'Place',address:'Address'} };
  const query = async () => [[]];
  const same = await extension.prepare({query},'org',existing,{locationPolicy:{enabled:true,latitude:30,longitude:114,radiusMeters:300}});
  assert.equal(same.location.coordinateType,'gcj02');assert.equal(same.location.name,'Place');
  const moved = await extension.prepare({query},'org',existing,{locationPolicy:{enabled:true,latitude:31,longitude:114,radiusMeters:300}});
  assert.equal(moved.location.coordinateType,'wgs84');assert.equal(moved.location.name,'');assert.equal(moved.location.address,'');
});
test('旧请求保留对象与范围，拒绝跨活动对象和引用对象删除', async () => {
  const old={id:'activity',target_kind:'object',visibility_json:{mode:'specified',assignmentIds:[]}};
  const query = async (sql, values) => {
    if(sql.includes('FROM score_activity_objects')) return [[{id:'o',name:'Project',description:'',group_name:'Team'}]];
    if(sql.includes('FROM score_objective_items')) {
      assert.deepEqual(values,['org','activity','o','o']);
      return [[]];
    }
    if(sql.includes('FROM score_records')) return [[{id:'score'}]];
    if(sql.includes('group_names')) return [[]];
    throw new Error(sql);
  };
  const preserved=await extension.prepare({query},'org',old,{});
  assert.equal(preserved.kind,'object');assert.equal(preserved.list[0].id,'o');assert.equal(preserved.policy.mode,'specified');
  await assert.rejects(extension.prepare({query},'org',old,{objects:[{id:'foreign',name:'Other'}]}),{code:'scoring_object_invalid'});
  await assert.rejects(extension.prepare({query},'org',old,{objects:[{name:'New'}]}),{code:'scoring_object_referenced'});
});

test('仅客观数据关联的评分对象也不能从原活动删除', async () => {
  const query = async (sql, values) => {
    if (sql.includes('FROM score_activity_objects')) return [[{ id: 'o', name: 'Project', group_name: 'Team' }]];
    if (sql.includes('FROM score_objective_items')) {
      assert.deepEqual(values, ['org', 'activity', 'o', 'o']);
      assert.match(sql, /JSON_CONTAINS\(i\.target_ids/);
      assert.match(sql, /FROM score_objective_values/);
      return [[{ id: 'objective' }]];
    }
    return [[]];
  };
  await assert.rejects(extension.prepare({ query }, 'org', { id: 'activity', target_kind: 'object' },
    { objects: [{ name: 'New', groupName: 'Team' }] }), { code: 'scoring_object_referenced' });
});

test('被规则引用的最后一个对象分组不能移空，保留同组对象仍可调整', async () => {
  const existing = { id: 'activity', target_kind: 'object' };
  for (const table of ['rate_rule_clauses', 'pub_view_rule_clauses', 'pub_merit_rule_clauses']) {
    const query = async (sql, values) => {
      if (sql.includes('FROM score_activity_objects')) return [[{ id: 'o', name: 'Project', group_name: 'Team' }]];
      assert.deepEqual(values, ['org', 'activity', 'Team']);
      return [sql.includes('FROM ' + table + ' ') ? [{ id: 'referenced' }] : []];
    };
    await assert.rejects(extension.prepare({ query }, 'org', existing, { objects: [{ id: 'o', name: 'Project', groupName: 'Other' }] }), { code: 'scoring_object_referenced' });
    const kept = await extension.prepare({ query }, 'org', existing, { objects: [{ id: 'o', name: 'Project', groupName: 'Other' }, { name: 'Second', groupName: 'Team' }] });
    assert.equal(kept.list.length, 2);
  }
});
