# 消息 API 与加载契约

## 2026-12-31 门户集中加载消息

待办、通知列表与计数按有效工作角色分别读取。任一角色读取失败时保留其他角色的结果，响应维持 `status=success` 和 `partial=true`，操作流水单独记为 `partial`。遇到查询列不存在时，仅记原因分类 `message_schema`，不写入组织名、SQL 或错误原文。完整的空列表仍记为 `success`。

门户同时请求 `listTodos` 和 `listNotifications`。两者与 `getTodoCount`、`getNotificationUnreadCount` 各计 1 份，旧版 `getMessageOverview` 内部并行读取待办和通知，计 2 份。每个服务进程同时处理至多 8 份，排队最多 248 份，最长 4 秒。等待请求按声明的正文长度、请求头长度和每请求 4 KiB 开销计入 4 MiB 预算。分块请求按 512 KiB 正文计入。预算用于限制队列，不能当作实际进程内存用量。

带凭据的消息读取在入口限流后排队。出队才验证会话、解析正文、核对权限和读取缓存版本。队列不借数据库连接。客户端断开时释放对应位置，超过等待时限或预算返回 HTTP 429、`rate_limited` 和 `Retry-After: 1`。双端沿用共享提示。无凭据的请求按原认证流程处理。消息已读、其他写入和评分均不排入本队列。

实现见 `server/src/middleware/messageReadQueue.js`。执行 `node --test server/test/messageReadQueue.test.js` 验证请求隔离、限额、超时和断线。原有消息计算并发与缓存过期规则保持不变。

## 2026-12-30 审核详情只确认申请人已看到的进度

小程序和网页在本人申请详情渲染完成、页面可见且仍为原工作角色时，后台调用 `markSubmissionRead`。申请人刷新后可以确认本次新看到的进度。只以审批人或管理员身份查看他人申请时不发这个请求。通知的 `markNotificationRead` 仍按原通知和目标核对，独立于申请的已读状态。

新版请求保留 `submissionId`，新增 `readState`。其中 `status` 和 `currentStepIndex` 均来自本次 `getSubmissionDetail` 返回的 `submission`，不从时间轴、审批历史或已完成步数推算。示例请求为 `{"submissionId":"example","readState":{"status":"in_progress","currentStepIndex":1}}`。缺少完整状态或步骤时，新客户端不发送单条已读。

服务端在原有事务内按当前组织、成员、提交岗位和有效授权锁定申请，再比较状态和步骤。两项一致才写入，返回 `success`。任一项不同则返回 `state_changed`，保留原已读记录，等待申请人重新查看。传了 `readState` 但内容无效时返回 `invalid_params`。旧客户端只传申请编号时仍按请求处理时的进度标记，无法核实旧页面展示的进度。`markAllSubmissionsRead`、列表和计数仍沿用原规则，不新增字段或索引到数据库。

运行 `node --test server/test/auditNotificationOpenMini.test.js`、网页 `audit.spec.js` 和隔离库 `node server/test/auditTemplateSaveIntegration.test.js`。后者核对新旧请求、权限范围、详情显示后状态或步骤变化、迟到回执、重新查看后的列表和计数。

## 2026-11-26 审核未读计数兼容历史排序规则

`getUnreadCounts` 的本人申请计数继续复核当前账号、组织、岗位和申请读取规则。历史 `audit_read_cursors` 的编号列与申请表排序规则不同，查询显式按 `utf8mb4_unicode_ci` 比较申请编号，并将游标组织限定为与申请范围相同的当前组织参数；保留组织、人员复合索引前缀，不改变状态与步骤的未读判定。响应字段、待审批计算、已读写入和生产表结构均不变。

`server/test/auditTemplateSaveIntegration.test.js` 调用 `auditVerificationAuthorizationCases.js`，在隔离 MySQL 同时覆盖标准排序规则与历史混合排序规则、其他组织或人员的同编号游标、已读回读、状态与步骤变化、禁止规则、失效岗位、冻结账号以及 502 条批量计数。该验证不等于生产真实登录或设备现场验证。

## 2026-11-24 通知使用当前有效授权

通知列表、计数、已读和删除先核对实际收件人，再按消息所属工作角色读取授权。新版授权关闭组织基础能力后，列表和计数同步隐藏受限记录，相关操作也不能写入。有效的独立角色授权仍可在指定范围内生效，失效的分配来源不再影响结果。日程和审核通知继续复核各自关联记录的可读性。已有组织授权版本在能力或分配变更时更新，响应字段和缓存上限沿用现有约定。

待办列表和计数使用同一工作角色的有效授权。评分公示通知的结构化标题同时核对接收工作角色的性质、部门和身份类别，沿用原收件与去重规则。

## 2026-11-23 门户重复读取

消息列表和计数直接使用本次认证获得的角色范围。传入组织只收窄该范围；单条操作缺省组织时才查询当前组织。待办计数仅保留去重所需的组织和业务标识，通知地址只按对应业务类型生成。两组接口继续独立完成；响应字段、旧游标、收件人去重、排序以及当前岗位优先级保持原有规则。小程序已显示的消息在时区变化时本地重新格式化，分页和操作状态继续使用原值。

## 2026-11-13：分钟显示与不可用入口反馈

通知、待办的原始时间字段及接口精度保持不变。两端从共享语料生成分钟显示；同日范围只显示一次中文日期，跨日保留两端日期，待核对状态逐端保留。卡片不常驻显示不可用入口说明；只有点击没有可信地址的通知或待办时显示对应前端语料，该分支不导航、不切换角色、不标记已读。正常入口继续执行原授权与导航流程。相关检查为 `minuteTimeDisplay.test.js`、`messageBulkActionFrontend.test.js`、`message-overview.spec.js`；本轮不改变消息接口查询、缓存或投递逻辑。

## 2026-11-03 前端生成展示语料（开发中）

待办新增 `displayFacts`，只承载已获授权的业务标题、申请人、场地、步骤名称和序号、待评分数量。四类待办分别由前端语料生成说明；旧 `title/description` 暂供旧客户端兼容，新前端不直接显示其中的系统句子。计数接口仍不构建这些展示字段，不增加数据库查询。历史通知依据已登记的类型使用前端说明，不从旧正文反推姓名、驳回原因或截止时间。改动及检查进度见 `docs/copy/implementation-progress-20261103.md`，此节不表示已发布。

## 统一授权接入（2026-11-01，开发中）

通知读取与删除在原收件人约束内叠加当前消息工作角色的统一规则，不开放他人的通知。列表和计数在同一读取事务内应用相同SQL范围后分页；已读使用读取范围，永久隐藏使用删除范围。批量结果重新计算未读数，不固定返回0。申请读取禁止同步隐藏申请通知；日程提醒经同角色的日程及来源参会名单判断，不再跨角色复用自然人级提醒结果。规则时间边界限制结果缓存寿命。其他领域通知和完整聚合角色行为仍需继续核对，本节不代表生产切换完成。

审核待办在原步骤资格匹配后，同时检查申请读取与处理能力。各工作角色独立计算；聚合使用当前账号有效会话和服务端角色目录，不能用客户端岗位或其他账号身份。拒绝后列表和数量共同移除，原详情及处理接口继续独立复核。规则起止时间进入缓存过期边界，授权事务更新的directory版本负责跨进程失效。当前只完成审核待办，其他领域待办仍需接入，不据此启用生产新模式。

## 2026-10-23 业务失效自动隐藏

列表、总数与未读数使用同一业务状态条件。审核只保留当前轮次最近已处理步骤的有效结果，后续处理、撤回和重提使旧进度消失；迟到或乱序投递不覆盖当前结果。场地通知匹配借用当前状态，人事审核匹配当前结果和处理时间，资料迁移要求仍存在对应结果，公示要求仍发布。日程提醒重新核对参会、实际时间、取消和结束，仅保留已到达的最近提醒；评分通知只在本人仍有未完成评分时保留，截止提醒替代开始提醒。

普通公告和账号安全告知仍按 30 天保留，不将读取当作已读或删除。自动隐藏不改写业务历史，也不替代自然人永久删除记录。前端已显示内容在下一次可见刷新时更新，离线画面不能即时撤回。

新类型必须登记 notificationLifecycle.policies；发件箱和最终写入拒绝未登记类型。新增业务类型需明确失效条件并测试列表/计数一致性、状态变化、乱序投递和组织隔离。消息缓存依赖 directory/notification/audit/venue/scoring/profile/calendar 版本；在线迁移 20261023120000_notification_lifecycle_versions.sql 增加目标索引与缺失触发器，不删除通知或业务记录。

接口均为已认证 POST `/api/<名称>`。目录只来自服务端认证账号的有效工作角色；`organizationId` 只缩小范围，不授予权限。响应保留原 `status/items/total/unreadCount/nextCursor/organizations/selectedOrganizationId/partial/failedOrganizations`。

| 接口 | 输入 | 行为 |
| --- | --- | --- |
| getMessageOverview | limit（默认 10）、可选 refresh | 兼容旧客户端，返回 todos 与 notifications 两组，仍须等待两组完成 |
| listTodos | organizationId、limit（1～50）、cursor、旧 offset、refresh | 返回去重待办，跨岗位选用原有优先级 |
| getTodoCount | organizationId、refresh | 相同资格/去重集合，只算数量，不格式化/排序 |
| listNotifications | organizationId、limit、cursor、refresh | 收件人去重，通知独立于待办加载 |
| getNotificationUnreadCount | organizationId、refresh | 计数 SQL，不读取通知列表 |

`refresh: true` 跳过结果缓存，不跳过认证、权限、限流、版本校验或并发控制；同范围在途计算仍可合并。缺省短缓存最多 5 秒，依赖版本变化立即换键。权限和资源执行再次读取权威事实。部分失败不存入正常缓存，失败组织仍明确返回，不伪装成空数据。

## 游标

新待办游标为版本 2，包含查询范围摘要、领域/列表版本摘要与排序位置。版本或范围不匹配、非法新游标返回 `status: cursor_expired` 和 locale 自然语言提示；客户端重读首屏。旧数字/base64 位移游标继续兼容。通知继续使用既有 createdAt＋id 游标。

游标不是授权令牌，不能凭游标读取其他组织。列表未变化不重新传入视图层、不清空已加载页数；数据确实变化时重建首屏并作废旧分页响应，禁止混合两个版本的列表。

## 客户端

2026-10-19 通知删除改为自然人级永久隐藏：deleteNotification仍接收id/organizationId，服务端通过认证角色目录核对收件权限，不接受客户端personId。notification_dismissals保存组织、自然人及业务事件摘要；删除不再物理移除投递回执。列表、总数、未读数共同排除该自然人已经删除的事件，同人其他岗位、管理身份及以后新岗位的同事件副本也不可见，其他人不受影响。事件归一化只移除已知收件身份结构，保留轮次、时间和内容指纹；无event_key的历史通知按原id隐藏，不能凭相同标题猜测为同一事件。已被旧版本物理删除且没有删除记录的历史动作无法追溯恢复。

删除记录不参与30天通知清理，原通知清理后重投也不会再次可见；删除事务内的触发器更新notification版本，两个API进程下次读取均使用新版本。deleteAllNotifications保留原组织筛选范围，对选中范围里的本人通知逐事件隐藏，不改变待办和业务状态。新建在线迁移20261019200000_notification_person_dismissals.sql；无需停机。

小程序删除成功重新读取权威列表，清理同事件的其他身份副本。网页仅在可见时刷新，从后台返回立即更新，离页清理。通知中心刷新已加载页数，内容不变不重置列表。其他设备已绘制的旧画面在下次读取或可见轮询时更新。手机现场未验证，36 项浏览器专项和隔离数据库真实 HTTP 删除回读通过。

- 门户与消息中心并行调用 listTodos/listNotifications；任一完成即可展示，失败仅影响本区，已有成功内容刷新时保持可见。
- `messageQueries` 合并相同范围请求、短期复用成功结果；业务成功/部分成功、退出、账号/角色切换立即清理。页面请求代次与会话快照共同阻止迟到写回。
- 主页可见的前 2 分钟每 30 秒查询消息，2 至 5 分钟每 1 分钟查询，5 至 15 分钟每 2 分钟查询，15 分钟后每 5 分钟查询。主页隐藏时停止，再次显示时立即刷新并从头计时。
- 消息中心在可见时独立每 30 秒刷新。权限检查频率不变。手动重试传 `refresh: true`。分页请求与首屏刷新互斥或按代次作废。
- 通知仍只在可信导航成功和服务端确认后变为已读；读取、刷新或待办缓存命中不得改写已读。
- 同一成员在一个组织有多个有效工作角色时，申请进度、通过、驳回通知按申请人和发起时的工作角色分别查询。历史记录缺少工作角色字段时只取提交快照中的角色。普通通知仍按收件人汇总一次。列表、数量、单条及全部已读均排除已隐藏或已失效的申请通知。旧客户端的单条请求仍接受 `id` 和可选的 `organizationId`，返回该组织各有效身份合计的未读数。
- 从审核通知打开详情时，小程序通过本次导航的 `auditSubmissionOpened` 事件核对申请编号，网页核对返回的申请编号及当前路由。两端都等匹配的详情显示后再确认已读。原页重试成功可确认一次。小程序写入结果不明时保留未读，只在同一次登录、组织和工作角色下保留两分钟的内存重试，过期及身份变更后不得重放。返回列表时，已读确认使早先的列表请求失效。若通知不在首屏，重新查询未读数。回归见 `notificationDismissalIntegration.test.js`、`auditNotificationOpenMini.test.js`、`messageBulkActionFrontend.test.js` 和 `audit-notification.spec.js`。
- 评分公示通知的 `targetId` 仍是公示编号。列表按当前组织从已发布的公示查询活动，复核有效工作角色、活动可见范围、活动读取权限、含查看条款的公示规则与结果读取权限。通过后，`targetUrl` 携带 `subApp=scoring&activityId=…&tab=results`，不采信存储的旧地址。未通过时不返回活动名称、原说明或跳转地址。历史通知复用同一查询，无须改写记录。
- 小程序和网页从通知进入指定活动，结果接口成功后选中公示页签。所有批次成功且对应结果已显示才确认已读。活动不可见、续页撤权、切换身份或改选活动都不把原通知标成已读。普通评分任务链接不带 `tab=results`，仍定位对应活动的评分页。回归见 `scripts/scoring-publication-access-test.js`、`server/test/notificationFacts.test.js`、`server/test/notificationDismissalIntegration.test.js` 和 `web/tests/e2e/scoring-notification.spec.js`。
- 场地借用通知在可信导航成功后继续等待内容展示。带借用编号时须打开相应详情，旧通知无编号时须成功读取列表。小程序通过本次导航的事件通道传递 `venueBookingOpened`，再复核会话和通知目标。读取失败、目标不符、切换身份或已失效时不发送已读请求。手动重试成功只确认一次，网页遵循同一展示条件。
- 不新增返回学号、内部诊断、SQL、缓存键或角色资料的调试响应。

观测、失效矩阵、规模和未完成验收见 [性能维护](performance.md)。


## 日程提醒（2026-10-19）

评分扩展（2026-12-03）：评分待办和提醒覆盖组织内所有处于评分日期范围内、未暂停且对当前岗位可见的活动，不再只计算“当前活动”。指定岗位评分规则与条件规则共用资格判断；对象活动按对象范围和已有对象评分记录扣除完成数，失效来源不产生待办。每个活动仍是一条待办，列表与计数使用同一任务集合，跳转携带该活动编号。隐藏、暂停、结束或全部完成后通知与待办同步失效。新增对象表已登记 scoring 领域版本触发器；权限仍由实际评分接口复核。

通知投递与已有通知读取共同复用待办的 `scoring.participation.read/create` 限制。后台投递通过权威有效账号岗位目录取得只读角色，不能伪造登录会话；显式拒绝目标读取或评分时不投递该任务，已有通知同步失效。隔离数据库覆盖允许、拒绝与解除拒绝，通知专项覆盖实际回调传递。

隔离数据库回归 `auditTemplateSaveIntegration.test.js` 覆盖两个非当前对象活动、已完成对象扣除和隐藏活动；`notificationActiveScoring`、`notificationFactsAssignment`、`notificationPayloadIntegrity` 覆盖当前岗位隔离、通知失效和非当前活动投递。本轮不以这些功能测试声称生产规模或设备端性能已验证。

通知 Worker 按日程提前量发送 calendar_reminder；同一活动、原发生日期、实际开始时刻、自然人和提前量只写一次收据，收据与通知同事务提交。跳转只重建白名单日程详情地址，详情重新校验参会权限。通知被本人永久隐藏的既有规则保持不变，取消日程不把旧通知当成访问授权。

## 2026-11-10：前端语料引用使用的消息事实

通知与待办新增 `displayFacts`，旧字段继续兼容；新版前端不得直接显示旧 `title/description` 中的系统句子。事实只包含已经获准读取的业务名称、姓名、时间与结构化状态，不包含学号、内部人员编号、投递键或岗位快照。数据库不新增历史事件，也不解析旧描述推测事实。

- 审核通知按精确事件键中的申请、轮次、步骤及类型查实际步骤和审批事件。`event.completedStepOrder/Name` 或 `event.rejectedStepOrder/Name/reason` 属于该事件，`current.status/stepOrder/stepName` 属于当前流程；终态不返回进行中步骤。事件无法证明时省略 `event`。现有事件未单独保存转交步骤，因此不返回 `event.nextStepOrder/Name`，也不从后续步骤或当前进度推测。
- 场地通知返回标题、场地名称和实际起止时间。本人当前岗位的借用沿用本人记录读取；经组织关联读取场地安排时同时校验场地、安排和借用读取能力，明确管理读取仍按该条资源判断。没有读取资格时通知仍可保留类型，但不附加业务详情。
- 场地待办与办理页使用同一套流程选择规则。多条审批路线同时开放时，`currentStepName`、`currentStepOrder` 和兼容字段 `stepOrder` 均来自当前工作角色可办理的路线。没有可办理路线的申请不计入该角色的待办数量，也不出现在列表中。
- 资料审核通知仅为本人资料补充姓名和经核对的审核事件；迁移通知重新校验迁移读取权限，只返回来源、目标组织及 `current.status`，不把旧通知猜成迁移成功。评分待办提醒复用当前岗位的实际评分任务；公示通知还须命中同一有效岗位的公示查看规则。
- 日程提醒复用已核验当前参会权限的实例。`startTime/endTime` 是带时区的绝对时间；全天另有 `startDate/endDateInclusive`，结束日为包含的最后一天。系统内部日程时区单位为分钟。场地来源的历史时间待核对标志传递为 `startTimeReviewStatus/endTimeReviewStatus`。
- `deadline` 只表示当前评分配置计算的截止时刻；没有存储可信事件截止的历史通知不返回 `event.deadline`。四类待办分别补充当前步骤、姓名、时段或截止时间，保留原有平铺兼容字段。

列表分页后按领域批量读取事实，计数接口不执行这些详情查询。`notificationFacts.test.js` 覆盖事件与当前状态分离、岗位关系、明确拒绝、字段时间标志、本人资料和迁移/公示权限；`notificationDismissalIntegration.test.js` 使用隔离数据库实际 HTTP 回读审核与日程事实，并核对全天含末日。此验证不是生产规模性能结果，也不代表手机现场验收。

2026-12-30 删除通知路由内未被使用的游标编码私有函数。分页仍使用原有实现，旧偏移量、游标和跨组织查询行为不变。执行 scripts/message-todo-pagination-test.js、scripts/message-performance-test.js、server/test/crossOrgMessageRoutes.test.js 和隔离库 notificationDismissalIntegration.test.js。

### 2026-12-31 日程提醒的批量处理

轮询按组织在同一个事务内读取当前参会人。提醒到期时每批最多 100 人，按组织、日程、发生日期、提前量和实际开始时刻读取这批人的回执，再批量写通知和回执。任何一批失败都会回滚整个事务。已结束的场次不补发，24 小时内到期的提醒仍会补送。正在进行的日程即使没有提醒也保存当时的参会人。通知类型、跳转参数、事件编号和用户端返回结构均未改变。

执行 server/test/calendarIntegration.test.js（含 helpers/calendarReminderBatch.js）与 notificationDismissalIntegration.test.js。在隔离 MySQL 中检查 241 人、重复轮询、第二批失败回滚、并发重试、多日循环、两种提前量和过期首次轮询。

### 2026-12-31 评分提醒和混合通知

个人打开通知时按组织、成员、自然人和当前任职一起查有效收件人。批量投递仍取该组织符合条件的全部收件人。在同一次只读操作中，同一活动的非人员清单与同一规则的配置分别复用，提交状态和每项操作资格逐人核对。其他活动、下一次请求及之后的投递都重新读取。

一页内的审核、场地、资料审核、资料迁移和成绩公示通知使用登记的业务类型分组，按原顺序返回。查询编号去重，同一业务的多条通知仍逐条检查。日历按当次目录查找私人日程创建人，保留历史场次参会记录。消息字段、过期时刻和返回结构不变。

执行 server/test 下的 notificationFactReadReuse.test.js、notificationActiveScoring.test.js、notificationFactsAssignment.test.js、notificationScorerReadReuse.test.js、scoringTaskBatch.test.js、calendarOwnerReadReuse.test.js 以及隔离库 notificationDismissalIntegration.test.js、auditTemplateSaveIntegration.test.js、calendarIntegration.test.js。

### 2026-12-31 评分活动开始和截止提醒

向多人投递前只读一次有效任职目录。每次最多处理两组，每组包含至多 32 个任职，组内同时处理 4 人。任职编号与历史评分主体键两种关联分别按本批编号查询，再按任职和被评目标去重。每一个任职仍要核对本人归属、活动范围、规则、时间、已评记录和逐个目标的操作资格，最后才合并同一人的待评数。没有适用规则的一组不读取已交记录。

同批次中共用规则配置，各任职独立取时、判断权限。读取失败先结束正在处理的批次，再走原有重试流程，不能投递只算了一部分的名单。每次执行都重读当时的活动与完成情况。个人打开通知、查询待办的接口、字段、事件编号和有效期不变。

回归文件为 server/test 下的 scoringNotificationBatch.test.js、scoringNotificationBatchIntegration.test.js、todoAssignmentBatch.test.js、notificationPayloadIntegrity.test.js、notificationDismissalIntegration.test.js。

### 2026-12-31 场地和审核待办

场地待办直接使用申请时留存的姓名。普通预约从申请时的工作角色读取，流程预约从流程保存的申请资料读取。缺名仍保持原显示。仅计数时保留每条申请的资格判断，省去普通预约的显示资料转换。审核待办仍按原规则查询提交人姓名。请求、响应、分页、缓存和排序保持不变。

本地对照共 156 项，含 36 条审核、60 条普通预约和 60 条流程预约。回归用例见 server/test/todoReadReuse.test.js 和 server/test/venueTodoMultiFlow.test.js。

### 2026-12-31 场地待审列表不再清理旧通知

`listPendingVenueApprovals` 仍按实时申请、审批流程及可处理范围返回待办。重复查看和多端同时查看均不读取、标记或删除旧的 `pending_approval` 通知。原处理函数虽然名为补发通知，实际只做清理。场地申请、撤销及审批后的通知处理保留。通过中间步骤后仅在首次清理失败时再尝试一次。已提交的审批不会因旧通知清理失败而返回失败。

6 组本地模拟共打开 8 次，每次有 40 条当前可办和 1 条需切换组织的借用。列表内容逐字节一致，不再逐条检查当前收件人的旧待办。见 server/test/venuePendingNotificationRead.test.js、server/test/venueBookingReuse.test.js 及 server/test/helpers/venueApprovalAuthorizationCases.js。
