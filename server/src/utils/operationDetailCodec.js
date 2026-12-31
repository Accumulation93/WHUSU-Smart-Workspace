'use strict';

const stable = require('./sortedJsonValue');

// 历史行是对象。新版按数组首项识别。下列字典只允许在末尾追加，不能重排或复用代号。
const fields = [
  'module', 'kind', 'method', 'ms', 'ip', 'client', 'version', 'requestBytes', 'responseBytes',
  'credential', 'sensitive', 'reason', 'receipt', 'nextContext', 'request', 'data', 'result',
  'committed', 'rolledBack', 'writes', 'changes', 'truncated', 'disconnected', 'entity', 'action',
  'before', 'after', 'source', 'events', 'activityId', 'recordId', 'targetId', 'assignmentId',
  'personId', 'contextId', 'accountId', 'organizationId', 'permissionKey', 'parentTraceId',
  'submissionId', 'bookingId', 'templateId', 'answers', 'total', 'count', 'revision', 'items',
  'exists', 'dataType', 'pageSize', 'offset', 'limit', 'hasMore', 'submittedCount', 'affected'
];
const values = [
  'POST', 'GET', 'wechat', 'browser', 'other', 'absent', 'header', 'cookie', 'read', 'write',
  'export', 'telemetry', 'upload', 'auth', 'system', 'organization', 'hr', 'audit', 'venue',
  'calendar', 'scoring', 'authorization', 'files', 'messages', 'client', 'page_show', 'page_hide',
  'change', 'confirm', 'cancel', 'tap', 'failure', 'enter', 'leave', 'showDialog', 'confirmDialog',
  'cancelDialog', 'requestRejected', 'networkFailure', 'create', 'update', 'delete', 'overview',
  "subpackages/audit/pages/myApprovalHistory/myApprovalHistory",
  "subpackages/audit/pages/mySubmissions/mySubmissions",
  "subpackages/audit/pages/pendingApprovals/pendingApprovals",
  "subpackages/audit/pages/signatureManager/signatureManager",
  "subpackages/audit/pages/signing/signing",
  "subpackages/audit/pages/submissionDetail/submissionDetail",
  "subpackages/audit/pages/verification/verification",
  "subpackages/audit/pages/verificationReport/verificationReport",
  "subpackages/main/pages/login/login",
  "subpackages/main/pages/portal/portal",
  "subpackages/message/pages/messageCenter/messageCenter",
  "subpackages/org/pages/accountSecurity/accountSecurity",
  "subpackages/org/pages/adminPermissions/adminPermissions",
  "subpackages/org/pages/assignmentNatures/assignmentNatures",
  "subpackages/org/pages/authManagement/authManagement",
  "subpackages/org/pages/authorization/authorization",
  "subpackages/org/pages/authorizationChanges/authorizationChanges",
  "subpackages/org/pages/authorizationEditor/authorizationEditor",
  "subpackages/org/pages/identityCard/identityCard",
  "subpackages/org/pages/identitySwitch/identitySwitch",
  "subpackages/org/pages/organizationCopy/organizationCopy",
  "subpackages/org/pages/switch/switch",
  "subpackages/scoring/pages/admin/admin",
  "subpackages/scoring/pages/hrImport/hrImport",
  "subpackages/scoring/pages/score/score",
  "subpackages/scoring/pages/scorerTasks/scorerTasks",
  "subpackages/venue/pages/myVenueBookings/myVenueBookings",
  "subpackages/venue/pages/pendingVenueApprovals/pendingVenueApprovals",
  "subpackages/venue/pages/venueApprovalHistory/venueApprovalHistory",
  "subpackages/venue/pages/venueApprovalHistoryDetail/venueApprovalHistoryDetail",
  "subpackages/venue/pages/venueBooking/venueBooking",
  "subpackages/venue/pages/venueBookings/venueBookings",
  "subpackages/venue/pages/venueManage/venueManage",
  "subpackages/workspace/pages/admin/admin",
  "subpackages/workspace/pages/calendar/calendar",
  "subpackages/workspace/pages/calendarDetail/calendarDetail",
  "subpackages/workspace/pages/calendarEdit/calendarEdit",
  "subpackages/workspace/pages/calendarRules/calendarRules",
  "subpackages/workspace/pages/calendarSystem/calendarSystem",
  "subpackages/workspace/pages/home/home"
];
const codedValues = new Set(['method', 'client', 'credential', 'kind', 'module', 'action', 'source', 'page', 'dataType']);
const eventFields = ['eventId', 'at', 'kind', 'page', 'action'];
const index = list => new Map(list.map((name, i) => [name, i.toString(36)]));
const keys = index(fields);
const strings = index(values);
const reverse = map => new Map(Array.from(map, ([key, code]) => [code, key]));
const fieldNames = reverse(keys);
const literals = reverse(strings);

// 所有一到两位的原始代号均转义，包括未知键，避免后续追加字典改变旧记录的含义。
function pack(raw, dict) {
  return dict.get(raw) ?? (raw.length <= 2 || raw.startsWith('~') ? '~' + raw : raw);
}
function unpack(raw, dict) {
  return raw.startsWith('~') ? raw.slice(1) : dict.get(raw) ?? raw;
}
function translate(value, key, reading) {
  if (Array.isArray(value)) return value.map(item => translate(item, '', reading));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([name, item]) => {
      const longName = reading ? unpack(name, fieldNames) : name;
      return [reading ? longName : pack(name, keys), translate(item, longName, reading)];
    }));
  }
  if (typeof value !== 'string' || !codedValues.has(key)) return value;
  return reading ? unpack(value, literals) : pack(value, strings);
}

function encodeDetail(detail) {
  const raw = JSON.stringify(stable(detail));
  const bytes = Buffer.byteLength(raw);
  if (bytes > 32768 || bytes < 22) return raw;
  const ui = detail.source === 'client' && Object.keys(detail).length === 2 && Array.isArray(detail.events)
    && detail.events.every(e => e && typeof e === 'object' && Object.keys(e).length === eventFields.length
      && eventFields.every(k => Object.hasOwn(e, k)));
  const encoded = ui
    ? ['u1', detail.events.map(e => eventFields.map(k => translate(e[k], k, false)))]
    : ['d1', translate(detail, '', false)];
  const packed = JSON.stringify(stable(encoded));
  return Buffer.byteLength(packed) < bytes ? packed : raw;
}

function decodeDetail(raw) {
  if (!Array.isArray(raw)) return raw;
  if (raw[0] === 'd1') return translate(raw[1], '', true);
  if (raw[0] === 'u1') return { source: 'client', events: raw[1].map(row =>
    Object.fromEntries(eventFields.map((k, i) => [k, translate(row[i], k, true)]))) };
  throw Object.assign(new TypeError(), { code: 'unknown_operation_detail_version' });
}

module.exports = { encodeDetail, decodeDetail };
