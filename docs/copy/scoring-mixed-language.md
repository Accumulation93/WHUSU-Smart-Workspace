# 评分模板模式与精简提示

本稿按 [使用场景](scoring-mixed-scenes.md) 放行，取代 [类别模式旧稿](scoring-mode-language.md) 中把主观或客观当作整个类别属性的部分。下文列出的新增与修改均为静态文字，无参数。未调整业务数据、用户填写的内容和历史成绩。保留在语言库的简短说明并不要求在每个画面重复展示。

## 模板模式与客观数据

来源为 [objectiveScoring.js](../../shared/locales/zh-CN/objectiveScoring.js)。以下各项已放行。

| 键 | 定稿 | 显示条件 |
| --- | --- | --- |
| modeLabel | 评分模式 | 原字段名移到每份模板配置 |
| subjectiveTitle | 主观评分 | 左侧选项及对应模板标签 |
| categoryTitle | 客观录入 | 右侧选项及对应模板标签 |
| title | 客观数据 | 成员端原任务页签 |
| myImports | 我负责的客观数据 | 本人获分派的任务，与规则管理分区 |
| invalidMode | 评分模式无效，请重新选择主观评分或客观录入。 | 请求存在非法模式 |
| modeMissing | 未能识别模板的评分模式，修改未保存。请在网页版核对每个模板的评分模式后再保存。 | 已有客观配置，旧请求未携带必要模式且保存已被拒绝 |
| legacyCategoryLabel | 独立录入类别 | 仅限原先独立保存的类别，不用于混合模板 |
| subjectiveScopeHint | 筛选和批量应用规则不影响独立录入类别。 | 仅在独立项可见时说明例外 |
| noMatchingSubjective | 没有匹配的评分人类别，请调整筛选条件。 | 评分人类别有记录但筛选结果为空 |
| categoryHint | 更改录入人会影响本类别的所有规则。 | 独立类别调整录入人 |
| categoryReadonly | 沿用本类别的录入人。如需更改，请编辑已有规则。 | 追加独立规则 |
| firstRuleHint | 请先设置第一条规则。 | 不在普通编辑页常驻 |
| weightHint | 规则得分乘以权重后计入总分。 | 编辑页不重复展示 |
| templateHint | 修改模板的题目或分值后，所有受影响的规则都需重新录入分数。 | 独立录入规则引用模板 |
| legacyHint | 可继续录入总分，或选择模板按题录入。 | 原来只记一个总分的规则 |
| questionHint | 客观录入须填写每题分数。 | 不重复附在逐题输入旁 |
| resultHint | 同一规则下，每个对象只保留最后保存的分数。 | 录入时至多显示一次，结果列表不展示 |
| fileHint | 按 CSV 或 XLSX 模板逐行填完所有题。整行分数留空或未列出的对象保留原分数，0 计为零分。 | 按题导入前 |
| singleScoreHint | 按 CSV 或 XLSX 模板填写。留空保留原分数，0 计为零分。 | 按总分导入前 |

## 活动、评分和分数设置

来源为 [scoringExtension.js](../../shared/locales/zh-CN/scoringExtension.js)。以下各项已放行。

| 键 | 定稿 |
| --- | --- |
| templateWeightHelp | 权重可大于 1，填 0.4 表示 40%。 |
| objectKindHelp | 可选已有对象，也可自定义。 |
| sourceUnavailableHelp | 对象已删除或停用，无法再评分。已有记录保留。 |
| sourceBindingHelp | 保存后不能更换对象，名称沿用添加时的内容。 |
| objectGroupHelp | 同组对象可一起选择。 |
| objectDraftHelp | 对象随活动一起保存。 |
| unavailableAssignmentHelp | 此工作角色已不在可选名单中。原选择已保留，可重选或移除。 |
| objectCompleteRequiredHelp | 评完全部对象后才计分。 |
| visibilityGroups.unionHelp | 符合任一组条件或被指定的工作角色可见。 |
| visibilityGroups.groupHelp | 组内各项须同时满足，每项匹配一个值即可。 |
| visibilityGroups.nobodyHelp | 未设置可见范围，保存后普通用户无法查看活动。 |
| visibilityHelp | 活动可见范围不决定评分和查看结果的权限。 |
| scoreOptions.template.help | 填一个正数作为间隔，或用逗号分隔可选分数。 |
| scoreOptions.template.importHelp | “分值间隔”可填正数或可选分数列表，如 0,2,3,5,8。 |

以下键均属同一文件的 `unknownRatio`。界面优先使用标题、带单位的字段和输入占位。普通表单撤下逐项说明，作答页也撤下常驻长段 `fill.scoreHelp`，仍保留统计及超限错误。上限可填 0 至 100，最多两位小数。指定模板后必须填写上限，不概括成所有输入框均可留空。

| 键 | 定稿 |
| --- | --- |
| template.help、policy.help | 仅统计可选“不了解”的题目。 |
| template.placeholder、policy.percentPlaceholder | 0 至 100% |
| policy.title | 主观评分的“不了解”上限 |
| policy.activityTotal.label | 每人活动累计上限（%） |
| policy.activityTotal.help | 本活动内按评分人累计，留空不限。 |
| policy.scorerTotal.label | 每人本规则累计上限（%） |
| policy.scorerTotal.help | 本规则内按评分人累计，留空不限。 |
| policy.clauseAll.label | 每人单份评分表上限（%） |
| policy.clauseAll.help | 按本范围的主观评分模板合计，留空不限。 |
| policy.partial.title | 指定模板单次上限（%） |
| policy.partial.help | 每次只统计所选模板。 |
| policy.partial.add | 添加限制 |
| policy.partial.templateSelection | 适用模板（可多选） |
| policy.partial.templateHelp | 请至少选择一个模板。 |
| policy.noClauseTemplates | 请先添加主观评分模板。 |
| fill.ratio | 本表“不了解”比例 |

## 评分人、结果公示和资格

来源为 [评分管理语言源](../../shared/locales/zh-CN/generated/subpackages/scoring/pages/admin/admin.js)。以下各项已放行。

| 键 | 定稿 |
| --- | --- |
| copy_1a978b0d52 | 按部门 |
| copy_12367d56b7 | 按身份类别 |
| copy_e1d94e445d | 全选结果 |
| reverseFilteredRules | 反选结果 |
| copy_cc82c2aee6 | 取消全选 |
| copy_8d32562588 | 添加被评范围 |
| copy_6dd2900f2a | 取消范围编辑 |
| generateScorerCategoriesHelp | 按部门和身份类别生成，同时更新已有类别。 |
| generateViewRulesHelp | 按参评部门和身份类别补齐查看规则，再设置查看范围。 |
| generateMeritRulesHelp | 按已有查看规则补齐评优规则，再设置范围和名额。 |
| publicationOpenHelp | 开启并保存后，用户可按各自权限查看结果或指定评优人选。 |
| publicationObjectOpenHelp | 开启并保存后，用户可按各自权限查看结果或指定入选对象。 |
| publicationQuotaHelp、copy_063079dbec | 有名额上限时，开启后须选满，关闭后可少选但不能超额。 |
| copy_10eaadc5f1 | 请先为指定人设置结果查看规则。 |
| meritScopeHelp | 人选的同一工作角色须满足身份和范围要求。部门、职能组按指定人的当前工作角色判断。 |
| resultScopeReferenceHelp | 部门和职能组以查看者的当前工作角色为准。 |
| sameWorkGroupScopeHelp | 同部门双方均无职能组时，也视为同组。 |

三条说明已经分别核对并撤下。原 `copy_47cdc1cd32` 重复说明关闭自评的效果，保留自评开关。原 `copy_4cf8cbfee4` 重复说明须全部完成的条件，保留开关和结果未计入的实际原因。原 `copy_9c8b8eb1de` 重述按工作角色评分，保留标题和标签。未清理相邻的权限、名额或历史范围告知。

开发者工具的被评分人范围编辑截图中，原“取消编辑被评分人范围”的末字单独换行。两端保留原位置和按钮用途，用“取消范围编辑”区分上方单份模板的“取消”。新建范围时用“添加被评范围”，编辑已有范围时沿用“保存被评分人范围”。这些操作都作用于当前类别草稿，提交类别仍使用“保存类别”。

## 复用与复核

重评确认继续使用 `scoringExtension.rescoreRequiredTitle`、`rescoreRequiredBody` 和 `rescoreRequiredConfirm`。标题为“保存后评分记录将作废”，按钮为“确认保存”。正文只接收服务端核实的规则数、提交人数、对象数、作废总记录数及其中的客观记录数。例如规则 1 条、提交人 2 人、对象 2 个、记录 3 条、其中客观 1 条时，显示“本次修改涉及 1 条规则和 2 个评分对象，共有 2 人提交过相关分数。保存后，共有 3 条记录将作废，其中 1 条是客观分数记录。请重新完成主观评分并重新录入客观分数。是否继续保存？”仅客观记录受影响时只提示重新录入。普通主观确认沿用原文。

已核对原有的离开草稿、预览、覆盖、范围缩减、删除、未确认结果、名单更新失败及超出名额等提示。它们保留原有触发条件与动态变量，不能因压缩普通说明而删掉确认。已核对任务、结果和公示等页面的姓名、对象名称、活动介绍及其他业务文字，这些值不调整。本稿记录语言放行和源码核查，设备验证由实施记录另列。
