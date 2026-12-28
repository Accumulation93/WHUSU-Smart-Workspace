'use strict';

const router = require('express').Router();
const copy = require('../../../locales/zh-CN/objectiveScoring');
const { referenceFromRequest } = require('../../../core/services/authorizationReference');
const { decodeWorkbookBase64, parseWorkbookTables } = require('../../../utils/excelFile');
const model = require('../models/objectiveScores');
const { respondScoringResponse } = require('../utils/scoringPrivacy');

async function parse(reference, input) {
  await model.checkParse(reference, input);
  let tables;
  try {
    tables = await parseWorkbookTables(decodeWorkbookBase64(input.fileBase64), { preservePositions: true });
  } catch (_) {
    throw Object.assign(new Error(), { objectiveReason: 'invalidTable' });
  }
  if (tables.length !== 1) throw Object.assign(new Error(), { objectiveReason: 'singleSheet' });
  const [{ name, table }] = tables;
  const headers = (table[0] || []).map(cell => String(cell ?? '').trim());
  const rows = table.slice(1).map(row => row.map(cell => String(cell ?? '')));
  const columns = headers.map((header, columnIndex) => ({ header, columnIndex, columnKey: 'column-' + columnIndex }));
  await model.checkParse(reference, input);
  return { fileName: input.fileName, sheets: [{ name, headers, columns, rows, rowNumbers: rows.map((_, i) => i + 2) }] };
}

function handle(action, failure) {
  return async (req, res) => {
    try {
      const result = await action(referenceFromRequest(req), req.body || {});
      return respondScoringResponse(res, { status: 'success', ...result });
    } catch (error) {
      const reason = error.objectiveReason || (error.code === 'authorization_forbidden' ? 'forbidden'
        : error.code === 'ER_DUP_ENTRY' && action === model.save ? 'duplicateName' : '');
      if (!reason) {
        req.logger?.error('Objective scoring operation failed', { code: error.code });
        return respondScoringResponse(res.status(500), { status: 'error', message: copy[failure] });
      }
      const message = typeof copy[reason] === 'function' ? copy[reason](error.rowNumber, error.questionIndex) : copy[reason];
      const forbidden = reason === 'forbidden';
      return respondScoringResponse(res.status(forbidden ? 403 : 200), {
        status: forbidden ? 'forbidden' : 'invalid_params', reason, rowNumber: error.rowNumber, questionIndex: error.questionIndex, message
      });
    }
  };
}

router.post('/listObjectiveScoreItems', handle(model.list, 'loadFailed'));
router.post('/getObjectiveScoreOptions', handle(model.options, 'loadFailed'));
router.post('/saveObjectiveScoreItem', handle(model.save, 'saveFailed'));
router.post('/deleteObjectiveScoreItem', handle(model.remove, 'deleteFailed'));
router.post('/importObjectiveScores', handle(model.importScores, 'importFailed'));
router.post('/parseObjectiveScoreFile', handle(parse, 'previewFailed'));

module.exports = router;
