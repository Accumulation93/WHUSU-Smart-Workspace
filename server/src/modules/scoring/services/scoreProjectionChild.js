'use strict';

const { fork } = require('node:child_process');

// 仅传任务标识。答卷、结果、临时 JSON 和压缩缓冲区都随本次子进程退出而释放。
function launch(job) {
  return new Promise((resolve, reject) => {
    const child = fork(__filename, [], {
      execArgv: ['--max-old-space-size=384', '--max-semi-space-size=8'],
      env: { ...process.env, DB_POOL_LIMIT: '3' },
      windowsHide: true
    });
    let reply;
    let failure;
    const timer = setTimeout(() => {
      failure = 'SCORING_JOB_TIMEOUT';
      child.kill('SIGKILL');
    }, 120000);
    child.once('message', message => { reply = message; });
    child.on('error', error => { failure = error.code || error.name; });
    // 等旧进程和管道真正关闭，才允许下一次运算。
    child.once('close', code => {
      clearTimeout(timer);
      if (!failure && code === 0 && reply?.ok) return resolve(reply.metrics);
      reject(Object.assign(new Error(), { code: failure || reply?.error || 'SCORING_JOB_EXIT' }));
    });
    child.send(job);
  });
}

async function execute(job) {
  const pool = require('../../../config/db');
  try {
    if (job.publication) {
      await require('./publicationSummary').warmNextPublishedActivity();
      return;
    }
    const { saved, verified, readCount } = await require('./scoreProjection').run(
      job.id, job.org_id, { verify: Boolean(job.verify), includeCounts: true },
      require('../utils/scoreCalc').computeValidScoreMap);
    return { saved, verified, readCount, peakKiB: process.resourceUsage().maxRSS };
  } finally {
    await pool.end();
  }
}

if (require.main === module && process.send) {
  process.umask(0o077);
  // 发布切换或父进程退出时不遗留孤立计算，未完成的版本差仍在数据库中。
  process.once('disconnect', () => process.exit(1));
  process.once('message', job => {
    execute(job).then(metrics => ({ ok: true, metrics }), error => ({ ok: false, error: error.code || error.name }))
      .then(reply => process.send(reply, err => process.exit(err || !reply.ok ? 1 : 0)));
  });
}

module.exports = { launch };
