// 由 scripts/sync-shared-modules.js 从唯一源生成，请勿直接修改；修改唯一源后重新运行 node scripts/sync-shared-modules.js --write
'use strict';

const sharedModule = Object.freeze({
  audit: {
    resubmitted: count => `其中 ${count} 份为重新提交的申请`,
    other: '签章要求未知'
  },
  venue: { title: '借用记录（条）' }
});

export default sharedModule;
