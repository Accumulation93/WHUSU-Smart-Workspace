'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const mysql = require('mysql2/promise');
const participantScope = require('../src/modules/scoring/utils/participantScope');
if (!process.env.DEPLOY_TEST_DB_HOST) throw new Error('必须显式配置隔离数据库');
const configuration = {
  host: process.env.DEPLOY_TEST_DB_HOST,
  port: Number(process.env.DEPLOY_TEST_DB_PORT || 3306),
  user: process.env.DEPLOY_TEST_DB_USER || 'root',
  password: process.env.DEPLOY_TEST_DB_PASSWORD || '',
  multipleStatements: true
};

async function verifyParticipantMigration(connection) {
  const migrate = fs.readFileSync(path.join(__dirname, '../db/deploy/20261225204000_scoring_participant_conditions.sql'), 'utf8');
  await connection.query("INSERT INTO score_activities(id,name,org_id) VALUES ('legacy','legacy','org')");
  await connection.query(`INSERT INTO rate_target_rules
    (id,activity_id,scorer_department_id,scorer_identity_id,scorer_selection,scorer_assignment_ids,nature_ids,org_id)
    VALUES ('conditions','legacy','department','identity','conditions',NULL,JSON_ARRAY('staff'),'org'),
           ('assignments','legacy','department','identity','assignments',JSON_ARRAY('assignment-scorer'),NULL,'org')`);
  const types = ['same_department_all', 'same_department_identity', 'same_work_group_all',
    'same_work_group_identity', 'all_people', 'identity_only', 'specific_objects', 'object_groups', 'all_objects'];
  for (const type of types) {
    await connection.query(`INSERT INTO rate_rule_clauses
      (id,rule_id,scope_type,target_identity_id,nature_ids,object_ids,group_names,org_id)
      VALUES (?,'conditions',?,?,?,?,?,'org')`, [
      type, type, type.includes('identity') ? 'identity' : null,
      type.endsWith('_identity') ? '["staff"]' : null,
      type === 'specific_objects' ? '["object"]' : null, type === 'object_groups' ? '["group"]' : null
    ]);
  }
  const read = async () => ({
    rules: (await connection.query('SELECT * FROM rate_target_rules ORDER BY id'))[0],
    clauses: (await connection.query('SELECT * FROM rate_rule_clauses ORDER BY id'))[0]
  });
  const before = await read();
  await connection.query(migrate);
  const after = await read();
  assert.equal(after.rules.length, 3);
  assert.equal(after.clauses.length, types.length);
  for (const [index, row] of after.rules.entries()) {
    const { scorer_criteria, ...existing } = row;
    assert.deepEqual(existing, before.rules[index]);
    assert.deepEqual(scorer_criteria, participantScope.scorerFields(existing).scorerCriteria ?? null);
  }
  for (const [index, row] of after.clauses.entries()) {
    const { target_criteria, target_assignment_ids, ...existing } = row;
    assert.deepEqual(existing, before.clauses[index]);
    assert.deepEqual(target_criteria, participantScope.targetFields(existing).targetCriteria ?? null);
    assert.equal(target_assignment_ids, null);
  }
  await connection.query(migrate);
  assert.deepEqual(await read(), after);
}

async function main() {
  const database = 'score_snapshot_test_' + process.pid + '_' + Date.now();
  const username = 'score_snapshot_' + process.pid;
  const password = crypto.randomBytes(24).toString('hex');
  const root = await mysql.createConnection(configuration);
  let pool;
  try {
    await root.query('CREATE DATABASE ?? CHARACTER SET utf8mb4', [database]);
    await root.query('CREATE USER ?@\'%\' IDENTIFIED BY ?', [username, password]);
    await root.query('GRANT ALL PRIVILEGES ON ??.* TO ?@\'%\'', [database, username]);
    await root.query('USE ??', [database]);
    await root.query(fs.readFileSync(path.join(__dirname, '../db/init.sql'), 'utf8'));
    await root.query('CREATE TABLE cache_domain_versions (org_id VARCHAR(64), domain VARCHAR(32), version BIGINT UNSIGNED NOT NULL, PRIMARY KEY (org_id,domain))');
    await root.query(fs.readFileSync(path.join(__dirname, '../db/deploy/20261031160000_unified_authorization.sql'), 'utf8'));
    await root.query(fs.readFileSync(path.join(__dirname, '../db/deploy/20261111100000_identity_nature_links.sql'), 'utf8'));
    await root.query(fs.readFileSync(path.join(__dirname, '../db/deploy/20261111102000_scoring_rule_natures.sql'), 'utf8'));
    await root.query(fs.readFileSync(path.join(__dirname, '../db/deploy/20261202220000_scoring_activity_objects.sql'), 'utf8'));
    await root.query(fs.readFileSync(path.join(__dirname, '../db/deploy/20261202221000_scoring_object_rules.sql'), 'utf8'));
    await root.query(fs.readFileSync(path.join(__dirname, '../db/deploy/20261202222000_scoring_object_publications.sql'), 'utf8'));
    Object.assign(process.env, { DB_HOST: configuration.host, DB_PORT: String(configuration.port), DB_NAME: database, DB_USER: username, DB_PASSWORD: password,
      AUTH_IDENTITY_SECRET: crypto.randomBytes(32).toString('hex') });
    pool = require('../src/config/db');
    const participants = require('../src/modules/scoring/services/participants');
    const identity = require('../src/core/models/unifiedIdentity');
    const helpers = require('../src/utils/helpers');
    const { orgStorage } = require('../src/utils/orgContext');
    await root.query("INSERT INTO organizations(id,name) VALUES ('org','测试组织')");
    await root.query("INSERT INTO departments(id,name,org_id) VALUES ('department','原部门','org')");
    await root.query("INSERT INTO identities(id,name,org_id) VALUES ('identity','成员','org')");
    await root.query("INSERT INTO assignment_natures(id,name,org_id) VALUES ('staff','任职','org')");
    await root.query("INSERT INTO identity_nature_links(org_id,identity_id,nature_id) VALUES ('org','identity','staff')");
    for (const id of ['scorer', 'target']) {
      await root.query('INSERT INTO persons(id,name,student_id,normalized_student_id) VALUES (?,?,?,?)', [id, id, id, id]);
      await root.query("INSERT INTO hr_info(id,name,student_id,org_id) VALUES (?,?,?,'org')", ['hr-' + id, id, id]);
      await root.query("INSERT INTO organization_memberships(id,person_id,legacy_hr_id,org_id) VALUES (?,?,?,'org')", ['membership-' + id, id, 'hr-' + id]);
      await root.query("INSERT INTO membership_assignments(id,membership_id,org_id,assignment_kind,department_id,identity_id) VALUES (?,?,'org','staff','department','identity')", ['assignment-' + id, 'membership-' + id]);
    }
    await root.query("INSERT INTO score_activities(id,name,org_id) VALUES ('activity','测试活动','org')");
    await root.query("INSERT INTO rate_target_rules(id,activity_id,scorer_department_id,scorer_identity_id,allow_self_assessment,org_id) VALUES ('rule','activity','department','identity',0,'org')");
    await root.query("INSERT INTO accounts(id,person_id) VALUES ('scorer-account','scorer')");
    await root.query("INSERT INTO auth_sessions(id,account_id,openid_hash,context_id,context_type,context_subject_id,organization_id,role,token_version,expires_at) VALUES ('scorer-session','scorer-account','','context-scorer','assignment','assignment-scorer','org','user',1,UTC_TIMESTAMP()+INTERVAL 1 DAY)");
    const targets = require('../src/modules/scoring/models/scoringTargets');
    const scorer = await participants.resolveParticipant('org', 'assignment-scorer');
    const target = await participants.resolveParticipant('org', 'assignment-target');
    const targetSnapshot = participants.buildAssignmentSnapshot(target);
    const source = fs.readFileSync(path.join(__dirname, '../src/modules/scoring/routes/scoring.js'), 'utf8');
    const snapshotBuilders = vm.runInNewContext(
      source.slice(source.indexOf('function snapshotQuestion('), source.indexOf('function historicalParticipant('))
        + '\n({ buildTemplateSnapshots, buildTemplateConfigSignature, buildCalculationContextSnapshot })',
      { safeString: helpers.safeString, toNumber: helpers.toNumber, crypto, participantService: participants, targets, participantScope,
        natureCondition: require('../src/modules/scoring/utils/natureCondition'),
        scoreOptionsTool: require('../src/modules/scoring/utils/scoringScoreOptions'),
        SCORE_OPTIONS_CALCULATION_SNAPSHOT_VERSION: 6,
        UNKNOWN_RATIO_POLICY_CALCULATION_SNAPSHOT_VERSION: 7,
        unknownRatioPolicyModel: { uniqueTextList: values => [...new Set((values || []).map(String).filter(Boolean))].sort() },
        canonicalizeCalculationSnapshot: require('../src/modules/scoring/utils/calculationSnapshotSchema').canonicalizeCalculationSnapshot }
    );
    const clause = { id: 'score-clause', scopeType: 'all_people', requireAllComplete: false,
      templateConfigs: [{ templateId: 'template', weight: 1, sortOrder: 1 }] };
    const templates = new Map([['template', { name: '测试模板', questions: [
      { id: 'question', question: '测试题目', min_value: 0, max_value: 8, start_value: 0, step_value: 1,
        score_options_json: JSON.stringify([0, 2, 3, 5, 8]) }
    ] }]]);
    await root.query("INSERT INTO score_question_templates(id,name,org_id) VALUES ('template','测试模板','org')");
    await root.query("INSERT INTO score_questions(id,template_id,question) VALUES ('question','template','测试题目')");
    const templateSnapshots = snapshotBuilders.buildTemplateSnapshots(clause.templateConfigs, templates);
    const templateSignature = snapshotBuilders.buildTemplateConfigSignature(templateSnapshots);
    const snapshotOptions = {
      activityId: 'activity', granularity: 'assignment', capturedAt: '2026-10-30 00:00:00',
      rule: { id: 'rule', allow_self_assessment: 0 }, clause, templates: templateSnapshots,
      templateConfigSignature: templateSignature, requiredTargetRecords: [target],
      scorer: { departmentId: 'department', identityId: 'identity' }, scorerRecord: scorer, targetRecord: target,
      scorerSubjectKey: 'assignment:assignment-scorer', targetSubjectKey: 'assignment:assignment-target', contextId: 'context-scorer',
      unknownRatioPolicies: []
    };
    const calculation = snapshotBuilders.buildCalculationContextSnapshot(snapshotOptions);
    const start = source.indexOf('await withTransaction(async (conn) => {', source.indexOf("router.post('/submitScoreRecord'"));
    const end = source.indexOf('\n    if (concurrentSubmissionResponse)', start);
    const transaction = source.slice(start, end);
    const base = {
      scoreAnswerModel: require('../src/modules/scoring/models/scoreAnswer'),
      req: { body: {}, authAccount: { id:'scorer-account', personId:'scorer' }, authSession: { id:'scorer-session' },
        authContext: { role:'user', personId:'scorer', contextId:'context-scorer', organizationId:'org', assignmentId:'assignment-scorer', membershipId:'membership-scorer', legacyHrId:'hr-scorer' } },
      activity: { id:'activity' }, targets,
      scoringLocation: require('../src/modules/scoring/models/scoringLocation'),
      async getActivityWindowState() { return 'open'; },
      templatesById: templates,
      scoreQuestionModel: require('../src/modules/scoring/models/scoreQuestion'),
      rateRuleModel: require('../src/modules/scoring/models/rateRule'),
      ruleFull: { clauses: [] },
      async loadRuleFull(currentRule, connection) {
        const clauses = await orgStorage.run('org', () => require('../src/modules/scoring/models/rateRuleClause').getByRuleId(currentRule.id, connection));
        assert.equal(clauses.length, 0);
        return { clauses };
      },
      participationAuthorization: { async checkTarget(_req, connection, org, selected, action) {
        assert(connection);
        assert.equal(org, 'org');
        assert.equal(selected.assignment_id, 'assignment-target');
        assert.equal(action, 'create');
      } },
      require: name => require(path.join(__dirname, '../src/modules/scoring/routes', name)),
      withTransaction: pool.withTransaction, generateId: helpers.generateId, safeString: helpers.safeString,
      unifiedIdentityModel: identity, participantService: participants,
      activityUnknownRatioPolicyModel: {
        async getByActivity(orgId, activityId, options) {
          assert.equal(orgId, 'org');
          assert.equal(activityId, 'activity');
          assert(options && options.connection, '创建评分必须在事务内复核活动级“不了解”比例');
          return null;
        }
      },
      activityUnknownRatioPolicy: null,
      activityUnknownRatioPolicyStamp: policy => policy
        ? safeString(policy.id) + ':' + String(policy.maxPercent)
        : '',
      toNumber: helpers.toNumber,
      scoreOptionsTool: require('../src/modules/scoring/utils/scoringScoreOptions'),
      scorer: { departmentId: 'department', identityId: 'identity' },
      questionBundle: calculation.templates[0].questions,
      createPendingCounter: require('../src/modules/scoring/services/activityUnknownBudget').createPendingCounter,
      enforceAggregateUnknownRatios: async () => null,
      submittedUnknownRatioPolicies: [],
      orgId: 'org', activityId: 'activity', scorerRecord: scorer, targetRecord: target,
      scorerSubjectKey: 'assignment:assignment-scorer', targetSubjectKey: 'assignment:assignment-target',
      clientRequestId: '', actorResult: { actor: { contextId: 'context-scorer' } },
      rule: { id: 'rule' }, templateConfigSignature: templateSignature, nowUtc: '2026-10-30 00:00:00',
      calculationContextSnapshot: calculation,
      normalizedAnswers: [{ questionIndex: 1, score: 3 }], localeCopy: { scoreRevisionConflict: '重新载入' }
    };
    const scoreAudit = require('../src/modules/scoring/models/scoreAuditHistory');
    const execute = context => vm.runInNewContext('(async () => { let resultRecordId; let duplicateResponse; let concurrentSubmissionResponse;\n'
      + transaction + '\nreturn {resultRecordId, concurrentSubmissionResponse}; })()', {
        ...context, scoreAudit, audit: { ...scoreAudit.pair(context.orgId, context.activity, scorer, target), rule_id: context.rule.id }
      });
    // 两个首提请求的前置读取都为空，随后第一个提交，再执行第二个事务。
    assert.equal((await root.query('SELECT id FROM score_records'))[0].length, 0);
    const stale = await execute({ ...base, templatesById: new Map([['template', { questions: [{ id: 'old-question' }] }]]) });
    assert.equal(stale.concurrentSubmissionResponse.status, 'template_mismatch');
    assert.equal((await root.query('SELECT id FROM score_records'))[0].length, 0);
    const first = await execute(base);
    const read = async () => {
      const [records] = await root.query('SELECT * FROM score_records WHERE id=?', [first.resultRecordId]);
      const [answers] = await root.query('SELECT question_index,score FROM score_answers WHERE record_id=?', [first.resultRecordId]);
      return { record: records[0], answers };
    };
    const before = await read();
    assert.deepEqual(before.record.scorer_context_snapshot, before.record.calculation_context_snapshot.scorer.context);
    assert.deepEqual(before.record.target_context_snapshot, before.record.calculation_context_snapshot.target.context);
    assert.equal(Number(before.answers[0].score), 3);
    assert.equal(before.record.calculation_context_snapshot.version, 7);
    assert.match(before.record.calculation_context_snapshot.calculationPolicySignature, /^v7:/);
    assert.deepEqual(before.record.calculation_context_snapshot.templates[0].questions[0].scoreOptions, [0, 2, 3, 5, 8]);
    await verifyParticipantMigration(root);
    assert.deepEqual(await read(), before, '迁移不得改变原评分、答案和 v7 依据');
    const scorerCriteria = { departmentIds: null, identityIds: null, workGroupIds: null, natureIds: ['staff'] };
    const targetCriteria = { departmentIds: 'same', identityIds: ['identity'], workGroupIds: null, natureIds: 'same' };
    await root.query("INSERT INTO score_activities(id,name,org_id) VALUES ('scope','scope','org')");
    await root.query(`INSERT INTO rate_target_rules(id,activity_id,scorer_selection,scorer_criteria,org_id)
      VALUES ('scope-rule','scope','criteria',?,'org')`, [JSON.stringify(scorerCriteria)]);
    await root.query(`INSERT INTO rate_rule_clauses(id,rule_id,scope_type,target_criteria,org_id)
      VALUES ('scope-clause','scope-rule','criteria',?,'org')`, [JSON.stringify(targetCriteria)]);
    await root.query(`INSERT INTO clause_template_configs(id,clause_id,template_id,org_id)
      VALUES ('scope-template','scope-clause','template','org')`);
    const scopeRule = (await root.query("SELECT * FROM rate_target_rules WHERE id='scope-rule'"))[0][0];
    const readScopes = async (rule, connection) => ({
      clauses: await orgStorage.run('org', () => require('../src/modules/scoring/models/rateRuleClause').getByRuleId(rule.id, connection))
    });
    const ruleFull = await readScopes(scopeRule);
    const scopedCalculation = snapshotBuilders.buildCalculationContextSnapshot({
      ...snapshotOptions, activityId: 'scope', rule: scopeRule,
      clause: { ...clause, id: 'scope-clause', scopeType: 'criteria', targetCriteria: ruleFull.clauses[0].target_criteria }
    });
    const scoped = await execute({
      ...base, activity: { id: 'scope' }, activityId: 'scope', rule: scopeRule, ruleFull, loadRuleFull: readScopes,
      activityUnknownRatioPolicyModel: { async getByActivity(orgId, activityId, options) {
        assert.equal(orgId, 'org');
        assert.equal(activityId, 'scope');
        assert(options.connection);
        return null;
      } },
      calculationContextSnapshot: scopedCalculation
    });
    const [scopedRows] = await root.query('SELECT * FROM score_records WHERE id=?', [scoped.resultRecordId]);
    const evidence = scopedRows[0].calculation_context_snapshot;
    assert.equal(evidence.version, 8);
    assert.deepEqual(evidence.rule.scorerCriteria, scorerCriteria);
    assert.deepEqual(evidence.clause.targetCriteria, targetCriteria);
    assert.equal(require('../src/modules/scoring/utils/scoreCalc').validateCalculationSnapshot(scopedRows[0], 'scope').ok, true);
    await root.query("UPDATE departments SET name='改名后的部门' WHERE id='department'");
    const second = await execute({ ...base, normalizedAnswers: [{ questionIndex: 1, score: 2 }],
      calculationContextSnapshot: { version: 2, scorer: { context: { assignmentLabel: '新的岗位依据' } } } });
    assert.equal(second.concurrentSubmissionResponse.status, 'score_revision_conflict');
    assert.deepEqual(await read(), before, '竞态请求不能覆盖岗位、计算依据、时间、版本或答案');
    await root.query("INSERT INTO result_publications(id,activity_id,org_id) VALUES ('publication','activity','org')");
    await root.query("INSERT INTO pub_merit_rules(id,publication_id,grantee_department_id,grantee_identity_id,org_id) VALUES ('merit-rule','publication','department','identity','org')");
    await root.query("INSERT INTO pub_merit_rule_clauses(id,rule_id,target_identity_id,org_id) VALUES ('clause','merit-rule','identity','org')");
    const publicationSource = fs.readFileSync(path.join(__dirname, '../src/modules/scoring/routes/publications.js'), 'utf8');
    const helperStart = publicationSource.indexOf('function buildDesignatorSnapshot(');
    const helperEnd = publicationSource.indexOf('// ─── getResultPublication', helperStart);
    const build = vm.runInNewContext(publicationSource.slice(helperStart, helperEnd) + '\nbuildDesignatorSnapshot', { safeString: helpers.safeString, participantService: participants });
    const administrator = build({ authContext: { contextId: 'admin:grant', personId: 'scorer', organizationId: 'org',
      organizationName: '测试组织', adminGrantId: 'grant', adminLevel: 'super_admin', identityName: '超级管理员' } }, { type: 'admin', name: '管理员' });
    const designationModel = require('../src/modules/scoring/models/meritListDesignation');
    await orgStorage.run('org', () => designationModel.create('designation', { publicationId: 'publication', clauseId: 'clause',
      targetHrId: 'hr-target', targetAssignmentId: target.assignment_id, targetContextSnapshot: targetSnapshot,
      designatedBy: 'admin-record', designatedByPersonId: 'scorer', designatedByContextSnapshot: administrator }));
    const saved = await orgStorage.run('org', () => designationModel.getById('designation'));
    assert.deepEqual(saved.designated_by_context_snapshot, JSON.parse(JSON.stringify(administrator)));
    assert.equal(saved.designated_by_context_snapshot.assignmentId, '');
    assert.equal(saved.designated_by_context_snapshot.organizationName, '测试组织');
    assert.equal(saved.designated_by_context_snapshot.adminGrantId, 'grant');
    assert.deepEqual(saved.target_context_snapshot, targetSnapshot);
    console.log('隔离 MySQL 已验证 v7 与 v8 评分读写、旧规则重复迁移、首次提交竞态与管理身份指定（非 HTTP）');
  } finally {
    if (pool) await pool.end();
    await root.query('DROP DATABASE IF EXISTS ??', [database]);
    await root.query('DROP USER IF EXISTS ?@\'%\'', [username]);
    await root.end();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
