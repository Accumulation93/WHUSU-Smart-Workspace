const test = require('node:test');
const assert = require('node:assert/strict');
const {canonicalizeCalculationSnapshot,isCanonicalCalculationSnapshot} = require('../src/modules/scoring/utils/calculationSnapshotSchema');
const {validateCalculationPolicySignature} = require('../src/modules/scoring/utils/calculationSnapshotSignature');
const {validateLocation} = require('../src/modules/scoring/models/scoringLocation');
test('对象快照v4保留来源和对象身份，往返与历史v2/v3独立',()=>{
 const source={activityId:'a',target:{participantId:'o',subjectKey:'object:o',context:{targetKind:'object',objectId:'o',name:'Project',sourceType:'custom'}},rule:{},clause:{scopeType:'specific_objects',objectIds:['o']},templates:[]};
 const snapshot=canonicalizeCalculationSnapshot(source);
 assert.equal(snapshot.version,4);assert.equal(snapshot.target.assignmentId,'');assert.equal(snapshot.target.context.objectId,'o');
 assert.equal(isCanonicalCalculationSnapshot(JSON.parse(JSON.stringify(snapshot))),true);
 assert.equal(validateCalculationPolicySignature(snapshot,snapshot.calculationPolicySignature),true);
 const changed=JSON.parse(JSON.stringify(snapshot));changed.clause.objectIds=['other'];assert.equal(validateCalculationPolicySignature(changed,changed.calculationPolicySignature),false);
 assert.equal(canonicalizeCalculationSnapshot({}).version,2);
 assert.equal(canonicalizeCalculationSnapshot({rule:{natureIds:['staff']}}).version,3);
});
test('位置提交范围、时效、精度和关闭状态',()=>{
 const now=Date.now(),policy={enabled:true,latitude:30,longitude:114,radiusMeters:200};
 const location={latitude:30,longitude:114,accuracy:10,capturedAt:new Date(now).toISOString()};
 assert.doesNotThrow(()=>validateLocation(policy,location,now));
 assert.throws(()=>validateLocation(policy,null,now),{code:'scoring_location_required'});
 assert.throws(()=>validateLocation(policy,{...location,capturedAt:new Date(now-120001).toISOString()},now),{code:'scoring_location_expired'});
 assert.throws(()=>validateLocation(policy,{...location,accuracy:201},now),{code:'scoring_location_inaccurate'});
 assert.throws(()=>validateLocation(policy,{...location,latitude:31},now),{code:'scoring_location_outside'});
 assert.doesNotThrow(()=>validateLocation({enabled:false},null,now));
});
