# 2026-12-30 动态看板文案

以下是独立语言审稿记录。运行时文字取自 `shared/locales/zh-CN/`，示例数字均为模拟数据。下表中的放行只指该位置的定稿，接入和界面复核另记。场景详见[评分、审核和场地](boards-20261230-scenes.md)及[门户、日程、消息和人事](overview-20261230-scenes.md)。下表的 `audit` 和 `venue` 均为 `workflowBoard.js` 的子项。

## 考核结果

设计场景 S1 至 S4。管理员选定活动，在考核结果概览切换看板。入口位于评分记录、客观录入之后和分组对比之前，原来的独立卡片移入看板。下方保留筛选、名单、详情和导出。仅能查看任务、正在看完成情况、未读到模板或活动统计时，均不显示此入口。请求失败仍使用原页面提示和重新加载操作。

模板按编号合并，限当前筛选内的有效答卷。活动累计按本次涉及的评分人计算，含这些人给其他对象的评分、已交未生效的答卷和待交任务的可选题数。两个范围分开显示，不相加。依据见 `server/src/modules/scoring/utils/scoreCalc.js` 的 `buildUnknownRatioSummaryForTargets`、`buildUnknownRatioPolicySummary` 和 `routes/results.js` 的 `buildUnknownRatioSummary`。

本节简称 `D` 为 `scoreDashboard`，`U` 为 `scoringExtension.unknownRatio`，`admin` 为 `generated/subpackages/scoring/pages/admin/admin`。原看板其他词的含义和位置仍见 [考核看板原稿](score-dashboard-20261228.md)。

| 场景和语料键 | 定稿 | 变量、示例及显示位置 | 结论 |
| --- | --- | --- | --- |
| S1 `D.tabs.unknown` | 不了解 | 与答题选项同名。放在看板切换行，点击只切换统计内容。 | 新增放行 |
| S1 `U.results.title` | “不了解”比例统计 | 整组说明，可作读屏标题。已显示入口和比例时无需重复一行。 | 复用放行 |
| S1 `D.scope` | 当前筛选 | 缩小统计范围时沿用看板标识。 | 复用放行 |
| S2、47-43 `D.unknownTemplateTotal` | 各模板合计 | 多模板时位于圆环下方。两份模板分别为 1/10 和 1/30，合计 2/40，显示 5%。只有一个模板时在此处直接显示模板名称。只有活动行时省略总数区。 | 新增放行 |
| S2、S3、S4 `U.results.unknownCount` | 不了解题数 | 本范围实际选“不了解”的题次，如 2。 | 复用放行 |
| S2、S3、S4 `U.results.eligibleCount` | 可选“不了解”题数 | 本范围提供这一选项的题次，如 40。活动行还包含待交题次。 | 复用放行 |
| S2、47-43 `U.results.violationLabel` | 超限项数 | 只在合计大于 0 时出现一次。2 人超过累计上限、1 份超过单次上限时共 3 项。单模板时仍包含活动累计的超限项，不放到模板名下。 | 复用放行 |
| S3 `D.unknownActivity` | 按活动累计 | 仅展示接口返回的活动累计统计，不将其称为模板的“全体累计”。 | 新增放行 |
| S3 `D.unknownActivityNote` | 统计相关评分人在整个活动中的答题情况，可选题数含待交任务。 | 紧邻活动行。已交 20 题、待交 10 题均可选，选了 3 题，活动比例为 10%。 | 新增放行 |
| S3 `U.policy.summary.scorerActivityTotal({ maxPercent })` | 每人本活动累计 ≤ {maxPercent}% | 每位评分人的上限，如“每人本活动累计 ≤ 15%”。允许 0%。 | 复用放行 |
| S3 `U.results.scorerViolationLabel` | 超过上限的评分人数 | 有纳入统计的评分人时显示，下方数字使用同一批评分人。 | 复用放行 |
| S3 `D.comparison.ratioSample(done, total)` | {done} / {total} | done 为超过上限的人数，total 为此次纳入统计的人数，例如“1 / 8”。 | 复用放行 |
| S3 `D.missing` | — | 无可选题时没有可计算的百分比。有可选题且无人选时显示 0%。 | 复用放行 |
| S4、47-43 `D.unknownTemplates` | 按评分模板统计 | 有多个可统计模板时放在模板清单前。不同编号的同名模板分列，名称按原文。只有一个模板时，圆环下方已有名称，不再显示清单。 | 新增放行 |
| S4 `admin.copy_a3c996a525` | 未命名评分模板 | 模板名称为空时使用。 | 复用放行 |
| S4 `U.scopes.record` | 单次评分表 | 旧模板中限单份答卷。 | 复用放行 |
| S4 `U.scopes.scorer_category` | 同类别累计 | 旧模板中按评分人部门及身份类别累计。 | 复用放行 |
| S4 `U.scopes.all_scorers` | 全体累计 | 旧模板下全体评分人累计。仅用于此限额。 | 复用放行 |
| S4 `D.unknownLimit(scope, maxPercent)` | {scope} ≤ {maxPercent}% | scope 取上述 3 种上限名，maxPercent 为该项上限，如“单次评分表 ≤ 10%”。同类同值只列一次。 | 新增放行 |
| S4、47-43 `admin.copy_0addb950ff` | 展开 | 在“按评分模板统计”旁显示。手机超过 2 份、平板超过 4 份时可查看其余模板。若显示数字，独立展示所有可统计的模板数，例如 7。 | 复用放行 |
| S4、47-43 `admin.copy_5fd0089e2a` | 收起 | 恢复原有展示行数。活动累计和超限数字不随展开、收起而变化。 | 复用放行 |

### 任务进度与分组对比

47-37 只调整剩余任务和人数的条形颜色。47-38 保留原分组名称与指标，只有一个选项时直接展示名称。两类都只剩一项时，例如“部门”和“评分任务提交率”，两段文字在同一行用间距分开，均不作为按钮。能切换的分组或指标仍用原操作，保留原选择区域的读屏说明。

| 场景和语料键 | 定稿 | 变量、示例及显示位置 | 结论 |
| --- | --- | --- | --- |
| 47-37 `D.scorerDepartments(count)` | 各部门未完成人数、未完成人数最多的 4 个部门 | count 为仍有人未完成的部门数。1 至 4 用前者，5 及以上用后者，0 时隐藏。 | 复用放行 |
| 47-37 `D.taskDepartments(count)` | 各部门未提交的任务数、未提交任务最多的 4 个部门 | count 为仍有未交任务的部门数。1 至 4 用前者，5 及以上用后者，0 时隐藏。 | 复用放行 |
| 47-38 `D.comparison.department` | 部门 | 分组方式，按当前参与评分的工作角色所属部门统计。 | 复用放行 |
| 47-38 `D.comparison.workGroup` | 职能组 | 分组方式，原有同名职能组保留所属部门。 | 复用放行 |
| 47-38 `D.comparison.identity` | 身份类别 | 分组方式，按当前参与评分的工作角色身份统计。 | 复用放行 |
| 47-38 `D.comparison.groupName` | 对象分组 | 分组方式，限对象活动的结果。 | 复用放行 |
| 47-38 `D.mean` | 平均分 | 结果对比，仅统计有总分的成员或对象。 | 复用放行 |
| 47-38 `D.progressRate` | 已收主观评分占比 | 结果对比，已收到的条数占应收条数的比例。 | 复用放行 |
| 47-38 `D.recordTotal` | 主观评分记录数 | 结果对比，各组收到的主观记录数。 | 复用放行 |
| 47-38 `D.objectiveRate` | 客观分录入率 | 结果对比，已录入的项数占应录入项数的比例。 | 复用放行 |
| 47-38 `D.scorerRate` | 评分人完成率 | 完成情况对比，已完成人数占应评分人数的比例。 | 复用放行 |
| 47-38 `D.taskRate` | 评分任务提交率 | 完成情况对比，已交项数占应交项数的比例。 | 复用放行 |

## 审核

设计场景 A1、A2，按 47-39 修订。本人以当前工作角色打开“待我审批”，在原刷新行看申请总数和其中重新提交的份数。总数按申请去重。签章要求只在每项申请的当前步骤展示，打开详情可审批。首次读取中、加载失败、无权和没有申请时不出现统计，沿用原提示或刷新入口。依据见 `server/src/modules/audit/routes/auditUser.js` 的 `listPendingApprovals`。下表 `P` 指 `generated/subpackages/audit/pages/pendingApprovals/pendingApprovals`。

补充场景 A3。小程序手动刷新或定时读取时，如已确认当前角色无权查看列表，清空旧列表和统计，显示同一条切换工作角色的说明。自动刷新遇到短暂网络问题时保留上次刷新时间，不提示切换。只有打开具体申请才使用针对单份申请的说明。

| 场景和语料键 | 定稿 | 变量、示例及显示位置 | 结论 |
| --- | --- | --- | --- |
| A1 `P.copy_5aaf844f1e` | 待我审批 | 标题旁独立显示数量，例如 6，限本次可处理的申请。 | 复用放行 |
| A1 `P.copy_545113905f` | 刷新 | 小程序原刷新按钮。网页沿用原有 `actionRefresh`。 | 复用放行 |
| A1 `P.copy_47cd44e2ed` | 更新于 | 小程序显示最后成功读取时间，如 14:20。 | 复用放行 |
| A1 `audit.resubmitted(count)` | 其中 {count} 份为重新提交的申请 | count 为轮次大于 1 的申请数，例如 2。为 0 时不显示。不能由轮次推断本人曾经审批。 | 新增放行 |
| A2 `P.reviewOnly` | 无需签章 | 本步只需审批，仍须作出决定。 | 复用放行 |
| A2 `P.copy_49cbf30d6b` | 签名 | 本步通过时需要签名。 | 复用放行 |
| A2 `P.copy_7e6630535d` | 盖章 | 本步通过时需要盖章。 | 复用放行 |
| A2 `P.copy_a63d02480e` | 签名＋盖章 | 本步通过时两项都需要。 | 复用放行 |
| A2 `auditSigning.either` | 签名或盖章 | 至少一项，允许两项齐备。 | 复用放行 |
| A2 `audit.other` | 签章要求未知 | 当前步骤没有可识别的签章要求时，在该申请旁标明。 | 新增放行 |
| A2 `P.stepSummary(step, action, round)` | 第 {round} 轮 · 第 {step} 步 · {action} | 小程序行内示例“第 2 轮 · 第 1 步 · 签名或盖章”。网页原步骤旁单独显示 action 标签，每行只出现一次。 | 复用放行 |
| A3 `P.workContextRequiredTitle` | 需要切换工作角色 | 已确认无权查看列表时的弹框标题。 | 复用放行 |
| A3 `P.noAssignmentActionDescription` | 请切换到有审批权限的工作角色，再查看待审批事项。 | 列表提示和弹框正文相同，指明要查看的内容。 | 复用放行 |
| A3 `P.switchWorkContext` | 切换工作角色 | 打开工作角色选择页。 | 复用放行 |
| A3 `P.cancel` | 取消 | 留在当前页面，不切换工作角色。 | 复用放行 |

## 场地借用

设计场景 V1，按 47-39 修订。“我的借用”页签、由通知进入的独立页以及网页都只统计 `listMyVenueBookings` 返回的本人可读记录。标题旁显示总量，另列有记录的“使用中”“已通过”“待审批”三个状态的数量。其他状态只在列表逐条显示，仍计入总数。三个状态均为 0 时只显示总数。详情、取消和结束使用仍在原记录办理。没有完整列表或没有记录时沿用原有加载、重试和空状态。依据见 `server/src/modules/venue/routes/venueUser.js` 的 `listMyVenueBookings` 和 `web/src/runtime/venuePresentation.js` 的 `venuePhase`。下表 `B` 指 `generated/subpackages/venue/utils/venueBookingDetail`。

| 场景和语料键 | 定稿 | 变量、示例及显示位置 | 结论 |
| --- | --- | --- | --- |
| V1 `venue.title` | 借用记录（条） | 数字单列，例如总数 9。有统计时，仅保留看板内这一处“借用记录”和总数。无统计时保留原列表标题。 | 新增放行 |
| V1 `B.copy_ad310c8780` | 使用中 | 已进入借用时段。 | 复用放行 |
| V1 `B.copy_ce171a2581` | 已通过 | 审批通过且尚未进入使用中或已完成状态。 | 复用放行 |
| V1 `B.copy_8f73640107` | 待审批 | 申请还在等待审批。 | 复用放行 |
| V1 `B.copy_2220286f1c` | 已完成 | 借用已经结束。 | 复用放行 |
| V1 `B.copy_5d5af942c5` | 已驳回 | 借用申请被驳回。 | 复用放行 |
| V1 `B.copy_fd4601c1f9` | 已取消 | 借用申请已取消。 | 复用放行 |
| V1 `B.copy_4cfdf3f638` | 状态暂未确认 | 缺少可识别的借用状态，统计和列表都不推断为待审批。 | 复用放行 |

## 门户和消息中心

场景 O1，按 47-40 修订。普通成员和管理员均可在门户的待办、通知预览标题旁查看数量。两项各自读取全部有权访问的组织和工作角色，包含尚未翻到的页。评分活动在待办中按事项数计。小程序点数字可查全部组织的对应列表，原“查看全部”继续沿用已选组织范围。网页沿用原“查看全部”入口。总数为 0 或结果不完整时隐藏对应数字。通知均已读但仍有通知时，可以查看全部通知。

场景 O3，按 47-41 修订。消息中心按已选组织范围统计，默认为全部组织。把待办总量、通知的未读数和总量放回相应列表标题行，数字只读，保留批量操作。没有记录、数据不全或请求失败时不显示数字。数据来自 `listTodos.total`、`listNotifications.total` 及 `unreadCount`，见 [消息接口](../message-api.md) 和 `MessagesView.vue`。

| 场景和语料键 | 定稿 | 变量、示例及显示位置 | 结论 |
| --- | --- | --- | --- |
| O1 `messages.overview.scope` | 全部组织和工作角色 | 在第一个有数量的预览标题旁标明一次。仅有通知时放在通知标题旁。 | 新增放行 |
| O1 `portal.view.todoTitle` | 待办事项 | 与待办数量并列，例如 153。 | 复用放行 |
| O1 `portal.view.notificationTitle` | 通知 | 旁边显示未读数量和通知总数。 | 复用放行 |
| O1 `portal.view.viewAll` | 查看全部 | 保留原待办和通知入口与筛选方式。 | 复用放行 |
| O1 `portal.view.markAllRead` | 全部标为已读 | 有未读通知时保留原操作。 | 复用放行 |
| O1 `portal.view.todoCount(count)` | 共 {count} 项待办 | count 为总数，例如“共 153 项待办”。用于读屏。 | 复用放行 |
| O1、O3 `messages.overview.unread` | 未读 | 与“通知”标题或页签相邻，避免重复。指向未读数量。 | 新增放行 |
| O1、O3 `messages.overview.unreadRatio(unread, total)` | {unread} / {total} 或 0 | 4 条未读、11 条通知时为“4 / 11”，全部已读时为“0 / 11”。总数为 0 时函数可返回“0”，页面直接隐藏。 | 新增放行 |
| O1 `messages.overview.notificationLink(unread, total)` | 共 {total} 条通知，{unread} 条未读。查看全部通知 | 有通知时的读屏说明，例如“共 11 条通知，4 条未读。查看全部通知”。 | 新增放行 |
| O3 `messages.view.todos` | 待办 | 原页签、网页对应列表标题。 | 复用放行 |
| O3 `messages.view.notifications` | 通知 | 原页签，或没有相应页签、比例时的网页列表标题。 | 复用放行 |
| O3 `messages.view.currentTodos` | 当前待办 | 小程序当前范围内的待办列表标题，与数量并列。 | 复用放行 |
| O3 `messages.view.allNotifications` | 全部通知 | 小程序没有相应页签或没有比例时保留原通知列表标题。 | 复用放行 |

## 日程

场景 O2。本人或能管理日程的用户查看月历，按查看范围、搜索词和来源筛选后，在星期行上方看到所选自然月的统计。月历补齐的相邻月份日期不计入该月。跨日活动经过的每一天都计一次。点击日期仍在下方查看当天清单，周视图和日视图不变。正在读取或读取失败时不显示统计。依据见小程序 `subpackages/workspace/pages/calendar/calendar.js` 和网页 `CalendarView.vue`。

| 场景和语料键 | 定稿 | 变量、示例及显示位置 | 结论 |
| --- | --- | --- | --- |
| O2 `calendar.monthScheduleDays` | {month} 有日程的天数 {days} / {total} | month 为所选年月，days 为有日程的天数，total 为自然月天数。如“2026-12 有日程的天数 12 / 31”“2026-02 有日程的天数 0 / 28”。 | 新增放行 |
| O2 `calendar.calendarDayLabel` | {date}，{count} 项日程 | 月历日期按钮读屏，如“2026-12-03，5 项日程”。 | 复用放行 |
| O2、47-42 `calendar.scheduleCount` | {count} 项日程 | 月历右上按所选日计数，与短日期分开显示。例如“11-02”旁显示“4 项日程”或“0 项日程”。列表视图仍按所选月计数。 | 复用放行 |
| O2、47-42 `calendar.today` | 今天 | 仅作回到今天的日期导航，所选日仍按实际日期展示。 | 复用放行 |

## 人事管理

场景 O4。管理员在成员资料中搜索或筛选时，按当前工作角色有权查看且符合条件的完整名单统计。同一人身兼多岗仍只计一次。与查询、排序和批量工具相邻，数量和比例只读。任何成员状态不明、尚未取得完整名单、没有匹配成员或读取失败时不显示分布。依据见 `hrInfoBehavior.js`、`hrDirectoryControls.wxml` 及 `AdminConsoleView.vue` 的成员资料区。

| 场景和语料键 | 定稿 | 变量、示例及显示位置 | 结论 |
| --- | --- | --- | --- |
| O4 `adminPersonnel.directoryTotal` | 符合条件的成员（人） | 显示当前筛选结果的总人数，包含尚未展开的成员。如符合条件的有 18 人，已展示 10 人，这里显示 18。 | 新增放行 |
| O4 `admin.hrMembershipActive` | 在职 | 统计在职成员，包含当前无岗位的人。例 16 人。 | 复用放行 |
| O4 `admin.hrMembershipLeft` | 已离开 | 仍在此名单中的已离开成员。例 2 人。 | 复用放行 |

## 复核记录

本页共 76 行定稿，15 项新增，61 项复用，其中 10 个函数。通过本地 Node 逐项读取共享源、小程序和网页的对应值，均符合定稿。10 个函数已核对参数顺序和完整输出。另核对小程序审核、评分、场地和工作台 4 个分包中相关的 12 份语言文件，导出的文案和函数与源文件相同。

47-39 至 47-42 调整后，删除 6 个已无展示位置的新增键，分别为 `workflowBoard.audit.title`、`messages.overview` 下的 `title`、`read`、`total`、`unavailable` 和 `calendar.monthDayPeak`。`messages.overview.unread` 紧邻通知标题或页签，改为“未读”。

调整管理页标题前，与[审核首次提交提示](audit-first-submit-20261230-words.md)一起复查。`user-visible-copy-audit.js` 严格检查 1709 个文件，小程序、网页、服务端正文及提示均未发现硬编码。`copy-quality-audit.js --strict` 检查 200 个语言文件、8421 条文案值，未命中规则。工具另列的 784 个动态或聚合引用不计为已全部人工审阅。`locale-reference-test.js`、`locale-single-source-audit.js`、`sync-shared-modules.js` 和 `locale-align.js --report` 均通过。

- `shared/scoreDashboard.js` 的模拟输入中，2/40 的模板合计显示 5%，独立的 3/30 活动累计显示 10%，超限人数为 1 / 8。单模板 1/4 显示 25%，保留 0% 上限和单独的活动行。只有活动上限且分母为 0 时，比例显示“—”，不显示 0 / 0。
- `shared/workflowBoard.js` 的模拟输入中，6 份申请中有 2 份重新提交。7 条借用记录中，只列出使用中、已通过、待审批的 3 项数量。只有历史借用时总数仍在，3 项均不显示。
- `shared/messageFactsView.js` 验证了待办 153 项、未读 4 / 11。没有未读但仍有通知时，小程序门户可点，消息中心的数字只读。两项都为空、部分组织缺数或未读数超过总数时均隐藏相应的数字。
- `shared/calendarView.js` 验证了 2026 年 12 月有 12 天安排日程，12 月 3 日有 5 项，邻月 8 项没有计入这两个数。跨日活动恰在 15 日零点结束时，15 日可读为 0 项。2026 年 2 月空月显示 0 / 28。

## 网页截图复核

以下 105 张网页截图使用本地模拟数据，覆盖手机、平板和宽屏三档浏览器窗口。简化前 47 张，简化和复测期间 58 张。`whusu-` 开头的文件夹在本机临时目录下。

### 简化后的页面

- 47-37、47-38 共 15 张，见 `tmp/score-incremental-lab/per-target-44f487f4/after-page/boards-37-38/results`。320、768 和 1024 像素宽的页面均可读出 3 人、1 人未完成，8 项、2 项任务未交。唯一的“部门”和“平均分”在同一行，均为静态文字。只有一项能切换时，另一项保留原标签。
- 47-39 共 10 张，见 `whusu-boards-compactFinal-41f0f056d29c47e8bf2a84214aaf5f48`。在 320、375、393、768 和 1280 像素宽的页面上，“待我审批”旁显示 10 及其中 2 份重新提交的说明，保留刷新。借用 7 条，使用中、已通过、待审批各 1 条，已完成的记录在列表显示。393 像素宽时可看全“结束使用”。
- 47-40 至 47-42 共 12 张，见 `tmp/ui-inspection/boards-web/inline1`。门户“待办事项”旁标明全部组织和工作角色，通知旁为“未读 42 / 105”。消息中心选定组织后的待办总数和通知“未读 2 / 7”在各自列表上方。月历显示“2026-11 有日程的天数 12 / 30”，右侧“11-02”旁标明“4 项日程”。
- 47-40、47-42 补看 `tmp/ui-inspection/boards-web/inline-final` 下的 6 张截图。切换到 11 月 5 日后，右侧显示“11-05”和“3 项日程”。待办读取不完整时，组织范围移至通知标题旁，未读为 0 时显示“0 / 3”。首批模拟数据仍给通知行标了未读红点。更正模拟行状态后，复看 `inline-final2` 下的 3 张 `partial-portal.png`，均与未读数量相符。
- 47-43 先看 `tmp/score-incremental-lab/per-target-44f487f4/after-page/results-fix/unknown/measure` 下的 7 张，再看同级 `review` 下的 5 张。将单模板名称移至圆环下方，避免把它当作超限项数的标题。8 个模板收起时，320 像素宽预览 2 个，520 像素宽预览 4 个。展开后均可看全 8 个。“展开”和“收起”用相同位置。520 像素宽时可完整读到一行“可选‘不了解’题数”。

### 调整前的 47 张截图

以下记录保留初次检查和发现的问题。审批、场地、门户、消息和月历的最终展示以上方简化后的记录为准。

- 考核结果两次共 12 张，见 `whusu-score-boards-4197/{first,redo}/results` 下的 `unknown-panel.png` 和 `unknown-activity.png`。首轮总比例与活动比例容易混淆。复看第二轮，“各模板合计”10% 对应 3/30，“按活动累计”9% 对应 9/100。每人上限 15%，警示色标在超限项数和超过上限的评分人数 1 / 8 上，各条长度直接反映实际比例。仅有活动且无分母时显示“—”。
- 审核和场地首轮 6 张，见 `whusu-boards-screens-59ff4f643c0f47d080414edb4cf18b59`。待审批 10 份，其中 2 份重新提交，5 种签章要求的数字相加为 10。借用 7 条，6 种状态的数字相加为 7。首轮“借用记录”与统计标题相邻重复，已退回调整。
- 审核和场地补拍 10 张，见 `whusu-boards-screens4-60f7b942a4b448c8bb6c52f08ab2e696`。两页分别复看 320、375、393、768 和 1280 像素宽的截图。签章要求与申请步骤的标签一致，“借用记录（条）”只出现一次。
- 门户和消息中心 6 张，见 `tmp/ui-inspection/boards-web/styled`。门户可见全部组织和工作角色的待办 153 项，未读通知 42 / 105。切到消息中心选定组织后，通知总数 7 条，未读 2 条，已读 5 条。
- 门户和消息中心长数字 6 张，见 `tmp/ui-inspection/boards-web/styled2` 下的 `narrow-portal.png` 和 `narrow-messages.png`。在 320、520 和 900 像素宽时均能看全待办 12405 项、未读 3735 条、已读 8298 条和总数 12033 条。
- 日程 3 张，见 `tmp/ui-inspection/boards-web/initial`。所选年月 2026-11 显示有日程的天数 12 / 30、单日最多 4 项，与 11 月 2 日的 4 项日程一致。
- 人事 4 张，见 `whusu-hr-boards-4199`。3 档常规宽度均显示符合条件的 75 名成员，其中在职 63 人、已离开 12 人。320 像素宽时，在职 1000 人、已离开 24 人、总计 1024 人均完整显示。

## 小程序截图复核

以下路径均相对于 `tmp/ui-inspection/pass47/`。微信开发者工具截图使用本地模拟数据。

- 首轮 `wx/metric-1.png` 与 `wx/r1/unknown.png` 两张独立控件图未加入导航栏，顶部标题与手机状态栏挨得过近，部分页签受到胶囊遮挡。
- 在 `full/v2` 复看评分入口和 7 个页签，共 8 张。完整页面的导航和页签不再相互遮挡。“不了解”在客观录入与分组对比之间，合计为 10%，按活动累计为 9%。
- 在 `practical/v1` 复看 5 张。审批总数 10 份，其中 2 份重新提交。借用总数 7 条，使用中、已通过、待审批各 1 条。通知显示“未读 2 / 7”，月历显示 11 月 2 日有 4 项日程。在 `practical/v2/unknown-8.png` 可见 8 份模板的总数和“展开”。
- 在 `review/many` 复看 4 张。只有 1 个模板时，圆环下直接显示“学员互评”，0/20 对应 0%。8 个模板合计为 12/160，显示 7.5%。展开后按钮变为“收起”，收起后回到“展开”。标题和累计数字未变。另在 `review/areas` 复看待审批、借用、通知和月历共 5 张，结果与上一轮相符。
- `review/areas/portal.png` 显示待办 5 项、全部组织和工作角色、通知未读 2 / 7。“查看全部”与“全部标为已读”均可辨认。截图左边仍可见一条相邻页面的窄边，已告知实施人员。

上述微信截图未覆盖全部页面和最终交互。实体手机、Pad 竖屏和横屏未完成现场验证。

## 47-48 小程序管理页标题

在 `tmp/ui-inspection/pass47/hrcheck/verify/full.png` 中，“人事信息”页签下有一张同名卡片，卡内没有操作。“成员资料”下已有导出和筛选入口。以下 9 处复用原词，语言放行。只调整标题卡的显示条件，不改页签、表单、权限或提示，也不计入前述 76 行看板定稿。

已核对 `adminWorkbenchBehavior.js`、`adminWorkbenchContent.wxml`、`adminWorkbenchAudit.wxml`、`hrDirectoryControls.wxml` 和 `identityManager.wxml`。未注明模块的键来自 `generated/subpackages/scoring/pages/admin/admin.js`。以下标题均无插值。只有一个可见页签时，用户仍可从表单或列表标题辨认内容。

| 位置与页签原词 | 标题卡的显示条件 | 保留的标题和操作 | 结论 |
| --- | --- | --- | --- |
| 人事信息 `copy_166a418985` | 能切换栏目，或成员资料下有新增、导入或检查工具时，保留“人事信息” `copy_eb65126cfe`。 | 成员资料 `copy_86937eac2b`、通讯录 `contactDirectory.title`、认证设置 `copy_1e4c43d5d1`。新增成员 `copy_7e9a5945ed`、导入表格 `copy_47f9d64667`、检查基础资料一致性 `hrIntegrityCheck` 按权限显示。导出成员资料 `copy_b26bdbb604` 仍在成员资料区。 | 按需保留 |
| 资料模板 `copy_a0d495faa0` | 去掉单独的“资料模板”标题卡，删除失去引用的 `copy_7cab7f5321`。 | 当前资料模板 `copy_3dea97848e`、资料模板 `copy_a0d495faa0`。 | 去重 |
| 评分模板 `copy_5a49161fd7` | 去掉同名卡片。 | 新建评分模板 `copy_f288d821cd`、编辑评分模板 `copy_eab3f6240f`、评分模板列表 `copy_c0ad13da27`。 | 去重 |
| 部门管理 `copy_c15260b37c` | 去掉同名卡片。 | 新增部门 `copy_81888e3e1d`、编辑部门 `copy_c97f4e1c21`、部门列表 `copy_ca89208b18`。 | 去重 |
| 职能组 `copy_303b7a8611` | 去掉同名卡片。 | 新增职能组 `copy_8860e9ad76`、编辑职能组 `copy_a530f9158a`、职能组列表 `copy_26fc004670`。 | 去重 |
| 电子印章 `copy_8ef1f4695c` | 去掉单独的“电子印章管理” `copy_82f17ccbef`。 | 新建印章 `copy_a44e21b978`、编辑印章 `copy_211047f590`、印章列表 `copy_2ed0eb7de9`。 | 去重 |
| 管理员 `copy_72d3c6f7c2` | 可查看管理员且能新增或导出时保留。 | 新增管理身份的按钮 `copy_a6b6f71690` 和表单 `copy_632d07e81f` 各用原键。保留导出管理员目录 `copy_49a7fb10d7`、编辑管理身份 `copy_13fbac1d6c`。超级管理员看到“可管理的管理员” `copy_6c56cd8336`，其余看到“管理员列表” `copy_af99ad1b75`。 | 按需保留 |
| 审核记录 `copy_be547ba4c7` | 仅在能使用“按状态筛选” `copy_bff094c480` 时保留。 | 申请列表 `copy_a0f9ac898a`。没有查看权限时，在列表下显示“当前工作角色无权查看” `home.text.noPermission`。 | 按需保留 |
| 身份类别 `copy_38f7aca35c` | 仅在能按“工作角色性质” `identityNatureRelations.nature` 筛选时保留“身份类别管理” `copy_2079e402f3`。 | 保留“身份类别列表” `copy_88898b98bf`。关联功能未启用时，列表前保留“工作角色性质与身份类别的关联功能尚未开放。请稍后再试。” `identityNatureRelations.configurationNotEnabled` 和“重新加载” `adminPersonnel.dictionaryRetry`。 | 按需保留 |

整个功能无法进入时仍显示“暂时无法管理此功能” `managementUnavailableTitle` 和“请稍后重新进入，或切换到有管理权限的工作角色。” `managementUnavailableHint`。

微信开发者工具复拍见 `tmp/ui-inspection/pass47/hrfinal/after/`。在 `top-0.png` 中，“人事信息”页签下直接显示“成员资料”，导出和筛选仍在。75 人中在职 63 人、已离开 12 人。`top-1.png` 与 `top-2.png` 的页签下分别是“部门列表”和“职能组列表”。`top-3.png` 显示关联功能未启用，提示与列表之间仍有一张无操作的“身份类别管理”卡，由此补审第 9 项。

第 9 项调整后，在 `tmp/ui-inspection/pass47/hrlook/tabs/` 复看 `top-0.png` 至 `top-3.png` 共 4 张。成员资料仍为 75 人，部门、职能组、身份类别各显示 2 条记录。未启用关联时，提示和“重新加载”之后直接显示“身份类别列表”，重复标题已消失。另在 `tmp/ui-inspection/pass47/emptyviews/hr/identity-filter.png` 确认启用关联后仍保留“身份类别管理”和“工作角色性质”筛选行。

9 处共核对 48 个原键。移除独立的“资料模板”标题卡后，前端 `admin.js` 中只有 `copy_7cab7f5321` 失去引用。页签和列表均取 `copy_a0d495faa0`。服务端 `adminPermissions.js` 的同名键是权限项“人事模板”，仍有调用，保留原值。仅删除前端这一行后，`copy-quality-audit.js --strict` 检查 200 个语言文件、8420 条文案值，命中从 1 条降为 0 条。另列的 782 个动态或聚合引用未计作逐项复核。

同步后再查 47 个保留键，均与原稿相符。51 个共用模块和 96 个语言文件副本一致，19 个网页语言文件没有独立存文。重新检查 1709 个文件及三端的提示和引用，均通过。

## 47-53 网页成员详情入口

人事信息的成员列表中，有权读取成员资料的管理员可从成员行打开详情。成员标识取 `row.hrId` 或资料列表返回的 `row.id`，传给 `getHrPersonDetail`。仅查看资料不要求有账号管理权限。原有账号操作仍按权限及该成员的账号信息显示。

以下 4 个原词均无插值，复用放行。已核对 `AdminConsoleView.vue`、`HrPersonDetail.vue` 和 `server/src/core/routes/hrProfile.js`，不新增提示。

| 位置 | 定稿 | 共享语料键 | 显示条件 |
| --- | --- | --- | --- |
| 成员行按钮及打开后的弹窗标题 | 成员详情 | `web.admin.memberDetailTitle`，网页引用 `copy.admin.memberDetailTitle` | 同时适用于查看和编辑。仅有资料阅读权限时也能打开，标题不承诺可以修改资料或账号。 |
| 只读资料的空值 | 未填写 | `contactDirectory.blankValue` | 只用于有权查看且未填写的字段。 |
| 弹窗底部 | 保存 | `generated/subpackages/scoring/pages/admin/admin.copy_71db23a36b` | 资料加载成功且存在可写字段时显示。已离开成员的资料只读。 |
| 详情读取失败后的按钮 | 重试 | `contactDirectory.retry` | 再次读取此人的详情。 |

网页复核使用本地模拟数据。已查看 `%TEMP%/whusu-47-member-entry-C36XEB/results/` 下手机、平板、电脑三档的 `read-list.png`、`read-detail.png` 和 `after-save.png`，共 9 张。两名同名成员各有“成员详情”按钮，第二名成员的只读详情中没有“保存”。可编辑成员的详情中有 1 个可写字段和“保存”按钮。两种资料详情中均未出现账号操作。

## 47-55 成员资料中的账号状态

在网页 `tmp/ui-inspection/pass47/audit/hr-54-read-list.png` 中，仅有资料查看权限的管理员看到 2 名成员，二人均显示橙色“账号状态暂未确认”。这里没有查询账号的权限。小程序和网页均应隐藏此标签，若没有其他信息，连同空行一起隐藏。其余已授权的成员信息、在职状态、资料审核状态及详情入口照常显示。

已核对 `server/src/core/models/hrAuthorization.js` 的 `governanceDirectory`、小程序 `authPersonnelBehavior.js`、`hrInfoBehavior.js`、`adminWorkbenchContent.wxml` 和网页 `AdminConsoleView.vue`、`HrAccountGovernance.vue`。同一份目录中，不同成员的账号查看权限可能不同。成功取得目录时，仅有成员基本资料且未授予账号查看权限的行不显示账号标签。授权范围内的账号状态无法确认时，保留原有提示。

下表采用 `generated/subpackages/scoring/pages/admin/modules/authPersonnelBehavior.js` 的 6 个原词，均无插值，复用放行。列表和详情对同一人应显示相同的状态。

| 账号情况 | 定稿 | 语料键 | 说明 |
| --- | --- | --- | --- |
| 有权查看，状态暂不可用 | 账号状态暂未确认 | `accountStateUnknown` | 状态值无法识别，或账号信息读取失败但仍有成员资料可显示。 |
| 账号目录明确此人没有账号 | 未创建账号 | `accountNotCreated` | 不根据未绑定微信、缺失字段或读取失败推断。 |
| 已有账号，尚待认证 | 待认证 | `accountPendingVerification` | 账号已存在，状态为 `pending_verification`。 |
| 已认证 | 账号正常 | `copy_8e4abe3d58` | 账号状态为 `verified`。无须绑定微信。 |
| 冻结 | 已冻结 | `copy_f6eb285e87` | 账号状态为 `frozen`。网页详情原键 `copy_ddaba44b59` 同为“已冻结”。 |
| 要求恢复 | 待恢复账号 | `copy_16399ef078` | 账号状态为 `recovery_required`。 |

对照调整前的 `tmp/ui-inspection/pass47/audit/hr-54-*.png` 6 张截图，复核了 `%TEMP%/whusu-47-member-entry-mAv3rY/results/` 中手机、平板、电脑三档的 `read-list.png` 和 `read-detail.png` 共 6 张截图。仅有资料读取权限时，2 名同名成员各有“成员详情”入口，列表和详情均无橙色账号提示。第二名成员的详情包含 2 项只读资料，保留“关闭”，未显示“保存”或账号操作。此组截图未覆盖账号目录读取失败、其他授权组合及按账号状态搜索。

## 47-57、47-58 账号状态搜索、筛选和详情

小程序成员资料的搜索和高级筛选只匹配该管理员能看到的账号状态。允许查看且状态未知的成员仍可按“账号状态暂未确认”筛出。仅有成员资料权限时，搜索姓名等其他资料不受影响。目录中没有任何可见账号状态时，隐藏账号状态搜索选项及筛选行，清除已失效的账号筛选条件。

已核对 `adminUtils.js`、`hrInfoBehavior.js` 和 `hrDirectoryControls.wxml`。下表均为无插值的原词，复用放行。`admin` 取自 `generated/subpackages/scoring/pages/admin/admin.js`，`adminUtils` 取自同目录的 `modules/adminUtils.js`。

| 位置 | 定稿 | 语料键 | 适用情况 |
| --- | --- | --- | --- |
| 搜索范围 | 全部基本信息 | `adminUtils.hrSearchAllCore` | 含可见的账号状态，不搜索隐藏的状态标签。 |
| 搜索范围 | 账号状态 | `adminUtils.hrSearchAccountStatus` | 只搜可见账号状态。 |
| 高级筛选 | 账号状态 | `admin.hrAccountStatus` | 可以选择多个状态。 |
| 筛选项 | 账号正常 | `adminUtils.hrAccountActive` | 已认证。 |
| 筛选项 | 待认证 | `adminUtils.hrAccountPendingVerification` | 已有账号，等待认证。 |
| 筛选项 | 需要恢复账号 | `adminUtils.hrAccountRecoveryRequired` | 对应成员行的“待恢复账号”。 |
| 筛选项 | 账号已冻结 | `adminUtils.hrAccountFrozen` | 对应成员行的“已冻结”。 |
| 筛选项 | 未创建账号 | `adminUtils.hrAccountUnbound` | 账号目录已确认没有账号。 |
| 筛选项 | 账号状态暂未确认 | `adminUtils.hrAccountUnknown` | 有权查看，暂时无法确认。 |

网页成员列表和详情复用 47-55 的 6 个状态原词。已核对 `hrAuthorization.js` 返回的账号状态和账号标识。当状态是 `pending_verification` 时，只有账号目录明确返回 `accountId` 为空字符串才显示“未创建账号”。有效标识对应“待认证”。有权查看但缺少标识字段或值为 `null` 时，显示“账号状态暂未确认”。无权查看时沿用 47-55 的隐藏规则。

独立复查时，用本地 Node 调用网页 `hrAccountState.js`，11 组输入得到预期的 6 种状态。小程序 `adminUtils.js` 用 3 名模拟成员分别验证无权查看、状态未知及账号正常，9 项搜索和筛选断言通过。搜索“账号状态暂未确认”只匹配有权查看但暂时未知的成员。无权查看账号的成员仍可按姓名查到。

复看 `%TEMP%/whusu-47-member-entry-5uizKC/results/` 下手机、平板、电脑三档的 `states-list.png` 与 `states-detail.png`，共 6 张。第一名成员在列表和详情均显示“未创建账号”。第二名已有账号，显示“待认证”。平板列表中，缺少标识与标识为 `null` 的两人均显示“账号状态暂未确认”。

## 47-59 成员资料没有搜索结果

调整前的微信开发者工具截图见 `tmp/ui-inspection/pass47/lastcheck/hr/`。在 `hr-scope.png` 中原有 3 人，`search-hidden.png` 搜索“账号状态暂未确认”后为 0 人，错误显示“暂无成员资料”。`search-by-name.png` 按姓名查到 1 人，`search-without-term.png` 清空关键词后恢复 3 人。此时可改关键词或重置筛选，成员资料仍然存在。

以下 3 条均无插值，复用放行。`admin` 取自 `generated/subpackages/scoring/pages/admin/admin.js`。只依据当前工作角色有权查看的目录判断，不据此断言整个组织无人。

| 位置 | 定稿 | 语料键 | 显示条件 |
| --- | --- | --- | --- |
| 小程序和网页结果列表 | 没有符合筛选条件的成员 | `admin.copy_e1c977eb9b` | 筛选前有成员，搜索或筛选后没有匹配项。 |
| 小程序成员资料 | 暂无成员资料 | `admin.copy_e4b2684dfe` | 可读目录已完整加载，筛选前就是 0 人。 |
| 网页人事信息 | 暂无成员 | `web.admin.memberEmpty` | 可读目录加载成功，筛选前就是 0 人。 |

复核小程序 `hrInfoBehavior.js` 的成员资料和账号目录两条读取路径，均在筛选前判断是否有成员。`adminWorkbenchContent.wxml` 仅在加载结束、目录完整且没有权限提示时选择空列表文字。网页 `AdminConsoleView.vue` 已分别判断原名单与搜索结果。使用 Vue 编译并渲染现有空列表分支，6 种本地模拟情况通过，包括 3 人筛选后为 0 人、原名单为空、匹配 1 人、读取失败、首次加载和重新加载。

调整后复看 `tmp/ui-inspection/pass47/emptyviews/hr/` 的 7 张微信成员截图。搜索不可见的账号状态后，提示改为“没有符合筛选条件的成员”。按姓名和“在职”各查到 1 人，清除关键词恢复 3 人。原名单为空的 `empty-directory.png` 显示“暂无成员资料”。网页 `tmp/ui-inspection/pass47/audit/` 下 `hr-59-hr.people.read.png` 与 `hr-59-auth.accounts.read.png` 也都显示“没有符合筛选条件的成员”。

## 47-60 人事目录和操作预览读取失败

在 `tmp/ui-inspection/pass47/audit/hr-59-offline.png` 中，管理员进入人事信息，账号目录断网，页面提示“暂未确认操作结果，请先刷新查看，避免重复提交。”此时用户仅查看名单，没有发起提交。

核对了 `server/src/core/routes/hr.js`、`shared/apiContracts.js`、`shared/responseFeedback.js` 和两端的 `api.js`。读取 `listHrInfo`、`listHrGovernance` 和 `listHrProfileAdminData` 失败时可复用同组提示。整份名单未加载时应说明加载失败。仅资料可见、账号信息未加载时另有专用说明。已明确的登录、权限、业务拒绝等提示优先。

下表均为无插值的原词，复用放行。`admin` 取自 `generated/subpackages/scoring/pages/admin/admin.js`，`hrInfo` 和 `authPersonnel` 分别取自同目录 `modules/hrInfoBehavior.js` 和 `modules/authPersonnelBehavior.js`。

| 场景 | 定稿 | 语料键 | 使用范围 |
| --- | --- | --- | --- |
| 通用读取失败 | 暂时无法加载，请稍后重试 | `requestFeedback.readFailed` | 网页读取名单时断网、服务异常，小程序单独读取账号目录失败且原因未明确。 |
| 确认读取超时 | 加载超时，请重试 | `requestFeedback.readTimeout` | 仅适用于已确认超时的读取。 |
| 网页失败后的按钮 | 重新加载 | `adminPersonnel.dictionaryRetry` | 再次请求目录。 |
| 小程序成员列表 | 成员列表未能加载，请重试 | `hrInfo.copy_838181f305` | 读取基础成员列表失败，沿用原提示。 |
| 小程序成员资料 | 成员资料未能加载，请重试 | `hrInfo.copy_530e6c15c0` | 读取资料失败，沿用原提示。 |
| 小程序部分读取失败 | 账号信息未能加载，已显示的成员资料仍可查看。 | `admin.copy_f2dd354103` | 已显示可查看的成员资料，账号补充信息读取失败。 |
| 账号认证信息 | 账号认证信息未能加载，请重试 | `authPersonnel.copy_e58fa637eb` | 保留在账号认证信息专用位置。小程序 `hrInfo.copy_e58fa637eb` 的原值是“请稍后重试”，不单独用于解释整份名单未加载。 |
| 删除前检查 | 删除前检查未能完成，请重试 | `hrInfo.hrDeletionPreviewFailed` | `previewHrMemberDeletion` 尚未进入删除确认。 |
| 更正前预览 | 无法确认修改姓名和学号会影响哪些组织，请重试。 | `hrInfo.personCorrectionPreviewFailed` | `previewPersonIdentityCorrection` 尚未进入修改确认。 |

已对照 `hrMemberDeletionService.js`、`personGovernance.js` 及小程序调用，两项预览可使用通用读取失败和超时提示。能明确是哪项检查时保留原有专用说明。实际删除、修改、合并或保存请求发出后若结果不明，继续使用相应写入提示，不引导直接重试。

复核小程序 `authPersonnelBehavior.js` 的目录读取与 `hrInfoBehavior.js` 的异常处理，两处均已引用 `requestFeedback.readFailed`。本地 Node 调用共享的 `isReadOnly` 和 `feedbackText`，用 3 个目录和 2 个预览接口分别验证读取失败、读取超时、服务异常、无权限和登录失效，共 25 项。另以 5 个写入接口名验证结果不明时仍提示先核对，合计 30 项均符合预期。测试未发出实际请求。

同步后再核对两端各 10 个接口，读取与写入的分类均与共享源一致。复看 `tmp/ui-inspection/pass47/directory/` 下 `hr-60-*.png` 共 6 张。网页手机、竖屏平板、横屏三档断网时均显示“暂时无法加载，请稍后重试”和“重新加载”。恢复后均显示 1 名成员及“账号正常”，原提示消失。另核对 `networktest/directory/` 下 4 张微信截图，断网与超时分别显示对应的加载提示，成功时名单为 3 人。

## 47-61 小程序成员目录重新加载

在 `tmp/ui-inspection/pass47/networktest/dismiss/` 中，`open.png` 显示账号目录首次读取失败的提示。`after-dismiss.png` 和 `lower.png` 显示关闭弹框后列表为空，页面仅有搜索、筛选与返回入口，缺少重新读取名单的按钮。

成员资料和仅账号目录均可复用以下原词，均无插值，语言放行。失败原因仍由原弹框说明，不再增加一段提示。正常空目录和搜索无结果沿用 47-59。

| 位置 | 定稿 | 语料键 | 操作和显示条件 |
| --- | --- | --- | --- |
| 原失败弹框 | 关闭 | `common.actions.close` | 仅关闭弹框，不自动发出请求。保留 47-60 的原有失败原因。 |
| 结果列表内 | 重新加载 | `adminPersonnel.dictionaryRetry`，小程序引用 `localeCopy.dictionaryRetry` | 首次读取失败且没有可展示的成员时出现。点击后重新读取当前目录，保留原搜索和筛选条件。正在加载时不可重复点击，恢复后隐藏。 |

复核 `tmp/ui-inspection/pass47/recover/retry/` 下两组共 6 张微信开发者工具截图。仅账号和成员资料两种场景均先显示“暂时无法加载，请稍后重试”。关闭弹框后，原列表处可见“重新加载”。恢复后两组都显示“共 3 人”，按钮消失。

## 48-13 待我审批列表中的重新提交轮次

复核网页 `AuditPendingView.vue`、小程序 `pendingApprovals.js` 和 `pendingApprovals.wxml`，沿用 A1 的重新提交数量与 A2 的签章名称。网页先显示轮次，接着显示当前步骤及签章要求。三者是独立标签，不另拼接。小程序原有整行文字保留。以下原词复用放行。

| 位置 | 定稿 | 语料键 | 变量及显示条件 |
| --- | --- | --- | --- |
| 网页待办行 | 第 {order} 轮 | `submissionDetail.roundNumber(order)` | order 取申请轮次，转为数字后必须为大于 1 的整数，如“第 2 轮”。首轮、缺失和无效值均省略，规则与 `shared/workflowBoard.js` 的数量说明一致。 |
| 网页步骤 | 第 {order} 步 | `submissionDetail.stepNumber(order)` | order 是当前步骤的正整数序号，如“第 1 步”，与申请轮次分别取值。 |
| 网页步骤无有效序号 | 审批步骤 | `submissionDetail.copy_265568fe85` | 无变量，不推断为第一步。 |
| 小程序待办行 | 第 {round} 轮 · 第 {step} 步 · {action} | `pendingApprovals.stepSummary(step, action, round)` | 轮次、步骤和签章要求由待办记录提供，如“第 2 轮 · 第 1 步 · 盖章”。保留首轮显示。 |

核对本地 Chrome 截图共 14 张。`whusu-48-reader-oEVCQw` 的 320、390、768、1280 像素整页图中，10 份申请只有第 3、6 行标有“第 2 轮”，与“其中 2 份为重新提交的申请”一致。`tmp/ui-inspection/pass48/web-notice/boardafter/` 的 5 种宽度各有 2 张行截图，另一组样例分别显示“第 2 轮”和“第 3 轮”，步骤、盖章及无需签章均完整。小程序本项只核对原有引用和参数。

## 48-10 审批遭拒后的申请详情

适用于审批人在申请详情执行普通通过或驳回。根据 `server/src/modules/audit/routes/auditUser.js` 的 `approveStep` 与 `rejectStep`，原步骤已结束和权限不足都可能返回 `forbidden`。只凭这次拒绝，无法认定某人已办理、当前角色无权或整份申请已经办结。收到明确的 `forbidden`、`invalid_state` 或 `state_changed` 后只读核对一次同一申请，禁止自动重复审批。

以下原词按具体场景复用放行，均无插值。原申请状态、轮次、步骤各自保留位置。整份申请进入下一步后，上一环节已处理和申请仍在审核中可以同时成立。

| 位置 | 定稿 | 语料键 | 适用条件 |
| --- | --- | --- | --- |
| 原步骤已明确处理 | 这一步已处理，本次操作未重复执行。请核对审批记录。 | `submissionDetail.approvalAlreadyHandled` | 同一申请、同一轮次、原步骤编号均匹配，原步骤明确为通过或驳回，且 `processedContextSnapshot.bypassedStep !== true`。同时核对相应事件，排除进度中已标明的跳过步骤。只说明这一步，不推断经办人。 |
| 网页申请状态 | 审核中、已通过、已驳回、已撤回 | `auditVerification.text.status.in_progress`、`auditSigning.roundStates.approved`、`auditSigning.roundStates.rejected`、`auditSigning.withdrawn` | 只展示最新申请的实际状态。撤回、改轮、步骤变化本身均不足以证明原步骤已办理。 |
| 流程中的步骤 | 处理中、未到达、已终止 | `auditSigning.processing`、`auditSigning.future`、`auditSigning.stopped` | 依原进度逐步显示，保留新旧轮次。 |
| 网页跳过步骤 | 已跳过 | `web.audit.stepStatusLabels.skipped` | 仅用于明确跳过的普通步骤。 |
| 超管直接通过时跳过的步骤 | 超管直接通过，此步骤未办理 | `approvalDirect.audit.bypassedUntilDirectDecision` | 步骤被直接跳过，不显示“这一步已处理”。 |
| 原步骤未变且仍可审批 | 本次操作未通过，请核对页面内容。仍无法完成时，请联系管理员。 | `requestFeedback.writeRejected` | 仅在没有更具体拒绝原因时使用。原请求仅返回 `forbidden`，重新读取后若原步骤仍待审批且 `canApproveCurrentStep` 为真，不称当前角色无权。申请、步骤及附件都未变时保留原草稿。 |
| 确认无权限 | 当前工作角色没有这项操作权限 | `requestFeedback.forbidden` | 仅用于确无权限。明确需要切换角色时，按原有工作角色指引处理。 |
| 确认工作角色不符 | 当前工作角色无法执行此操作。请切换到要求的组织和工作角色后重试。 | `submissionDetail.workContextRequiredDescription` | 已确认要求其他组织或工作角色，保留原切换入口。 |
| 重新读取时无权查看或找不到申请 | 这项内容已不存在或无法访问，请返回列表刷新。 | `requestFeedback.resourceUnavailable` | 限 `getSubmissionDetail` 本身返回 `forbidden` 或 `not_found`，没有更具体的登录或角色指引时。不得由通过、驳回请求本身的拒绝推断。 |
| 网页详情返回入口 | 返回列表 | `authorization.configurationCopy.back`，网页引用 `copy.audit.actionBackToList` | 保留原有返回申请列表的操作。小程序保留导航返回。 |
| 已明确拒绝时的标题 | 操作未完成 | `requestFeedback.incompleteTitle` | 需要弹框标题时使用。拒绝后读取失败只说明未能取得详情。 |
| 详情未能加载 | 暂时无法加载，请稍后重试 | `requestFeedback.readFailed` | 读取中断或缺少判断所需的信息，保留草稿，原审批暂不可用。 |
| 详情读取超时 | 加载超时，请重试 | `requestFeedback.readTimeout` | 只在读取超时时使用。 |
| 网页详情读取失败 | 审核申请未能加载，请重试 | `web.audit.loadFailed` | 网页没有更具体的读取原因时使用。 |
| 详情重试按钮 | 重新加载 | `auditSigning.retry` | 仅重新读取申请详情，不重发通过或驳回。 |
| 写入回执不明 | 暂时无法确认审批结果。请先刷新申请详情，避免重复审批。 | `submissionDetail.copy_0531ed9e78` | 只用于未取得明确审批结果。不得用于已经被拒绝、随后未能重新读取的情况。 |

本地调用共享源、小程序审核分包及网页生成副本，分别核对轮次、步骤、签章、重新提交数量及两条审批反馈，每处 10 项，共 30 项通过。另逐项比对本节定稿，核对共享源和网页各 21 个值、小程序 17 个值，均与原词相符。以上检查只验证文字和变量。审批遇到拒绝后的实际页面和操作另行复核。

首轮复核 `tmp/ui-inspection/pass48/approval48/test-results/` 内手机 8 个场景，并对照平板和宽屏的驳回截图。已撤回、确无审批权限、超管跳过、已通过的状态名称与原词相符。原步骤仍可办理时，驳回原因和按钮仍在，旁边却显示“当前工作角色没有这项操作权限”。已要求改用上表的 `writeRejected`。另需复核进度进入下一步后的提示指向、手机驳回后提示可见性和失去详情访问时的画面。

原步骤已处理且本人仍可办理下一步时，将原步骤名独立列在通知上方，避免“这一步”被理解成下方的新步骤。步骤名是流程中的原有数据。重名或名称为空时复用 48-13 的 `submissionDetail.stepNumber(order)`，序号也不可用时复用 `submissionDetail.copy_265568fe85`。标题与正文分开，不拼接，复用放行。

复看 `tmp/ui-inspection/pass48/workflow/` 中首次未能重新读取、原步骤恢复以及改轮后的截图。`approval-final-retry-after.png` 中“本次操作未通过”与审批意见、签章和驳回原因同时可见。改轮后第 1 轮已驳回，第 2 轮处理中，新步骤不带原草稿。本地调用共享源和两端副本的 `reviewRejectedDecision`，各检验 14 种状态，共 42 项符合预期。测试使用模拟数据，未执行真实审批。

复拍后，网页手机、平板、宽屏的 `9372d` 均保留驳回理由并显示“本次操作未通过”。手机 `f8706` 的“这一步已处理”完整出现在导航下方。`workflow/check-decision-review-next-result.png` 中，提示先标明原步骤“负责人审批”，新步骤“财务复核”另列。本地核对 `reviewedStepTitle` 的原名、重名、空名、无序号、无下步、同一步 6 种情况，三处共 18 项通过。

另核对 `approval48/390-network.png` 的重新加载提示及 `390-unavailable.png` 的访问受限提示和返回列表入口。恢复访问后的第一张 `390-still-editable.png` 只能看到驳回理由，提示正文在画面下方，已请实施同伴复核。微信开发者工具 `final48/approved/approval-result.png` 与 `final48/failure/approval-result.png` 分别显示这一步已处理与暂时无法加载，未把读取失败说成已完成。

实施调整后逐张复核 `tmp/ui-inspection/pass48/approval48/` 内的 15 张最终截图。390、768、1200 像素各 5 张，包含读取失败、详情不可访问、恢复原步骤、进入下一步和驳回。三档恢复时原驳回理由、提示和按钮均同屏。对照 `visible.log`，390 像素宽时提示位于距视口顶部约 733 至 778 像素处，15 次提示上下边缘检查均通过。

## 48-14 小程序审批流程中的两个入口

原图 `tmp/ui-inspection/pass48/final48/approved/approval-start.png` 同屏出现两组“通过”和“驳回”。核对 `submissionDetail.js` 与 `submissionDetail.wxml`，流程节点的蓝色入口只滚到上方操作卡，红色入口只打开理由编辑框。两处都改用所到位置的名称，移除勾号和叉号。上方操作卡和弹框底部才有提交按钮。网页没有这对流程入口，保留原有表单。

以下均复用 `generated/subpackages/audit/pages/submissionDetail/submissionDetail.js` 的原词，无变量，语言放行。

| 位置 | 定稿 | 语料键 | 实际作用 |
| --- | --- | --- | --- |
| 流程节点蓝色入口 | 审批操作 | `copy_7bc6908a17` | 与上方操作卡标题一致。`openApprove` 滚到该卡，不提交。 |
| 流程节点红色入口 | 驳回理由 | `copy_47a12cc974` | 与弹框中的必填项同名。`openReject` 打开编辑器，不提交。 |
| 操作卡蓝色按钮 | 通过 | `copy_1bb7eb3e1a` | 校验当前步骤和要求的签章后提交通过。 |
| 操作卡红色按钮 | 驳回 | `copy_0c90eb0204` | 校验当前步骤及理由后提交驳回。 |
| 弹框标题 | 驳回 | `copy_b4432643e3` | 表明即将办理的操作。 |
| 理由输入提示 | 请填写驳回理由（必填） | `copy_a2d2583699` | 在弹框的理由输入框内显示。 |
| 空理由校验 | 请填写驳回理由 | `copy_3764af0483` | 未填写或只有空白时不提交。 |
| 弹框关闭键 | 关闭 | `copy_09614cef6c` | 取消本次编辑，原步骤仍有效时还原此前的理由。 |
| 弹框底部提交按钮 | 确认驳回 | `copy_cd42af3f87` | 核对当前步骤和理由后才提交驳回。 |

复核 `submissionDetail.wxml`，流程节点已分别引用“审批操作”和“驳回理由”，原表单和弹框的提交文字未变。本地比对共享源、小程序审核分包与网页生成副本，9 项原词共 27 个值均与定稿一致。

复核 `tmp/ui-inspection/pass48/user48/` 下 `flow-short` 与 `flow-long` 两组微信开发者工具截图，各含 `start.png`、`arrived.png` 和 `reason.png`。1 步的流程中，操作卡和两个入口同时可见。9 步的流程中，点“审批操作”后能看到同名操作卡和提交按钮。两组理由弹框均有“驳回理由”“关闭”和“确认驳回”。6 张截图文字相符，实体手机和平板未完成现场验证。
