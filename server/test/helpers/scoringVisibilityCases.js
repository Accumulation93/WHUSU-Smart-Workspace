'use strict';
const assert = require('node:assert/strict');

module.exports = async function({pool,post,reference}) {
  const base = {name:'Visibility condition integration',targetKind:'person',objects:[],visibility:{mode:'specified',assignmentIds:[],conditionGroups:[{natureIds:['staff','visibility-unused'],departmentIds:['audit-department','visibility-unused'],identityCategoryIds:['audit-identity'],workGroupIds:[]}]},locationPolicy:{enabled:true,latitude:30,longitude:114,radiusMeters:200,coordinateType:'gcj02',name:'Place',address:'Address'}};
  await pool.query("INSERT INTO departments(id,name,org_id) VALUES ('visibility-unused','Unused','submit-a'),('visibility-foreign','Foreign','submit-b')");
  await pool.query("INSERT INTO assignment_natures(id,name,org_id) VALUES ('visibility-unused','Unused','submit-a')");
  assert.equal((await post('saveScoreActivity',base)).status,'success');
  const [[saved]] = await pool.query('SELECT * FROM score_activities WHERE org_id=? AND name=?',[reference.organizationId,base.name]);
  const form={...base,id:saved.id};
  const read=()=>post('listScoreActivities');
  let activity=(await read()).list.find(row=>row.id===saved.id);
  assert.deepEqual(activity.visibility,base.visibility);
  assert.equal(activity.locationPolicy.coordinateType,'gcj02');
  assert((await post('listAccessibleScoreActivities')).list.some(row=>row.id===saved.id));
  const candidates=await post('getScoreActivityCandidates',{activityId:saved.id});
  assert.equal(candidates.status,'success');
  assert(candidates.dictionaries.departments.some(row=>row.id==='visibility-unused'));
  assert(candidates.dictionaries.natures.some(row=>row.id==='visibility-unused'));
  assert(!candidates.dictionaries.departments.some(row=>row.id==='visibility-foreign'));
  assert(Array.isArray(candidates.assignments));
  for (const conditionGroups of [[{}],[{departmentIds:['visibility-foreign']}],[{natureIds:['foreign-nature']}],[{departmentIds:['audit-department']},{identityCategoryIds:['missing']}],[{workGroupIds:['missing']}]]) {
    assert.equal((await post('saveScoreActivity',{...form,name:'Must not persist',visibility:{mode:'specified',assignmentIds:[],conditionGroups}})).status,'scoring_visibility_invalid');
    activity=(await read()).list.find(row=>row.id===saved.id);
    assert.equal(activity.name,base.name);assert.deepEqual(activity.visibility,base.visibility);
  }
  const dictionaryUsage=require('../../src/core/services/dictionaryUsage');
  const usage=await dictionaryUsage.countUsage('department','visibility-unused',reference.organizationId,pool);
  assert(usage.some(item=>item.category==='scoring_rules'&&item.count>0));
  const natures=require('../../src/core/models/assignmentNature');
  assert.equal(natures.containsNature(JSON.stringify(base.visibility),'staff'),true);
  await assert.rejects(natures.remove({id:'visibility-unused',version:1},reference.organizationId,async()=>{}),{code:'assignment_nature_in_use'});
  assert.equal((await post('saveScoreActivity',{...form,visibility:{mode:'specified',assignmentIds:[]},locationPolicy:{enabled:true,latitude:30,longitude:114,radiusMeters:300}})).status,'success');
  activity=(await read()).list.find(row=>row.id===saved.id);
  assert.deepEqual(activity.visibility,base.visibility);assert.equal(activity.locationPolicy.name,'Place');assert.equal(activity.locationPolicy.coordinateType,'gcj02');
  assert.equal((await post('saveScoreActivity',{...form,visibility:{mode:'specified',assignmentIds:[],conditionGroups:[]}})).status,'success');
  assert(!(await post('listAccessibleScoreActivities')).list.some(row=>row.id===saved.id));
  assert.equal((await post('saveScoreActivity',{...form,visibility:{mode:'specified',assignmentIds:[],conditionGroups:[{departmentIds:['rule-other-department']}]}})).status,'success');
  assert(!(await post('listAccessibleScoreActivities')).list.some(row=>row.id===saved.id));
  assert.equal((await post('saveScoreActivity',{...form,visibility:{mode:'specified',assignmentIds:['audit-assignment'],conditionGroups:[{departmentIds:['rule-other-department']}]}})).status,'success');
  assert((await post('listAccessibleScoreActivities')).list.some(row=>row.id===saved.id));
  assert.equal((await post('saveScoreActivity',{...form,visibility:{mode:'all',assignmentIds:[]}})).status,'success');
  assert.deepEqual((await read()).list.find(row=>row.id===saved.id).visibility.conditionGroups,[]);
  await pool.query('DELETE FROM score_activities WHERE org_id=? AND id=?',[reference.organizationId,saved.id]);
  await pool.query("DELETE FROM assignment_natures WHERE id='visibility-unused' AND org_id='submit-a'");
  await pool.query("DELETE FROM departments WHERE id IN ('visibility-unused','visibility-foreign')");
};
