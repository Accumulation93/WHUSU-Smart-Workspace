# 2026-12-28 考核结果看板文字复核

管理人员在考核评分的结果页选择活动和筛选条件，再切换统计看板。概览保留原统计、明细、排序和导出。下表记录 `shared/locales/zh-CN/scoreDashboard.js` 中独立语言审核通过的 74 个键。示例用模拟数据，数值由两端共用的计算方法提供。

## 范围与切换

前端设计按原来的两种权限分开处理。考核结果看被评人或对象，任务完成情况看评分人及其任务。一人以两个工作角色参与时分别计数。依据见 `server/src/modules/scoring/services/participants.js` 第 6 至 9 行和 `server/src/modules/scoring/routes/results.js` 第 1527 至 1659、2125 至 2175 行。

| 键 | 定稿 | 显示条件与含义 | 状态 |
| --- | --- | --- | --- |
| label | 统计看板 | 切换控件的名称，与下方的结果展示方式区分。 | 放行 |
| scope | 当前筛选 | 仅在筛选条件缩小统计范围时显示在标题旁，概览和各看板都统计整份筛选结果。 | 放行 |
| missing | — | 不能计算的值，例如分母为 0 的比例。真实零值显示数字。 | 放行 |
| resultChanged(exporting) | 评分结果已变动，请重新查询。／评分结果已变动，请重新导出。 | 查询或导出时发生评分变动，且响应明确为 `results_changed`。exporting 省略或为假时提示查询，为真时提示导出。不能用作权限不足提示。 | 放行 |
| tabs.summary | 概览 | 两种视图默认选中，切回时仍可查看原统计。 | 放行 |
| tabs.progress | 收评进度 | 按被评对象收到的主观评分统计。 | 放行 |
| tabs.scores | 得分分布 | 只按可查看的总分统计。 | 放行 |
| tabs.records | 评分记录 | 按被评对象收到的主观评分记录数分组。 | 放行 |
| tabs.objective | 客观录入 | 有适用的客观项时可选。 | 放行 |
| tabs.scorers | 评分人 | 有任务查看权限时，查看多少人已评完。 | 放行 |
| tabs.tasks | 评分任务 | 有任务查看权限时，查看共提交了多少项任务。 | 放行 |
| tabs.comparison | 分组对比 | 当前筛选结果里有至少两组可供比较时，按同一指标比较各组。 | 放行 |
| targetTotal | 被评总人数 | 人员活动概览的 `stats.totalMembers`，包括尚未收到评分的人。 | 放行 |
| targetScored | 收到有效评分的人数 | 人员活动概览的 `stats.scoredMembers`。至少收到一条已生效的主观评分。 | 放行 |
| scoringCompleted | 已完成评分的人数 | 两类活动结果概览的 `stats.completedMembers`。按评分人计数，需要评完全部应评任务。 | 放行 |
| multipleRoles | 同一人担任多个工作角色时，按角色分别计数。 | 仅在本次统计中能够确认同一人以多个工作角色参与时出现。不能只凭姓名相同判断。 | 放行 |

概览保留原有的 4 项结果统计或 2 项任务统计，位置见小程序 `adminWorkbenchContent.wxml` 和网页 `AdminResultPanel.vue`。对象活动的前两项沿用 `scoringExtension.objectTotal`（对象总数）和 `objectScored`（已有评分的对象）。两类活动继续使用 `generated/subpackages/scoring/pages/admin/admin.js` 的 `copy_4b11a94d96`（评分记录数）。任务概览复用 `scorerTotal`（应评分人数）和 `scorerDone`（已完成人数）。这些值分别来自原视图的 `stats`，不能把已评完的人数除以被评对象总数。

## 收评进度

每个被评对象收到同一评分人以同一工作角色提交的主观评分计 1 条。已提交但暂未生效的记录仍计入收到的条数。依据见 `server/src/modules/scoring/utils/scoreCalc.js` 第 812 至 830 行。分组只统计应收数大于 0 的对象。例如 3 人各应收到 2 条，实际分别收到 2、1、0 条。

| 键 | 定稿 | 字段或示例 | 状态 |
| --- | --- | --- | --- |
| progressRate | 已收主观评分占比 | 已收 3 条，合计应收 6 条，显示 50%。 | 放行 |
| received | 已收到（条） | 合计 `submittedScorerCount`，示例为 3。 | 放行 |
| expected | 应收到（条） | 合计 `expectedScorerCount`，示例为 6。 | 放行 |
| pending | 待收（条） | 应收减已收，示例为 3。 | 放行 |
| receiptPeople | 按被评人统计 | 人员活动下方按人数统计，客观录入也适用。 | 放行 |
| receiptObjects | 按评分对象统计 | 对象活动下方按对象计数，客观录入也适用。 | 放行 |
| full | 已收齐 | 已收到全部应收记录，示例为 1 人。 | 放行 |
| partial | 收到部分 | 收到至少 1 条但仍未收齐，示例为 1 人。 | 放行 |
| none | 尚未收到 | 应收到评分，收到 0 条，示例为 1 人。 | 放行 |

## 得分分布

只统计允许显示、有最终成绩且 `finalScore` 为有效数值的结果。总分包含适用的主观和客观分数。区间按实际得分划分，不假定满分为 100。依据见 `server/src/modules/scoring/utils/scoreCalc.js` 第 945 至 978 行和 `routes/results.js` 第 1531 至 1575 行。示例为 0、74、85、暂无总分。

| 键 | 定稿 | 字段或示例 | 状态 |
| --- | --- | --- | --- |
| mean | 平均分 | 3 个可见总分的算术平均值为 53。 | 放行 |
| max | 最高分 | 示例为 85。 | 放行 |
| median | 中位数 | 排序后的中间值，示例为 74。偶数个总分取中间两项平均值。 | 放行 |
| min | 最低分 | 示例为 0。 | 放行 |
| withScore | 已有总分 | 总分可供统计，示例为 3。 | 放行 |
| withoutScore | 暂无总分 | 没有可供统计的总分，示例为 1。不能据此判断缺交。 | 放行 |
| scorePeople | 各分数段的人数 | 每根柱表示落在该段的被评人数。 | 放行 |
| scoreObjects | 各分数段的对象数 | 每根柱表示落在该段的对象数。 | 放行 |
| noScores | 暂无可统计的总分 | 结果已加载，所有行均无可统计的总分。读取失败时沿用原错误提示。 | 放行 |
| scoreRange({ low, high, last }) | `[low, high)`、`[low, high]` 或 `low` | low、high 是格式化的下限与上限。普通段如 `[0, 50)`，末段 last 为真时如 `[50, 100]`。上下限相同时只显示该分数。 | 放行 |

## 评分记录

主数字对应总览的 `stats.recordCount`。按各行 `submittedScorerCount` 分组，客观分单列。记录数不说明是否已计入最终成绩。依据见 `routes/results.js` 第 1602 至 1616 行。示例为 4 个被评对象分别收到 0、1、2、5 条主观评分。

| 键 | 定稿 | 字段或示例 | 状态 |
| --- | --- | --- | --- |
| recordTotal | 主观评分记录数 | 示例合计 8 条。 | 放行 |
| recordMeanPeople | 人均收到（条） | 主观记录总数除以被评总人数，含零记录人员，示例为 2。 | 放行 |
| recordMeanObjects | 每个对象平均（条） | 主观记录总数除以对象数，含零记录对象，示例为 2。 | 放行 |
| recordMaxPeople | 单人最多（条） | 被评人收到的最多条数，示例为 5。 | 放行 |
| recordMaxObjects | 单个对象最多（条） | 对象收到的最多条数，示例为 5。 | 放行 |
| recordNonePeople | 无记录人数 | 收到 0 条主观记录的被评人数，示例为 1。 | 放行 |
| recordNoneObjects | 无记录的对象 | 收到 0 条主观记录的对象数，示例为 1。 | 放行 |
| recordPeople | 按收到的记录数统计人数 | 每档显示被评人数。 | 放行 |
| recordObjects | 按收到的记录数统计对象 | 每档显示对象数。 | 放行 |
| bands.none | 0 条 | 每个对象收到 0 条，示例为 1 个对象。 | 放行 |
| bands.one | 1 条 | 每个对象收到 1 条，示例为 1 个对象。 | 放行 |
| bands.few | 2 至 4 条 | 包含 2、3、4 条，示例为 1 个对象。 | 放行 |
| bands.many | 5 条及以上 | 包含 5 条，示例为 1 个对象。 | 放行 |

## 客观录入

只看当前结果中的 `objectiveItems`。一项客观规则适用于两个对象时，应录入 2 项。已录入 0 分也计入已录项数。下方按 `receiptPeople` 或 `receiptObjects` 分组，只包含有客观项的被评人或对象。

| 键 | 定稿 | 字段或示例 | 状态 |
| --- | --- | --- | --- |
| objectiveRate | 客观分录入率 | 6 项中有 3 项已录入，显示 50%。 | 放行 |
| entered | 已录入（项） | 有有效分数的客观项数，示例为 3。 | 放行 |
| required | 应录入（项） | 适用的客观项总数，示例为 6。 | 放行 |
| unentered | 未录入（项） | 应录入减已录入，示例为 3。 | 放行 |
| objectiveFull | 全部录入 | 该对象的客观项均有分数，如已录入 2 项中的 2 项。 | 放行 |
| objectivePartial | 部分录入 | 已录入部分客观项，如已录入 2 项中的 1 项。 | 放行 |
| objectiveNone | 尚未录入 | 有应录的客观项，已录入 0 项。 | 放行 |

## 评分人与评分任务

只取当前可查看的 `completionBoards.departments`，汇总各部门人数或任务数后再计算比例。依据见 `routes/results.js` 第 2463 至 2476 行。只列有人未完成评分或有任务未提交的部门，按剩余数降序取前 4 个。没有剩余项时省略整个部门区。标题的 count 使用取前 4 个之前的部门数。

| 键 | 定稿 | 字段或示例 | 状态 |
| --- | --- | --- | --- |
| scorerRate | 评分人完成率 | 4 人应评分，3 人已评完，显示 75%。 | 放行 |
| scorerDone | 已完成人数 | 合计 `completedCount`，示例为 3。须评完该评分人的全部任务。 | 放行 |
| scorerTotal | 应评分人数 | 合计 `memberCount`，示例为 4。 | 放行 |
| scorerPending | 未完成人数 | 应评减已完成，示例为 1。 | 放行 |
| scorerDepartments(count) | 各部门未完成人数、未完成人数最多的 4 个部门 | 分别用于 count 为 1 至 4 和 5 及以上。 | 放行 |
| taskRate | 评分任务提交率 | 同一批人应交 10 项，已交 9 项，显示 90%。 | 放行 |
| taskDone | 已提交（项） | 合计 `submittedTotal`，示例为 9。 | 放行 |
| taskTotal | 应提交（项） | 合计 `expectedTotal`，示例为 10。 | 放行 |
| taskPending | 未提交（项） | 应提交减已提交，示例为 1。 | 放行 |
| taskDepartments(count) | 各部门未提交的任务数、未提交任务最多的 4 个部门 | 分别用于 count 为 1 至 4 和 5 及以上。 | 放行 |

## 分组对比

对比分组和指标共用本次已授权的筛选结果。平均分、已收主观评分占比、主观评分记录数、客观分录入率、评分人完成率、评分任务提交率依次复用 `mean`、`progressRate`、`recordTotal`、`objectiveRate`、`scorerRate`、`taskRate`。各项与对应看板使用相同的计算方法。横条旁的组名和职能组所属部门为原始业务数据。无可用总分或分母为 0 时不把缺失的值算作 0。

| 键 | 定稿 | 字段或示例 | 状态 |
| --- | --- | --- | --- |
| comparison.dimensionLabel | 分组方式 | 第一行选择器，设定按哪一项归组。 | 放行 |
| comparison.metricLabel | 对比指标 | 第二行选择器，确定各组比较的数值。 | 放行 |
| comparison.department | 部门 | 按当前工作角色的所属部门分组。 | 放行 |
| comparison.workGroup | 职能组 | 同名职能组按所属部门分开，并标出部门名称。 | 放行 |
| comparison.identity | 身份类别 | 与结果页筛选项同名，按当前工作角色的身份类别分组。 | 放行 |
| comparison.groupName | 对象分组 | 仅用于对象活动，按对象所属分组比较。 | 放行 |
| comparison.meanSample(n, objectMode) | `n 人有总分`、`n 个对象有总分` | n 表示组内计入平均分的数量。人员活动如“3 人有总分”，objectMode 为真时如“3 个对象有总分”。 | 放行 |
| comparison.recordSample(n, objectMode) | `n 人`、`n 个对象` | n 表示组内所有被评人或对象的数量，含 0 条记录。人员活动如“4 人”，objectMode 为真时如“4 个对象”。 | 放行 |
| comparison.ratioSample(done, total) | `done / total` | 两个数依次表示已收与应收、已录与应录、评完与应评、已交与应交。例如“3 / 5”对应 60%。 | 放行 |

## 普通端的权限与空列表

以下提示与看板分开登记。新增 5 项放在 `shared/locales/zh-CN/home.js` 的 `text`。既有的空态及重试按钮按原意使用。

| 键 | 定稿 | 触发条件与相邻操作 | 结论 |
| --- | --- | --- | --- |
| scoreTargetsDenied | 当前工作角色无权查看本次活动的评分任务。 | 普通评分的 `getRateTargets` 明确拒绝，只适用于所选活动的任务。公示和评优分别判断。 | 新增放行 |
| scorerUnavailable | 无法确认你的评分身份，请联系管理员核对工作角色。 | `getRateTargets` 返回 `invalid_scorer`。可能没有对应角色，也可能缺少部门或身份信息，详见 `routes/scoring.js` 第 558、565 行。 | 新增放行 |
| requestFeedback.roleUnavailable | 当前工作角色已不可用，请重新选择工作角色。 | `getRateTargets` 返回 `invalid_role` 时提示重新选择工作角色。 | 复用放行 |
| noVisibleTargets | 暂无可查看的评分对象 | 成功读取空名单或 `missing_rule`，不能用于表示拒绝或超时。 | 复用放行 |
| scoringPublication.noViewPermission | 无权查看考核结果 | 在公示页主动切换活动或重试时，公示查询明确拒绝。自动恢复不弹出此提示。 | 复用放行 |
| noVisibleResults | 暂无可查看的考核结果 | `getPublicResults` 成功且公示名单为空，正文和图标的读屏文字一致。明确拒绝时收起相应页签。 | 复用放行 |
| noMatchingResults | 没有符合筛选条件的结果 | 原名单有内容，用户搜索或筛选后未匹配。 | 复用放行 |
| meritList | 评优名单 | 主动重新加载评优名单，或恢复未提交的草稿时，活动已不存在或考核结果尚未公示。用作提示标题。 | 复用放行 |
| requestFeedback.unknownTitle | 操作结果待确认 | 已提交评优名单，重新读取时无法确认保存结果。不能把读取失败说成保存失败。 | 复用放行 |
| scoringPublication.notPublished | 考核结果尚未公示 | 重新加载或恢复草稿时，评优查询返回 `not_published`。 | 复用放行 |
| requestFeedback.resourceUnavailable | 这项内容已不存在或无法访问，请返回列表刷新。 | 重新加载或恢复草稿时，评优查询返回 `activity_not_found`。 | 复用放行 |
| requestFeedback.forbidden | 当前工作角色没有这项操作权限 | 评优资格被明确拒绝。若已有提交待核对，标题仍用“操作结果待确认”。 | 复用放行 |
| requestFeedback.writeResultUnknown | 暂未确认操作结果，请先刷新查看，避免重复提交。 | 重新核对已提交的评优名单时，名单条件已变化，暂时不能确认这次保存。 | 复用放行 |
| verificationAccessUnavailable | 暂时无法确认文件验签权限，请重新加载。 | `getAuditVerificationAccess` 超时、临时失败或缺失明确答复。在审核首页提示，旁边保留“重新加载”。不能将资格查询失败解释为某份文件验签失败。 | 新增放行 |
| reloadProfile | 重新加载 | 工作台已有读取错误卡的按钮，能重新查询失败的权限。 | 复用放行 |
| portalServicesUnavailable | 未能加载当前工作角色的应用权限，请重试。 | 门户首次读取 `getCurrentAuthorizationAccess` 失败，应用服务区域有独立重试按钮。 | 新增放行 |
| portalServicesStale | 应用权限未能刷新，暂时显示上次加载的入口。请重试。 | 仅在同一工作角色刷新失败且保留上次入口时使用。切换角色或被明确拒绝时不显示旧入口。 | 新增放行 |
| portal.view.authRetryAction | 重试 | 门户应用服务的权限读取失败后可单独再试。 | 复用放行 |

## 客观评分编辑

网页管理员打开客观评分编辑器时需加载人员与管理员目录。`server/src/modules/scoring/models/objectiveScores.js` 第 272 行约定返回两个数组，空数组也有效。

| 键 | 定稿 | 触发条件与相邻操作 | 结论 |
| --- | --- | --- | --- |
| objectiveScoring.loadFailed | 未能加载客观数据，请刷新后重试。 | `getObjectiveScoreOptions` 返回成功，但缺少必需的目录或目录格式错误。关闭编辑器后可重新加载。 | 复用放行 |
| objectiveScoring.forbidden | 当前工作角色没有操作权限，请切换工作角色或联系管理员。 | 服务端明确拒绝该工作角色的操作。 | 复用放行 |

## 审核审批管理

管理人员可以创建印章或审核模板但无权查看列表时，表单清空后仍需说明创建结果。小程序沿用 `generated/subpackages/scoring/pages/admin/modules/auditBehavior.js` 的已有提示。

| 键 | 定稿 | 触发条件与相邻操作 | 结论 |
| --- | --- | --- | --- |
| copy_8e51c9c0df | 印章已创建 | 服务端明确确认新建成功。只说明印章已创建，不推断人员授权状态。 | 复用放行 |
| copy_161855b67c | 印章已更新 | 编辑现有印章且服务端明确确认成功。 | 复用放行 |
| copy_e06667ae8f | 审核模板已创建 | 服务端确认创建成功，无需重新查询列表来证明创建成功。 | 复用放行 |
| copy_c0182529aa | 审核模板已更新 | 编辑现有审核模板且服务端明确确认成功。 | 复用放行 |
| home.text.noPermission | 当前工作角色无权查看 | 确认缺少列表查看权限且无可用的创建表单时，可在“审核记录”“印章列表”或“模板列表”标题下提示。不能用于权限尚未加载的情况。 | 复用放行 |

## 人数与工作角色

本次按最新用词要求调整首页、评分和评优。人数、名额和名单用“人”，选择具体任职、判断可见范围及说明历史记录时用“工作角色”。原有授权、选人标识和提交参数保持不变。下表的同名键按所在语言文件区分，`scorerUnavailable` 已在普通端权限表单列。

| 键 | 定稿 | 触发条件或示例 | 结论 |
| --- | --- | --- | --- |
| home.text.positionSuffix | 名成员 | 兼容旧计数单位，如“2 名成员”。当前人数文案用完整模板。 | 修订放行 |
| home.text.regularPosition | 工作角色 | 只读人员表姓名右侧的列标题。 | 修订放行 |
| home.format.exactQuota(value) | 需选 `value` 人 | 如“需选 3 人”，只用于人员名单。 | 修订放行 |
| home.format.maximumQuota(value) | 最多选 `value` 人 | 如“最多选 3 人”，允许少选。 | 修订放行 |
| scoringPublication.awardSelection.selectMore | 请再选 {missing} 人。 | missing 为还需选择的人数，如 1 人。 | 修订放行 |
| scoringPublication.awardSelection.selectFewer | 请取消选择 {extra} 人。 | extra 为超出人数，如 1 人。 | 修订放行 |
| scoringPublication.awardSelection.saveTooFew | 本组需选 {required} 人，请再选 {missing} 人。 | required 为 3、已选 2 时，missing 为 1。 | 修订放行 |
| scoringPublication.awardSelection.saveTooMany | 本组需选 {required} 人，请取消选择 {extra} 人。 | required 为 3、已选 4 时，extra 为 1。 | 修订放行 |
| scoringPublication.awardSelection.saveOverMaximum | 本组最多选 {required} 人，请取消选择 {extra} 人。 | 上限 required 为 3、已选 4 时，extra 为 1。 | 修订放行 |
| objectiveScoring.member | 成员身份（含获授权的管理员） | 选择录入人时，与超级管理员身份区分。 | 修订放行 |
| objectiveScoring.invalidImporter | 请至少选择一名成员或超级管理员作为录入人，并移除已失效的身份。 | 录入人缺失或所选身份已失效。 | 修订放行 |
| scoringExtension.participantScope.assignmentCount(count) | 已选 `count` 人 | 评分人或被评人名单，如“已选 3 人”。 | 修订放行 |
| scoringExtension.unavailableAssignment | 暂时无法确认的工作角色 | 既有选择缺少对应的当前资料。 | 修订放行 |
| scoringExtension.unavailableAssignmentHelp | 暂时无法确认原选人员的工作角色，请重新选择或移除。 | 原选人员仍在列表，可以重新选择或移除。 | 修订放行 |
| scoringExtension.visibilityAll | 本组织所有有效工作角色 | 选择活动对本组织的所有有效角色可见。 | 修订放行 |
| scoringExtension.visibilityAssignments | 指定工作角色 | 按工作角色指定可见范围。 | 修订放行 |
| scoringExtension.visibilityGroups.unionHelp | 当前工作角色在指定名单中或符合任意一组条件时，即可查看活动。 | 指定名单和条件组任一满足即可。 | 修订放行 |
| scoringExtension.visibilityGroups.groupHelp | 同一工作角色须满足组内所有条件。同一类选了多项时，符合一项即可。 | 限定条件组内各项的适用范围。 | 修订放行 |
| scoringExtension.visibilityGroups.noAssignments | 尚未指定工作角色 | 手动指定的名单为空。 | 修订放行 |
| scoringExtension.visibilityGroups.chooseAssignments | 选择工作角色 | 打开指定名单。 | 修订放行 |
| scoringExtension.visibilityGroups.nobodyHelp | 未设置条件，也未指定工作角色。保存后，普通用户将看不到这项活动。 | 指定范围为空且准备保存。 | 修订放行 |
| scoringExtension.visibilityGroups.invalidSelection | 部分条件或工作角色已不可用，请重新选择活动可见范围。 | 原有选择失效。 | 修订放行 |
| admin.meritScopeHelp | 人选的同一工作角色须满足身份和范围要求。部门和职能组以指定人的当前工作角色为准。 | 设置评优人选范围。 | 修订放行 |
| admin.copy_9fc4793280 | 按工作角色分别评分 | 人员活动的评分方式。 | 修订放行 |
| admin.resultScopeReferenceHelp | 部门和职能组以查看者的当前工作角色为准。 | 设置公示可见范围。 | 修订放行 |
| admin.auditSelectAssignmentsHint | 请选择审批人及其审批时使用的工作角色 | 需要指定审批人的条件。 | 修订放行 |
| admin.historicalAssignmentUnavailable | 未记录当时的工作角色 | 历史名单没有保留任职信息。 | 修订放行 |
| resultBehavior.historicalAssignmentUnavailable | 未记录评分时的工作角色 | 结果明细缺少历史任职信息。 | 修订放行 |
| score.historicalAssignmentUnavailable | 未记录评分时的工作角色 | 评分表缺少历史任职信息。 | 修订放行 |
| scorerTasks.copy_9ce810a320 | 搜索姓名、部门、身份类别或职能组 | 评分任务列表支持的 4 个搜索字段。 | 修订放行 |
| scorerTasks.historicalAssignmentUnavailable | 未记录评分时的工作角色 | 任务名单缺少历史任职信息。 | 修订放行 |

两端概览已统一使用 `targetTotal`、`targetScored`、`scoringCompleted`。原 `admin.js` 的 `copy_54f375d40f`、`copy_4adc175789`、`copy_e067049fe8` 在两个前端均已停用，删除这 3 项旧标题。

## 复核进度

独立语言复核逐项核对了 74 个看板键和 5 个新增权限提示。7 个动态函数覆盖单值、区间边界、部门数为 0、1、4、5、11、重新查询和导出，以及各组的有效总分数量、总人数或对象数、已完成量与应完成量。

`node --test scripts/score-dashboard-test.js` 的 11 项测试全部通过。另用模拟数据核对了被评人和对象两种活动的 0 分、同分、无总分以及记录数为 0、1、2、5 条的分组。分组对比核对了 4 种分组方式和 6 个指标，包含同名职能组、负分和没有总分的组。

网页截图来自本地 Chrome 测试目录 `whusu-dashboard-e2e-results-45963/web-final`。逐一核对了手机、平板、电脑三组各 36 张，共 108 张。标题、切换和各项统计在同一张卡内。示例中应评分 10 人、已完成 6 人，任务应交 40 项、已交 30 项，两种比率分别为 60% 和 75%。分组对比区分了同名职能组的所属部门，0 分、负分和无总分可分别识别。320 和 520 像素宽度下均可看到完整选项。仅多角色样例出现按角色计数的说明。

以上浏览器使用模拟数据。微信端及实体手机、平板竖屏和平板横屏未完成现场验证。
