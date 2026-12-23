# 582 项文案审计中的页面场景与结构复核

本表按基线报告原始序号记录非 R10 项。同一源文件和键合并列出，不合并不同模块同名键。末列是前端结构判断，定稿和放行由独立语言审阅记录决定。引用位置按审阅前代码标识，变更后行号可能移动。

引用核查覆盖小程序页面、组件、工具、网页视图和语言别名以及共享源。下文未见引用均限对应模块和现有读取路径。失去使用位置的片段没有可确认的用户操作、结果或下一步，应核实替代路径后逐项退役，禁止拼成虚构提示。R10 列数字为同一源键的重复报告序号，破折号表示无重复报告。

## `shared/locales/zh-CN/adminPersonnel.js`

|序号|源键|基线原值|R10|场景与结构决定|
|---|---|---|---|---|
|1|`hrTemplateSwitchIncompatibleReportIntro`|`以下资料项与目标资料项的格式不匹配，无法直接移入：`|—|人事模板切换出现格式冲突后，管理工作台第 1211 行显示原值，第 1219–1220 行可以返回修改或继续。无此导语引用，不能凭存量冒号增设第二条消息。|

## `shared/locales/zh-CN/authorization.js`

|序号|源键|基线原值|R10|场景与结构决定|
|---|---|---|---|---|
|2、3|`auth.accounts.revokeSession`|`撤销成员登录会话`、`撤销 · 成员登录会话`|—|权限目录 capabilityNames 和 capabilityDisplayNames 两处，分别为权限名称与列表显示名。unifiedAuth.js 第 728、762 行支持使指定设备或一条登录记录失效。保留能力标识，两处均表达管理员对成员登录的权限，不能暗示删除账号。|

## `shared/locales/zh-CN/calendar.js`

|序号|源键|基线原值|R10|场景与结构决定|
|---|---|---|---|---|
|4|`month`|`月`|—|CalendarView.vue 第 21 行按月查看日历，网格无障碍名称和切换控件场景。是视图名，不能拿它给数字补单位。|

## `shared/locales/zh-CN/controlLayout.js`

|序号|源键|基线原值|R10|场景与结构决定|
|---|---|---|---|---|
|5|`items`|`项`|—|CalendarRules.vue 第 13 行和 DictionaryPicker.vue 第 8 行显示 selected.length，确认与取消独立。改用统一完整计数函数，含零值，避免组件拼量词。|

## `shared/locales/zh-CN/generated/subpackages/audit/pages/myApprovalHistory/myApprovalHistory.js`

|序号|源键|基线原值|R10|场景与结构决定|
|---|---|---|---|---|
|6|`processedAssignmentPrefix`|`审批时的工作角色：`|—|历史审批人查看已办理列表。页面无此前缀消费，保留实际角色快照，不能从当前角色补历史。|

## `shared/locales/zh-CN/generated/subpackages/audit/pages/pendingApprovals/pendingApprovals.js`

|序号|源键|基线原值|R10|场景与结构决定|
|---|---|---|---|---|
|7|`copy_29f6c07d3f`|`轮`|—|pendingApprovals.wxml 第 27 行待办卡片显示 item.round，和 9、10 交同一模板，含步骤、办理方式和轮次，点击查看待办。|
|8|`copy_322d34ce9c`|`提交人：`|—|同卡第 29 行提交人姓名走 person-link，旁有业务编号。字段名与链接分开，保留点击查看和缺省态，不拼入编号。|
|9|`copy_9e545997b0`|`步`|—|同卡第 27 行 item.sortOrder 为当前步骤序号。整行模板并入 7，actionType 按现有枚举映射。|
|10|`copy_ef8b7ffa9b`|`第`|—|同卡第 27 行两处序数共用，分别属于步骤和轮次，连同分隔符并入 7，禁止两数字互换。|
|11|`requiredOrganizationPrefix`|`所属组织：`|—|同卡第 31 行按 requiredOrganizationName 显示所属组织，空值时不留标签。不能将组织名描述成工作角色。|
|12|`requiredAssignmentPrefix`|`可用工作角色：`|—|待办卡无此引用。workContextView.js 第 209–227 行按权限要求匹配工作角色，不能根据旧字段推断单一可选岗位。|
|13|`eligibleAssignmentsPrefix`|`请切换到以下任一工作角色：`|—|待办卡无此引用。符合条件的角色不必然要求切换，不额外增加操作指令。|

## `shared/locales/zh-CN/generated/subpackages/audit/pages/signatureManager/signatureManager.js`

|序号|源键|基线原值|R10|场景与结构决定|
|---|---|---|---|---|
|14|`copy_66a2af4df9`|`签名 `|218|签名管理无此名称前缀引用，不能裁掉空格后作为签名名称或发明流水号。|

## `shared/locales/zh-CN/generated/subpackages/audit/pages/submissionDetail/submissionDetail.js`

|序号|源键|基线原值|R10|场景与结构决定|
|---|---|---|---|---|
|15|`copy_14144be09d`|`轮`|221|提交详情旧轮次单位无消费，不能给动态轮次补常量。|
|16、17|`copy_17bcc41217`|` 或 `|222|提交详情旧分隔符无消费。签名来源分隔见 46，不重接此带空格版本。|
|18|`copy_1fac292fcb`|`处理人：`|—|submissionDetail.wxml 第 417 行非直接审批流程处理人。保留姓名链接和无姓名分支，字段与值各自展示。|
|19|`copy_2370e6144f`|`人`|—|网页 admin.js 第 32、47 行两个别名。AdminConsoleView.vue 第 54 行显示 rows.length 的成员总数。应迁移到成员计数函数，另一个权限后缀未见实际引用，调整源前同步处理显式别名。|
|20|`copy_239cbf0257`|` 步待处理`|226|旧待处理步骤后缀无消费。进度保留 35 的真实步骤分子和总步数。|
|21|`copy_253aca0bd3`|`操作人：`|—|详情第 375 行操作记录。保留 actorUnknown 和人员链接，属于实际经办人，不与当前浏览者混淆。|
|22|`copy_29f6c07d3f`|`轮`|—|审核详情无此轮次引用。待办同名键见 7，不能跨文件当成有效引用。|
|23|`copy_361de3f050`|`剩余 `|227|无剩余数量前缀引用，缺少可确认的剩余对象，不补推测数量。|
|24|`copy_3b3b392755`|`审批意见：`|—|详情第 428 行节点的 node.comment，用独立字段展示原始意见，内容为空不应残留标点。 网页 venue.js 的 approvalCommentLabel 别名引用本键，但未见页面消费，修改时同步检查别名。|
|25|`copy_4161e513f6`|`审批意见：`|—|详情第 381、386 行操作类型决定意见标签，批准分支展示 node.comment，保留原输入且与驳回分支区分。|
|26、27|`copy_4707e47a7a`|`轮 `|230|无带后置空格的轮次引用，实际待办轮次见 7。|
|28|`copy_493a127a99`|`步`|—|本详情无该步骤引用。工作台步骤名称是不同模块的同名键。|
|29|`copy_5564430f9c`|`驳回理由：`|—|详情第 381 行驳回操作的 node.comment，保留历史理由，不把它当成新输入说明。|
|30|`copy_5d46d06a0e`|`位置：`|—|详情第 775 行 placementPosText 为签署位置，字段与位置值保持可读间隔，避免与操作按钮混淆。|
|31|`copy_66a2af4df9`|`签名 `|236|无签名命名前缀引用。不得更改已保存签名或实际编号。|
|32|`copy_6acb97d4c6`|`，第`|237|无带逗号的序数前缀引用，不能从字符推断页码、轮次或步骤。|
|33|`copy_7abed5378f`|` 审批`|241|无旧审批后缀引用，不能独立用于显示某人已办结。|
|34|`copy_8980340210`|`，再次点击可调整`|244|无再次调整的后缀引用，实际可调整状态取决于控件，禁止凭旧文字增加交互承诺。|
|35|`copy_93c50c01c0`|`第`|—|submissionDetail.js 第 1601、1611 行区分驳回和待处理。以 rejectedStep.sortOrder 或 currentStepIndex 及 stepsPerRound 作完整进度函数，找不到驳回步骤保留原缺省分支。|
|36|`copy_999a2408c6`|`页`|249|无此页码后缀引用，文件页码不可以签名序号替代。|
|37|`copy_9b774f950c`|`由 全体 `|250|无全体审批前缀引用，不能推断全员签署或审批方式。|
|38|`copy_9e545997b0`|`步`|—|本详情无此步骤引用，待办卡片另见 9。|
|39|`copy_aa5c293ca5`|`处理时间：`|—|详情第 421 行 node.processedAtText 为实际办理时间，字段与时间分开，不能套用创建时间。|
|40|`copy_b141bec1f6`|`备注：`|—|详情第 381 行非批准和非驳回事件的 node.comment，保留备注语义与原值。|
|41|`copy_b45ad4069d`|`已选人员（`|254|无人员计数左括号引用。人员选择器负责选择状态，不能改为角色计数。|
|42|`copy_ca1c2400cc`|`时间：`|—|详情第 383 行对应当前事件时间，与第 421 行节点办理时间分开，保留原值。|
|43|`copy_d0348010eb`|`由 同职能组 `|257|无同职能组审批前缀引用，不能将其和同部门混用或推断全部人员。|
|44、45|`copy_d3028048b3`|`由 `|259|无连接执行人名字的前缀引用，实名与角色不得从当前身份猜测。|
|46|`copy_d7c8fd23a8`|`或`|—|详情第 870 行两种签名来源中间的独立分隔，已有专门视图，无须变量或后接标点。|
|47|`copy_e1af2c13f5`|`驳回意见：`|—|详情第 386 行驳回分支意见标签，保留 node.comment 原文及与批准意见的区别。|
|48|`copy_edbf7136ff`|`驳回理由：`|—|详情第 432 行 node.rejectionReason 为流程节点实际驳回理由，独立字段，不能覆盖第 381 行历史意见。|
|49|`copy_ef8b7ffa9b`|`第`|—|详情无此序数前缀引用，实际进度是 35，其他模块同名键单查。|
|50|`copy_f67213967c`|`页`|267|无第二套页码后缀引用，不能因此增设页数显示。|
|51|`copy_fbdf6b37eb`|`审批条件：`|269|无条件字段前缀引用，当前详情结构不补造审批条件。|
|52|`copy_fc98ff863c`|`由 同部门 `|270|无同部门执行人片段引用。授权范围不能据此前缀决定。|
|53|`selectedAssignmentsTitle`|`已选工作角色（`|—|无已选角色标题前缀引用。角色数和人数不同，禁止将未闭合标题套到人员选择器。|
|54|`processedAssignment`|`审批时的工作角色：`|—|详情第 423 行用 processedAssignmentView.assignmentLabel 显示历史快照，无此旧前缀引用。保留管理身份例外。|
|55|`operationAssignment`|`办理时的工作角色：`|—|无经办角色前缀引用，当前操作快照和历史审批快照不同，不重复展示。|

## `shared/locales/zh-CN/generated/subpackages/audit/pages/verification/verification.js`

|序号|源键|基线原值|R10|场景与结构决定|
|---|---|---|---|---|
|56|`copy_1a50073a0e`|`轮：`|273|验签页无此轮次片段引用。验签记录不得凭旧文案增设轮次。|
|57|`copy_4e1ba9317f`|`文件内签名：`|277|验签页无此文件签名前缀引用，不能据此判断签名有效或平台来源。|
|58|`copy_c25d1b8a38`|`由`|287|验签页无此经办人连接词引用，不能补造签署人身份。|
|59|`copy_ef8b7ffa9b`|`第`|—|验签页无此序数前缀引用，评分页及待办页同名键另查。|

## `shared/locales/zh-CN/generated/subpackages/org/pages/adminPermissions/adminPermissions.js`

|序号|源键|基线原值|R10|场景与结构决定|
|---|---|---|---|---|
|60|`copy_2370e6144f`|`人`|—|组织授权页无本项人数单位引用。网页成员数经 19 的别名，不能将授权数当人数。|

## `shared/locales/zh-CN/generated/subpackages/org/pages/identitySwitch/identitySwitch.js`

|序号|源键|基线原值|R10|场景与结构决定|
|---|---|---|---|---|
|61|`copy_ac7b734021`|`即将使用的工作角色：`|—|identitySwitch.wxml 第 93、125 行分别为岗位和管理身份的读屏说明。输入 item.name，按当前状态和待切换状态区分，点击动作不能表示已切换。|

## `shared/locales/zh-CN/generated/subpackages/scoring/pages/admin/admin.js`

|序号|源键|基线原值|R10|场景与结构决定|
|---|---|---|---|---|
|62、63|`importRowPrefix`|`第 `|—|管理工作台总语料无此行号前缀引用。实际导入卡片使用 105 的行为模块，不能重复迁入。|
|64|`importRowSuffix`|` 行`|—|同行号后缀无页面引用，真实行号与可选学号由 105 负责。|
|65|`fallbackPrefix`|`分数区间 `|—|gradeBand.wxs 第 35 行无区间名时取 index + 1 作默认编号。使用完整区间名模板，保留自定义名称优先。|
|66|`copy_0e8673eda8`|`审批步骤（`|—|工作台第 2490 行审核模板编辑区标题。以 auditTemplateForm.steps.length 显示步骤总量，包含零，统一标题和括号。|
|67|`copy_105bbfcae6`|`身份类别：`|298|管理工作台无此身份类别前缀引用。不要为其他字段凭空补身份。|
|68|`copy_2370e6144f`|`人`|—|工作台第 2437 行名单组别中 group.memberCount 仅用于人员类，其他对象显示 objectCountText。hrDirectoryControls 第 38 行 selectionCount 是人事列表已选人数，两处按用途分开。|
|69|`copy_29f6c07d3f`|`轮`|—|工作台第 2935 行流程步骤旁的轮次角标。仅 node.round 大于 1 时展示，以 node.round 作为完整轮次模板的参数，区别于 93 的事件副标题。|
|70|`copy_34338619cf`|`当前值：`|—|第 1823、1900 行将值标签传给 hrImportIssueList 第 17 行，err.errorValue 存在时展示错误原值，保留表格原文与错误原因。|
|71|`copy_405f619b06`|`部门：`|—|第 2133 行及网页 AdminDictionaryPanel.vue 第 45 行显示职能组对应 departmentName，标签和值独立，不把名称当岗位。|
|72|`copy_493a127a99`|`步`|—|第 2493 行步骤无自定义名称时，用 index + 1 得默认名称，名称优先，办理方式另显。与 78 同一模板。|
|73|`copy_514b4a69ae`|`文件：`|318|工作台无此前缀引用，不能推断是文件名、数量还是导出路径。|
|74|`copy_5b54c6c107`|`题目数量：`|—|第 219 行及网页 AdminTemplatePanel.vue 第 35 行模板卡片显示 questionCount，使用完整题目数标签，零题也可读。|
|75|`copy_61386762d9`|` - WHUSU智慧工作台`|—|adminWorkbenchBehavior.js 第 74、862 行导航标题。传入子应用名或默认名称，品牌部分应与标题整体格式化。|
|76|`copy_757dfc5eab`|`当前名单（`|332|工作台无名单计数标题引用，不给新名单条目补残缺括号。|
|77|`copy_92b82a2c4b`|`(高`|—|第 362 行及网页 AdminRulePanel.vue 第 30 行，仅 trim_extremes 显示去掉的最高与最低数量。传 trimHighCount 和 trimLowCount，模板拥有完整标点。|
|78|`copy_93c50c01c0`|`第`|—|第 2493 行缺省步骤序号与 72 合一，分支有步骤名称时不显示序号模板。|
|79|`copy_9e545997b0`|`步`|—|第 2557 行 item.stepCount 为模板步骤总数。第 2935 行 node.sortOrder 是特定流程节点的序号，另有 actionLabel，须用两种呈现方式。|
|80|`copy_b4c3e73028`|`共`|—|第 2398 行 meritSummaryGroups 非空显示组别总数，与 90 合一。网页 portal.js 的别名须同步核实，ScoringPublication.vue 实际读取 home.js。|
|81|`copy_c0ad651b1f`|`台`|—|第 1307–1308 行展示 activeSessionCount。personIdentityOverview.js 第 169 行统计未过期且有效的登录记录，未按设备去重。修正相邻 copy_2e2585427a 与单位，禁止描述为设备数量。|
|82|`copy_c6a717f074`|`应用「`|349|无此应用操作片段引用，不能根据半个引号生成确认动作。|
|83|`copy_d2005b0c5b`|`(如`|353|无举例开头引用，不能脱离具体字段编造输入示例。|
|84|`copy_d29a9747eb`|`驳回原因：`|—|第 2940 行仅在 node.rejectionReason 有值时展示流程步骤驳回说明，保留原理由。|
|85|`copy_d7c8fd23a8`|`或`|—|第 2528、2596 行条件组之间的独立分隔。只在还有下一条件时显示，保持可任选其一的逻辑。|
|86|`copy_e5f5be43de`|`，请修正后重新导入`|—|第 1895 行共用 validationErrorSummary。第 3723 行未通过与第 3748 行已导入有跳过项必须独立表达，禁止在两种结果后统一追加重新导入要求。|
|87|`copy_ef8b7ffa9b`|`第`|—|第 2572 行配置步骤使用 si + 1，第 2935 行已发生的流程用 node.sortOrder。序号与 88 或 79 合成，保留各自语境。|
|88|`copy_f09dcf0e17`|`步：`|—|第 2572 行步骤标题旁是步骤内容，使用 87 的完整序号，分隔由布局或模板负责。|
|89|`copy_f31350a7af`|`职能组：`|362|本工作台无旧职能组前缀引用。不能用它替代所属部门。|
|90|`copy_f97b69cf97`|`组`|—|第 2398 行按 meritSummaryGroups.length 统计组数，不是组内人数，和 80 合并成完整摘要。|
|91|`copy_fe964455aa`|`凭据仅展示一次，请妥善保存并分别交给对应成员。`|—|第 1993 行生成认证码或恢复码后的弹窗，authIssuedCodeKind 决定类型。提示一次可见、关闭前保存并分别交给对应成员，不能表示系统已代发。|

## `shared/locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/adminUtils.js`

|序号|源键|基线原值|R10|场景与结构决定|
|---|---|---|---|---|
|92|`copy_b75c3b7064`|`位`|369|adminUtils 旧小数位限制已由 localeFormat 的完整说明承接，不再单独拼接位数。|

## `shared/locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/auditBehavior.js`

|序号|源键|基线原值|R10|场景与结构决定|
|---|---|---|---|---|
|93|`copy_14144be09d`|`轮`|—|auditBehavior.js 第 1661、1669、1765 行时间线副标题。以 round 或 lateEvt.round 的现有缺省值显示轮次，和 99 合一。|
|94、95|`copy_17bcc41217`|` 或 `|374|无旧的带空格条件连接词引用。实际工作台独立的条件分隔见 85。|
|96|`copy_239cbf0257`|` 步待处理`|375|无旧待办步骤尾部引用，不能将轮次显示成待办数量。|
|97|`copy_361de3f050`|`剩余 `|378|无剩余数量前缀引用，缺少剩余对象，禁止猜测处理进度。|
|98|`copy_7abed5378f`|` 审批`|381|无审批尾部引用，无法凭旧词判断办理人或状态。|
|99|`copy_93c50c01c0`|`第`|—|时间线事件轮次的序号与 93 合并，保持新增、修改和后到事件读取的各自轮次。|
|100|`copy_9b774f950c`|`由 全体 `|383|无全员处理人前缀引用，不能给历史审批新增全员要求。|
|101|`copy_d0348010eb`|`由 同职能组 `|387|无同职能组前缀引用，不能按当前任职推断旧审批范围。|
|102、103|`copy_d3028048b3`|`由 `|388|无人员连接前缀引用，禁止把操作来源改成某位人员。|
|104|`copy_fc98ff863c`|`由 同部门 `|389|无同部门前缀引用，部门与职能组保持区别。|

## `shared/locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/hrInfoBehavior.js`

|序号|源键|基线原值|R10|场景与结构决定|
|---|---|---|---|---|
|105、106|`importRowPrefix`|`第 `|—|hrInfoBehavior.js 第 69、3474 行导入错误卡。error.rowNumber 有值时显示行号，后接可选学号，二者可单独缺失。行号和 107 合一，仅人事管理范围内保留学号。|
|107|`importRowSuffix`|` 行`|—|同一导入卡行号后缀。保留原表格行号，不按错误列表下标重排。|
|108|`copy_23bb2dcf13`|` 项内容`|—|第 3723 行 validation_errors 分支，validationErrors.length 是展开后的问题数，不能当作失败人数。与 115 合并为改正指引，区别 86 的部分导入分支。|
|109|`copy_5daecbb537`|` 等`|—|第 3037 行导入模板预览，列数超过 5 时展示前 5 列名和 headers.length 总数。保留原始列名，列数不超过 5 时全列展示。|
|110、111|`copy_9aec79b593`|` 条`|406|无旧条数尾部引用。已导入记录数和跳过问题数分别来自结果的不同字段。|
|112、113|`copy_a68c09e48e`|` 项`|407|无项目数量尾部引用，不能混合资料项、行数与导入人数。|
|114|`copy_ab34b1e15d`|`。工作分工可留空。`|—|第 3667 行必填列映射不完整。缺少的资料名来自 missingLabels，工作分工选填，合入 116 的同一段引导。|
|115|`copy_aee6f6c499`|`请修改 `|—|第 3723 行未通过校验。结合 108 的问题数量和修正动作，不能在部分成功分支重复使用。|
|116|`copy_d661ec9421`|`请为以下资料选择对应的表格列：`|—|第 3658–3667 行姓名、学号、部门和身份映射缺哪项列哪项，再说明 114 的选填项，返回选择列，不能声称已导入。|

## `shared/locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/publicationBehavior.js`

|序号|源键|基线原值|R10|场景与结构决定|
|---|---|---|---|---|
|117|`copy_1b631a5d63`|`，{0} 项操作未完成`|415|公示模块无此部分失败尾部引用。未完成操作数不能从旧参数推断成功数。|

## `shared/locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/resultBehavior.js`

|序号|源键|基线原值|R10|场景与结构决定|
|---|---|---|---|---|
|118|`copy_5503123f4c`|`Excel 格式 (.xlsx)`|—|resultBehavior.js 第 1012 行和 AdminResultPanel.vue 第 150 行评分结果导出 Excel 选项。保留 .xlsx 后缀，动作是选择格式。|
|119|`copy_7ffcbc33aa`|`CSV 格式 (.csv)`|—|同一结果导出第一个选项及网页第 149 行 CSV。保留 .csv 后缀和选择顺序，不提示已下载。|

## `shared/locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/settingsBehavior.js`

|序号|源键|基线原值|R10|场景与结构决定|
|---|---|---|---|---|
|120|`copy_0ff87aff65`|`正在修改默认组织...`|422|组织设置无此修改默认组织加载引用。创建默认组织是另一动作，见 121。|
|121|`copy_4706701186`|`正在创建默认组织...`|—|settingsBehavior.js 第 260 行提交创建默认组织后显示等待状态。用进行时，不能提前表示创建成功。|
|122|`copy_7946938ca9`|`正在删除组织...`|—|同文件第 189 行删除组织进行中，保留等待状态，不代替删除确认和最终结果。|
|123|`copy_e7e3787584`|`新用户登录后将优先进入「`|426|无默认组织旧名称前缀引用。不可对新用户登录去向作额外承诺。|

## `shared/locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/templateBehavior.js`

|序号|源键|基线原值|R10|场景与结构决定|
|---|---|---|---|---|
|124|`copy_266a08601e`|`题：`|—|templateBehavior.js 第 435 行和网页 AdminTemplatePanel.vue 第 129 行，校验失败展示首个错误题号与 err.msg 或 error，保留定位题目动作。与 127 合一。|
|125|`copy_5503123f4c`|`Excel 格式 (.xlsx)`|—|第 857 行及网页 AdminTemplatePanel.vue 第 49 行模板导出表格选项，保留 Excel 与 .xlsx 对应关系。|
|126|`copy_7ffcbc33aa`|`CSV 格式 (.csv)`|—|同一模板导出首项 CSV，保留 .csv，不能与结果导出文件内容混淆。|
|127|`copy_93c50c01c0`|`第`|—|首个错误题号用 firstInvalidIndex + 1 或网页 index + 1，整体交给 124 的错误模板。|

## `shared/locales/zh-CN/generated/subpackages/scoring/pages/score/score.js`

|序号|源键|基线原值|R10|场景与结构决定|
|---|---|---|---|---|
|128|`copy_0e686e89bb`|`起始分：`|—|网页 ScoringFillView.vue 第 66 行题目说明，question.startValue 是起始分，和范围、权重、分值间隔并列，勿误为已得分。|
|129|`copy_6e2b5d44dd`|` 题`|—|score.js 第 1048 行提交评分之前的首个 validation.errorText。与 130 组成错误模板，保留校验详情并指向具体题。|
|130、131|`copy_6e979f0fec`|`第 `|—|第 1048 行评分中第 i + 1 题未通过校验。合入 129，区别于编辑评分模板时的 124。|
|132|`copy_717083eab1`|`分`|—|score.wxml 第 99、134、160、176、182、221 行及网页评分与键盘。区分单题上限、输入单位、得分与满分。独立控件保留单位，展示未知或未打分时不加单位。场地分钟为别的键。|
|133|`copy_8e8047cbd6`|`分值间隔：`|—|网页评分题目说明第 66 行 question.stepValue 是每次可调整的分值，与起始分及总范围区分。|
|134|`copy_c3ec61e536`|`评分范围：`|—|同一题目说明显示 question.minValue 至 question.maxValue 及其他参数。整段格式化，保留零值与小数。|
|135|`copy_ef8b7ffa9b`|`第`|—|score.wxml 第 217 行及 ScoreKeyboard.vue 第 7 行键盘空值按 currentQuestionIndex + 1 或 index + 1 显示题号，已有得分及不清楚状态各走原分支。|

## `shared/locales/zh-CN/generated/subpackages/scoring/pages/scorerTasks/scorerTasks.js`

|序号|源键|基线原值|R10|场景与结构决定|
|---|---|---|---|---|
|136|`copy_5503123f4c`|`Excel 格式 (.xlsx)`|—|scorerTasks.js 第 383 行评分任务导出，第二个格式为 Excel，保留 .xlsx，不改变选项索引。|
|137|`copy_7ffcbc33aa`|`CSV 格式 (.csv)`|—|同一任务导出首项 CSV，保留 .csv 和原导出类型映射。|

## `shared/locales/zh-CN/generated/subpackages/venue/components/venueBookingDetail/venueBookingDetail.js`

|序号|源键|基线原值|R10|场景与结构决定|
|---|---|---|---|---|
|138|`approverAssignment`|`处理时的工作角色：`|—|场地借用详情第 34 行。节点展开后显示 node.approverAssignmentText 的办理时角色，空值隐藏，不能以当前角色代替。|
|139|`copy_3b3b392755`|`审批意见：`|—|详情第 36 行仅在 node.comment 存在时显示原审批意见，字段与用户文字分开。|
|140|`copy_866290fa02`|`审批人：`|—|详情第 33 行 node.approverLabel 优先，缺省时显示审批人标签，person-link 保留人员与岗位标识，不能覆盖直接审批的称谓。|
|141|`copy_dcadcebf08`|`审批时间：`|—|详情第 35 行展示 node.approvedAtText，未发生审批时不显示该标签，区别于借用时间。|
|142|`copy_e8d9493a44`|`至`|—|详情第 10 行已使用 booking.timeRangeText。网页 venue.js 第 27 行 timeSeparator 有别名，无视图消费，解除旧绑定后才能退役。|

## `shared/locales/zh-CN/generated/subpackages/venue/pages/myVenueBookings/myVenueBookings.js`

|序号|源键|基线原值|R10|场景与结构决定|
|---|---|---|---|---|
|143|`copy_3b3b392755`|`审批意见：`|—|个人借用记录 myVenueBookings.wxml 第 28 行 item.approvalComment 有值才显示，保留原文，标签与内容分开。|
|144|`copy_e8d9493a44`|`至`|—|同页第 22 行整段读取 item.timeRangeText，无独立连接符引用。|

## `shared/locales/zh-CN/generated/subpackages/venue/pages/pendingVenueApprovals/pendingVenueApprovals.js`

|序号|源键|基线原值|R10|场景与结构决定|
|---|---|---|---|---|
|145|`approverAssignment`|`处理时的工作角色：`|—|待办弹窗 pendingApprovals.wxml 第 83 行和网页 VenueFlowTimeline.vue 第 7 行，处理角色来自 node.approverAssignmentText 或 step.assignment。保留自动办理的例外。|
|146|`requiredContextPrefix`|`请切换到以下任一工作角色：`|—|待办第 30、98 行显示 _requiredContextText，由 workContextPresentation.js 第 94 行按实际要求生成，无此前缀消费。可办理时不额外要求切换。|
|147|`copy_1264209cb6`|`更新于 `|—|待办工具栏第 10 行。lastUpdateTime 非空才展示，描述列表刷新时间，不当作审批时间。|
|148|`copy_3b3b392755`|`审批意见：`|—|待办第 85 行及网页时间线第 9 行 node.comment 或 step.snapshot.comment 存在才展示，保留原文。|
|149|`copy_866290fa02`|`审批人：`|—|待办第 82 行及网页时间线第 6 行，人员姓名保留 person-link 与 PersonLink，自动节点不补姓名，直接审批保留专有称谓。|
|150|`copy_9e545997b0`|`步`|—|待办第 78 行已读 node.stepName 和节点状态，无独立步骤单位引用，缺省编号见 192。|
|151|`copy_dcadcebf08`|`审批时间：`|—|待办第 84 行及网页时间线第 8 行展示办理时间。网页使用 approvedAtReviewStatus 参与格式化，不把不确定时间改成已确认。|
|152|`copy_e8d9493a44`|`至`|—|待办第 26、101 行使用整段 timeRangeText，无单独连接词引用。|
|153|`copy_ef8b7ffa9b`|`第`|—|待办第 78 行显示节点实际名称，已由 192 处理缺省编号，无此序号前缀消费。|

## `shared/locales/zh-CN/generated/subpackages/venue/pages/venueApprovalHistory/venueApprovalHistory.js`

|序号|源键|基线原值|R10|场景与结构决定|
|---|---|---|---|---|
|154|`copy_7d935d1225`|`借用人：`|—|场地审批历史第 23 行显示 item.applicantName，指借用申请人，区别于处理人和当前查看者。|
|155|`copy_e8d9493a44`|`至`|—|同页第 25 行直接展示 item.timeRangeText，无旧时间分隔词引用。|

## `shared/locales/zh-CN/generated/subpackages/venue/pages/venueBooking/venueBooking.js`

|序号|源键|基线原值|R10|场景与结构决定|
|---|---|---|---|---|
|156|`approverAssignment`|`处理时的工作角色：`|—|场地借用页第 389 行节点展开时展示 node.approverAssignmentText，有值才显示该字段，不以当前审批人岗位补写。|
|157|`requiredContextPrefix`|`请切换到以下任一工作角色：`|—|第 122、404 行均显示 _requiredContextText。工作角色切换依据当前权限，不能再次拼接旧引导。|
|158|`copy_3b3b392755`|`审批意见：`|—|第 81 行 item.approvalComment 和第 391 行 node.comment 分别来自申请和审批节点。网页 VenueMyBookingsView.vue 第 31 行使用本源，两端均保留原文。|
|159|`copy_866290fa02`|`审批人：`|—|第 388 行节点审批人，字段名与 person-link 各自显示，人员和审批时的岗位标识都保留。|
|160|`copy_9e545997b0`|`步`|—|第 384 行使用 node.stepName，不再追加步骤单位，缺省名来自共用时间线。|
|161、162|`copy_c44dbba9e9`|` 至 `|445|旧带空格的时间分隔符无引用。小程序使用 timeRangeText，网页占用详情另见 165。|
|163|`copy_c895f6c29e`|`原安排：`|446|场地借用页无原安排标签引用。不能据此断言某次申请发生变更。|
|164|`copy_dcadcebf08`|`审批时间：`|—|第 390 行 node.approvedAtText 为该节点的办理时间。不存在时不展示，勿混入预约起止。|
|165|`copy_e8d9493a44`|`至`|—|网页 VenueScheduleDialog.vue 第 30 行在占用详情显示 occupied.timeStart 和 occupied.timeEnd。整体格式化时间范围，保留两个端点。|
|166|`copy_eeb5f0e78e`|`重复活动有效期：`|448|无此重复活动期限前缀消费。不能给单次借用增添重复属性。|
|167|`copy_ef8b7ffa9b`|`第`|—|第 384 行步骤标题来自 node.stepName，无序数前缀引用，保留现有名称。|

## `shared/locales/zh-CN/generated/subpackages/venue/pages/venueManage/venueManage.js`

|序号|源键|基线原值|R10|场景与结构决定|
|---|---|---|---|---|
|168|`durationDaysUnit`|`天`|—|场地管理第 299、316 行和网页 VenueBookingWindowFields.vue 第 8 行。开放与截止的提前天数，单位紧邻输入框，读屏需辨明天数，允许零。|
|169|`approverAssignment`|`处理时的工作角色：`|—|管理详情第 735、934 行两处展开节点中展示 approverAssignmentText，保留办理时工作角色及缺省态。|
|170|`copy_04d00bdf17`|`：不限`|451|无此不限后缀引用。开放时间与提前量限制各有判断，不给缺失值直接标为不限。|
|171|`copy_168587d3a1`|`日`|—|venueActivityDetail.js 第 11、13 行。按月重复时传日期列表，按年重复的单日传月份和日期，日期范围走原函数，禁止两种表达混用。|
|172|`copy_3b3b392755`|`审批意见：`|—|管理列表第 152 行及第 737、936 行两处节点，分别取 approvalComment 和 comment。网页 VenueAdminBookings.vue 第 30 行也显示前者，保留原意见。|
|173|`copy_438913e441`|`月`|—|活动详情第 13 行按年重复的单日以 day.m 和 day.dStart 或 day.d 表达，连同 171 合为完整日期。|
|174|`copy_493a127a99`|`步`|—|管理界面第 730、929 行使用 node.stepName。无此步骤单位消费，保留实际步骤名。|
|175|`copy_4f57bde8f7`|`分`|—|管理第 786、795 行为起止时间未选分钟的占位，venueManagementBehavior.js 第 407 行还给 00–59 的分钟选项加单位。占位与有值项分开，保留补零。|
|176|`copy_70d4911767`|` 场地不开放`|458|无旧不开放尾部引用。不能推断具体时段已占用或开放规则失效。|
|177|`copy_717083eab1`|`分`|—|管理第 303、320 行与网页 VenueBookingWindowFields.vue 第 11 行。提前量分钟取 open.minutes 或 deadline.minutes，范围 0–59，与评分分值无关。|
|178|`copy_866290fa02`|`审批人：`|—|管理第 734、933 行两处流程详情，显示 node.approverName 并保留 person-link，人员缺失不悬挂字段。|
|179|`copy_93c50c01c0`|`第`|—|管理界面不消费此序号前缀。已有节点名称，不能与审核工作台同名键混用。|
|180|`copy_9e545997b0`|`步`|—|管理流程节点标题直接读取 node.stepName，无此另一套步骤单位引用。|
|181|`copy_a957bd837e`|`日`|—|管理第 373、377 行和网页 VenueCycleRuleEditor.vue 第 25 行，年度日期范围的起始日和结束日。保留日选择器与读屏边界。|
|182|`copy_abf766aebc`|` 已被占用`|462|无旧占用尾部引用。场地不可用和时间冲突是不同结果，不能改成同一条提示。|
|183|`copy_c1392f7fda`|`月`|—|管理第 372、376 行和网页周期编辑第 24 行，年度起止月份。选择器显示月份，读屏需区分开始和结束。|
|184、185|`copy_c44dbba9e9`|` 至 `|463|无带空格的时间范围片段引用。筛选控件间的独立分隔使用 189。|
|186|`copy_d63e494e70`|`时`|—|管理第 784、793 行起止小时为空时显示占位，有选择时直接使用所选小时标签，保留零时。|
|187|`copy_d862a02c58`|`至`|—|管理第 375、396 行及网页周期编辑第 23–25、33 行。结束边界同时用于年度月日及完整日期，读屏名称与 181、183 关联。按结束字段处理，区别于两个控件间的连接符。|
|188|`copy_dcadcebf08`|`审批时间：`|—|管理第 736、935 行审批节点的 approvedAtText 非空才显示，分别覆盖借用详情和审批弹窗。|
|189|`copy_e8d9493a44`|`至`|—|管理第 103 行与网页 VenueAdminBookings.vue 第 7 行，起止筛选控件之间的独立分隔。两个控件独立操作，不拼成静态范围文字。|
|190|`copy_eeb5f0e78e`|`重复活动有效期：`|466|管理页无此活动有效期前缀引用。不能把本次预约范围当重复活动有效期。|
|191|`copy_ef8b7ffa9b`|`第`|—|管理第 730、929 行节点使用实际名称，无此另一套序数前缀消费。|

## `shared/locales/zh-CN/generated/subpackages/venue/utils/flowTimeline.js`

|序号|源键|基线原值|R10|场景与结构决定|
|---|---|---|---|---|
|192|`copy_493a127a99`|`步`|—|flowTimeline.js 第 37–38 行优先流程名和快照名，缺省由 factsCopy.defaultStepName(si + 1) 格式化，无此旧步骤单位消费。|
|193|`copy_93c50c01c0`|`第`|—|同一时间线缺省名已包含完整序号，无前缀引用，保留原步骤索引加一。|

## `shared/locales/zh-CN/generated/subpackages/venue/utils/venueRuleDisplay.js`

|序号|源键|基线原值|R10|场景与结构决定|
|---|---|---|---|---|
|194|`copy_493a127a99`|`步`|—|venueRuleDisplay.js 第 5–17 行只映射预约规则类型，无步骤数量或序号，不能给规则类型增设虚构步数。|

## `shared/locales/zh-CN/home.js`

|序号|源键|基线原值|R10|场景与结构决定|
|---|---|---|---|---|
|195|`totalPrefix`|`共`|—|home.wxml 第 110 行公示人员总数与第 273 行规则组数不同。网页 ScoringPublication.vue 第 71 行也读取组数。按人数、组数分模板，非人员对象保留专用文本。|
|196|`personSuffix`|`人`|—|首页第 110、131、192 行分别显示公示总人数、条目人数、组内成员数，网页第 149 行另有对象分支。人员数和非人员对象数不可互换。|
|197|`rejectionReasonPrefix`|`驳回原因：`|—|首页第 329 行资料被驳回且有 hrProfile.rejectionReason 时显示，网页 HrProfileView.vue 第 23 行显示同一事实。保留原始原因，字段和值分开。|
|198|`sessionSuffix`|`条`|—|首页第 520 行账号安全列表，home.js 第 1008–1009 行 sessionMode 为真时 devices.length 实为登录记录数，不能按设备计数。|
|199|`deviceSuffix`|`台`|—|同一列表 sessionMode 为假时服务端提供设备列表，按 devices.length 展示设备数，不能宣称所有设备均已识别。|

## `shared/locales/zh-CN/hrProfileMigration.js`

|序号|源键|基线原值|R10|场景与结构决定|
|---|---|---|---|---|
|200|`selectedPrefix`|`已选 `|—|资料迁移弹窗第 21 行按 selectedMembers.length 显示已选人数，和 201 合一。紧邻选择操作，空选择也有确定数量。|
|201、202|`selectedSuffix`|` 人`|—|同一迁移弹窗的已选人数单位由 200 的完整摘要负责，不与申请人数混用。|
|203、204|`peoplePrefix`|`共 `|—|迁移请求列表第 12、23 行及网页 HrProfileMigrationPanel.vue 第 5 行，item.personCount 或 row.personCount 是每份申请的总人数。与 205 合并。|
|205、206|`peopleSuffix`|` 人`|—|同一申请总人数由 203 的完整计数负责。不能把申请人次写成已迁移成功的人数。|

## `shared/locales/zh-CN/portal.js`

|序号|源键|基线原值|R10|场景与结构决定|
|---|---|---|---|---|
|207|`totalPrefix`|`共`|—|门户语料无此总数前缀直接引用。网页 portal.js 第 57 行同名别名来源是 80，首页使用 195，三处须按模块分开。|
|208|`itemSuffix`|`条`|—|网页 portal.js 第 58 行 itemSuffix 别名仍引用该项，未见页面消费。先解除别名，不给门户补无对象的条数。|

## `shared/locales/zh-CN/venueFlowManagement.js`

|序号|源键|基线原值|R10|场景与结构决定|
|---|---|---|---|---|
|209|`intervalDay`|`天`|—|场地管理第 419 行和网页 VenueCycleRuleEditor.vue 第 12 行，按天与按周二选一的间隔单位。保留 day 与 week 枚举，不能套用预约提前量。|

## `shared/locales/zh-CN/web.js`

|序号|源键|基线原值|R10|场景与结构决定|
|---|---|---|---|---|
|210|`memberCountSuffix`|`人`|—|网页旧专属成员人数单位未见视图直接使用。AdminConsoleView.vue 第 54 行实际来自 19 的别名，迁移时以该处 rows.length 为准。|
