# 考核评分全链路界面语料复核（2026-12-09）

## 职责与范围

本稿由独立语言 Agent 审阅，前端逻辑设计由 `scoring_full_ui_design` 提供，业务与界面实施由主 Agent 安排。本稿核对了当前小程序活动、评分模板、评分人规则、结果、公示与评优、评分表的语料和调用位置。共享语料源是唯一运行来源；本稿不替代真实界面验收。

本轮首批修改 6 个共享语料文件，共修正 14 项既有文案，增加 20 个结构化字段/说明。保留 `scoringExtension.js` 原有未提交的地点名称、地址说明修稿，不修改用户填写的活动说明、题目、对象名称或说明。

## 场景核实

- 活动选择已经支持切换其他可见活动，“设为当前”设置默认入口，不再意味着所有后续评分只能进入该活动。位置：`activityBehavior.js` 的 `setCurrentActivity` 确认、网页 `AdminActivityPanel.vue` 同一确认。
- 评分规则和结果导出的活动缺失分支检查页面所选 `currentActivityId`，不是要求管理员修改全局当前活动。位置：`ruleBehavior.js` 的任务、保存、批量操作，以及 `resultBehavior.js` 的 `exportScoreResultsUnified`。
- 公示查看规则的自动生成按参与考核工作角色的部门/身份类别组合建立缺少的条目；评优指定规则的自动生成取已有查看规则。已有组合保持原状；生成的规则还需配置具体范围。依据：服务端 `publicationAuthorization.generate`。
- 删除查看规则前会检查是否有评优指定规则依赖；删除评优指定规则前会检查是否存在已保存名单，存在即拒绝删除。依据：服务端 `publications.js` 的 `deletePubViewRuleWithConnection`、`deletePubMeritRuleWithConnection`、`assertMeritClausesHaveNoDesignations`。旧确认“将清空相关评优名单”与事实冲突。
- “按名额指定人选”开关绑定 `clauseRequireExactQuota`；实际含义是是否必须选满名额，不是是否允许指定名单。
- 评分表的范围后显示 `item.startValue`，旧标签“最低分”错误；最低分已经是范围中的 `minValue`。小程序 `score.wxml` 和网页 `ScoringFillView.vue` 共用同一旧标签。

## 已放行的既有文案修稿

以下键均位于 `shared/locales/zh-CN/generated/subpackages/scoring/pages/`。这是共享源目录，允许手工修稿；两端运行副本仍须由主 Agent 生成。

| 文件与键 | 原文 | 定稿 | 理由与实施位置 |
|---|---|---|---|
| admin/admin.js：generateViewRulesHelp | 按本组织参与考核的工作角色所属部门和身份类别补建查看规则。生成后，请设置每条新增规则可以查看哪些成员的结果。 | 按参与考核的工作角色所属部门和身份类别生成缺少的查看规则，保留已有规则。生成后，请为新增规则设置可查看的结果范围。 | 避免“补建”；明确保留已有规则及下一步，不把对象活动限定成人员。 |
| admin/admin.js：generateMeritRulesHelp | 按已有查看规则的部门和身份类别补建评优指定规则，已有规则保持不变。生成后，请设置可指定哪些成员，以及评优名额。 | 按已有查看规则的部门和身份类别生成缺少的评优指定规则，保留已有规则。生成后，请设置评优对象范围和名额。 | 与真实生成来源一致，不把范围限定成人员。 |
| admin/admin.js：copy_063079dbec | 开启后，必须选满设定的人数。 | 设有名额上限时，开启后须选满；关闭后可以少选，但不能超过上限。 | 两态含义明确，“名额”兼容人员和对象；未设上限时不声称必须选满。 |
| admin/admin.js：copy_09bf239b61 | 评优人选指定权限 | 评优指定规则 | 这是子应用业务规则，避免与统一权限中心操作权限混淆。对象分支用下表专用标题。 |
| admin/admin.js：copy_10eaadc5f1 | 请先设置哪些人可以查看考核结果。 | 指定评优的工作角色须先有结果查看规则，再设置其可指定的对象和名额。 | 明确前置关系，避免只有命令却不说明为什么。 |
| admin/admin.js：copy_2e6a7d24f3 | 发布考核结果 | 公示设置 | 区块包括活动选择、公示开关和保存；原文像即时发布按钮。 |
| admin/admin.js：copy_a8bca898cb | 结果查看权限 | 结果查看规则 | 与实际规则编辑、统一权限中心的管理权限区分。 |
| admin/admin.js：copy_fa66c182e7 | 按名额指定人选 | 必须选满名额 | 准确对应布尔开关。 |
| admin/modules/publicationBehavior.js：copy_1c746ef3fb | 删除后将同时删除该类别的查看范围。确认删除？ | 删除这条结果查看规则及其查看范围？若仍有评优指定规则依赖它，需先调整相关规则。 | 说明真实依赖限制，保持确认语义。 |
| admin/modules/publicationBehavior.js：copy_323c50bf75 | 删除后将清空相关评优名单。确认删除？ | 删除这条评优指定规则？已有评优名单的规则不能删除，请先调整名单。 | 删除不清空受保护名单，修正错误承诺。 |
| admin/modules/activityBehavior.js：copy_02d6607d13 | 后续评分将进入该活动。 | 进入考核评分时将默认显示这项活动，仍可切换其他可见活动。 | 说明默认活动而非唯一活动。 |
| admin/modules/ruleBehavior.js：copy_4e36c10a9e | 请先设置当前评分活动 | 请选择评分活动 | 指向当前页面可用操作，7 字适合短提示。 |
| admin/modules/resultBehavior.js：copy_4e36c10a9e | 请先设置当前评分活动 | 请选择评分活动 | 导出缺少所选活动，不要求更改默认活动。 |
| score/score.js：copy_0e686e89bb | 最低分： | 起始分： | 实际值为 startValue；两个前端共用。 |

## 已放行的结构化新增语料

所有新增键不含变量。字段和对应值应分栏或分组展示，不能把标签和全文重新拼成一串。说明正文保持完整句子，不强行压成短标签。

| 文件 | 键 | 定稿 | 使用位置 |
|---|---|---|---|
| admin/admin.js | publicationEffectLabel | 公示生效后 | 公示开启效果说明行。 |
| admin/admin.js | publicationPrerequisiteLabel | 指定资格 | 评优指定规则与查看规则的前置关系。 |
| admin/admin.js | publicationGenerateLabel | 生成方式 | 两处自动生成规则说明。 |
| admin/admin.js | publicationReferenceLabel | 范围依据 | 同部门、同职能组如何判断。 |
| admin/admin.js | publicationQuotaLabel | 名额要求 | 必须选满/允许少选说明行。 |
| admin/admin.js | publicationScopeLabel | 适用范围 | 只读规则详情的 scopeLabel。 |
| admin/admin.js | publicationTargetIdentityLabel | 对象身份类别 | 只读人员规则的 targetIdentity，非人员对象不显示。 |
| admin/admin.js | publicationNatureLabel | 工作角色性质 | 只读规则性质字段，明确其所属查看者/目标区块。 |
| admin/admin.js | publicationDisplayLabel | 显示方式 | 分数/等第字段。 |
| admin/admin.js | publicationQuotaHelp | 设有名额上限时，开启后须选满；关闭后可以少选，但不能超过上限。 | 人员和对象共用的选满开关说明。 |
| admin/admin.js | publicationObjectOpenHelp | 开启并保存后，符合查看规则的工作角色可查看对象评分结果，符合指定规则的工作角色可选择入选对象。 | 对象活动的公示效果说明。 |
| admin/admin.js | publicationObjectRulesTitle | 入选对象指定规则 | 对象活动的指定规则标题、规则列表标题；不得替代最终“入选对象”名单标题。 |
| admin/admin.js | publicationObjectScopeTitle | 可指定哪些对象入选 | 对象活动范围选择的字段标签。 |
| score/score.js | questionDescription | 分值说明 | 题目用户填写的 scoreLabel，不改写其值。 |
| score/score.js | scoreRange | 评分范围 | minValue–maxValue。例：0–100。 |
| score/score.js | startValue | 起始分 | startValue。例：60，不冒称最低分。 |
| score/score.js | stepValue | 分值间隔 | stepValue。例：0.5。 |
| score/score.js | department | 部门 | 当前评分人/被评分人工作角色的部门。 |
| score/score.js | identity | 身份类别 | 同一工作角色的身份类别。 |
| score/score.js | workGroup | 职能组 | 同一工作角色的职能组；缺失时不空占一行。 |

## 保留及结构判断

1. 活动说明占位“填写评分活动说明”语义正常。它是多行编辑区，不靠改文案或对整段正文强制居中修复留白。字段标签、空态第一行的垂直位置由 UI 实施核对；多行正文保留正常阅读顺序。
2. 活动可见范围、评分资格、结果查看范围是三种不同判断。`scoringExtension.visibilityRules` 的三行结构及现有文案保留；不可将活动可见描述成取得评分/结果权限。
3. `scoringExtension.location` 的提交拒绝说明明确“尚未提交”和本页分数保留，现阶段保留；“现场评分”只表示按位置限制提交，不宣称防止伪造位置。
4. 对象可选分组说明、来源停用、保存后不可替换关联等已有语料保留。空分组不应在普通卡片显示“未分组”，但规则中的显式空分组条件不能删。
5. 评分模板的题目内容、最低分、最高分、起始分和分值间隔含义不同，保留既有术语；结构化时必须显示正确字段，不能因卡片紧凑合并含义。
6. 公示查看者、被查看者、指定人、候选人的工作角色性质不互换。复用 `identityNatureRelations` 现有专用标签；通用“工作角色性质”只放在已明确上下文的详情区。
7. 人员评优 `scoringPublication.awardSelection` 与对象评优 `scoringExtension.objectAwardSelection` 的人数/项数、候选变化、名单冲突和保存结果不确定提示保持分开。普通端已指定数、超额数已有局部样式；是否需要升级标签须看实际截图，不能仅凭 text 标签判定样式错误。完整错误说明仍放独立说明容器。
8. 评分记录详情遇对象目标应复用 `scoringExtension.targets`，不能恒显示“被评分人”；实施前需核对实际响应 `targetKind` 字段，语言审阅不能代替接口验证。
9. 活动卡的说明和开始/结束日期应有字段层次，复用已有标签即可；不额外制造第二套时间文案。

## 当前验证与未完成项

已核对上述源码上下文及关键服务端行为。语言定稿已放行，结构建议已交给设计/实施 Agent；尚未获得改后微信截图，不能将实际界面复核、手机/Pad 现场验收或互评与定位全链路验证记为通过。主 Agent 负责生成两端副本、语料引用检查、编译及现场证据；语言 Agent 按实际截图继续核对本稿定稿和语义位置。

## 第二轮：公示截图与按钮定稿

已查看 `tmp/scoring-publication-lower.jpg`。截图中的规则编辑说明、两处标题语义与源码对应；结果查看规则列表仍使用旧“权限”标题与空态，补齐为规则。用户明确要求评优操作为两列两行：第一行保存/新增，第二行应用/生成。实施 Agent 负责布局与事件，本稿只调整语料。

以下新增 9 项修稿均在 `admin/admin.js`，不改变规则选择、批量替换或权限条件。

| 键 | 原文 | 定稿 | 理由 |
|---|---|---|---|
| saveMeritDesignationRule | 保存评优指定规则 | 保存评优规则 | 用户明确指定；所在区块已经说明指定用途。 |
| newMeritDesignationRule | 新增评优指定规则 | 新增评优规则 | 用户明确指定。 |
| applySelectedMeritRules | 应用到所选评优指定规则 | 应用到所选规则 | 用户明确指定；保留“所选”区别单条保存。 |
| generateMeritRules | 生成评优指定规则 | 生成评优规则 | 用户明确指定，位于应用操作同一行。 |
| newResultViewRule | 新增结果查看规则 | 新增查看规则 | 与现有“保存查看规则”“生成查看规则”保持同组表达；区块标题交代结果查看。 |
| applySelectedViewRules | 应用到所选查看规则 | 应用到所选规则 | 与评优同一操作表达，作用范围由当前区块确定，确认弹窗仍说明替换内容。 |
| copy_17903d1b98 | 考核结果查看权限 | 结果查看规则 | 与规则编辑标题统一。 |
| copy_efd3ffe3d3 | 尚未设置结果查看权限 | 尚未设置结果查看规则 | 空态描述缺少业务规则，不声称缺少统一权限中心授权。 |
| copy_d6bea542aa | 暂无可指定评优人选的身份类别 | 尚未设置评优指定规则 | 空态基于规则列表为空，而非身份类别目录为空；兼容对象活动。 |

结果查看四个按钮定稿为“保存查看规则／新增查看规则／应用到所选规则／生成查看规则”，第一行保存/新增，第二行应用/生成。按钮为 6–7 个字，必须保留合适的点击高度，不通过缩小字体或禁止自然增高维持排列。

截图还显示“全选筛选结果”“反选当前列表”换行。此处只有一张受筛选控制的列表，可以复用已放行的短操作“全选”“反选”，保留现有筛选作用范围；如后续由实施 Agent接入，需在实际截图再次确认。

本轮截图为手机宽度模拟器证据，不代表实体手机、Pad 竖屏或 Pad 横屏验收通过。

## 第三轮：评分人类别按钮与活动说明层级

已查看 `tmp/scoring-e2e-rule.jpg`：评分人类别的保存、新增、应用三个按钮挤在第一行，生成单独第二行；前两项出现断行。独立语言定稿如下，设计 Agent 已将其接入共享源，保持第一行保存/新增、第二行应用/生成。动作对象是评分人类别，不是被评分范围或整项评分活动。

| 键 | 原文 | 定稿 |
|---|---|---|
| saveScorerCategory | 保存评分人分类 | 保存类别 |
| createScorerCategory | 新增评分人分类 | 新增类别 |
| applyToSelectedScorerCategories | 应用到所选分类 | 应用到所选类别 |
| copy_40f8a2873c | 生成评分人分类 | 生成类别 |

用户进一步要求活动说明依附活动名称。已核对普通端 `workspace/pages/home/home.wxml` 中活动选择卡与说明卡的同级关系，以及管理端 `activityPanel.wxml` 中名称、状态、说明的顺序。以下结构复用语言放行，不新增系统文案：

- 普通端将说明移入活动选择卡，紧随活动选择器，以次一级的字体/字重展示；说明仍属于当前所选活动，切换时与名称同步。
- 管理端列表将说明紧接名称，状态和日期置于其后；网页管理端同样处理。保留用户原文和自然换行，不添加重复“说明”标题，不把说明做成独立同级标题；无说明时不渲染空壳。
- 编辑表单的名称与说明仍为独立输入字段，不因展示层级调整而合并输入或改变保存含义。
- 日期使用已有 `copy_296051824f`（开始日期）、`copy_932ce40cfb`（结束日期）字段标签。点分隔例 `2026.12.09` 只用于显示，不改变原始日期值或持久化格式，不把日期转换为绝对时间。

以上是语言及结构复用审核；最终字体、留白、长说明与三档设备效果仍由实际截图验证。
