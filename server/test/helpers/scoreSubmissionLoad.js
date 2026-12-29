'use strict';

// 仅用于本机隔离 MySQL。通过真实路由保存、回读，注入模拟登录身份，不计入公网及登录耗时。
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const mysql = require('mysql2/promise');
const { performance } = require('node:perf_hooks');
const requestWork = require('../../src/utils/requestWork');
const samples = [];
const org = 'load-org';
const activityId = 'activity';
const count = 773;
const range = n => Array.from({ length: n }, (_, i) => i);
const limits = (process.argv[2] || '1,10,20,50').split(',').map(Number);
assert(limits.every(n => Number.isInteger(n) && n > 0 && n <= 200));
if (process.argv[3] === 'single') process.env.DB_POOL_LIMIT = '1';
const width = 19;
const department = i => 'd' + (Math.floor(i / width) % 40);

async function seed(db) {
  const execute = file => db.query(fs.readFileSync(path.join(__dirname, '../../db', file), 'utf8'));
  await execute('init.sql');
  await db.query('CREATE TABLE cache_domain_versions (org_id VARCHAR(64), domain VARCHAR(32), version BIGINT UNSIGNED NOT NULL, PRIMARY KEY (org_id, domain))');
  for (const file of ['20261031160000_unified_authorization', '20261111100000_identity_nature_links',
    '20261111101000_business_rule_natures', '20261111102000_scoring_rule_natures', '20261202220000_scoring_activity_objects',
    '20261202221000_scoring_object_rules', '20261202222000_scoring_object_publications', '20261225204000_scoring_participant_conditions',
    '20261121200000_scoring_publication_materializations', '20261110190000_assignment_nature_description',
    '20261111010000_assignment_nature_initialization', '20261224150000_scoring_objective_items',
    '20261229205000_scoring_incremental_results', '20261230200000_score_target_lookup',
    '20261230200100_score_projection_parts']) await execute('deploy/' + file + '.sql');
  const migration = fs.readFileSync(path.join(__dirname, '../../db/deploy/20260907120000_performance_cache_versions.sql'), 'utf8');
  const triggers = migration.split('$').map(v => v.trim()).filter(v => /^CREATE TRIGGER cv_score_(records|answers)_/.test(v));
  assert.equal(triggers.length, 6);
  for (const trigger of triggers) await db.query(trigger);
  await db.query('ALTER TABLE score_records ADD INDEX idx_sr_task_assignment (org_id, activity_id, scorer_assignment_id, target_assignment_id)');
  const insert = (table, values) => db.query('INSERT INTO ' + table + ' VALUES ?', [values]);
  const many = (table, map) => insert(table, range(count).map(map));
  await insert('organizations(id,name)', [[org, org]]);
  await insert('assignment_natures(id,org_id,name)', [['staff', org, 'staff']]);
  await insert('identities(id,name,org_id)', [['role','role',org]]);
  await insert('identity_nature_links(org_id,identity_id,nature_id)', [[org, 'role', 'staff']]);
  await insert('departments(id,name,org_id)', range(40).map(i => ['d'+i, 'd'+i, org]));
  await insert('work_groups(id,name,department_id,org_id)', [['group','group','d0',org]]);
  await many('persons(id,name,student_id,normalized_student_id)', i => ['p'+i, 'sample'+i, 's'+i, 's'+i]);
  await many('accounts(id,person_id)', i => ['a'+i,'p'+i]);
  await many('hr_info(id,name,student_id,org_id)', i => ['h'+i, 'sample'+i, 's'+i, org]);
  await many('organization_memberships(id,person_id,org_id,legacy_hr_id)', i => ['m'+i, 'p'+i, org,'h'+i]);
  await many('membership_assignments(id,membership_id,org_id,assignment_kind,department_id,identity_id)',
    i => ['job'+i, 'm'+i, org, 'staff', department(i), 'role']);
  await db.query("UPDATE membership_assignments SET work_group_id='group' WHERE org_id=? AND id IN ('job0','job1','job2','job3')", [org]);
  await many('auth_sessions(id,account_id,openid_hash,context_id,context_type,context_subject_id,organization_id,role,token_version,expires_at)',
    i => ['sid'+i, 'a'+i, '', 'c'+i, 'assignment', 'job'+i, org,'user',1,'2099-12-31']);
  await insert('score_activities(id,name,org_id,is_current,start_date,end_date)', [[activityId,'load',org,1,'2020-01-01','2099-12-31']]);
  await insert('score_activity_unknown_ratio_policies(id,policy_key,activity_id,scope_type,max_percent,org_id)',
    [['pol','pol',activityId,'scorer_activity_total',15,org]]);
  await insert('score_question_templates(id,name,org_id)', [['template','template',org]]);
  await insert('score_questions(id,template_id,question,min_value,max_value,step_value,allow_unknown,sort_order)',
    range(10).map(i => ['q'+i,'template','Q'+i,0,10,1,1,i+1]));
  await insert('rate_target_rules(id,activity_id,scorer_department_id,scorer_identity_id,allow_self_assessment,org_id)',
    range(40).map(i => ['r'+i, activityId,'d'+i,'role',0,org]));
  await insert('rate_rule_clauses(id,rule_id,scope_type,target_identity_id,org_id)',
    range(40).map(i => ['cl'+i,'r'+i,'same_department_identity','role',org]));
  await insert('clause_template_configs(id,clause_id,template_id,org_id)',
    range(40).map(i => ['cc'+i,'cl'+i,'template',org]));
}

function appFor(orgStorage) {
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => {
    const n = Number(req.headers['x-load-index']);
    req.authAccount = { id: 'a'+n, personId:'p'+n };
    req.authSession = { id:'sid'+n };
    req.authContext = { role:'user', personId:'p'+n, organizationId:org,
      contextId:'c'+n, assignmentId:'job'+n, membershipId:'m'+n, legacyHrId:'h'+n };
    req.logger = { error: (...args) => console.error('request error', args[0]?.code || args[0]?.message || 'error') };
    requestWork.run(() => {
      const state = requestWork.getState();
      if (req.path === '/submitScoreRecord') samples.push(state);
      orgStorage.run(org, next);
    });
  });
  app.use(require('../../src/middleware/adminPermission').adminPermissionMiddleware);
  app.use(require('../../src/modules/scoring/routes/scoring'));
  return app;
}

function createPost(port) {
  return async function post(i, route, body, expected = 'success') {
    const res = await fetch('http://127.0.0.1:'+port+'/'+route, { method:'POST',
      headers: { 'Content-Type':'application/json', 'X-Load-Index':String(i) },
      body:JSON.stringify({ activityId,...body }), signal:AbortSignal.timeout(25000) });
    const data = await res.json();
    assert.ok([].concat(expected).includes(data.status), JSON.stringify([route,res.status,data.status,data.message]));
    return data;
  };
}

async function exercise(post, pool) {
  // 连续轮次保留此前答卷，每轮改评同一范围的下一位，累积验证活动级比例。
  const rounds = process.argv[3] === 'rounds';
  const mixed = process.argv[3] === 'mixed';
  if (rounds) assert(limits.length < width);
  let offset = 1;
  const target = i => 'job'+(i - i%width + (i+offset)%width);
  const forms = new Map();
  for (const i of range(Math.max(...limits))) {
    const form = await post(i, 'getScoreFormData', { targetId:target(i) });
    forms.set(i, form.rule.templateConfigSignature);
  }
  let seq = 0;
  for (const size of limits) {
    seq++;
    if (rounds) offset = seq;
    samples.length = 0;
    const start = performance.now();
    const submissions = range(size).map(async i => {
      const saved = await post(i, 'submitScoreRecord', { targetId:target(i), templateConfigSignature:forms.get(i),
        clientRequestId:'load-'+seq+'-'+i, answers:range(10).map(j => j === 0 && i%5 === 0
          ? { questionIndex:1, unknown:true } : { questionIndex:j+1,score:(i+j)%11 }) });
      return { id:saved.recordId, ms: Math.round(performance.now()-start) };
    });
    const readers = mixed ? range(Math.ceil(size/10)).map(async j => {
      const i = j + 300;
      const form = await post(i, 'getScoreFormData', { targetId:target(i) });
      assert(form.rule.templateConfigSignature);
      return Math.round(performance.now()-start);
    }) : [];
    const [results, readTimes] = await Promise.all([Promise.all(submissions), Promise.all(readers)]);
    const elapsed = Math.max(...results.map(v => v.ms));
    const batchIds = results.map(result => result.id);
    const [rows] = await pool.query('SELECT r.id,r.scorer_assignment_id scorer,r.target_assignment_id target,a.question_index q,a.score,a.is_unknown u FROM score_records r JOIN score_answers a ON r.id=a.record_id AND r.org_id=a.org_id WHERE r.org_id=? AND r.activity_id=? AND r.id IN (?)',[org,activityId,batchIds]);
    assert.equal(rows.length, size*10);
    assert.equal(new Set(rows.map(row => row.id + ':' + row.q)).size, rows.length);
    assert.equal(new Set(results.map(row => row.id)).size, size);
    const [snapshots] = await pool.query('SELECT scorer_assignment_id, calculation_context_snapshot snapshot FROM score_records WHERE org_id=? AND activity_id=? AND id IN (?)', [org, activityId,batchIds]);
    assert.equal(snapshots.length, size);
    for (const row of snapshots) {
      const i = Number(row.scorer_assignment_id.slice(3));
      const expected = range(count).filter(j => j !== i && department(j) === department(i)).map(j => 'job'+j);
      assert.deepEqual(row.snapshot.clause.requiredTargets.map(item => item.assignmentId).sort(), expected.sort());
    }
    for (const row of rows) {
      const i=Number(row.scorer.slice(3));
      assert.equal(row.id, results[i].id);
      assert.equal(row.target, target(i));
      const unknown = row.q === 1 && i%5 === 0;
      assert.equal(Boolean(row.u), unknown);
      assert.equal(Number(row.score), unknown ? 0 : (i+row.q-1)%11);
    }
    const times = results.map(r=>r.ms).sort((a,b)=>a-b);
    const at = p => times[Math.ceil(p*size)-1];
    console.log(JSON.stringify({size,elapsed,p50:at(.5),p95:at(.95),throughput:+(1000*size/elapsed).toFixed(1),answers:rows.length,
      ...(mixed ? { reads:readTimes.length, slowestReadMs:Math.max(...readTimes) } : {}),
      sqlPerRequest: +(samples.reduce((n,v) => n+v.sqlCount,0)/size).toFixed(1),
      rowsPerRequest: +(samples.reduce((n,v) => n+v.rows,0)/size).toFixed(1)}));
    const [[{n}]] = await pool.query('SELECT COUNT(*) n FROM score_records WHERE org_id=? AND activity_id=?', [org,activityId]);
    assert.equal(n,rounds ? limits.slice(0,seq).reduce((a,b) => a+b) : size);
    if (rounds && seq < limits.length) continue;
    await pool.query('DELETE FROM score_answers WHERE org_id=?',[org]);
    await pool.query('DELETE FROM score_records WHERE org_id=?',[org]);
  }

  // 重复发送同一份答卷，覆盖、非法末题、写入中断和失败后重试都要回读。
  offset = 1;
  const submit = (payload, expected) => post(0, 'submitScoreRecord', payload, expected);
  const input = { targetId:target(0), templateConfigSignature:forms.get(0), clientRequestId:'repeat',
    answers:range(10).map(i => ({ questionIndex:i+1, score:i })) };
  const ids = await Promise.all(range(8).map(() => submit(input)));
  assert.equal(new Set(ids.map(item => item.recordId)).size,1);
  async function verify(revision, offset) {
    const [rows] = await pool.query(
      'SELECT r.id,r.revision_number,a.score FROM score_records r JOIN score_answers a ON r.id=a.record_id AND r.org_id=a.org_id WHERE r.org_id=? ORDER BY a.question_index', [org]);
    assert.equal(rows.length,10);
    rows.forEach((row,i) => {
      assert.equal(row.id,ids[0].recordId);
      assert.equal(row.revision_number,revision);
      assert.equal(Number(row.score),i+offset);
    });
  }
  await verify(1,0);
  await submit({...input,targetId:'job0', clientRequestId:'self'},'target_not_allowed');
  await submit({...input,clientRequestId:'invalid',answers:input.answers.map((a,i) => i===9 ? {...a,score:11} : a)},'invalid_score');
  await verify(1,0);
  const update = { ...input, existingRecordId:ids[0].recordId, existingRecordRevision:1, clientRequestId:'edit',
    answers:input.answers.map(a => ({...a,score:a.score+1})) };
  await pool.query("CREATE TRIGGER reject_last BEFORE INSERT ON score_answers FOR EACH ROW BEGIN IF NEW.question_index=10 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='fixture'; END IF; END");
  await submit(update,'error');
  await verify(1,0);
  await pool.query('DROP TRIGGER reject_last');
  await Promise.all([submit(update),submit(update)]);
  await verify(2,1);

  // d0 有 32 人，扣除本人后 310 题可选，15% 最多 46 题。先交的 4/20 仍在活动额度内。
  const fill = (index, unknown, expected) => submit({
    ...input, targetId:'job'+index, clientRequestId:'ratio-'+index,
    answers:input.answers.map((a,i) => i < unknown ? { questionIndex:i+1, unknown:true } : a)
  }, expected);
  await fill(2,4);
  for (const n of [3,4,5,6]) await fill(n,10);
  await fill(7,2);
  const rejected = await fill(8,1,'unknown_ratio_exceeded');
  assert.equal(rejected.unknownEligibleCount,310);
  assert.equal(rejected.unknownCount,47);
  assert.equal((await post(0, 'getScoreFormData', {targetId:'job8'})).existingRecord,null);
  console.log('replay, self, invalid, unknown ratio, rollback and revision OK');
}

async function compareScopes() {
  const people = require('../../src/modules/scoring/services/participants');
  const scope = require('../../src/modules/scoring/utils/participantScope');
  const all = await people.listParticipants(org,'assignment');
  const scorer = { departmentId:'d0', workGroupId:'group', assignmentNature:'staff', identityId:'role' };
  for (const clause of [
    {scopeType:'same_work_group_identity',targetIdentityId:'role'},
    {scopeType:'same_department_all'}, {scopeType:'all_people'},
    {scopeType:'assignments',targetAssignmentIds:['job0','job2','job5','job200']},
    {scopeType:'criteria',targetCriteria:{departmentIds:['d0','d1'],workGroupIds:null,identityIds:'same',natureIds:'same'}},
    {scopeType:'criteria',targetCriteria:{departmentIds:null,workGroupIds:'same',identityIds:null,natureIds:null}},
    {scopeType:'identity_only',targetIdentityId:'missing'}
  ]) {
    const select = list => list.filter(row => scope.matchesTarget(clause,scorer,row)).map(row => row.assignment_id);
    const candidates = await people.listSubmissionCandidates(org, {...clause,...scope.targetFields(clause)}, scorer);
    assert.deepEqual(select(candidates),select(all));
    if (clause.scopeType==='same_work_group_identity') assert.equal(candidates.length,4);
    assert.equal((await people.listSubmissionCandidates('other',clause,scorer)).length,0);
  }
  console.log('7 scopes and organization isolation OK');
}

async function run(scenario) {
  const host = process.env.DEPLOY_TEST_DB_HOST;
  assert.equal(host,'127.0.0.1');
  const options = {
    host, port:Number(process.env.DEPLOY_TEST_DB_PORT),
    user:process.env.DEPLOY_TEST_DB_USER, password:process.env.DEPLOY_TEST_DB_PASSWORD
  };
  assert(Number.isInteger(options.port) && options.port > 0 && options.port <= 65535);
  assert(options.user && options.password);
  const admin = await mysql.createConnection(options);
  const tag = crypto.randomBytes(6).toString('hex');
  const database = 'load_score_'+tag, user = 'load_'+tag, password = crypto.randomBytes(32).toString('hex');
  let pool, server;
  try {
    await admin.query('CREATE DATABASE ?? CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci',[database]);
    await admin.query("CREATE USER ?@'%' IDENTIFIED BY ?",[user,password]);
    await admin.query("GRANT ALL ON ??.* TO ?@'%'",[database,user]);
    Object.assign(process.env,{DB_HOST:host,DB_PORT:String(options.port),DB_NAME:database,DB_USER:user,DB_PASSWORD:password,
      AUTH_IDENTITY_SECRET:crypto.randomBytes(32).toString('hex'),JWT_SECRET:crypto.randomBytes(32).toString('hex')});
    const init = await mysql.createConnection({host,port:options.port,database,user,password,multipleStatements:true});
    try { await seed(init); } finally { await init.end(); }
    pool = require('../../src/config/db');
    const app = appFor(require('../../src/utils/orgContext').orgStorage);
    server = await new Promise(resolve=>{const s=app.listen(0,host,()=>resolve(s));});
    const post = createPost(server.address().port);
    if (scenario) return await scenario({ post, pool, org, activityId });
    await exercise(post, pool);
    await compareScopes();
  } finally {
    if (server) await new Promise(resolve=>server.close(resolve));
    if (pool) await pool.end();
    await admin.query('DROP DATABASE IF EXISTS ??',[database]);
    await admin.query("DROP USER IF EXISTS ?@'%'",[user]);
    await admin.end();
  }
}
module.exports = run;
if (require.main === module) run().catch(e=>{console.error(e.stack); process.exitCode=1;});
