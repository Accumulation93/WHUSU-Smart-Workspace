'use strict';
const pool = require('../../config/db');
const {isDeepStrictEqual}=require('node:util');
const {generateId} = require('../../utils/helpers');
const identity = require('./unifiedIdentity');
const directory = require('./contactDirectory');
const directoryPolicy = require('../services/contactDirectoryPolicy');
const policy = require('../services/calendarPolicy');
const recurrence = require('../services/calendarRecurrence');
const occurrences = require('../services/calendarOccurrences');
const {lockOrganizationDictionaryWrites} = require('../services/dictionaryUsage');
const {CalendarError} = recurrence;
const sources = require('./calendarSources');
const dedup=require('../../utils/requestDeduplication');
const {recordChange}=require('../../utils/operationContext');
const {toIsoUtc}=require('../../utils/dateTime');

function scheduleTime(spec) {
  return {startAt:toIsoUtc(spec.startAt),endAt:toIsoUtc(spec.endAt),allDay:spec.allDay};
}
const parse = value=>typeof value === 'string' ? JSON.parse(value) : value;
const idPattern = /^[A-Za-z0-9_-]{1,64}$/;
const placeholders = values=>values.map(()=>'?').join(',');
function validId(id) { if (typeof id !== 'string' || !idPattern.test(id)) throw new CalendarError('invalidSchedule'); return id; }
function actorSnapshot(actor, catalog) {
  const snapshot={personId:actor.personId,organizationId:actor.organizationId,
    contextId:actor.contextId,role:actor.role,adminGrantId:actor.adminGrantId || ''};
  if (actor.role==='admin') {
    if (actor.unifiedAuthorization===true && actor.adminLevel==='super_admin' && actor.effectiveAssignmentId) {
      return Object.assign(snapshot,{assignmentId:actor.effectiveAssignmentId,personName:actor.name,
        identityName:actor.identityName,adminLevel:actor.adminLevel,systemRole:'super_admin'});
    }
    return Object.assign(snapshot,{assignmentId:'',identityName:actor.identityName || '',adminLevel:actor.adminLevel || ''});
  }
  // 使用本次事务锁定的岗位，不在历史读取时用当前资料补写。
  const person=catalog.people.find(item=>item.personId===actor.personId);
  if (person && !actor.assignmentId) {
    return Object.assign(snapshot,{assignmentId:'',personName:person.name,assignmentStatus:'unassigned'});
  }
  const assignment=person && person.assignments.find(item=>item.id===actor.assignmentId);
  if (!assignment) throw new CalendarError('forbidden');
  return Object.assign(snapshot,{assignmentId:assignment.id,personName:person.name,
    membershipId:assignment.membershipId,assignmentKind:assignment.nature,
    departmentId:assignment.departmentId,identityCategoryId:assignment.identityCategoryId,workGroupId:assignment.workGroupId || '',
    departmentName:assignment.departmentName,identityCategoryName:assignment.identityCategoryName,workGroupName:assignment.workGroupName || ''});
}
async function timezone(connection) {
  const rows=(await connection.query('SELECT timezone FROM system_config WHERE id = ?',['default']))[0];
  return Math.round(Number(rows.length ? rows[0].timezone : 8)*60);
}
function decode(row) {
  return {id:row.id,organizationId:row.org_id,creatorPersonId:row.creator_person_id,creator:parse(row.creator_context_json),
    visibility:row.visibility,sourceKind:row.source_kind,sourceId:row.source_id,spec:parse(row.spec_json),
    targets:parse(row.targets_json),status:row.status,version:row.version};
}
async function rules(connection,orgId,scope) {
  const query=scope ? 'SELECT r.* FROM calendar_rules r WHERE r.org_id=? AND ('+scope.sql+') ORDER BY r.created_at,r.id'
    : 'SELECT * FROM calendar_rules WHERE org_id = ? ORDER BY created_at,id';
  return (await connection.query(query,scope ? [orgId,...scope.params] : [orgId]))[0].map(row=>({
    id:row.id,version:row.version,name:row.name,enabled:Boolean(row.enabled),audience:parse(row.audience_json),targets:parse(row.targets_json),actions:parse(row.actions_json)
  }));
}
async function configuration(actor,authorize,editingRules=false) {
  return pool.withTransaction(async connection=>{
    const permissions=await authorize(connection,editingRules ? 'rules' : 'read',{action:'read',ids:[]});
    const authorization=permissions.ruleAuthorization;
    const stored=editingRules ? await rules(connection,actor.organizationId,authorization && authorization.scope) : [];
    if (editingRules && authorization && !stored.length && !authorization.can('read','') && !authorization.can('create','')) throw new CalendarError('forbidden');
    const canArrange=permissions.eventAuthorization ? permissions.eventAuthorization.can('create',null) : permissions.manage;
    const visibleRules=stored.map(rule=>authorization ? {...rule,canUpdate:authorization.can('update',rule.id),canDelete:authorization.can('delete',rule.id)} : rule);
    const canCreate=editingRules && (!authorization || authorization.can('create',''));
    const ruleCandidates=canCreate || visibleRules.some(rule=>rule.canUpdate);
    const references=editingRules && !ruleCandidates ? new Set(visibleRules.flatMap(directoryPolicy.referenceIds)) : null;
    const data=await directory.catalog(connection,actor.organizationId,false,references);
    const allowed=!editingRules && !canArrange
      ? policy.allowedPeople(await rules(connection,actor.organizationId),'assign',actor,data) : references;
    const people=data.people.filter(person=>!allowed || allowed.has(person.personId)).map(person=>({personId:person.personId,name:person.name,
      assignments:editingRules && !ruleCandidates ? [] : person.assignments.map(a=>({id:a.id,nature:a.nature,assignmentNatureName:a.assignmentNatureName,departmentId:a.departmentId,identityCategoryId:a.identityCategoryId,workGroupId:a.workGroupId,
        departmentName:a.departmentName,identityCategoryName:a.identityCategoryName,workGroupName:a.workGroupName}))}));
    return {people,natures:data.natures,departments:data.departments,identities:data.identities,workGroups:data.workGroups,
      rules:visibleRules,canCreate,
      permissions:{manage:permissions.showManaged===true || permissions.manage,rules:permissions.showRules===true || permissions.rules,
        venueBookings:permissions.venueBookings,venueResources:permissions.venueResources},timezoneOffset:await timezone(connection)};
  });
}
async function saveRule(input,actor,authorize) {
  let rule=policy.normalize(input);
  return pool.withTransaction(async connection=>{
    await authorize(connection,'rules',{action:rule.id ? 'update' : 'create',ids:[rule.id || '']});
    let previousEnabled;
    if (rule.id) {
      const [previous]=await connection.query('SELECT * FROM calendar_rules WHERE id=? AND org_id=?',[rule.id,actor.organizationId]);
      if (!previous.length) throw new CalendarError('conflict');
      if (previous[0].version===rule.version) previousEnabled=Boolean(previous[0].enabled);
      rule=policy.normalize(input,{audience:parse(previous[0].audience_json),targets:parse(previous[0].targets_json)});
    }
    await identity.lockActiveBusinessSubjects(connection,directoryPolicy.referenceIds(rule).map(personId=>({personId,organizationId:actor.organizationId})));
    await lockOrganizationDictionaryWrites(actor.organizationId,connection);
    directoryPolicy.validateReferences(rule,await directory.catalog(connection,actor.organizationId,true));
    const values=[rule.name,JSON.stringify(rule.audience),JSON.stringify(rule.targets),JSON.stringify(rule.actions),rule.enabled ? 1 : 0];
    if (rule.id) {
      const [result]=await connection.query(`UPDATE calendar_rules SET name=?,audience_json=?,targets_json=?,actions_json=?,enabled=?,version=version+1
        WHERE id=? AND org_id=? AND version=?`,values.concat([rule.id,actor.organizationId,rule.version]));
      if (result.affectedRows!==1) throw new CalendarError('conflict');
      recordChange({entity:'calendar_rule',id:rule.id,action:'update',
        before:{version:rule.version,enabled:previousEnabled},after:{version:rule.version+1,enabled:rule.enabled}},connection);
    } else {
      rule.id=generateId();
      await connection.query('INSERT INTO calendar_rules (name,audience_json,targets_json,actions_json,enabled,id,org_id) VALUES (?,?,?,?,?,?,?)',values.concat([rule.id,actor.organizationId]));
      recordChange({entity:'calendar_rule',id:rule.id,action:'create',
        before:{exists:false},after:{version:1,enabled:rule.enabled}},connection);
    }
    return (await rules(connection,actor.organizationId)).find(item=>item.id===rule.id);
  });
}
async function batchRules(input,actor,authorize) {
  if (!input || !['enable','disable','delete'].includes(input.action) || !Array.isArray(input.rules) || !input.rules.length || input.rules.length>500) throw new CalendarError('invalidRule');
  const versions=new Map();
  for (const rule of input.rules) {
    validId(rule.id);
    if (!Number.isSafeInteger(rule.version) || rule.version<1 || versions.has(rule.id)) throw new CalendarError('invalidRule');
    versions.set(rule.id,rule.version);
  }
  return pool.withTransaction(async connection=>{
    await authorize(connection,'rules',{action:input.action==='delete' ? 'delete' : 'update',ids:[...versions.keys()]});
    await lockOrganizationDictionaryWrites(actor.organizationId,connection);
    const rows=(await connection.query(`SELECT id,version,enabled FROM calendar_rules WHERE org_id=? AND id IN (${placeholders(input.rules)}) ORDER BY id FOR UPDATE`,[actor.organizationId,...versions.keys()]))[0];
    if (rows.length!==versions.size || rows.some(row=>row.version!==versions.get(row.id))) throw new CalendarError('conflict');
    if (input.action==='enable') {
      const data=await directory.catalog(connection,actor.organizationId,true);
      (await rules(connection,actor.organizationId)).filter(rule=>versions.has(rule.id)).forEach(rule=>directoryPolicy.validateReferences(rule,data));
    }
    if (input.action==='delete') await connection.query(`DELETE FROM calendar_rules WHERE org_id=? AND id IN (${placeholders(rows)})`,[actor.organizationId,...versions.keys()]);
    else await connection.query(`UPDATE calendar_rules SET enabled=?,version=version+1 WHERE org_id=? AND id IN (${placeholders(rows)})`,[input.action==='enable' ? 1 : 0,actor.organizationId,...versions.keys()]);
    for (const row of rows) recordChange({entity:'calendar_rule',id:row.id,action:input.action,
      before:{version:row.version,enabled:Boolean(row.enabled)},after:input.action==='delete'
        ? {exists:false} : {version:row.version+1,enabled:input.action==='enable'}},connection);
    return {count:rows.length};
  });
}
async function load(connection,id,orgId,lock=false) {
  const row=(await connection.query('SELECT * FROM calendar_events WHERE id=? AND org_id=?'+(lock ? ' FOR UPDATE' : ''),[validId(id),orgId]))[0][0];
  if (!row) throw new CalendarError('unavailable');
  return decode(row);
}
async function related(connection,events,orgId) {
  if (!events.length) return {changes:new Map(),exits:new Map()};
  const ids=events.map(event=>event.id), args=[orgId,...ids];
  const changes=new Map(), exits=new Map();
  for (const row of (await connection.query(`SELECT * FROM calendar_exceptions WHERE org_id=? AND event_id IN (${placeholders(ids)}) ORDER BY version`,args))[0]) {
    const list=changes.get(row.event_id)||[];
    list.push({scope:row.scope,action:row.action,occurrenceDate:row.occurrence_date,version:row.version,spec:parse(row.spec_json)}); changes.set(row.event_id,list);
  }
  for (const row of (await connection.query(`SELECT * FROM calendar_exits WHERE org_id=? AND event_id IN (${placeholders(ids)})`,args))[0]) {
    const list=exits.get(row.event_id)||[];
    list.push({scope:row.scope,personId:row.person_id,occurrenceDate:row.occurrence_date}); exits.set(row.event_id,list);
  }
  return {changes,exits};
}
// 只收集本次读取涉及的私人日程创建人，目录中的姓名与任职优先。
async function loadPrivateOwners(connection, events, catalog) {
  const missing = new Set();
  for (const event of events) {
    if (event.visibility === 'private') missing.add(event.creatorPersonId);
  }
  const owners = new Map();
  if (!missing.size) return owners;
  for (const person of catalog.people) {
    const id = person.personId;
    if (missing.delete(id)) owners.set(id, person);
    if (!missing.size) return owners;
  }
  const ids = [...missing];
  const [rows] = await connection.query(`SELECT id AS personId,name FROM persons WHERE id IN (${placeholders(ids)})`, ids);
  for (const row of rows) {
    if (missing.has(row.personId)) owners.set(row.personId, { ...row, assignments: [] });
  }
  return owners;
}
// 同一日程的各场次共用人员索引，具体退出范围仍逐场按原规则判断。
function exitLookup(exits) {
  if (!exits || !exits.length) return null;
  const byPerson = new Map();
  for (const exit of exits) {
    const rows = byPerson.get(exit.personId);
    if (rows) rows.push(exit);
    else byPerson.set(exit.personId, [exit]);
  }
  return (personId, date) => {
    const rows = byPerson.get(personId);
    return !!rows && policy.hasExited(rows, personId, date);
  };
}
function members(event,catalog,exits,date,privateOwners) {
  if (event.visibility==='private') {
    const owner = privateOwners ? privateOwners.get(event.creatorPersonId)
      : catalog.people.find(person => person.personId === event.creatorPersonId)
        || (catalog.privateOwners || []).find(person => person.personId === event.creatorPersonId);
    return [{personId:event.creatorPersonId,name:owner ? owner.name : '',assignments:owner ? owner.assignments : []}];
  }
  let selected;
  try { selected=policy.selectedAssignments(event.targets,event.creator,catalog,{dynamic:true}); }
  catch (error) { if (error instanceof CalendarError) return []; throw error; }
  const people=new Map();
  const hasExited = exitLookup(exits);
  for (const item of selected) {
    if (hasExited && hasExited(item.person.personId,date)) continue;
    const person=people.get(item.person.personId)||{personId:item.person.personId,name:item.person.name,assignments:[]};
    if (item.assignment && !person.assignments.some(a=>a.id===item.assignment.id)) person.assignments.push(item.assignment);
    people.set(person.personId,person);
  }
  return [...people.values()];
}
function publicMembers(people, orgId) {
  const { personReference } = require('../services/personReference');
  return people.map(person=>({name:person.name,personReference:personReference(orgId,person.personId),positions:person.assignments.map(a=>({department:a.departmentName,identityCategory:a.identityCategoryName,workGroup:a.workGroupName || ''}))}));
}
async function canModify(event,actor,action,data,stored,permissions) {
  let related=false;
  if (event.visibility==='private') related=event.creatorPersonId===actor.personId;
  else if (permissions.manage) related=true;
  else if (event.creatorPersonId===actor.personId) {
    try {
      policy.assertSelection(policy.selectedPeople(event.targets,event.creator,data,{dynamic:true}),policy.allowedPeople(stored,action,actor,data));
      related=true;
    } catch (error) { if (!(error instanceof CalendarError)) throw error; }
  }
  return permissions.eventAuthorization ? permissions.eventAuthorization.can(action,event,related) : related;
}
// 会话复核本来就会锁住组织。先取该锁，再查账号和目录，避免并发保存时各持有一人的锁等对方。
async function lockEventOrganization(connection,organizationId) {
  const [rows]=await connection.query('SELECT id FROM organizations WHERE id=? FOR UPDATE',[organizationId]);
  if (!rows.length) throw new CalendarError('forbidden');
}
async function save(input,actor,authorize) {
  if (!input || !['private','organization'].includes(input.visibility) || (input.sourceKind && input.sourceKind!=='manual')) throw new CalendarError('invalidSchedule');
  return pool.withTransaction(async connection=>{
    const permissions=await authorize(connection,'read');
    await identity.lockActiveBusinessSubjects(connection,[{personId:actor.personId,organizationId:actor.organizationId,assignmentId:actor.assignmentId,requireMembership:actor.role!=='admin'}]);
    await lockOrganizationDictionaryWrites(actor.organizationId,connection);
    const personal=input.visibility==='private';
    const data=await directory.catalog(connection,actor.organizationId,true,null,personal ? actor.personId : null);
    const stored=personal ? [] : await rules(connection,actor.organizationId);
    const event=input.id ? await load(connection,input.id,actor.organizationId,true) : null;
    if (event && (event.status!=='active' || event.version!==input.version)) throw new CalendarError('conflict');
    if (event && event.sourceKind!=='manual') throw new CalendarError('sourceReadOnly');
    if (event && !(await canModify(event,actor,'update',data,stored,permissions))) throw new CalendarError('forbidden');
    if (!event && permissions.eventAuthorization && !permissions.eventAuthorization.can('create',null,true)) throw new CalendarError('forbidden');
    const scope=input.scope || 'series';
    // 只移动一次或后续日程时，重复条件仍作用于原系列，不能拿移动后的日期当系列起点。
    const seriesStart=event && (scope==='instance' || scope==='following') ? event.spec.startDate : input.startDate;
    const spec=occurrences.normalizeSpec(input,await timezone(connection),seriesStart);
    const targets=input.visibility==='private' ? [{type:'self'}] : directoryPolicy.normalizeClauses(input.targets,true);
    const selected=input.visibility==='private' ? [event ? event.creatorPersonId : actor.personId] : policy.selectedPeople(targets,event ? event.creator : actor,data);
    const canArrange=permissions.eventAuthorization ? permissions.eventAuthorization.can(event ? 'update' : 'create',event) : permissions.manage;
    if (!canArrange && (!event || !isDeepStrictEqual(targets,event.targets))) policy.assertSelection(selected,policy.allowedPeople(stored,'assign',actor,data));
    await identity.lockActiveBusinessSubjects(connection,selected.filter(personId=>personId!==actor.personId).map(personId=>({personId,organizationId:actor.organizationId})));
    if (!input.id) {
      const clientRequestId=dedup.normalizeClientRequestId(input.clientRequestId);
      const id=clientRequestId?dedup.stableResourceId('calendar-create',[actor.organizationId,actor.personId,clientRequestId]):generateId();
      const request={orgId:actor.organizationId,actorKey:actor.personId,operationType:'calendar-create',clientRequestId,resourceId:dedup.stableResourceId('calendar-payload',[JSON.stringify({spec,targets,visibility:input.visibility})])};
      const claim=await dedup.claim(connection,request);
      if(!claim.claimed){if(claim.response)return claim.response;throw new CalendarError('conflict');}
      await connection.query(`INSERT INTO calendar_events (id,org_id,creator_person_id,creator_context_json,visibility,spec_json,targets_json)
        VALUES (?,?,?,?,?,?,?)`,[id,actor.organizationId,actor.personId,JSON.stringify(actorSnapshot(actor,data)),input.visibility,JSON.stringify(spec),JSON.stringify(targets)]);
      const response={id,version:1};
      await dedup.complete(connection,Object.assign({},request,claim),response);
      recordChange({entity:'calendar_event',id,action:'create',before:{exists:false},
        after:{version:1,status:'active',scope:'series',...scheduleTime(spec),participantCount:selected.length}},connection);
      return response;
    }
    if (event.visibility!==input.visibility) throw new CalendarError('invalidSchedule');
    if (!['series','instance','following'].includes(scope)) throw new CalendarError('invalidSchedule');
    if (scope==='series') {
      await connection.query('UPDATE calendar_events SET spec_json=?,targets_json=?,version=version+1 WHERE id=? AND org_id=?',
        [JSON.stringify(spec),JSON.stringify(targets),event.id,actor.organizationId]);
      // 整个系列编辑保留已退出成员，旧的局部时间覆盖由新系列配置取代。
      await connection.query("DELETE FROM calendar_exceptions WHERE event_id=? AND org_id=? AND action='update'",[event.id,actor.organizationId]);
    } else {
      occurrences.assertOccurrence(event.spec,input.occurrenceDate);
      if (!isDeepStrictEqual(spec.recurrence,event.spec.recurrence) || !isDeepStrictEqual(targets,event.targets)) throw new CalendarError('changeRecurrenceSeries');
      const base=recurrence.dateParts(input.occurrenceDate).time+event.spec.startMinute*60000-event.spec.timezoneOffset*60000;
      if (Math.abs(spec.startAt-base)>366*86400000) throw new CalendarError('invalidSchedule');
      await connection.query('INSERT INTO calendar_exceptions (id,org_id,event_id,occurrence_date,scope,action,spec_json,version) VALUES (?,?,?,?,?,?,?,?)',
        [generateId(),actor.organizationId,event.id,input.occurrenceDate,scope,'update',JSON.stringify(spec),event.version+1]);
      await connection.query('UPDATE calendar_events SET version=version+1 WHERE id=? AND org_id=?',[event.id,actor.organizationId]);
    }
    // 单次或后续安排可能已有例外时间，系列起点不能冒充原本次时间。
    recordChange({entity:'calendar_event',id:event.id,action:'update',
      before:{version:event.version,scope,...(scope==='series'?scheduleTime(event.spec):{})},
      after:{version:event.version+1,scope,...scheduleTime(spec)}},connection);
    return {id:event.id,version:event.version+1};
  });
}
async function listForActor(connection,actor,input,permissions={}) {
  const window=recurrence.normalizeWindow(input.from,input.to);
  const rows=(await connection.query(`SELECT * FROM calendar_events WHERE org_id=? AND status='active'
    AND (visibility='organization' OR creator_person_id=?) ORDER BY created_at,id`,[actor.organizationId,actor.personId]))[0];
  if (!rows.length) return [];
  const events=rows.map(decode), data=await directory.catalog(connection,actor.organizationId);
  const privateOwners = await loadPrivateOwners(connection, events, data);
  const stored=await rules(connection,actor.organizationId), linked=await related(connection,events,actor.organizationId);
  const offset=await timezone(connection), external=await sources.read(connection,events,actor.organizationId,offset,input.from,input.to);
  const historyRows=(await connection.query(`SELECT event_id,occurrence_date,spec_json,participants_json
    FROM calendar_occurrence_records WHERE org_id=? AND event_id IN (?)
    AND ((starts_at<? AND ends_at>?) OR (event_id=? AND occurrence_date=?))`,
    [actor.organizationId,events.map(event=>event.id),new Date(window.end),new Date(window.start),input.detailId||'',input.occurrenceDate||'1000-01-01']))[0];
  const history=new Map();
  for(const row of historyRows){const group=history.get(row.event_id)||new Map();group.set(row.occurrence_date,{spec:parse(row.spec_json),participants:parse(row.participants_json)});history.set(row.event_id,group);}
  const result=[];
  for (const event of events) {
    if (event.status!=='active') continue;
    const direct=input.detailId===event.id && input.occurrenceDate;
    const instances=event.sourceKind==='manual' ? occurrences.expand(event.spec,linked.changes.get(event.id)||[],input.from,input.to)
      : (external.get(event.sourceKind+':'+event.sourceId)||[]).map(item=>Object.assign({},event.spec,item));
    if(direct && event.sourceKind==='manual' && !instances.some(item=>item.occurrenceDate===input.occurrenceDate)) {
      const item=occurrences.resolve(event.spec,linked.changes.get(event.id)||[],input.occurrenceDate);
      if(item)instances.push(item);
    }
    const recorded=event.sourceKind==='manual'||instances.length ? (history.get(event.id)||new Map()) : new Map();
    for(const [date,record] of recorded){
      if((linked.changes.get(event.id)||[]).some(change=>change.action==='cancel'&&occurrences.applies(change,date)))continue;
      const index=instances.findIndex(item=>item.occurrenceDate===date);if(index>=0)instances[index]=record.spec;else instances.push(record.spec);
    }
    // 先合并跨窗口详情和已存场次。没有场次时，无需为这条日程展开组织目录。
    if (!instances.length) continue;
    let baseParticipants;
    const hasExited = exitLookup(linked.exits.get(event.id));
    const canUpdate=await canModify(event,actor,'update',data,stored,permissions);
    const canCancel=await canModify(event,actor,'cancel',data,stored,permissions);
    for (const item of instances) {
      if (!direct && (Date.parse(item.startAt)>=window.end || Date.parse(item.endAt)<=window.start)) continue;
      // 已结束且没有当时名单的组织活动不能按现岗位补造历史访问权。
      if(event.visibility==='organization'&&Date.parse(item.endAt)<Date.now()&&!recorded.has(item.occurrenceDate))continue;
      const snapshot = recorded.get(item.occurrenceDate);
      if (!snapshot && !baseParticipants) baseParticipants = members(event, data, [], null, privateOwners);
      const roster = snapshot ? snapshot.participants : baseParticipants;
      const participants = hasExited
        ? roster.filter(person => !hasExited(person.personId, item.occurrenceDate))
        : roster;
      const attending=participants.some(person=>person.personId===actor.personId);
      if(event.sourceKind!=='manual' && permissions.sourceAuthorization){
        const decision=permissions.sourceAuthorization(event.sourceKind,'read',event.sourceId,attending);
        if(!decision.allowed && decision.reason!=='not_granted')continue;
      }
      const managed=event.visibility==='organization' && (canUpdate || canCancel);
      const canRead=permissions.eventAuthorization ? permissions.eventAuthorization.can('read',event,attending) : attending || managed;
      if (!canRead || (!attending && input.managed!==true)) continue;
      const card={id:event.id,occurrenceDate:item.occurrenceDate,version:event.version,title:item.title,startAt:item.startAt,endAt:item.endAt,
        allDay:item.allDay,location:item.location,sourceKind:event.sourceKind,visibility:event.visibility,timezoneOffset:event.spec.timezoneOffset,
        participantCount:participants.length,attending,canUpdate:canUpdate && event.sourceKind==='manual',canCancel:canCancel && event.sourceKind==='manual'};
      if(item.startAtReviewStatus)card.startAtReviewStatus=item.startAtReviewStatus;
      if(item.endAtReviewStatus)card.endAtReviewStatus=item.endAtReviewStatus;
      if (input.export===true) Object.assign(card,{description:item.description,reminders:item.reminders || []});
      if (input.detailId===event.id && input.occurrenceDate===item.occurrenceDate) Object.assign(card,{description:item.description,participants:publicMembers(participants,actor.organizationId),
        form:occurrences.form(Object.assign({},item,{startAt:Date.parse(item.startAt),endAt:Date.parse(item.endAt)})),
        seriesForm:canUpdate && event.sourceKind==='manual' ? occurrences.form(event.spec) : null,
        targets:canUpdate && event.sourceKind==='manual' ? event.targets : [],reminders:item.reminders || []});
      result.push(card);
    }
  }
  return result.sort((a,b)=>a.startAt.localeCompare(b.startAt)||a.id.localeCompare(b.id));
}
async function list(input,actor,authorize) {
  return pool.withTransaction(async connection=>({items:await listForActor(connection,actor,input,await authorize(connection,'read'))}));
}
async function mutate(input,actor,authorize) {
  if (!input || !['leave','cancel'].includes(input.action) || !['instance','following','series'].includes(input.scope)) throw new CalendarError('invalidSchedule');
  recurrence.dateParts(input.occurrenceDate);
  return pool.withTransaction(async connection=>{
    const permissions=await authorize(connection,'read');
    const event=await load(connection,input.id,actor.organizationId,true);
    if (event.version!==input.version || event.status!=='active') throw new CalendarError('conflict');
    const start=recurrence.dateParts(input.occurrenceDate).time-86400000;
    const items=await listForActor(connection,actor,{from:new Date(start).toISOString(),to:new Date(start+3*86400000).toISOString(),managed:true,detailId:event.id,occurrenceDate:input.occurrenceDate},permissions);
    const item=items.find(value=>value.id===event.id && value.occurrenceDate===input.occurrenceDate);
    if (!item) throw new CalendarError('unavailable');
    if (input.action==='leave') {
      if (!item.attending || event.visibility==='private') throw new CalendarError('forbidden');
      await connection.query(`INSERT INTO calendar_exits (id,org_id,event_id,person_id,occurrence_date,scope) VALUES (?,?,?,?,?,?)
        ON DUPLICATE KEY UPDATE scope=VALUES(scope)`,[generateId(),actor.organizationId,event.id,actor.personId,input.occurrenceDate,input.scope]);
    } else {
      if (!item.canCancel) throw new CalendarError(event.sourceKind==='manual' ? 'forbidden' : 'sourceReadOnly');
      if (input.scope==='series') await connection.query("UPDATE calendar_events SET status='cancelled' WHERE id=? AND org_id=?",[event.id,actor.organizationId]);
      else await connection.query('INSERT INTO calendar_exceptions (id,org_id,event_id,occurrence_date,scope,action,version) VALUES (?,?,?,?,?,?,?)',
        [generateId(),actor.organizationId,event.id,input.occurrenceDate,input.scope,'cancel',event.version+1]);
    }
    await connection.query('UPDATE calendar_events SET version=version+1 WHERE id=? AND org_id=?',[event.id,actor.organizationId]);
    const flag=input.action==='leave'?'attending':'active';
    recordChange({entity:'calendar_event',id:event.id,action:input.action,
      before:{version:event.version,scope:input.scope,[flag]:true,startAt:item.startAt,endAt:item.endAt},
      after:{version:event.version+1,scope:input.scope,[flag]:false}},connection);
    return {id:event.id,version:event.version+1};
  });
}
async function prepareParticipants(connection,input,actor,authorize) {
  validId(input.sourceId);
  const targets=Array.isArray(input.targets)&&input.targets.length===0 ? [] : directoryPolicy.normalizeClauses(input.targets,true);
    const permissions=await authorize(connection,'read');
    await identity.lockActiveBusinessSubjects(connection,[{personId:actor.personId,organizationId:actor.organizationId,assignmentId:actor.assignmentId,requireMembership:actor.role!=='admin'}]);
    await lockOrganizationDictionaryWrites(actor.organizationId,connection);
    const data=await directory.catalog(connection,actor.organizationId,true);
  return {targets,permissions,data};
}
async function savePreparedParticipants(connection,input,actor,prepared) {
    const {targets,permissions,data}=prepared;
    await sources.assertEditable(connection,input.sourceKind,input.sourceId,actor,permissions);
    const existing=(await connection.query('SELECT * FROM calendar_events WHERE org_id=? AND source_kind=? AND source_id=? FOR UPDATE',[actor.organizationId,input.sourceKind,input.sourceId]))[0][0];
    if(!existing && input.version!==undefined && input.version!==0)throw new CalendarError('conflict');
    if(permissions.eventAuthorization && !permissions.eventAuthorization.can(existing?'update':'create',existing?decode(existing):null,true))throw new CalendarError('forbidden');
    const selected=targets.length ? policy.selectedPeople(targets,existing ? parse(existing.creator_context_json) : actor,data) : [];
    await identity.lockActiveBusinessSubjects(connection,selected.map(personId=>({personId,organizationId:actor.organizationId})));
    // 场地来源由原业务授权安排参会者，日程不能反向批准或修改场地占用。
    if (existing) {
      if (existing.version!==input.version) throw new CalendarError('conflict');
      await connection.query('UPDATE calendar_events SET targets_json=?,version=version+1 WHERE id=? AND org_id=?',[JSON.stringify(targets),existing.id,actor.organizationId]);
      recordChange({entity:'calendar_event',id:existing.id,action:'participants',
        before:{version:existing.version},after:{version:existing.version+1,targetCount:targets.length,participantCount:selected.length}},connection);
      return {id:existing.id,version:existing.version+1};
    }
    const id=generateId(),spec={timezoneOffset:await timezone(connection),reminders:[15]};
    await connection.query(`INSERT INTO calendar_events (id,org_id,creator_person_id,creator_context_json,visibility,source_kind,source_id,spec_json,targets_json)
      VALUES (?,?,?,?,?,?,?,?,?)`,[id,actor.organizationId,actor.personId,JSON.stringify(actorSnapshot(actor,data)),'organization',input.sourceKind,input.sourceId,JSON.stringify(spec),JSON.stringify(targets)]);
    recordChange({entity:'calendar_event',id,action:'participants',
      before:{exists:false},after:{version:1,targetCount:targets.length,participantCount:selected.length}},connection);
    return {id,version:1};
}
async function saveParticipants(input,actor,authorize) {
  return pool.withTransaction(async connection=>{
    const prepared=await prepareParticipants(connection,input,actor,authorize);
    return savePreparedParticipants(connection,input,actor,prepared);
  });
}
function participantMetadata(catalog) {
  return {people:catalog.people.map(person=>({personId:person.personId,name:person.name,
    assignments:person.assignments.map(a=>({id:a.id,nature:a.nature,assignmentNatureName:a.assignmentNatureName,departmentId:a.departmentId,identityCategoryId:a.identityCategoryId,
      workGroupId:a.workGroupId,departmentName:a.departmentName,identityCategoryName:a.identityCategoryName,workGroupName:a.workGroupName}))})),
    natures:catalog.natures,departments:catalog.departments,identities:catalog.identities,workGroups:catalog.workGroups};
}
async function getParticipants(input,actor,authorize) {
  validId(input.sourceId);
  return pool.withTransaction(async connection=>{
    const permissions=await authorize(connection,'read');
    let canEdit=true;
    try { await sources.assertEditable(connection,input.sourceKind,input.sourceId,actor,permissions); }
    catch(error) { if(error instanceof CalendarError)canEdit=false;else throw error; }
    const row=(await connection.query('SELECT * FROM calendar_events WHERE org_id=? AND source_kind=? AND source_id=?',[actor.organizationId,input.sourceKind,input.sourceId]))[0][0];
    const access=await sources.participantReadAccess(connection,input.sourceKind,input.sourceId,actor,permissions);
    if(access.blocked&&!row)throw new CalendarError('forbidden');
    if(row && permissions.eventAuthorization && !permissions.eventAuthorization.can('update',decode(row),canEdit))canEdit=false;
    const canRead=canEdit||access.canRead;
    if (!row && !canRead && !access.emptyVisible) throw new CalendarError('forbidden');
    if (!row && (!canEdit || input.edit!==true)) return {id:null,version:0,canEdit,targets:[],participants:[]};
    const catalog=await directory.catalog(connection,actor.organizationId);
    const offset=await timezone(connection);
    const metadata=canEdit && input.edit===true ? Object.assign(participantMetadata(catalog),{timezoneOffset:offset}) : {};
    if (!row) return Object.assign(metadata,{id:null,version:0,canEdit,targets:[{type:'self'}],participants:[]});
    const event=decode(row), linked=await related(connection,[event],actor.organizationId);
    const sourceDate=await sources.occurrenceDate(connection,input.sourceKind,input.sourceId,actor.organizationId,offset);
    const date=input.sourceKind==='venue_booking'?sourceDate:(input.occurrenceDate||sourceDate);
    recurrence.dateParts(date);
    if(!canRead){
      const start=recurrence.dateParts(date).time-offset*60000;
      const visible=await sources.read(connection,[event],actor.organizationId,offset,new Date(start).toISOString(),new Date(start+86400000).toISOString());
      if(!(visible.get(event.sourceKind+':'+event.sourceId)||[]).some(item=>item.occurrenceDate===date))throw new CalendarError('unavailable');
    }
    const participants=members(event,catalog,linked.exits.get(event.id)||[],date);
    if(access.blocked && (!participants.some(person=>person.personId===actor.personId)
      || !permissions.sourceAuthorization(input.sourceKind,'read',input.sourceId,true).allowed)) throw new CalendarError('forbidden');
    if(!canRead&&!participants.some(person=>person.personId===actor.personId))throw new CalendarError('forbidden');
    if(permissions.eventAuthorization && !permissions.eventAuthorization.can('read',event,true))throw new CalendarError('forbidden');
    return Object.assign(metadata,{id:event.id,version:event.version,canEdit,targets:canEdit?event.targets:[],participants:publicMembers(participants,actor.organizationId)});
  });
}
module.exports={lockEventOrganization,configuration,saveRule,batchRules,save,list,mutate,saveParticipants,prepareParticipants,savePreparedParticipants,participantMetadata,getParticipants,listForActor,load,related,loadPrivateOwners,members,publicMembers,canModify,rules,decode,timezone,validId,actorSnapshot};
