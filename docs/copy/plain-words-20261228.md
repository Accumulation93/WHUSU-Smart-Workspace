# 普通页面里的岗位和人员称呼

2026 年 12 月 28 日。主会话核定范围，plain_words26 独立撰写并复核语料。下表各键已通过语言复核，写入共享源，界面引用、两端同步与设备验证由主会话另记。未注明变量的文案使用原位置，无须新控件。

普通成员操作时优先说明要选谁、要办什么。一人有多个岗位时，名单、数量和历史记录需要区分岗位。真正切换组织和工作角色、授予权限、查看正式身份时保留原有名称。人员姓名、单位名称、导入列名、系统配置项「工作角色性质」和历史签署内容保持原样。

## 选择器与人员表

核对小程序 `components/personnel-picker`、`components/readonly-person-table` 和网页的 `PersonnelPicker.vue`、`ReadonlyPersonTable.vue`。自然人和任职两种模式分别按人员与岗位计数。

| 语料键 | 定稿 | 场景或变量 |
| --- | --- | --- |
| personnelPicker.selectedTitle | 已选岗位 | 按岗位选择的已选区。按人选择仍为「已选人员」。 |
| personnelPicker.candidateTitle | 可选岗位 | 候选区。按人选择仍为「可选人员」。 |
| personnelPicker.searchPlaceholder | 搜索姓名或岗位 | 两种模式都能搜索姓名和岗位。 |
| personnelPicker.loadingAssignments | 正在加载可选岗位 | 读取候选项时。 |
| personnelPicker.emptyAssignments | 暂无可选岗位 | 选项为空。 |
| personnelPicker.noMatchingAssignments | 没有符合筛选条件的岗位 | 有选项，筛选后没有匹配项。 |
| personnelPicker.assignmentUnavailable | 暂时无法获取岗位信息 | 资料缺失时不能断定已离任。 |
| personnelPicker.selectedAssignmentCount | 已选 {count} 个岗位 | count 为所选的不同 assignmentId 数。同一人选中两个岗位显示「已选 2 个岗位」。按人选择仍显示「已选 1 人」。 |
| home.text.regularPosition | 岗位 | 只读人员表的第二列表头。 |
| calendar.noPosition | 暂无岗位 | 参会、评优等名单中未列出岗位时。 |

## 通讯录与日程

核对小程序 `contact-directory`、`calendar-conditions` 和网页 `ContactDirectory.vue`、`ContactDirectoryAdmin.vue`、`CalendarConditions.vue`。查看者与被查看人员的资料范围分别判断，筛选条件不能跨岗位拼凑。

| 语料键 | 定稿 | 场景或变量 |
| --- | --- | --- |
| contactDirectory.filterByTags | 按岗位筛选 | 标签筛选区域的无障碍名称。 |
| contactDirectory.tagFilterHelp | 同类标签符合一个即可，不同类别须同时符合。 | 说明多选标签的匹配方式。 |
| contactDirectory.noPosition | 暂无可见岗位 | 仅描述当前能看到的记录。 |
| contactDirectory.otherPositions | 其他可见岗位 | 联系人详情中其他可见的任职。 |
| contactDirectory.positionCount | {count} 个岗位 | count 为岗位条数，例如「3 个岗位」。 |
| contactDirectory.addAudienceScope | 按岗位添加查看者 | 限定谁能查阅。 |
| contactDirectory.addTargetScope | 按岗位添加人员 | 限定能查阅谁。 |
| contactDirectory.audienceScope | 按查看者的岗位筛选 | 查看者条件。 |
| contactDirectory.targetsScope | 按联系人的岗位筛选 | 联系人条件。 |
| contactDirectory.columnsHelp | 同一位联系人的不同岗位可能显示不同资料。 | 可见资料设置，去掉对标题的复述。 |
| contactDirectory.audienceScopeHelp | 查看者的当前岗位须符合本组所有条件。同一类选了多项时，符合一项即可。 | 查看者的匹配方式。 |
| contactDirectory.targetsScopeHelp | 只显示符合本组所有条件的岗位。同一类选了多项时，符合一项即可。 | 联系人的匹配方式。 |
| contactDirectory.sameScopeHelp | 「与查看者相同」以查看者的当前岗位为准。 | 明确比较基准。 |
| contactDirectory.scopeOptionalHelp | 每组至少设置一项条件，未选的项目不限。 | 新增条件组。 |
| contactDirectory.conditionHint | 同一岗位满足任意一组的全部条件即可。同一类选了多项时，只需符合一项。 | 说明组间、组内匹配方式。 |
| contactDirectory.samePositionHelp | 同一岗位须满足组内所有条件。 | 组内条件不能跨岗位拼凑。 |
| contactDirectory.scopeConditionRequired | 请在「{title}」中至少设置一项条件。 | title 为用户当前编辑的分组名，例如「第 2 组查看者」。 |
| contactDirectory.staleReferences | 所选人员、岗位分类或补充资料有变化，请重新选择后保存。 | 已选资料与候选目录不一致。 |
| calendar.audienceScopeEmpty | 尚未设置可安排日程的岗位 | 尚未选择安排人范围。 |
| calendar.addParticipantScope | 按岗位添加人员 | 区别于直接添加指定人员。 |
| calendar.participantScopeEmpty | 尚未设置岗位范围 | 参会人的岗位范围未填写。 |
| calendar.staleReferences | 所选人员或岗位范围有变化，请重新选择。 | 先前选择已不在当前人员或范围目录内。 |

## 评分、评优和本人资料

评分页和任务进度页的简写分别指 `generated/subpackages/scoring/pages/score/score` 和 `generated/subpackages/scoring/pages/scorerTasks/scorerTasks`。管理页和结果模块分别指该目录下的 `admin/admin` 和 `admin/modules/resultBehavior`。评优人数按岗位计算。非人员对象保留专用的「对象」系列语料。

| 语料键 | 定稿 | 场景或变量 |
| --- | --- | --- |
| home.text.noVisibleTargets | 暂无可查看的评分对象 | 当前活动无可查看对象。 |
| objectiveScoring.noAssignments | 暂无客观数据录入任务 | 个人录入任务为空。 |
| 任务进度页.copy_9ce810a320 | 搜索姓名或岗位 | 评分任务进度查询。 |
| 评分页.historicalAssignmentUnavailable | 未记录评分时的岗位 | 答题页的历史岗位缺失。 |
| 任务进度页.historicalAssignmentUnavailable | 未记录评分时的岗位 | 任务进度的历史岗位缺失。 |
| 结果模块.historicalAssignmentUnavailable | 未记录评分时的岗位 | 成绩和明细中的历史岗位缺失。 |
| 管理页.historicalAssignmentUnavailable | 未记录当时的岗位 | 评优和其他历史查看共用。 |
| 管理页.copy_9fc4793280 | 按岗位分别评分 | 评分活动的模式标签。网页实图中下方为「本组织所有有效岗位」，对应同一类对象。 |
| 管理页.resultScopeReferenceHelp | 部门和职能组以查看者的当前岗位为准。 | 同部门、同职能组的判断依据。 |
| 管理页.meritScopeHelp | 人选须以同一岗位满足身份和范围要求。部门和职能组以指定人的当前岗位为准。 | 防止把任职条件分摊到同一人的不同岗位。 |
| home.text.positionSuffix | 个岗位 | 岗位数量的原单位，例如「2 个岗位」。 |
| home.format.exactQuota | 需选 {value} 个岗位 | value 为必须选满的名额，例如「需选 3 个岗位」。 |
| home.format.maximumQuota | 最多选 {value} 个岗位 | value 为上限，例如「最多选 3 个岗位」。 |
| scoringPublication.awardSelection.selectMore | 请再选 {missing} 个岗位。 | missing 为缺少数，例如 2。 |
| scoringPublication.awardSelection.selectFewer | 请取消选择 {extra} 个岗位。 | extra 为超出数，例如 1。 |
| scoringPublication.awardSelection.saveTooFew | 本组需选 {required} 个岗位，请再选 {missing} 个。 | 要求 3 个，已选 1 个时还差 2 个。 |
| scoringPublication.awardSelection.saveTooMany | 本组需选 {required} 个岗位，请取消选择 {extra} 个。 | 要求 3 个，已选 4 个时多 1 个。 |
| scoringPublication.awardSelection.saveOverMaximum | 本组最多选 {required} 个岗位，请取消选择 {extra} 个。 | 上限 3 个，已选 4 个时多 1 个。 |
| home.text.recoveryCodeWarning | 生成新恢复码后，旧码立即失效。 | 更换恢复码的后果，保留完整说明。 |

## 评分配置

下表均在 `scoringExtension`。核对两端评分规则、活动可见范围和小程序 `auditBehavior` 旧配置。旧配置带岗位编号但不在候选目录时，列表显示待重新选择的条目。旧配置只带人员编号时，选择器无法还原具体岗位。两种情形都不能笼统说原选择已还原。

| 语料键 | 定稿 | 场景或变量 |
| --- | --- | --- |
| scorerByConditions | 按条件 | 旧版规则的条件选项。 |
| participantScope.assignmentCount | 已选 {count} 个岗位 | 评分人和被评分人共用。count 为岗位数，例如「已选 2 个岗位」。 |
| participantScope.targetsRequired | 请选择被评分人。 | 选择指定被评分人但尚未选择人员。 |
| scorersRequired | 请选择评分人 | 对应「选择评分人」。 |
| unavailableAssignment | 暂时无法确认的岗位 | 原有编号无法匹配目录时的行名。 |
| unavailableAssignmentHelp | 暂时无法确认原选人员的岗位，请重新选择或移除。 | 审核和评分共用的旧选择提醒。 |
| visibilityAll | 本组织所有有效岗位 | 全部可见的选项。 |
| visibilityAssignments | 指定岗位 | 准许指定岗位查看。 |
| visibilityConditions | 按条件 | 按条件筛选。 |
| visibilityGroups.noAssignments | 尚未指定岗位 | 未单独指定岗位，仍可能按条件查看。 |
| visibilityGroups.chooseAssignments | 选择岗位 | 打开岗位选择器。 |
| visibilityGroups.unionHelp | 当前岗位在指定名单中或符合任意一组条件时，即可查看活动。 | 独立指定与条件组取并集。 |
| visibilityGroups.groupHelp | 同一岗位须满足组内所有条件。同一类选了多项时，符合一项即可。 | 条件组内同时匹配。 |
| visibilityGroups.nobodyHelp | 未设置条件，也未指定岗位。保存后，普通用户将看不到这项活动。 | 两种设置都为空。 |
| visibilityGroups.invalidSelection | 部分条件或岗位已不可用，请重新选择活动可见范围。 | 已选条件或岗位已变化。 |

## 说明区的取舍

- 语言复核同意去掉登录的 `passwordNote`、日程的 `participantSourcesHelp` 和本人资料的 `accountDescription`。它们分别复述两个输入框、两种添加方式和下方三个管理入口。保留登录校验、恢复码风险和口令在多组织间共用的说明。
- 两端的评分活动可见范围已共用 `visibilityHelp`。没有条件组时不必先展示组内匹配说明。缺失数据、读取失败、操作风险、当事人的姓名和真实状态不得按说明区一并去掉。
- 角色切换入口、权限管理、正式身份和服务端独用的规则名称保持原样。核对 `mixedTemplates.js` 及 `routes/rules.js` 后，保留 `scorerByAssignments`、`participantScope.all`、`participantScope.scorerOverlap`。前两者参与生成类别名称，第三项是服务端单独返回的规则冲突。显示选项仍按已有的「指定人员」与「按条件」区分。

## 已移除的 14 条旧文案

逐项检查小程序、网页、共享逻辑和服务端的引用后，删除下列失去用途的文案。登录的网页别名在 `scripts/locale-reference-bindings.json` 中登记为停用。网页的三处回归测试由独立实施人员改查界面结构。小程序测试保留不允许原引用重新出现的检查。

1. `login.view.passwordNote` 原为「请输入本人的学号和登录口令。」。输入框已有对应标题和占位提示。
2. `calendar.participantSourcesHelp` 原为「可以指定人员，也可以按工作角色筛选参会人。」。两个按钮已分别说明添加方式。
3. `home.text.accountDescription` 原为「管理本人的恢复方式、登录口令和登录设备」。下方各区标题已说明功能。
4. `scoringExtension.objectGroupHelp` 原为「同组对象可一起选择。」。填写可选分组时不再重复说明批量选择。
5. `scoringExtension.visibilityRules.activity` 原为「活动可见范围」。已有同名字段。
6. `scoringExtension.visibilityRules.activityValue` 原为「由本处设置决定。」。不提供新的信息。
7. `scoringExtension.visibilityRules.scoring` 原为「评分资格」。与说明合并。
8. `scoringExtension.visibilityRules.scoringValue` 原为「由评分规则决定。」。现有 `visibilityHelp` 已说明可见范围不授予评分权限。
9. `scoringExtension.visibilityRules.results` 原为「结果查看范围」。与说明合并。
10. `scoringExtension.visibilityRules.resultsValue` 原为「由结果查看规则决定。」。现有 `visibilityHelp` 已说明可见范围不授予结果查看权限。
11. 管理页 `publicationEffectLabel` 原为「公示生效后」。人员与对象两种公示说明已写明开启和保存的影响。
12. 管理页 `publicationPrerequisiteLabel` 原为「指定资格」。保留「请先为指定人设置结果查看规则。」。
13. 管理页 `publicationGenerateLabel` 原为「生成方式」。生成查看规则和生成评优规则的各自说明仍在。
14. 管理页 `publicationReferenceLabel` 原为「范围依据」。保留当前岗位的比较依据及同部门双方都没有职能组时的判断。

`publicationQuotaLabel` 仍用于 `publicationRuleDetails.wxml` 的名额字段，保留「名额要求」。`publicationQuotaHelp` 仍说明选满与上限的差别。两端不再读取已退役的 14 条文案。对照表内 66 条定稿及两种计数示例均与共享源输出一致。稳定引用测试通过，网页引用报告缺失 0 条。

## 截图复核

已复看主会话和界面实施人员留在 `tmp/ui-inspection/pass26` 的页面截图。网页 `web53/after/login.png` 中登录表单直接显示学号和口令。微信 `profile-compact/devices-1.png` 中「账号与登录」下直接显示登录口令和登录设备，仍有退出设备的影响说明。日程手机截图 `web53/e2e-output` 中的 `participant-editor.png` 已不再重复解释两种添加方式。

网页 `web53/after/activity.png` 和 `specified.png` 中可见「本组织所有有效岗位」「指定岗位」「选择岗位」，并已用一句话说明活动可见范围与评分及结果权限的区别。两张截图早于模式标签的最后一次修订。修订后已检查小程序和网页生成文件均为「按岗位分别评分」。这些截图使用模拟数据，实体手机及平板两个方向未完成现场验证。
