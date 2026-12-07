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

test('地图选点与旧WGS84提交在统一坐标系比较，旧中心不重写',()=>{
 const {wgs84ToGcj02} = require('../src/modules/scoring/utils/mapCoordinates');
 const known = wgs84ToGcj02(39.908823,116.39747);
 assert(Math.abs(known.latitude-39.91022649807321)<1e-9);
 assert(Math.abs(known.longitude-116.4037135824225)<1e-9);
 assert.deepEqual(wgs84ToGcj02(51.5,-0.12),{latitude:51.5,longitude:-0.12});
 const now=Date.now(),location={latitude:39.908823,longitude:116.39747,accuracy:5,capturedAt:new Date(now).toISOString()};
 const mapped={enabled:true,...known,radiusMeters:50,coordinateType:'gcj02',name:'Place',address:'Address'};
 assert.doesNotThrow(()=>validateLocation(mapped,location,now));
 assert.throws(()=>validateLocation({...mapped,coordinateType:'wgs84'},location,now),{code:'scoring_location_outside'});
 assert.doesNotThrow(()=>validateLocation({enabled:true,latitude:location.latitude,longitude:location.longitude,radiusMeters:50},location,now));
 assert.throws(()=>validateLocation(mapped,{...location,latitude:40},now),{code:'scoring_location_outside'});
 assert.throws(()=>validateLocation({...mapped,coordinateType:'unknown'},location,now),{code:'scoring_location_policy_invalid'});
});
