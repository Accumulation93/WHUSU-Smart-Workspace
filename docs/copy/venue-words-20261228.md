# 场地借用的审批人和岗位用语

2026-12-28。场地申请人选第一步审批人，本步审批人选下一步审批人。管理员可以直接指定审批人，也可以按条件设置范围。选人时仍按岗位区分同一人的不同任职，人员选择器和已选列表保留姓名与岗位。历史详情记录提交或处理当时的岗位，缺失时不补当前岗位。

前端设计核实了小程序的 `venueBooking.wxml`、`pendingApprovals.wxml` 和 `venueManagementContent.wxml`，网页核实了 `VenueBookingDialog.vue`、`VenuePendingView.vue`、`VenueApprovalRules.vue`、`VenueFlowEditor.vue` 及详情组件。申请和待审批均可多选，管理端指定审批人的规则只选一个岗位。语料沿用场地模块中的“审批人”。逐条独立审阅，共放行 48 个原位置的固定文字，移除 1 条说明和 4 个重复的时间标签。

## 申请和待审批

下表页名对应 `shared/locales/zh-CN/generated/subpackages/venue/pages/<页名>/<页名>.js`。申请人选择允许指定第一步审批人的流程后显示首步字段。待办中只有选择通过且流程允许指定下一步审批人时才显示下步字段。取消选择不提交申请，确认选择只更新表单。

| 语料键 | 定稿 | 触发条件与下一步 |
| --- | --- | --- |
| venueBooking.copy_66a92fc57e | 指定第一步审批人（选填） | 借用申请中可跳过这个字段。 |
| venueBooking.copy_0522689efc | 选择第一步审批人 | 申请人打开选择器，核对姓名与岗位后确认。 |
| venueBooking.copy_3fc6899daa | 指定下一步审批人（选填） | 场地页待办中的通过表单，可跳过。 |
| venueBooking.copy_1f13a570b9 | 选择下一步审批人 | 通过时打开选择器，范围由下一步决定。 |
| venueBooking.copy_6986f4a5fd | 选择审批人 | 两种表单的按钮，已选名单另行展示。 |
| venueBooking.copy_e58fa637eb | 审批人名单加载失败，请重试。 | 两种表单请求名单失败时再次打开选择器，不表示申请提交失败。 |
| pendingVenueApprovals.copy_3fc6899daa | 指定下一步审批人（选填） | 独立待审批列表中的通过表单，可跳过。 |
| pendingVenueApprovals.copy_1f13a570b9 | 选择下一步审批人 | 打开下一步的选择器，按岗位多选。 |
| pendingVenueApprovals.copy_6986f4a5fd | 选择审批人 | 已选或未选均显示同一按钮。 |
| pendingVenueApprovals.copy_e58fa637eb | 审批人名单加载失败，请重试。 | 仅在名单请求失败时使用，空名单由选择器处理。 |

## 管理端规则

`venueFlowManagement` 位于共享语料根目录。服务端 `venueActivitySchedule.js` 只引用该文件的 `intervalInvalid`，本次两个键只用于前端。审批人的姓名、岗位标签与失效提示按原条件显示。

| 语料键 | 定稿 | 触发条件与下一步 |
| --- | --- | --- |
| venueManage.copy_777a6a2574 | 指定审批人 | 管理员选择指定人规则，继续选择一人的具体岗位。 |
| venueManage.copy_fa045c9cde | 按身份类别审批 | 按类别配置规则，下一项为审批身份类别。 |
| venueFlowManagement.approver | 审批人 | 指定人规则中的单选字段。 |
| venueFlowManagement.chooseApprover | 选择审批人 | 未选时的入口、选择器标题及缺选时的行动提示。原选项失效仍提示重新选择。 |
| venueManage.copy_7de8083e58 | 审批人条件 | 步骤内的一组条件，可编辑或删除。 |
| venueManage.copy_faae685bfa | 当前审批人范围 | 编辑条件时核对性质、部门、职能组与身份，不表示已选名单。 |
| venueManage.copy_9c9358d025 | 移除 | 小程序的直接通过规则也显示“为每一步设置可以审批的工作角色。”多步流程已有步骤列表与条件按钮。两端均已取消这行说明及其引用。 |
| venueManage.allowDesignateFirstApprover | 允许申请人指定第一步审批人 | 开启后申请人可在申请中选人，无须填写。 |
| venueManage.allowDesignateNextApprover | 允许审批人指定下一步审批人 | 开启后本步审批人通过时可指定下一步审批人。 |

## 详情与历史记录

`venueBookingDetail` 对应场地组件，`flowTimeline` 对应场地工具，`venueFacts` 对应共享语料根目录。仅显示历史记录中的事实，不将岗位名称当作审批人姓名。步骤的展开和收起复用现有文字，实际没有详情时不应提供该操作。

| 语料键 | 定稿 | 显示位置和意义 |
| --- | --- | --- |
| venueBooking.applicantAssignment | 提交时的岗位 | 场地页待办详情中的申请人岗位。 |
| venueBooking.approverAssignment | 处理时的岗位 | 场地页待办的已处理步骤。 |
| pendingVenueApprovals.applicantAssignment | 提交时的岗位 | 待审批详情中的申请人岗位。 |
| pendingVenueApprovals.approverAssignment | 处理时的岗位 | 待审批详情和网页步骤中的处理人岗位。 |
| venueManage.bookingAssignment | 提交时的岗位 | 管理端借用记录和待办详情。 |
| venueManage.approverAssignment | 处理时的岗位 | 管理端已处理步骤。 |
| venueBookingDetail.applicantAssignment | 提交时的岗位 | 共用借用详情中的申请人岗位。 |
| venueBookingDetail.approverAssignment | 处理时的岗位 | 共用借用详情中已处理步骤的岗位。 |
| myVenueBookings.bookingAssignment | 提交时的岗位 | 网页既有别名所指的提交岗位标签，保持与共用详情一致。 |
| venueApprovalHistory.applicantAssignment | 提交时的岗位 | 历史页保留键，当前详情实际使用共用组件。 |
| flowTimeline.historyAssignmentMissing | 未记录处理时的岗位 | 需要展示办理岗位但旧记录缺失。 |
| venueFacts.assignmentMissing | 未记录当时的岗位 | 借用或审批历史中需要岗位但资料缺失。 |
| venueFacts.submissionRoleMissing | 未记录提交时的岗位 | 申请记录缺少提交时的岗位。 |
| venueBookingDetail.copy_dcadcebf08 | 移除 | 共用详情通过 `node.meta` 直接显示时间，无须重复“审批时间”。 |
| venueBooking.copy_dcadcebf08 | 移除 | 场地页的步骤摘要已有时间。 |
| pendingVenueApprovals.copy_dcadcebf08 | 移除 | 待审批步骤模板使用 `node.meta`，网页使用 `step.time`。 |
| venueManage.copy_dcadcebf08 | 移除 | 管理端借用详情和审批窗口共用时间摘要。 |

## 岗位标记与审批历史

`workContextPresentation` 中的岗位性质仅在缺少完整岗位名时辅助辨识。优先使用记录原有的名称，不改组织输入的名称。审批历史同时按组织、本人和处理时的身份筛选，管理员也能进入，不能将所有记录都写成普通成员岗位的记录。

| 语料键 | 定稿 | 使用边界 |
| --- | --- | --- |
| workContextPresentation.assignmentNatureStaff | 本会岗位 | 本会任职，沿用人事页面的简称。 |
| workContextPresentation.assignmentNatureLiaison | 学院对接岗位 | 保留学院对接职责。 |
| workContextPresentation.assignmentNatureOther | 其他岗位 | 明确属于其他性质的岗位。 |
| workContextPresentation.assignmentFallback | 岗位信息不完整 | 缺少可用岗位描述时不推测姓名、部门和身份。 |
| workContextPresentation.contextFallback | 可用岗位 | 可切换的岗位已确定，名称缺失。 |
| venueApprovalHistory.copy_0804df041f | 仅显示你在本组织以当前角色审批过的申请。 | 两端列表标题下说明可见范围，避免把空列表理解为没有任何历史记录。 |
| venueApprovalHistory.copy_f3a46d24ad | 切换工作角色可查看其他岗位的审批记录。 | 小程序空列表指明可切换岗位查看，保留入口的正式名称。 |

## 权限和组织配置分享

沿用 `shared/locales/zh-CN/authorization.js` 中的键。权限管理区分人员字段、岗位字段和审批人候选名单。配置分享中，`shared/organizationCopyPresentation.js` 同时用岗位呈现审核发起条件和审批条件，不能把所有岗位标为审批人。场地借用规则记录被指定人的岗位，副本预览需让用户核对岗位，复制并不自动启用。

| 语料键 | 定稿 | 使用边界 |
| --- | --- | --- |
| fieldLabels.approverHrId | 审批人 | 审批人员字段，和岗位字段分开。 |
| fieldLabels.approverAssignmentId | 审批岗位 | 同一人多岗时按岗位授权。 |
| fieldLabels.allowDesignateFirst | 允许指定第一步审批人 | 申请人可指定的开关。 |
| fieldLabels.allowDesignateNext | 允许指定下一步审批人 | 本步审批人仅能指定下一步。 |
| resources.venue.approvalCandidates | 场地审批人候选名单 | 读取可选人员，不能据此审批。资源键为 `venue.approvalCandidates`。 |
| configurationCopy.designateFirst | 指定第一步审批人 | 流程选项的开关摘要。 |
| configurationCopy.designateNext | 指定下一步审批人 | 流程下一步的开关摘要。 |
| configurationCopy.bookingRuleTypes.identity | 按身份类别审批 | 规则按身份类别匹配。 |
| configurationCopy.bookingRuleTypes.person | 指定审批人 | 规则指定审批人，另列岗位供核对。 |
| configurationCopy.referenceKinds.assignments | 岗位 | 发起人和审批人条件通用，不能混同人员。 |

## 保留的入口名称和权限提示

仍需用户切换自己的工作角色时，保留与门户一致的入口名称。下表 16 个键保持原值，另有 1 个未用于界面展示的旧值。两个 `roles` 均为可切换的角色名称列表，例如“综合部负责人 / 办公室成员”。弹窗只要求切换，不意味着切换后自动审批。

| 页面或工具 | 键 | 保留原文 | 依据 |
| --- | --- | --- | --- |
| workContextPresentation | switchRequired | 请先切换到有权处理这项借用的工作角色。 | 弹窗说明需要切换身份。 |
| workContextPresentation | noAssignment | 请选择可提交借用申请的工作角色。 | 提交人选择本人身份，与指定审批人无关。 |
| workContextPresentation | switchAction | 切换工作角色 | 门户切换入口。 |
| venueBooking | contextSwitchRequired | 请切换工作角色后处理 | 待办卡片提示。 |
| venueBooking | switchToEligibleRoles | 请切换到以下任一工作角色后处理：${roles}。 | 已知可切换范围。 |
| venueBooking | requiredContextGeneric | 请先切换到有权处理这条借用的工作角色。 | 未列出具体角色。 |
| venueBooking | switchWorkContext | 切换工作角色 | 待办详情入口。 |
| pendingVenueApprovals | contextSwitchRequired | 请切换工作角色后处理 | 独立待办的卡片提示。 |
| pendingVenueApprovals | switchToEligibleRoles | 请切换到以下任一工作角色后处理：${roles}。 | 独立待办已知可切换范围。 |
| pendingVenueApprovals | requiredContextGeneric | 请先切换到有权审批这条借用的工作角色。 | 未列出具体角色。 |
| pendingVenueApprovals | switchWorkContext | 切换工作角色 | 独立待办入口。 |
| venueApprovalHistory | copy_5825b0b531 | 当前工作角色 | 当前显示范围，名称缺失时使用。 |
| venueApprovalHistory | copy_7c80a228a6 | 当前组织与工作角色 | 组织及岗位信息加载前的占位。 |
| venueManage | copy_0de5656de5 | 请切换到有权管理场地的工作角色 | 管理权限不足时的操作路径。 |
| venueManage | copy_2406186d54 | 请先保存或取消编辑，再切换工作角色。 | 编辑未结束，切换会中断本次编辑。 |
| venueManage | copy_bd8dff5ca7 | 当前工作角色没有场地管理权限 | 只说明当前角色的权限。 |
| venueBooking | copy_ad183b164d | 未设置工作角色 | 仅写入未在模板展示的 `heroIdentity`，不放行新增展示。缺少身份名称不能推断没有岗位。 |

## 复核记录

审批步骤中 `venueManage.copy_96aab98a23` 的“符合任意一组条件即可”保留原文。仅当同一步骤有两组及以上条件时，放在条件列表外显示一次。只有一组或由管理员审批时均不显示。

11 个语料源文件通过语法与补丁检查。48 个定稿与共享语料、小程序、网页实际加载值逐字相同，移除的 5 个键在三处均不存在。授权和场地流程语料的服务端副本也已核对。场地历史、岗位上下文、借用规则分享、记录展示、小程序待办及多流程模拟共 13 项针对性测试通过。另用一条模拟规则确认分享摘要分别显示指定审批人、场地名与含姓名的岗位说明。运行 `node scripts/copy-quality-audit.js --strict` 时，198 个文件、8268 条文案未命中质量规则。

语言复核查看了 `tmp/ui-inspection/pass26-web-steps/` 下 10 张网页截图。手机、平板、电脑三档的 `condition-groups-1.png` 均无多组提示，`condition-groups-2.png` 均只提示一次。三个 `venue-flow-editor.png` 均无顶部重复说明。`final-360-venue.png` 中自动通过和待处理步骤无展开箭头，已审批步骤保留时间、审批人姓名与意见。测试数据中的步骤名和审批意见保持原值。截图没有覆盖全部选择器及错误状态。语言复核未完成实体手机、Pad 竖屏和横屏现场验证。
