# 2026-12-30 门户、日程、消息和人事的看板场景

本页记录两端用户能看到哪些数据，以及如何核对原始列表。下文数字用于验收，界面文字见[独立语言审稿](boards-20261230-words.md)。考核、审核和场地另见[对应页面设计](boards-20261230-scenes.md)。

## O1　本人全部工作角色的消息概览

**位置和对象。** 登录后的成员和管理员共用门户。按 CHECK-47-40 的截图复核意见，两组数字并入各自的预览标题，移除原来单独占一行的双列卡片。组织与工作角色切换区、预览顺序、原查看全部入口、应用搜索和应用入口均保留。两栏独立更新。全部组织和工作角色的范围只在首个有完整计数的标题旁说明一次。若只有通知有结果，说明随通知标题显示。

| 区域 | 事实与边界 | 用户下一步 |
| --- | --- | --- |
| 待办标题 | 使用 `listTodos.total`。服务端先按组织、业务类别和事项编号去重再分页。假设返回 6 条，`total=153`，应显示 153。一次评分活动可以有多个待评分对象，仍只算一条该活动的待办。 | 有待办时进入消息中心的待办列表。保留原卡片打开业务、按需确认切换组织或工作角色的流程。 |
| 通知标题 | 同一次 `listNotifications` 响应提供 `unreadCount` 和 `total`。例为 4 条未读、共 11 条，细条填充占 4/11。已读完且总数大于 0 时，未读数为 0，仍可查看通知。 | 进入消息中心的通知列表，包含已读和未读。进入列表不写入已读状态。原通知卡继续在打开实际目标并取得确认后更新状态。 |

两栏均使用当前账号在所有可访问组织及工作角色中的授权范围。两项可能涉及同一件事，各自保留独立单位和分母。门户首批各取 6 条，无需加载剩余页。总量为 0、尚未读到、读取失败、部分组织缺失或总数无效时，隐藏对应数字及细条，保留原空状态和重试入口。读取到达顺序、翻页、删除回读、全部已读回读、切换组织或工作角色均须覆盖，未确认的操作不能当作成功。

小程序点击标题旁数字时，`openMessageBoardItem` 沿用 `openMessageCenter` 的可信消息页地址，携带 `scope=all`，避免上次选定组织缩小概览对应范围。常规入口保留原筛选行为。网页沿用 `goMessages(tab)`，新进入时 `organizationId` 为空，数字只读，同一目标只留原查看全部入口。只在用户打开具体事项时进入原业务导航和权限复核流程。

依据为 `miniprogram/subpackages/main/pages/portal/portal.js` 的 `loadMessageOverview`、`web/src/views/PortalView.vue` 的 `loadPreview`、`server/src/modules/audit/routes/notification.js` 的 `resolveScope`、`computeTodos`、`computeNotifications`，以及[消息接口](../message-api.md)。

## O2　按日期查看日程分布

**位置和对象。** 已有日程读取资格的用户在月视图查看所选月份。按 CHECK-47-42 的截图复核意见，上月、日期选择、下月和回到今天的控件同排显示。保留搜索、来源和范围筛选。月历左上展示有日程的天数，右上展示所选月日和当天日程数量。下方清单保留完整日期标题和原详情入口，省去重复计数。日期、星期和标记各自对齐，整格可点，条形本身不另设点击区域。

- 当前组织的 `getCalendar` 对指定时段一次返回可读实例。默认范围按本人参与判断。仅在原有管理范围可选且用户选中后，才纳入其他获准查看的实例。搜索按标题或地点，来源沿用手工安排、场地借用或场地活动。筛选和权限变化时与日历同步更新。
- 月视图用 `shared/calendarView.js` 的 `days` 产生 42 格。每格在原标记位置按 `day.items.length` 显示相对长度，取当前 42 格中的最大值作缩放基准。0 项不画条。各格保留日期及精确条数的读屏说明。点选某日后，在下方原清单逐条验证。
- 月度统计只取 `outside=false` 的自然月日期格。例为 30 天里 12 天有日程，11 月 2 日有 4 项，点选 11 月 5 日后右侧更新为当天的 3 项，月度统计不变。一天内时段重叠仍各计一次。跨日实例在其覆盖的各天分别计入，恰于次日零点结束则不占次日。总项数不能通过累加每日数量得出。
- 同月点日期格时，可直接选用本轮已读取的那一天。仅限页面可见、最近一次读取成功，且登录、工作角色、组织、查看范围、显示时区和月历窗口均未变化。跨月、切换范围或视图、重新进入、写入后和失败重试仍重新读取。打开详情仍由服务端逐条核对权限。
- 整月没有日程时显示覆盖天数为 0，所选日没有日程时显示该日 0 项。列表视图只展示所选自然月的实例数，沿用 `scheduleCount`。周、日视图保留原时间列。加载与读取失败期间隐藏统计，按原入口重试。取消、退出参会、编辑保存后都等原列表读回。

依据为 `miniprogram/subpackages/workspace/pages/calendar/calendar.js` 的 `load`、`render`、`web/src/views/CalendarView.vue` 的 `filtered`、`days`、`visibleItems`、`server/src/core/models/calendar.js` 的 `listForActor`。时间仍按既有系统时区和原实例起止边界计算。

## O3　查看当前筛选范围的通知

用户在消息中心选择全部组织或一个组织。按 CHECK-47-41 的截图复核意见，待办总数紧邻列表标题，通知未读数与总量放在批量操作左侧。已显示通知页签和比例时省去重复标题。无页签或无比例时保留通知标题。小程序只在未选中的页签保留原计数提示。两端均保留原组织筛选、批量操作和列表。数字只读，从原卡片打开业务。

依据为 `miniprogram/subpackages/message/pages/messageCenter/messageCenter.js` 的 `applyOverviewPage` 和 `web/src/views/MessagesView.vue` 的 `loadList`。只接受当前筛选同一次成功响应的 `total`、`unreadCount`。例如总数 11，未读 4，细条填充 4/11。翻页不累计两次总量。0 条通知、总数缺失、未读数超出总数、尚未获取数据、读取失败或部分组织失败时隐藏对应数字。待办只展示总量。

O1、O3 沿用原有写入确认和刷新流程。小程序单条已读取得确认后，可随同一条通知状态更新未读数。全部已读确认返回 0 条未读且范围未变时，可保留上一次完整列表的总量。删除或全部已读后仍有未读时，等待原列表刷新。网页批量操作后使用原有列表回读。切换组织、角色或账号后不可沿用之前的数字。

## O4　查询成员资料时核对在职和离任人数

具备成员目录权限的管理员在当前组织的人事成员资料模式查看结果。只在原检索控件和成员结果列表之间、或列表标题内显示只读分布，保留搜索、排序、原有筛选、批量工具、人员卡和详情。分布跟随现有查询变化，不建立第二个成员目录。

- 使用 `listHrProfileAdminData.rows` 或仅具有账号管理相关权限时的 `listHrGovernance.rows`。两份资料合并时沿用原有按成员编号匹配的结果。成员只计一次，不因多岗位重复。展示当前筛选结果人数及在职、已离开两组人数，比例分母为这一批符合条件的成员总数。
- 小程序使用完整的 `_hrProfileFilteredRows` 或构造它的同一数组。首屏只渲染 50 张卡，例如 75 名匹配成员含 63 名在职和 12 名已离开时，分母始终为 75。分批展示时保留已显示数量提示。网页使用 `AdminConsoleView.vue` 的 `filteredRows`。两端已展示全部结果时，有概览就不另列同一总数。搜索、筛选、重置、数据回读和行级更新均须重新核对，翻到下一批不改变总数。
- 只认服务端授权提供的 `membershipStatus` 为 `active` 或 `left` 的事实。小程序 `decorateDirectoryRow` 会为旧页面补充值，须在补值前确认原字段可用。状态不完整、原目录读取失败、已无权查看或没有匹配行时隐藏新分布。缺少岗位、审核、账号等字段时不推算对应状态。不展示学号、姓名或个人身份标识。

依据为 `server/src/core/models/hrAuthorization.js` 的 `basics` 和 `profileRow`、`server/src/core/routes/hrProfile.js`、`miniprogram/subpackages/scoring/pages/admin/modules/hrInfoBehavior.js` 的 `buildHrProfileRenderState`、`buildHrGovernanceListUpdates` 和 `refreshHrProfileRows`。小程序独立管理与工作台内嵌管理共用同一实现，需分别核对。

## 其余入口及复核

管理工作台随当前子应用及权限加载对应区域。已有门户的 O1 对成员和管理人员都适用，工作台不为概览预先读取其他子应用。本人资料和单人详情只操作本人或当前成员，无需再做人数统计。

组织与工作角色切换仅用来选择可用身份，保留原布局。组织设置非平台管理者通常仅查看本组织，平台管理者仍可从原列表维护组织。组织间复制的可分享配置、分享批次和接收组织计量单位不同，同一批次下的接收组织状态可以不同。已有分类数量和状态筛选可直接定位记录，不合计为办理进度。对应两端入口为 `identitySwitch` 与 `WorkRoleView.vue`、`settingsBehavior` 与 `AdminSettingsPanel.vue`、`organizationCopy` 与 `OrganizationCopyView.vue`。

本次设计不增加网络请求、定时刷新、独立缓存、评分查询或服务端计算。数字直接显示最终结果。动态效果限于图形随数据变化，卡片、列表、身份卡均保持静止。只给可操作的表面点击反馈。手机、Pad 竖屏和横屏验证窄屏与大数字、末行、长组织名称、滚动、角色切换和失败恢复。

依据[故障登记](../failure-register.md)的 WX-105、DASH-32-01 至 06、门户与日程历史问题，需复核 `scripts/message-performance-test.js`、`scripts/message-todo-pagination-test.js`、`server/test/messageBulkActionFrontend.test.js`、`server/test/calendarNavigationMini.test.js`、`scripts/hr-governance-integration-test.js`、人事 `hrDirectoryFilter.test.js` 与 `personnelUiContract.test.js`，以及网页 `portal-reliability.spec.js`、`message-overview.spec.js`、`message-scope.spec.js` 和 `calendar.spec.js`。设计记录只确认场景和数据来源，实施、自动化结果、微信编译和实体设备验证分开记录。
