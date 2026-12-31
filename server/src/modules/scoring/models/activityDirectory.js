'use strict';
const pool = require('../../../config/db');
const extension = require('./activityExtension');
const identity = require('../../../core/models/authorizationIdentity');
const { createActorAuthorizationSession, createAuthorizationSession } = require('../../../core/services/authorizationSession');
const { authorizationError } = require('../../../core/services/authorizationError');
const { formatDateOnly, getSystemDate } = require('../../../utils/dateTime');
const publicationAssignments = require('../services/publicationAssignments');
const rateRule = require('./rateRule');

// 任务按评分岗位授权。一次读取本组织的有效岗位和规则，不能拿活动编号替代岗位编号。
async function taskDirectory(connection, organizationId, session) {
  const participants = require('../services/participants');
  const { taskResource } = require('./resultAuthorization');
  const members = await participants.listParticipants(organizationId, 'assignment', connection);
  const scorers = members.filter(member => {
    const resource = taskResource({ ...participants.buildAssignmentFacts(member), personId: member.person_id }, organizationId);
    return session.check({ capability: 'scoring.tasks.read', resource, businessAllowed: true, legacyAllowed: false }).allowed;
  });
  const byActivity = new Map();
  if (scorers.length) {
    const [rules] = await connection.query('SELECT * FROM rate_target_rules WHERE org_id=? AND is_active=1', [organizationId]);
    for (const rule of rules) {
      if (!byActivity.has(rule.activity_id)) byActivity.set(rule.activity_id, []);
      byActivity.get(rule.activity_id).push(rule);
    }
  }
  return { scorers, byActivity };
}

async function list(reference, purpose = '') {
  return pool.withTransaction(async connection => {
    const actor = await identity.loadActor(connection, reference, true);
    if (!actor) throw authorizationError('authorization_forbidden');
    const session = await createActorAuthorizationSession(connection, actor, { lock: true });
    const [rows] = await connection.query('SELECT * FROM score_activities WHERE org_id=? ORDER BY is_current DESC,created_at DESC,id', [reference.organizationId]);
    const config = await require('../../../core/models/systemConfig').get(connection);
    const today = getSystemDate(Date.now(), config && config.timezone);
    const result = [];
    const tasks = purpose === 'tasks' ? await taskDirectory(connection, reference.organizationId, session) : null;
    for (const row of rows) {
      let managementAllowed = false;
      let activityDecision;
      const taskRules = tasks && (tasks.byActivity.get(row.id) || []);
      if (tasks) {
        if (!extension.visible(row, actor) || !taskRules.some(rule => tasks.scorers.some(member => rateRule.matchesScorer(rule, member)))) continue;
      } else if (purpose) {
        if (!['activities','rules','results','publications','templates'].includes(purpose)) throw authorizationError('authorization_forbidden');
        activityDecision = session.check({ capability: 'scoring.activities.read', resource: { id: row.id, type: 'scoring.activities', organizationId: reference.organizationId }, businessAllowed: true, legacyAllowed: false });
        managementAllowed = activityDecision.allowed;
        if (!managementAllowed && purpose === 'results') managementAllowed = session.check({ capability: 'scoring.' + purpose + '.read', resource: { id: row.id, type: 'scoring.' + purpose, organizationId: reference.organizationId }, businessAllowed: true, legacyAllowed: false }).allowed;
        if (!managementAllowed && purpose === 'templates') {
          const [templates] = await connection.query('SELECT id FROM score_question_templates WHERE org_id=?', [reference.organizationId]);
          managementAllowed = ['', ...templates.map(row => row.id)].some(id => ['read','create','update'].some(action => session.check({ capability: 'scoring.templates.' + action, resource: { id, type: 'scoring.templates', organizationId: reference.organizationId }, businessAllowed: true, legacyAllowed: false }).allowed));
        }
        if (!managementAllowed && purpose === 'rules') {
          const [rules] = await connection.query('SELECT id FROM rate_target_rules WHERE org_id=? AND activity_id=?', [reference.organizationId, row.id]);
          managementAllowed = ['', ...rules.map(rule => rule.id)].some(id => ['read','create','update'].some(action => session.check({ capability: 'scoring.rules.' + action, resource: { id, type: 'scoring.rules', organizationId: reference.organizationId }, businessAllowed: true, legacyAllowed: false }).allowed));
        }
        if (!managementAllowed && purpose === 'publications') {
          const [pubs] = await connection.query('SELECT id FROM result_publications WHERE org_id=? AND activity_id=?', [reference.organizationId, row.id]);
          managementAllowed = ['', ...pubs.map(pub => pub.id)].some(id => ['read','create','update'].some(action => session.check({ capability: 'scoring.publications.' + action, resource: { id, type: 'scoring.publications', organizationId: reference.organizationId }, businessAllowed: true, legacyAllowed: false }).allowed));
        }
        if (!managementAllowed) continue;
      } else if (!extension.visible(row, actor) || !session.check({capability:'scoring.currentActivity.read',resource:{id:row.id,type:'scoring.currentActivity',organizationId:reference.organizationId},businessAllowed:true,businessGranted:true,legacyAllowed:false}).allowed) continue;
      let canScore = false, canViewResults = false, canViewMeritList = false;
      if (actor.role === 'user' && actor.assignment) {
        const rules = taskRules || (await connection.query('SELECT * FROM rate_target_rules WHERE org_id=? AND activity_id=? AND is_active=1', [reference.organizationId,row.id]))[0];
        canScore = !row.is_paused && (!row.start_date || formatDateOnly(row.start_date) <= today) && (!row.end_date || formatDateOnly(row.end_date) >= today) && rules.some(rule => rateRule.matchesScorer(rule, { ...actor.assignment, assignmentId: actor.assignment.id, assignmentNature: actor.assignment.natureId }));
        const [pubs] = await connection.query('SELECT id FROM result_publications WHERE org_id=? AND activity_id=? AND is_published=1', [reference.organizationId,row.id]);
        if (pubs.length) {
          for (const kind of ['view','merit']) {
            const [rules] = await connection.query('SELECT r.* FROM pub_' + kind + '_rules r WHERE r.org_id=? AND r.publication_id=? AND EXISTS (SELECT 1 FROM pub_' + kind + '_rule_clauses c WHERE c.org_id=r.org_id AND c.rule_id=r.id)', [reference.organizationId,pubs[0].id]);
            const resourceType = kind === 'view' ? 'scoring.publishedResults' : 'scoring.meritSelections';
            const allowed = rules.some(rule => publicationAssignments.matchesRuleGrantee(actor.assignment, rule)) && session.check({capability:resourceType+'.read',resource:{id:pubs[0].id,type:resourceType,organizationId:reference.organizationId},businessAllowed:true,businessGranted:true,legacyAllowed:true}).allowed;
            if (kind === 'view') canViewResults = allowed; else canViewMeritList = allowed;
          }
        }
      }
      const activityStatus = row.is_paused ? 'paused' : row.start_date && formatDateOnly(row.start_date) > today ? 'not_started' : row.end_date && formatDateOnly(row.end_date) < today ? 'ended' : 'open';
      const actions = { canScore, canViewResults, canViewMeritList };
      if (purpose === 'activities') {
        const fields = session.project({ name: row.name || '', description: row.description || '', targetKind: row.target_kind || 'person',
          isCurrent: !!row.is_current, isPaused: !!row.is_paused, startDate: formatDateOnly(row.start_date) || '', endDate: formatDateOnly(row.end_date) || '',
          locationPolicy: { enabled: extension.locationPolicy(row.location_policy_json).enabled } }, activityDecision);
        if (fields.locationPolicy) { fields.requiresLocation = fields.locationPolicy.enabled; delete fields.locationPolicy; }
        result.push({ id: row.id, ...fields, ...actions });
      } else if (purpose) {
        result.push({ id: row.id, name: row.name || '', targetKind: row.target_kind || 'person', activityStatus, ...actions });
      } else {
        result.push({ id:row.id,name:row.name || '',description:row.description || '',targetKind:row.target_kind || 'person',isCurrent:!!row.is_current,isPaused:!!row.is_paused,requiresLocation:extension.locationPolicy(row.location_policy_json).enabled,startDate:formatDateOnly(row.start_date)||'',endDate:formatDateOnly(row.end_date)||'',...actions });
      }
    }
    return result;
  });
}
async function candidateDirectory(reference, activityId, includeDictionaries = true) {
  if (!reference) throw authorizationError('authorization_forbidden');
  return pool.withTransaction(async connection => {
    const session = await createAuthorizationSession(connection, reference, { lock: true });
    const allowed = (activityId ? ['read','update'] : ['create']).some(action => session.check({capability:'scoring.activities.'+action,resource:{id:activityId||'',type:'scoring.activities',organizationId:reference.organizationId},businessAllowed:true,legacyAllowed:false}).allowed);
    if (!allowed) throw authorizationError('authorization_forbidden');
    if (activityId) {
      const [rows] = await connection.query('SELECT id FROM score_activities WHERE org_id=? AND id=?',[reference.organizationId,activityId]);
      if (!rows.length) throw authorizationError('authorization_forbidden');
    }
    const rows = await require('../services/participants').listParticipants(reference.organizationId,'assignment',connection);
    const [natures] = await connection.query('SELECT id,name FROM assignment_natures WHERE org_id=?',[reference.organizationId]);
    const natureNames = new Map(natures.map(row => [row.id,row.name]));
    const assignments = rows.map(row => ({assignmentNatureLabel:natureNames.get(row.assignment_kind)||'',identity:row.identity,id:row.assignment_id,assignmentId:row.assignment_id,personId:row.person_id,name:row.name,departmentId:row.department_id,department:row.department,identityCategoryId:row.identity_id,identityCategory:row.identity,workGroupId:row.work_group_id||'',workGroup:row.work_group||'',assignmentNature:row.assignment_kind,assignmentLabel:require('../services/participants').buildAssignmentLabel(row)}));
    if (!includeDictionaries) return { assignments };
    const [departments] = await connection.query('SELECT id,name FROM departments WHERE org_id=? ORDER BY name,id', [reference.organizationId]);
    const [identities] = await connection.query('SELECT id,name FROM identities WHERE org_id=? ORDER BY name,id', [reference.organizationId]);
    const [workGroups] = await connection.query('SELECT id,name,department_id AS departmentId FROM work_groups WHERE org_id=? ORDER BY name,id', [reference.organizationId]);
    return { assignments, dictionaries: { natures, departments, identities, workGroups } };
  });
}
async function candidates(reference, activityId) { return (await candidateDirectory(reference, activityId, false)).assignments; }
module.exports = {list,candidates,candidateDirectory};
