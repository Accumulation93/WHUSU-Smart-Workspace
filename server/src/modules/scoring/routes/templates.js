const localeCopy = require('../../../locales/zh-CN/generated/modules/scoring/routes/templates');
const scoringCopy = require('../../../locales/zh-CN/modules/scoring');
const { format: localeFormat } = require('../../../locales/runtime');
const express = require('express');
const router = express.Router();
const { safeString, toNumber, generateId } = require('../../../utils/helpers');
const { nowMysqlUtc } = require('../../../utils/dateTime');
const { getCurrentOrgId } = require('../../../utils/orgContext');
const { resolveRequestAdmin: ensureAdmin } = require('../../../core/services/adminRequestContext');
const templateModel = require('../models/scoreTemplate');
const questionModel = require('../models/scoreQuestion');
const pool = require('../../../config/db');
const { requireOperation } = require('../models/scoreTemplateAuthorization');
const scoreOptionsTool = require('../utils/scoringScoreOptions');
const rescoreImpact = require('../services/rescoreImpact');
const objectiveCopy = require('../../../locales/zh-CN/objectiveScoring');

function normalizeQuestion(item) {
  const source = item || {};
  function numberValue(key, fallback) {
    if (!Object.prototype.hasOwnProperty.call(source, key)) return fallback;
    if (source[key] === null || String(source[key]).trim() === '') return Number.NaN;
    return Number(source[key]);
  }
  const normalized = {
    question: safeString(source.question),
    weight: numberValue(Object.prototype.hasOwnProperty.call(source, 'weight') ? 'weight' : 'questionWeight', 1),
    allowUnknown: source.allowUnknown === true || source.allowUnknown === 'true' || source.allowUnknown === 1,
    scoreLabel: safeString(source.scoreLabel),
    minValue: numberValue('minValue', 0),
    startValue: numberValue('startValue', 0),
    maxValue: numberValue('maxValue', 0),
    stepValue: numberValue('stepValue', 0.5),
    scoreOptions: undefined
  };
  if (Object.prototype.hasOwnProperty.call(source, 'scoreOptions')) {
    if (source.scoreOptions == null || source.scoreOptions === ''
      || (Array.isArray(source.scoreOptions) && !source.scoreOptions.length)) normalized.scoreOptions = [];
    else {
      const parsed = scoreOptionsTool.parseOptionList(source.scoreOptions);
      normalized.scoreOptions = parsed.ok ? parsed.options : null;
    }
  }
  if (Array.isArray(normalized.scoreOptions) && normalized.scoreOptions.length) {
    Object.assign(normalized, scoreOptionsTool.deriveScoreRange(normalized.scoreOptions));
  }
  return normalized;
}

function isValidQuestion(item) {
  return !!item.question
    && Number.isFinite(item.minValue)
    && Number.isFinite(item.startValue)
    && Number.isFinite(item.maxValue)
    && Number.isFinite(item.stepValue)
    && Number.isFinite(item.weight)
    && item.weight > 0
    && item.weight <= 999999.9999
    && item.stepValue > 0
    && item.minValue <= item.maxValue
    && item.startValue >= item.minValue
    && item.startValue <= item.maxValue
    && (item.scoreOptions === undefined || (Array.isArray(item.scoreOptions)
      && (item.scoreOptions.length === 0 || scoreOptionsTool.parseOptionList(item.scoreOptions).ok)));
}

function buildTemplateConfigSignature(questions, unknownRatioRules = []) {
  return questions
    .map((item, index) => [index + 1, item.question || '', item.scoreLabel || '',
      Number(item.weight), item.allowUnknown === true ? 1 : 0,
      Number(item.minValue), Number(item.startValue), Number(item.maxValue), Number(item.stepValue),
      Array.isArray(item.scoreOptions) ? item.scoreOptions.join(',') : ''].join(':'))
    .join('|')
    + '||' + unknownRatioRules.map(rule => rule.scopeType + ':' + rule.maxPercent).join(',');
}

// listScoreTemplates
router.post('/listScoreTemplates', async (req, res) => {
  try {
    if (req.unifiedAuthorization) {
      const authorized = await require('../models/scoreTemplateAuthorization').list(req.unifiedAuthorization.reference);
      const list = authorized.map(item => Array.isArray(item.questions) ? { ...item,
        questionCount: item.questions.length,
        configSignature: buildTemplateConfigSignature(item.questions, item.unknownRatioRules || [])
      } : item)
        .sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'zh-CN'));
      return res.json({ status: 'success', list });
    }
    const admin = await ensureAdmin(req);
    if (!admin) return res.json({ status: 'forbidden', message: localeCopy.copy_f048be09ae });
    const orgId = await getCurrentOrgId();

    const [templates, questions] = await pool.withTransaction(async connection => {
      await require('../../../core/models/authorizationBusinessRoute').requireLegacyWrite(connection, orgId);
      return Promise.all([
      templateModel.getAll(orgId, connection),
      connection.query(
        `SELECT q.*
           FROM score_questions q
           INNER JOIN score_question_templates t ON t.id = q.template_id
          WHERE t.org_id = ?
          ORDER BY q.template_id, q.sort_order`,
        [orgId]
      )
      ]);
    });

    const questionsByTemplate = new Map();
    questions[0].forEach((q) => {
      if (!questionsByTemplate.has(q.template_id)) questionsByTemplate.set(q.template_id, []);
      questionsByTemplate.get(q.template_id).push(q);
    });
    const list = templates.map((item) => {
      const qs = questionsByTemplate.get(item.id) || [];
      const mappedQs = qs.map((q) => ({
        question: q.question || '',
        weight: Number(q.weight == null ? 1 : q.weight),
        allowUnknown: Number(q.allow_unknown || 0) === 1,
        scoreLabel: q.score_label || '',
        minValue: Number(q.min_value),
        startValue: Number(q.start_value),
        maxValue: Number(q.max_value),
        stepValue: Number(q.step_value),
        scoreOptions: scoreOptionsTool.storedScoreOptions(q.score_options_json)
      }));
      return {
        id: item.id,
        name: item.name || '',
        description: item.description || '',
        unknownRatioRules: [],
        questions: mappedQs,
        questionCount: mappedQs.length,
        configSignature: buildTemplateConfigSignature(mappedQs, [])
      };
    }).sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'zh-CN'));

    res.json({ status: 'success', list });
  } catch (e) {
    if (e.code === 'authorization_forbidden') return res.status(403).json({ status: 'forbidden', message: localeCopy.copy_f048be09ae });
    res.json({ status: 'error', message: safeString(e.message) });
  }
});

// saveScoreTemplate
router.post('/saveScoreTemplate', async (req, res) => {
  try {
    const reference = req.unifiedAuthorization?.reference;
    const admin = reference ? null : await ensureAdmin(req);
    if (!reference && !admin) return res.json({ status: 'forbidden', message: localeCopy.copy_f048be09ae });
    const orgId = reference?.organizationId || await getCurrentOrgId();
    const operatorId = reference ? reference.personId : admin.id;

    const id = safeString(req.body.id);
    const name = safeString(req.body.name);
    const description = safeString(req.body.description);
    const questions = Array.isArray(req.body.questions) ? req.body.questions : [];

    if (!name) return res.json({ status: 'invalid_params', code: 'scoring_template_name_required', message: localeCopy.copy_9a51765619 });

    let normalizedQs = questions.map(normalizeQuestion);

    const nowUtc = nowMysqlUtc();
    const newTemplateId = id || generateId();
    const outcome = await pool.withTransaction(async (connection) => {
      await requireOperation(connection, orgId, reference, id ? 'update' : 'create', newTemplateId);
      const [duplicates] = await connection.query(
        `SELECT id FROM score_question_templates
          WHERE org_id = ? AND name = ? AND (? = '' OR id <> ?)
          LIMIT 1 FOR UPDATE`,
        [orgId, name, id, id]
      );
      if (duplicates.length) {
        const error = new Error(localeCopy.copy_5f4fd990fc);
        error.code = 'duplicate';
        throw error;
      }

      let templateId = id;
      let existingQuestions = [];
      if (id) {
        const [locked] = await connection.query(
          'SELECT id FROM score_question_templates WHERE id = ? AND org_id = ? FOR UPDATE',
          [id, orgId]
        );
        if (!locked[0]) {
          const error = new Error(localeCopy.copy_785b6d700c);
          error.code = 'not_found';
          throw error;
        }
        existingQuestions = await questionModel.getByTemplateId(id, connection);
      } else {
        templateId = newTemplateId;
      }

      // 旧客户端不认识可选分数：保存既有模板时按唯一题面或原位置保留离散设置。
      normalizedQs = normalizedQs.map((item, index) => {
        if (item.scoreOptions !== undefined) return item;
        const sameText = existingQuestions.filter(existing => safeString(existing.question) === item.question);
        const source = sameText.length === 1 ? sameText[0] : existingQuestions[index] || null;
        const options = source ? scoreOptionsTool.storedScoreOptions(source.score_options_json) : [];
        if (!options.length) return { ...item, scoreOptions: [] };
        return { ...item, scoreOptions: options, ...scoreOptionsTool.deriveScoreRange(options) };
      });
      if (!normalizedQs.length || normalizedQs.some((item) => !isValidQuestion(item))) {
        const error = new Error(scoringCopy.templateQuestionsInvalid);
        error.code = 'invalid_params';
        throw error;
      }

      let impact = null;
      if (id) {
        impact = await rescoreImpact.inspectTemplateEdit(
          connection, orgId, id, existingQuestions, normalizedQs
        );
        if (impact && !rescoreImpact.confirmedRescore(req.body, impact)) {
          return { rescoreRequired: impact };
        }
        if (impact) await rescoreImpact.deleteRecords(connection, orgId, impact.recordIds);
      }

      if (id) {
        await templateModel.update(id, orgId, {
          name, description, updatedBy: operatorId, updatedAt: nowUtc
        }, connection);
        if (rescoreImpact.scoringBasisSignature(existingQuestions) === rescoreImpact.scoringBasisSignature(normalizedQs)) {
          const changes = [];
          existingQuestions.forEach((row, index) => {
            // 旧客户端省略说明时沿用原文。只有显式传递空字符串才清空。
            if (typeof questions[index]?.scoreLabel !== 'string') return;
            const scoreLabel = normalizedQs[index].scoreLabel;
            if (scoreLabel !== (row.score_label || '')) changes.push({ id: row.id, scoreLabel });
          });
          if (changes.length) await questionModel.updateScoreLabels(connection, orgId, id, changes);
          return { id, invalidatedRecordCount: 0 };
        }
        await rescoreImpact.resetEntries(connection, orgId, id, impact?.objectiveCount || 0);
        await questionModel.removeByTemplateId(id, connection);
      } else {
        await templateModel.create(templateId, orgId, {
          name, description, createdBy: operatorId
        }, connection);
      }
      for (let i = 0; i < normalizedQs.length; i++) {
        const q = normalizedQs[i];
        await questionModel.create(generateId(), templateId, i + 1, {
          question: q.question, weight: q.weight, allowUnknown: q.allowUnknown,
          scoreLabel: q.scoreLabel,
          minValue: q.minValue, startValue: q.startValue,
          maxValue: q.maxValue, stepValue: q.stepValue, scoreOptions: q.scoreOptions
        }, connection);
      }
      return { id: templateId, invalidatedRecordCount: impact ? impact.recordCount : 0 };
    });

    if (outcome.rescoreRequired) {
      return res.json({
        status: 'rescore_required',
        impact: rescoreImpact.publicImpact(outcome.rescoreRequired)
      });
    }
    res.json({
      status: 'success',
      id: outcome.id,
      invalidatedRecordCount: outcome.invalidatedRecordCount
    });
  } catch (e) {
    if (e.code === 'authorization_forbidden') return res.status(403).json({ status: 'forbidden', message: localeCopy.copy_f048be09ae });
    if (e.code === 'objective_template_locked') {
      return res.json({ status: 'forbidden', code: e.code, message: objectiveCopy.templateLocked });
    }
    if (e.code === 'invalid_params') {
      return res.json({ status: 'invalid_params', code: 'scoring_template_questions_invalid', message: scoringCopy.templateQuestionsInvalid });
    }
    if (e && (e.code === 'duplicate' || e.code === 'ER_DUP_ENTRY' || e.code === 'not_found')) {
      const status = e.code === 'ER_DUP_ENTRY' ? 'duplicate' : e.code;
      return res.json({
        status,
        message: status === 'duplicate' ? localeCopy.copy_5f4fd990fc : safeString(e.message)
      });
    }
    res.json({ status: 'error' });
  }
});

// deleteScoreTemplate
router.post('/deleteScoreTemplate', async (req, res) => {
  try {
    const reference = req.unifiedAuthorization?.reference;
    if (!reference && !await ensureAdmin(req)) return res.json({ status: 'forbidden', message: localeCopy.copy_f048be09ae });
    const orgId = reference?.organizationId || await getCurrentOrgId();

    const id = safeString(req.body.id);
    if (!id) return res.json({ status: 'invalid_params', message: localeCopy.copy_53b7c35c3f });

    const outcome = await pool.withTransaction(async (connection) => {
      await requireOperation(connection, orgId, reference, 'delete', id);
      const [templateRows] = await connection.query(
        'SELECT id FROM score_question_templates WHERE id = ? AND org_id = ? FOR UPDATE',
        [id, orgId]
      );
      if (!templateRows[0]) return { status: 'not_found' };
      const [currentRefs] = await connection.query(
        `SELECT
           (SELECT COUNT(*) FROM clause_template_configs
             WHERE template_id = ? AND org_id = ?)
           +
           (SELECT COUNT(*) FROM score_template_order template_order
             INNER JOIN score_activities activity ON activity.id = template_order.activity_id
            WHERE template_order.template_id = ? AND activity.org_id = ?) AS cnt`,
        [id, orgId, id, orgId]
      );
      if (Number(currentRefs[0] && currentRefs[0].cnt || 0) > 0 || await rescoreImpact.referencesTemplate(connection, orgId, id)) {
        return { status: 'referenced' };
      }
      await questionModel.removeByTemplateId(id, connection);
      const removed = await templateModel.remove(id, orgId, connection);
      return { status: removed ? 'success' : 'not_found' };
    });
    if (outcome.status === 'referenced') {
      return res.json({ status: 'forbidden', code: 'scoring_template_referenced', message: localeCopy.copy_1680976116 });
    }
    if (outcome.status === 'not_found') {
      return res.json({ status: 'not_found', message: localeCopy.copy_785b6d700c });
    }
    res.json({ status: 'success' });
  } catch (e) {
    if (e.code === 'authorization_forbidden') return res.status(403).json({ status: 'forbidden', message: localeCopy.copy_f048be09ae });
    res.json({ status: 'error', message: safeString(e.message) });
  }
});

// duplicateScoreTemplate
router.post('/duplicateScoreTemplate', async (req, res) => {
  try {
    const reference = req.unifiedAuthorization?.reference;
    const admin = reference ? null : await ensureAdmin(req);
    if (!reference && !admin) return res.json({ status: 'forbidden', message: localeCopy.copy_f048be09ae });
    const orgId = reference?.organizationId || await getCurrentOrgId();
    const operatorId = reference ? reference.personId : admin.id;

    const id = safeString(req.body.id);
    if (!id) return res.json({ status: 'invalid_params', message: localeCopy.copy_53b7c35c3f });

    const duplicateId = generateId();
    const newId = await pool.withTransaction(async (connection) => {
      await requireOperation(connection, orgId, reference, 'create', duplicateId, id);
      const template = await templateModel.getById(id, orgId, connection);
      if (!template) {
        const error = new Error(localeCopy.copy_785b6d700c);
        error.code = 'not_found';
        throw error;
      }
      const questions = await questionModel.getByTemplateId(id, connection);

      const sourceName = template.name || localeCopy.copy_222c27a765;
      let name = localeFormat(scoringCopy.templateDuplicateName, [sourceName]);
      let counter = 2;
      while (true) {
        const [existing] = await connection.query(
          'SELECT id FROM score_question_templates WHERE org_id = ? AND name = ? LIMIT 1 FOR UPDATE',
          [orgId, name]
        );
        if (!existing.length) break;
        name = localeFormat(scoringCopy.templateDuplicateNumberedName, [sourceName, counter]);
        counter += 1;
      }

      await templateModel.create(duplicateId, orgId, {
        name, description: template.description || '', createdBy: operatorId
      }, connection);
      for (let i = 0; i < questions.length; i++) {
        const q = questions[i];
        await questionModel.create(generateId(), duplicateId, i + 1, {
          question: q.question, weight: Number(q.weight == null ? 1 : q.weight),
          allowUnknown: Number(q.allow_unknown || 0) === 1, scoreLabel: q.score_label,
          minValue: q.min_value, startValue: q.start_value,
          maxValue: q.max_value, stepValue: q.step_value,
          scoreOptions: scoreOptionsTool.storedScoreOptions(q.score_options_json)
        }, connection);
      }
      return duplicateId;
    });

    res.json({ status: 'success', id: newId });
  } catch (e) {
    if (e.code === 'authorization_forbidden') return res.status(403).json({ status: 'forbidden', message: localeCopy.copy_f048be09ae });
    if (e && e.code === 'not_found') {
      return res.json({ status: 'not_found', message: safeString(e.message) });
    }
    res.json({ status: 'error', message: safeString(e.message) });
  }
});

module.exports = router;
