# 审核申请步骤与审批人用语复核

2026-12-28。审核流程设计与语言审阅分工核实了申请步骤、审批条件、指定人员、历史记录和文件验证授权。下表的定稿已通过语言审阅，仅适用于列出的场景。除注明停用或拆键的行，均沿用原引用和参数。实施、同步与现场核对分别记录。

## 范围和判断

- 申请页面沿用相邻的「审批步骤」「审批意见」，选择对象称「审批人」。审批人可以有多个岗位，选择器仍按 `assignmentId` 选中和保存。姓名、岗位标签、步骤名和申请人填写的内容保留原值。
- `server/src/modules/audit/utils/auditConditionFacts.js` 返回的人员姓名可能不含岗位信息。仅当界面另有明确的岗位事实时才显示岗位选项，不根据姓名推断岗位，也不把两个岗位算成两个人。
- `shared/auditConditionView.js` 同时生成审批和发起条件。用同一岗位满足一组中的全部条件，不得用不同岗位分别满足。多组只须满足一组，同一项列出多个值时只须符合其中一个。
- 「切换工作角色」「当前工作角色」指向实际会话和切换入口，保留原名。工作角色性质是配置字段，不在本轮改名。没有详情时是否可展开由呈现逻辑判断，不用解释文字代替判断。
- 唯一运行语料位于 `shared/locales/zh-CN/`。下列静态条目不带变量。动态条目用 `labels` 表示真实岗位标签列表，例如「学习部 负责人」，用 `department`、`group`、`identity` 表示部门、职能组和身份类别，例如「学习部」「策划组」「职委」。示例不写入界面。

## 申请与审批记录

前 11 项对应 `generated/subpackages/audit/pages/submissionDetail/submissionDetail.js`，末项对应 `generated/subpackages/audit/pages/myApprovalHistory/myApprovalHistory.js`。核对了小程序新建、修改和审批流程，以及网页的 `AuditStepPreview.vue`、`AuditSubmissionView.vue`。

| 键 | 原文 | 定稿 | 场景与处理 |
| --- | --- | --- | --- |
| copy_0b61c482f3 | 添加审批工作角色 | 添加审批人 | 自定义流程新增或修改审批人。 |
| copy_0b9e83ebb1 | 不指定时，系统会按下一步的审批条件确定可审批的工作角色。 | 停用 | 字段已标选填，保留下一步名称与条件，去掉空选下重复说明。 |
| copy_10d3269bb4 | 请重新选择工作角色 | 请重新选择身份类别 | 新建与修改步骤时，在身份目录中未找到已选身份类别。 |
| copy_3fc6899daa | 指定下一步审批人（可选） | 指定下一步审批人（选填） | 审批人可选填下一步人选，与场地一致。 |
| copy_759682a69b | 指定工作角色审批 | 指定审批人 | 已选单岗摘要、选择器标题和网页选择按钮。保留已有岗位标签。 |
| copy_e31ec452dd | 指定人员审批 | 指定审批人 | 只有一位候选人且没有明确岗位事实，保留独立键。 |
| assignmentLabelUnavailable | 工作角色信息不完整 | 岗位信息不完整 | 选择卡或当前任职缺少岗位标签时保留提示。 |
| assignmentUnit | 个工作角色 | 个岗位 | 计数对象为岗位。未发现现用引用，不增加入口。 |
| legacyAssignmentSnapshotUnavailable | 未记录当时的工作角色 | 未记录当时的岗位 | 历史事件无岗位快照。 |
| submissionRoleMissing | 未记录提交时的工作角色 | 未记录提交时的岗位 | 提交记录缺少当时的岗位。 |
| approvalRoleMissing | 未记录审批时的工作角色 | 未记录审批时的岗位 | 审批记录缺少当时的岗位。 |
| myApprovalHistory 里的 legacyAssignmentSnapshotUnavailable | 未记录审批时的工作角色 | 未记录审批时的岗位 | 我的审批历史与申请详情使用相同说法。 |

## 管理端审批配置

前 6 项对应 `generated/subpackages/scoring/pages/admin/admin.js` 中的审核专用键，后 3 项对应同目录 `modules/auditBehavior.js`。核对了小程序 `adminWorkbenchContent.wxml`、`auditBehavior.js` 和网页 `AdminAuditTemplatePanel.vue`、`AuditConditionEditor.vue`。

| 键 | 原文或原调用 | 定稿 | 场景与处理 |
| --- | --- | --- | --- |
| copy_1af11a9ca5 | 允许发起人指定这一步的审批工作角色 | 发起人可指定这一步的审批人。 | 首步已允许指定，保留可指定人选的操作者。 |
| copy_5b18d7f5ee | 允许上一步的处理人指定这一步的审批工作角色 | 上一步的处理人可指定这一步的审批人。 | 后续步骤已允许指定，保留操作者。 |
| copy_a5674f1e5b | 符合本步骤审批条件的工作角色可以处理 | 停用 | 关闭指定时下方已有实际条件，不额外显示说明。申请详情同名键单独复核。 |
| copy_ec94756105 | 允许指定这一步的审批工作角色 | 允许指定这一步的审批人 | 控制是否允许指定的开关。 |
| auditSelectAssignments | 选择审批工作角色 | 选择审批人 | 选择器标题。 |
| auditSelectAssignmentsHint | 先找到人员，再选择要安排审批的具体工作角色。 | 请选择审批人及其审批岗位 | 空字段提示，明确多岗时具体选哪一岗。 |
| copy_e5d78a79f7 | 请选择负责审批的工作角色。 | 请选择审批人。 | 指定审批人时完全未选。若已有失效记录，保留选项不可用的提示。 |
| starterRequired | 新增，曾先报选项不可用或请至少选择一项 | 请选择可发起申请的成员。 | 指定发起人时完全未选，与审批人分键。 |
| verificationGranteeRequired | 新增，曾误用审批人提示 | 请选择要授予文件验证权限的成员。 | 旧授权界面未选被授权人，按 `granteeHrId` 判断，不涉及选择审批岗位。 |

## 申请与审批条件

以下条目对应 `auditConditions.js`。动态条目沿用原参数顺序，说明只在对应条件出现时展示。

| 键 | 原文 | 定稿 | 场景与处理 |
| --- | --- | --- | --- |
| assignmentNatureMismatch | 指定的工作角色不符合原模板的性质要求，请重新选择。 | 所选岗位的性质不符合原模板要求，请重新选择。 | 原模板限制岗位性质，选择不匹配。 |
| assignmentNatureUnknown | 无法核实该工作角色的性质，请改选其他工作角色。 | 无法确认所选岗位的性质，请选择其他岗位。 | 无法核实岗位性质，不推断为不符合。 |
| assignmentNatureConflict | 原模板对该工作角色的性质要求不一致，请改选其他工作角色或修改原条件。 | 原模板对该岗位的性质要求不一致，请选择其他岗位或修改原条件。 | 不同原条件对同一岗位的性质要求有冲突。 |
| starterConditionGroupsHint | 发起申请时使用的工作角色须符合任意一组条件。同组条件须由同一个工作角色同时满足。 | 发起申请时，所用岗位须满足其中一组的全部条件。 | 发起范围按组判断，不能用多个岗位拼合。 |
| starterIdentityScopeHint | 发起申请时使用的工作角色须同时满足以下条件。 | 发起申请所用的岗位须同时满足以下条件。 | 发起时的同一岗位须同时匹配。 |
| starterAssignmentsCondition | 以下工作角色可以发起申请：{labels}。 | 可发起申请的岗位：{labels}。 | 按确切任职授权，不扩展到此人的其他岗位。 |
| starterRangeUnavailable | 暂时无法确认哪些工作角色可以发起申请。 | 暂时无法确认谁可以发起申请。 | 范围无法解析，不声明无人可发起。 |
| approvalConditionGroupsHint | 符合任意一组条件即可。同组条件须由同一个工作角色同时满足。 | 同一岗位须满足其中一组的全部条件。 | 说明多组与同一岗位的关系。 |
| approvalAnyGroup | 符合任意一组即可 | 满足任意一组条件即可。 | 预览有多组条件时显示。 |
| approvalSameRole | 同一工作角色须满足本组全部条件 | 同一岗位须满足本组全部条件。 | 预览有多个限制维度时显示。 |
| approvalAnyPerson | 以下任一人审批 | 以下任一人均可审批。 | 人员名单多项，任一人可处理。 |
| approvalAnyAssignment | 以下任一工作角色审批 | 以下任一岗位均可审批。 | 明确按岗位授权多项，包括同人多岗。 |
| approvalIdentityScopeHint | 工作角色须同时满足以下条件，并有权审批此步骤。 | 审批岗位须满足以下全部条件，并有权审批这一步。 | 保留实际审批权限的限制。 |
| approvalSpecificValuesHint | 同一类中列出多个选项时，符合任意一个即可。 | 同一项有多个选项时，符合其中一个即可。 | 同一个条件列出多个值时显示一次。 |
| approvalAssignmentsCondition | 以下工作角色可以审批：{labels}。 | 指定审批岗位：{labels}。 | 审批岗位标签列表，仅有人员姓名时用原有人员键。 |
| allIdentityApprovers | 本组织内，身份类别为「{identity}」的工作角色可以审批。 | 审批人须在本组织任职，身份类别为「{identity}」。 | 旧模板在本组织内按身份类别筛选。 |
| sameDepartmentApprovers | 与提交申请时的部门相同且身份类别为「{identity}」的工作角色可以审批。 | 审批人须来自申请人提交时所在的部门，身份类别为「{identity}」。 | 以提交时的部门为准。 |
| sameWorkGroupApprovers | 与提交申请时的职能组相同且身份类别为「{identity}」的工作角色可以审批。 | 审批人须来自申请人提交时所在的职能组，身份类别为「{identity}」。 | 以提交时的职能组为准。 |
| departmentApprovers | 「{department}」内，身份类别为「{identity}」的工作角色可以审批。 | 审批人须在「{department}」任职，身份类别为「{identity}」。 | 指定部门与身份类别。 |
| workGroupApprovers | 在「{department}」的「{group}」内，身份类别为「{identity}」的工作角色可以审批。 | 审批人须在「{department}」的「{group}」任职，身份类别为「{identity}」。 | 保留部门和职能组，避免同名组混淆。 |

## 步骤调整后的引用复核

以下 4 条为 `generated/subpackages/audit/pages/submissionDetail/submissionDetail.js` 的旧标签。核对两端页面、别名和调用后，确认均无现用引用。小程序 `auditFlowNode` 模板继续展现经办人和时间，不能因为标签退役而移除历史事实。

| 键 | 原文 | 定稿 | 应用范围 |
| --- | --- | --- | --- |
| copy_1fac292fcb | 处理人 | 停用 | 摘要显示 `node.operatorName`，直接审批另标处理身份。 |
| copy_a5674f1e5b | 按审批条件确定审批人 | 停用 | 申请详情中的旧说明已无引用，与管理端同名键分别核对。 |
| copy_aa5c293ca5 | 处理时间 | 停用 | 摘要显示 `node.processedAtText`。 |
| copy_ca1c2400cc | 操作时间 | 停用 | 事件摘要显示 `node.time`。 |

## 本轮验证

语言审阅共 45 项，修订 37 项，新增 2 个独立提示，停用 6 个已无调用的键。逐项对照审稿表与 5 份运行语料，核对 7 个动态句的变量和 10 种呈现情况，覆盖人员与岗位、发起与审批、同一项多值、多组条件、5 种旧模板范围。核对了小程序和网页的空选分支，以及小程序文件验证授权的被授权人提示。

5 份 JavaScript 语法检查与差异检查通过。`node scripts/copy-quality-audit.js --strict` 在本次检查的 198 个文件、8,268 条文案中未报问题。审计另列 783 个需要人工判断的动态或聚合引用，该数量不代表本轮逐项复核范围。微信和网页的截图比对、手机与 Pad 两种方向的现场验证尚未计入本记录。
