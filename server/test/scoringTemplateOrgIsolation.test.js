'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const templateModel = fs.readFileSync(path.join(root, 'src/modules/scoring/models/scoreTemplate.js'), 'utf8');
const templateRoutes = fs.readFileSync(path.join(root, 'src/modules/scoring/routes/templates.js'), 'utf8');
const scoringRoutes = fs.readFileSync(path.join(root, 'src/modules/scoring/routes/scoring.js'), 'utf8');
const ruleRoutes = fs.readFileSync(path.join(root, 'src/modules/scoring/routes/rules.js'), 'utf8');
const resultsRoutes = fs.readFileSync(path.join(root, 'src/modules/scoring/routes/results.js'), 'utf8');
const initSql = fs.readFileSync(path.join(root, 'db/init.sql'), 'utf8');
const migrationSql = fs.readFileSync(
  path.join(root, 'db/deploy/20260830200000_score_template_org_isolation.sql'),
  'utf8'
);

assert(templateModel.includes('WHERE org_id = ? ORDER BY name')
  && templateModel.includes('WHERE id = ? AND org_id = ?'),
'模板模型所有目录和单条访问必须绑定组织');
assert(templateModel.includes('INSERT INTO score_question_templates (id, name, description, created_by, org_id)'),
  '新模板必须在创建时写入组织归属');
assert(templateRoutes.includes("WHERE org_id = ? AND name = ?")
  && templateRoutes.includes('templateModel.getById(id, orgId'),
'模板重名、编辑、复制和删除必须限制在当前组织');
assert(templateRoutes.includes('FROM score_template_order template_order')
  && templateRoutes.includes('activity.org_id = ?'),
'删除模板必须同时检查当前组织的规则引用和活动排序引用');
assert(ruleRoutes.includes('score_question_templates WHERE id = ? AND org_id = ? FOR UPDATE'),
  '保存评分规则时必须拒绝引用其他组织模板');
const formStart = scoringRoutes.indexOf("router.post('/getScoreFormData'");
const submitStart = scoringRoutes.indexOf("router.post('/submitScoreRecord'");
assert(formStart >= 0 && submitStart > formStart
  && scoringRoutes.slice(formStart, submitStart).includes('scoreTemplateModel.getForScoring(orgId, configs)')
  && scoringRoutes.slice(submitStart).includes('scoreTemplateModel.getForScoring(orgId, configs)')
  && templateModel.includes('FROM score_question_templates WHERE org_id = ? AND id IN (?)')
  && templateModel.includes('scoreQuestion.getByTemplateIds(orgId, ids, connection)'),
'评分表单和首次提交必须按当前组织读取模板，不能把组织参数遗漏成 undefined');
assert.doesNotMatch(resultsRoutes, /require\(['"]\.\.\/models\/(?:scoreTemplate|scoreQuestion)['"]\)/,
  '结果目录只用答卷的已验证快照，不允许再加载当前模板目录或题目');
const budget = fs.readFileSync(path.join(root, 'src/modules/scoring/services/activityUnknownBudget.js'), 'utf8');
const questions = fs.readFileSync(path.join(root, 'src/modules/scoring/models/scoreQuestion.js'), 'utf8');
const batch = questions.slice(questions.indexOf('async function getByTemplateIds'), questions.indexOf('async function countEligibleByTemplate'));
assert(batch.includes('JOIN score_question_templates t ON t.id = q.template_id')
  && batch.includes('WHERE t.org_id = ? AND t.id IN (?)')
  && batch.includes('[orgId, templateIds]'), '答卷批量读取题目时也要绑定当前组织');
assert(resultsRoutes.includes('loadActivityEligiblePlan({ orgId, expectedPairs:')
  && budget.includes('questions.countEligibleByTemplate(orgId, [...ids], connection)')
  && questions.includes('WHERE t.org_id = ? AND t.id IN (?)')
  && questions.includes('[orgId, templateIds]'),
'待评额度按当前组织及规则引用的模板统计，禁止跨组织计入题目');
assert(initSql.includes('UNIQUE INDEX idx_sqt_name (name, org_id)')
  && initSql.includes('CONSTRAINT fk_sqt_org'),
'全新数据库必须具备模板组织唯一约束和组织外键');
assert(migrationSql.includes('HAVING COUNT(DISTINCT ref.org_id) > 1')
  && migrationSql.includes('禁止猜测归属')
  && migrationSql.includes('ADD UNIQUE INDEX idx_sqt_name (name, org_id)'),
'历史迁移必须阻止多组织歧义并建立组织唯一约束');
assert(!migrationSql.includes('current_organization')
  && !migrationSql.includes('MIN(id) INTO fallback_org_id')
  && migrationSql.includes('禁止分配默认组织'),
'无法证明归属的模板必须阻断迁移，禁止静默归入默认或最小组织');

console.log('评分模板组织隔离、历史评分保留与迁移失败关闭测试通过');
