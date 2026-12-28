'use strict';

const path = require('node:path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const pool = require('../src/config/db');
const { preparePublishedActivities } = require('../src/modules/scoring/services/publicationSummary');

async function run() {
  if (process.argv[2] === '--check') {
    await require('../src/core/models/cacheVersions').ensureReady();
    const existing = require('../src/modules/scoring/models/publicationMaterialization');
    if ((await existing.listMissing(1)).length) throw Object.assign(new Error(), { code: 'scoring_materialization_incomplete' });
    return { scoringPublicationsReady: true };
  }
  if (process.argv[2] !== '--apply') throw Object.assign(new Error(), { code: 'scoring_preparation_mode_required' });
  return { preparedScoringPublications: await preparePublishedActivities() };
}

run()
  .then(report => console.log(JSON.stringify(report)))
  .catch(error => {
    console.error('[scoring-publication]', error.code || error.name);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
