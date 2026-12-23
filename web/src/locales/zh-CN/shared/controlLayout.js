// 由 scripts/sync-shared-modules.js 从唯一源生成，请勿直接修改；修改唯一源后重新运行 node scripts/sync-shared-modules.js --write
'use strict';

const sharedModule = Object.freeze({
  confirmSelection: '确认选择',
  selected: '已选',
  selectedItems: count => `已选 ${count} 项`,
  listSeparator: '、',
  timeRangeUnavailable: '请选择连续可用的时段',
  start: '开始',
  end: '结束'
});

export default sharedModule;
