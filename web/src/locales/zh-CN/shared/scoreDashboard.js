// 由 scripts/sync-shared-modules.js 从唯一源生成，请勿直接修改；修改唯一源后重新运行 node scripts/sync-shared-modules.js --write
'use strict';

const sharedModule = Object.freeze({
  label: '统计看板',
  scope: '当前筛选',
  unknownActivity: '按活动累计',
  unknownTemplateTotal: '各模板合计',
  unknownActivityNote: '统计相关评分人在整个活动中的答题情况，可选题数含待交任务。',
  unknownTemplates: '按评分模板统计',
  unknownLimit: (scope, maxPercent) => `${scope} ≤ ${maxPercent}%`,
  missing: '—',
  resultChanged: (exporting = false) => exporting ? '评分结果已变动，请重新导出。' : '评分结果已变动，请重新查询。',
  tabs: {
    summary: '概览',
    progress: '收评进度',
    scores: '得分分布',
    records: '评分记录',
    objective: '客观录入',
    unknown: '不了解',
    scorers: '评分人',
    tasks: '评分任务',
    comparison: '分组对比'
  },

  targetTotal: '被评总人数',
  targetScored: '收到有效评分的人数',
  scoringCompleted: '已完成评分的人数',
  multipleRoles: '同一人担任多个工作角色时，按角色分别计数。',

  progressRate: '已收主观评分占比',
  received: '已收到（条）',
  expected: '应收到（条）',
  pending: '待收（条）',
  receiptPeople: '按被评人统计',
  receiptObjects: '按评分对象统计',
  full: '已收齐',
  partial: '收到部分',
  none: '尚未收到',

  mean: '平均分',
  max: '最高分',
  median: '中位数',
  min: '最低分',
  withScore: '已有总分',
  withoutScore: '暂无总分',
  scorePeople: '各分数段的人数',
  scoreObjects: '各分数段的对象数',
  noScores: '暂无可统计的总分',
  scoreRange: ({ low, high, last }) => low === high ? low : '[' + low + ', ' + high + (last ? ']' : ')'),

  recordTotal: '主观评分记录数',
  recordMeanPeople: '人均收到（条）',
  recordMeanObjects: '每个对象平均（条）',
  recordMaxPeople: '单人最多（条）',
  recordMaxObjects: '单个对象最多（条）',
  recordNonePeople: '无记录人数',
  recordNoneObjects: '无记录的对象',
  recordPeople: '按收到的记录数统计人数',
  recordObjects: '按收到的记录数统计对象',
  bands: {
    none: '0 条',
    one: '1 条',
    few: '2 至 4 条',
    many: '5 条及以上'
  },

  objectiveRate: '客观分录入率',
  entered: '已录入（项）',
  required: '应录入（项）',
  unentered: '未录入（项）',
  objectiveFull: '全部录入',
  objectivePartial: '部分录入',
  objectiveNone: '尚未录入',

  scorerRate: '评分人完成率',
  scorerDone: '已完成人数',
  scorerTotal: '应评分人数',
  scorerPending: '未完成人数',
  scorerDepartments: count => count > 4 ? '未完成人数最多的 4 个部门' : '各部门未完成人数',

  taskRate: '评分任务提交率',
  taskDone: '已提交（项）',
  taskTotal: '应提交（项）',
  taskPending: '未提交（项）',
  taskDepartments: count => count > 4 ? '未提交任务最多的 4 个部门' : '各部门未提交的任务数',

  comparison: {
    dimensionLabel: '分组方式',
    metricLabel: '对比指标',
    department: '部门',
    workGroup: '职能组',
    identity: '身份类别',
    groupName: '对象分组',
    meanSample: (n, objectMode) => objectMode ? `${n} 个对象有总分` : `${n} 人有总分`,
    recordSample: (n, objectMode) => objectMode ? `${n} 个对象` : `${n} 人`,
    ratioSample: (done, total) => `${done} / ${total}`
  }
});

export default sharedModule;
