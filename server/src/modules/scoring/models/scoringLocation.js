'use strict';
const {locationPolicy} = require('./activityExtension');
function reject(code) { throw Object.assign(new Error(code), {code}); }
function validateLocation(policyValue, location, now = Date.now()) {
  const policy = locationPolicy(policyValue);
  if (!policy.enabled) return;
  if (!location) reject('scoring_location_required');
  const {latitude,longitude,accuracy,capturedAt} = location;
  if (typeof latitude !== 'number' || !Number.isFinite(latitude) || Math.abs(latitude)>90 || typeof longitude !== 'number' || !Number.isFinite(longitude) || Math.abs(longitude)>180 || typeof accuracy !== 'number' || !Number.isFinite(accuracy) || accuracy<0) reject('scoring_location_inaccurate');
  const captured = typeof capturedAt === 'string' && /Z$/.test(capturedAt) ? Date.parse(capturedAt) : NaN;
  if (!Number.isFinite(captured) || now-captured>120000 || captured-now>10000) reject('scoring_location_expired');
  if (accuracy > policy.radiusMeters) reject('scoring_location_inaccurate');
  const rad = value => value*Math.PI/180;
  const point = policy.coordinateType === 'gcj02' ? require('../utils/mapCoordinates').wgs84ToGcj02(latitude, longitude) : { latitude, longitude };
  const a = Math.sin(rad(point.latitude-policy.latitude)/2)**2 + Math.cos(rad(point.latitude))*Math.cos(rad(policy.latitude))*Math.sin(rad(point.longitude-policy.longitude)/2)**2;
  const distance = 6371000*2*Math.atan2(Math.sqrt(a),Math.sqrt(Math.max(0,1-a)));
  if (distance+accuracy>policy.radiusMeters) reject('scoring_location_outside');
}
async function requireSubmissionActivity(connection, req, organizationId, activityId) {
  const [rows] = await connection.query('SELECT * FROM score_activities WHERE org_id=? AND id=? FOR UPDATE',[organizationId,activityId]);
  if (!rows.length) reject('authorization_forbidden');
  const reference = require('../../../core/services/authorizationReference').referenceFromRequest(req);
  if (!reference || reference.organizationId !== organizationId) reject('authorization_forbidden');
  // 活动行已在本事务锁定。只读取一次最新的会话和角色，后续仍按被评人核对操作权限。
  const actor = await require('../../../core/models/authorizationIdentity').loadActor(connection, reference, true);
  if (!require('./activityExtension').visible(rows[0], actor)) reject('authorization_forbidden');
  validateLocation(rows[0].location_policy_json,req.body.location);
  return { activity: rows[0], actor };
}
module.exports = {validateLocation,requireSubmissionActivity};
