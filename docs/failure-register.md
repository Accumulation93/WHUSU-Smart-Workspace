# 已经踩过的坑，和现在防止它再出现的东西

## 2026-12-28 权限状态、迟到响应及考核看板

- AUTH-32-02　普通评分把公示的旧拒绝当成持久状态，恢复时不再查询，撤权时旧名单可能滞留，任务 403、评优未公示也会互相干扰。换活动、换角色、离页时作废旧请求，各自核对任务、公示与评优。运行 scripts/scoring-publication-access-test.js。
- AUTH-32-03　场地浏览和待审批共用加载状态，上一页签的权限错误会弹到当前页。仅对应页签接收结果，切回可重试。运行 scripts/venue-tab-visibility-test.js、scripts/venue-pending-panel-test.js。
- AUTH-32-04　网页把资料缺项或请求失败错当无权或空名单。检查身份卡、管理权限、个人任务、公示与客观录入真实拒绝、读取失败和重试，运行 web/tests/e2e/permission-read-failures.spec.js 与 objective-scoring.spec.js。
- AUTH-32-05　审核申请全部已读的迟到回包在下一页弹框或刷新旧身份。运行 server/test/auditListRecoveryMini.test.js 验证离开和本页读回。
- AUTH-32-06　门户和验签读取失败误隐藏入口。只有同一人同一组织同一工作角色可临时沿用上次导航，进入后重新核权，明确拒绝立即撤下。运行 server/test/platformPermissionRecoveryMini.test.js。
- AUTH-32-07　部门改名等推进组织级授权版本，成员目录、详情和导出误报无权。版本变化丢弃结果重新授权和组装一次，生成文件后也复核。模板变更终止保存并回滚，返回 409，不重放写操作。运行隔离库 server/test/authorizationIntegration.test.js 中 hrConcurrentAuthorizationCases。
- AUTH-32-08　审核印章顺带读取身份字典，只有任务权限也加载成绩或无关目录，隐藏后旧导出打扰新操作。按页面实际能力加载，离开清除旧结果。运行 scripts/audit-stamp-access-test.js、scoring-directory-access-test.js、admin-tab-visibility-test.js、submission-feedback-test.js，验证 403、409、重新进入与预览文件返回。
- DASH-32-01 至 04　统计不能只使用列表前 50 行或丢失筛选。分组对比应区分同名职能组、未录与零分。首版在微信窄屏及网页 520px 宽度存在末项遮挡，长列表滚动条可能挡分数。通用筛选行按需整行排列，保留默认横滑。运行 scripts/score-dashboard-test.js、list-filter-row-test.js、server/test/scoringResultDashboardMini.test.js、scoringResultPresentation.test.js、web/tests/e2e/score-dashboard.spec.js 与 admin-results.spec.js。现场核对首末项、筛选变化、分组标签及滚动位置。
- DASH-32-05　看板选项和组别标签高度偏低，所有图表使用同色，难以识别大小。切换项使用通用页签高度，静态部门标签保留纵向留白，条形和圆环按原进度色阶渐变。执行 scripts/score-dashboard-test.js，匹配 0、35、65、100 和边界色值，复核微信及浏览器的分组末项和标签高度。
- DASH-32-06　增加看板切换项高度时，兄弟选择器误把下方筛选条件一起加高。只在 `.score-dash` 内设置高度和内边距，外部筛选使用原有尺寸。执行 `node scripts/list-filter-row-test.js` 并在微信开发者工具核对概览和分组对比。390px 视口下，看板和对比选项高 39px，部门、身份、职能组、显示方式与排序均高 27px。
- AUTH-32-09　评优保存结果待确认时，若重新读取被拒绝，不得把保存标成失败。运行 scripts/scoring-publication-access-test.js 区分普通草稿与提交后回读的标题和提示。

## 2026-12-28 评分结果并发变化误报无权

- AUTH-32-01　读取成绩或任务时恰逢新增、修改、撤下评分，发送前的记录版本复核曾返回权限拒绝。发送前必须先复核授权及导出范围，再判断记录版本。查询遇到变动只允许重新鉴权并重算一次，重复冲突或导出冲突只返回 409 results_changed。不得发送旧结果，不得重放写入。隔离库运行 server/test/auditTemplateSaveIntegration.test.js 中的 scoringResultAuthorizationCases，验证并发改分、连续变动、新增不可见记录、真实撤权与写后回读。

## 2026-12-28 签署后部署覆盖原件，撤回申请无法重提

- AUD-30-04　自动发布曾执行数据迁移、附件搬迁及公示预计算，服务重载还会额外触发账号修补和附件清理。推送入口只传提交号，遇到待执行迁移停止切换。数据维护另需显式操作及完整提交号授权，停服保留额外审批。代码发布与回退都不能调用附件搬迁。启动时只做权限与数据检查，独立业务任务按原定周期执行。运行 deploymentAutomation.test.js 验证普通推送、遗留环境变量、错版授权和独立维护，运行 adminGrantLegacyMapping.test.js、auditFileStorageMaintenance.test.js、frontendDeployment.test.js 核对只读启动及网页独立切换。

- AUD-30-01　签字、撤回、重提、再次撤回后，旧迁移可能已将原件位置换成签署版。只在原件完整性校验失败时，核对当前附件自身在另一位置保存的副本。登记长度、摘要和实际文件都必须与原件一致。无法核实时回滚整轮，不把带签章的成品当原件。运行 auditSigningIntegration.test.js，验证新建、签字、撤回、编辑、失败回滚、替换、再提交到第四轮和历史字节不变。
- AUD-30-02　migrateAuditUploads.js 曾把共享目录中的独立版本复制回附件编号对应的文件名。已就位且校验通过的版本原地保留，旧目录导入遇到异内容文件必须中止，发布新文件时禁止覆盖。按组织和原路径校验更新结果。运行 auditUploadMigration.test.js、auditRoundFiles.test.js、auditFileStorageMaintenance.test.js 和 deploymentAutomation.test.js，检查重复执行、路径冲突、摘要漂移和原件保留。
- AUD-30-03　小程序未识别 original_required，申请人只能看到通用拒绝提示。重提时按已加载的附件列表定位并提示移除后重新上传，无法定位时只说明操作。运行 auditListRecoveryMini.test.js，覆盖已知附件、旧服务端无编号、更新附件、回读和手动重提。

## 2026-12-28 审核通过时重复处理大图和签章原件

- AUD-29-01 签字盖章的 HTTP 总耗时混合了附件校验、图片合成、签署、文件落盘和数据库操作。对慢请求分段记录各步毫秒数，不记录姓名、图像、材料、附件路径或凭证。排查时另计客户端上传、详情刷新和预览。
- AUD-29-02 重复盖同一张章时，每个位置都写入大图，详情和前一步查询也把原图读出。改为按组织与原图版本复用，保留历史内联图和原有签名链，展示只查所需字段。隔离 MySQL 运行 `server/test/auditSigningIntegration.test.js` 及 `--large-materials`，覆盖重复迁移、未归档的新章、失败回滚重试、旧版请求、重复审批、换章删章、缺图错图、跨组织和直批。再跑 `signingEvidenceIntegration.test.js`、`auditSnapshotSchemaIntegration.test.js` 和 `deploymentMigrationIntegration.test.js`。
- AUD-29-03 手写签名和印章原图可达数百万像素。大幅 8 位 RGBA 图层使用原生无损解码和压缩，单附件签署复用已加载的 PDF。最初大图实现没有继承 pdf-lib 要求的 PngEmbedder，隔离 HTTP 测试已拦截。运行 `node server/test/auditSigningAspectRatio.test.js` 对比新旧图层 RGB、透明蒙版及旋转整页像素，连同 `auditApprovalIntegrity.test.js`、`auditFileCommitCoordinator.test.js`、`signingEvidenceProtocol.test.js` 和 `pdfSignature.test.js` 复核最终文件。

## 2026-12-28 评分集中提交超时与互评死锁

- PERF-28-01 同一活动集中交卷时，写事务持有活动锁后又从连接池读取配置、规则与比例。其余连接排队等同一活动，旧版在 50 份同批提交时出现查询超时。事务内沿用同一连接并以锁定读核对规则，首次和修改的逐题写入改成一次参数化批写。用单连接提交及末题写入失败检验回滚。
- PERF-28-02 首次提交读取整个组织，短时大量请求同时发出多路查询，100 份同批出现连接池等待队列溢出。现在按评分条件缩小候选集，仍复核完整条件、同人多岗和组织归属。评分请求在借连接前有界排队，排队期间断线、过期即退出。运行 `node server/test/scoringSubmissionQueue.test.js` 检查顺序、容量、断线、超时与名额释放。
- PERF-28-03 互评时，活动预读先锁人员再锁组织，另一评分写入持有组织锁等同一人员。隔离 MySQL 死锁报告确认了两条路径。预读在同一事务快照核验会话和活动范围，写入仍锁定并复核。按 `docs/performance.md` 执行 `server/test/helpers/scoreSubmissionLoad.js`、`scoringSnapshotWriteDatabaseIntegration.test.js` 和 `auditTemplateSaveIntegration.test.js`，逐份验证岗位、题分、应评名单、重复提交、权限与回滚。

## 2026-12-28 人事资料检索、页签和客观分表格

- WX-105 工作台内嵌人事管理的搜索框只有图标，实际输入宽度为 0。父页面的网格样式没有进入嵌套组件。由 hrDirectoryControls 自己定义布局，关键词即时驱动当前列表、全选和导出，岗位性质按展示名称匹配。运行 `node --test miniprogram/subpackages/scoring/pages/admin/tests/hrDirectoryFilter.test.js miniprogram/subpackages/scoring/pages/admin/tests/personnelUiContract.test.js` 和 `node scripts/hr-governance-integration-test.js`。微信分别从独立管理、工作台进入，实点输入并检查无匹配和清空。
- WX-106、WEB-55 次要按钮的底色接近卡片，透明边框覆盖公共描边。普通次按钮由共用库定义白色玻璃底及边框，布局层禁止涂透明边。运行 `node scripts/ui-button-library-test.js` 和网页 `secondary-button-color.spec.js`，核对三档的实际底色、边框及原有主操作和紧凑按钮。
- WX-107 六个人事页签在手机强制等宽导致长标题越界。手机按可见数量分行，六项排两行，权限变化后仍可直接点击全部页签。运行网页 `native-scoring-admin-controls.spec.js`，在微信点击实际人事页签，验证各标题和末项完整可见。
- WEB-54 人事搜索时总数一直是目录人数，没匹配到的提示与空目录相同，详情按钮被拉伸。结果数读取筛后的名单，加载失败与空目录、无匹配单独显示。运行网页 `authorization-business-entry.spec.js` 并对照实际结果行数。
- OBJ-01 客观分模板曾把内部键拼在表格中，资料挤在一列，导入时忽略名称。人员与非人员分开列出可见字段，评分表无学号。服务端按组织、活动、录入项和当前资料签发核对码，导入按全列匹配。预览与确认均重新核对授权和核对码，有错整单不写。旧客户端的原有请求和逐个录入仍核对目标范围。运行 `node scripts/scoring-objective-mini-test.js`、`node server/test/objectiveScorePrivacy.test.js`、隔离库 `authorizationIntegration.test.js` 和网页 `objective-scoring.spec.js`，覆盖同名同岗、乱序、零分、部分覆盖、重复、换人和跨表。
- OBJ-02 同名时曾把核对码拼到显示名称，列表、预览、单人录入和确认框一起显示了码。姓名或名称只从业务资料取值，标签展示岗位或分组。核对码只在文件中展示，导入仍须按码及资料核对。运行 `node scripts/scoring-objective-mini-test.js` 和网页 `objective-scoring.spec.js`，同时验证同名行无显示码、颠倒顺序后分数归属正确。

## 2026-12-28 审核修改、操作反馈和页签

- WX-75、WEB-41 微信修改区打开时还能重提旧版，成功后未收起，详情回来前又能发起操作。编辑和重提互斥，写入成功立即关编辑区。第 0 轮草稿单列，不能混入旧轮次或用取消的指定人提交。若回读失败、结果未明或还是上一轮，只能先核实状态。网页创建成功等待切页，处理后先回读。运行 `node --test server/test/auditListRecoveryMini.test.js server/test/auditSubmissionActionPage.test.js` 和网页 `audit-preview.spec.js`、`audit.spec.js`、`audit-signing.spec.js`。在微信用模拟接口核验编辑中重提、保存和重提连点以及每次详情晚于写入返回。
- WX-76、WX-77、WEB-42、WEB-43 创建与修改的审批步骤重复展示摘要或只显示数量。办理人和时间同一字重，已指定岗位可能仍显示全部候选。按步骤展示序号、名称、要求和实际条件，姓名沿用正文颜色并加粗。微信要把已选信息投影到第一步，避免跨层读取数组后未重绘。运行 `node --test server/test/auditStepPreviewMini.test.js server/test/auditConditionView.test.js` 及网页 `audit-preview.spec.js`。在微信对比首步指定前后和取消，多人、多组、签名、盖章及历史缺岗位分别检查。
- WX-78、WEB-44 界面已有结果仍反复提示成功，工作台的旧方法还截断错误。已确认成功且结果可见时不再重复弹窗。前置确认、必要下一步、部分成功、结果未知和错误仍要说明。场地规则与事由保存后重读失败须同时交代写入及读取结果。运行 `node scripts/submission-feedback-audit.js`、`node scripts/app-feedback-audit.js`、`node scripts/venue-manage-regression.js`、`node --test server/test/venueConditionPickerMini.test.js server/test/venueManageBookingsMini.test.js server/test/auditSignaturePagesMini.test.js`。网页复测 `scoring-reliability.spec.js`、`scoring-publication.spec.js`、`venue-admin-tabs.spec.js`、`admin-dictionary.spec.js`。
- WX-67、WX-68、WX-71、WEB-35、WEB-37、WEB-38 只凭管理员身份或子应用名称显示入口，撤权后停在隐藏页。按管理权限、个人任务和公示范围计算可见项。无规则要清空旧名单，有历史、能配置、有草稿或需要重试的路径要保留。运行 `node scripts/admin-tab-visibility-test.js`、`node scripts/scoring-objective-mini-test.js`、`node --test server/test/workspaceHomePerformance.test.js server/test/authorizationWorkbenchMini.test.js`。网页覆盖 `scoring-directory.spec.js`、`objective-scoring.spec.js`、`scoring-publication.spec.js` 和 `admin-activity.spec.js`。
- WX-69、WEB-36、WEB-40 工作角色无对应权限仍显示借用、审核、通讯录、日历入口，场地仅管理事由也请求全部场地。按可用页面分开授权，不能因本岗待办为零挡住跨岗任务或审批历史。运行 `node scripts/venue-tab-visibility-test.js`、`node scripts/authorization-lifecycle-test.js`、`node scripts/hr-field-authorization-test.js` 和网页 `workspace-visible-tabs.spec.js`、`authorization-portal-entry.spec.js`、`identity-nature-relations.spec.js`、`native-pending-toolbar.spec.js`。
- WX-70、WX-72、WX-74、WEB-39 无内容的门户、消息中心仍有切换入口，直达参数可能覆盖手选页签。清通知后立即离开，写入失败时旧标记还会挡住正常回读。按实际内容及已读历史显示，清除后让列表标记同步失效。日历只消费一次直达参数，组织复制先复核接收权再恢复草稿。运行 `node --test server/test/messageBulkActionFrontend.test.js server/test/calendarNavigationMini.test.js server/test/organizationCopyMiniPage.test.js server/test/workspacePageResume.test.js`、`node scripts/message-todo-pagination-test.js` 和网页 `message-scope.spec.js`。
- WX-79、WEB-35 公示及审核读取失败被误判为写入结果未知。按路由实际行为登记只读动作，未登记的动作不猜测。网页多项查询失败不显示虚假人数，同类原因和重试合并。运行 `node --test server/test/responseFeedback.test.js`、`node scripts/sync-shared-modules.js` 及网页 `scoring-reliability.spec.js`。
- WX-80 工作台分包超过 1.5 MiB 预警线。验签匹配和工作角色性质编辑跨分包共用静态布局，组件的脚本、注册和事件仍在原分包。运行 `node scripts/miniprogram-package-resources.js`、`node server/test/miniprogramPackageResources.test.js`、`node scripts/miniprogram-page-registration-test.js`，复核所有分包入口。开发包文件字节数与微信正式预览体积需分别验证。

## 2026-12-28 登录抽屉和图标

- WX-73 学号与口令之间需要先收键盘才能点到另一个输入框。旧框失焦或键盘先报高度为零时，抽屉提前下移，手指抬起时原位置已没有目标。正文统一接收触摸，在切换完成前保持位置。仅在确实点按且系统未转交焦点时请求目标获焦。运行 `node scripts/portal-login-ui-test.js`、`node scripts/dialog-focus-test.js` 和 `node scripts/dialog-keyboard-audit.js`。从学号到口令、从口令到学号各点一次，再查姓名与学号、长按、滑动、空白收键盘及关闭重开。对比按下和抬手时原触点命中的控件，不能用连续两次主动聚焦代替点按。
- WX-57、WX-64 登录、认领和恢复抽屉漏接输入框单独上报的键盘高度。安全键盘可能挡住口令框，切换步骤后也会沿用上一步的偏移。6 个输入框统一监听高度变化，空间足够时让标签和操作按钮一起可见。收键盘只撤销自动滚动，关闭抽屉或换步骤才清除原定位。计算横屏可滚距离时扣除正文上下边框，防止将触底后的自动调整当成用户手势。运行 `node scripts/portal-login-ui-test.js` 和 `node scripts/dialog-focus-test.js`。在手机、平板竖横屏上分别切换普通键盘与安全键盘，复核末项、手动滚动、收键盘和重新打开。
- WX-63、WX-65 登录关闭按钮和获奖名单显示了主页图标。关闭按钮误用 `close`，获奖名单使用的 `star` 缺少注册和图形，两者都触发了组件默认图标。关闭按钮改用已有的 `x`，星标在 `ui-icon` 中统一提供。运行 `node scripts/ui-icon-size-audit.js` 和 `node scripts/miniprogram-compat-audit.js`，逐一核对模板静态名称、组件解析路径、SVG 文件和尺寸样式。另查动态名称的实际分支。

## 2026-12-28 小型操作、评分与表单输入

- WX-54、WEB-31 列表内的编辑、复制和删除分散使用不同外观，旧危险样式还会覆盖紧凑操作的边缘。两端集中使用公共库的普通和危险小按钮，保留事件、权限和加载状态。运行 `node scripts/ui-button-library-test.js`、`node scripts/button-alignment-test.js`、`node --test web/tests/button-library.test.js server/test/organizationCopyMiniPage.test.js` 和网页 `secondary-button-color.spec.js`。检查普通、按下和禁用三态。
- WX-55、WEB-33 长题跳转按答题区定位，题号被顶部姓名条盖住。以题号行和实际吸顶区域为准，长说明内部可滚，仍能录分。运行 `node scripts/scoring-question-scroll-test.js` 和网页 `field-viewport.spec.js`，复核上题、下题、直接跳题与取消不了解。
- WX-56、WX-61、WEB-32 空白题误扣满分，未评完就露出部分总分，改一题还会传输全部题目。两端共用完成判定，只扣掉明确选择不了解的题。小程序只更新本题、必要的模板末行和汇总。运行 `node scripts/scoring-answer-input-test.js`，核对零分、草稿、跨模板、不了解与改回空白。
- WX-58、WX-59、WX-66、WEB-34 普通输入和嵌套表单遗漏键盘变化，网页可见高度变小后也可能遮住输入。页面和弹窗分别跟踪当前输入框，弹窗只滚自身正文，人事模板按钮与字段读取同一层高度。运行 `node scripts/page-keyboard-test.js`、`node scripts/dialog-keyboard-audit.js`、`node scripts/dialog-scroll-contract-audit.js`、`node scripts/viewport-portal-keyboard-test.js`、`node scripts/ui-control-completeness-test.js` 和网页 `field-viewport.spec.js`。复测手动滑动、收键盘、跨表单和嵌套恢复。
- WX-60、WX-62 工作台切换重复写入相同页签和两份评分名单，初始直达参数还会覆盖用户后续选择。保留权限与名单刷新，合并状态变化，入口只消费一次。运行 `node --test server/test/workspaceHomePerformance.test.js`、`node scripts/scoring-home-lifecycle-test.js`、`node scripts/scoring-home-return-refresh-test.js`，核对 500 个评分对象和延迟返回时手动切换。

## 2026-12-27 评分长名单、快捷输入与操作反馈

- WX-35、WX-36 审批流程节点与详情共用驳回原因。打开节点清空签名与意见，快速确认还会产生两次请求。按当前步骤保留原稿，取消时恢复，确认至结果返回期间锁定重复操作。运行 `node --test server/test/auditListRecoveryMini.test.js`，覆盖修改后取消、切换步骤、连点、失败重试与成功回读。
- WX-37、WX-38 内嵌活动面板无法继承外层页的名单高度。24 人和 24 项活动会撑开到 2598 和 5015 像素。独立页和组件都要引入 `main/styles/scoring-lists.wxss`，不得把高度只写在页面中。执行 `ruleListLayout.test.js`、`web/tests/e2e/native-activity-spacing.spec.js`，两个入口分别检查 1 项自然收起、24 项可滚动、最末操作可见。
- WX-39 跳转评分活动前提前释放离页保护。跳转失败保留旧活动、已填分数与返回提醒。WX-40、WEB-29 密集题取最前 25 项导致满分缺失。按起点、步长与有效范围保留首尾合法分值，可选的零分必须保留，离散选项维持原值。WEB-30 网页快捷区被两层高度限制裁掉最后一行。保留外层高度限制与按键区滚动。运行 `node scripts/scoring-answer-input-test.js` 和 `web/tests/e2e/scoring-keyboard.spec.js`，切换键盘行数、翻题、点选末项，检查短屏滚动与长屏完整显示。
- WX-41 职能组长名和长部门在多列排列时，放大字号后末卡比视口高。长卡按内容调整占列，极矮横屏另排部门标签。运行 `server/test/scoringObjectPickerMini.test.js`，再以 360 像素竖屏和 568 × 320 横屏、100% 与 130% 字号滚到末卡，检查标题、标签和选择反馈。
- WX-42、WX-49、WX-50、WX-52、WEB-27、WEB-28 通讯录退出批量模式后仍沿用旧勾选。删除出错时页面顶部的提示会被确认区遮挡，网络中断后还可能重发。选中状态和可删除对象一起重置，在操作区区分明确拒绝与结果待确认。后者只允许关闭或刷新，读取成功后方能再次操作。检查 `server/test/contactDirectoryComponent.test.js`、`web/tests/e2e/contact-directory.spec.js`，覆盖重新批选、拒绝、超时、刷新再失败。320 像素宽时复核提示与按钮是否完整。
- WX-43、WX-44、WX-45、WX-51 场地周表离页时挂起，时段读取失败被当成无空位，审批人未返回时仍可提交，保存后又消费本页发出的刷新通知。返回页面重新加载中断的数据，失败可原位重试，保存前等待审批人，提交期间锁定表单，只忽略本次已经处理的自身通知。运行 `miniprogram/subpackages/venue/tests/bookingRequests.test.js`，查周日最后时段、申请草稿、一次提交与各一次读回。
- WX-46、WX-47、WX-48 评分活动重复解释当前选项，客观选项题重复列值，人员导入首次失败误称保留草稿。活动保留与资格及查看有关的两行，客观数值题保留范围，导入按首次读取和已选文件分别提示。运行 `web/tests/e2e/admin-activity.spec.js`、`scripts/scoring-objective-mini-test.js`、`server/test/hrImportPage.test.js` 及共享语料检查，验证重试入口与草稿。
- WEB-26 权限查询切换到本人或其他页签后，迟到的角色候选响应仍能打开人员选择器。切换时作废旧请求，运行 `web/tests/e2e/authorization.spec.js`，核对切换后迟到的响应和新的选择结果互不影响。
- WX-53 通讯录规则摘要与下排操作在独立组件中贴合，在管理页中又叠加页面的分隔线及留白。由组件分别控制规则内操作距离与规则间距。运行 `node --test server/test/contactDirectoryComponent.test.js`，按普通和批量状态、单按钮和四按钮核对手机、平板各档尺寸。微信管理入口 `#admin-contact-directory` 同时比较摘要底部、操作行顶部和真实按钮顶部，避免只量外壳。

## 2026-12-27 评分活动及同类标签贴住操作按钮

- WX-28、WX-29 业务端进入管理时，「按工作角色分别评分」到保存、新建为 0 像素。外层管理页的字段和按钮样式无法穿过内嵌组件。指定工作角色名单和对象卡也直接贴着下方按钮。活动面板自行管理字段、日期行和操作行间距，正文与操作区使用 `--ui-action-gap`，字段末尾不再留第二份距离。执行 `web/tests/e2e/native-activity-spacing.spec.js`，用真实 WXML 和 WXSS 核对两个入口、人员和非人员模式、长标签、指定名单与日期并排。微信开发者工具从两个入口分别核对按钮实际矩形、滚动末项、点击新建和模拟保存。
- WX-30、WX-34 名单为空、指定对象多行、清空条件、查看和评优规则的标签与操作没有间距。对人数、已选名单和筛选框分别检查相邻操作。无已选标签时不渲染空标签行。对象名称和部门复用同组标签高度，检查平板字号、换行和同名职能组。执行 `scripts/work-group-scope-test.js`、`scripts/ui-control-completeness-test.js`、`scripts/ui-audit.js --strict`，在已选零人、多行和清空后测量最后一个可见控件到下一排操作的距离。
- WX-31 普通端公示的末张排名卡到翻页按钮只有 8rpx。仅在有结果且可翻页时清除末卡下间距，由翻页区提供操作间距。按人员和对象各 17 条，点击下一页、上一页，另查单页、空列表及等待续页。模拟分组响应使用与接口一致的 JSON 数据，不能仅凭统计人数判定明细可见。
- WX-32、WX-33 场地借用记录和客观数据录入把同排间距用到了下一排操作。场地操作行改用操作间距，客观面板保留原网格并补足不足部分。执行 `node --test miniprogram/subpackages/venue/pages/myVenueBookings/myVenueBookings.test.js` 和 `node scripts/scoring-objective-mini-test.js`，复核缺省说明、多行工作角色、录入人、当前分数和题目选分前后。
- WEB-20 至 WEB-25 网页可见范围、评优名额、失效权限、成员目录及两处客观录入把标题间距用于独立操作，最小仅 3 像素。改用字段间距，`web/tests/e2e/actionSurface.js` 的 `expectChipActionGap` 比较最末行可见标签和真实按钮的矩形。在 Chrome 运行 `scoring-activity-usability`、`scoring-publication-admin-objects`、`authorization`、`account-feedback` 和 `objective-scoring` 五组用例。

## 2026-12-27 主按钮按压、身份卡、消息、场地和周日历

- WX-27 授权对象的两个入口并排显示时，工作角色按钮的末字单独换行。此前左右入口使用了长度悬殊的完整说明。现在双入口复用 `ui.chooseRole` 和 `ui.selectRecipientAdmin`，单入口沿用原文。执行 `server/test/authorizationMiniPage.test.js` 和网页 `authorization.spec.js`，覆盖单入口、双入口和限定授权范围。在微信开发者工具核对并排文字、按钮高度和各自打开的选择器。
- WEB-19 网页签字板旋转后立即落笔，原本水平的笔画会转折、缩短。首笔在下一次绘制前使用了旧视口的坐标。输入和绘制统一按画布当前可见区域计算坐标。执行 `web/tests/e2e/audit-signing.spec.js`，包括首笔早于尺寸更新帧、连续旋转、四角落笔和导出笔画宽度。

- 主操作原底色太深，文字或图标动作按住时又被标签、卡片的透明度和滤镜冲淡。常态使用 #306bec，按住使用 #2a61dc，文字保留 #f8faff。按压动作与选中标签分别处理。执行 `scripts/ui-button-library-test.js` 和网页 `secondary-button-color.spec.js`。后者从真实 WXML 提取动作类和按压类，按三个宽度加载共享 WXSS，检查不透明、无滤镜、无阴影以及主要动作的按压底色。另复核选择卡、普通按钮和退出按钮的实图。
- 通知刷新失败仍能按旧列表批量标记、删除或清除，另一个页签的部分失败还会影响当前提示。消息中心和门户预览现在分别检查范围、读取状态和完整性，清除时复核确认前后的数据。执行 `server/test/messageBulkActionFrontend.test.js`、`scripts/message-todo-pagination-test.js`，复测有数据后刷新失败、重试、切换范围、确认期间更新和迟到响应。
- 刷新身份卡清空管理草稿，修改公开核验后个人码区仍显示旧状态。个人卡刷新和策略读取分开管理，关闭公开核验时移除旧图，单独停发新码时保留有效码，恢复开放后重新读取。预览返回时核验组织、角色、权限及草稿版本。两种码型切换复用选项样式。执行 `server/test/identityCardPage.test.js` 和网页 `identity-card.spec.js`，测试切换、保存、刷新失败和返回。
- 场地申请的驳回状态在列表、详情、节点颜色各异，旧单流程快照缺少流程标记时展开无内容。统一使用公共气泡，只有已授权、服务端已筛选的历史详情才允许将全无标记且步骤唯一的快照按步骤关联。未匹配且无详情的节点隐藏展开提示。执行 `scripts/venue-approval-history-display-test.js`，覆盖标记混用、跨流程、重复步骤、无权限、合法新旧记录，另在开发者工具中展开与收起每个节点。
- 小程序周日历逐日独立排列，一场会议会把后续时间推离其他日期。七天共用同一个网格中的日期及全天行和 24 个小时行，日视图维持单列。执行 `server/test/calendarNavigationMini.test.js`，检查全天、重叠、长标题、周日末项、横滑、详情和日视图，按同一时刻对比七列的坐标。

## 2026-12-27 门户退出登录、公共动作与跨页面操作

- 门户底部退出按钮变暗，左侧发灰，顶部退出图标失去圆形。页面固定光斑覆盖了按钮，叠加原有按钮阴影后出现两种颜色。光斑放在正文后面，门户危险动作保留纯珊瑚红，顶部使用圆形图标。所有操作用公共组件库，禁止浅蓝底、明暗分层、阴影、滤镜和蒙版。选择卡与模式切换仍按原来的选中态呈现。执行 `node scripts/ui-button-library-test.js`、`node scripts/button-alignment-test.js`、`node scripts/ui-audit.js --strict` 和 `node --test web/tests/button-library.test.js`。微信编译后检查按钮左中右的实际像素，核对顶部与底部。网页执行 `portal.spec.js`、`disabled-buttons.spec.js`、`card-secondary-actions.spec.js`、`scoring-activity-usability.spec.js`，检查默认、按住、禁用与加载状态。
- 评分活动说明首行位置不稳，选择工作性质时才变粗，姓名颜色脱离正文，题号与满分贴边。统一字段字体与首行留白，用共享字重、继承文字颜色和静态气泡，移除关闭操作单侧内边距。执行 `scripts/ui-field-typography-test.js`、`scripts/person-link-layout-audit.js`、`scripts/scoring-result-detail-test.js` 与网页 `person-links.spec.js`，检查空值、聚焦、一行、三行、两位数、长名称、弹窗关闭和窄屏身份核验。门户搜索曾同时显示原生和自定义两个清除按钮，保留独立按钮及 Esc，单独的原生搜索框保留原生清除功能。
- 评分模板只改分值说明也曾作废答卷。计分依据剔除 `scoreLabel`，原题原位更新，历史分组只在计分依据相同且数据完整时合并，不改写原记录。执行 `server/test/scoringDescriptionGrouping.test.js`、`scoringResultCompleteness.test.js`，在隔离库运行 `auditTemplateSaveIntegration.test.js`，核对答卷、题目 ID、汇总、跨组织拒绝和改分值仍需重评确认。
- 微信待办分页失效后滚动两次才显示第 21 条，原因是重读后只更新了首页。限制重读次数并续取下一页，执行 `scripts/message-todo-pagination-test.js`。场地审批历史的节点状态被同时放在标签和说明中，保留标签和真实意见，执行 `server/test/venueApprovalHistory.test.js`，实点错误提示、重试、返回和下一条记录。
- 日程从计时切换全天再切回会多出 24 小时，临时结束日期被当成手填日期。恢复原来的时间，保留用户主动修改。执行 `server/test/calendarNavigationMini.test.js`、`calendarScopeDrafts.test.js` 和网页 `calendar.spec.js`。同时复测清空日期、配置重试、周日历各列等高、订阅失败防止重复提交。
- 网页从审批详情返回错列表、场地或审批缺少输入时看不到错误、跨组织消息失败后遗留未读计数、清除消息确认失效、门户通知有部分区域点不动。分别检查来源页、可见反馈、未知结果禁止重放、组织切换和整行点击隔离。执行网页 `audit-submission-navigation.spec.js`、`venue-booking.spec.js`、`venue-approval.spec.js`、`message-scope.spec.js`、`message-overview.spec.js`、`venue-notification.spec.js`。
- 网页角色被挤成四行、公示标题尾字独占一行、缺失身份后仍有分隔符，切换到对象活动后残留人员排序。调整窄屏空间，按实际字段拼接，切换后重选可用排序。执行网页 `portal.spec.js`、`admin-results.spec.js`、`scoring-publication-admin-objects.spec.js`，核对 320 像素宽和长名称场景。
- 网页场地日期框在平板竖屏被后加载的字段字号覆盖，16 像素正文将整行从 32 撑到 33.59 像素。共享样式限定日期标签同时具有 `.field-input.date-surface`，恢复说明字号。执行 `control-heights.spec.js`，核对 390、768、1280 像素宽时两日期框及清除按钮同一行、高度依次为 28、32、32 像素。

## 2026-12-27 逐题录入、个人评分和公示筛选

- 客观数据逐题录入只传递可选分值和范围，遗漏原题说明。小程序从所选规则的对应原题读取 `scoreLabel`，网页保留换行。无说明时不留空行。运行 `node scripts/scoring-objective-mini-test.js` 和网页 `objective-scoring.spec.js`，分别查看空说明、长说明、分段、合法 0 分及末题操作。微信开发者工具的 14 题样例中有 10 条说明，相邻题卡间隔 12 像素。
- 快捷评分把一组长小数先分成多行，再由每行独立换行，窄屏出现一行只剩一枚拉伸按钮。长分值按最长文本统一分列，整数短值沿用原来的紧凑排列。运行 `node scripts/scoring-question-scroll-test.js`、`node scripts/scoring-answer-input-test.js`，放大文字复看负数、三位小数、选择及取消不了解、滚到末值并切至下一题。
- 个人评分任务的长名称挤出卡片，网页下拉框又被最长选项撑宽。限制文字容器最小宽度并允许换行，网页活动入口共用可换行选择器。公示把过滤后的列表长度当作总数，现按当前工作角色可见总量和过滤后数量分别展示，相同时省略重复数字。运行 `node scripts/scoring-home-lifecycle-test.js` 和网页 `scoring-activity-usability.spec.js`、`scoring-directory.spec.js`、`scoring-publication.spec.js`，核对人员及对象、分数及等第、全部及筛选为 1 或 0 条、清除后恢复。
- 审核模板发起条件和步骤条件整理岗位时丢失部门及职能组编号，跨部门同名组难以区分。保留原始两个编号，按部门过滤并按岗位回显。运行 `node scripts/audit-hr-dialog-state-test.js`，覆盖首次选择、改选和重开。对象已选项的移除图标在窄屏下过小，调整图形比例，仍由整项处理点击。复查 320 像素宽、放大文字和横屏下的长名称、相邻标签与人员卡。
- 工作台权限检查超时与无权进入共用空状态，原先拼接功能名和权限片段后既不完整，又可能误报权限。改为完整标题和操作提示，保留已有的错误详情与重试。成员资料按所查看的组织显示管理身份，切换提醒说明尚未保存的修改。运行 `node scripts/user-visible-copy-audit.js --strict` 和 `node scripts/copy-quality-audit.js --strict`，逐项核对 [本轮编辑记录](copy/ui-review-20261227-20.md)。

- 管理入口的提示设置最大宽度后，文字在自身盒子中居中，整个盒子偏左。仅对空白卡片的直属提示设置左右自动外边距。运行 `node scripts/ui-control-completeness-test.js`，复查无权限、请求失败及重试。微信开发者工具 390 像素下，标题横坐标 25、宽 341，正文横坐标由 25 变为 71、宽 249，中心均为 195.5 像素。
- 结果公示把新增与编辑标题同时显示，身份在标题和标签重复，读名单失败也误报为空。改用编辑索引切换标题，保留与标题不同的对象信息。区分加载、失败、成功零组、组内无人及筛选未命中。网页只在有权读取且成功取得空数组后显示空名单。运行 `node scripts/publication-summary-refresh-test.js` 和网页 `scoring-publication-admin-objects.spec.js`、`authorization-business-entry.spec.js`，核对两种活动、切换前的迟到请求及重试。
- 场地管理把周起始日期与旧片段相连，两端日程显示不一致。初始化、上一周和下一周统一用 `weekFrom` 生成完整周标题。运行 `node --test server/test/venueTimetableMini.test.js` 和网页 `native-pending-toolbar.spec.js`，核对显示与请求日期一致，末个半小时可点。删除旧片段前分别检查普通端和管理端的同名引用，运行 `node scripts/copy-quality-audit.js --strict`。

## 2026-12-27 评分明细、模板小计和人员选择器

- 一份模板在最后一题和页末重复同一分数。“不了解”题数不同还会把多模板的分数挤到不同位置。单模板仅保留总计和必要的比例，多模板小计仍各自显示，题数在汇总中与对应分数右对齐。运行 `node scripts/scoring-answer-input-test.js`、`node scripts/scoring-question-scroll-test.js` 和网页 `scoring.spec.js`，核对单、多模板，含 0 分、空白、只读、权重和全部不了解。微信开发者工具 390 像素下复核题干 15.5 像素、说明 12.5 像素，题间距 12 像素。
- 评分完成情况将场地也标成被评分人，评分详情同时出现客观分和无记录提示。表头和详情标签跟随活动类型。客观数据计条数，评分人计行数，错误不显示未知人数。两类都不存在且查询成功才显示空态。运行 `node scripts/scoring-result-detail-test.js` 和网页 `admin-results.spec.js`、`objective-scoring.spec.js`，核对两类活动与纯主观、纯客观、混合、失败后重试。
- 只有客观项的对象没有应评人，进度组件却把 0/0 画成 100%。两端只在应评人数或已提交人数大于 0 时显示成绩名单中的进度，不改历史分数或任务计算。运行 `node scripts/scoring-result-detail-test.js` 与网页 `objective-scoring.spec.js`、`admin-results.spec.js`，核对 0/0 隐藏，0/1、1/1 保留。
- 规则卡上两份已选岗位数指代不明，多个模板名称和比例限制挤出卡片。网页按角色标明各自范围，窄屏按内容换行，长模板名称可占整行。小程序的限制标签允许折行。运行 `node scripts/ui-audit.js --strict`、小程序 `ruleListLayout.test.js` 和网页 `admin-rule.spec.js`、`scoring-admin-objects.spec.js`。核对长中文与无空格的模板名、保存按钮和表格列对齐。
- 人员选择器的滚动条贴着卡片，长标签可能让首卡高于内层列表。把外层水平留白移入内容区，内层卡片两边各留 7 像素。授权指定人员和场地审批候选转换丢失部门和职能组编号，导致筛选到单一部门后仍重复展示部门。转换时保留两个编号，未筛选和跨部门重名时保留归属信息。运行 `node scripts/personnel-picker-test.js`、`node scripts/work-group-scope-test.js`、`node scripts/dialog-scroll-contract-audit.js`、`node scripts/dialog-keyboard-audit.js` 和网页 `authorization.spec.js`、`venue-management.spec.js`。在人员、对象选择器中复测选中、取消、清空和滚到末项。
- 申请卡片的返回按钮被挤成两行，审批确认、场地周期和验签报告个别末行只有一个字。按钮禁止收缩，局部平衡换行，两条改稿由语言人员独立复核，见 `docs/copy/ui-review-20261227-19.md`。运行 `node scripts/button-alignment-test.js`、`node scripts/copy-quality-audit.js --strict` 和网页审核、场地用例。

## 2026-12-27 评分人汇总、题目分隔和选择器

- 用户端把未作答题计入满分，导致空白与实际零分难区分。模板小计、逐模板汇总和整页合计都用 `shared/scoreFillSummary.js`。仅已填有效分数和对应满分按题权重相加，0 分保留，未答、无效输入及选择“不了解”的题不累计分值。只有实际选择时在括号里显示题数。历史题表无法还原时仅展示已知答案。运行 `node --test server/test/scoringDiscreteScoreOptions.test.js`、`node scripts/scoring-answer-input-test.js` 与网页 `scoring.spec.js`、`scoring-keyboard.spec.js`，覆盖编辑、取消、全不了解、无可选题、离散零分、不同权重和历史记录。
- 题干与说明共享正文字号，题间距沿用紧凑列表。微信评分题卡内的说明用辅助字号，对象介绍保持原样。两端题间距使用列表间距加行内间距。网页评分范围、权重、起始分和间隔分别折行，单位不拆开。微信警告以等宽两侧居中文字，网页切换“不了解”保留分值区宽度。用 `node scripts/scoring-question-scroll-test.js` 和上述网页测试，检查 320、390、768、1024、1280 像素及大字、快捷分值、翻页和恢复原分。
- 模板上限误用个人累计提示，相同百分比丢失范围。结果页按适用范围与上限值同时去重，活动汇总的全体比例与每人限额分别显示。运行 `node server/test/unknownRatioSummaryMini.test.js` 和网页 `admin-results.spec.js`。独立语言复核见 `docs/copy/ui-review-20261227-18.md`。
- 首次勾选后出现操作按钮，选项列表随之下移。已选行按设备预留操作高度，候选区仅在筛选条已经显示该部门且归属一致时省去重复标签。网页跨组织复制遇到无部门旧组时保留候选与原编号，有效组仍按部门筛选。运行 `node --test server/test/scoringObjectPickerMini.test.js web/tests/picker-scope-refresh.test.js` 与网页 `organization-copy.spec.js`、`admin-rule.spec.js`、`admin-audit.spec.js`、`scoring-admin-objects.spec.js`、`work-group-summary.spec.js` 和 `venue-rules.spec.js`，核对展开摘要、切回全部、重名部门和确认回读。
- 人事资料适用范围的旧部门、职能组可能因目录更新而无法单独取消。仅完整目录确认缺项时补出可取消的已选项。评优名单切换部门后，职能组的旧下标可能选中另一部门的同名项，事件携带当次部门并核对。运行 `node scripts/work-group-scope-test.js`。
- 权限条件被页面浅底覆盖，签名工具色块被压窄，场地周期末项另起一行。短项使用统一选中表面，色样保留原色，周期按七列排列。网页横向筛选的长值改在可见范围内换行，选中或键盘聚焦完整显示首末项。运行 `node scripts/ui-audit.js --strict`、`node scripts/button-alignment-test.js`、`node scripts/venue-manage-regression.js` 和网页 `audit.spec.js`、`contact-directory.spec.js`、`scoring-publication.spec.js`，复测选中、清除、焦点、长名称和连续切换。

## 2026-12-24 评分页签在读取中丢失点击，类别无法混用两种模板

管理端把所有读取和保存都当成禁止切换的操作。请求未结束时点击会被忽略，隐藏页面又会使部分请求失效而无法清理状态。评分工作区只放行可中断的目录、规则、活动、结果和公示读取，保留保存、批量处理及权限限制。过期请求不能重新触发原来的页签加载。用 `node scripts/scoring-objective-mini-test.js` 验证读取中连续切换、反序响应、保存保护及越权拒绝。微信开发者工具还要在两个管理入口实际点击。

同一评分人类别应允许每个范围中的每份模板分别选主观或客观。本条取代下方按类别锁定模式的说明。主观问卷与客观任务分别存储并在管理端按原顺序合并，客观录入只在实时工作角色允许的范围内共享。历史独立类别保持原入口。客观模板不产生主观待评任务，不参加“不了解”比例计算。修改权重保留分数，移除含分数的模板必须重新确认。

隔离库运行 `node server/test/authorizationIntegration.test.js`，验证新旧请求、混合保存回读、两个岗位共用一份分数、部分覆盖、非法后续项回滚、重评确认和旧入口拒绝越权。运行 `node server/test/scoringResultCompleteness.test.js`、`node server/test/scoringExtensionAdminMini.test.js` 及网页评分回归，检查每项只加权一次、未完成计分与模式回填。三档界面逐页复核常驻说明并保留必要校验。

## 2026-12-24 微信扫描未使用的主包脚本与评分人类别界面

微信开发者工具的代码质量扫描判定主包没有使用评分文案、分值选项和表格工具。旧分配脚本为节省工作区分包体积，把多个分包共用的脚本及其依赖保留在主包，还在本地检查中豁免了这些文件。此条取代同日旧记录中按分包数量保留主包脚本的做法。主包脚本必须能从主包真实入口到达。只在分包使用的资源按依赖图分配，工作区生成脚本只去掉词法单元之间的多余空白，保留行号、注释和字面量，并验证生成前后的语法树相同。分包生成文件固定使用 LF，避免换行差异造成体积误判。

运行 `node scripts/miniprogram-package-resources.js`、`node server/test/miniprogramPackageResources.test.js`、`node --test server/test/miniprogramStaticAssets.test.js`，检查主包独立可达性、跨分包依赖、压缩及每包 1.5 MiB 限制。微信面板必须手动重新扫描，不能拿预览或上传成功替代。

管理端用二级页签把两种类别拆成两套配置。改回原编辑卡的模式字段及同一列表，已有类别锁定模式，主观批量操作只作用于主观类别，业务端保留客观数据。使用 `scripts/scoring-objective-mini-test.js` 和 `web/tests/e2e/objective-scoring.spec.js` 检查角色权限、模式切换、草稿、保存与回读。

## 2026-12-24 评分人类别下的录入规则、模板联动与逐人录入

原先的客观数据只保存一名导入人和一个总分，无法表达同类多规则、多人共用一份答案及逐题分值。管理端在评分人类别内配置录入人和规则，业务端保留客观数据页签。每条新规则引用同组织的评分模板，权重和范围独立。逐人和表格共用一套校验，按题目分值、步长或可选分值检查，按题权重计算后再按规则权重计入。空行保留，部分未填或有错整表拒绝。旧单分仍可读写。

同活动内串行复核类别，改派对整类生效，删除时复核是否为末条。改题确认同时统计主观与客观记录，确认后清除受影响的答案并更新规则版本，旧预览不可覆盖。公示期间拒绝改题，使用中的模板不可删除。仅改规则权重保留答案并重算。纯主观改题不应在原响应中增加客观记录的零计数字段，用 `server/test/auditTemplateSaveIntegration.test.js` 中的 `scoringResultAuthorizationCases` 核对原响应，只有确实影响客观记录时才增加该计数。

运行 `server/test/authorizationIntegration.test.js` 覆盖工作簿、跨身份覆盖、重评人数、并发与删除确认，`server/test/scoringRescoreImpact.test.js` 和 `server/test/scoringResultCompleteness.test.js` 检查旧评分兼容性。运行 `scripts/scoring-objective-mini-test.js`、`web/tests/e2e/objective-scoring.spec.js` 及语言、分包和弹窗审计，检查两端切换、逐人输入、检索、预览、确认与错误提示。

## 2026-12-24 考核评分按项覆盖和指定导入

同一对象的同类客观数据如果追加为问卷记录，会被重复平均，还会改变互评人数。解析工作簿若走原有的管理接口，普通岗位即便已获指定也无法解析文件。

按组织、活动、数据项和对象唯一存储当前分值。导入校验整表后只写有分数的对象，零分有效。活动内每项独立加权，缺任一适用分值暂不形成总分。配置与导入共用版本检查，缩小范围删除原分数须单独确认，公示期间禁止写入。客观数据的工作簿解析在解析前后分别核对有效登录角色及该项分派。

运行 `server/test/authorizationIntegration.test.js` 的 `helpers/objectiveScores.js` 用例，验证真实 HTTP 和数据库读回、改派、跨组织、并发覆盖、回滚与公示锁定。运行 `server/test/scoringResultCompleteness.test.js` 验证混合计分和主观记录数，运行 `server/test/requestBodyLimits.test.js` 检查表格请求上限。

## 2026-12-24 客观数据页签在窄屏挤压和小程序分包超限

管理端增加第六个页签后，网页在 390px 宽度下平均分配空间会挤压文字。管理端超过五项时横向滚动并将当前项滚入视野，业务端使用紧凑尺寸。运行 `web/tests/e2e/objective-scoring.spec.js` 检查末项可达性、同页切换和授权范围，运行 `scripts/scoring-objective-mini-test.js` 检查业务和管理端的内嵌面板及请求。

小程序工作区内嵌面板后，跨分包重复打包的表格工具和评分文案使工作区超过 1.5 MiB。仅当这些资源确实由多个分包使用时，才将它们和必要依赖留在主包。运行 `server/test/miniprogramPackageResources.test.js` 复核多个分包共用、单个分包使用两种情形及各包体积。

页签条件含有大于号，按第一个大于号切开标签会读不到吸顶样式。新增手机样式还会使只查最后一段媒体查询的测试漏读账号操作列数。`web/tests/e2e/navigation-spacing.spec.js` 复用 WXML 扫描器并在三档宽度测量普通和五项页签，`personnelUiContract.test.js` 检查所有手机媒体查询内账号按钮的列数声明。

## 2026-12-23 评分改题、换模板未提示重评，去极值误计“不了解”

原先同一规则下的不同题本按记录数合并，“不了解”可能被其他对象的均分替代或参与去极值，权重输入排除了大于 1 的数。以下处理取代 12 月 17 日的同组补分和 18 日的跨题本合并。正常平均和包含“不了解”的去极值按每题有效数值计算，没有有效分时跳过该题。全卷均为数字时保留原整卷去极值。历史混合题本不产生该项成绩，读取不删除记录。仅调整规则中的模板权重时直接重算。

保存时在同一组织的事务中锁定并核对受影响记录，按规则、记录、评分自然人和被评主体分别计数。确认期间新增或修改评分会要求重新确认。改题只影响使用该模板的整份评分，规则换模板影响该规则全部提交。旧编辑表单不得当作首次评分写回，首次提交在事务中复核题号。确认失败与取消保留草稿，写入失败整体回滚。

检查包括 `scoringRescoreImpact.test.js`、`scoringRescoreConfirmationMini.test.js`、`scoringUnknownScoringRules.test.js`、`scoringResultCompleteness.test.js`、`scoringSnapshotWriteDatabaseIntegration.test.js`、`auditTemplateSaveIntegration.test.js` 及网页 `admin-rule.spec.js`、`admin-template.spec.js`。覆盖多岗位去重、确认失效、取消、改题、换模板、回滚、待办恢复和 2.5 倍权重。

公示重算曾查询规则条款表中不存在的 `sort_order`，导致 MySQL 报错 1054。现与管理端共用同一事务内读出的规则、岗位和对象分组，保留未分组的空组名。评分明细导出原先会把“不了解”显示成 0，现分值留空，真实零分仍显示 0。`auditTemplateSaveIntegration.test.js` 用已提交的人员和对象评分校验公示结果，并回读 Excel 对比两类答案。网页题目缺少权重或分值标签时，`scoring.spec.js` 检查默认权重和分隔符。

在微信开发者工具里，原来全选“不了解”与真实 0 分的小计同为 0 / 10。两端现在按已选“不了解”的题目排除对应满分，全部选择时显示“不计分”。重新打开后取消“不了解”也不能带出存储用的 0。`scoringDiscreteScoreOptions.test.js` 与 `web/tests/e2e/scoring.spec.js` 检查多模板、未填写、真实零分、回读和切换。

## 2026-12-18：评分模板改版后重复加权、异常答案被当成 0 分、错误限制权重合计

活动进行中修改评分模板后，旧答卷按提交时题目计算，新答卷按新题目计算，本来都正确；但汇总又把两个计算摘要当成两份独立评价，各自乘一次当前模板权重。例如模板当前权重是 40%，同一对象收到改版前后各一份 10 分答卷，最终分会被算成 8 分贡献而不是 4 分。计分明细也显示两条完整权重，导致明细相加与总分不一致。现按“对象 + 规则 + 模板”合并所有有效历史版本，按有效记录数合并模板平均分后只乘一次当前权重；总分与计分明细共用同一聚合结果。同一条规则在两个不重叠条款中重复选择同一模板时，权重和计算方式也必须一致，否则保存时直接拒绝，不能让后一项悄悄覆盖前一项。

历史答案读取还把空值、空字符串或其他坏值先转成 0，后面的有限数字检查因此永远通过，损坏答案会作为真实 0 分进入平均；题目范围、步长和离散选项也只在前端提交时检查。现由 `validateCalculationAnswers` 统一核对题号完整且不重复、分数为有效数字、在题目范围内、符合步长或可选分数，并再次核对“不了解”是否由题目提供。结果计算、总分导出和逐题明细导出共用这套检查。

本轮还曾错误要求“同一对象的模板权重合计必须等于 100%”，把 95 个单一角色职能组对象也挡在最终成绩之外。用户明确指出各问卷分值不同，只需要各自乘对应权重后求和，权重合计不要求等于 1。现已删除计算条件、结果状态、保存输入说明和测试中的这一限制。当前 718 个对象形成最终成绩，最低 22 分、最高 95 分、平均 69.737 分；只有 12 个确实缺少应计有效评分的对象显示“暂无有效成绩”，并显示缺少的份数。全活动逐题明细 96,082 行超过 50,000 行上限时，两端也改为完整显示实际行数、上限和继续缩小筛选范围的提示，不再只给会被截断的短提示。

回归：`scoringResultCompleteness.test.js` 覆盖模板改版合并、计分明细一致、空分数、越界、步长错误、列表外离散分，以及权重合计为 0.8 时仍得到最终分；`scoringBatchRateRules.test.js` 覆盖同规则重复模板配置冲突；`scoringResultPresentation.test.js` 检查缺少有效评分的说明和导出超限提示；`admin-results.spec.js` 在 Chrome 电脑、手机、平板三档共 51 项通过。全部 57 份 `score*`/`scoring*` 自动测试通过；隔离 MySQL 的评分快照写入、对象迁移、公示物化和保存权限集成通过；独立复算 10,485 条记录后，730 人的状态和得分不一致数为 0。模拟数据库放在项目 `tmp/scoring-simulation/mysql-data` 时，MySQL 后台写入会被开发者工具当成源码变更并触发不完整增量编译，表现为“文件明明存在却找不到”；冷编译前应停止模拟数据库或把数据目录迁到项目外。

## 2026-12-17：评分应评范围、完成情况与导出仍由错误目录倒推

隔离活动共有 773 个有效岗位，按 30 条规则应有 761 名评分人、730 个考核对象。旧实现把 6 名没有职能组的未来学院学员合并成同一个空职能组，结果页因此多出 6 人；完成情况与完成情况导出又从已提交记录倒推评分人，只能得到 710 人，导致从未提交记录的 51 人完全消失、只提交无效记录的 80 人无法区分。按评分人查看应评对象时，旧快速路径只返回已提交记录，漏掉尚未提交的评分人，并把“未完成全部应评对象”的记录一律标为完成。导出总分速览也仍返回全部 773 人，明细导出则把 575 条未生效记录作为正常评分继续输出。

现在应评任务由当前规则、实际岗位性质和同职能组条件共同生成；同职能组范围必须同时有部门和非空职能组。管理概览只保留应由当前规则评价的对象，同时仍合并确有历史评分但已不在现行目录中的旧对象。完成情况、单评分人任务和三种导出共用当前任务集合；单对象评分名单列出应评、未评、已完成和未生效四种状态，并在详情显示未计入原因。评分模板权重调整后，同一规则、同一模板的新旧记录按规则合并，不能因模板权重进入聚合签名而被拆成两组重复加权。规则条款去重同时校验岗位性质：互不重叠的性质可以分设条款，同一评分人会同时命中的条款则拒绝保存。

回归：`server/test/scoringResultsFiltering.test.js`、`server/test/scoringExpectationRules.test.js`、`server/test/scoringResultCompleteness.test.js`、`server/test/scoringOrgCacheIsolation.test.js` 及 57 份评分自动测试通过；隔离 MySQL 的对象迁移、快照写入与保存权限集成通过。删除错误的权重合计限制后，只读回读确认结果目录 730 人、形成最终成绩 718 人、仍缺有效评价 12 人，完成情况 761 人，其中 494 人完成、267 人待完成；单个对象“王嘉铭”的名单为 20 条，其中完成 15、未生效 2、未评 3。独立脚本比较 730 人的状态与得分差异为 0。微信开发者工具此前确认结果页统计为 730/730/10485/494，完成情况可见“郭志达 0/32”，无成绩对象的详情会显示“这份评分未完成全部应评对象，记录保留但不计入最终成绩”。总分速览与完成情况导出均为 730/761 行。全活动逐题明细 96,082 行仍超过 50,000 行文件安全上限，需按部门筛选或另做分卷导出；实体手机与两种 Pad 方向未验证，未运行完整 CI。

## 2026-11-24：审核详情把提交角色放在姓名之前，重提后重复标记角色

小程序详情漏用了接口已经返回的提交人姓名，网页的姓名和角色分开显示。两端现将「提交人」和角色放在同一处，优先展示第一次提交事件记录的姓名和角色。重提是流程中的新一轮，详情顶部仍显示这份申请的提交人。缺少操作人的历史记录显示未记录，只有明确的自动步骤才可以按自动处理解释。我的场地借用列表同时展示本来可见的借用人和提交角色。

`audit.spec.js` 核对姓名、历史角色、角色改名后的重提展示和未知姓名。`auditSigningIntegration.test.js` 使用同一人不同角色验证编辑和重提都会被拒，且申请未写入。用原角色重提后回读核对提交人和角色编号保持一致。

## 2026-11-23：提交记录的角色标签像是提交操作

原文「提交岗位」没有说明显示的是提交时保存的工作角色。两端列表用完整句描述提交当时的角色。只有记录了角色名称才代入句子，缺失或匿名记录走各自的显示分支。人事表使用新列名，同时保留旧表头的识别。

`audit.spec.js` 核对首次与再次提交、只有角色编号时读取同一步骤的历史名称。`venueFactsView.test.js`、`venue-approval.spec.js` 覆盖历史角色、未知值及两类列表。`hrImportPage.test.js` 通过真实页面映射分别核对两套表头。用词与场景见 `docs/copy/work-role-editorial-20261123.md`。

## 2026-11-23：旧验签资格迁移与规则版本更新互相冲突

旧验签资格转换在一条 SQL 中同时读取组织状态并写入授权规则，规则触发器又会修改该组织的版本，MySQL 拒绝执行。现在先锁定并将启用组织记录到临时表，再转换规则并补角色。隔离数据库两次执行迁移都保留旧名单，只关联当前组织有效岗位，重复执行不再创建规则或历史。

## 2026-11-23：场地规则测试引用旧页签样式

场地规则弹窗换用共用页签后，旧测试仍按旧样式类定位，三个浏览器视口均报找不到控件。测试以弹窗的导航和按钮语义定位，验证无审批权限时只有开放和活动两项，并在 310 像素下实际测量四个页签。提交失败保留表单及保存后回读继续使用实际点击验证。

## 2026-11-23：成员工具按钮布局依赖宿主，身份卡同组动作分成整行

原人事成员工具使用自定义组件，但两列和四列样式留在宿主工作台，且原生按钮继承通用宽度。没有文档要求逐个占行，`docs/ui-components.md` 原规范就要求手机双列、Pad 四列。现由组件自身声明网格和真实按钮占位，两个工作台继续使用同一母版。身份卡的查看原图和刷新改成同一个双列操作组。单独刷新和管理页保存仍保持独立动作。

`hr-profile-layout-test.js` 核对母版列数。主项目微信开发者工具中人工观察到 390×844 的正常及禁用按钮均为两列，768×1024 的两种状态均为四列。项目原有竖屏配置使该次 Pad 旋转仍返回竖屏。`identity-card.spec.js` 核对两个同组按钮同一顶边，另覆盖设置保存后回读、个人成码及匿名核验。通讯录编辑的取消和保存也合并为两列，`contact-directory.spec.js` 在三档 Chrome 视口核对实际按钮位置及规则保存和删除。实体设备尚未完成现场验证。

## 2026-11-23：等第公示响应仍携带数值分数

原公示条款按等第展示时，服务端仍构造并返回精确分数和排序分数，网页和小程序隐藏分数字段无法阻止接口返回。现对等第组从服务端移除两项数值，组内不按精确成绩排序，两端省略精确名次和奖牌。等第组存在时不返回精确分数统计，分数模式继续使用原数值和顺序。`scoringPublicationView.test.js` 覆盖两种响应形态及未评级结果。

## 2026-11-23：补建权限角色时预览与保存生成不同编号

旧客户端授权的预览和保存各自生成规则编号。若预览令牌包含当时模拟生成的权限角色编号，同一份请求在保存时会被拒绝。令牌绑定客户端提交的角色、岗位、授权内容及组织版本，保存时重新确认岗位。`authorizationIntegration.test.js` 和 `authorizationCompatibilityRoleIntegration.test.js` 核对角色绑定及重复迁移保留原规则数据。

## 2026-11-23：日程操作逐行拉伸、消息岗位文字裁切、验签旧授权按钮仍可点

日程入口原 CSS 在所有设备强制第三个入口跨列，规则页把动态选中数放入删除按钮，整卡同时覆盖选择及独立管理。现在日程入口按设备排列，数量独立显示，规则选择和操作有各自点击范围。消息岗位在独立语义空间内允许换行，保留组织与删除区域。在统一授权模式，业务页移除调用旧验签直授写接口的控件，保留验签操作与原兼容阶段流程。网页专项用例覆盖三档视口，原生编译和实体现场分别确认。

## 2026-11-23：场地规则条件列表的页级高度覆盖与次操作拉伸

条件多选的嵌套列表此前同时使用两个布局角色，场地页的通用 `large-scroll` 高度覆盖了共享选择列表在 Pad 的上限。只保留选择列表角色。审批流程编辑中的添加步骤、添加条件组改用紧凑按钮，底部提交仍使用原有布局。主项目官方 DevTools 冷编译后，在 360×640 手机和 768×1024 Pad 竖屏模拟器用隔离数据滚至第 45 项，核对末项矩形、固定底栏，实际点击末项并确认写入草稿。未调用真实写接口。Chrome 场地管理、操作及审批规则专项 15 项通过。切换模拟器设备曾显示 WXSS 错误，冷编译后恢复。官方 `wcsc` 编译全部样式成功，未定位到源码语法错误。实体设备及 Pad 横屏未完成现场验证。

## 2026-11-23：授权人事岗位的成员学号整列为空

统一身份切换后，人事成员列表和详情仍绑定 `studentId`，但服务端把基础学号当成需要单独分配的字段。获得范围内人事成员查看权的普通岗位会收到没有学号的记录。统一授权下，允许读取全部基础字段的人事成员查看权现在包含学号。已有的明确字段限制、禁止规则、记录范围、组织范围仍生效。修改、导出和补充资料审核仍使用各自的授权。评分、通讯录与权限目录继续使用原保护。

`unifiedPermissionSources.test.js` 检查普通人事岗位、旧模式、明确字段范围、禁止规则和导出权限。`authorizationIntegration.test.js` 的人事用例使用隔离数据库和真实 HTTP 检查同一个授权岗位的列表和详情、组织与记录边界及字段禁止。实体设备与生产未验证。

## 2026-11-23：评分分包和工作台分包都加载管理工作台

评分分包的旧管理地址曾直接引用整套管理逻辑，工作台分包又为内嵌管理区打包同一套逻辑。独立管理页和内嵌管理区现在都使用工作台分包。旧地址保留跳转，转发子应用、页签、人员和配置编号。可信导航收到旧地址时直接打开新地址；跨岗位通知先保留通知原地址用于核对回执，再导航到新地址。

`miniprogramPackageResources.test.js` 验证撤掉旧入口依赖后评分分包不再保留其实现副本；`trusted-navigation-recovery-test.js` 和 `notificationNavigationReceipt.test.js` 验证参数、失败重试和回执。独立管理页继续用原工作台模板与组件，权限生命周期和页面触底在新地址检查。评分进度页原有样式仍保留。

## 2026-11-23：时区更新重跑门户，评分续页离开后仍继续读取

门户收到时区变化不再重跑 `onShow`，仅重排已经显示的消息。评分页面隐藏后丢弃迟到的批次，阻止续页请求，返回时重新读取需要的内容。续页只转换新到的成员，保留已展示条目的名次。使用 `workspacePageResume.test.js` 和 `scoring-home-lifecycle-test.js` 核对时区变化、消息游标、迟到评分批次和已有名单。

权限入口曾为了判断能否查看其他岗位，再次读取操作者和授权规则并生成完整候选列表。现在在同一读取事务内复用已得到的结果，只查能否匹配至少一个岗位。人员选择接口沿用相同逐岗位判定。以 `authorizationIntegration.test.js` 验证本人范围、委托、跨组织及拒绝，以 `authorizationExplanation.test.js` 验证允许、禁止及字段区分。

## 2026-11-23：权限页签层级、页边距和返回状态不一致

组织间复制的主要导航曾进入筛选卡，权限页面的专用宽度又与工作台的页面容器重叠。权限管理、编辑、变更和组织间复制统一使用工作台页面容器，主导航放在 Hero 与正文之间，权限分组保留独立折叠。日程视图、身份卡码种和验签方式保留各自的选择控件。

返回时，已有门户和工作台保留当前组织与岗位对应的界面状态，必要的权限刷新在后台执行。权限管理重新读取权威列表，旧岗位返回的过期请求不得更新页面。以 `workspacePageResume.test.js`、网页 `authorization.spec.js`、`admin-activity.spec.js` 和小程序 UI 检查核对返回、页签层级及卡片边界。

## 2026-11-22：同一组织的业务使用与管理分隔，分配资格变更后需要重查下游授权

旧身份把同一领域的使用和管理拆成两个入口，管理员授权和组织岗位也分别生效。统一身份协议以组织及有效岗位评估授权，兼容旧身份请求，按固定岗位映射核对存量。统一子应用入口保留旧路由；同名任务使用能区分业务含义的标签。新授予规则及下级资格保存来源，撤销、过期、范围缩小或原分配岗位失效后重新判断。

用 `unifiedPermissionSources.test.js` 验证特殊权限、固定岗位映射、学号字段与来源撤销，用 `authorizationIntegration.test.js` 验证真实 HTTP 预览保存、旧接口写限制和转授后回读。身份切换前确认旧角色等价、同一子应用使用和管理均可访问、微信端实际运行、两端浏览器与完整本机 CI。新旧切换计划、已验证版本和未完成设备验证分别记录。

## 2026-11-22：通讯录不限岗位性质无法保存，保存按钮旁无反馈

通讯录两端此前将岗位性质设为必填，且小程序会给查看者的范围附带只允许出现在目标范围的 `sameNature` 字段。前端现在支持明确选择不限，保留其他岗位条件，保存时按查看者和可查看人员分开生成参数。整组范围没有条件仍需补齐。保存状态、失败原因放到保存按钮附近，输入错误同时定位到问题所在的条件组。

`contactDirectoryComponent.test.js` 覆盖定位空条件组、保留草稿、失败后重试及回读；`contactDirectoryIntegration.test.js` 使用两端共用的表单参数，在隔离数据库新建、编辑并回读岗位性质不限的规则；`contact-directory.spec.js` 覆盖实际浏览器点击保存时的提示和请求参数。

## 2026-11-22：小程序通讯录仍需先展开再选筛选维度

通讯录接入共享筛选外观后，仍沿用旧版折叠入口和分类切换。小程序现直接展示左侧维度名与右侧选项，补充逐组清除，保留按同一岗位匹配的多选规则。详情页使用姓名、岗位摘要、资料值和标签的字号层次，字段卡按屏幕宽度排列。使用 `server/test/contactDirectoryComponent.test.js` 验证逐组清除和详情读取，配合小程序兼容性与实际页面核查。

详情字段使用加粗标签和常规字重正文，资料卡间距与内边距沿用共享卡片令牌。现场用短值和可换行的长值核对文字及右侧图标的边界。

## 2026-11-22：小程序各列表的筛选样式不一致

以考核结果为样板，将搜索、标签行、选中和清除统一到共享样式。表单日期、时间和需要确认的业务选择保留原交互。审核状态的长选项行须在行内收住，超出的选项可横滑，整页不得溢出。用 `node scripts/list-filter-row-test.js` 核对原生事件替换后的选择参数，并运行分包资源、页面兼容性、弹窗滚动和控件审计。现场核查关注横滑末项、选中、清除及真实结果，设备覆盖单独记录。

## 2026-11-14：权限查询混淆业务资格，分配列表展开全部明细

查询旧状态同时包含超级管理员、规则允许和潜在业务关系入口，界面逐条显示“还需符合业务办理要求”，无法说明实际授权事实；输入关键词还会暗中把默认结果扩大为全部目录。分配首页以姓名为主且平铺所有授权，动态条件规则只在另一视图可见，权限角色草稿与发布版的大量功能重复展开。

查询改用服务端独立授权事实字段，默认仅已授权，全部范围分别说明明确禁止、未单独授权和暂时无法确认，搜索不改变范围。未知状态不能解释成无授权。分配按可靠工作角色编号分组，岗位主标题、姓名副标题和授权数量先展示，角色与明细逐级折叠；动态条件分配同页独立显示。网页折叠内容按打开状态创建，原生以条件渲染承接，避免隐藏但仍创建大量明细。用户要求的“权限角色”称谓与短文案标点均按独立语言逐键稿手写接入。

检查覆盖 `authorizationSimplification.test.js` 的四态、未知态及搜索范围，`authorizationMiniPage.test.js` 的实际页面方法与保存回读，以及 `web/tests/e2e/authorization.spec.js` 的20个工作角色×15项授权×30项功能、父子折叠重开、动态组、实际保存回读及查询范围。首次新增折叠测试运行了未重新构建的预览产物，出现展开状态不一致；重新构建后6项新增三尺寸检查通过，不把旧产物失败归因于生产代码。正式最终检查结果另行记录。

官方微信预览已返回主包与6个分包的完整体积。390×844原生模拟器通过实际点击角色、授权、查询模块与操作以及范围切换，自动化异常与控制台记录均为0；只读夹具结束后恢复原请求方法。Windows窗口激活接口两次失败，改用微信官方自动化截图并实际查看，未将错误捕获的桌面背景当作原生界面。固定应答、原生模拟器与隔离数据库分别验证，不冒称实体手机或原生Pad已现场通过。

## 2026-11-13：分配资格边界未进入表单，权限任务与角色能力不一致

第一轮只移除了岗位类型限制，未验证受限资格的完整操作链：服务端未返回字段、期限及记录边界，表单初始化为不限会被拒绝；多个资格的功能合并展示容易产生不可保存组合。普通用户本人查询已有接口却没有入口，他人查询按钮又不按独立资格隐藏。部分内部权限管理能力可被勾选，但实际管理依赖分配资格，导致可选项与执行逻辑矛盾。授权身份草稿与发布版混合展示，已发布可用而草稿越界时整项被隐藏。

修复分别返回本人/他人查询和分配资格设置标志、完整单项资格及规则/方案可操作状态。新表单选定单项资格后继承全部边界，服务端按选定编号在事务内复核，旧请求仍兼容但不能拼接单项策略。内部管理动作保留历史解释、禁止新添；真实查询及分享接收能力保持。最小解释字典仅含被引用名称，岗位选择保留性质，草稿不冒充发布内容。独立前端逻辑与语言稿见本轮 `docs/copy/authorization-consistency-context-20261113.md` 和 `authorization-usability-copy-20261113-v2.md`。

防复发要求包含限定字段、期限、指定记录的真实前端参数保存回读，错误资格、撤权、跨资格拼接、本人规则及管理身份相对范围拒绝，以及四类工作角色的实际入口与按钮检查。静态审计或无限制超级管理员用例不能代替受托岗位的合法保存验证；本轮最终检查和发布结果另行记录，实体设备未覆盖必须说明。

原生编辑器新增记录摘要时曾将 `wx:else` 和 `wx:for` 放在同一标签，官方编译报 `Bad attr wx:else wx:if not found`；默认环境未发现 Glass-Easel 的静态复杂度检查未能捕捉。现由独立 `block wx:else` 包裹循环，`authorizationMiniPage.test.js` 逐字符扫描三份授权模板防止此类回归，官方编译仍为必需检查。查询资料项改用后端 `displayFields` 与 `supportsFields`，不从原始 `fields=null` 推断可见全部资料；指定记录仅显示已知资源类型与数量，不借分配资格读取业务标题或人事姓名。动态资格命中本人时提前阻止直接使用，保留其解释，不转换为永久岗位编号。

官方模拟器追加发现页面候选数组有1个岗位，而人员组件收到类型不兼容值并改用空数组。初查可选职能组含undefined，明确为空字符串后官方重编仍失败，不能将其认定为根因。现场构造器比较进一步证实：automator注入目录数组与pickerOptions同构造器，却不同于页面本地数组及组件默认数组；前者在页面realm中instanceof Array为false，后者为true。JSON往返后候选由0恢复1，是因为还原了本地数组，而不能证明undefined会让实际HTTP响应失败。模拟请求须先在应用JS环境解析JSON再回调，避免把跨realm夹具误报为生产问题。共享展示仍保留可选维度空字符串与往返等值检查，不在组件端默认空数组掩盖问题。另人员选择器底栏依赖宿主页提供手机横排样式，授权页无此样式导致两个按钮上下排列；组件自身改用两等列和class子选择器，避免原生组件不支持标签选择器的警告。`native-picker-alignment.spec.js` 以4档宽度×9种调用样式检查36组底栏几何；该浏览器CSS检查不代替官方重新编译与实际选择确认。

本轮前端方法及共享展示专项28项通过；Chrome授权与门户三档60项整轮通过，新增动态资格本人范围与草稿编辑区别后，三档新增3项及受限保存3项再次通过，合计63项不同场景尺寸组合。手机、Pad竖屏、Pad横屏视觉令牌87项通过；语料单源、严格硬编码、指引、UI、39页注册/兼容、124模板复杂度、作用域及差异检查通过。质量非严格报告仍有全仓559项存量提示，不标为零问题。独立语言复核实际手机受限表单、本人查询和身份双版本截图后放行。浏览器保存使用固定应答，原生方法测试在VM内；真实隔离数据库、官方微信编译与实体手机/Pad验证由本轮相应记录分别说明，不以这些检查替代。

## 2026-11-13：普通岗位的分配资格被管理员类型拦截，编辑按钮混用查询文案

权限分配的读取、候选和写入三处仍固定要求管理员；委托受领人又借用治理能力的规则校验，导致普通岗位即使需要明确委托也无法保存或进入。两端门户也按管理员类型隐藏入口。独立主体校验现保留岗位与管理身份的合法结构，业务分配按有效委托判断，门户使用服务端返回的分配及查询标志；治理能力仍不授予普通岗位。

普通分配者不能修改命中自身的直接或动态规则；方案发布、恢复继续逐条执行同一检查。动态委托范围不能直接转换为永久指定岗位，候选只显示可按显式集合保存的目标。文案按独立设计及语言稿区分分配对象、分配负责人和查询对象，三项主要任务保持分区，分配资格单独进入高级管理区。对应记录见 `docs/copy/authorization-usability-context-20261113.md` 与 `authorization-usability-copy-20261113.md`。本条记录实施原因，数据库回读、浏览器、微信编译及生产验证结果须在本轮完成记录中分别确认，不将代码修改当作验收通过。

原界面规则批量选择只绑定标题，且网页编辑与变更预览页的工作角色切换按钮误回列表。现将选择及蓝色选中表面移至整张规则卡，详情与独立操作阻止冒泡；工作角色按钮进入真正的角色选择页。微信现场发现人员选择器关闭时标题为未定义、条件组件使用不支持的标签选择器，分别补空字符串及类选择器宿主。`authorization.spec.js` 覆盖整卡正文再次取消、详情不改变选择和两页角色导航，`authorizationMiniPage.test.js` 与 `authorizationPortalEntry.test.js` 验证实际原生页面方法、普通岗位委托受众及入口关闭。

本轮前端专项共29项通过，Chrome手机、平板、桌面授权专项最终54项通过（定位断言修正后针对失败项复跑，最后9项相关用例再次通过），三档视觉取值87项通过。独立语言复核后，撤销分配资格使用专用按钮；只查询角色直达3种编辑页均不展示表单、不请求配置候选。分配资格同时允许在委托范围内维护授权身份，因此首次引导判断服务端canManage，不额外要求治理能力。共享副本、语言来源、严格文案、作用域、39页注册与兼容、1049按钮及严格UI检查通过。文案质量非严格报告仍有559条全仓存量项，授权模块无命中；其中审核Behavior的1个历史缺键未由本轮修复。浏览器保存采用隔离固定应答；数据库、微信官方编译和实体手机/Pad验证分别记录，不以这些检查代替。

## 2026-11-13：消息时间重复日期且不可用入口提示常驻

消息事实调用详情格式器导致显示秒，同日范围重复完整日期；通知展示模型又把不可用入口说明直接当作卡片内容，演示数据没有详情地址时每张卡均出现异常说明。两端改用同一分钟时间规则及中文同日范围，跨日保留两端日期；列表和详情统一去秒，机器时间、数据库和证据字节保持不变。待核对标记逐端保留，不通过字符串截断丢失状态。

卡片保留业务概览但不常驻入口错误，真实点击不可用通知或待办才通过标准提示组件解释；该分支不切换角色、不导航、不标已读。批准稿见 `docs/copy/message-time-copy-20261113.md`。检查由 `minuteTimeDisplay.test.js` 覆盖分钟、时区、跨年、单端、待核对和输入往返，`message-overview.spec.js` 覆盖两端共用展示、正常卡片无提示及点击反馈零已读请求。微信现场、实体设备和发布事实另行记录，不以测试替代。

全局补漏发现人事日期资料和普通成员、评分明细导出没有经过共用显示入口，已按字段类型处理导出副本，保留可回导维护表及原始业务值。`hrDateValueContract.test.js`、`tableFileLargeExport.test.js`、`scoringResponsePrivacy.test.js` 核对非零秒、待审核值、真实 Excel/CSV 生成与回读、源时间不变。日程及场地两端范围统一复用时间工具；`calendar-time-presentation-test.js` 覆盖全天排他结束日、跨日和缺端，`venueActivityTime.test.js` 覆盖四时区、两真实页面、24:00 转次日、周期范围及待核对标记。普通日期时间输入仍使用独立机器格式，不把中文范围用于保存。

交叉复核补充：日程真实响应使用 `startAtReviewStatus/endAtReviewStatus`，不能只测虚构的 Time 字段；网页包装函数须同时支持原字符串状态和共享调用方的选项对象，不能覆盖显式时区。范围缺一端时保留可信端及其状态。`calendar.spec.js` 新增真实字段、单端及零时区列表/详情检查，`minuteTimeDisplay.test.js` 覆盖两端均空及单端非法，避免测试与实现共同假设错误字段。

## 2026-11-13：通知与待办重复描述同一时间和步骤

原展示同时生成日程开始说明与完整时间行，审批进展说明又重复下方步骤；类型标题与状态正文重复，评分发布仍附截止时间，无法打开的通知还引导查看详情。按独立设计与语言稿逐类处理14类通知、4类待办：标题保留业务名，说明承载动作/结果，步骤和时间只在详情行出现一次。当前步骤仅在与历史转交的编号、名称均相同时省略，不用当前信息补造历史；无可信事实显示对应未确认状态，不和不可用入口产生矛盾。

新增检查为 messageFactsView.test.js 的完整/单端/全天时间、相同步骤去重与不同名称保留，以及 message-overview.spec.js 的两端共用展示、14通知4待办、不可用详情、长值和三档卡片间距。小程序消息中心仅在说明非空时渲染，避免留下空行。独立稿见 docs/copy/message-concision-context-20261113.md 和 message-concision-copy-20261113.md；不修改通知发送、清除、权限及数据库。本轮实体手机与Pad未完成现场验证，原生与发布证据另行记录。

## 2026-11-13：日程提醒分类与权限配置编辑层级混乱

日程提醒保存为 system 类别，旧展示只按类别取标签，因而显示为其他。两端共享展示现在按明确的 calendar_reminder 类型识别为日程，兼容旧通知，不改写历史分类或把其他系统通知误归类。检查为 messageFactsView.test.js 和 message-overview.spec.js，分别覆盖历史类型、未知类型及门户/消息中心展示。

通讯录列表与长编辑表同时显示，条件组和全尺寸按钮全部展开；参会来源编辑也沿用全展开规则表单，详情名单无法收起。按独立设计和语言稿改为列表/编辑互斥、三分区摘要、单区单组编辑；参会来源明确添加人员或岗位范围，详情名单独立折叠。可选维度未限制时显示不限，失效引用不解释为不限。保存协议和权限判断不变。说明与批准稿在 docs/copy/schedule-directory-redesign-context-20261113.md 和 schedule-directory-redesign-copy-20261113.md。

针对性验证覆盖通讯录保存回读、复制及删除确认，参会来源选择/取消/回读，名单折叠、长名单末项及拒绝/失败重试；入口运行时检查拦截语料依赖错误导致的白屏。首次接入门户语料时嵌入式 require 未被 ESM 生成器转换，已改顶层依赖声明并通过真实浏览器入口检查；生成成功不等于运行成功。小操作保持语义控件高度，不以缩小触控区解决大按钮问题。微信现场及发布证据另行记录，实体手机与 Pad 未完成现场验证。

## 2026-11-13：公示性质选择卡缺少页面样式及 WXS 字符串构造器不兼容

原生公示实际界面中，岗位性质选项退化为一行文字和矩形细框。原因是选择卡尺寸、边框与圆角仅在 `.identity-relations` 下定义，公示页面未匹配该作用域。为公示区增加 `.publication-relations`，只对其 `.selection-options-grid` 内的性质卡复用既有受控令牌，不影响规则列表和其他页面。四处查看者、被查看者、指定人、被指定人选择表面共用此规则。`publicationStateContract.test.js` 增加实际宿主与样式作用域检查，严格 UI 审计通过；微信模拟器已确认查看和评优性质卡恢复两列圆角表面，身份候选分别只显示匹配项。

同轮原生 picker 渲染发现 `ReferenceError: String is not defined`：共享 `pickerIndex.wxs` 使用了 WXS 不提供的 `String()`。改为原生字符串拼接，`server/test/pickerIndexWxs.test.js` 在显式不存在 String 构造器的宿主中覆盖编号、名称、数字、空值和未匹配行为。冷编译公示后控制台显示 No errors，两个身份 picker 均可打开。手机、Pad 实体设备未完成现场验证，上传 TLS 失败与本地编译、渲染结果分开记录。

完整 CI 的场地失败另有三类过时前端夹具：旧人员定位未包含性质，新增范围测试未先选择性质，旧参数断言遗漏 natureIds。逐项修正 fixture 与预期，保留拒绝和保存回读断言；场地审批 12 项以及借用/参会人 27 项三档浏览器验证通过，不通过放松业务校验让旧测试通过。

## 2026-11-13：身份关联改造不能改变旧保存接口的缺失结果

新增模型把不存在及跨组织的身份编号抛为 `identity_unavailable`，路由统一映射为 `invalid_params`，改变了原有 `not_found` 响应。路由恢复该错误的原状态码，保留结构化错误编号。`auditTemplateSaveIntegration.test.js` 通过真实小程序方法预览、确认、保存、编辑和回读，并用旧请求检查不存在与跨组织编号均不写入且返回 `not_found`；不将收到请求当作保存成功。

## 2026-11-13：身份关联必须兼容历史排序规则及真实子表父链

旧库的身份字段采用 `utf8mb4_0900_ai_ci`，新增关系表采用 `utf8mb4_unicode_ci`，隐式比较会令回填与工作角色目录报错。首次关联迁移、关联资格及启用检查的对应比较明确指定统一排序规则，不改写历史字段内容。`unifiedIdentityMigration.test.js` 保留混合排序规则旧库，执行迁移后真实查询工作角色与会话；不得改造测试库为同一排序规则掩盖问题。

审核模板条件真实父键为 `template_step_id`，误用 `step_id` 会遗漏模板名称、组织父链及授权对象。解除预览按真实父键读取；复制草稿按来源与保存的性质快照纳入影响，评分活动名称须单独取得名称读取权限。`identityNatureIntegrationCases.js` 在隔离库覆盖模板父链、待处理轮次、无组织列子表、有权与无权明细、复制草稿及同名合并的修改权限；全量删除仍使用原全引用检查，不以解除预览替代。

## 2026-11-13：评分规则条款读取遗漏已保存的岗位性质

隔离数据库的真实 HTTP 保存回读发现：条款性质已经写入数据库，列表中间结构也已读取，但最终 `normalizeClause` 投影没有保留 `natureIds`，重新编辑会把已有限制显示为未设置。修复仅补齐该结构化字段，不改变旧条款的不限性质含义。

`auditTemplateSaveIntegration.test.js` 调用 `helpers/scoringRuleAuthorizationCases.js`，实际保存评分人和被评分人性质，回读两个集合，并验证旧请求省略字段后仍保留、非法性质拒绝、批量越权整单回滚。完整审核、评分与公示提交链重新通过；该结果不代替完整 CI、微信编译或生产发布。

## 2026-11-11：岗位性质按初始编号区别保护且删除后初始化可能补回

用户要求所有性质平等。取消服务端和两端按staff、liaison、other特殊禁删的分支，保留组织、权限、版本及岗位/规则/历史引用检查。组织新增初始化标记，只在第一次创建时种入初始选项；现有组织标记完成，删除后不补回。旧格式人员同步在组织字典锁内核验性质，新建缺失默认项时拒绝，已有岗位保持原性质，不能产生悬空岗位。

authorizationIntegration真实隔离数据库覆盖初始三项无引用删除、删一项与删空后重复初始化、重复新迁移、初始化事务回滚和重试；网页专项使用真实删除确认及回读列表，旧服务端限制只显示通用失败，不伪称存在引用。2026-11-10记录中的系统保留项限制由本条取代。

## 2026-11-10：组件委托生命周期与语言时间标签被静态检查误判

岗位性质旧页已把所有请求交给共享编辑器，原审计仍要求页面本身撤销请求。审计改为核对真实组件注册、模板使用及页面不得新增请求，并检查组件隐藏、显示、卸载、请求失效和三类角色事件的订阅与清理；六种缺失反例必须报错，不能把该页列为豁免。时间审计把身份卡语言标签`copy.checkedAt`当成原始时间，而真正值已为`checkedAtText`；现在只识别实际本地语言模块导入并放入data的绑定，同名业务对象仍报错。对应检查为`org-lifecycle-audit.js --strict --self-test`与`utcTimeSystem.test.js`，不修改产品显示与时间换算。

## 2026-11-10：岗位性质缺少描述且保留项删除入口被隐藏

原字段模型只保存名称，前端硬编码隐藏三种保留编号的删除入口，用户无法理解权限和删除限制。新增组织字典描述列及可重复执行迁移，两端可编辑和查看描述，后端返回删除限制代码；有删除权限的保留项在卡片就近说明不能删除，点击不发删除请求。引用检查保持原有事务和历史保护。旧客户端省略描述保留已有值，旧复制载荷不添加字段参与摘要校验，防止历史分享失效。

防复发由authorizationIntegration真实HTTP保存回读、缺省保留、清空和2000码点边界，assignmentNatureDescriptionCopy的5项载荷校验，organizationVenuePurposesIntegration的新描述复制及旧摘要分享接收链共同覆盖；两份浏览器专项共18项检查描述重开与删除限制入口。完整CI和原生发布结果另行登记。

## 2026-11-10：岗位性质页签跳出人事管理且误用权限文案

岗位性质仅提供前往单独页面的按钮，与其他字典在当前页编辑不一致，并复用了“撤销授权”等错误语料。两端抽共享岗位性质编辑器，管理页签直接嵌入，旧深链和复制入口仍可用；新独立语料经语言 Agent 审批。写入遵循行级能力和版本，成功后回读失败禁止重复写入；隐藏、角色变化、卸载清理私有状态并阻断迟到响应。入口与生命周期专项、组织复制保存回读浏览器专项及UI/分包审计负责回归，原生与实体设备结果单独记录。

原生复核发现目录中的次按钮继承宿主伸展样式，编辑按钮撑满卡片。组件现自行定义操作行横向布局与共享间距，并明确紧凑按钮不伸展、自然宽高；不能仅凭浏览器效果或按钮居中审计认定原生尺寸正确。严格UI与按钮检查通过后仍需原生实际矩形和点击复核。

## 2026-11-10：核验状态不突出、岗位维度混排与公共页时钟缺失

核验结果和成员状态使用小字，岗位仅一条组合文字，公共页只有固定核验时间。两端增强结果层级，将服务端可信部门、身份类别和职能组分别卡片展示；旧响应继续保留完整岗位，不拆字符串猜测。公共结果页复用本地秒时钟，离页清理且不轮询接口，固定核验时间独立保留。identity-card 浏览器专项覆盖四卡、无岗位、旧响应、时钟推进及请求计数；identityCardPage VM验证公共时钟和隐藏后迟到响应。实体设备未完成现场验证。

## 2026-11-10：身份核验摘要与资料未分卡、状态标签过多

后续用户确认单一连续表面仍不易区分结果与任职资料。publicView 拆为摘要、资料两张独立玻璃卡，间距使用 card-gap；核验结论和成员状态改普通文字，保留查看者 Hero。加载、失败以及无效响应夹带旧 card 时只显示反馈卡。身份卡浏览器专项新增真实两卡间距、渐变表面、无 chip 和长字段无溢出检查，保留原二维码识别及本人页面回归。

## 2026-11-10：扫码核验页缺少查看者工作角色卡

将核验对象与查看者分离时误隐藏了共享Hero。两端恢复当前查看者的共享Hero，管理身份深色、普通岗位蓝色，核验对象仍只进入下方结果卡；匿名访问仅显示品牌与页名。浏览器专项覆盖查看者与被核验者姓名不同、管理主题、匿名不出现工作角色控件，以及两张卡片间距。小程序直接复用Hero的会话读取，不把核验返回资料传入Hero。

## 2026-11-10：身份核验结果使用孤立的深色证件头和嵌套字段卡

扫码结果沿用私有深色头部、强调时间和输入框式字段，偏离项目浅色详情规范。两端 publicView 改为浅色详情表面、姓名优先、状态气泡、普通资料行和次级核验时间；本人身份卡保持原样。使用 identity-card 浏览器专项、兼容性及严格 UI 检查，现场分别检查有效、无岗位和失效状态。实体手机与 Pad 未完成现场验证。

## 2026-12-26 消息中心长岗位压住列表，切换页签后仍显示上一页的加载状态

消息中心把卡片固定在首屏剩余空间。空列表留白过多，长岗位或部分组织加载失败时列表可能缩到零高度。原检查覆盖了门户预览，遗漏了小程序消息中心的独立卡面与分页。列表改为随页面滚动，已读、未读与待办使用相同卡面，保留未读点。页签数字使用浅底深字，平板删除图标随同排图标调整。

运行 `node scripts/message-performance-test.js`，检查页面滚动到底部、待办未返回时继续翻通知、切换页签、离开再返回、保留已加载页和同一通知重复回执。运行 `node server/test/messageBulkActionFrontend.test.js` 核对导航成功后已读和部分失败。现场还需覆盖长岗位、空列表、部分组织加载失败、末条时间和删除入口，浏览器投影不能代替微信和实体手机、Pad 竖横屏验证。

## 2026-11-10：已读通知卡面淡化造成交替样式

用户要求待办和通知全部采用一致卡面。此前只统一待办与未读通知，已读通知仍使用旧底色和整卡透明度，混合列表出现两种样式。两端现将已读通知纳入同一卡面规则，取消整卡淡化，保留未读点及读取行为；主页两组预览间距统一为8px。message-overview.spec.js 使用未读、已读、未读混合数据，逐卡比较背景、边框、圆角、内边距和透明度，并断言8px间距与末项可滚动。实体手机及Pad未完成现场验证。

## 2026-11-10：门户待办与通知的条目间距及卡面不一致

待办直接放在原生 scroll-view 内，通知另有滑动行容器；两者使用不同相邻选择器，待办又依赖原生滚动宿主的直接子关系，卡面边框与背景也单独覆盖。现两类条目使用相同的 portal-message-row 布局行，统一由相邻行控制通知原有间距，不给布局行绑定点击或动画；待办卡面与未读通知共用规则，已读淡化、未读点及横滑删除仍仅属于通知。Pad 通知滑动外框与内部卡片保持相同圆角。

网页共用消息行同步卡面，并禁止预览纵向 Flex 压缩自然内容高度。检查使用 message-overview.spec.js 多条待办与通知的实际矩形、卡面及末项滚动，原生以主项目参数演示核对；必须保留手机、Pad 竖屏及横屏未完成实体设备验证的说明。禁止仅凭静态选择器存在就声明原生间距已现场通过。

## 2026-11-10：通知概览丢失真实业务名，事件步骤与当前步骤混淆

通知语言独立后，前端曾把全部通知降为类型标题和打开详情说明，未消费已授权业务事实；原生门户还把描述强制单行截断。现由独立前端、语言、实施三方按4类待办和14类通知逐项重建：业务名称优先，事件结果完整表达，历史已通过与转交步骤和当前进展分别展示，缺失事实不从旧标题正文猜测；不可打开只提示操作不可用，不覆盖概览。原生门户及网页消息行按局部规则自然换行。

时间由系统格式器处理，并透传字段级待核对标记；全天结束日期只接实际包含末日，不将排他结束日展示为多一天。`messageFactsView.test.js` 覆盖14类型、事件/当前分离、历史缺字段、未授权打开、成员姓名独立来源、零项评分、时间缺一端、全天及待核对标记；`messageBulkActionFrontend.test.js` 保留删除和已读一致性验证；`message-overview.spec.js` 由独立前端Agent检查两端对应网页长标题及概览。后端授权事实投影、完整本机CI与生产发布分别由主流程记录，实体设备未完成现场验证。

## 2026-11-10：完整语料检查中的旧依赖夹具与时区假设

完整检查发现部分执行夹具没有载入新增的前端结果码解释器、结构化消息字段及移动后的共享模块；另有夹具继续要求展示后端原话。逐处补齐实际依赖、业务事实和已审语料断言，保留保存回读、权限拒绝、迟到响应隔离及不重复提交检查，不以返回空对象掩盖依赖缺失。

自然人合并兼容集成测试把数据库固定 UTC 时间按本机时区解释，导致版本比较失败；测试参数改为明确 UTC，生产版本校验保持不变。`personMergeCompatibilityIntegration.test.js` 在隔离 MySQL 完成合并与回读通过。场地空审批流程检查改为同时核对空列表条件与当前已审提示，不再固定旧句子。最终完整 CI 与生产发布另行记录，局部复验不代表发布完成。

## 2026-11-10：短页签缺独立标题、签署帮助遗漏共享弹窗细节与读取错误误称提交未确认

场地管理和规则弹窗把完整正文标题直接用于等宽导航，窄屏文字越界。两端改用语言审核通过的独立短页签，内容区保留完整标题；`venue-rules.spec.js` 保留310px文字几何检查，四规则页签48项三档验证通过。主导航借用事由短标签另由 `venue-admin-tabs.spec.js` 检查，未以缩小字体或放宽断言规避。

签署帮助弹窗遗漏自然滚动正文标记、背景滚动锁和点击隔离，账号批量结果展开标题缺点击反馈。按共享标题、正文、底栏三段补齐，保留签署画布布局；`ui-audit.js`、`dialog-keyboard-audit.js`、`ui-control-completeness-test.js`、`button-alignment-test.js` 检查，未完成实体手机与Pad现场验证。授权影响预览时间通过既有 `formatDetailTime` 格式化，不直接显示原始时间串，`time-system-audit.js` 通过。

评分对象及表单读取未登记只读，未知读取错误被显示为写入结果未确认。逐路由及授权包装核实无业务写入后登记两接口；`responseFeedback.test.js` 与 `scoring-reliability.spec.js` 保留读取失败、真实重试、草稿保留和提交回读验证。

## 2026-11-03：完整文案回归暴露检查器误报与浏览器夹具序列化失败

完整本机检查首轮不能通过：组织检查将 `openIdentitySettings` 方法名中的 OpenID 子串判作可见内部编号；按标识边界修正，并新增方法名不误报、真实 OpenID 标签与内部编号仍拦截的正反例，不豁免页面。`org-lifecycle-audit.js --strict --self-test` 纳入检查清单。

原生窗口的浏览器几何夹具将整份语料对象传入页面，新增完整句格式函数后无法序列化。夹具只传实际使用的六个字符串，保留正文、末控件、底栏与键盘全部几何断言；84项复跑通过。这是浏览器夹具验证，不是微信实体设备验证。场地重试按钮原来误用网页私有类，改用原生共享次按钮及点击反馈；最终原生编译与完整CI另行记录。

## 2026-11-03：语言资源移动后共享工作台保留旧引用，以及资料项错误靠句子定位

语言资源从分包提升到主包后，资源生成器跳过了共享工作台源文件，源文件仍引用已经移除的分包副本。生成器现同步改写共享工作台源文件的引用；`miniprogramPackageResources.test.js` 验证资源提升、源文件引用及再次同步不变，兼容审计检查所有生产引用。

人事模板保存原来按错误消息是否包含资料项名称定位问题，重写提示会破坏定位。服务端保留旧版消息兼容，同时返回原因码、提交数组中的资料项序号和约束参数；两端依据这些事实引用共享语言库，不解析句子。`hrTemplateValidationFacts.test.js`、`hrTemplateValidationView.test.js` 及 `hr-template-save-continuation-test.js` 验证定位和前端提交路径；最终完整检查与部署另行登记。

浏览器回归发现评分活动重名、已有评分历史的删除拒绝被误归为未知提交结果。新增两个专用结果码，并映射删除前记录变化的既有状态，不能把所有 conflict 或 duplicate 统一解释成同一种原因。`responseFeedback.test.js` 验证明确拒绝使用具体本地说明、未知冲突仍不猜结果、后端自由文本不显示；只读目录按实际路由逐项登记。

## 2026-11-03：前端语料缺失引用与旧系统说明绕过响应信封

旧权限目录直接显示服务端权限名称、账号状态，首次读取失败还会显示空目录；场地记录的创建方式、缺失姓名和历史事件提示藏在嵌套字段内，只转换顶层消息无法阻止直显。两端旧权限目录使用共享语料映射并区分加载失败与成功为空，失败时提供重试并禁止打开旧记录；场地六类读取响应使用结构化展示事实，保留用户填写标题、意见和真实姓名，缺姓名不叠加岗位缺失提示，管理员处理不误报岗位缺失。

检查包括 `legacyPermissionView.test.js`、`venueFactsView.test.js`、`calendar-permission-editor-state-test.js`，网页旧权限 12 项及场地管理/审批 27 项浏览器用例。上述结果不代替实体手机与 Pad 现场验证，也不代表最终 CI 或部署完成。

旧文案质量检查把句末句号误判为碎片、按裸 hash 混淆不同模块语料，并漏掉网页 Vue 引用与 common 等合法引用。现按共享源和资源路径识别引用，完整句标点正常通过，无法静态确认的动态引用单独列出人工核对，不伪装成已验证。`scripts/copy-quality-audit-test.js` 的 13 项测试覆盖完整句、残缺片段、同 hash 不同模块、合法与失效引用及网页独有调用；不以规则修正替代语言 Agent 逐条审稿。

## 2026-11-03：待审批列表读取失败被显示为已处理完

场地管理共享待审批组件与场地主页各有一个活跃列表。此前读取失败只弹短提示，空数组仍触发“暂无待审批事项”；已有数据刷新失败时还可继续用旧记录打开审批。两处分别维护读取成功与失败状态，失败保留已加载内容、显示重试并阻止审批，只有成功读取为空才显示空列表；角色切换清除旧内容，迟到异常不覆盖新角色。

`server/test/venueApprovalEndpointRouting.test.js` 对两个入口分别执行失败保留、失败禁止提交、重试成功为空的完整方法链，同时保留历史非流程与逐步骤审批分流验证。WXML 空状态须同时判断已读成功和没有读取失败。实体手机与 Pad 本轮尚未完成现场验证。

## 2026-11-03：前端透传后端消息，语言引用按相同文字错误串用

界面曾直接读取响应 message、嵌套问题 error 和捕获异常 message；通用服务端提示无法保证说明具体操作，网络中断也可能把实际已写入的提交误报为失败。新前端只根据已审核的结果码映射与事实参数生成系统提示，未知写入结果不提示再次提交。新请求使用 codes-v1 响应信封，不返回 message；旧客户端继续受原消息保护处理。姓名、标题、用户意见等业务数据不递归删除。嵌套导入和迁移问题须分别提供原因码、人员、字段及受约束参数，不能以信封处理代替逐模块接入。

语言对齐器按相同文本匹配曾将扫一扫复制动作绑到配置预览、评分活动绑到权限字段。改为保存明确来源文件和键，源键消失直接报错，不自动寻找同字文案。父目录语言依赖未转为 ESM 还会导致构建成功、网页运行失败；生成器现支持静态父目录引用并保留已有扩展名。

检查：scripts/locale-reference-test.js、scripts/locale-align-runtime-test.js、server/test/responseFeedback.test.js 纳入完整本机检查。后者覆盖恶意后端消息不显示、读写未知结果区别、业务数据保留、限流参数校验、旧客户端兼容及父目录语言转换。此条登记开发中的修复，不能代表全系统接入、现场检查、完整 CI 或部署已经完成；逐模块覆盖见 docs/copy/editorial-coverage-20261103.md 与 implementation-progress-20261103.md。

## 2026-11-02：权限管理日常配置与高级条件混排

全部能力、动态人群、字段和期限同时展示，让简单人员授权也必须理解完整规则模型。两端默认改为人员与岗位、授权身份、数据范围三个部分，权限方案以独立于人事身份类别的“授权身份”呈现。人员列表按可靠岗位或管理身份编号分组；动态规则仍在全部授权规则中，禁止按同名人员合并。

简化不得清空既有限制：禁止、停用、日期、字段、记录范围和动态授权对象自动进入高级设置；不能完整表达时禁止切回简化。多人共用授权明确提示影响范围，删除仍有影响预览。检查为 `authorizationSimplification.test.js`、`authorizationMiniPage.test.js`、`authorizationIntegration.test.js` 和网页 `authorization.spec.js`，验证边界见 `docs/authorization-simplification-validation-20261102.md`。

### 2026-11-02：新授权启用后不得回退到无法解释限制的旧版本

只在数据库设置enforced、仍沿用原任意旧release回退，会令禁止与字段范围被旧程序忽略。新增授权协议标记和发布检查：当前运行版本的入口检查目标Git树；新版本准备后检查实际release文件；任何链接切换或数据库恢复前检查回退版本；启用协调器核对两个API、通知worker和备份进程的真实/proc工作目录。正常发布与启用共用deploy.lock，两次不同兼容SHA核对后才切换。旧规则对照与场地事由存储切换在数据库事务中完成，失败整单回滚。

兼容版本和回退版本的两个SHA登记在authorization_runtime_transition；release清理保留这两个目录，读取保护记录失败则跳过清理。`server/test/authorizationDeployment.test.js`的3组检查使用临时Git仓库验证旧协议/缺解释器拒绝、兼容版本接受、进程状态/目录核对及部署调用顺序；`authorizationLegacyMigrationIntegration.test.js`验证实际MySQL切换、失败回滚与新组织继承。3个shell脚本通过bash -n，原deploymentAutomation检查保留。尚未执行生产切换或完整CI，线上进程核对不能以这3组测试代替。

### 2026-11-02：配置授权不能依赖完整业务目录权限

进一步逐项核对旧入口，仍活跃的`createAdminVenueBooking`遗漏新授权，切换后免审新增被全部拒绝。新增显式`venue.bookings.createApproved`，旧`venue.bookings`迁移保留原能力；普通借用新增资格不能免审。写事务重查当前账号、角色、授权，普通获授岗位保存真实人员和岗位资料。另两种借用创建每次随机编号与严格重复请求检查不兼容；改为按组织、角色、请求编号及实际业务内容生成稳定编号，原参数重试回读相同记录，异内容返回409且不新增。真实`venueConfigurationAuthorizationIntegration.test.js`及`authorizationIntegration.test.js`覆盖上述保存/回读/撤权/重复及异内容拒绝。26个剩余未接入旧入口均明确退役，不恢复写入。

场地审批/规则授权角色原来仍从完整场地资源列表选择场地，评分规则及公示编辑依赖人事字典目录，导致仅拥有配置权时无候选。场地返回独立最小`configurationVenues`，按配置记录及组织授权判定，仅含id/name；不扩大原资源读取。共享配置写入仍检查全局场地配置权。评分配置响应附带已获授权编辑所需的部门/身份最小候选，公示候选不返回自然人内部关联与学号。无配置权限返回空候选。`venueConfigurationAuthorizationIntegration.test.js`和`auditTemplateSaveIntegration.test.js`用真实HTTP/MySQL验证记录范围、跨组织、禁止优先、无权候选为空及合法保存回读；后者还验证两个真实评分岗位部分禁止、全部禁止、撤销禁止、评分完成后的待办与计数一致。微信现场及最终发布随整轮完成。

### 2026-11-02：账号治理必须验证真实持久化及当前组织边界

统一授权接入时发现旧认证申请列表按自然人具有当前组织成员关系筛选，同一人在两个组织任职时会返回另一个组织提出的申请；新模式在查询中额外限定申请组织，写入也检查申请组织与当前角色一致，超级管理员不能通过省略组织参数跨组织读取。认证码批量撤销在同一事务验证每一条，后续项越界时已处理项回滚。人事身份更正、合并、账号解绑和认证设置写入均在事务内复核当前授权，不借用其他角色。

真实口令撤销发现原SQL写入不存在的`account_recovery_credentials.revoked_at`，此前方法或模拟响应测试没有识别。修复使用既有status、updated_at，并保留原操作审计，不虚构数据库列。`server/test/helpers/accountGovernanceAuthorizationCases.js`通过真实HTTP和隔离MySQL验证当前组织目录、跨组织拒绝、认证码保存与整单回滚、认证设置保存回读、撤权拒绝，以及超级管理员设置口令、读取、冻结/解冻、撤销和重新读取；由`authorizationIntegration.test.js`执行。`globalAccountGovernance.test.js`、`adminPassphraseAccountInitialization.test.js`、`adminSecurityNoAccount.test.js`继续验证原入口。完整CI、实际微信页面和生产切换仍随整轮完成，不以这些结果声称已经发布。

### 2026-11-02：人事授权只接入口会泄露字段，资料维护会覆盖未获授内容

旧人事目录以管理身份一次返回全部岗位、学号和补充资料，表单保存又先删除全部生效值；直接开放普通岗位或只检查入口会泄露未授权字段，并清空没有展示的资料。新`hrAuthorization`在SQL筛选同一个真实岗位，按人员逐字段返回；普通岗位始终不返回学号及敏感补充列。新模式保存只更新提交且获准的字段，审核要求拥有全部待审字段，事务中再次检查授权及模板字典。目录、详情、导出、待办和岗位面板采用同一范围，治理资料与全局删除独立检查。

`authorizationIntegration.test.js`中的`hrAuthorizationCases`使用真实HTTP与隔离MySQL，覆盖字段隐藏、另一岗位隐藏、局部保存不覆盖邮箱、非法后续字段整单不写、审核保存回读、待办撤权、导入新增、导出、成员新增/离任/重新加入、组织成员删除与超管自然人删除、资料更正与合并、模板新增/编辑/复制/删除及选用回读。跨组织个人资料的未审批预览不披露来源值；来源角色批准时事务重查目标请求人授权，撤权保持待审且不写资料，重复批准拒绝。此验证不等于两端实际界面、实体设备、全量CI或生产发布；这些由整轮交付另行核实。

### 2026-11-02：原生普通岗位管理页签必须复用完整业务及正确包边界

普通人事、审核、评分入口在workspace分包，管理实现位于scoring；直接引用会产生跨分包组件失败，复制业务会产生两套维护源。现抽取正式Behavior/Component及共享Content/Styles，Page直接注册并转发生命周期，按明确白名单生成分包依赖。模板与样式引用逐字符定位，不批量重写业务标签。WXML include不继承WXS声明，所以两个宿主分别声明gradeBandWxs/pk；拖动节点查询使用.in(this)，不能继续查询页面而漏掉组件内部节点。页面隐藏撤销管理内容及迟到响应，组件弹窗将滚动锁与键盘高度交给宿主page-meta。

防复发：`authorizationWorkbenchMini.test.js`、`miniprogramStaticAssets.test.js`共6项验证三个原页面入口、撤权、迟到响应、触底、组件生命周期和静态引用；39页真实依赖注册、包边界、模板复杂度及严格UI检查已通过。旧admin检查改为读取可达的共享内容或实际Behavior，不删除原断言。源码包体低于2MiB，官方微信编译以及手机、Pad现场验证仍未完成，不能以静态数据替代。

### 2026-11-02：评分范围裁剪不能改变最终分或伪造未完成任务

细粒度结果权限按评分记录授权。直接过滤计算输入会改变最终分，复用成绩范围计算任务会把已完成任务变成未完成；全局计算诊断也会泄露无权记录的数量。结果现在仍使用完整计算，仅在拥有目标全部记录时返回最终分；任务用独立岗位能力，诊断仅统计获准记录，响应前重查会话、授权版本和记录版本。普通评分及评优继续核验原业务资格，统一禁止在写事务内生效；已有评分更新补上 await，让事务拒绝进入路由错误处理。

防复发：`server/test/helpers/scoringResultAuthorizationCases.js` 由 `auditTemplateSaveIntegration.test.js` 调用，实际HTTP及隔离MySQL验证评分80分保存回读、单条记录权限、隐藏记录不组成最终分、任务与答案分离、Excel隐私、禁止零写入及响应前撤权。公示和评优读取/保存的禁止与恢复在同一集成文件验证。历史快照、组织缓存、查询列、聚合策略等15个专项文件通过；实体设备与最终完整CI由整轮交付继续验证。

### 2026-11-02：组织初始化资料误阻止空组织删除，系统设置缺少逐字段复核（开发中）

组织创建开始初始化3项岗位性质后，原组织删除把默认性质、授权版本和缓存版本均算作业务资料，导致空组织无法删除。删除检查现仅排除未修改的3项默认性质及内部版本；任何新增或改名性质、规则、变更历史和业务引用仍阻止删除。允许删除时在同一事务清除初始化资料，不影响其他组织。`organizationManagementIntegration.test.js` 使用新增授权迁移结构，验证创建、编辑、保存回读、默认组织保护、业务引用阻断、初始化资料清理和自定义性质阻断。

系统设置新增事务内的当前会话与逐字段授权检查，时区与默认组织整单成功或失败；默认组织仍限定超级管理员，不能通过普通管理授权扩大。`authorizationIntegration.test.js` 使用真实HTTP参数验证保存后接口及数据库回读、无效组织整单回滚、只读时区不返回默认组织、修改越权及撤权后拒绝。动态人事资料的3项独立检查覆盖完整64位字段编号、委托字段范围及普通岗位受保护学号拒绝。完整CI、微信现场、权限切换及生产部署仍待完成，不能据此提前启用生产新权限。

### 2026-11-02：细分动作后页面仍沿用旧入口与请求（开发中）

网页成员资料面板曾固定读取账号治理目录，只有成员资料权限也会触发无权请求。现按成员资料读取权调用 `listHrProfileAdminData`；仅账号治理读取权才调用治理目录，不扩大后端权限。`authorization-business-entry.spec.js` 覆盖这一入口，以及普通岗位在人事、审核原页面切换管理页签、单一Hero、只读不显示删除；三档浏览器共9项通过。加上通讯录原有回归，本次共21项通过，使用模拟接口，不等于生产后端接入已完成。

小程序评分规则曾用一个旧维护键控制新增和修改。现分别控制新增、修改、批量修改、生成、删除，并在事件方法中再次检查；删除确认期间页面离开或权限失效，不再发送请求。`authorizationScoringRuleMini.test.js` 的3项真实Behavior方法检查通过；39页注册及1589控件静态检查通过，尚未完成本轮微信实际点击和实体设备验证。

共享管理入口登记补齐场地资源、借用、待审批和事由，审批资格不等于流程配置权，普通借用查看不等于管理查看。`authorizationAccessView.test.js` 与运行时及评分方法合计12项通过。所有入口仍须由业务接口重新核验记录和字段；这些局部检查不能作为全系统切换或生产发布依据。

### 2026-11-02：业务入口与管理授权不能混为一谈（开发中）

当前角色能力接口曾只返回一种能力列表，包含“按本人借用关系读取”等普通业务入口。新增grantedCapabilities只包含明确授权或超级管理员保留能力，两端共享响应绑定检查组织、岗位和角色，迟到响应不得用于新角色。网页评分活动区分新建、修改和删除；字典管理另按授权记录查询、裁剪字段并返回逐条修改/删除标志，不拿完整候选目录冒充管理读取结果。隐藏网页管理页面时清除权限、目录与编辑状态，恢复后重新读取。

专项验证：authorizationIntegration.test.js真实HTTP/MySQL覆盖新入口能力、指定字典记录、只读名称、修改字段禁止、跨组织参数无效与撤权；authorizationAccessView.test.js覆盖两端共用绑定与动作隔离；admin-activity.spec.js的15项Chrome检查覆盖三种视口的新建保存回读、旧模式回归与跨角色拒绝。其余页面仍在接入，未完成完整CI、实体手机/Pad现场验证或生产部署，不得据此切换生产。

### 2026-11-02：身份卡旧码核验遗漏当前授权（开发中）

身份卡原来只检查账号和岗位是否有效，没有应用统一授权的明确禁止。本人读取与成码分别检查read/create，成图完成后在写事务再次检查；公开核验从有效码解析持有人工作角色，检查read/verify，不接受扫码人指定的人员或岗位，也不要求扫码人登录。create禁止只阻止新成码，不撤销仍可核验的旧码；read或verify禁止后旧码不再公开身份资料。

`helpers/identityCardAuthorizationCases.js`通过真实HTTP与隔离MySQL核对生成后回读、匿名核验白名单、三类禁止、解除恢复，以及成图期间撤权后零新增。原`identityCardIntegration.test.js`继续验证原二维码解码、冻结、离任、过期及错误不写。场地流程选项另外补充场地读取限制，不能从隐藏场地读取流程名称，解除后恢复。26项授权计算和旧权限映射通过；这些结果不代表完整CI、微信现场或生产部署完成。

#### 2026-11-23：身份卡公开核验遗漏组织基础能力限制与委托状态

公开端解析出持有人工作角色后，仍直接将核验作为默认授予，并且未读取统一授权的委托来源。现在按持有人组织的实际授权模式读取基础能力、有效规则及委托状态。身份卡设置采用组织行，未设置的组织沿用原来可成码、可核验的行为。关闭成码允许已签发的未过期码继续核验。关闭公开核验期间停止新成码，也停止已有码核验。

`server/test/identityCardIntegration.test.js` 在独立 MySQL 上重复迁移两次，通过真实 HTTP 验证设置保存回读、读写资格分离、旧版本拒绝和跨组织参数隔离，并验证默认核验权限停用、独立业务授权恢复、委托失效后二次拒绝。`server/test/authorizationIntegration.test.js` 验证既有授权链路和匿名核验回归。两项为本地专项检查，未验证生产。

### 2026-11-01：岗位维护需要同时检查修改前后范围（开发中）

旧岗位维护仅由管理员粗权限允许，不能表达普通岗位获授某部门岗位维护、或只可修改某一字段。新增成员岗位能力，保存与移除在原事务中取得当前角色授权，再对锁定的成员和岗位判断。修改同时核对旧岗位和新岗位，不能把范围内岗位改到授权之外；字段限制按真实变化判断。保留字典组织校验、重复岗位拒绝、停用而非改写历史和会话失效行为，不开放账号治理或学号读取。

`helpers/assignmentAuthorizationCases.js`使用真实HTTP、中间件与隔离MySQL验证无授权拒绝、普通岗位获授后新增/编辑/移除及回读、跨组织拒绝、调出授权部门零写入、字段不足拒绝和撤权后不能移除。旧身份迁移集成和15项人事/权限检查通过。旧测试仍假设岗位性质固定枚举而触发连接真实数据库的失败，已改为验证组织字典缺失拒绝和自定义性质有效；删除已无生产调用的固定枚举工具，原3个选项只保留为字典初始值。人事目录、补充资料、导入和其他业务接入仍在实施；此项不能代替两端现场、完整CI或发布验收。

### 2026-11-01：场地审批限制必须同时作用于执行和待办（开发中）

场地审批执行与流程维护分别登记能力。4个有效通过/驳回入口在业务事务内读取当前角色授权；读取或处理被明确禁止时，不能用原岗位资格绕过。原流程条件、岗位和时段冲突检查仍必需，管理读取不能代批。跨组织待办逐个核验同一账号的权威工作角色，再计算原审批资格；门户列表与计数共用相同限制，管理列表的可处理标志同时受约束。退役管理员直通入口继续拒绝，不恢复代批。

`helpers/venueApprovalAuthorizationCases.js`通过真实HTTP、中间件和MySQL验证：2条待办在禁止后隐藏，4个处理入口零写入；撤销禁止后真实通过/驳回，回读状态、岗位与意见；再次禁止后重复请求拒绝。首次用例的两个借用时段重叠，被原冲突检查拒绝，分开夹具时段后通过，没有放宽产品检查。原日程数据库回归及28项权限/迁移/消息检查通过。其他场地入口、全量业务接入、完整CI与生产发布仍未完成。

事由列表另接入记录及字段读取限制；文字不可读时不返回空白快捷项。`authorizationIntegration.test.js`验证记录禁止、文字禁止、解除后回读；`organizationVenuePurposesIntegration.test.js`保留组织存储切换和旧进程兼容检查。不得据此提前激活生产新权限。

续查发现不能把普通岗位已有审批资格同样隐含授予任意管理身份：原管理员审批入口还要求旧 `venue.approvals` 权限。现迁移到 `venue.bookings.approve`，管理员必须明确获授；流程维护不再混入记录审批动作。审批历史另检查历史读取能力。真实HTTP用例核对无授权管理员不能看到管理员流程待办、不能执行，明确授权后出现；同账号普通岗位的合法待办仍可聚合展示，但不能用管理身份处理。26项权限计算及旧入口映射检查通过。

本人借用列表、创建、取消和提前结束接入统一授权。取消与结束在事务锁定后重新检查归属、状态和时间，避免等待期间业务状态变化后仍按旧判断写入。两端按钮读取服务端操作标志。隔离HTTP/MySQL完成创建回读、禁止创建零记录、禁止取消/结束零变更、解除后成功保存；日程联动集成通过。测试曾分别因错误的管理会话类型、把跨岗位聚合待办误当成当前管理权限、比较秒级时间与毫秒保存值失败，已修正测试事实，未削弱产品校验。真实微信、实体设备、完整CI及生产发布仍未完成。

### 2026-11-01：通知列表、批量操作和提醒不能遗漏统一授权（开发中）

上一项场地续查：日程不能用占用详情绕过记录读取禁止，也不能因隐藏记录就把时段显示为空闲。公共场地列表应用场地读取和字段限制；日程单独检查日程读取，记录不可读时只返回占用时段，不返回申请标题、申请人和审批内容。当前角色不能借用同一自然人在其他组织的岗位读取详情。指定后续审批人的候选读取同时检查该记录审批权，首步候选检查创建权。新增实际HTTP用例验证同一记录从详情变为仅占用、时间保持、整张日程禁止、场地禁止及恢复。网页3个场景在3档视口共9项通过，小程序真实装饰函数检查与39页兼容审计通过；不是实体设备验收。

原通知只核对收件人，批量操作固定返回未读0；日程提醒又按自然人复用结果，可能忽略当前岗位的明确禁止。现通知读取/删除分别登记，保留原收件人与自然人永久隐藏规则。列表、计数及已读按同一SQL权限范围；删除事务核对删除范围，批量后回读未读数。申请读取禁止同步隐藏对应通知；日程提醒采用当前角色的日程和场地名单判断，规则时间边界参与缓存过期。

`authorizationIntegration.test.js`新增真实MySQL用例：禁止通知不占首条分页、计数一致、单条与批量不改禁止记录、撤销禁止恢复未读、实际删除回读、无会话拒绝，以及日程禁止隐藏提醒。`notificationDismissalIntegration.test.js`保留真实HTTP跨身份删除和乱序投递回归；首次因测试库未加载新授权及事由缓存触发器失败，补齐真实迁移后通过，没有降低缓存结构检查。日程集成及7个消息专项文件通过。其他领域通知、两端入口、完整CI和生产切换仍未完成。

### 2026-11-01：日程、场地参会名单及手机日历订阅必须同步执行禁止规则（开发中）

个人日程的既有拥有关系和日程安排规则仍独立核验，新增统一读取、创建、修改与取消限制；私有日程不能因管理授权被其他人读取。借用和周期活动参会名单分别登记读取与修改能力，保留创建组织、来源状态和原参与关系。名单的明确禁止同步作用于场地名单入口、日程详情和手机日历输出，不能换入口绕过。订阅凭据仅解析只读工作角色，不能用来执行业务写入。管理入口提示与实际记录操作判断分开，不把“存在某条记录授权”扩大成全部日程管理权。

`authorizationIntegration.test.js`的实际HTTP/MySQL用例完成个人日程创建、修改、取消及回读、禁止零写入、订阅成品检查、借用名单保存回读及禁止、周期名单指定记录授权及撤权。原`calendarIntegration.test.js`保持通过；26项权限计算与旧映射检查通过。尚未完成普通岗位管理入口的完整现场、提醒通知读取过滤、全部领域迁移与完整CI；本记录不代表整套改造或生产已切换。

### 2026-11-01：申请关系不能覆盖创建、修改和撤回的明确禁止（开发中）

模板创建、自由流程创建、编辑、重提和撤回5个写入口在原事务内叠加当前角色授权；原发起条件、提交岗位、附件和轮次检查继续保留。详情返回独立修改与撤回标志，小程序操作方法和两端已有按钮同时使用标志，旧响应缺少标志时保留兼容行为。

`auditTemplateSaveIntegration.test.js`通过真实HTTP/MySQL验证禁止零写入、撤销禁止后保存及重新打开、重提原件字节不变。`auditSubmissionActionPage.test.js`执行真实小程序页面方法验证拒绝零请求、允许编辑重提、撤回确认取消与成功返回；`audit.spec.js`三档39项通过。首轮新增禁止撤回用例3次失败来自测试响应构造遗漏权限字段，修正夹具传递后复验，不放宽产品权限判断。完整CI、微信现场和整套生产切换仍未完成。

### 2026-11-01：审核未读计数与已读写入遗漏授权范围并截断记录（开发中）

原计数只取前200条申请，全部已读只取前500条，并在路由逐条写入；两者没有应用统一读取禁止。现由Model在授权事务内按当前组织、提交成员和同一提交岗位生成SQL范围，计数直接聚合，全部已读使用同一范围整批写入。单条已读先锁定获准记录，其他岗位、隐藏记录和跨组织目标均不能写入。待处理计数同时应用读取与处理禁止；失败返回错误，不再伪装成成功的零计数。

`auditTemplateSaveIntegration.test.js`通过真实HTTP/MySQL验证单条已读与回读、明确禁止后零写入、整批只写可见申请、撤销禁止后的未读恢复，以及502条申请全部计数和全部标记后回读为0。没有以该专项替代完整CI、两端现场或生产切换；整套授权改造仍在实施。

### 2026-11-01：审批禁止必须同步到操作入口与门户待办（开发中）

通过、驳回在原业务事务内核验当前会话及申请处理权，保留指定岗位、材料、签章、历史和重复请求检查。读取管理权不能代批；明确禁止处理后详情不再显示可处理，独立待办及计数也移除。门户跨角色汇总只以当前会话所属账号的权威角色目录逐个计算，不合并岗位授权，不改变当前角色；进入业务仍需切换并重新检查。规则的起止时间限制消息缓存寿命，目录版本继续使权限变更跨进程失效。

`auditTemplateSaveIntegration.test.js`实际HTTP/MySQL验证禁止两种处理后零事件、状态不变，撤销禁止后真实通过与驳回并重新打开、处理岗位与意见回读、重复通过及撤权后的重复请求拒绝，以及门户待办从1条到0条。测试最初未提供必需附件，真实业务拒绝，随后补入隔离原文件和签署密钥；清理也按证据外键顺序，不放宽生产校验。`auditSigningIntegration.test.js`补齐授权及缓存结构依赖后保持最终PDF签署、元素保留、验签和回读通过。消息原有聚合与两种待办专项保持；其他领域待办、新权限全量迁移、两端现场与生产切换仍未完成。

### 2026-11-01：申请详情和本人列表不能绕过统一禁止（开发中）

审核详情接入当前角色的申请读取权；普通岗位的提交、待处理及历史处理关系保留，明确禁止仍优先。读取管理授权不改变审批责任，也不把普通岗位标记为管理身份。详情在读取附属资料前后复核，旧模式迟到请求不能在切换后继续沿用旧判断。本人列表在查询内限定提交岗位并应用禁止，再执行分页，不能先分页再过滤造成有权记录漏显。

`auditTemplateSaveIntegration.test.js`的真实HTTP/MySQL用例核对指定申请读取、无关记录拒绝、跨组织、本人关系、禁止与撤销禁止、岗位停用，以及最新记录被禁止后limit=1仍能读取较早的获准申请。SQL范围编译新增显式业务关系参数，只限能力目录登记的角色，调用方另带已验证的关系条件；管理列表不传该参数。审批历史同样先授权再分页，原处理岗位和结果保持；独立审核待办与计数共同过滤禁止记录，实际HTTP检查1条变0条及历史分页后回读通过。门户跨组织汇总、审批写入和其他业务适配仍须继续，不据此启用生产新模式。

### 2026-11-01：通讯录统一禁止必须同时作用于列表、详情和人员跳转（开发中）

原通讯录规则仍是人员及资料列授权的唯一编辑来源。读取先在事务内核验当前会话并锁定组织授权，再按原规则计算每个岗位和字段，随后应用统一授权的明确禁止；普通读取允许不能扩大原规则的范围。列表、单人详情、其他可见岗位与普通端人员跳转共用过滤结果，被禁止的人员不会通过旧详情键或历史岗位关联继续返回。

`authorizationIntegration.test.js`中的真实HTTP验证目录、详情回读、人员跳转、指定人员禁止、动态部门禁止、撤销禁止恢复，以及没有原通讯录规则时通用读取权仍为空。原通讯录隔离数据库、路由和人员跳转专项通过。管理端人员跳转的人事权限接入仍待完成；没有把这次普通端过滤描述为全系统人员跳转已完成。

### 2026-11-01：评优指定在事务外判断名额与范围（开发中）

管理入口新增普通岗位显式授权后，仍按公示记录修改权检查，不借用管理身份。名额、条款、岗位范围、重复占用、保存和回读移入同一事务，并锁公示及组织字典；普通岗位处理资料使用当前岗位，管理身份保留原结构。旧模式也在事务内检查，不能在切换后继续按旧权限写入。

真实HTTP/MySQL通过指定岗位保存、重新打开汇总、岗位及经办人资料回读、未知岗位与未知条款整单不写、其他公示拒绝、明确禁止不清空已有名单、正常清空后回读。原未识别岗位原因字段继续兼容；两端实际操作和完整公示业务接入尚未完成。

### 2026-11-01：公示汇总读取与导出必须分别授权（开发中）

评优汇总与Excel导出按具体公示记录分别检查read/export，只有新增权不能打开汇总，查看不能附带导出。组织、会话与记录授权在读取前及返回前均重新确认，文件生成期间撤权不能继续返回成品；旧模式也复核授权模式，切换后的迟到请求不能沿用旧判断。

`auditTemplateSaveIntegration.test.js`通过真实HTTP/MySQL执行两入口，覆盖指定公示、另一公示拒绝、禁止优先、撤权、仅新增拒绝、汇总名单和生成的Excel实际解包；在历史资料含学号的夹具下，两种返回均不含学号。首次测试遗漏必填的designated_by，修正隔离夹具后全矩阵通过，没有放宽生产表约束。审核模板、申请、印章及评分模板、规则、活动的7处动态授权查询另明确附加org_id参数；事由切换按已锁定组织逐个清理预备副本。135张组织表的SQL检查为0条未解释语句，授权及事由隔离集成通过。完整业务接入、现场、CI与生产发布仍未完成。

### 2026-11-01：公示管理授权必须绑定公示记录，批量生成必须整单提交（开发中）

公示配置读取、发布状态保存，以及查看/评优规则的保存、删除、生成共12个入口接入当前工作角色。规则属于公示配置，维护必须拥有该公示的修改权，删除必须拥有该公示的删除权；仅有新增权不能覆盖已有公示。配置读取完成后再复核会话及同一记录授权，避免目录丰富过程中的撤权被忽略。原先生成规则逐条在事务外写入，改为组织/授权锁及公示锁下整批写入，参与岗位也使用同一数据库连接读取。

`helpers/scoringRuleAuthorizationCases.js`由真实HTTP/MySQL集成执行，覆盖新增、发布、取消发布、配置回读、仅新增不能修改、按公示记录限制、明确禁止、撤权、两类规则保存删除与越权批量回滚。`scoringBatchPublicationRules.test.js`继续覆盖既有业务事务语义；不得把内存夹具通过当作数据库授权证明。本条不代表公开成绩读取、评优指定及汇总导出已经完成新授权接入。

启用新授权后，统一管理中间件对未登记适配的旧入口直接拒绝，禁止继续用旧权限兜回放行；shadow阶段保留原判断。这是防止漏接接口绕过新禁止规则的保护，不意味着可以提前启用：全部必要业务和迁移差异验证完成前不得切换。隔离HTTP以尚未接入的旧普通待办入口验证拒绝，原管理员中间件专项继续通过。

### 2026-11-01：借用管理列表先全局限量后按组织过滤，会遗漏本组织记录（开发中）

原管理列表先取全局最近200条再按查看者过滤，其他组织的记录会占用额度。新增`venueBookingAuthorization`先在SQL限定创建组织或审批组织，以200条游标批次读取，再按统一授权器筛选到最多200条可见记录。动态岗位范围只读取提交记录中完整且一致的岗位资料，不回退现任岗位；201条较新的无权记录不能挤掉较早的有权记录。读取权不附带删除权，每条删除标志及删除事务共用同一岗位解析；普通岗位不构造管理员主体，待审资格继续交给原业务资格判断，不能凭管理读取权代批。

`venueConfigurationAuthorizationIntegration.test.js`实际HTTP与MySQL覆盖未授权空列表、指定一条、其他组织编号拒绝、状态筛选、全组织范围、逐记录删除标志、撤权，以及缺少冻结流程的待审记录不可审批。场地已适配的规则入口同时把权限拒绝返回为forbidden及共享中文提示，不再当服务器异常或直接显示内部原因码；岗位停用后6种入口真实HTTP检查。没有修改借用审批责任、历史资料或场地日程公开占用规则；本条不代表场地全部接口已完成迁移。

### 2026-11-01：评分规则替换绕过修改授权，以及不限身份保存写入空外键（开发中）

评分规则5个管理入口接入当前工作角色授权，列表在SQL限制组织与记录，批量保存逐条核验并保持整批事务。无编号但使用replace的提交也必须解析实际目标并核验修改权，不能以新增权覆盖已有规则；生成规则清理重复记录时仍须逐条拥有删除权。旧模式写入在业务事务内重新检查模式，切换后旧请求不得继续保存。

隔离数据库实际保存发现“不限身份类别”的条款将空字符串写入可空外键，真实MySQL拒绝，而内存SQL夹具未模拟外键。改为NULL，不改变条件含义。`auditTemplateSaveIntegration.test.js`调用`helpers/scoringRuleAuthorizationCases.js`执行真实HTTP、中间件及MySQL，验证新增、回读、编辑、仅新增不可replace、指定记录读取、批量越权整单回滚、禁止优先、删除子项及撤权。原批量规则、历史计算依据与管理身份专项继续执行；这些结果不代表完整评分模块、两端现场或生产切换已经完成。

### 2026-11-01：场地管理目录不能把指定记录与字段授权扩大成全局读取（开发中）

场地资源是全局共享表，没有组织列。新管理目录以当前组织授权作为查询上下文，在SQL中限制具体场地，再返回获准字段。新增、编辑、停用在事务内重新核验当前会话及整单字段；停用保留原业务语义，不删除历史借用。旧模式也在同一事务检查模式。`venueConfigurationAuthorizationIntegration.test.js`以实际HTTP保存、编辑、回读、按记录/名称读取、字段不足拒绝、停用回读及撤权拒绝；`auditTemplateSaveIntegration.test.js`保留原保存参数矩阵。

两端入口所需的`getCurrentAuthorizationAccess`只返回当前角色可尝试的能力，不接受请求体切换角色，不公开规则条件和其他人员。shadow返回空的新能力列表，不能把试算当正式授权。`auditTemplateSaveIntegration.test.js`覆盖普通岗位、配置权与使用权、禁止、岗位停用。能力入口提示不替代业务接口的记录、字段和业务资格检查。

### 2026-11-01：业务删除与验签不能混用配置权、执行权和其他工作角色（开发中）

审核、场地、评分删除共5个入口接入事务内当前工作角色核验；普通岗位按明确记录范围获权，不借用同一自然人的管理身份。最小删除审计新增可空的工作角色与岗位列，旧记录保留。撤权后再次删除拒绝，保留原有文件清理、组织边界和幂等行为。评分撤销先核验授权再查记录，未授权不存在的记录也不能泄露是否存在；模式切换造成的旧请求拒绝返回权限错误，不冒充服务器故障。

`adminRecordDeletionIntegration.test.js`真实HTTP/MySQL验证三类普通岗位删除、预览后撤权、其他组织、无权记录、审核重复删除、评分答案清理及审计岗位回读，原管理员及旧权限管理只读回归保持。测试隔离旧管理员和普通岗位阶段，避免共用认证夹具污染后续断言。审核验签另以真实HTTP检查配置权不附带使用权、明确禁止优先于新授权及既有验签名单；附件共享函数检查指定申请、其他组织、禁止和岗位失效。相关回归在`auditTemplateSaveIntegration.test.js`调用`helpers/auditVerificationAuthorizationCases.js`。这不代表密码验签全链、文件预览现场、全部业务接入或生产切换完成。

### 2026-11-01：通讯录与日程规则的部分授权不能扩大为整批写入（开发中）

两类规则各3个管理入口接入新授权：列表在SQL内限制记录，每条返回可修改/可删除状态，新增权限独立。批量操作先逐条验证全部目标，任意一条未授权则整批拒绝；配置候选和资料列仍遵守原组织和隐私限制，不返回内部SQL或授权对象。旧写入在事务内核对模式，防止切换后迟到请求继续修改。

`authorizationIntegration.test.js`调用`helpers/directoryAuthorizationCases.js`，以真实HTTP/MySQL完成新增、编辑、保存回读、指定记录读取、混合目标批量拒绝、撤权和删除回读。原`contactDirectoryIntegration.test.js`及`calendarIntegration.test.js`重新通过；后者固定测试时钟到活动开始前，避免运行日期变化把已结束活动误当作权限回归。日程其他业务入口仍需继续接入，不能据此切换全组织授权。

### 2026-11-01：当前评分活动切换不能越权取消另一条活动（开发中）

评分活动列表、保存、删除、暂停、设为当前5个管理入口接入新授权。切换当前活动需要分别拥有新活动和原当前活动的isCurrent修改权；不能只核对目标后清空其他无权修改的记录。暂停在事务内锁定并翻转，避免两个请求覆盖相同旧值；保存名称、日期、说明和明确提交的暂停状态分别检查，保留省略暂停字段时的旧值。列表SQL先限制组织和记录，再过滤字段，未授权当前状态时currentActivityId也不得泄露。

`authorizationIntegration.test.js`用真实HTTP及MySQL验证新增/改说明/回读、非法日期零写入、并发两次暂停各翻转一次、仅授权活动乙时切换拒绝且甲乙状态不变、完整授权切换成功、只看活动甲名称时只返回该字段及稳定标识、删除回读及撤权拒绝。`scoringActivityDeletion.test.js`继续保护已有评分和公示不能删除；`scoringAdminRequestContext.test.js`保留管理角色判断。普通端当前活动与最新公示活动的业务读取资格尚未接入，不能把这5个入口描述为整个评分模块完成。

### 2026-11-01：评分模板复制不能绕过原件字段读取权（开发中）

评分模板4个原接口按组织模式接入：新列表在SQL中限制记录，再逐条过滤字段；写事务复核会话、组织、记录和整单字段，复制同时检查来源全部字段读取与新模板创建权。题目不可读时不返回题目、题目数量或题目签名字符串，不能由派生字段泄露题目。旧接口事务锁定模式，禁止检查后切换造成旧权限继续读取或写入。未接入的原评分业务仍保留旧行为，不能据此启用全组织新模式。

`authorizationIntegration.test.js`实际HTTP及MySQL验证普通岗位新增/修改/复制/删除后回读，新增权不附带来源读取权，按记录只返回指定模板，字段禁止整单不写，第二题非法不改原记录，隐藏题目时3项内容均不返回且复制拒绝，撤权后创建拒绝。`auditTemplateSaveIntegration.test.js`重新完成原页面参数提交矩阵；尚无该模块普通岗位两端入口现场验证，整套改造及生产发布未完成。

### 2026-11-01：字典维护接入新授权后仍被旧管理员入口拦截（开发中）

部门、身份类别、职能组的6个保存/删除入口现在复用同一适配清单；中间件只对已接入的入口按组织模式分流，业务事务重新检查真实会话、记录范围和全部写入字段。旧入口持有模式锁，切换后不能沿用旧判断。部门及身份的重名检查移到同一事务与组织字典锁内；职能组保留所属部门验证、在用岗位检查，删除继续复用完整引用检查，不因新删除权跳过。

`authorizationIntegration.test.js`新增真实HTTP新增、改名、删除和数据库回读，验证跨组织目标不写、职能组不能引用其他组织部门、有引用部门不能删除、说明字段禁止时整单不写、撤权拒绝以及旧写入口拒绝。首次失败暴露中间件仍写死两个事由路径，改为唯一适配清单；另一次失败来自隔离库未提前应用通讯录迁移，补齐真实迁移，未删减引用检查。`dictionaryIntegrity.test.js`保留旧模式事务与引用回归，`auditTemplateSaveIntegration.test.js`补齐新结构用于验证原页面真实保存参数。此阶段尚未完成所有业务接入或生产发布。

权限编辑器另外发现条件卡删除按钮占满整行、挤压标题；两端局部限定按钮自然宽度，标题可伸缩，并只显示所选能力支持的范围。字段选空保持无效，不自动变为全部字段。网页三档27项实际浏览器测试通过，小程序页面方法验证不等于实体设备验收。

并发回归实际触发了旧模式字典写入死锁：两个请求的INSERT IGNORE先取得共享锁，再升级授权行写锁时互相等待。旧写入现在先锁组织行，再初始化和锁授权模式行，随后才锁字典；与新授权先核验组织的顺序一致。真实MySQL同时创建同名部门只有一条成功，另一条返回重名；已有授权组织行下同时创建不同身份均成功。组织事由完整集成及旧页面审核/评分/场地提交矩阵重新通过，不能仅凭单次顺序保存判断并发安全。

### 2026-11-01：新授权切换与旧业务入口检查之间的迟到写入（开发中）

仅在中间件按模式选择新旧权限，不能阻止“中间件读到shadow、正式写入前已切换”的请求沿用旧判断。事由旧写Model在事务内锁定并核对组织模式；新写Model在同一事务重新读取真实账号、当前岗位和完整规则，不把普通岗位伪装成管理员。新增、修改、删除均使用原业务接口；引用检查不被删除能力替代。事由文字和排序必须整单获权，复制也需实际字段的读取和创建权。

`authorizationIntegration.test.js`通过真实HTTP参数执行普通岗位新增、改名、删除并回读，验证文字字段禁止时文字和排序均不写、撤权后拒绝、三类旧Model写入拒绝。`authorizationLegacyInventory.test.js`新增37个场地入口逐项对比全部旧权限键，防止隐含读取漏迁或将删除权误迁成维护权；旧管理员中间件回归通过。两端按钮入口、其他业务接口、完整迁移和生产切换尚未完成，不把此局部验证称为全系统完成。

### 2026-11-01：组织事由首次复制后滚动发布仍可能丢失旧进程写入（开发中）

一次复制后立即改读组织表，会遗漏滚动期间旧进程对全局表的保存和删除。新增存储阶段表，兼容代码在未激活时继续读写全局表；每次操作持有阶段共享锁，正式切换持有排他锁。切换重新复制最新全局内容与当前组织，并在同一事务更新阶段；来源复制和创建副本在组织存储未激活前拒绝。重跑迁移或激活不能覆盖已独立维护的数据。

`organizationVenuePurposesIntegration.test.js`实际验证旧进程写后新代码读取、新代码写后旧表回读、部署条件不满足拒绝、复制中断整单回滚、切换等待在途兼容写、最新新增和删除同步，以及切换后原有组织隔离与复制回归。`authorizationIntegration.test.js`真实数据库和HTTP回归通过。部署验证器在测试中是明确替身，实际发布协调器仍须接入并确认所有进程及回退版本均兼容；尚未完成此生产切换条件，不得仅凭回调返回true部署或激活。

### 2026-11-01：未启用副本编辑误改生效规则（开发中）

原场地保存接口将所有编辑视为生效方式切换：编辑停用的直接通过规则会删除其他规则和流程，编辑停用流程会删除生效的直接通过规则。现在读取原记录启用状态，停用编辑只保存该记录及步骤，忽略旧页面附带的借用窗口；正式启用仍走独立冲突检查。切换生效的直接通过方式只替换生效规则，保留停用副本。

继续检查发现两端原借用规则编辑器把identity/person强制转换为admin，并丢弃指定岗位、部门及职能组。逐处保留原类型、完整关联、排序和启用状态，提供四种类型选项；来回选择后也不能丢失关联。管理目录通过显式includeInactive读取副本并显示未启用，旧调用及业务匹配仍只读取生效规则。隔离数据库以真实小程序保存参数验证两类规则各8个字段不变；两端指定岗位使用共享人员选择器，独立候选接口只返回本组织有效岗位的姓名和岗位资料，不依赖人事管理权限，不包含学号、账号或补充资料。小程序另实际选择第二岗位，经HTTP保存后回读并重新打开；网页三档3项操作验证相同链路，使用模拟响应，不等同于数据库验证。原规则浏览器39项检查通过，微信原生与实体设备尚未验收。

新增选择器后严格UI检查发现两个点击表面遗漏统一反馈时长，逐处补齐后1,571个控件、70个弹窗检查通过。真实依赖注册检查又拦住选择器候选绑定嵌套对象；改为显式初始化的bookingApproverOptions数组，并在隐藏时清空，不修改审计要求；38页注册检查通过。键盘审计另将已明确设为null的关闭状态误判为无法关闭；只补充null字面量识别，并增加null、nullish及非空对象三种断言，没有豁免页面或关闭全局检查。

`venueRuleEditorIntegration.test.js` 保留原6次真实页面参数保存回读，追加4次HTTP保存，验证停用规则及流程编辑、生效方式切换后副本仍存在，原审批方式和7天借用窗口未被停用编辑改变。首次测试夹具重复插入已有窗口、随后省略步骤模式，分别修正夹具为更新已有窗口和真实admin_any参数，未放宽业务校验。此项不代表全部授权接入、两端编辑页面或发布完成。

严格文案检查另发现8处内部错误码可能进入错误提示；新增统一错误构造器保留内部code，message取共享语言。`authorizationError.test.js`核对3种非法描述、原策略与字典引用测试验证错误分类不变；不得关闭严格检查或将内部码写入界面。

### 2026-11-01：复制旧周期不能丢失日期限制，指定审批岗位不能跨组织沿用（开发中）

原编辑器仍把datetime_range/repeat转成daily，导致复制内容正确但再次保存改变实际占用。两端现按原类别提供开始/结束日期时间、重复间隔和次数，新增活动仍使用原四类周期；旧配置不经隐式转换。共享场地目录显示启用状态。隔离HTTP/MySQL以小程序真实参数编辑两类旧规则并重新打开，对比14个日期的占用片段保持一致。旧服务校验原先对这两类直接返回成功，现核对真实日期、先后顺序、间隔单位及次数边界；无效日期保存被拒绝且原记录不变，另有11种非法参数检查。网页新增三档保存回读用例，首次发现间隔单位的可访问名称包含选项文字，已为真实选择控件补明确标签后复验；完整场地规则专项48项通过，门户样式对齐87项通过。样式对齐首次因未启动预览服务失败，启动本轮构建后重新执行通过。实体微信及手机尚未验收。

旧周期缺少periodMode时，生产日程仍按已有日期或次数解释；复制若默认none会扩大占用范围。复制适配器现沿用既有cycleMeta，只对缺省字段兼容，未知枚举和非法日期拒绝；连续跨日与间隔活动保留原规则。`venueSharedRuleCopy.test.js`3项及`authorizationIntegration.test.js`实际HTTP保存回读覆盖3类旧格式、24个日期的占用结果一致，来源保持不变。

借用匹配规则复制新增四种审批方式，指定岗位必须显式映射目标组织有效岗位，成员编号由该岗位关系解析。集成验证四种保存回读、跨组织引用拒绝、重复提交、停用状态及原审批流程保留；`venueBookingRuleCopy.test.js`2项另验证未知类型、缺少岗位、关联类型错配及自然语言摘要。

复制页已补明确启用动作：确认使用当前副本及目标场地，内容摘要变化拒绝；共享时间同时复核全局配置权，直接通过不能覆盖或删除目标已有审批。隔离HTTP/MySQL验证实际启用回读、冲突零变更、缺权和撤权拒绝，页面方法4项和三档浏览器12项验证确认取消、真实请求参数及成功后重新读取。原管理目录对停用规则的可见性与编辑衔接仍未完成，不将此中间状态交付或部署。

### 2026-11-01：共享场地配置不能被组织接收权扩大（开发中）

用户确认开放时间和周期活动占用继续共享，复制必须另外检查源、目标场地全局配置权。`venue.resources`引用校验曾套用组织表通用SQL，但真实venues没有org_id，指定场地授权会保存失败。现与共享时间引用明确使用全局表验证存在性；授权仍归属于当前工作角色和组织，不将全局引用存在等同于拥有操作权限。全局场地资源只提供组织级或明确记录范围，不展示无法解释的自身及岗位范围。

`authorizationIntegration.test.js`在隔离MySQL和真实HTTP链验证两种共享规则：来源只有读取/分享权拒绝且零新增分享；目标只有接收/创建权拒绝；获授指定场地后只出现该场地、创建停用规则且原规则不变；撤权后重复提交仍拒绝。另验证场地、开放规则、活动规则的存在及缺失引用共6种结果。此项不表示全系统业务已切换新授权，未完成部分仍按统一授权文档继续实施，不发布中间状态。

### 2026-11-01：组织复制不能沿用来源关联或将接收等同于生效（开发中）

事由旧表是全局配置，直接套组织权限会造成跨组织修改。新增组织独立表并保留旧编号，初始化完成标记与复制同事务，重跑不能复活已删选项。在线切换的旧进程写入窗口仍未解决，不得部署此中间状态。

配置复制现采用字段白名单、指定目标组织分享、独立接收权限与创建权限；接收只存草稿。职能组要求显式选择目标组织部门，同名不自动匹配；重试正式导入还核对同一关联摘要，不能以原结果冒充另一组关联的新请求。来源撤销阻止未完成导入，已创建的独立副本保留。未知类型、空关联、跨组织引用及内容摘要不一致拒绝。

`organizationVenuePurposesIntegration.test.js`在隔离MySQL验证重复迁移、事由HTTP保存回读、四类字典创建或拒绝、评分模板题序与数值、分享撤销、失败回滚与重复请求；`authorizationIntegration.test.js`以真实数据库账号与会话验证同人双组织不合并权限、接收不附带创建、撤权及shadow拒绝，并通过HTTP分享、接收、创建和重新打开草稿。新增权限方案只复制已发布能力、不自动发布；通讯录与日程规则显式重新映射人员、字典及资料列后仍保持停用，实际回读验证无目标成员关系、跨组织部门、类型不符及受保护字段拒绝。认证会话是测试夹具，不代表真实登录或两端现场验收。审核模板、场地规则适配器、复制页面、完整CI与生产发布尚未完成。

### 2026-11-01：权限切换后旧页面不能覆盖新授权（开发中）

仅隐藏旧页面保存按钮不能阻止旧客户端、已经打开的表单和旧事务。旧权限 Model 的写入点现与切换共用组织授权行锁，在写事务中当前读取模式；新规则生效时拒绝旧覆盖值写入并返回共享升级提示。详情也明确只读，两端停用所有权限开关并隐藏保存。`authorizationIntegration.test.js`验证旧读快照下发生切换后仍拒绝，`adminRecordDeletionIntegration.test.js`以真实HTTP参数验证shadow保存回读、切换后409且原值不变；`adminPermissionPrivacy.test.js`验证小程序只读方法不改草稿或调用保存，网页另外实际点击只读详情。新路由注册不等于切换生产，迁移对照与完整业务接入未完成前禁止启用。

### 2026-11-01：授权开发期查询权限不能与配置权限混用（尚未发布）

实际权限查询起初只支持本人，若直接复用配置候选会混淆“可以分配给谁”和“可以查询谁的权限”。现候选入口显式区分 inspection 用途，服务端逐工作角色判断读取范围，解释接口再次核验；不返回自然人编号。仅获授查询的管理员不能因缺少分配委托而被整页拒绝，也不能因此读取规则、方案或编辑候选；管理目录返回只读标记及空配置列表，两端只显示实际权限页签。隔离HTTP覆盖指定一个岗位、另一个岗位拒绝、管理身份候选不扩散、撤权后拒绝、只读配置为空；两端另有真实页面方法和浏览器模拟响应检查。

新增共享人员选择器时静态审计发现主页面未锁背景滚动，已按现有编辑页补 page-meta 条件锁定。批量规则标题选择最初没有实际选中类和点击反馈，现使用项目 selection-option-card-selected，只有选择状态下反馈，编辑和删除独立操作。检查包括 `authorizationMiniPage.test.js`、`authorization.spec.js`、严格UI、弹窗滚动、键盘及按钮审计；不以这些结果代替微信原生或实体设备现场。新授权请求链仍未注册生产入口，旧业务权限尚未切换。

### 2026-10-31：授权开发期语言键包含点号导致网页运行时失败（尚未发布）

新增能力目录的语言键使用`resources['hr.profileReview']`，原语言对齐器压平后误生成`resources.hr.profileReview`。Vite构建成功不能发现模块求值错误，网页启动时仍会抛出异常；对齐器重跑时又把已提交的引用式生成物当纯字面量执行，错误回退也失败。现保留共享键的完整路径片段，对带点号键生成方括号访问；回退读取已提交生成物时显式装入共享源绑定，不批量修改业务页面。`locale-align-runtime-test.js`实际加载19个网页语言入口并核对两个带点号资源键，`locale-align.js --write`和构建复验通过。后续完整CI需包含真实模块加载，不能只有构建。

授权写事务曾在MySQL旧读快照中使用已经被另一连接撤销的委托。正式变更校验现于组织写锁内以当前锁定读取重新获取委托；隔离数据库先建立旧快照、另一连接撤权，再尝试保存方案，确认返回拒绝且方案数量不变。此项是开发期修复，不代表现有所有业务已经切换新权限。两端新规则页和独立编辑页仍在实施，禁止发布半成品。

### 2026-10-31：统一授权开发期发现的范围解释和字典引用缺口（尚未发布）

新授权范围编译器最初将缺少字段描述的条件视为不匹配；如果这是禁止规则，组织级允许就可能覆盖它。已改为整次范围计算拒绝，要求适配器明确提供有效岗位及条件列；编号按字节比较，避免数据库排序规则比纯计算器匹配更多记录。`authorizationIntegration.test.js`以真实MySQL比较逐条计算结果和SQL返回结果，覆盖不支持的禁止、自身范围、NULL、大小写编号及失效岗位。新增模块尚未接入生产业务，不能称为已完成全系统权限修复。

新规则引用部门等字典后，旧删除引用表没有这些新表；新增检查时又在真实MySQL中发现information_schema列名未显式别名会让引用数量错误地为0。现增加明确别名和组织范围、事务行锁，不完整新表结构直接拒绝删除。`dictionaryIntegrity.test.js`和隔离授权集成用例验证禁止规则也阻止字典删除，不能只靠模拟返回的字段名判定检查通过。

可扩展岗位性质接入时，原小程序三选项判断会把新编号显示成“本会岗位”，原导出按固定语言键取值会为空。现岗位保存和导入读取组织字典，详情与筛选使用服务端名称，导出按同一字典回读；新增规划、真实页面参数、隔离数据库保存和导出验证。所有调用方、网页配置、微信编译及实体设备仍未完成，完整实施与待办见`docs/unified-authorization.md`，不得提前部署此开发状态。

### 2026-10-31：选择框文字贴顶，工作角色页丢失管理配色

共享 `.ui-field-control-host > .picker-display.ui-field-control` 强制 display:block，其优先级覆盖场地页原有 flex 居中；管理页的选择值又使用零纵向内边距，造成“选择审批人”贴顶。基础 picker-display 也没有统一垂直对齐。手写修正两处共享选择表面规则为 flex/align-items:center，保留自然高度和长值换行，不修改原生输入、文本域、按钮、弹窗高度或业务选择事件。

新增 native-picker-alignment.spec.js，8组业务实际WXSS × 4档宽度 × 4种选择表面 × 短/长值共256组几何断言通过，同时核对input和textarea保持block。微信模拟器实际打开管理端审批弹窗，未选提示居中、已选多岗位两行完整，底部取消和确认仍完整；使用仅内存夹具，未提交生产审批。工作角色页小程序新增当前会话驱动的tone，网页复用共享hero；模拟器管理员页hero为admin，普通成员为blue，网页三档角色切换用例通过。第一次网页用例因测试会话在整页重载后恢复默认成员而失败，改为真实页内切换入口验证，没有修改生产认证逻辑。

本轮最终官方微信预览主包与6分包成功，共2830170字节。兼容、34页注册、69个弹窗、77份键盘模板、506个按钮及1485个控件检查通过。新增几何检查与严格UI检查共同防止选择表面被块布局覆盖；实体手机和Pad竖横屏未完成现场验证，不声称全局所有设备已经验收。

### 2026-10-31：管理端待我审批页签跳入普通端页面

场地管理虽声明 pending 页签，switchTab 却调用 navigateToTrustedRoute 跳转独立待办页，未写入 activeTab；独立页没有管理配色，因此同时丢失管理页签和深色身份卡。网页管理页存在同样的跳转分支。

小程序将原待办列表、详情、通过/驳回和下一审批岗位选择迁入 pendingApprovals 组件，管理端直接嵌入页签；普通端原路由保留，复用同一组件。页面接收组件弹窗状态控制滚动锁，隐藏、卸载停止轮询并使列表、候选和写操作的迟到响应失效；写入期间阻止重复提交和关闭。网页复用 VenuePendingView 的嵌入模式，不重复显示普通端hero、导航或品牌页脚。没有修改服务端审批资格或执行接口。

专项检查：venue-pending-panel-test.js 验证页内切换、授权入口、生命周期和迟到响应；venueApprovalEndpointRouting.test.js 验证迁移后组件仍正确调用普通/流程审批接口并重读。既有UI审计将流程和人员选择检查目标移到组件，没有移除检查。浏览器 venue-approval.spec.js 与 venue-admin-tabs.spec.js 共33项通过，包含两种入口的选岗、提交参数、成功重读和管理端深色hero；接口为模拟响应，不冒充数据库保存验证。

主项目微信实际点击待办页签，路由仍为venueManage、activeTab为pending、hero tone为admin；真实列表为空。仅内存展示夹具打开审批弹窗，两个底栏按钮高42px，底部726.67px小于窗口底部743.47px；无操作详情自然收缩至330.09px。关闭后实际切回场地页签，组件卸载且页面滚动锁解除，没有向生产提交测试审批。官方预览主包及6分包编译成功，共2829810字节。实体手机、Pad竖屏和Pad横屏未完成现场验证，不将模拟器与浏览器检查写成全部设备验收。没有运行完整CI；提交、推送与生产发布另行核对。

### 2026-10-30：旧审核操作留存岗位文字，但新字段为空及网页不读旧字段

历史审核新增申请/处理岗位列时没有恢复旧动作资料；部分原事件仍留存 identity、department、workGroup。网页只读取 assignmentLabel，将这类真实旧资料误报为缺失。不能据此用当前岗位、同名匹配或旧迁移默认岗位编号回填，更不能修改签章摘要绑定的原始资料。

按用户要求人工核对后，生产恢复4条申请和11条步骤的空展示资料，逐条审计来源；保持岗位编号、事件、签章、凭证和历史时间不变。网页以纯展示函数兼容旧字段。防复发检查：web/tests/audit-assignment-label.test.js 覆盖旧字段、新字段、损坏输入及事件优先的真实展示链；恢复必须逐记录比较来源及修改时间，不把“有快照”或“有岗位编号”视为当时岗位已经被证明。详见 docs/historical-assignment-review-20261030.md，未恢复项和现场验证分别列明。

### 2026-10-30：编辑态输入被操作挤压，纵向按钮继承横排尺寸

事由管理在新增态只显示一个按钮，编辑态增加取消后仍强制横排；输入框可压缩、操作不可压缩，导致输入区域过窄及按钮越界。小程序主入口、兼容弹窗和网页逐处改为完整宽度输入与独立操作行。审核附件文件名与多项操作、签章名称与位置、人事模板字段与标签、导入问题长姓名和原值也逐处调整为可换行的语义区域，没有脚本批量改写或修改业务权限。

日程纵向容器中的按钮继承了横排按钮的 flex-basis，被撑成异常高度；局部取消纵向伸缩并明确完整宽度。订阅服务器、用户名及密码长串允许断行。网页手机日期栏为原生日期图标留足宽度，“今天”放在下一行；小程序对应日期是文本选择表面，测量完整可见，保留原有同行布局。

防复发：事由新增、编辑、取消必须分别核对输入完整宽度及按钮边界；纵向按钮显式 flex:none，不允许沿用横排 flex-basis。现有 venue-admin-tabs.spec.js、navigation-spacing.spec.js 补充320/375/390/768/1280等窄屏与平板检查；calendar.spec.js核对日期文字可用宽度及“今天”可点击。检查只用于验证，全部产品修复为逐处手写补丁。浏览器解释WXSS不等于微信原生或实体设备验收，真实编译、现场和发布结果分别记录。

验证：81项事由、日程、字典及导航浏览器专项，另8项 native-editor-layout.spec.js 的审核、人事实际WXSS几何检查通过；三档87项视觉取值通过。34页注册、76份WXML兼容、严格UI、506项按钮、控件完整、滚动、键盘、语言副本和差异检查通过。用户确认本轮主项目手动预览成功生成二维码；官方CLI两次因TLS连接中断失败，不记为CLI成功。微信模拟器现场操作受到用户正在使用的其他窗口遮挡，未完成编辑态点击；手机、Pad竖屏和横屏实体设备未完成现场验证。此次无后端及数据库变更，不运行完整CI，不自动发布微信正式版；提交和生产状态另行核对。

### 2026-10-28：姓名有数据但人员组件嵌入 text 导致展示缺失

借用详情将 person-link 包进原生 text；审批历史、管理端评优人员和审核申请摘要有同类结构，共4处。数据存在与组件已注册不足以证明姓名可见，旧人员跳转检查只验证授权与导航，未检查承载组件的原生节点。

逐处改为 view 容器，保留原样式及人员关联参数。姓名来自业务记录，通讯录／人事管理权限只控制跳转，不控制原姓名显示。新增 person-link-layout-audit.js 按字符识别标签、表达式、注释和WXS，拒绝原生text内嵌人员组件，并接入小程序兼容性审计。四组解析正反例及原人员跳转检查用于防复发；真实微信编译、现场验证和发布结果分别报告。此轮不修改参会人授权及服务端，不运行全量CI。

验证：34页注册、76份WXML兼容与复杂度、人员跳转、严格UI、按钮、滚动、键盘和语言副本检查通过；官方微信预览主包及6分包成功，共2820854字节。自动化连接超时，电脑窗口工具两次无法取得窗口状态，未完成模拟器可见姓名及手机、Pad竖横屏现场验证；不能将编译成功等同于运行显示成功。网页无相同原生text嵌套问题，此轮未改网页。小程序正式版未自动发布。

### 2026-10-27：未配置名单的旧借用被误报为无查看权限

生产只读核对确认：9月4日主席团负责人会议是另一成员创建的已批准借用，陈逸凡具有同组织有效成员关系，但该借用没有关联日程记录。上一修复仅为周期活动开放成功空名单，遗漏旧借用；非申请人被不存在的名单阻断。

借用来源已核对当前组织后，未配置名单返回空结果，不创建日程、不推断历史人员，不扩大已有名单的访问权。calendarIntegration.test.js 新增已批准、已取消、已驳回三状态空名单、edit=true 不泄露目录、其他组织和不存在记录拒绝、已有名单非参会人拒绝，以及真实 HTTP 空结果和未登录拒绝检查。本轮仅服务端修正，不改页面；专项检查和生产回读结果在交付时单独报告，不运行完整 CI。

### 2026-10-27：活动详情图标使用不存在的尺寸，参会名单被编辑权限隐藏

上次网页紧凑布局检查没有覆盖微信原生图片的尺寸回退。活动详情两个 ui-icon 使用未定义的 inline 尺寸，渲染成巨型图片；标题还继承了页面同名选择器的装饰。移除详情信息行的图标，改为活动标题、场地标签、本次时间、具体周期与生效范围、说明和参会名单；开始与结束时间分行，标题使用独立类。弹窗正文按组件实际内容高度更新，继续受共享可用高度限制，不把短内容撑成整屏。新增 ui-icon-size-audit.js，逐字符读取模板中的组件尺寸并核对实际样式，已接入小程序兼容性检查，避免未定义尺寸再次发布。

参会人组件原先遇到无权或场次不可用时直接消失；服务端又将读取依附于编辑校验，导致取消后的本人借用不能查看。现分开检查查看与修改权限，申请人及获授权借用管理员可只读查看取消后的名单。活动在当前组织未配置名单时只返回空名单；已有名单继续按本场参会人及资源管理权限授权，不扩大跨组织人员可见范围。两端区分空态、权限、场次不可用和加载失败，失败可重试。日程首个按钮的独占行与原生按钮自动外边距造成一居中一居左，改为新建与手机日历同行等宽，管理规则另占下一行。

实际模拟器还发现日程五页导航和 Hero 引用不存在的 common.appName，导航出现 undefined。改用现有 common.brandName，并在真实依赖页面注册测试中核对导航标题不包含 undefined；不增加第二份品牌文案。

验证：隔离 calendarIntegration 数据库及真实 HTTP 参数回读通过，新增取消名单、禁止继续修改、其他组织/非参会人拒绝、未配置名单及 edit=true 不泄露目录。72 项相关浏览器用例通过（新增断言首轮有异步等待和语言引用错误，修正测试后6项复验通过）；最后调整时间分行后27项活动/日程用例再次通过，87项视觉检查通过。微信主项目主包与6分包官方预览成功，共2820857字节。实际模拟器已核对短详情和30人列表：内容1861px、滚动视口547.4px，可以到达第30人且底部按钮保留。增量编译出现组件缺失，重新普通编译后恢复并完成运行验收。实体手机、Pad竖屏和Pad横屏未完成现场验证；不将模拟器和浏览器当作实体设备。本轮仅针对性检查，不运行完整CI，无数据库迁移，不自动发布微信正式版。

### 2026-10-27：参会人操作整行堆叠，周期活动详情重复套卡导致过高

原参会人编辑、选择、添加和删除各占整行，活动标题、时间、规则又分别套大卡片；网页条件卡继承横排列表的交叉轴对齐，改成纵排后内容仍只占左半边。参会人编辑页还连续显示两次同一标题。旧检查验证入口和保存，没有测量最终按钮尺寸及有效内容宽度。

两端将标题与场地标签同行，时间和周期改为紧凑信息行，移除重复卡框；参会人采用姓名与岗位同行的小卡片，平板两列，编辑入口放在标题右侧。条件类型和删除同行，选择与新增自然宽度，列表沿内容增长，保留标准点击高度和长值换行。网页条件内容显式拉伸到卡片内宽；来源参会人编辑只保留一个标题。原权限、接口、参会名单和周期规则未改变。

检查：`web/tests/e2e/venue-participants-layout.spec.js` 的9项检查覆盖三档设备的36–48px操作高度、两名普通参会人的详情内容低于390px、平板两列、30人长名单滚动和关闭、选择人员/范围并模拟保存后回读、单标题和条件工具栏占满可用宽度，以及范围选项的边框与选中底色；原calendar、venue-schedule、venue-rules专项共60项保持通过。浏览器模拟写入不代表真实数据库验收，本轮没有修改持久化逻辑。静态UI、按钮、滚动、键盘、语言、包资源及页面注册检查通过；网页87项视觉检查通过。主项目最终微信官方预览二维码生成成功，主包与6个分包共2752KB（工具显示值）。未运行全量CI，无后端或数据库迁移；手机、Pad竖屏、Pad横屏实体设备未完成现场验证，微信正式版未发布。

### 2026-10-24：中档签名放入文件后过细，落笔缩放倍数改变成品笔宽

原 penWidthRatio 用屏幕笔宽除当前相机宽度，文件放大后落笔会写入更小的文件比例；空白板裁边 PNG 又按文件默认 18% 宽放置，丢失书写时的尺寸关系。旧像素检查还把“任意缩放落笔都保持屏幕 2px”误当成正确要求，未验证成品毫米笔宽。

两端改为文件单位的细 0.3mm、中 0.5mm、粗 0.8mm。PDF 按原页尺寸，图片无可靠纸张尺寸时按短边 210mm 归一化，空白板的完整可写视口对应 40mm 宽。PNG 裁边后用符合 PNG 私有辅助块规则的 wsIG 保存实际毫米宽度与像素宽度，只增加 21 字节；读取仅检查固定头、版本、CRC、范围及像素宽度，不解码整图、不依赖 Buffer/atob/btoa。保存签名库与改色保留信息，默认放置生成已有 widthRatio；未打开定位页直接审批也先完成尺寸准备，失败不提交。无尺寸的旧模板维持旧逻辑；历史文件、印章与 PDF 正文不改写，用户主动缩放签名仍等比。

检查：auditInkPhysicalWidth 真实像素覆盖 5 种页尺寸/分辨率×3 档笔宽、2 种签名板×2 种书写长度×5 种文件放置，以及尺寸损坏、无浏览器/Node 全局、失败不留下半组数据和同页复用。auditSigningResolution 覆盖 3 档 DPR×3 档缩放×3 档笔宽。浏览器 60 项签署用例全部覆盖通过（首轮 55 项通过，5 项旧屏幕笔宽/纯黑单像素断言更新后，相关 6 项复查通过）；87 项视觉检查通过。实际微信鼠标连续书写导出 3168×58 PNG，测得中档 0.500506mm；该真实导出经本机隔离 saveSignature 保存并 listMySignatures 回读，图片字节及尺寸相同。另以真实浏览器参数在隔离 HTTP/MySQL 完成审批、回读和最终 PDF 验签，原文字及元素保持。微信主包与 6 分包真实预览共 2812534 字节成功。

本轮无后端运行代码及数据库迁移，不运行全量 CI；手机、Pad 实体触控未完成现场验证。代码上传、生产部署与微信正式版状态分别报告。

### 2026-10-24：横屏首帧锁死空白纸尺寸，回竖屏误清零状态栏

空白板上一版只按第一次测量确定纸张，page-meta 旋转尚未结束时拿到竖屏尺寸，横屏后仍只有中部窄纸可写。现首笔前随实际画布重新确定尺寸；有操作历史（包括已撤销、仍可重做的笔迹）后保持原比例。PDF 与图片原页尺寸不变。两端均覆盖竖→横→竖→横，并核对四角确实可落笔，不只核对外壳大小。

顶栏原逻辑只要胶囊 top 小于 statusBarHeight 就将状态栏归零，没有区分当前方向，也用胶囊右边界撑大窗口宽度。微信旋转事件与窗口/胶囊更新不同步，返回竖屏时旧横屏胶囊会把顶栏推到系统状态栏。修复优先读取 getWindowInfo，旋转事件尺寸参与判断，忽略当前窗口之外的旧胶囊；只在已确认横屏时修正旧竖屏状态栏。竖屏保留安全区。共享顶栏在 80/240/600ms 有限重测，同步宿主既有 navTopPx；隐藏和卸载清理全部定时器，隐藏页不因旋转修改新页面。

检查：ui-navbar-test 覆盖错帧胶囊、当前窗口优先、竖屏安全区、延迟恢复与隐藏清理；auditSigningCanvasLoad 覆盖首笔前四次旋转、四角坐标与撤销后的比例保护；audit-signing 浏览器新增白纸四角像素和左右边缘真实鼠标书写、导出检查。主项目微信模拟器实际横屏白纸和画布同为约 748×217.4px，鼠标从左右边缘连续落笔成功；返回竖屏后 navTopPx=87、statusBarHeight=47，实际点击签署页返回键成功。模拟器不替代手机和 Pad 实体触控，这三类实体设备未完成现场验证。本轮57项签署浏览器检查和87项视觉检查通过；微信官方预览主包与6分包共2809526字节成功。生产状态按本轮提交另行核对，不运行完整 CI。

### 2026-10-24：签署画布被全局留白和旧竖屏指标挤压，业务姓名缺少授权跳转

用户随后明确文件签署不强制横屏：页面配置恢复 auto，首节点 page-meta 按 handoff.pad 仅将空白签名板设为 landscape。auditBlankSignature.test.js 实际执行两种入口 onLoad，核对文件 auto、空白板 landscape，避免所有签署操作被统一强制旋转。文件、笔迹及撤销历史共用原实现，不复制第二套页面。

方向调整后的最终官方预览再次成功，主包与 6 分包共 2808124 字节；主项目运行时空白板 ready=true、方向 landscape。签署文件现场夹具一度因后置替换 API 未更新已解构的请求函数而显示失败，改接隔离预览后 595×842 文件加载成功；这是测试注入问题，不能据此修改或绕过生产步骤授权。原生页面截图不等于实体设备触控验证。

实际模拟器发现强制横屏后平台仍报告 54px 竖屏状态栏，胶囊已经位于 top=8px，导航错误保留 98px；现以实际胶囊纠正失效状态栏数据，横屏顶栏为 48px，正常竖屏不变。签署页局部覆盖全局卡片强制 padding/margin，工具和图层改为互斥抽屉；纸张外有独立蓝色边框，不改变触点坐标。空白板原来固定 800×400，横屏宽视口只留下中部窄纸张；首次按实际可写视口确定尺寸，并在附件草稿中保存，旋转、导出、重进及旧历史保持原比例，PDF 原页尺寸不变。

人员跳转两端复用共享组件，审核、验签、评分、场地及日程只用可靠关系标识；普通端按通讯录逐人逐岗授权，管理端独立复核人事读取权限。点击前重新判权，隐藏和换角色丢弃迟到结果；历史岗位可关联同一自然人的当前可见岗位，不能靠姓名匹配或暴露隐藏岗位。每批最多 100 项串行解析，不缓存跨请求权限，不读取补充资料值。目标详情仍独立授权。

检查：ui-navbar-test 新增旧竖屏指标和正常零状态栏用例；auditSigningCanvasLoad 覆盖新空白板铺满、重进尺寸与旧历史兼容；personLinks、contactDirectoryComponent/Routes/Integration 覆盖批次、迟到、撤权、同名和历史岗位。最终签署 54 项浏览器、人员/场地 42 项浏览器及 87 项视觉检查通过；隔离 HTTP/MySQL 签署回读与最终 PDF 验签通过。官方微信主包和 6 个分包预览成功，共 2807954 字节。主项目模拟器实际横屏连续书写、勾选保存和确认返回，导出 PNG 数据 URL 为 45902 字符；本次现场保存使用隔离接收器，不冒充数据库持久化，数据库验收单独记录。手机与 Pad 实体触控未完成现场验证。用户仅授权针对性检查，不运行完整 CI，不自动发布微信正式版；生产结果按最终提交另记。

### 2026-10-23：签署横屏工具栏挤占文件区域（开发者工具实际操作）

实际旋转 iPhone 15 Pro 模拟器发现，工具栏仍纵向堆叠四行，文件大部分落在首屏外。签名组件新增工具容器，宽度至少 800px 的短横屏将工具并排为两列；最小高度按整个工具容器测量，不重复累计同一行。竖屏保持原布局，不改变文件相机、笔迹或审批接口。auditSigningCanvasLoad.test.js 增加并排工具高度检查。

主项目重新编译后，以鼠标实际完成空白板落笔、勾选保存并确认返回，以及 PDF 预览横屏 16 倍落笔、所选签名黑色改红色和撤销恢复黑色。使用隔离运行时附件与保存接收器，未向生产签名库或审批记录写入测试数据；保存请求接收不等同数据库持久化验收。手机真实触控、双指缩放、Pad 两种方向未完成现场验证。发布及正式微信版本状态另行记录。

追加持久化验收：空白板实际鼠标书写并勾选保存，运行时请求转接至本机原 auditSignature 路由及独立 MySQL 库，成功保存 1 条、46663 字节 PNG。新数据库连接读取与接口重新读取均逐字节匹配页面提交图片；退出并两次重开签名库显示同一图像。实际界面还发现数组内容已更新但长度条件仍显示空状态，改为列表与 hasSignatures 同批更新、互斥分支渲染；冷编译后确认签名正常显示且无空状态。auditBlankSignature.test.js 增加非空转空回读检查。测试传输仅运行时注入，生产代码无测试地址或测试身份。

### 坑 95：业务状态已经变化，旧通知仍逐条堆积

旧通知仅检查收件人与保留周期，没有按当前轮次、处理步骤或业务状态失效。现将当前业务判断用于相同的列表和计数 SQL；审核以业务事件而非到达时间判断，覆盖乱序投递。场地、人事、公示、评分和日程同步检查业务状态，新增类型在发件箱和落库均要求登记策略。自动隐藏保留历史和自然人永久删除回执；事务版本变化使多进程缓存失效。

notificationDismissalIntegration.test.js 在隔离 MySQL 双次迁移并通过真实 HTTP 验证删除、重投、审核轮次、场地取消、人事重审、公示撤回、日程改期/退出/结束；notificationActiveScoring.test.js 覆盖多岗位未完成、完成及截止边界。未在生产写入测试通知，本轮只做针对性检查，不运行全量 CI。

### 坑 96：空白签名入口被直接书写替代，手机坐标与缩放限制影响书写

恢复独立空白签名板和可选保存，失败及空白确认保留笔迹，返回成功后才添加材料。两端上限 16 倍，双指缩放保持焦点；原生 CanvasTouch 的 x/y 先按实际 rect 转为视口坐标，禁止经验补偿。连续曲线经过采样点，使用固定宽度圆头笔；已放置签名可改色并撤销恢复原色，印章不改色。手机横屏开放旋转并采用文件/工具分栏，尺寸变化同步像素缓冲和等比相机。

auditBlankSignature、auditSigningInteraction、auditSigningCanvasLoad、auditSigningResolution 专项覆盖保存失败/重试/离页、改色撤销、16 倍焦点及 3 档 DPR×3 档缩放×3 档笔宽。auditSigningIntegration 实际 HTTP/MySQL 签署回读验签，核对原 PDF 内容流、元素及文件不被整页栅格化。最终签署/身份卡 66 项浏览器回归、87 项视觉检查通过，包含 844×390 横屏滑条和像素比例检查。官方微信主包和全部 6 分包预览成功，共 2785857 字节；手机及 Pad 实体触控未完成现场验证，不等于微信正式版发布。

### 坑 97：身份核验页缺少卡面层次，管理身份和时钟展示不一致

两端公开核验页采用凭证头、有效状态、核验时间和岗位信息分区；本人卡使用共享 Hero，管理员明确为深色。当前时间每秒本地刷新，页面隐藏清理定时器，不产生网络轮询；核验时间仍取服务端检查时刻。identityCardPage.test.js 及 identity-card.spec.js 覆盖定时器清理、匿名刷新、管理员深色及无额外请求。视觉检查不构成身份密码证明，实体手机/Pad 未完成现场验证。

### 坑 94：通知按收件身份物理删除，跨端副本及重投可能再次出现

旧deleteById/deleteAll物理删除notifications，只影响某个收件身份且移除事件去重回执；没有自然人级删除记录。相同事件的其他管理身份副本仍可见，删除行后再次投递可重新写入。旧测试只验证DELETE的收件范围，没有跨身份删除、重投及持久隐藏用例。新增notification_dismissals，以认证自然人和组织内归一化事件摘要保存永久删除；保留投递行，读取与计数统一排除删除记录，后续新事件不受影响。3个事务触发器同步失效跨进程结果缓存。

notificationDismissalIntegration.test.js在隔离MySQL安装完整缓存触发器及两次新迁移，真实HTTP删除后回读，覆盖普通/管理员/新岗位、重投/清理后重投、他人与组织隔离、新轮次与旧键、全部清空、未读、越权、失败回滚及重试。小程序删除后重新加载同事件副本；网页补齐可见轮询和后台返回刷新，旧请求不能离页写回。36项门户/消息浏览器检查通过，其中6项覆盖另一设备删除后的同步；消息Model/路由/前端和性能/安全/兼容/注册专项通过。主项目微信主包与6分包真实编译2709198字节成功。用户明确仅针对性检查，不运行全量CI；实体设备未完成现场验证，不自动发布微信正式版。

### 坑 93：扫一扫遗漏小程序码类型，未覆盖原生路径与版本内导航

门户 scanType 仅包含 qrCode/barCode，遗漏微信官方定义的 wxCode；此前检查只模拟普通二维码 result，不能证明小程序码识别可用。坑89所述未确认原因已由本次参数核查补充：显式允许 wxCode，保留相册入口。微信返回的本站白名单 path 使用 navigateToTrustedRoute，在当前代码包内打开，不调用 navigateToMiniProgram，不借外部链接重新打开正式版；未知路径不自动跳转。

portal-scan-startup-test.js新增开发版、体验版、正式版三种环境的 WX_CODE 回调，覆盖路径有无起始斜线、scene及扫码参数、其他已注册页面和未知路径；保留标准核验二维码精确域名检查。生成码仍按当前运行环境传 envVersion；微信外部扫一扫的启动版本由码的 env_version 决定，与小程序内页面导航不同。专项运行、兼容、页面注册及模板检查通过；真实微信编译另行记录。手机原生相册识别未完成现场验证，不能把模拟回调当成实际识别成功。服务器同步不能更新已有小程序代码，必须重新生成预览或上传体验版；不自动发布微信正式版。

本轮主项目官方微信预览编译成功，主包及6个分包合计2709132字节。仅小程序逻辑、测试和文档变化，不运行全量CI，无数据库迁移，微信正式版未发布。

### 坑 92：身份码白底写进图片，透明码缺少浅色承托

最终按用户要求取消码图所有独立背景：两端图片表面不再声明background，直接透出外层身份卡原有渐变。浏览器断言图片背景图为none、背景色alpha为0，并验证切换小程序码后仍保持透明；三个尺寸直接解码实际页面截图成功。9项浏览器检查、87项视觉检查、12组解码及微信主包和6分包2709173字节编译通过。以下浅蓝独立底板记录为已被本次替代的历史尝试；不再恢复。实体微信扫码仍未现场验证。

后续视觉修正：透明图片下的近白底板仍像白底图，两端改为#dbeafe到#eff6ff浅蓝渐变，网页复用现有选中表面令牌，两种码使用同一显示表面。原图透明像素、码点、尺寸和静区不变。12组尺寸/浅底解码及3档实际浏览器截图解码通过；9项页面回归、87项视觉检查和微信主包及6分包编译2709224字节通过。仅前端样式和测试，无后端运行变化，不运行全量CI；微信手机原生扫码和Pad实体尚未现场验证。

标准二维码原生成参数使用不透明白色，小程序码未传透明底选项。改为标准码白色区域alpha=0、黑色码点alpha=255；微信请求固定is_hyaline=true、auto_color=false及纯黑线条，不抠图、不改码点或令牌。两端图片显示区域保留独立浅色背景，原图查看和保存保持透明PNG原字节。

identityCardCode.test.js验证透明与黑色像素、1024/256/240像素和3种浅色背景共9组实际解码，并验证微信请求参数。隔离数据库真实生成回读与权限失效检查通过；9项浏览器检查使用透明码，直接解码页面扫码区域截图；87项视觉检查及主项目微信主包与6分包编译2709221字节通过。仅针对性检查、不运行全量CI、无迁移；微信原生识别与实体手机/Pad未完成现场验证。

### 坑 91：身份卡私有卡头偏离共享 Hero，核验成功仍显示重试

身份卡曾为凭证样式复制独立深色头部，并在UI检查中加入例外；核验页按钮只按公开模式选择文案，没有判断成功状态。两端本人卡直接使用共享workspace-hero/WorkspaceHero，取消检查例外，保留原资料和双码区；状态移到资料区。公开核验采用浅蓝盾牌结果头，依次显示核验结果、被核验人姓名及状态，组织岗位在下方，不挂载读取当前查看者的Hero。有效时显示刷新，失效或失败时显示重试。

9项三档浏览器检查覆盖共享Hero、角色切换、至少8px卡片间距、无横向溢出、双码和原图入口、有效刷新后失效及失败保留资料。87项视觉取值、严格UI、语言、兼容、注册、模板及小程序页面运行检查通过。只做针对性检查，不运行全量CI，无数据库迁移；微信正式版未发布，手机及Pad实体未完成现场验证。

最终主项目微信主包及6分包编译2709173字节成功。提交检查补入此前只在本地生成、但身份卡原图功能已引用的org分包fileIO及其语言副本；内容由共享同步生成，包资源检查确认231个上传JS无未使用文件。文案质量工具仍报告1366条存量建议，未声称全仓清零。

### 坑 90：周期活动详情仅平铺文字，日程与规则入口各自维护布局

普通端、管理端原本用数行detail-row直接渲染，活动名、场地、占用时间和重复规则缺少层次。新增分包内venueActivityDetail与网页VenueActivityDetail，全部活动详情入口复用活动摘要、场地标签、时间区和规则区；原数据来源、时区格式、占用计算、规则保存及弹窗关闭不变。样式仅在新组件内，长值自然换行，正文继续使用原弹窗滚动区域，不新增固定高度。

45项日程及规则浏览器检查通过，覆盖详情、四个时区、保存回读、关闭及原审批配置；三档截图及无横向溢出检查通过。87项视觉取值检查、严格UI、控件、按钮、滚动、键盘、页面注册与全部64个模板编译检查通过。主项目官方微信主包与6分包编译2708744字节成功。仅前端变化，无迁移、不运行全量CI；实体手机、Pad竖屏和横屏未完成现场验证。

### 坑 89：身份卡仅有小程序码，相册识别失败后没有替代路径和原图入口

用户手机工作台扫一扫从相册选择身份卡提示未发现小程序码。真实调用微信成图接口得到完整430像素图片，尚未取得现场失败图片或重现原生识别，不能将scanType误判为原因。补同令牌标准核验二维码并默认展示，保留1024像素小程序码切换；统一文件输出接口提供原图查看/保存。门户只接受本站精确核验URL，不接受仿冒域名和非法令牌。卡面改为品牌凭证头、姓名状态、组织岗位与独立码区，删除冗长提示，不把纹理当成密码防伪。

identityCardCode.test.js真实解码1024及缩小256像素PNG；identityCardIntegration.test.js从实际HTTP响应解码令牌、核验并检查冻结、失效和公开字段；页面测试验证双图文件清理与切换；portal-scan-startup-test.js检查核验URL及仿冒域名拒绝。9项浏览器检查、真实微信全包编译2706706字节及UI/语言/权限相关针对性检查通过。未运行全量CI，手机相册识别与Pad实体未完成现场验证，微信正式版未发布。

### 坑 88：匿名身份核验不能复用完整人员资料，也不能把旧码当作当前身份

新增身份卡时，公开接口必须使用独立白名单，仅返回姓名、组织、当前岗位和状态；随机码只存摘要，24小时到期，每次核验重新读取原账号与原工作角色，冻结、离任或岗位失效不回退到其他身份。生成微信图片前后均检查权限，图片失败不写记录。PNG和JPEG按实际字节识别，小程序不依赖Buffer/atob；隐藏页面清理图片并丢弃迟到响应。Hero空白区进入身份卡，原工作角色按钮隔离点击。

identityCardIntegration.test.js通过隔离MySQL双次迁移、真实HTTP生成保存回读、匿名核验、公开字段白名单、跨组织、篡改、过期、冻结、岗位撤销及生成失败检查。identityCardCode.test.js覆盖微信请求参数、并发凭据复用与图片格式；identityCardPage.test.js覆盖开发版环境参数、匿名入口、离页和迟到响应。身份卡与门户共39项浏览器检查通过，身份卡9项最终复验通过，手机尺寸截图已检查。微信官方API使用测试替身，不能称为真实成码或手机扫码通过；最终微信编译、生产部署和微信正式版发布分别确认。本轮只做针对性检查，不运行全量CI，实体手机和Pad两方向未完成现场验证。

### 坑 87：联系人详情逐行分隔且电话操作只有文字，资料缺少层次

详情原来把全部字段排在同一张卡里，靠横线区分；电话使用文字按钮，缺少逐字段图标复制。两端改为姓名岗位摘要与独立资料卡，电话卡浅蓝强调，拨号和复制使用同源 SVG 图标；字段为空不显示动作，长值允许换行，Pad 两列。图标保留无障碍名称和标准控件点击面积，不改变详情授权及按需读取。

12项通讯录浏览器回归通过，新增三档图标资源加载、无按钮文字及至少40px点击面积检查，并检查手机截图。严格UI、按钮、控件、兼容、页面注册通过；主项目微信主包与6分包真实编译2686963字节通过。只改前端，不运行全量CI，无数据库迁移。实体手机及Pad两方向未完成现场验证，微信正式版未发布。

### 坑 86：通讯录首屏展开所有资料，纵向按钮被撑高，规则选项缺少边框

原接口一次读取所有可见岗位的补充资料，列表把资料及逐字段复制全部渲染；组件直接按钮继承 flex 尺寸，纵向布局导致异常增高。人员共用部门大卡，规则范围选项全部展开且依赖未被组件正确继承的样式。原测试验证了资料权限和操作，没有检查列表是否仅含基础信息、按钮最终尺寸及展开前状态。

修复：两端使用部门标签和独立人员卡片，列表不查询补充资料值，点击后单人读取且重新授权；一个复制入口放在详情。详情键绑定查看者组织/工作角色/岗位，不暴露人员主键，撤权和角色变化不能继续读取。规则筛选默认折叠并显示选择摘要，明确设置边框、圆角、浅蓝选中及自然按钮高度，保留多选规则。

验证：contactDirectoryIntegration.test.js 覆盖轻量列表、详情逐列权限、篡改/跨组织/换角色/撤权拒绝与 1000 人规模；contactDirectoryComponent.test.js 覆盖真实参数、慢详情、返回丢弃迟到结果和隐私清理；contact-directory.spec.js 检查首屏无详情请求、单一复制入口、失败重试、选项边框圆角与折叠保存；补齐两端搜索放大镜，并验证三档图标垂直居中及文字间距不少于8px。通讯录、本人资料及页签间距共30项浏览器检查通过，87项三档视觉取值通过，严格UI/兼容/模板/控件/语言/权限/性能检查通过。本轮主项目微信官方预览主包及6分包编译通过，共2681892字节。内置浏览器实际打开本地模拟通讯录和详情，卡片、电话号码和复制入口正常；手机与Pad实体未完成现场验证，未将局部数据库耗时称为1秒首屏达标。按用户要求只做针对性检查，不运行全量CI，不自动发布微信正式版。

### 坑 85：仅横屏吸顶的页签在手机上被相对定位偏移压住内容

工作台 tabs-card 只在宽度达到 900px 时使用 sticky，但 WXML 在所有设备内联设置导航高度加 16px 的 top。手机和 Pad 竖屏仍是 relative，页签移动而原文档流占位不变，因此本人资料、通讯录及同一工作台的评分页签与首卡重叠。原导航检查只验证存在导航补偿，未核对各断点最终 position 与相邻卡片矩形。

修复：高度改为 CSS 自定义属性，仅横屏 sticky 规则读取；普通布局 top:auto，保留原有卡片间距，不添加空白占位。同类扫描另发现评分横屏键盘 top 固定为 24px，遗漏自绘导航栏；现按导航实际高度与卡片间距计算吸顶位置和可用高度。场地表头、CSV 表头及模板底部操作位于自己的滚动容器内，不额外叠加页面导航高度。

检查：web/tests/e2e/navigation-spacing.spec.js 加载实际 WXSS 及模板中的页签属性，核对 390/768/1280px 下本人资料、通讯录、评分、结果首卡的间距，滚动后横屏吸顶位置，以及评分键盘避开导航。另检查网页本人资料/通讯录来回切换的间距。此测试为浏览器解释原生样式，不能冒充微信设备运行；主项目微信真实编译及实体手机、Pad 两方向现场结果单独记录。

2026-10-19：15 项新增布局测试、24 项原有通讯录/本人资料/评分键盘浏览器回归通过；严格 UI、导航、控件、滚动、键盘、兼容、注册、62 个模板生成和语言副本检查通过。用户确认主项目本轮手动预览成功生成二维码且间距正常，官方 CLI 当时仍停在 Preview，不记为 CLI 成功。实体手机、Pad 竖横屏未由助手完成现场验证；没有后端和数据库变更，不运行全量 CI，不自动发布微信正式版。

### 通讯录新增功能防回归：多条规则不能交叉扩大资料列权限

通讯录规则必须逐岗位匹配、逐人逐列合并，不能先合并所有可见人再统一应用全部列。当前岗位与被查看岗位分别使用单个岗位元组；同名人员不得建立关联，无效条件及删除后的空人群不得变成全员。

实现采用独立规则表与独立管理权限，服务端返回前过滤，配置候选不携带学号或资料值。删除人员前列出通讯录规则引用，事务内清理并停用空规则。客户端隐藏/角色变化清空私有结果，失败显示重试，保存与回读显示标准加载反馈。

检查：contactDirectoryPolicy.test.js、contactDirectoryIntegration.test.js、contactDirectoryComponent.test.js 与 web/tests/e2e/contact-directory.spec.js。分别验证规则算法、隔离数据库写入回读、真实小程序参数与迟到请求、浏览器三档操作。实体手机/Pad 现场验证和微信正式版发布单独记录，不能以这些测试替代。

本轮微信官方主包与 6 个分包预览编译成功（2668572 字节），新增 9 项浏览器操作测试通过。完整 CI 首次发现旧审核模板提交矩阵只加载历史建表与审核迁移，字典删除读取通讯录引用时缺表；补入本轮通讯录迁移后，六类原业务新增/编辑/回读/删除矩阵与通讯录引用保护验证通过。未降低生产引用检查，完整 CI 按新提交重新执行。

人员删除模型的旧单元测试还需显式提供数据库模块替身及通讯录表探测结果，避免新增引用扫描在纯单元环境加载真实连接池。真实通讯录引用扫描和清理继续由隔离数据库测试覆盖，不以替身结果代替持久化验证。

### 坑 60：整套语言镜像进入主包，产生大量主包未使用 JS

原因：共享语言同步把网页专用 web.js、三个退役语言模块和分包专用文案一起镜像进主包；原检查只确认副本一致和路径可解析，没有从真实入口核对上传归属。公共业务组件及工具也有相同问题。

修复：网页专用和退役文案不再生成小程序副本；按 app.js、主包页面、全局组件及分包页面的真实依赖分配上传资源。仅分包使用的公共组件、工具和文案由唯一维护源生成分包副本，维护源逐文件排除上传，引用指向同包或真实共用的主包模块；不增加虚假 require，不关闭微信质量检查。详见 docs/miniprogram-package-resources.md。

检查：scripts/miniprogram-package-resources.js 已接入共享同步检查，拒绝主包未使用 JS、无入口 JS、被排除依赖、跨分包引用和不同步副本。server/test/miniprogramPackageResources.test.js 覆盖两分包共用、组件注册、注释伪引用、动态 require 拒绝、文案原样复制、篡改拒绝和归属变更恢复。原 UI、组织生命周期、页面注册和微信真实编译仍须通过，不以静态图代替实体设备现场验证。

## 这份文件怎么用

这里记的都是真实发生过的毛病，以及现在靠哪个检查脚本或哪条规则把它挡住。动手改东西之前先翻一遍；如果这次又出现新的毛病，改完必须回到这里补一条，并补上能拦住它的检查。**没登记的修复算没做完。**

跟用户汇报时的用词要求见 `docs/report-style.md`（不要把“门禁、兜底、口径”这类内部说法直接说给用户听）。

两条通用要求：

1. 改完必须跑与改动范围匹配的检查脚本（见文末清单）；脚本通过不等于现场通过。
2. 涉及布局、滚动、键盘、动画的改动，必须在手机、Pad 竖屏、Pad 横屏上实际点一遍；做不到就要在交付说明里写明“这一步没做”。

## 一、界面上的坑

### 坑 1：滚动容器没有固定高度，列表滑到底不加载、弹窗拖不到底

你会看到什么：人事成员目录只显示前 50 个人（实际 785 个人），怎么往下滑都不出新的人；长弹窗里的内容拖不到底，最后一行被切掉。

为什么：微信的 `scroll-view` 只有在高度被限定住时才会自己滚动。之前为了修“弹窗拖不到底”，把几个滚动容器的高度限制去掉了，容器就跟着内容一起变高，内部没有可滚动空间，“滚动到底”这个事件永远不会发生。

现在靠什么防止再发生：
- 必须跑的检查：`node scripts/dialog-scroll-contract-audit.js`（长列表弹窗必须有固定高度）。
- 必须跑的检查：`node scripts/hr-profile-layout-test.js`（滚动到底的处理函数不能是空的；容器没有固定高度的页面必须注册页面的 `onReachBottom`）。

怎么判断又犯了：新做的分页列表，滑到底有没有反应。

### 坑 2：弹窗关掉之后，页面有一部分不能用

你会看到什么：警告、确认这类弹窗弹过一次之后，页面有一块滚不动、点不动。

为什么：页面靠“某个弹窗开着”这个开关来禁止页面滚动（`page-meta` 的 `overflow: hidden`）。开关没被关回去，页面就一直不能滚。

现在靠什么防止再发生：必须跑的检查 `node scripts/dialog-keyboard-audit.js`——每个这类开关都要有写回 `false` 的地方；带输入框的弹窗页面必须声明 `dialogLockKeys`，并在页面卸载时统一关掉。

### 坑 3：键盘弹出来，页面被顶偏，弹窗和按钮错位

你会看到什么：点输入框、手机键盘弹起，整个页面往上跑，弹窗和底部按钮跟着错位，甚至够不到；手机上（尤其鸿蒙）最明显。

为什么：输入框默认会让整个页面上移，而弹窗固定在屏幕上、不跟着走。全站 87 个输入框、23 个多行输入里，当时只有 1 个关掉了“整页上移”，所以必然错位。

现在靠什么防止再发生：必须跑的检查 `node scripts/dialog-keyboard-audit.js`——弹窗里的输入框必须写 `adjust-position="{{false}}"` 并带 `cursor-spacing`；带输入框的弹窗页面必须把键盘高度写进 `page-style`，由 `app.wxss` 让弹窗缩到键盘上方，被挡住的字段靠弹窗自己滚动看到。

### 坑 4：控件被切掉、看不到底、把高度写死

你会看到什么：最下面一格被挡住、勾选框看不见、文字被截断、按钮文字不居中。

现在靠什么防止再发生：必须跑的检查 `node scripts/ui-control-completeness-test.js`、`node scripts/ui-audit.js --strict`、`node scripts/button-alignment-test.js`。不允许写死高度把内容切掉，不允许用一行文字冒充完整的选择框，也不允许把会变化的内容写成固定值。

### 坑 5：文案毛病（写死在代码里、短句、说错对象、把内部词给用户看）

现象举例：“请稍后重试”这种没有对象的短句、“字段”这类内部说法出现在界面上。

现在靠什么防止再发生：必须跑的检查 `node scripts/user-visible-copy-audit.js --strict`、两个 `--strict-localization`、`--strict-guidance`、`node scripts/copy-quality-audit.js`。文案要一条一条按语言习惯改，不许用脚本批量替换。

## 二、服务端和数据上的坑

### 坑 6：启动时的数据检查把全站打成 502

你会看到什么：2026-10-03 12:29:28 到 12:39:33，全站 502 共 226 次，手机提示“暂时无法登录”；自动回滚也起不来，服务停在维护状态。

为什么：管理员表里有一条记录没有对应的有效权限记录。服务启动时会检查这件事，检查不过就拒绝启动。

现在靠什么防止再发生：这类“只是显示用的记录对不上”的问题，启动时先自动补一次；补不上只记一条警告、不让服务起不来。只有真正的结构问题（缺列、缺表）才允许拒绝启动。历史脏数据由迁移文件 `server/db/deploy/*_admin_grant_legacy_link.sql` 一次性修好，迁移记录可查。

### 坑 7：在小程序里正常新建超级管理员，留下一条没有对应权限的记录

你会看到什么：当时看不出问题，下一次重启就触发坑 6，全站停服。

为什么：权限表有一条唯一约束（同一个人 + 同一个组织只能有一条）。写入撞上这条约束时，代码只更新了人、组织、等级，**没有把新记录挂上去**，新记录就永远没有对应权限。

现在靠什么防止再发生：
- 写入语句撞上约束时，必须把关联字段一起更新（`legacy_admin_id = VALUES(legacy_admin_id)`）。
- 必须跑的检查：`server/test/adminGrantLegacyMapping.test.js`（覆盖写入、启动自补、迁移三件事）。
- 每次新建或修改管理员之后，“没有对应权限的记录数”必须为 0，查法：
  `SELECT COUNT(*) FROM admin_info ai LEFT JOIN admin_grants ag ON ag.legacy_admin_id=ai.id AND ag.status='active' WHERE ag.id IS NULL`。
- 一个已确认的事实：管理员表里“学号 + 组织”是唯一的，所以同一个人在同一组织不可能出现两条记录，这个毛病只会表现为“没有对应权限”。

### 坑 8：一升级就停服

你会看到什么：只要有服务端改动，升级就伴随停机。当天 294 次失败里，285 次来自故障和重启窗口。

现在靠什么防止再发生（都写在 `server/scripts/deployProduction.sh` 里）：
- 不破坏结构的迁移（加列、建表、建索引、回填数据）在服务运行时执行，只多做一份一致性备份，不停进程、不进维护状态。
- 破坏结构的迁移（删表删列删数据、改名、改字段类型，或文件里写了 `-- @destructive`）和时间体系切换，才进维护窗口。
- 切换流量之前，先在另一个端口把新版本跑起来、连上迁移后的数据库、访问健康检查；不通过就放弃这次发布，线上完全不受影响。
- 切换用 PM2 的滚动重启（两个实例轮流换）。
- 在线发布失败时，滚动切回旧版本，不停进程、不回滚数据库。
- 只改前端的发布不许重启进程。
- 实测结果：14:39 和 15:53 两次服务端发布，失败请求都是 0 条。

### 坑 9：依赖漏洞公告让 CI 失败

现象：npm 发布了 `braces` 的安全公告，CI 的依赖检查直接失败。

现在的做法：优先升级或换掉依赖（当时用 Node 自带的 `--watch` 替换了 nodemon，整条有问题的链路直接消失）。不许为新公告写豁免；只有“官方没有修复版本、而且这条代码在本项目里根本走不到”才允许豁免，并且要写清证据和到期时间。

### 坑 10：日期和时间

你会看到什么：数据库格式的日期（`Fri Oct 20 2006 08:00:00 GMT+0800`）迁移时不被识别；日期字段显示时带着时间和时区；我复盘时把时间整体说早了 8 小时。

规则：日期解析统一用 `miniprogram/utils/hrProfileDate.js`。日期字段只显示日期（`2004.08.31`），日期时间才显示到秒。数据库存的是 UTC 原始值，展示时按系统配置的时区换算，不许用设备本地时区。必须跑的检查：`node scripts/time-system-audit.js --strict`。查生产时间线必须看数据库原始值再自己加 8 小时，不要直接看程序打印出来的时间。

### 坑 11：超级管理员被显示成“无权限”

你会看到什么：超级管理员进管理端看到“暂无管理权限”，之后又变成一直“正在加载”。

为什么：判断权限的过程里有几处悄悄返回、错误被吞掉；判断“工作角色是否被切换”时连版本号一起比较，真机存储慢一点、版本号变了就被当成换了角色；权限数据在“组织信息还没存下来”时被整份丢掉。

规则：权限判断必须得出明确结果（有权限或没权限），不能停在中间状态；比较会话只看组织、角色、上下文和令牌，不看版本号；只有“确定知道当前组织、且和返回的组织不一致”时才丢弃权限数据；必须有超时保护和一次重试。

### 坑 12：人事资料以组织内为准

规则：成员资料、成员列表、本人资料都读当前组织的记录。跨组织只做复制迁移，源组织的数据保持不变。全局补充资料已经退役（归档后物理删除），不许再往全局写。

### 坑 13：账号、登录会话、设备识别

规则：口令和微信是同一个账号的两种登录方式。所有业务、权限、消息、附件都只用登录中间件给出的账号自然人和当前有效的工作角色来判断操作者，不许再用 OpenID、姓名、学号或客户端人员编号去查“现在是谁”。登录设备只看本地持久保存的安装编号的服务端摘要；保存不了时不许说“这是同一台设备”。冻结、恢复要求、离任、岗位失效对两种登录方式同时生效。

### 坑 14：保存和提交必须用真实参数回读

规则：修保存或提交，必须用真实的前端参数跑通一次，再把保存结果读回来确认。只验证“空参数会被拒绝”“语法检查通过”“函数存在”都不算验收。必须跑的检查：`node scripts/submission-reference-audit.js`（含 `--self-test`、`--inventory`）。

### 坑 16：换成自绘顶栏之后，页面底部多出一段空白、贴顶内容钻到顶栏下面

你会看到什么：页面滚到底还能继续往下拖一段空白；贴在最上面的提示条、Pad 横屏会吸顶的页签，往下滚的时候钻到顶栏下面被挡住；下拉刷新时看不到任何刷新中的反馈。

为什么：`app.wxss` 里 `.page` 的高度是 `min-height: 100vh`。用微信原生导航栏时，`100vh` 指的是“去掉导航栏以后的高度”；顶栏改成自己画以后，页面盖住整屏，`100vh` 变成整屏高度，再加上顶栏的占位块，底部就多出顶栏高度的可滚动空白。`top: 0` 的固定元素同理，现在是从屏幕最顶端开始算，正好落在顶栏下面。

现在靠什么防止再发生：
- 必须跑的检查：`node scripts/native-navigation-test.js`——每个页面必须声明自定义导航、注册并渲染 `<ui-navbar title="{{...}}">`、最外层容器写 `min-height: calc(100vh - {{navTopPx}}px)`，JS 里维护 `navTopPx`。
- 必须跑的检查：`node scripts/ui-navbar-test.js`——顶栏几何、标题、返回键、左侧槽位，以及顶栏层级必须低于全屏弹窗遮罩（顶栏 `z-index` 必须大于 50 且小于 98）。
- 规则：贴视口顶部的固定元素和页面级吸顶元素，`top` 要加上 `navTopPx`；用下拉刷新的页面给 `<ui-navbar refreshing="{{navRefreshing}}">`，因为微信自带的转圈动画会被顶栏挡住。

怎么判断又犯了：随便进一个页面，滑到最底看能不能拖出一段空白；往下滚的时候看贴顶的条有没有被顶栏吃掉。

### 坑 17：复杂弹窗贴在顶栏上，顶部的标题和关闭键点不到

你会看到什么：恢复码、认证码展示和评分详情这类较大弹窗，打开后顶边正好和最上面那条任务栏对齐，弹窗顶部的关闭键点了没反应；手机上尤其明显，鸿蒙机型几乎必现。

为什么：三件事叠在一起。一是弹窗外壳曾经用“顶部贴边 + 底部贴边”来撑高度，这种变体直接把顶边放在屏幕最上面；二是外壳的居中锚点是屏幕正中，高度上限只减掉了安全区，而安卓（含鸿蒙）在网页里读到的安全区是 0，减不掉真实状态栏的高度，于是弹窗越长顶边越往上跑；三是微信右上角那个原生胶囊按钮永远盖在页面最上层，弹窗标题行正好落在它后面就点不动。三套高度和定位规则互相覆盖，越改越乱。

现在靠什么防止再发生：
- 唯一几何来源：弹窗的位置和高度只在 `miniprogram/app.wxss` 里定义一次（`--ui-dialog-top-reserve` / `--ui-dialog-bottom-reserve` / `--ui-dialog-available`），页面和组件一律不得再写自己的 `top / bottom / height / max-height / transform`。
- 顶部安全线取三者最大值：页面写入的自绘顶栏高度、`状态栏 + 顶栏行高`、以及胶囊下沿兜底 `--ui-dialog-capsule-floor`（108px）。只靠前两者不够：页面写入的高度在弹层里不一定生效，安卓和鸿蒙读到的安全区又是 0，二者都会让顶边落到胶囊下面。胶囊下沿各机型最高约 91–97px，108px 这条底线保证任何机型都躲得开，第一版只让位到顶栏高度时用户仍看到“和右上角省略号有一点重叠”就是这个原因。
- 必须跑的检查：`node scripts/ui-audit.js --strict`——居中锚点必须是“去掉上下留白后的可用区中心”，裸 `top: 50vh` 和页面局部覆盖都会被判失败；弹窗里的 `calc(100vh - …)` 也会被判失败。
- 必须跑的检查：`node scripts/dialog-scroll-contract-audit.js`、`node scripts/dialog-keyboard-audit.js`——长列表仍有确定高度可滚，键盘高度仍然参与底部让位。
- 必须跑的检查：`node server/test/auditWorkflowContract.test.js`——外壳定位、按下不变形的契约。

怎么判断又犯了：打开认证码、恢复码展示或评分详情，看顶边有没有比任务栏再低一点；点顶部的关闭键能不能关掉；把正文拖到底看最后一行是不是完整露出来。

### 坑 18：免认证接口只加进一份清单，被组织上下文拦成 401

你会看到什么：网页版点“退出登录”，提示“请重新选择组织和工作角色”，登录状态清不掉；换浏览器重开还是原来的账号。同样的问题也会出现在任何新增的公开入口上——登录、认领、恢复这些老接口之所以正常，只是因为当初两份清单都补了。

为什么：服务端有两份各自独立维护的免检清单，一份在认证中间件（`server/src/middleware/auth.js` 的 `PUBLIC_PATHS`），一份在组织上下文中间件（`server/src/middleware/orgContext.js` 的 `ORG_CONTEXT_BYPASS_PATHS`）。新加的网页退出登录只补了第一份，请求过了认证却卡在第二份，处理函数始终没被执行。

现在靠什么防止再发生：必须跑的检查 `node server/test/publicRouteBypass.test.js`——它会核对“认证免检的入口必须同时免组织上下文”，并逐个调用两个中间件确认请求真的能穿过去；`/api/ping` 与 `/api/health` 因为在认证之前就已注册，单独核对它们的注册顺序。

怎么判断又犯了：新增任何公开接口后，直接不带凭证请求它一次，看返回的是接口自己的应答，还是“请先登录”或“请重新选择组织和工作角色”。

### 坑 19：网页的玻璃模糊静默失效，卡片看起来像普通白底后台

你会看到什么：网页的门户、消息、审核等页面卡片是平的白色块，没有小程序那种玻璃质感；同一套色值、同一套圆角，观感仍然差一截。

为什么：打包压缩把同一条规则里的 `backdrop-filter` 和它的 `-webkit-` 前缀写法判成重复声明，只保留了前缀那条；而浏览器读到的计算值是 `none`，等于模糊从来没生效。源码里两行都在，肉眼看不出问题，只有读浏览器算完之后的值才能发现。

现在靠什么防止再发生：必须跑的检查 `node web/scripts/parity-audit.mjs`——它用真实浏览器读最终生效的样式值（三档断点各 29 项），`backdrop-filter` 必须是 `blur(12px)`；样式里标准属性单独声明，前缀版本只放在 `@supports` 里。

怎么判断又犯了：打开网页门户，看卡片有没有玻璃模糊；或者在浏览器控制台执行 `getComputedStyle(document.querySelector('.card')).backdropFilter`，正常值应当是 `blur(12px)`。

### 坑 20：网页底部显示了当前登录组织，和小程序的固定品牌不一致

你会看到什么：小程序底部两行是"WHUSU智慧工作台""武汉大学学生会"；网页底部第二行却显示当前组织，线上成了"武汉大学第四十四届学生会"。

为什么：小程序底部第二行取的是语言库常量 `common.organizationName`（固定品牌），不是当前登录组织；网页一开始写成读取会话里的组织名，于是跟着数据库里的组织名变了。这是"取值来源搞错"，不是文案写错，所以文案审计拦不住。

现在靠什么防止再发生：网页底部（门户、登录、工作台、评分任务、场地管理）统一引用共享语言库的 `common.organizationName`；浏览器测试里加了断言——底部第二行必须等于语言库常量，且不得等于当前登录组织名。

怎么判断又犯了：用一个组织名与"武汉大学学生会"不同的账号登录，看底部第二行是否仍是"武汉大学学生会"；页面内"当前组织与工作角色"卡片显示当前组织是对的，两者不要混。

### 坑 21：两端各存一份文案，改一边就分叉

你会看到什么：同一个按钮、同一句提示，小程序和网页说法不一样（例如小程序"待办事项"、网页"待办"），或者改完小程序忘了改网页。

为什么：最初网页语言文件是另写的一份，和小程序的文案靠人工同步，必然走偏。

现在靠什么防止再发生：文案唯一来源是 `shared/locales/zh-CN/**`；`node scripts/sync-shared-modules.js` 校验两端副本逐字节一致（不一致直接失败），`node scripts/locale-align.js` 把网页语言文件生成为对共享库的引用，`node scripts/locale-single-source-audit.js` 拦截任何想在网页自存文案的文件；三条都已接入 CI。网页语言文件与业务代码里出现中文同样会被 `--localization-prefix=web/ --strict-localization` 拦下。

怎么判断又犯了：跑 `node scripts/locale-single-source-audit.js` 与 `node scripts/sync-shared-modules.js`，任一失败即说明又出现第二份文案；`cd web && node scripts/parity-content-audit.mjs` 会逐页列出两端说法不一致的条目。

## 三、环境上的坑

### 坑 22：网页顶栏把品牌、版本、岗位和操作挤成逐字窄列

现象：310px 浏览器内嵌窗口中，品牌、版本及右侧操作异常分行，页面出现横向滚动；场地页额外增加发起借用、审批历史顶层页签，偏离小程序的三个页签。

根因：网页自行叠加全局导航和冗余身份信息，品牌与按钮参与同一行压缩；页面装饰光斑带负水平偏移。此前视觉测试只校验颜色，没有测量文字行数和页面溢出。

修复：外壳按小程序 `ui-navbar` 使用标题与返回键；组织角色在共享 Hero 内按语义分行；场地页签恢复场地浏览、我的借用、待我审批；审批历史放回待我审批内。页脚字号与颜色直接对齐小程序门户。

检查：`web/tests/e2e/layout.spec.js` 在 310、390、768、1280px 测量单行顶栏、横向溢出与组织信息重叠，并点击返回；同时检查场地三个页签及无数据时的正确文案，避免把说明文案当空状态。`web/scripts/parity-audit.mjs` 核对三档最终样式。真实设备触控不能由这些模拟视口测试代替。

### 坑 23：网页把 HTTP 成功当业务成功，或语言对象取错层级

现象：审批被服务端拒绝仍可能提示成功；通知目标打不开却先标已读；本人补充资料不能填写；场地历史详情用 `bookingId` 请求并读取不存在的 `booking` 返回字段。借用未开始却显示使用中。

修复：改动动作显式核对业务状态；审核通知详情加载成功后才提交一次性已读回执；本人资料按模板类型保存并回读，复用 `home.text` 文案；历史详情使用 `id` 和 `detail`；借用展示按开始与结束时间区分已通过、使用中、已完成。

检查：`web/tests/e2e/repair.spec.js` 覆盖业务拒绝、详情失败保持未读、真实字段形状的模拟保存回读和历史详情；`portal.spec.js` 覆盖正常通知跳转。浏览器模拟响应不等于生产写入验证，生产只读。

### 坑 24：网页独立发布仍触发服务进程重载

根因：部署脚本只区分“server 与 web 都没改”和“需要完整部署”，缺少网页单独切换分支。

修复：服务端运行文件未变化时，仍执行构建、密钥与迁移检查，确认没有待执行迁移后只切换静态目录；核验公网入口与构建文件一致，失败只回退目录。`server_sha` 保留实际服务进程版本，`web_sha` 与 `repository_sha` 记录网页发布版本。网页分支不清理旧 release，避免删掉正在运行的进程目录。

检查：`server/test/frontendDeployment.test.js` 执行成功、迁移阻断、静态验证失败、目录回退四种替身流程；`deploymentAutomation.test.js` 与 Bash 语法检查继续执行。线上还须核对 API、Worker、备份 PID 与重启次数均未变化。

### 坑 25：待审批申请被送到审批历史接口，无法查看或处理

根因：网页待审批页只有一个历史详情跳转，没有迁移小程序的原地详情与审批窗口，也遗漏当前岗位、流程编号、下一步指定岗位和处理后回读。

修复：使用三段 GlassDialog 原地展开；通过、驳回复用小程序相同接口与参数，只有当前可处理岗位显示操作；下一步候选从专用接口获取，复用网页 PersonnelPicker，一岗一卡，确认后写回；业务失败保留输入，成功重新读取服务端待办。共享流程卡按流程编号及步骤匹配历史，展开白色玻璃层。窗口关闭恢复背景滚动和键盘焦点。

检查：`web/tests/e2e/venue-approval.spec.js` 覆盖三个设备尺寸的模拟成功回读、指定岗位、业务拒绝后重试、错误岗位只读及关闭恢复滚动。未向生产写入测试数据；真实触控设备未完成现场验证。

### 坑 26：借用申请被简化成独立日期时间表单，遗漏小程序流程

修复：场地页原地打开共享三段窗口，恢复事由快捷选择、同日借用、空闲与占用条、时间选择与快捷时长、可选流程、首步岗位指定；旧 create 地址使用同一窗口。时间选择检查开放时段、已有借用、活动、当前时间及开放/截止范围，非法输入恢复原值；提交仍使用小程序相同的系统时区墙上时间格式。成功后回读借用列表。

检查：`web/tests/e2e/venue-booking.spec.js` 使用真实字段形状的模拟响应验证三档设备的提交回读、首步岗位、占用冲突拒绝、非法时间恢复与旧地址关闭。时间输入恢复小时/分钟分格、数字键盘、选中替换、退格先取消选中、小时两位后跳分钟及非法数字禁用；拖动标签恢复上下箭头。周日程已另补七列时间表、切换周与占用/活动详情，`venue-schedule.spec.js` 验证权限隐藏、墙上时间不重复换算、选定空闲时间带入表单，以及日期标题不被左右按钮挤成多行。生产未写测试申请，真实触控设备未完成现场验证。

### 坑 27：网页更新后，已打开页面的后续跳转找不到旧脚本

现象：本地预览重新构建后，原先打开的页面仍引用旧的页面脚本；切换页面时文件已不存在。生产按目录切换也存在同样的资源生命周期问题。

修复：构建完成、切换目录之前执行 `scripts/retain-web-assets.js`，保留最近 5 个旧版本的哈希资源，累计不超过 128 MiB；新入口保持不变，资源同名但内容不同、路径越界或预算超限均阻止切换。首次启用时从保留的 release 中补齐旧资源，之后使用版本清单控制代数。

检查：`server/test/webAssetRetention.test.js` 验证 8 次连续构建、5 代上限、首次启用、入口不覆盖与越界拒绝；发布后还需直接请求上一版本的页面脚本确认可读。旧资源只含公开静态产物，不包含账号数据或登录凭证。

### 坑 28：门户通知等待待办、加载失败却显示空列表，确认层没有滚动恢复

修复：网页版门户同时发起两个独立请求，分别显示加载与失败重试；业务失败不再解释为没有记录，角色切换与离页后丢弃迟到结果。通知写入后重新读取结果，防止加载中的旧结果覆盖操作。通用确认层复用 GlassDialog，关闭和 Escape 都取消操作并恢复焦点及背景滚动；短确认窗口按照小程序 compact 尺寸，手机上限 320px、Pad 上限 600px；场地待审批页面隐藏时停止轮询。

检查：`web/tests/e2e/portal-reliability.spec.js` 挂起待办请求后验证通知仍可见，失败不显示暂无待办，原地重试成功；确认层 Escape 不触发退出请求并恢复滚动和焦点。三档浏览器视口验证不替代真实设备触控。

CI 补充：独立加载使通知更早出现，旧 `audit.spec.js` 用非精确“审核”匹配并取第一个按钮，误点名称中含“审核”的通知而非应用入口。改为精确匹配应用按钮；不扩大超时、不跳过检查。

### 坑 29：我的借用打不开详情，历史详情遗漏字段与后续审批进度

修复：我的借用恢复整卡打开详情、取消和结束操作隔离点击；审批历史恢复整卡进入详情，不再额外提供刷新按钮。两处共用 VenueBookingDetail，展示组织、借用人、历史岗位、部门、身份类别、职能组、说明和审批意见。审批进度取当前步骤与相同流程历史最高步骤的并集，不能把另一条并行流程的步骤计入。

检查：`web/tests/e2e/venue-detail.spec.js` 验证三档视口的详情打开、长正文滚动、操作隔离、关闭恢复滚动和两条并行流程的进度；`repair.spec.js` 继续核对历史接口参数。浏览器模拟接口不等于生产写入，真实设备触控未完成现场验证。

### 坑 30：人事资料拆成两张卡并遗漏本人学号，与小程序字段布局不一致

修复：基础资料与补充资料恢复同一张玻璃卡，姓名与本人学号同排，部门、身份类别和职能组独占完整行；模式与审核状态归回卡片顶部。移除多余的常驻刷新操作，加载失败保留原内容并提供原地重试；工作角色变化或离页后丢弃旧请求。

检查：`web/tests/e2e/profile-layout.spec.js` 核对三档视口的字段行列及保存后读取失败时保留输入、禁止重复保存、重试恢复；`repair.spec.js` 继续验证模拟保存回读。本人学号只在本人资料展示，未扩大其他业务的数据可见范围。真实设备触控未完成现场验证。

CI 补充：旧测试在卡片入场动画期间分三次测量字段坐标，前后帧位置变化导致同排误判。改为同一次页面求值读取全部矩形，保持原有 1px 对齐要求，不放宽误差、不关闭产品动画。

### 坑 31：场地通知丢失记录编号，打开列表后无法定位对应借用

修复：可信消息跳转保留小程序 `bookingId` 参数；我的借用读取成功并找到同一条记录后直接打开共享详情，再提交已读。记录不存在或读取失败时保留未读；回执同时核对目标页面、参数与工作角色。场地浏览与借用列表移除小程序没有的常驻刷新和重复发起入口，标题、借用按钮和品牌页脚复用小程序语言库；无有效岗位时浏览页直接禁用借用。

检查：`web/tests/e2e/venue-notification.spec.js` 验证精确记录详情、成功后已读和目标缺失保持未读；`layout.spec.js` 核对三个页签、原有标题与固定品牌；`venue-booking.spec.js` 保留原地借用成功链路。生产只读，真实设备触控未完成现场验证。

### 坑 32：权限目录读取错误字段，编辑失败却关闭窗口并提示成功

修复：权限目录按服务端 `list` 读取；列表、详情、保存均核对业务状态，加载失败保留最近内容并提供重试。编辑窗口复用 GlassDialog，失败保留选择，保存期间禁止继续切换；写入管理员账号权限时同步勾选可编辑的读取权限，只提交服务端标为可编辑的项，成功回读列表。权限项恢复小程序的分隔行，取消单项嵌套卡片；网页权限目录不展示或搜索他人学号。

检查：`web/tests/e2e/admin-permissions.spec.js` 使用实际响应字段覆盖打开、拒绝后重试、只提交可编辑权限、成功回读与关闭恢复滚动。测试全部使用隔离浏览器响应，生产不修改真实权限。真实设备触控未完成现场验证。

### 坑 33：管理员权限目录越界返回和展示他人学号

现象：权限目录和详情接口向普通授权管理员及超级管理员返回 `studentId`；小程序外卡展示并搜索该字段。此处不是人事成员管理，不属于学号可见范围。

修复：两个接口移除学号响应字段；小程序取消学号展示和搜索，搜索提示改为姓名或管理权限，并从共享语言库生成两端副本。本人资料及人事成员管理的合法展示不受影响。

检查：`server/test/adminPermissionPrivacy.test.js` 对真实 Express 路由发送请求，覆盖两类管理员的目录与详情响应无学号、跨组织详情拒绝、无权限与未认证拒绝，并执行小程序搜索函数确认学号不参与匹配。数据库以隔离替身提供数据，不访问生产。小程序兼容性、页面注册、模板编译与三端语言副本检查同时执行；真实触控设备未完成现场验证。

### 坑 34：场地操作套用通用列表横排，窄屏正文被按钮挤压

修复：对照小程序 `venueBooking.wxss` 的手机布局，场地卡片在手机上让操作独立位于正文下方，借用按钮恢复蓝色渐变主操作；我的借用在三个尺寸都将取消或结束操作放在正文底部，只有实际可操作时显示该行。

检查：`web/tests/e2e/venue-booking.spec.js` 与 `venue-detail.spec.js` 同一帧测量操作行与正文的位置，并检查借用按钮最终文字颜色及原有提交、取消事件隔离链路。三档浏览器视口检查不代替真实触控设备验收。

### 坑 35：管理入口指向本人页面，岗位字典只有名称没有维护操作

修复：管理门户按小程序传递评分、人事、基本设置、审核子应用；管理页使用相同的页签顺序，并从 `getMyAdminPermissions` 读取当前组织权限后决定可见项。旧认证地址归入人事信息，旧字典地址归入部门维护。部门、职能组、身份类别复用同一维护组件和原有九个读取、保存、删除接口，支持原地新增/编辑、失败保留输入、成功回读、删除前确认和被引用分类提示。读取失败保留已有目录并冻结修改，角色或页面变化使迟到结果失效。

检查：`web/tests/e2e/admin-dictionary.spec.js` 覆盖管理入口、权限页签、五项单行切换、实际表单参数、业务拒绝后重试、回读失败保留、删除取消与引用阻止；同时核对输入框和描述框的最终样式。动态接口清单为 `listDepartments/saveDepartment/deleteDepartment`、`listWorkGroups/saveWorkGroup/deleteWorkGroup`、`listIdentities/saveIdentity/deleteIdentity`，已逐项对照服务端参数。使用隔离浏览器响应，生产不创建字典夹具；其他管理页签仍有未实现项，不代表管理端全部完成，真实设备触控未完成现场验证。

### 坑 36：评分列表点击不能进入填写页，直接地址测试漏掉真实入口

根因：路由声明使用 `:id`，列表跳转却传入 `targetId`；原测试只直接访问填写地址，没有点击人员入口。列表读取失败同时显示无评分活动，填写失败没有原地重试；网页还遗漏小程序未提交分数的离页提醒。

修复：跳转与路由统一使用 `id`，请求仍传服务端要求的 `targetId`；读取失败显示原地重试，迟到响应不能覆盖其他岗位或其他评分对象。重新打开已评分记录使用同一填写界面，不额外显示旧记录提示；离页只在分数相对载入值确实变化时确认，恢复原值（包括数值等价的小数写法）或保存成功后解除。取消离页时保持当前浏览器标题，只有导航成功才更新标题。

检查：`web/tests/e2e/scoring-reliability.spec.js` 从人员列表实际点击进入，核对岗位、活动、题目分数与请求编号，保存后返回列表并再次打开读取同一分数；覆盖读取失败重试、离页取消保留草稿、恢复原值后直接返回。使用隔离浏览器响应，未向生产提交评分；自定义评分键盘、目录完整视觉及结果公示仍需继续对照小程序，真实设备触控未完成现场验证。

### 坑 37：网页评分缺少自定义键盘，切题焦点和固定定位容易失效

修复：评分填写恢复小程序的活动信息、评分人与被评分人双列、题目卡片、小计及汇总；复用原有提交文案，移除重复返回按钮。恢复快捷分值、数字键盘、上一题/下一题、收起展开与物理键盘导航。切题同步移动输入焦点，零分和未完成的小数输入保留；只读记录隐藏所有编辑入口。页面外壳不带保留变换的入场动画，避免固定键盘随长页面落到底部；Pad 横屏使用小程序已有的右侧键盘布局。

检查：`web/tests/e2e/scoring-keyboard.spec.js` 验证零分、自动切题、物理键盘焦点、小数与退格、末题可见、键盘固定位置、只读记录和快捷分值边界；`scoring-reliability.spec.js` 继续验证模拟提交后回读与未保存离页提醒。浏览器三档视口检查不等于真实触控设备验收，生产不提交评分夹具。

### 坑 38：评分活动只有占位页，旧删除提示与历史保护不一致

修复：管理端评分活动按小程序原地表单与活动卡片提供新增、编辑、设为当前、暂停恢复、确认删除；使用同一套五个接口，编辑不携带暂停字段，避免重置已有状态。业务拒绝保留草稿，成功回读；保存已成功但回读失败时禁止再次保存，切换页签仍保留待确认状态，重试成功后清空草稿。动作执行期间禁止页签、角色和路由切换。共享删除文案说明历史记录和公示会阻止删除，不再声称会删除评分记录。

检查：`web/tests/e2e/admin-activity.spec.js` 对实际表单参数执行模拟保存回读、拒绝后重试、页签草稿保留、确认取消、当前活动切换、暂停恢复、历史拒绝删除与成功删除回读；读取失败后跨页签重试不得重复创建。活动说明框与名称输入必须使用相同的玻璃样式，避免退回浏览器原生边框。生产不创建或修改评分活动，真实触控设备未完成现场验证。

### 坑 39：评分目录额外增加开始按钮，返回后人员卡被清空

修复：恢复小程序当前活动卡、三项统计、身份类别分组与整卡进入评分；同一自然人需要区分多个岗位时才展示岗位标签。活动详情使用原有 `getCurrentScoreActivity`，暂停、未开始和已结束作为业务状态展示。仅在评分目录与填写页之间保留目录组件，返回立即读取新状态，读取期间保留可见内容但禁止用旧状态进入；离开评分模块、退出或切换工作角色销毁保留内容，不写本地存储。

检查：`web/tests/e2e/scoring-directory.spec.js` 覆盖分组、计数、整卡键盘进入、岗位标签、挂起刷新时保留列表及离开模块后重新读取；`scoring-reliability.spec.js` 继续验证模拟保存和回读。三档浏览器视口已检查，真实触控设备未完成现场验证；结果公示及评优名单仍未补齐。

### 坑 40：权限开关退化成小复选框，人数与横屏目录布局偏离小程序

修复：权限组选中和单项授权复用 `UiSwitch`，恢复蓝色开关、禁用状态与键盘操作；人数回到标题右侧，Pad 横屏目录按两列排列，进度条使用受控宽度。管理员级别回到编辑窗口标题上方；关闭后焦点回到原人员卡。编辑期间切换工作角色显示小程序同一提示，保存与回读期间阻止离页。

检查：`web/tests/e2e/admin-permissions.spec.js` 覆盖三档布局、组开关不修改不可编辑权限、保存拒绝后重试、回读、关闭焦点和保存期间浏览器返回；共享窗口的其他调用方由完整网页回归覆盖。生产未修改任何权限，真实触控设备未完成现场验证。

### 坑 41：字典页签切换丢失草稿，保存后的读取状态也被清空

根因：网页将三类字典表单放在随页签销毁的组件中，小程序则在管理页面保存各自表单。切换页签会丢失编辑编号、输入值及保存成功后等待回读的状态。

修复：部门、职能组和身份类别分别在管理页保存内存草稿与回读状态；切回仍重新获取最新目录，读取失败禁止继续保存，读取成功后才清空已保存表单。退出管理页、切换组织、工作角色或子应用清空草稿，不写本地存储。

检查：`web/tests/e2e/admin-dictionary.spec.js` 验证三类草稿与职能组部门选择保留、离开后清空，以及保存成功后连续读取失败、跨页签重试、只写一次并回读。全部使用隔离浏览器响应，生产不写字典测试数据；真实触控设备未完成现场验证。

### 坑 42：本人资料日期显示受浏览器影响，未修改的日期时间保存后丢失秒数

根因：网页使用一个 `datetime-local` 控件并在载入时调用列表时间格式化，将原始时刻缩短到分钟；保存其他资料也会重新生成这个已缩短的时间。日期控件还直接显示浏览器格式，无法正确初始化旧的点分隔日期。

修复：将小程序现有 `hrProfileDate` 解析函数原样抽为共享工厂，两端各注入当前系统时区。网页日期显示为 `YYYY.MM.DD`，日期时间使用两个等宽选择表面，与小程序相同；未修改时保留原始提交值，只有选择日期或时间时才按系统时区合成 UTC。只读字段使用同一显示并禁用输入。

检查：`web/tests/e2e/profile-date.spec.js` 覆盖旧日期初始化、同排尺寸、保留秒数、选择后保存回读、只读及不同浏览器时区下的半小时时区偏移；`server/test/hrDateValueContract.test.js` 与 `scripts/hr-profile-layout-test.js` 验证原有小程序规则。共享副本一致性及真实微信预览编译也必须通过。生产不修改本人资料，真实触控设备未完成现场验证。

### 坑 43：评分用户端遗漏结果公示与评优名单入口

根因：网页仅迁移被评分人目录与填写页，未接入小程序工作台同页的公示权限发现、结果分组和评优指定流程。

修复：评分入口恢复考核评分、结果公示、评优名单三个按权限显示的页签；公示使用最近已发布活动，不拿当前评分活动覆盖历史活动。结果恢复排名、分数组、等第组、搜索和三项组织筛选。评优按身份类别展示原有配额与名单，通过共享人员选择窗口整卡选择岗位；使用原有四个发现、读取与提交接口，保存失败保留选择，成功后回读，回读失败保留旧内容并禁止再次编辑。保存期间禁止关闭窗口、切换页签或页面，离开评分模块及角色切换清除保留内容。

检查：`web/tests/e2e/scoring-publication.spec.js` 覆盖历史活动参数、结果排序与筛选零人数、权限撤销、独立读取失败、岗位 ID 保存与清空、业务拒绝后重试、回读失败只写一次及保存期间导航阻止。使用隔离浏览器响应，生产不修改评优名单；三档浏览器视口检查不代替真实设备触控验收。

### 坑 44：借用窗口加载失败后没有重试，日程失败被显示成不开放

根因：审批流程和用途只在窗口创建时读取一次，读取失败后 `ready` 一直为假；日程失败同时进入“没有开放时段”的空态。时间选择还可能清掉与加载错误共用的提示，用户无法判断为什么不能提交。

修复：日程与流程用途使用独立失败状态，失败时冻结提交并提供原地重试；只重读失败部分，保留事由、说明和日期。日程失败不冒充未开放，读取成功后恢复原有时间选择与提交；审批候选的迟到失败不能覆盖已经切换的流程。

检查：`web/tests/e2e/venue-booking.spec.js` 分别模拟三个读取接口失败，验证失败禁止提交、重试不丢输入、恢复后按真实参数模拟保存并回读。生产不创建借用申请，真实设备触控未完成现场验证。

### 坑 45：场地管理只读且使用错误的审批状态标签

根因：网页只接入场地目录，把场地启用标志映射为借用审批状态，未迁移小程序的名称、位置、描述和维护操作。

修复：场地卡恢复描述及底部编辑、删除操作；新增与编辑复用三段窗口和原有 `saveVenue`，只在当前管理角色具有 `venue.resources` 时开放。失败保留输入，成功后回读；回读失败保留目录并冻结操作，关闭窗口后仍禁止重复写入。删除确认展示具体场地，取消不发送请求，保存期间禁止关闭窗口或切换页面。

检查：`web/tests/e2e/venue-management.spec.js` 覆盖真实表单参数的模拟新增、编辑和回读，业务拒绝、成功后回读失败、删除确认取消与重试、权限拒绝及保存中的控件冻结。浏览器核查发现新增按钮继承全宽会挤压标题，已改为自然宽度，并测量标题可用宽度、按钮右边界及底部双按钮等宽同排。场地规则、管理日程、借用管理和常用事由仍待补齐，生产不创建或删除场地，真实设备触控未完成现场验证。

### 坑 46：场地管理遗漏原有页签、事由维护与借用管理

修复：恢复小程序四个按权限显示的页签和顺序，待我审批进入原审批页。事由使用原地表单、200 个 Unicode 码点限制、具体目标删除确认及原有三个接口；页签切换保留草稿与已保存待回读状态，离开管理页清除。借用管理按小程序分别读取全部待审批及日期范围内记录，合并去重，保留状态、场地和日期筛选；详情复用共享组件，通过与驳回按是否存在有效流程步骤选择原有接口，保存后重新读取。任一读取失败保留最近目录并冻结操作，不把部分失败显示成空列表。

检查：`web/tests/e2e/venue-admin-tabs.spec.js` 覆盖原有页签、事由新增编辑回读、Unicode 上限、删除取消与引用拒绝、跨页签草稿和防重复写入、保存期间返回阻止、日期外待办、计算状态筛选、完整详情、审批拒绝重试和回读失败、细权限。同行日期与清除按钮核对最终等高，事由输入行核对完整显示。310px 窄屏另测四个页签的文字加留白不超出按钮，保持单行和原字号高度。所有写入使用隔离浏览器响应；生产不修改事由或审批。场地规则与管理日程仍待补齐，真实触控设备未完成现场验证。

### 坑 47：管理日程缺少原有的当天免审批借用

修复：场地卡恢复日程入口，复用七列时间表、占用隐私和完整详情；具有借用管理权限时才可点击空闲格打开“使用场地”。日期锁定为选中的当天，小时和分钟分别选择，滑块按触点位移计算且不能越过另一端或占用。小程序原有 `adminTimeSelection` 原样提取到共享源并生成两端副本，避免管理员规则被普通用户的提交窗口或岗位限制替代。写入仍使用 `createAdminVenueBooking` 与同一系统时区格式；拒绝保留输入，成功关闭表单并重新读取日程，读取失败只能重试读取。保存期间禁止关闭或返回。

检查：`web/tests/e2e/venue-admin-schedule.spec.js` 验证细权限、仅占用记录、固定日期、原生时分选择、占用冲突恢复、按住标签不跳时刻、键盘微调、模拟保存回读及失败重试。`scripts/venue-admin-time-selection-test.js` 继续验证原小程序算法与手势竞态，生成副本必须一致；实际微信预览编译主包与 6 个分包通过。生产不创建预约，真实手机与 Pad 触控未完成现场验证。场地规则维护尚待补齐。

### 坑 48：网页版场地规则入口缺失，周期与审批配置不能维护

现象与根因：场地卡只有资料和日程操作，没有迁移小程序的规则窗口。此前测试只覆盖已有入口，未点击规则、周期限制与步骤条件；Vue 模板引用未声明的数据也不会被普通构建检查拦住。

修复：恢复开放时间、活动时间、借用规则、借用时间四个权限控制页签；周期选择、活动二选一限制、时刻、步骤与条件逐项复用小程序字段。条件选择先确认再写回，指定范围显示实际字典名称，子编辑器互斥显示并按语义目标滚入可见区域。三个流程开关独立保存，切换直接通过与审批流程先确认影响；删除展示具体目标并确认。成功后重新读取，读取失败保留草稿、冻结写入与离页，恢复后只读取而不重复保存。

微信验证：2026-10-13 预览曾持续停在准备阶段，用户同时报告模拟器启动超时。工具日志显示基础库 3.17.4 首次校验失败后重新下载、多次模拟器启动超时；未据此认定项目代码错误。通过官方 CLI 仅清理隔离验证项目的编译缓存后，真实预览主包与 6 个分包通过，总计 2328006 字节。编译通过不代表模拟器运行或真实设备触控通过。本次小程序生成副本只增加列表分隔符语言键，尚未在原小程序业务调用。

检查：`web/tests/e2e/venue-rules.spec.js` 覆盖十组操作在三个视口的成功参数与回读、拒绝重试、读取失败、月周期重复、年周期与日期范围、条件确认及取消、部门下职能组筛选与全选清除、独立开关、审核方式确认、删除引用拒绝、310px 页签完整、损坏条件禁止编辑与保存期间返回。动态接口为 `listVenueOpenRules/listVenueActivityRules/listVenueBookingRules/listVenueApprovalFlows`、`saveVenueOpenRule/saveVenueActivityRule/saveVenueBookingWindow/saveVenueBookingRule/saveVenueApprovalWholeFlow/saveVenueApprovalFlowMeta`、`deleteVenueOpenRule/deleteVenueActivityRule/deleteVenueBookingRule/deleteVenueApprovalFlow`；字典复用三个原接口。写入只使用隔离浏览器响应，生产不改规则；测试保留三档模拟流程编辑图。2026-10-13 浏览器现场工具曾因无法可靠识别 Edge 地址停止；恢复后在内置浏览器使用本地隔离数据实际打开规则、步骤、条件和日程，未向生产写入。手机与 Pad 触控仍未完成现场验证；自动化通过不能替代现场验收。

### 坑 49：活动占用详情直接展示 ISO UTC，时间格式与系统时区错误

根因：网页直接渲染 `activity.occurrenceStart/occurrenceEnd`，而服务端返回 ISO UTC；旧日程测试使用墙上时间，并只断言活动名称，未核对实际时刻。

修复：网页与小程序用户、管理日程的活动详情均经过系统时区工具显示到秒；旧墙上时间和缺少详情时的日期/时刻先按系统时区解析，避免重复移动。小程序两处复用 `venueBookingDetail.formatActivityOccurrence`，午夜 24:00 显示为次日 00:00:00。日期与每日时刻仍保持规则值。复用原日程、详情与关闭流程，不改变活动或借用数据。

检查：`web/tests/e2e/venue-schedule.spec.js` 在三个视口、浏览器洛杉矶时区下分别验证系统 UTC−12、UTC、UTC+8、UTC+12，核对跨日跨年的 ISO 时刻、旧墙上时间、缺少详情的显示及关闭返回，不出现原始 ISO；原日程隐私与空闲时段进入借用测试同时保留。`server/test/venueActivityTime.test.js` 加载两处真实小程序页面方法，使用同样四个系统时区核对显示及关闭，并单独检查午夜。2026-10-13 修改后真实微信主包与 6 个分包预览编译通过，总计 2328409 字节；327 项网页测试、178 个服务端测试文件、87 项视觉取值检查通过。本地隔离浏览器实际打开活动详情，显示 09:00:00 至 10:00:00，与原 ISO 的系统时区换算一致。生产保持只读；手机与 Pad 触控及模拟器运行未完成现场验证。

### 坑 50：评分问题页只有占位说明，起始分标签与最低分混淆

根因：网页未接入模板目录、问题编辑、排序、复制删除与表格导入导出。小程序表单、列映射及导出三处把 `startValue` 标为最低分，导致导出表头重复，重新导入时起始分可能未被正确映射。

修复：模板管理使用原有页签、原地表单和四个模板接口；问题内容、说明、最低分、起始分、最高分与间隔保留相同字段。支持展开、上下移动、长按手柄拖动与滚动，切换页签保留草稿和展开题目。保存拒绝保留输入，成功后读取失败冻结写入且跨页签保持，重试只读取。复制后重新读取，删除先确认具体模板并保留服务端引用阻止。CSV 本地解析引号和多行文本，Excel 使用原文件接口并选择工作表；列映射、替换或追加只在确认后写入草稿。导出继续使用同一列顺序，Excel 复用 `buildTableFile`。3 处起始分标签在共享库逐条修正，两端生成副本一致。导入追加开关使用 `UiSwitch` 的真实 `checked/change` 接口，不假设存在 v-model；字段与开关都使用可精确识别的名称。

检查：`web/tests/e2e/admin-template.spec.js` 覆盖十组操作在三个视口的实际参数保存与回读、拒绝、跨页签草稿和防重复保存、复制删除、问题排序及长按、导入列区分、CSV 多行和 Excel 工作表、导出失败恢复、310px 控件完整及保存期间原有浏览器返回阻止。`server/test/scoringTemplateColumns.test.js` 加载真实原生 Behavior，核对共享标签与导入回写保留不同的最低分/起始分。动态接口为 `listScoreTemplates/saveScoreTemplate/duplicateScoreTemplate/deleteScoreTemplate` 与 `parseTableFile/buildTableFile`。全部写入仅在隔离模拟响应或测试库验证，生产不改评分模板；真实手机与 Pad 触控未完成现场验证。2026-10-13 最终源码的 357 项网页测试、179 个服务端测试文件及 87 项视觉取值检查全部通过。用户重开微信开发者工具后，官方 CLI 约 9 秒完成主包与 6 个分包真实预览编译，总计 2328409 字节；用户确认模拟器正常显示页面，助手未直接验证原生模拟器运行。内置浏览器实际展开问题并滚动到四项数值及末题，当前实际视口宽 727px，无横向溢出；其他三档由浏览器自动测试覆盖，不能据此声称真实设备通过。

### 坑 51：网页基本设置只有占位页，组织删除提示与实际保护相反

根因：网页未迁移小程序的时区选择与组织维护，旧设置地址只读且显示组织编号。共享删除提示声称会清除全部组织数据，服务端实际只允许删除没有关联数据的非默认组织。

修复：设置页恢复原有组织卡、25 个时区选项、组织名称弹窗和六个接口；组织维护仅对超级管理员显示，普通设置权限只显示时区。默认组织操作只修改新用户登录的默认组织，不切换操作者账号、组织或岗位。成功后重新读取，失败保留输入；读取失败冻结重复保存，组织弹窗内提供可直接点击的重试。新建后设为默认若后一步失败，重试只更新同一已建组织，不再新建第二个。默认组织隐藏设置和删除按钮，其他组织删除先展示具体名称并确认，再保留服务端引用阻止。共享删除提示改为实际限制，两端一致。旧 `/system/config` 进入相同设置页。已配置的 UTC+13/14 保留当前值，不因小程序列表只到 UTC+12 而改成 UTC+8。

检查：`web/tests/e2e/admin-settings.spec.js` 十组操作核对真实参数的模拟保存和回读、业务拒绝、跨页签草稿、读取失败只重读、默认组织确认取消、创建后半程失败恢复、删除引用阻止、权限隐藏、旧地址、310px 控件与保存期间返回。`server/test/organizationManagementIntegration.test.js` 在隔离 MySQL 中通过真实处理函数保存和修改组织后回读目录，并验证 UTC−12、UTC、UTC+8、UTC+12 保存回读、非法范围拒绝及默认组织不被时区保存修改。全部 179 个服务端测试文件与 20 项静态检查通过；真实微信主包和 6 个分包预览编译通过，总计 2328424 字节。最终 387 项网页测试与 87 项视觉取值检查全部通过。实际内置浏览器打开组织弹窗后发现操作行未占满正文宽度，将其宽度恢复为 100%；长按钮文字完整单行，三档自动测试同一帧测量操作行与输入框宽度及文字行数。生产不修改默认组织、时区或组织资料；真实手机与 Pad 触控未完成现场验证。

### 坑 52：评分类别未迁移，关闭自评在读取与批量应用时丢失

根因：网页规则页只显示占位说明。小程序 `buildRuleListItem` 未保留 `allowSelfAssessment`，编辑时按缺失值重新开启；批量参数也未携带该字段，服务端按默认开启保存。新增网页条款编辑的初次测试还发现重置编辑字段时误把 `clauses` 一起清空，普通构建无法发现这种运行时数据丢失。

修复：网页恢复原地类别表单、允许自评、被评分人条款、六类范围、问题权重与计算方式、去高低分数量、上下与长按排序、类别筛选、整卡选择、全选反选、批量应用、生成与确认删除。五个规则接口及字典/模板/活动读取均沿用原接口。待确认条款与问题按小程序原有纯函数合并到保存参数；取消只重置编辑副本，不清除已确认条款。条款内的问题编辑仍在对应问题下方展开，列表随页面自然增高，拖动自动滚动页面；评分问题管理仍滚动自己的原列表。保存拒绝保留草稿，成功后读取失败跨页签禁止重复保存。小程序读取和批量参数同步保留关闭自评；批量只替换条款，保留每个类别本来的自评设置。按钮键盘事件不触发父卡选择。

检查：`web/tests/e2e/admin-rule.spec.js` 十组操作验证实际参数的模拟保存回读、关闭自评、未确认编辑合并、范围和权重、条款确认与取消、单次批量请求、筛选选择、读取失败只重读、具体目标删除与引用拒绝、模板排序和鼠标长按、生成、无当前活动及 310px 保存期间导航阻止。`server/test/scoringRuleSelfAssessment.test.js` 调用真实小程序读取、编辑和批量方法保留 false，并对六类范围比较两端保存与批量纯函数结果。最终 417 项网页测试、180 个服务端测试文件、87 项视觉取值检查与 20 项静态检查通过。内置浏览器实际打开类别、条款和问题编辑，关闭自评仍为关闭；问题区最终正文高度与内容高度均为 546px、无内层高度裁切，页面宽度与内容宽度均为 712px。真实微信 CLI 本轮曾停在准备阶段，重开隔离项目返回 timeout（code 10），真实编译仍待取得明确成功结果，不能以静态检查或上一批编译替代。生产不创建或修改评分规则，真实手机与 Pad 触控未完成现场验证。

补充现场检查：2026-10-13 用户确认模拟器正常，助手通过 Windows Computer Use 直接看到主工作区门户页面正常显示。隔离项目、主工作区 CLI 预览与自动预览均停在准备阶段；从界面点击预览后，构建日志识别 27 个页面并完成源码分析，随后持续停在“正在编译代码”，没有预览码或明确编译成功。进程信息显示主进程仍从 08:57 运行；已请用户先保留未保存编辑，再完整退出重开。只确认了门户运行，不能将其扩大为本轮主包、全部分包或全部修改页面已编译验收。

### 坑 53：评分接口与导出仍公开学号，管理员被错误视为例外

根因：评分模块三个路由文件在 202 个返回位置直接发送业务对象，其中包含本人、评分人、被评分人和候选人的学号字段；旧缓存也可能保留这些字段。评分总览、明细、完成度及评优导出仍配置学号列。原有响应保护只改错误提示，不处理身份信息，旧测试只验证计算与权限，未检查返回字段或工作簿。

修复：评分响应统一经过 `scoringPrivacy`，仅删除结构化学号字段及其散列、摘要或掩码派生字段；原计算对象、缓存和历史记录保持不变。三类导出生产函数按同一规则移除学号列，不把原学号藏到别的公开标识里；评分人键和旧别名不再回退到学号。任务搜索只匹配姓名与岗位信息。此保护只用于评分路由，不影响本人资料、人事成员管理和专用人事导出的合法学号范围。服务端改动不包含数据库写入或迁移。小程序评分人明细、被评分人明细、评优名单与未完成任务弹窗共 4 处学号显示及任务搜索提示已在本地修正；`scoringResponsePrivacy.test.js` 增加显示绑定检查，同时保留人事管理合法输入。等待真实微信编译后随前端批次交付，不能据此声称小程序已发布。

检查：`server/test/scoringResponsePrivacy.test.js` 通过真实 Express/HTTP 路由核对普通管理员与超级管理员的评分响应，以及三种实际 XLSX 工作簿均不含系统学号字段和列；姓名、分数及原缓存仍保留。覆盖未认证与跨组织拒绝，并扫描三份路由只能使用受保护的响应出口。模块级对象与表头测试同时核对深层字段、派生字段、日期及不修改源对象。2026-10-13 隔离工作区全部 181 个服务端测试文件通过，其中包含尚未发布的评分规则回归；安全、权限、组织隔离、性能、引用、文案和凭据的 11 项复核通过，生产迁移计划待执行 0 项。本次服务端独立交付不包含待编译的小程序与网页规则改动，CI 与生产部署仍以最终提交核对。生产不创建或更改评分数据。前端批次仍须完成微信真实编译与设备现场验证。

服务端独立发布事实：2026-10-13 提交 `e4a5ac407b1c7ed0a4aa5f84882cf62ee4f031c4` 的 GitHub Actions `38350222756` 两个任务均成功；部署日志记录 13:27:09 完成，用时 94 秒。远端仓库、current、server_sha、web_sha 与 repository_sha 均指向该完整提交；两个 API、通知 Worker 与备份共 4 个进程在线且实际目录为新 release。公网及本地健康接口正常，无维护标志，迁移计划待执行 0 项；API、Worker、备份错误日志大小仍为 1417、41815、0 字节。共用 Nginx 日志在 UTC 05:25:20 至 05:27:30 共 16 个请求，全部 200、5xx 为 0；该统计包括同机全部站点，不伪称仅为本项目流量。新增本地前端显示检查后，全部 181 个服务端测试文件再次通过；待编译的前端修改不在此提交内。

待发布前端最终复核：包含上述 4 处显示修复与共享搜索提示的隔离源码，417 项完整网页测试通过（11.3 分钟），全部 181 个服务端测试文件通过，三档浏览器 87 项视觉取值检查通过；兼容、模板生成、页面注册、严格 UI、语言来源及副本一致性等 9 项检查通过，弹窗滚动、键盘、控件完整和按钮居中 4 项检查通过。根工作区与隔离项目有效编译开关均符合既定配置。微信本轮真实预览仍未成功，手机、Pad 竖屏、Pad 横屏真实触控未完成现场验证，评分规则及这些小程序修改仍未提交发布。

微信编译阻塞解除：2026-10-14 用户确认已完整退出并重新打开工具后，官方 CLI 对上述隔离验证源码完成真实预览，主包与 audit、message、org、scoring、venue、workspace 共 6 个分包全部通过，总计 2328284 字节；主包 573378 字节，最大 scoring 分包 946162 字节，均小于单包 2 MiB。15 份待发布代码与已完成 417 项网页、181 个服务端测试文件的隔离源码逐份比对一致。该验证不包含其他任务尚未提交的人事导入改动，也不等于微信正式版本发布或手机、Pad 现场触控验收；此前“真实编译仍待成功”的记录属于 2026-10-13 的历史阻塞状态。

前端批次发布事实：2026-10-14 提交 `db83ff07111926769d6a8bca2efc971cdc0538fe` 的 GitHub Actions `38500497858` 两个任务均成功。部署日志在 10:34:36 记录仅切换网页静态产物；仓库、current、web_sha 与 repository_sha 为该提交，server_sha 保留 `e4a5ac407b1c7ed0a4aa5f84882cf62ee4f031c4`。两个 API、通知 Worker 与备份共 4 个进程的 PID 和重启次数保持不变，错误日志仍为 1417、41815、0 字节；本地与公网健康成功，无维护标志，迁移计划待执行 0 项。共用 Nginx 日志在 UTC 02:33:50 至 02:34:45 的 13 个请求全部 200、5xx 为 0；包括同机全部站点，不能声称仅为本项目流量。小程序源码已纳入该提交，但没有发布微信正式版本。

### 坑 54：网页结果查看仍是占位页，明细与完成情况无法操作

根因：网页只迁移用户端公示，没有接入管理端的两种结果视图、原地评分人明细、部门完成情况和评分详情。只验证已有页面无法发现这些完整入口缺失。新组件初次浏览器核查还发现纵向布局将说明与撤销按钮撑成整行，说明错误套用了橙色错误提示样式。

修复：恢复小程序的当前活动、四项统计两列布局、三项组织筛选、两种视图和四种排序；总览整卡进入原地评分人明细，部门完成情况进入评分人和被评分人窗口，已提交或未生效记录按原状态读取详情。详情显示历史题目、说明、模板分数与系统时区秒数，不显示学号。三类导出沿用原接口，文件扩展名以实际响应为准，不把 XLSX 改名为 CSV。撤销独立按 `scoring.results_revoke` 控制，确认展示具体双方，成功后重读总览及展开的全部明细；读取失败保留待回读状态，跨页签禁止重复撤销。每类读取独立核对目标与请求代次，收起明细不影响总览加载；30 秒超时有明确错误和重试，离页清理请求与定时器。紧凑按钮、右侧撤销、分数气泡及中性说明恢复原有样式。

检查：`web/tests/e2e/admin-results.spec.js` 的 13 组操作覆盖原始参数、筛选排序、历史岗位、详情与末题滚动、撤销确认取消与拒绝重试、成功后的全部明细回读、跨页签读取失败、三类导出与真实扩展名、细权限、无活动和 40 行滚动、310px 控件、保存期间浏览器返回、收起与刷新并发、活动变化、字典失败及 30 秒超时。新增检查同时测量说明和撤销按钮不占满正文。动态接口为 `getScoreResults` 的 overview、completion、targetRecords、scorerTargets、recordDetail 五类参数，以及 `exportScoreResults/revokeScoreRecord`；活动与三个组织字典继续使用原读取接口。所有撤销仅在隔离浏览器模拟响应验证，生产保持只读；真实手机与 Pad 触控未完成现场验证。完整网页回归和生产发布仍须以本批最终源码与提交核对。

最终验证：2026-10-14 隔离源码的 456 项完整网页测试通过（12.5 分钟），全部 181 个服务端测试文件通过，22 项静态检查与三档 87 项视觉取值检查通过；4 个 Vue 脚本及新增测试语法检查通过，6 份待发布源码与隔离源码比对一致，生产迁移计划待执行 0 项。内置浏览器实际以 390、768、1280px 检查长姓名、两类明细、窗口关闭和第 18 题说明；390px 末题说明下沿为 803.3125px、正文下沿为 815px，正文滚动到 896px 的实际末端。首次完成情况检查发现进度轨道被纵向 Flex 压成 0 高度，已禁止压缩并增加两类轨道实际为 7px 的断言；最终浏览器也读到 7px。手机明细逐字段成行、Pad 部门四列与被评分人三列恢复小程序结构。浏览器视口不是实体设备，真实手机与 Pad 触控仍未完成现场验证；该批不修改小程序源码，不能声称微信正式版本已发布。

### 坑 55：签署文件显示失败，工具按钮挤占文件工作区

现象与证据：2026-10-14 用户报告 PDF 立即加载失败。实际微信开发者工具原窗口的预览响应为 `success / image/png / data=true`，随后 `writeFile` 返回 `the maximum size of the file storage limit is exceeded`。只检查服务端成功或新窗口能够显示，无法发现旧窗口的本地存储问题。独立页初版还保留大块身份 Hero、多行全尺寸按钮及固定 280/360/440px 画板，文件没有成为工作区主体。

修复：预览图片优先从内存进入 Canvas，setData 只传短预览键，避免本地限额和大图片视图传输；不支持直接解码的运行时才写限定预览文件。严格按审核预览命名及 24 小时期限清理可重建副本，原附件、上传文件和内存笔画不参与清理；翻页只保留当前页，退出释放副本，导出读取完成也释放临时图片。异步写入异常只补一次既有的同步写入方式，两种写入都失败时仍禁止书写和确认。独立签署页按用户要求省略身份 Hero，保留统一顶栏；工具栏使用短模式名、可访问的图标操作及笔色色块，画布填满剩余视口。现场另发现原按钮的 280rpx flex-basis 会撑宽工具行，局部显式改为 0，分页箭头也限定工具尺寸。不同页面的 Hero 要求不变。

检查：`server/test/auditPreviewFiles.test.js` 覆盖过期副本、当前预览释放、原附件保护、路径边界、异步异常恢复和真正空间不足仍失败；`auditSigningCanvasLoad.test.js` 验证内存解码、旧响应尺寸恢复及小体积视图传输。`web/tests/e2e/audit-signing.spec.js` 检查 310×650、390×844、768×1024、1280×720 的默认文件区域超过顶栏下空间的 50%、确认取消不出视口和无横向溢出。真实原生运行强制文件写入失败时，实际 4 页 PDF 仍加载成功且预览写入 0 次，画布 352×456px；实际鼠标签署、透明黑色导出、确认返回和重进立即撤销通过，没有提交生产审批。最终源码 501 项网页测试、186 个服务端测试文件、36 项专项检查及 87 项视觉检查全部通过；真实微信主包与 6 个分包预览编译共 2369744 字节。浏览器真实参数已在隔离数据库完成审批、回读最终 PDF 并通过验签。实体手机和两种 Pad 姿态未完成现场验证，微信正式版本未发布；CI 与生产结果须按本批提交继续核对。

### 坑 56：手机申请列表在接口成功后仍持续加载

证据：2026-10-14 21:30:02、21:30:09 的 OpenHarmony 手机 `listMySubmissions` 请求均为 HTTP 200，服务端耗时 9.090、9.397 毫秒，响应均为 2792 字节。尚未取得手机端调用栈，不能把服务端耗时当成手机加载耗时。代码确认日期首次格式化会同步读取存储，分包配置只存在模块变量中；页面没有独立等待上限，失效会话的 finally 也可能不关闭加载状态。

修复：时区通过 App 内存跨分包共享，历史存储只异步读取，迟到缓存不能覆盖服务端配置。申请列表等待最多 20 秒；失败显示原地重试，已有列表后台刷新不被遮住。结束状态按请求自身判断，组织与岗位隔离仍在写入列表前复核，隐藏与卸载取消等待并清理计时器。时区变化只重算日期，不重复请求列表。

检查：`server/test/auditListLoading.test.js` 覆盖同步存储禁止访问、跨模块时区更新、旧缓存迟到、成功列表、无回调超时、刷新失败保留内容、角色改变、离页、业务错误和重试成功；`utcTimeSystem.test.js` 核对原有日期语义。必须同时运行时间、生命周期、页面注册及微信真实编译。手机、Pad 竖屏和横屏未完成现场验证；此段不表示已发布微信正式版本。

签署加载追加检查：`auditSigningCanvasLoad.test.js` 将旧预览清理回调永久挂起，确认页面仍从内存完成文件加载；清理移到后台，当前预览释放不阻塞下一页。印章目录合并并发读取并保留已有列表；签章图片只保存在步骤草稿内存，列表 setData 只传名称与几何。可选 `getMyStampImage.preview` 使用最长边 512px 的透明派生图，正式盖章仍重新授权并使用原图。`auditStampPreview.test.js` 检查透明度、比例、重复调用、内容变化、小图不放大和损坏图拒绝；`auditSigningIntegration.test.js` 检查撤销授权后预览仍拒绝。

本批验证：501 项完整浏览器测试通过（8.4 分钟），188 个服务端测试文件全量通过后新增材料视图测试单独通过，共覆盖 189 个文件；预览图片实现最后复核后重新执行隔离 HTTP/MySQL 审批回读和验签，通过。36 项专项检查与三档 87 项视觉数值检查通过；最终官方微信主包及 6 个分包预览编译总计 2371891 字节。隔离项目真实微信运行时申请列表显示 9 条记录，加载已结束、错误为空；临时令同步时区存储读取抛错后重新读取列表仍显示 9 条，全部日期有效，同步时区读取计数为 0，测试后恢复原方法。真机调试窗口当时显示未连接，未将模拟器结果表述为手机验收。

### 多岗位导入：不能用旧单岗位字段猜测修改目标

原因：旧导入按学号合并整个人员记录，再从兼容展示字段同步单一岗位；重复学号的多行、只有职能组的增补及待审资料维护无法可靠表达管理员意图。只测旧格式成功写入不能覆盖多岗位歧义和并发修改。

修复：小程序使用独立导入向导，服务端按 12 类问题集中处理，以权威岗位编号定位目标。预览计划不改业务数据，明确决定后整批事务写入；生效资料维护不动待审值。同一预览和请求重复执行返回原结果，数据变化则停止并重新预览。CSV/XLSX 保留来源行号，专用岗位表按文本保存学号，导出回导核对版本。

检查：`server/test/hrImportPlan.test.js`、`hrImportPage.test.js`、`hrImportV2Integration.test.js` 分别覆盖分类计算、真实页面参数及隔离 MySQL/HTTP 保存回读、并发重复请求与事务失败回滚；实际迁移连续运行两遍并执行 plan。详见 `docs/hr-import.md`。微信真实编译发现 4 处 WXML 表达式使用 HTML 转义的 `&amp;&amp;`，已改为原始 `&&`，页面回归检查禁止再次引入；静态 Glass-Easel 生成成功不能替代微信真实编译。主包及 6 个分包的真实预览编译已通过，三档设备尚未完成现场验证，不得宣称已验收或已发布。

### 坑 15：本地和线上不一样

- 编译固定关掉 `nodeModules`、`es6`、`enhance`、`swc`，不许依赖微信开发者工具热重载注入的编译辅助代码；引入新语法前必须确认辅助代码真的被打进包里。
- 部署用的脚本是从 Git 里按提交号取出来、先做一次语法检查再执行的，所以本地换行符（CRLF/LF）差异不影响线上；CI 也会对三个 shell 脚本做语法检查。
- 鸿蒙真机上有两个已知现象：同步存储可能长时间卡住；请求服务端已经返回 200，客户端还挂着。所以不要在收到响应后再做同步存储读取，需要等待的判断都要有超时。
- 开发者工具编译通过是前端验收的可信依据，不许用“没重新编译”“缓存”来解释现象。

## 四、动手前和收尾要跑的检查

| 改动范围 | 必须跑 |
|---|---|
| 任何 JS | `node --check <文件>` |
| 小程序前端 | `miniprogram-compat-audit`、`wechat-template-runtime-audit`、`miniprogram-page-registration-test`、`ui-audit --strict` |
| 顶栏、导航 | `native-navigation-test`、`ui-navbar-test` |
| 弹窗、滚动、键盘 | `dialog-scroll-contract-audit`、`dialog-keyboard-audit`、`ui-control-completeness-test`、`button-alignment-test` |
| 列表分页 | `hr-profile-layout-test`（分页能不能真的加载）、`dialog-scroll-contract-audit` |
| 文案 | `user-visible-copy-audit --strict`、两个 `--strict-localization`、`--strict-guidance`、`copy-quality-audit` |
| 服务端接口 | `submission-reference-audit`（含 `--self-test`）、`tenant-sql-audit`、`admin-route-permission-audit --strict`、`security-audit --strict` |
| 数据库迁移 | 部署脚本语法检查（`bash -n`）、`runDeploymentMigrations.js plan` 试跑 |
| 依赖 | `dependency-audit`（含 `--self-test`） |
| 时间和日期 | `time-system-audit --strict` |
| 收尾 | `git diff --check`，并跑 `server/test/*.test.js` 全部用例 |

## 五、三档设备上要实际点一遍的项目

| 要确认的事 | 手机 | Pad 竖屏 | Pad 横屏 |
|---|---|---|---|
| 长列表往下滑能继续加载，人数提示正确 | ☐ | ☐ | ☐ |
| 弹窗开关之后，整页还能正常滚动、没有不能用的区域 | ☐ | ☐ | ☐ |
| 键盘弹起时页面不位移，被挡住的输入框能看到能点 | ☐ | ☐ | ☐ |
| 控件完整显示，最后一项和页面底部之间留有正常间距 | ☐ | ☐ | ☐ |
| 按钮文字居中，长文案不被切掉 | ☐ | ☐ | ☐ |
| 日期按“只显示日期”的规则显示，没有时间也没有时区 | ☐ | ☐ | ☐ |
| 每个页面顶栏标题、返回键正常，滚到底没有多余空白 | ☐ | ☐ | ☐ |

### 坑 57：签署预览和笔迹模糊，三档笔宽难以区分

根因：小程序画布未按设备像素密度建立缓冲；两端先在适合页面的小图上画笔迹，再随文件放大，导出也复用了该小图。PDF 默认 150 DPI 与印章 512px 预览不足以支持签署放大；旧线宽直接按文件坐标解释，改变缩放后落笔观感不稳定。原测试只检查路径存在与位置，未测像素覆盖和最终 PDF 原元素。微信现场还发现清空操作重放旧路径再清纸面，留下纸张边缘的半个圆头。

修复：按 DPR 建立视口像素缓冲，在当前相机下直接重画连续路径；透明导出最长边 4096px，PDF 工作区预览最长边 4096px、选中印章按需 2048px。默认黑色 2px 签字笔，细/中/粗为落笔时 1/2/3.5 CSS px，不增加压力毛笔效果。清空从最后清空操作之后重放，撤销历史仍保留。正式 PDF 继续加载原文档后叠加材料，绝不以预览图片替换整页。低分辨率源图片不伪造细节。

检查：auditSigningResolution.test.js 测量 3 档 DPR、2 档缩放和 3 档笔宽的真实栅格像素，另测边缘清空残线；auditStampPreview.test.js 核对尺寸分档缓存；auditSigningIntegration.test.js 经隔离 HTTP/MySQL 审批后回读并验签，逐字节比对原内容流、链接注释、字体引用、表单值、附件目录与页尺寸。504 项完整网页回归通过；清空追加修复后重新执行签署专项、全量服务端与静态检查。最终微信主包及 6 个分包编译共 2372490 字节；原生 DPR=3、CSS 352×505px 对应缓冲 1056×1515px，实际鼠标连续黑色笔迹导出 2508×650px、45068 字节。实体手机、Pad 竖屏和横屏未完成现场验证，微信正式版未发布。CI 与生产结果以本批提交为准。

### 坑 58：本机验证后远端再次串行执行全量 CI，测试配置也触发运行版本重建

原因：网页 168 个用例按三个设备执行 504 次，CI 单进程串行；本机已完整检查仍重复等待远端。仅改测试、Playwright 配置和部署脚本也被当作运行文件变更。

修复：本机 pre-push 在独立克隆验证完整提交，两组代码/浏览器检查并行、浏览器 2 进程；Ed25519 Git notes 证明绑定提交、tree、检查摘要与 24 小时期限。GitHub 先验证证明，无证明或手动强制才运行同一完整 CI，统一 validation-complete 成功才可部署。生产代码测试改为可选复核；密钥、迁移、健康、滚动切换及回退保留。仅测试与发布工具变化只同步仓库，不重建运行版本。详见 docs/local-ci.md。

检查：server/test/localCiProof.test.js 验证合法签名、篡改、旧提交、规则变化、过期、未来时间、未知设备、失败状态与真实 Git notes 复制拒绝；deploymentAutomation.test.js 保留生产切换与回退检查，并覆盖发布前验证入口。完整本机验证和真实 GitHub 证明接收/部署结果须按本批提交记录，不能用本机单元测试代替工作流运行事实。


### 坑 59：审批轮次混排、完成后空操作栏与签署层级固定

原因：状态图标额外顶部偏移；操作卡仅按发起人渲染；撤回历史使用全局开关，不能区分轮次。签署画布固定先印章后笔迹，导出也沿用材料类型顺序。首次落笔才插入图层栏还会改变画布高度。签名和印章选择使用小字号标签，缺少标准控件最小高度。

修复：状态图标与文本同行居中；操作卡根据实际可用动作显示；每轮单独标题、结果和展开状态，最新轮次始终默认展开，历史撤回或驳回默认折叠。选择入口使用标准控件高度、字号、对称内边距，保留整行可点击。图层栏从进入即占用稳定空间，每次落笔和材料添加保留顺序并可上下移动；导出仅合并相邻笔迹，不能跨越印章。PDF 原正文仍按原文件叠加材料。

加载优化：文件预览与步骤验证并行，选印章时提前请求文件预览；PDF 删除重复解析，派生像素按组织、原文件摘要、页码、清晰度与格式有界复用，每次读取仍检查当前授权及原文件完整性。印章按需无损 WebP，保持 2048px，PDF 保持 4096px，未降低清晰度。

检查：auditRoundLayers.test.js 覆盖轮次状态、当前展开、图层排序与擦除、200 笔合并和不能跨印章、缓存并发合并及失败不缓存；auditStampPreview.test.js 对比无损格式完整像素与透明度。audit-signing.spec.js 覆盖最窄 310px 文件主体、连续笔画、重进撤销、逐笔层级、导出与轮次展开。最终完整 CI、微信真实编译和生产部署按本批提交继续核对；实体手机与 Pad 未完成现场验证。

### 坑 61：签署每笔一个图层、几何编辑不能撤销、重复进入重新下载

原因：图层标识按每笔生成，排序直接改顺序值；只有绘画操作进入撤销历史。对象列表按原数组展示，匿名笔迹按当前位置重新编号，排序后看不出变化。签署页每次 loadPage 清空预览缓存，组件卸载销毁解码图片；印章只在选择时请求，详情只预取目录。

修复：一次进入的笔迹在各 PDF 页分别组成一个手写图层，逐笔撤销保留。材料添加、删除、移动、尺寸、旋转与层级使用字段差量操作记录；拖动预览不写历史，抬起才记一步。图层、对象和详情列表同步排序，笔迹有稳定编号；清空、删除与排序不会改另一页。按钮使用标准控件高度和带可访问名称的上下箭头。步骤资产模块在详情呈现后预取预览、印章和解码图像，前台优先，两个并发槽，最多 32 个排队预取及 32 份缓存、96 MiB 计费预算；先释放像素再淘汰源数据。离页重进复用，文件摘要变化、步骤切换、退出及角色切换作废；后台停止启动新预取。审批与步骤校验仍读取当前权限，不以缓存代替授权。

检查：auditSigningHistoryAssets.test.js 验证分组、全操作撤销重做、跨页隔离、颜色、并发合并、解码复用、失败重试与迟到结果拒绝；audit-signing.spec.js 验证真实鼠标书写、重进、排序、旋转删除撤销、详情预取与重复进入请求次数，最窄 310px 文件区域仍占主要空间。auditSigningCanvasLoad.test.js、auditSigningMaterialView.test.js 保留原生内存预览、低视图传输量与真实提交参数。2026-10-16 先同步主项目后验证：13 项签署浏览器测试通过（约 1.5 分钟），5 个签署及部署专项测试文件通过；主项目真实微信主包和 6 个分包预览编译通过，共 2554046 字节。模拟器实际书写两笔共用一层，撤销后重做及确认返回通过，透明黑色导出 2016×1452、105237 字节；2048×2560 预览重复获取复用同一解码对象。本轮按用户要求不运行完整 CI；实体手机与 Pad 尚未完成现场验证，微信正式版未发布。生产发布另按最终提交核对。

### 坑 62：管理维护与删除混用权限，清理业务记录缺少关联处理

原因：旧模块权限同时开放编辑和删除，审核没有管理员删除入口，简单删除申请会被签署证据引用阻止，也会留下文件、通知及异步投递入口。原路由检查只识别部分 POST 与管理员调用，无法证明别名路由都已登记。

修复：新增 16 项独立删除权限，超级管理员默认开放，普通管理员默认关闭；删除权限只附带目标目录读取。审核、场地及原评分撤销统一在事务内检查当前账号、会话、管理角色与确认版本，保留最小审计，审核文件提交后持久重试清理。通知投递核对业务记录，不能复活已删除目标。权限保存同样在事务内重新授权。两端按维护、删除分别显示动作，只有删除授权不显示审批入口。

检查：adminPermissions.test.js、adminRecordDeletion.test.js、adminRecordDeletionIntegration.test.js、adminRecordFileCleanup.test.js 覆盖权限矩阵、隔离 HTTP/MySQL 删除回读、两轮文件与证据、跨组织、角色撤销、版本变化、事务回滚、重复请求与磁盘失败重试；admin-record-deletion.spec.js 验证确认取消、拒绝重试和独立权限入口。admin-route-permission-audit.js 使用语法树识别路由数组、方法和管理员入口并自测。完整本机 CI、微信真实编译、生产迁移和健康结果按最终提交另记；实体手机与 Pad 尚未完成现场验证。


### 坑 63：普通建表迁移重建历史时间账本，在线校验失败后转入维护

2026-10-17 功能提交 `728e3f4` 首次发布在 00:45:06 因 `auth_sessions.last_seen_at` 的原值变化停止，尚未切换流量。原脚本对任何待执行迁移都执行历史时间账本重建；在线会话更新时间导致物化与校验不一致，并将原已处理状态改为 materialized。此前排队的证明验证发布在 00:45:39 因该状态进入维护，00:46:52 发布成功，维护流程持续约 73 秒。共用 Nginx 日志 00:44:17–00:47:30 有 21 条 200、1 条 400、11 条 502；日志涵盖同机站点，不能将全部请求归为本应用。不能把本次发布称为零中断。

修复：历史账本物化和校验只在明确的 UTC 初始切换或未完成切换恢复时执行；普通业务迁移仍执行账本、备份、时间来源检查及新版本健康检查，不重建历史时间账本。部署专项测试直接执行真实 Shell 条件分支，覆盖待执行迁移 0/1 与 UTC 切换 0/1 的四种组合；旧条件在普通建表组合会失败。真正时间切换仍必须执行物化与校验，不能通过修改账本或跳过失败检查发布。

防复发：已请求本机 CI 的发布应只保留一个部署任务，不能先推送启动部署再排队第二个证明验证部署；应在分支推送前确定单一发布入口。当前工作流入口尚未合并，本轮部署脚本专项修复不等于该调度改造已完成。相关检查为 `server/test/deploymentAutomation.test.js`、`frontendDeployment.test.js` 和 Shell 语法检查。功能版本的完整本机 CI 为 534 项网页测试通过；后续仅部署工具与交付文档修复按用户规则执行专项检查，不再次执行全量 CI。


### 坑 64：签署滑条贴近底栏，布局变化拉伸旧画布

原因：尺寸与旋转滑条没有独立触控高度和底部间距，图层按按钮换行挤占文件。小程序落笔前只更新视口矩形，没有同步缓冲和相机；网页尺寸观察器先清空缓冲再异步绘制。原测试只测默认画笔模式，没有测移动、颜色展开、滑条实际拖动及布局切换后的文件像素比例。

修复：两端使用纸张图层示意和稳定横向列表，大小与旋转独立成两列，滑条 48px、列间隔 20px、底栏前至少 12px。实时预览与最终历史分离，释放记一步、取消不保存；原生工具区按实际内容测量最小高度，短屏自然滚动。每次视口变化同时同步 DPR 缓冲与等比相机，网页重绘在同一帧完成，保留文件原始几何和签字笔模型。

检查：`auditSigningCanvasLoad.test.js` 覆盖 3 档 DPR × 3 组视口变化与排队触点；`web/tests/e2e/audit-signing.spec.js` 增加四组视口的三种模式、实际滑条拖动与一次撤销、像素比例及底栏命中检查。真实微信主项目编译与模拟器、网页回归结果按最终源码记录；实体手机与 Pad 未完成现场验证，不把模拟器等同于真机。

本轮结果（2026-10-17）：42 项签署浏览器回归通过，最后 RGB 间距修改后追加 9 项关联回归通过；三档 87 项视觉令牌检查通过。主项目微信主包及 6 个分包真实预览编译共 2568874 字节。模拟器鼠标将大小从 100% 调到 170%、旋转到 120°，撤销一次恢复 0°；颜色区展开后实际连续落笔成功并新增一个手写图层。生产未提交审批夹具，未运行全量 CI；提交、推送与生产部署另按最终 SHA 核对。

### 坑 65：图层编号与前后遮挡方向相反

原因：界面直接复用从底到顶的绘制数组，第 1 层反而在最底部。

修复：小程序与网页仅对展示列表反向排列，最顶层编号为 1；上下移动按钮按展示位置禁用，实际合成仍从底到顶。手写批次名称保留稳定身份，不随排序变化。

检查：签署浏览器用例同时断言层号、名称顺序、上下移动边界、撤销重做和重叠中心像素，防止只改数字却改变输出遮挡。实体手机与 Pad 未完成现场验证。

本轮验证：6 项三档浏览器专项、87 项视觉令牌检查通过；微信主包及 6 个分包真实编译共 2568894 字节。未运行全量 CI。

### 坑 66：审核申请详情漏显已保存的标题

原因：小程序详情状态卡只绑定状态、类型和岗位，没有渲染 submission.title；创建、保存与网页标题展示均已有实现。

修复：状态卡首行使用现有 section-title 展示申请标题，不增加第二份标题数据。后续审核详情调整必须核对标题、状态、文件和步骤四项内容，不能仅检查状态提示。兼容性及 58 个 WXML 运行时检查通过；实体手机与 Pad 未完成现场验证。

2026-10-17 标题层级修正：section-title 的左侧蓝条会让申请名称看起来像提示或字段分组。改为详情顶部独立玻璃标题卡，使用页面标题字阶，申请编号作为次要信息；状态与岗位保留在下方信息卡。后续检查必须区分申请主标题与带蓝条的章节标题，三档尺寸沿用全局令牌，长标题自然换行。实体手机与 Pad 尚未完成现场验证。

### 坑 67：文件交互入口分散，预览失败自动变为分享或保存

原因：文件选择分散在业务页面，表格和证书输出在失败时切换其他原生动作；浏览器直接创建下载链接，没有统一模式与取消结果。

修复：两端分别提供 inputFile/outputFile，模式由用户选择，取消和失败不自动换动作；手机不支持磁盘保存时明确提示，不以小程序缓存冒充本地保存，不跳转其他端。网页复用 GlassDialog，文件选择只在 FileInput 内部，原件输出保持原字节。角色切换拒绝迟到文件选择；签署工作区、笔迹、图层、印章成图和 PDF 合成保持独立。

检查：scripts/file-io-audit.js 逐语法树检查业务不得绕过统一入口，禁止签署核心依赖新接口；server/test/fileIO.test.js 验证原图、取消不切换、PC 保存、手机不可用与角色失效；web/tests/e2e/file-io.spec.js 验证真实选择器和下载字节。签署回归中旧用例按第二个列表位置选择印章，与此前顶层优先排序冲突，改为选择顶层对象，原位置与目标位置断言保留。实体手机与 Pad 的原生分享、保存尚未完成现场验证。

本轮验证：文件输入输出与签署首轮 45 项通过，旧图层选择用例修正后关联 18 项通过；管理端表格专项 18 项通过，87 项视觉检查通过。原生印章 11 项、认证导出 5 项及签署加载和材料参数检查通过；微信主包及 6 个分包真实编译共 2573440 字节。未运行全量 CI，未完成实体设备现场验证。

2026-10-17 手机能力修正：原实现按 windows/mac 白名单拦截文档保存，未对实际能力和原生菜单分别处理。改为 API 存在性、canIUse 和调用结果判断；不支持直接保存时，由用户确认打开 PDF、DOC、DOCX、XLS、XLSX、PPT、PPTX 原生菜单，明确返回 preview_opened，不能当作已保存。取消、权限拒绝、磁盘错误禁止切换动作；角色切换阻止迟到确认。移除小程序必然失败的本地浏览选项，不伪造微信未提供的手机系统选择器。fileIO.test.js 覆盖 7 类文档选择与菜单、能力缺失、取消及失败、文件类型和会话边界；file-io-audit.js 继续保护签署核心独立。实体设备菜单和系统保存尚未现场验证。

本次验证：微信主包及全部 6 个分包真实编译通过，共 2575173 字节；6 项浏览器文件操作回归、11 项印章上传和 5 项认证导出通过，签署加载与材料参数回归通过。只做针对性检查，未运行全量 CI；实体手机和 Pad 未完成现场验证。


2026-10-17 输入输出菜单能力筛选：模式列表过去固定显示，部分设备只能在点击后得知不支持。现在两端按设备 API、文件类型及业务模式筛选；小程序对 PC 专属磁盘保存同时应用官方设备限制，不能把移动端同名空实现当作支持。原生接口明确不支持会在当前运行内隐藏，权限拒绝和取消不隐藏。网页按当前文件的 canShare、PDF 查看能力、文件输入 capture 和下载能力筛选；无可用动作不打开空菜单，旧菜单未列出的动作不能执行。移除“保存失败再引导预览”的替代行为，预览独立保留微信菜单。检查：fileIO.test.js 覆盖小程序菜单矩阵、空菜单与错误分类；15 项文件操作浏览器回归和 87 项视觉检查通过，签署加载与真实材料参数回归通过。实体手机与 Pad 未完成现场验证，真实微信编译和发布另按本轮结果核对。

本轮微信官方预览最终成功：主包及 6 个分包共 2576097 字节。源码已在主项目验证，未运行完整 CI；现场设备能力尚未逐台验证。


2026-10-17 原生预览显示 tmp_ 文件名：openDocument 使用本地路径末段作为文档名，原文件名没有独立标题参数。统一输出接口仅在文档预览时将原字节复制到唯一专属目录的安全原文件名下，再打开；同名文件隔离，最多保留最近三份副本，清理范围限定模块目录。文件接口测试验证中文原名、不同内容同名文件不覆盖、原字节不变、危险路径清理、三份上限与复制失败不假报成功。签署核心不变，加载和材料参数回归通过；真实设备标题尚未现场验证。


### 坑 68：审核步骤缺少发起人本人条件

模板过去只有指定范围和指定人员，无法表达随每份申请变化的本人。两端增加独立 submitter 条件，按申请发起时的自然人与岗位同时匹配；指定候选接口不得将无范围字段的本人条件视为全体。发起条件编辑仍不提供本人选项，避免混淆谁能发起与谁能处理。现有 VARCHAR 条件字段直接兼容，不改变数据库结构。

检查：auditWorkflowPolicy.test.js 覆盖本人、其他岗位、其他自然人、缺失快照和 OR/指定收窄；auditTemplateSaveIntegration.test.js 使用实际小程序保存参数验证四类动作新增、编辑和回读；auditSigningIntegration.test.js 验证候选仅返回发起岗位、其他岗位拒绝与成功签署回读验签。admin-audit.spec.js 三档浏览器新增本人条件通过。用户确认主项目本轮预览二维码生成成功；实体手机与 Pad 未完成现场验证。完整本机 CI 和生产结果以最终提交记录。


2026-10-17 完整 CI 暴露文案扫描误报：手写字符串扫描器把文件名清理正则中的引号当作字符串开头，吞入后续代码和中文注释。改用 Acorn 词法令牌区分正则、除法、注释、字符串和模板片段，保留原始字符与定位；不豁免业务文件、不关闭严格检查。userVisibleCopyScanner.test.js 覆盖正则单双引号、除法、注释、模板插值和准确位置；严格文案检查零问题。

2026-10-17 完整浏览器回归发现旧签名模板用例按整个画布的 20% 落笔，横屏等比纸张变窄后起点落在纸张外，正确被拒绝。测试改为以 800×400 纸张的实际适合页面范围定位，保留真实鼠标轨迹、保存回读及图片格式断言；三档专项通过，不修改签署产品行为。

2026-10-17 验签证书旧测试仍同步断言 wx.shareFileMessage，并要求分享失败后自动保存，已与统一输出接口及用户禁止自动换模式的要求冲突。组件测试改为核对 outputFile 的证书路径、名称、share/save 可选模式和原 DER 字节，验证等待期间保留文件、重复操作阻止及成功/取消/失败后清理；能力矩阵与错误提示继续由 fileIO.test.js 验证。555 项浏览器回归通过，后续服务端测试无失败；最终提交仍重新执行完整本机 CI。


### 坑 69：驳回续审跳过新文件签章，新轮次沿用旧成品

原因：旧 from_rejector 模式只重建驳回步骤及之后的步骤；附件重新提交仅改 revision_round，导致前序审批未确认新内容，原文件上的旧签章也被带入新轮次。

修复：所有重新提交统一创建从第 1 步开始的完整轮次；旧参数按 fresh 兼容，未知参数拒绝。附件保存签署前来源路径、摘要和大小，新轮次以核验过的原件创建独立记录和文件版本；缺失原件整单失败并要求重新上传。历史成品、事件和签章不重写。原件引用同时纳入后台清理保护与管理员永久删除。either 步骤至少要求签名或授权印章一种，同时提供两种也可；both 仍要求两种齐全。

检查：auditRoundFiles.test.js 验证原件、历史输入、旧协议不足、篡改、缺失和路径边界；auditSigningIntegration.test.js 通过真实 HTTP/MySQL 验证旧模式重提、新旧附件隔离、完整步骤、新轮次签署验签、PDF 元素保留和缺失原件回滚；auditTemplateSaveIntegration.test.js 用实际小程序参数保存并回读五类动作；auditApprovalIntegrity.test.js 验证 either 四种材料组合及印章权限。两端审核/签署浏览器专项共 75 项完成（首次新增用例定位失败，修正为实际控件和提示容器后重跑通过）。主项目微信主包及 6 个分包真实编译通过，共 2579922 字节。按用户最新要求不运行完整 CI；实体手机和 Pad 未完成现场验证，微信正式版未发布。提交、生产迁移与部署结果单独核对。

2026-10-17 补充：实际编辑附件回归发现初始化库缺少 audit_submissions.description，但 Model 一直写入该字段。补齐 init.sql 和同批条件新增迁移，已有字段不改动。集成测试先模拟升级前结构，再连续执行两遍迁移；同时验证保留附件轮次不变、新上传附件为草稿修订、连续两次重提和替换后的当前文件集合。


### 坑 70：发布临时公网采样过密，健康检查自身触发限流

2026-10-18 核查前日 23:10–23:14 的 Nginx 日志：59 条 429 全部为 Python-urllib/3.12 请求 /api/health；同一来源的通知和待办各 10 次均为 200。根因为临时约每秒采样超过健康接口按 IP、路径共享的每分钟 30 次额度。业务接口使用不同桶，但共享网络与数据库资源，不能声称所有用户完全不受影响。

修复：统一 scripts/deployment-health-monitor.js 与 remote-collab.ps1 monitor 入口，公网串行最少 15 秒，最多 5 分钟、20 次；失败退避 30/60 秒，429 立即停止并保留 Retry-After，同设备文件锁禁止并行。已有部署回环启动检查与 tmux 10 秒巡检维持原状，不提高限流额度、不跳过鉴权或健康检查。服务端协作技能明确禁止每秒公网临时轮询。

检查：scripts/deployment-health-monitor.test.js 使用虚拟时间验证健康采样次数与间隔、503 退避恢复和 429 停止；deploymentAutomation.test.js 验证原发布流程。此次仅运维脚本与规范变更，不运行全量 CI，不涉及数据库迁移和小程序编译。


### 坑 71：废弃审核模式仍参与持久化和校验

修复：模板与申请模型删除 resubmit_mode 的全部读写，路由不再校验 resubmitMode；不传、旧枚举、未知字符串或对象均忽略，业务授权与步骤校验照常执行。固定响应 fresh 仅维持旧客户端兼容。20261018010000_audit_drop_resubmit_mode.sql 条件删除两列，重复执行不报错；历史迁移不改写，init.sql 保留可重放的历史建库基线，新库须执行完整迁移。

检查：auditTemplateSaveIntegration.test.js 在实际删列后覆盖六类兼容输入及真实前端保存回读；auditSigningIntegration.test.js 在删列后的库完成旧字段重新提交、无字段重新提交、编辑附件、签署及验签；auditAssignmentContext.test.js、auditWorkflowPolicy.test.js、auditTemplateSave.test.js、auditHistoricalRoundIntegrity.test.js 与部署迁移检查。删列按破坏性迁移备份和维护流程执行，不声明零中断，不运行全量 CI。


### 坑 72：已废弃列仍触发自动停机，停止后固定空等

2026-10-18 10:31:25–10:32:26，删两列发布进入维护约 61 秒。脚本将全部 DROP COLUMN 分类为停机，进程退出后仍 sleep 35，再备份、迁移、检查与启动；没有单独 DDL 时长，不能将 61 秒归为删列耗时。

修复：普通推送的破坏性迁移或 UTC 切换必须先有当前完整 SHA 的明确维护批准，否则保持原服务并停止发布。兼容代码先独立上线，再使用单行 online-drop-columns 声明在线退役列；验证运行、回退与目标版本均包含兼容提交且源码无列引用，严格拒绝附加 SQL。保持一致性备份，InnoDB 使用 INSTANT，元数据锁最多等待 1 秒，失败不得降级或停机恢复。无迁移采用滚动回退，尚未修改状态的准备失败不得停业务。删除进程退出后的固定 35 秒空等。

验证：onlineColumnRetirement.test.js 在临时 Git 仓库验证版本与格式拒绝，在隔离 MySQL 验证元数据锁超时后业务仍可写、真实迁移计划/执行/账本、重复执行、数据保留；deploymentAutomation.test.js 与 frontendDeployment.test.js 继续验证原发布及前端回退。未在生产制造阻塞或删列测试，未运行全量 CI。运行规范见服务端协作技能及 runbooks。


### 坑 73：废弃列残留写入，新客户端回传旧响应字段

全量结构索引102表1028列，模块人工复核确认7列退役：管理员邀请码4列、会话冗余openid_hash、评分participant_granularity、审核related_relation。其余低引用列仍用于约束、历史、授权或迁移；详见docs/deprecated-column-audit.md与逐列结构清单。两端新提交使用明确字段列表，剔除旧响应中的resubmitMode；旧请求值忽略，不再INSERT/UPDATE废弃列。

会话列NOT NULL无默认，先新增INSTANT默认值兼容迁移，确认旧新会话均可用后发布兼容代码，再独立在线删列。邀请码唯一索引必须显式列出，校验全部索引列属于退役列后以INPLACE/LOCK=NONE先删索引，再INSTANT删列；元数据锁1秒，绝不自动停机或复制表。其他表同名引用使用逐文件源码摘要及用途说明，不接受通配或源码变化，不能把所有openid_hash一起删除。

验证：adminInviteRetirementIntegration.test.js、scoringGranularityRetirementIntegration.test.js与auditTemplateSaveIntegration.test.js实际HTTP/页面参数/MySQL覆盖旧参数忽略、有列/缺列、保存回读及组织边界；会话覆盖口令、微信、旧会话延续与撤销；onlineColumnRetirement.test.js覆盖索引、同名源码变更拒绝、锁冲突、重复执行与账本。网页构建及87项视觉通过，微信主包与6分包真实编译2578703字节。手机/Pad实体未现场验证，不运行全量CI，生产分两阶段核对。


### 坑 74：批量表格导出沿用普通请求体上限，认证导出缺少权限映射

2026-10-18 10:57:18、10:57:25、10:58:16、10:58:30，生产Nginx记录4次buildTableFile请求均为413。成员导出已经经saveAndShareFile调用统一outputFile，失败发生在生成文件前：完整成员行列超过普通500000字节限制。复核表格调用方同时发现importHrTable确认与预览容量不一致，以及只有认证/恢复权限的管理员无法生成本次已发放号码的Excel。

修复：buildTableFile与importHrTable使用既有15MiB表格额度，普通接口仍500000字节；保留认证先于大请求解析、行列/单元格限制与组织权限。buildTableFile单独允许认证、恢复、全局账号治理权限，不扩大parseTableFile或人员目录读取。审核签署工作区不修改。

验证：tableFileLargeExport.test.js直接执行小程序成员导出方法，以800行×12列真实HTTP生成Excel和CSV并回读801行含标题、末行末列，验证403、普通接口413、15MiB上限及单元格超长拒绝；requestBodyLimits.test.js核对解析/预览/确认/导出容量一致；adminPermissions.test.js、274路由权限审计、统一文件入口审计、5项认证导出及fileIO.test.js通过。未运行全量CI；手机与开发者工具原生输出菜单未完成本轮现场验证。


### 坑 75：主项目提前启用未发布接口，导入反复提示重开

2026-10-18 11:08生产4次getHrImportMetadata返回404。主项目未提交的新导入入口已可达，5个新增接口、2个新版处理协议和数据库表仍未上线。统一文件选择已调用，重开页面不能解决服务端版本缺失。

修复：整体发布人事导入V2依赖，缺省schemaVersion继续旧模型，2使用新版，未知版本拒绝。作用域审计扩展this.api及二级包装转发，--inventory --server-ref可将当前客户端与实际发布提交只读比对；旧版本准确报告5个缺失，新源码无缺失。新旧真实HTTP/MySQL预览、保存回读、拒绝及回滚均验证。

本轮用户明确要求完整本机CI；真实微信主包与6个分包编译通过。实体设备未完成现场验证，生产不写测试夹具，正式微信发布另行处理。

完整 CI 补充：安全检查仍要求已经退役的 updateInvite 函数存在，导致错误阻止发布。改为检查模型不含旧函数及四个邀请码列，保留旧入口禁用检查；securityAuditInviteRetirement.test.js 验证当前源码通过、5 类旧能力重新出现均拒绝，不关闭安全检查。

统一身份历史迁移测试还遗漏已发布的会话摘要兼容迁移，旧表的非空列阻止当前模型创建会话。测试库先连续执行两遍 20261018120000_auth_session_legacy_hash_default.sql，再验证原身份升级、会话和组织操作；不恢复废弃列写入，不改生产迁移。

### 坑 76：人事导入错误值合并人员，问题缺少具体字段与比较内容

表头仅按展示名完全匹配，遗漏身份、职能组全称等常见名称；Excel 的 #N/A 等错误值被当作学号，错误合并不同人员并派生身份及岗位问题。岗位意图、字典和缺失信息共用抽象提示，页面无条件显示空白比较；分类切换还恢复旧滚动偏移，空分类缓存键使用真假判断导致错误命中。

修复：显式表头别名归一化；9类Excel错误值在人员归并前按原行独立拒绝；问题返回具体字段、名称、部门及岗位比较，无比较内容不显示占位。分类切换等待渲染后按标题真实矩形扣除导航高度定位，缓存同时保存标题并保留空分类键。页面采用紧凑分类卡、姓名行号和独立说明层级。

验证：hrImportPlan.test.js 21组通过；hrImportPage.test.js 验证3种表头写法、分类缓存往返、标题定位及会话失效；hrImportV2Integration.test.js 13组隔离数据库验证真实页面参数保存回读、权限、回滚和原请求重试。5,000行匹配6次查询，仅为该测试数据下的查询次数。严格UI、控件、滚动、键盘、兼容、语言、作用域及性能检查通过。只做针对性检查，不运行全量CI；手机、Pad竖屏和横屏未完成现场验证。微信编译及生产发布单独记录。

本轮用户确认主项目手动预览已成功生成二维码；官方CLI仍停在准备，不把CLI记为通过。网页构建与87项视觉一致性检查通过（首次未启动本地预览服务，启动后重跑通过）。语言质量检查报告1348项存量提示，严格硬编码及指引检查为0问题；未声称存量文案全部清零。

2026-10-18 用户再次指出提示抽象：仅完善分类和对比不足。每条问题正文现统一携带原表行号、姓名、实际表头及列号；岗位意图逐字段写出系统值和表格值，缺失身份、已离任、无效岗位、多行冲突、重复岗位和各类格式错误分别说明处理办法。测试直接断言行、姓名、实际列号和新旧内容，不只断言类别。21组规划及13组数据库集成复验通过；数据库刚启动首次连接拒绝，待就绪重跑通过。官方微信CLI本轮真实编译主包及6分包成功，总计2584329字节。仍不运行全量CI，实体设备未现场验证。

### 坑 77：职能组仅按名称推断部门，错误禁止跨部门同名

导入规划曾用其他部门的同名职能组筛选候选岗位，并在单行及合并后将当前部门缺少同名组判成部门错误。旧测试把错误规则当成预期，未测试同名组独立创建。修复为组织范围内按部门和名称组成的二元键查询，不用组名推断部门；本部门不存在时按本部门字典权限确认新建，多岗位缺少部门时要求选择，不猜测。实际写入原已按部门和名称定位，保持组织及创建权限检查。另修正超长部门/身份/组名误报岗位性质的提示。

hrImportPlan.test.js 21组通过，覆盖其他部门有同名、本部门有同名、创建权限拒绝及多岗位歧义。hrImportV2Integration.test.js 14组通过，实际创建两个不同部门的同名组，回读确认岗位绑定本部门编号，重复导入不再新建。语法、作用域、性能、严格文案及diff检查通过。仅后端与测试文档变化，沿用本轮仅针对性检查，不运行全量CI；无数据库迁移，无新增前端编译或实体现场验证。

### 坑 78：导入合并问题强迫整组处理，缺少改字与按行确认

原字典问题只提供创建/排除，创建确认存到全局名称键；多人同名问题无法区分部分拼写错误和部分确实新增。现有测试仅覆盖整组确认，没覆盖部分批准后剩余行。新增逐行确认布尔值及旧全局确认兼容，单行撤销可覆盖旧全局批准。问题按未确认/已确认行分别计算，全部必要行确认才允许写入；权限或资料版本变化清除旧批准。展开通过原预览所有权检查，按40行分页，只返回该行适用操作。

编辑器支持导入姓名/学号纠正并重新识别人，旧岗位识别码随身份变更清空；可撤销恢复原表。所有单行待处理问题都有修改入口，多行可展开修改/排除；未登记名称另支持只改这一列的整组改名及选择本部门已有组，不覆盖其他列或其他行。已失效人员、岗位或权限仍须权威复核，不能借修改直接放行。

22组规划、8组页面运行和15组隔离数据库集成通过。真实页面确认其中一人、另一人改为已有组后保存回读，分别绑定正确组；仅部分确认拒绝整批，越组织读取拒绝。严格UI、控件、键盘、滚动、语言、作用域及性能检查通过；首次UI检查发现新增picker缺少value，修复受控选择后通过。主项目官方CLI主包及6分包编译2591582字节通过。按用户要求不跑全量CI，无迁移；手机、Pad两种方向未完成现场验证。

### 坑 79：展开明细没有部分勾选，单行及非问题列表缺少展开入口

原入口强制rowNumbers长度大于1且仅以问题ID读取，导致单行、变更及排除记录无法展开；整组和单行操作之间缺少子集选择，确认只显示操作数量而没有实际影响名单。现在后端返回明确canExpand/issueRef，非问题视图用经过预览所属账号、组织、角色及原始行号校验的行集合读取，未知行拒绝。

明细整卡选择、再次取消，仅对子集展示所有选中行都适用的批量确认/保留/替换/排除/撤销；批量编辑选择岗位或补充资料列，姓名学号仍逐行更正。收起重开保留选中，分页新增不自动选中。每次确认冻结操作和去重行集合，显示姓名、源行号、字段及新值，40行分页查看完整名单。整组来源选择不伪装成局部动作。必填列空值拒绝，可选列明确清空，编辑对应列会清掉该列旧处置，其他字段不动；角色变化清空确认内容。

验证：22组规划、10组页面和16组隔离数据库集成通过。45行跨页勾选2/4/46行只改选中行，确认名单40+5可完整查看；真实前端批量编辑参数保存回读，41行接口分页及无关行拒绝。主项目官方CLI主包和6分包编译2598733字节通过；严格UI、滚动、键盘、按钮、文案、共享副本、作用域与性能检查通过。未运行全量CI，无迁移；手机及Pad两方向未完成现场验证。


### 坑 80：展开列表的选择范围受分页限制，人数与行数混淆

整组全选、取消全选、反选必须覆盖该组全部原始行，而不是仅屏幕已加载的40行。前端沿用已授权预览分页接口，完整读取并核对行号集合后一次性改变选择；中途失败、离页或角色变化不提交部分选择。完整明细仅存本次预览内存，页面继续分页渲染，后续操作与展开复用读取结果；重新预览、会话重置及卸载清除缓存。

人数按导入的规范化学号去重，绝不按姓名合并；缺失、Excel错误及超长学号暂按独立行计数。常驻显示已选人数和行数，包括零选择。批量动作读取完整选择集合，确认名单继续完整展示所有影响行。hrImportPage.test.js共11组通过，85行、43人跨页全选、部分取消后反选、取消全选、缓存不重复请求及失败保持原选择均覆盖。主项目官方微信主包及6分包编译2602396字节通过，UI/语言/兼容/作用域/性能检查及网页构建通过。不运行全量CI，无迁移；手机及Pad两方向未完成现场验证。


### 坑 81：多人问题用首人姓名作标题，禁用按钮多层透明度导致灰暗

人事导入规划的name字段来自分组第一行，页面直接将其作为大标题，误导为只有一人的问题。前端改用字段+问题类别，旁列整组人数/行数；具体姓名、原行号和错误说明继续保留。人数索引每次列表读取仅构建一次，逐卡按行集合去重，不反复扫描整份表。

共享禁用规则原先opacity=0.48并叠加滤镜，网页存在0.62/0.6两套透明度，人事工具、预览按钮及时间灰键另有私有灰色。用户明确授权全局统一后，按钮改用同一灰蓝背景/文字/边框/内高光令牌，opacity=1、无滤镜/按压变换/动画；清除局部旧配色，保留既有事件拦截、大小和普通输入语义。

hrImportPage.test.js 12组通过，包括2人3行标题不含首人姓名。新增disabled-buttons.spec.js在390/768/1280宽度实测浏览器最终颜色、透明度和变换，同时加载小程序共享及页面样式核对级联（此项不是微信设备渲染）。87项视觉一致性及严格UI、按钮、语言、模板生成、兼容和作用域检查通过。主项目官方微信主包及6分包真实编译2602587字节通过。Chrome三档按钮对照截图已检查；实体手机/Pad未完成现场验证，不运行全量CI，无数据库迁移。

本轮网页构建及576项浏览器回归全部通过，涵盖桌面、手机与平板项目；其中新增禁用态9项验证共享配色和小程序样式在浏览器中的级联。不将浏览器模拟解释为微信真机现场验收。

### 坑 82：问题类别混合多种原因，标题与正文、筛选及导出不同步

原有12类把离任、停用、岗位失效合在一起，岗位缺项和新增确认共用一类，空白必填与格式错误也不区分。仅改标题不能解释具体问题，且复用旧大类编号会让拆分后的筛选返回其他子类。

修复：按用户确认的18个名称展示，统一由hrImportPresentation生成统计、详情名称、关联分类与导出类别；拆分类使用独立键，旧筛选仍兼容，处理和撤销继续使用原始类型。逐条调整共享语言库中的问题原因、比较说明和处理办法，保留姓名、源行号、实际列名与列号。旧计划无具体人员失效信息时不猜原因；重新检查后生成新版正文。无数据库结构变更。

检查：hrImportPlan.test.js的23组用例覆盖18类展示与真实规划拆分；hrImportV2Integration.test.js的17组验证核对混合问题分类数量、详情与导出同名、旧分类筛选兼容以及原有真实保存回读；hrImportPage.test.js的12组用例核对问题卡使用服务端名称而非首人姓名及原有操作。主项目微信主包及6分包真实编译2603266字节通过，网页构建及严格文案、语言副本、兼容、页面注册、模板、UI、按钮、作用域、性能、安全与权限检查通过。文案质量工具仍报告1348条存量建议，未宣称全仓文案清零。按用户要求仅针对性检查，不运行全量CI；实体手机和Pad两方向未完成现场验证，微信正式版未发布。

### 坑 83：加载提示混用原生控件，导入检查与处理没有可见进度

全局扫描发现69个源文件中有202处旧写法：99处原生按钮加载、37处私有转圈、66处纯文字占位，不重复计入分包生成副本。人事导入仅更新busy，文字放在页顶，滚到问题卡后不可见；检查与读取新列表之间还曾提前清除busy。提示组件未挂载时回退原生加载，导致同一操作显示不同样式。

统一复用app-loading/AppLoading，阻断任务仍用原有app-toast。新增声明式loading及loadingText，使浮层覆盖请求与列表回读全过程，不被命令式hideLoading提前关闭；检查先等待渲染再生成请求。挂载前加载排队，结束后取消，隐藏页面注销实例。共享文案区分检查、处理、导入及生成表格。

针对性检查：hrImportPage.test.js共13组，新增慢检查、慢列表回读、单人处理、失败及离页用例；app-toast-fallback-test.js覆盖挂载前加载与组件生命周期；loading-interface-audit.js检查全仓模板及解析器自测。微信主包及6个分包真实预览编译成功，总计2613002字节。网页浏览器回归与发布结果另行核对，不运行全量CI；手机和Pad两个方向未完成实体现场验证，微信正式版未发布。

网页补充：15项相关浏览器回归通过，新增加载动画出现及失败后清除断言后，6项门户用例复验通过。87项三档视觉一致性检查通过，390/768/1280宽度慢请求截图核对加载圈与文字正常。首次视觉脚本因本地预览服务未启动而连接失败，启动后重跑通过；语言质量工具仍有1348条存量建议，不将其记为已清零。

### 坑 84：逐人错误卡过度拆分，相同错误值没有归组

原规划器仅对新字典名称聚合，其他问题ID包含行号及岗位，因此同字段同原因同值的不同人员全部分卡。修复只合并展示投影：按类别、原因、字段、比较内容、状态及部门范围归组，原计划逐行事实和写入校验保持独立。组卡不使用首人姓名；展开按原始问题返回具体姓名、行号、列说明及该人岗位动作。保留逐行、部分勾选、全选、反选和批量处理，不把第一人的岗位编号套给全组。

分类统计及列表使用同一投影；组内部问题不随列表全量返回，展开仍40行分页。原始问题ID保持可读兼容，旧预览需重新检查以生成不含人员身份的分组依据。不同部门职能组、不同原值/导入值、已处理与未处理，以及同人的多行来源选择不混合。分组用Map及Set按问题和行数处理，不做全量两两比较。问题导出保留逐行原始说明，便于按人修正。

专项用例覆盖85人同值、不同值/部门/字段、部分处理与独立岗位动作；本轮仅后端和测试文档变化，不运行全量CI，无迁移，不重新发布微信正式版。实体手机及Pad未完成现场验证。

验证结果：25组规划测试、13组页面测试、18组隔离数据库验证通过；真实页面参数的同组两人分别替换/保留后回读岗位值正确，部分处理仍拒绝提交。语法、作用域、性能、严格服务端文案及diff检查通过。测试数据库首次未启动导致连接拒绝，启动独立3362实例后完成验证；未使用生产数据。


### 日程新增功能：保存、移动实例与订阅入口回归（2026-10-19）

浏览器验证发现 Vue 响应式对象不能直接 structuredClone，导致表单保存前失败；改为复制纯 JSON 表单，并以真实点击检查请求参数及保存返回。重复实例移动到另一月后，原日期窗口不能用于判断实例不存在；增加原始发生日期解析，保留列表其他实例。手机日历没有客户端版本头，为 GET 订阅入口单独放行版本检查，专用凭据、账号状态及资料授权保持复核。

检查包括 calendarIntegration.test.js（隔离数据库双次迁移、权限、场地状态联动、三种退出范围、移动实例、提醒去重、订阅撤销）、calendarRecurrence/Policy/Ics.test.js，以及 calendar.spec.js 的 12 项三档浏览器验证。新增页面严格 UI、弹窗滚动、键盘、按钮、语言、兼容和注册检查已执行。完整本机 CI、真实微信最终编译与部署状态单独记录；实体手机、Pad 两种方向、外部日历订阅刷新及授权弹窗未完成现场验证。

日程追加检查：截图发现网页日期工具栏继承纵向布局、搜索图标落到输入框上方；改为局部等高网格和横排搜索，三档浏览器直接测量控件位置与图标中心。隔离 HTTP 保存后回读真实字段，确认未登录、越权及冻结拒绝；整个系列编辑保留既有取消和退出记录。

### 2026-10-21：模板空发起范围被拒绝、通知跨表排序规则不一致

模板编辑器明确显示空条件为“任何人均可发起”，但服务端严格校验将其拒绝，原有保存测试只覆盖非空条件。保存时将这项明确选择转换为显式全范围条件，保留有效岗位和组织校验；auditTemplateSaveIntegration.test.js 使用真实页面保存方法覆盖空条件新增、编辑和回读，非法步骤仍拒绝。

通知删除表使用 utf8mb4_unicode_ci，生产历史通知表使用 utf8mb4_0900_ai_ci，跨表组织编号比较报 ER_CANT_AGGREGATE_2COLLATIONS，门户误以为部分组织临时未加载。查询显式转换比较排序规则，保留删除表复合索引；摘要按 ascii_bin 比较。notificationDismissalIntegration.test.js 刻意混用两种排序规则验证列表、计数、跨身份删除及重新投递，不修改已执行迁移，不通过隐藏错误提示掩盖查询失败。

完整本机 CI 首次网页 630 项通过，但组织生命周期检查发现 11 项问题。日程五页补齐组织版本消费并沿用请求失效检查；编辑页改为比较完整会话变化，身份卡补齐版本消费。后续完整 CI 与生产发布结果另行记录，不能将首次运行标为通过。

日程五页补齐统一 ui-navbar、导航高度补偿和旋转时重测。权限审计显式登记八个按记录判权的普通端/管理端共用接口，三个规则管理接口继续强制独立管理权限；不关闭全局检查。全部 static/tests 清单在主项目复验通过，再执行最终提交的完整本机 CI。微信正式版与手机系统日历实际授权/订阅刷新仍需独立现场验证。

全量检查追加：freshSchemaVenue 的初始化夹具需执行新增日程迁移后验证完整启动结构；消息页面测试补入门户新增日程语言依赖。场地浏览器用例在管理导航尚未完成时可能误点门户新增的“日程”，改为确认管理地址后点击原场地日程，不放宽等待或跳过断言。依赖 follow-redirects 从 1.16.0 锁定更新为 1.16.1，修复本次审计发现的高危公告；审计网络失败返回的错误 JSON 必须阻止通过，新增完整报告验证与错误响应自测。生产未安装临时补丁，完整最终提交重新验证后发布。

### 2026-10-30：岗位资料写入被跳过、评分并发改写依据与管理身份误报

审核兼容模型曾在岗位资料列未就绪时跳过字段继续提交，导致业务成功但缺少提交岗位或审批岗位。原测试把省略新列视为兼容成功，没有要求拒绝和回滚。本次创建、重提、处理步骤均要求人员、岗位、资料三列齐全；缺列拒绝写入。`auditAssignmentContext.test.js`及`auditSnapshotSchemaIntegration.test.js`覆盖这一变化，真实隔离MySQL验证4项缺列回滚和3项正常保存回读通过，不能用模型检查代替HTTP或微信现场验收。

评分首次提交若前置读取为空、事务锁定后却找到另一请求新建的记录，原分支会改写计算依据和答案，却保留另一份独立岗位资料。现在仅这个真实竞态返回重新加载提示，普通重新打开修改仍走原更新入口；不重建原评分规则。`scoringSnapshotWriteSafety.test.js`执行实际事务回调检查业务零写入；`scoringSnapshotWriteDatabaseIntegration.test.js`在隔离MySQL执行生产资料生成和事务回调、重新读取确认两份岗位资料一致，并验证后来的请求不能覆盖整条记录及答案。数据库用例同时保存并回读管理员评优指定的组织和管理身份，3组通过，不声称已完成HTTP或并行压力测试。

评优历史标签曾优先读取当前字典名称，字典改名会改变历史文字；现改为只用记录保存的岗位名称或已有标签。`scoringPublicationAssignments.test.js`新增同编号字典改名、历史名称缺失检查，缺失时不拿现名补造。管理员指定名单的新资料补组织、管理授权编号、级别与角色名称，不创建普通岗位。审核两端对明确管理身份且没有成员岗位的记录，不再显示岗位缺失；新增网页5项单元检查、小程序管理身份检查，实际Vue旧资料详情3项浏览器检查通过。提示使用提交岗位、审批岗位、操作岗位和签署岗位，不使用模糊的历史时间代词。

日程创建与首次保存场地参会配置曾只保存操作者编号，缺少可解释的岗位名称；现从同事务锁定目录保存姓名及岗位字段。无岗位成员仍可合法创建个人日程，保存未分配状态；管理身份保存管理权限，不适用成员岗位。场地取消曾覆盖原审批人和意见，提前结束没有独立操作岗位记录；现保存独立内部动作，与业务更新同事务提交，保留原审批事实。`calendarIntegration.test.js`已通过创建回读、字典改名不改历史、场地取消和提前结束回读、失败回滚及跨组织拒绝；管理身份和无岗位状态的函数断言不冒充真实保存回读。

本次不自动回填生产历史，不改原签章文件或密码凭证；先前已部署的15条审核历史恢复不重复计为本批成果。完整入口及验证边界见 `docs/historical-assignment-review-20261030.md`。日程编辑、取消、退出参会尚无完整经办历史，本次未新增通用历史功能。完整CI不运行，实体手机和Pad两方向未完成现场验证；这些有限场景通过不等于所有未来操作绝不会缺失资料，最终提交、真实微信编译、生产发布与健康状态另行确认。

发布前实际调用复核发现本轮场地动作审计新增校验也会拒绝合法操作：`resolveCurrentActor`原返回值没有组织编号，而模型测试直接构造了包含组织的操作者，掩盖了问题；分步审批过期分支又传入未经岗位补充的原操作者。现两个身份分支均传递认证上下文的组织，过期分支使用已完成权限检查和岗位加载的approvalActor。`calendarIntegration.test.js`新增真实HTTP取消、提前结束和真实prepareApproval过期取消三条调用，回读借用状态及3条审计岗位；管理员从认证上下文解析授权编号和级别后保存回读，不伪造普通岗位。不得用直接调用模型的完整夹具代替真实入口参数和转换过程验证。

### 2026-10-30：官方预览成功但模拟器缺少公共组件

微信开发者工具2.02.2608080、基础库3.17.6中，实际门户控制台出现6项组件缺失错误，涉及ui-icon、ui-navbar、app-loading、workspace-hero、viewport-portal和app-toast；门户导航、身份卡和图标未正常显示。主项目中的组件文件、component声明与门户引用均存在，官方预览仍成功编译主包和6个分包，因此预览二维码和编译退出码不能证明模拟器运行正常。20:01:15.903工具日志另有routeTo appLaunch timeout；目前无法证明更底层诱因，不能据此归因于多平台配置或用户未跟踪文件。

本轮只对主项目使用官方CLI的`cache --clean compile --project`清理编译缓存，命令退出0，然后在工具界面执行普通编译。20:08实际模拟器控制台显示No errors，保留4项基础库灰度、性能预加载等警告，门户导航、身份卡及图标恢复。此过程没有修改代码和项目配置，没有清除登录缓存，也没有要求用户关闭工具。

防复发检查：组件缺失时先核对实际项目目录、文件和引用、有效编译配置以及控制台首个错误；仅在证据指向编译运行状态不一致时使用官方编译缓存清理，不删除多平台文件，不以清空全部缓存替代排查。官方预览通过后仍须进入实际门户，确认导航、身份卡、图标显示并检查运行时控制台；必须分别记录编译结果与页面运行结果。本轮34页注册、351个JS兼容、506个动作按钮和控件完整性静态检查通过，不能代替手机及Pad现场验收。

### 2026-10-30：场地规则新增与编辑正文被零高度隐藏

规则编辑器打开时把正文设置为 `height:0px !important`，随后试图查询 `.rule-editor-viewport-limit` 来恢复高度；该节点已不存在于模板，因此每次都提前返回。开放规则、周期性活动、借用规则和审批流程共用这一编辑区，新增与编辑均受影响。原检查只确认弹窗结构、滚动类和保存参数，没有验证打开后的正文状态，也没有发现测量依赖的节点已经删除。

本次删除整套页面私有高度测量、零高度初始值和相关回调，正文直接使用已有共享弹窗高度及滚动样式。保留展开步骤、条件时的语义滚动定位，不修改规则数据、权限或保存接口。新增 `scripts/venue-rule-editor-test.js` 加载真实页面方法，覆盖3种规则的新增与编辑，以及审批流程新增与编辑，共8种入口；无选择器查询能力时也能完成打开、输入、关闭和展开定位。原 `venueApprovalEndpointRouting.test.js` 继续验证流程草稿与真实保存参数。两项检查通过只代表页面逻辑验证，不替代微信实际渲染、隔离数据库保存回读或手机、Pad现场验证；这些结果须分别记录。

追加 `server/test/venueRuleEditorIntegration.test.js` 在本机隔离MySQL创建临时数据库及仅限该库的用户，真实小程序 `saveRule` 通过HTTP访问生产路由实现，完成开放规则、周期活动及审批流程各新增与编辑，共6次保存；随后真实列表读取、重新打开及SQL回读均一致。测试注入认证会话，不冒充完整登录验证，结束删除临时数据库和用户。弹窗滚动、键盘、控件完整性、506个按钮、34页兼容和1485控件严格UI检查通过；微信运行与实体设备验证另行记录，不将静态检查作为现场验收。

### 2026-10-30：普通弹窗固定正文留出大片空白，原生内边距使末字段不可达

删除场地规则的零高度测量后，共享固定正文高度仍把短表单撑成大窗口；把原生滚动宿主的纵向内边距算入高度，又会令其内部滚动视口与实际可见区域不一致。只检查外壳或浏览器矩形无法发现微信末字段被截住的问题。

修复：普通正文统一声明 `ui-dialog-scroll--natural`，使用 `height:auto` 和动态可用高度上限，唯一内容容器 `ui-dialog-scroll-content` 承担纵向留白。短表单随内容收缩，长表单在上限内滚动；标题与底栏继续独立。逐处手写接入场地、日程、消息、门户、权限、审核、人事和评分窗口，删除场地活动详情及审核步骤的私有显示前测量。两处场地时间表和其他 `wide/viewport` 文件、评分专业工作区保留独立布局，不批量套用。

微信开发者工具的原生场地窗口实测：短正文高349.7px，内容高348.1px；长正文高547.4px，滚到末字段后其完整可见。末字段底部719.8px小于正文底部723.2px。这些数字只证明实际检查的场地窗口，不能扩写为所有弹窗、实体手机或Pad均通过。浏览器另执行 `web/tests/e2e/native-dialog-natural-layout.spec.js` 的12个几何场景，覆盖三档视口、普通complex/grid短长收缩、键盘与末字段完整可见，以及wide/viewport键盘让位；它不能代替微信原生滚动验收。

原生scroll-view带有内部宿主层，样式不能假设内容view是CSS直接子级；内容留白使用遮罩下的语义后代选择器。另发现page-meta的键盘变量未传入RootPortal：共享viewport-portal现在在自己的普通view上发布键盘高度，隐藏或卸载解绑并拒绝迟到事件。`viewport-portal-keyboard-test.js`覆盖监听去重、多窗口隔离、隐藏重绑、卸载和API缺失。实际微信运行时向该监听注入240px高度后，正文307.4px、底栏仍可见，滚动末字段底部479.7px小于正文底部483.2px；归零后恢复自然高度。注入事件不等于真实手机键盘验证。

最终主项目官方预览编译成功：主包及6个分包共2825176字节。原生审核条件编辑展开正文356.05px，实际点击取消后344.475px，底栏随条件层级切换。人事导出窗口用仅内存的30个测试字段核验Grid正文516.625px、滚动1808.8px后末项底部713.425px低于可见底部723.2px；改为1个字段后正文174.375px、内容172.775px，没有固定尾空白或零高度。测试未执行导出或生产写入，结束取消表单。17个修改或新增JS语法、69个弹窗结构、76个键盘模板、506个按钮、1485个控件及34页注册和兼容检查通过；12项浏览器几何用例对最终样式再次通过。未运行全量CI，实体设备仍未完成现场验证。

防复发检查：`scripts/dialog-scroll-contract-audit.js` 检查普通正文声明及内容容器，继续执行键盘、控件完整性、按钮、页面注册和模板复杂度检查；共享源变更后同步分包副本再复验。`.claude/rules/miniprogram.md` 删除“长列表弹窗必须有固定高度”的旧要求，明确自然高度和专业工作区边界。具体逐项范围见 [场地、日程及门户检查](ui-dialog-review-20261030-venue.md)、[审核、人事及评分检查](ui-dialog-review-20261030-audit-hr.md)、[网页检查](ui-dialog-review-20261030-web.md)。手机、Pad竖屏、Pad横屏未完成实体现场验证；生产发布与最终微信编译另行记录。

### 2026-10-30：新增、编辑与详情入口的7项交互缺陷

本轮人工逐项阅读并手写修复下列7项额外问题，没有批量改写页面或向生产提交测试数据。

| 位置与表现 | 原因及修复 | 防复发检查与边界 |
| --- | --- | --- |
| 日程场地参会编辑失权后出现空编辑器 | 只判断请求成功，遗漏 `canEdit:false`。读取阶段转到既有不可用状态，不再展示可保存表单。 | `calendar-permission-editor-state-test.js` 覆盖授权、失权2例；没有修改服务端权限。 |
| 管理员权限详情离页后重开、保存回写旧页面 | 隐藏未作废请求。清理编辑状态并校验活动页面和请求版本。 | 同一测试覆盖迟到详情、迟到保存及正常详情、保存4例；不是数据库写入测试。 |
| 小程序审核步骤正在编辑条件却仍能确认上级 | 底栏未跟随条件编辑层级。显示条件取消/保存，方法层也阻止未结束条件时确认步骤。 | `audit-hr-dialog-state-test.js` 执行真实Behavior方法，覆盖新增、取消、确认、重开和修改。 |
| 人事强制删除必需确认控件被隐藏 | 控件仅绑定普通删除条件，但强制删除仍要求勾选清理和输入学号。统一可见条件并保留全部校验及权限。 | 同一测试执行真实WXML表达式的8种状态；未执行真实删除，不冒充删除成功验收。 |
| 网页审核模板步骤开关保存了事件对象 | `UiSwitch` 返回DOM事件，原方法直接赋值。改为读取 `target.checked`。 | `admin-audit.spec.js` 实际点击开关、保存、回读重开，再关闭保存，核对true/false；API使用隔离内存响应。 |
| 网页日程长规则目录新增、编辑看不到表单 | 表单在目录后，入口没有定位。渲染后滚动到实际表单。 | `calendar.spec.js` 以18条规则验证新增及编辑输入框进入视口，编辑值对应目标。 |
| 网页长印章目录编辑看不到页首表单 | 末项编辑仅更新数据，不改变滚动位置。渲染后定位编辑区。 | `admin-audit.spec.js` 点击18枚印章的末项，确认表单可见且内容正确。 |

网页3个新增缺陷用例先在修改前构建重现失败，再在修复后3档视口共9次通过；这9次属于浏览器重复视口检查，不是9个独立功能，也不是实体设备验收。完整逐项入口和测试边界见上述3份专项报告。本轮不运行全量CI，不改服务端业务或数据库；微信编译、现场范围、提交与发布分别核实，不以方法测试、模拟响应或编译二维码替代完整业务验收。

### 2026-10-30：自然高度仍经Flex收缩，原生内部视口与外框错配导致末按钮裁切

后续编辑借用规则原生复验推翻了“移除宿主纵向padding即可完全修复”的推断：正文外框527.175px，原生内部视口约551.7px；滚到最大值32.8px后，末添加步骤按钮底部733.5px仍超出正文底部723.2px。短内容及上一份长内容样本通过不代表所有展开状态通过。

同一内容改用共享自然Grid后，正文外框仍为527.175px，最大scrollTop增到59.2px，末按钮底部707.1px完整位于正文底部723.2px之内。根因是Flex收缩后的外框没有对应更新原生内部可滚动视口，继续加底部空白只会掩盖尺寸错误。普通窗口按真实结构接入三段 `--grid`、标题/正文两段 `--grid-body`、正文/底栏两段 `--grid-actions`；四段的页签按业务合入标题区，不插空控件补轨道。所有尺寸实现保留在app.wxss，自然height和动态max-height不变，专业wide/viewport工作区独立保留。

嵌套条件选择另以50项执行原生检查：内层高249px，滚动到2488px，末项底部596.76px位于pane底部618.26px之内；底栏高75.6px、按钮高42px且完整可见。这是该条件选择窗口与该数据状态的检查，不代表其他嵌套窗口或实体设备全部通过。

防复发：同步更新AGENTS第8条、miniprogram规则、UI Kit、组件清单、页面模板及popup技能。普通原生scroll-view禁止继续依赖Flex收缩，也禁止height:0等待节点测量恢复。执行弹窗结构、键盘、控件、页面注册及模板检查；实际验收必须真的滚到底，比较末字段/按钮完整矩形与原生可见正文边界，再操作底栏，同时覆盖展开收起和键盘。浏览器几何、官方编译、手机尺寸模拟器与实体手机/Pad分别记录；本轮实体手机、Pad竖屏、Pad横屏未完成现场验证。

最终主项目原生6个新增/编辑规则入口均检查正文非零和保存按钮位于外壳内；活动、开放和借用规则只读打开，未向生产保存。流程内层条件编辑在0/240/0px键盘事件注入下，正文527.175/287.175/527.175px，取消与保存按钮底部701.475/461.475/701.475px分别位于正文底部723.2/483.2/723.2px内；外层保存按钮也完整。共享人员选择器以50条内存候选截图确认底栏完整，未把截图当作全部嵌套手势验收。浏览器两份针对性布局文件36项通过，包含真实场地样式、320×568矮屏与键盘、两段窗口、末按钮和收起恢复。人工长英文说明按钮的超预算实验不是生产文案复现，单独保留在网页报告，不能用真实场景通过来宣称任意长度组合都能放进屏幕。

本轮最终微信官方预览主包和6分包成功，共2826713字节。69个弹窗结构、76个键盘模板、506个动作按钮、1485个UI控件、34页注册与兼容检查通过；模板工具无Glass-Easel，仅执行复杂度检查，真实编译另由官方预览确认。33个源窗口手写接入不同轨道结构，4个人员选择生成副本同步；没有修改服务端或业务保存逻辑，没有迁移，不运行全量CI。主项目代码已更新，微信正式版未自动发布。
# 2026-11-02：网页设置页重建后丢失字段可见状态

## 2026-11-10：消息仅替换系统句子后丢失业务概览

将后端标题、描述改为前端语料引用时，只显示消息类型会丢失申请、时段与人员信息；直接复制后端描述又会绕过语料要求。新增白名单 `displayFacts`，在收件人过滤及分页后批量查询当前仍可读取的业务事实。审核实际事件与当前进度分开，未保存的转交步骤不从后续步骤推断；迁移未有可信事件时只显示当前状态。场地安排读取仍检查场地、安排和借用能力，公示规则没有有效子条件不得补充活动内容。原始时间的逐字段待核对状态继续传递，日程全天结束日按排他末日转换为包含末日，内部时区按分钟计算。

新增 `server/test/notificationFacts.test.js` 验证批量查询、事件与当前进度、明确拒绝、同岗关系、时间标志及公示空规则；`notificationDismissalIntegration.test.js` 在隔离库通过真实 HTTP 回读审核和日程事实，断言不返回内部投递键或岗位字段，检验跨天全天日期。`calendarIntegration.test.js` 回归场地联动及事务回滚。计数不加载详情，旧投递键无法证明的历史事件不补造。本条不代表生产规模性能或实体手机现场通过。

完整本机CI第一轮未通过，包含上传清单未暂存及网页设置页回归失败，不能记为完整通过。AdminSettingsPanel将hasTimezone/canEditTimezone只保存在组件ref；切换页签重建组件后读取失败时这两个字段丢失，但父层仍保留pending草稿，导致本应禁用展示的表单消失。客户端在当前roleScope保存已知字段可见状态；成功权威读取更新，切换工作角色清空，写权限不因旧草稿获得。检查使用设置页浏览器三档视口30项回归；最终结果由完整CI记录确认，不将开始运行标为通过。

# 2026-11-02：原生按钮默认宽度撑开权限与复制网格

## 2026-11-02：权限界面术语难懂、次按钮颜色不一致

权限与组织间复制先形成 `docs/permission-interface-copy.md`，再逐项接入共享语言库及两端页面。原有仅覆盖编辑按钮的样式没有统一复制、返回等同级操作；改为页面内次按钮统一浅色，选中项、禁用项与危险操作独立保留。复制确认按分享、复制、启用、撤销显示准确动作，撤销使用危险样式。人员卡片的“管理员”标签与“选择管理员”动作分开，避免共享文案把卡片变成操作提示。

检查继续使用 `authorizationMiniPage.test.js`、`authorizationSimplification.test.js`、`organizationCopyMiniPage.test.js`、`organizationCopyPresentation.test.js` 和两份浏览器流程文件。浏览器增加编辑与复制同色、撤销不同色断言，保留按钮间距、保存回读、权限条件及确认取消验证。编译、原生截图和实体设备覆盖分别记录在 `docs/permission-copy-validation-20261102.md`，不能用静态通过代替现场验收。

后续完整CI导航检查还发现授权列表、编辑和影响预览3页继承permission-page的100vh最小高度却没有减去自绘顶栏，短内容可多滚一段。逐页添加与现有页面相同的动态顶栏高度补偿；39页导航检查通过。生命周期检查另对正式Behavior委托和orgSession局部别名误报8项：检查器现验证真实require路径、behaviors注册及Show/Hide/Unload桥接，并识别实际导入变量；没有豁免页面。新增`authorization-lifecycle-test.js`使用真实Page、Behavior和orgSession验证2个管理宿主隐藏/卸载撤销旧请求，以及岗位性质页面隐藏后迟到响应不可恢复、重新进入正常读取。该测试加入完整CI清单。

真实微信 390px 模拟器发现授权三页签、组织间复制四页签及权限查看按钮被原生 button 默认宽度撑开，出现重叠与右侧溢出；静态 Grid 轨道检查不足以证明原生按钮边界。逐处在网格实际子按钮明确 border-box、width/max-width 100%、min-width 0、margin 0，保留自然文字换行和触控高度。修复后授权三按钮右边界为 128.8/253.6/378.4px，高度均39px；复制四页签真实截图完整。检查为严格UI审计、按钮检查及实际微信截图和矩形；详情、证据路径和内存夹具边界见 `docs/authorization-native-validation-20261102.md`。实体手机和Pad未完成现场验证。

# 2026-11-02：权限切换期间旧事务继续写入与账号治理目录缺项

## 2026-11-13：通讯录规则条件说明缺少权限主体

通讯录管理将查看者、资料所属人两区共同称为条件组，复用无主体的匹配说明，导致无法辨认谁获得权限、可以查看谁。原检查只验证保存参数与权限，未验证说明在具体分区的含义。独立设计与语言稿见 `docs/copy/directory-permissions-context-20261113.md`、`docs/copy/directory-permissions-copy-20261113.md`；两端按查看者、可查看人员、资料列展示，分别标注编号、选择方式和类型说明，字段基础信息常驻。共享语料独立接入，保存参数及服务端判断不变。

针对性检查为 `contactDirectoryComponent.test.js` 的真实前端保存参数、人员确认与生命周期，以及 `web/tests/e2e/contact-directory.spec.js` 三档 15 项保存回读、复制、删除确认和普通目录资料隔离。第一轮旧按钮定位失败后按新批准语料修正定位，保留原保存回读断言；最新 15 项全部通过。网页构建和语料单一来源检查通过。微信官方编译及实际界面、独立语言复审另行记录；实体手机与 Pad 未完成现场验证。

仅在请求入口判断新旧模式无法阻止已进入旧分支的请求在启用后提交。人事旧格式导入、导入V2和跨组织资料迁移现于实际写事务持有组织授权锁；迁移申请、执行结果及明细同事务保存。启用协调器比对全部组织旧权限与转换结果，将场地事由存储及组织模式一并提交；数据库故意抛错后检查两类模式与全局账本均未变化。新增组织在同事务读取全局启用状态，不能退回默认旧模式。

认证管理、恢复管理的原权限并不等于账号全局管理，目录只判断后者会让已授权人员看不到待处理成员。现按3组独立能力投影目录和行按钮，恢复请求补组织过滤，普通获授权管理员保留原账号管理能力。恢复审批会改变账号绑定，仍同时要求恢复与账号管理权限，两端按钮与服务端保持一致。专项检查为 `authorizationIntegration.test.js`、`authorizationLegacyMigrationIntegration.test.js`、`hrTableImport.test.js`；真实前端、生产进程和回退发布另行验证，不以数据库模型通过替代。

## 2026-11-02：账号治理只读角色切换后无法返回成员资料

账号治理目录已支持认证、恢复和账号的独立读取能力，但原生成员资料页签仍只判断修改能力。只读角色初始能查看资料，切换其他页签后却没有返回入口。补充 `canReadAuthGovernance` 条件，不增加任何写入能力；`hr-field-authorization-test.js` 读取真实 WXML 条件验证仅有读取权时可见、全部无权时不可见。

同轮完整检查发现6份原生测试仍读取拆分前的页面壳，网页间距测试仍假设页签是页面直接子级。逐项更新为真实共享正文、Behavior与语义页签，保留原有导出、权限、生命周期和间距断言。20个原生测试文件最终从头重跑全部通过，网页间距18项通过；这不是完整CI通过，最终结果仍以对应提交的完整运行记录为准。

## 2026-11-02：完整检查发现依赖安全公告更新

本轮完整检查在最后的依赖审计被4项高危依赖阻断：body-parser、follow-redirects、multer、node-forge。没有生成成功证明或推送发布。已按官方补丁升级 Express 4.22.3、body-parser 1.20.9、follow-redirects 1.16.2、multer 2.5.0、node-forge 1.4.2，并把现有qs覆盖升级为6.17.1；不跨Express主版本升级。node-forge已有官方修复，删除原“无修复版本”豁免，旧版本公告在自测中仍必须阻断。

依据为项目npm审计JSON及[body-parser公告](https://github.com/expressjs/body-parser/security/advisories/GHSA-27r3-jxmh-p828)、[multer公告](https://github.com/expressjs/multer/security/advisories/GHSA-q7qp-rjg7-q26m)、[重定向公告](https://github.com/follow-redirects/follow-redirects/security/advisories/GHSA-mrwp-f3q8-3g9p)、[forge更新记录](https://raw.githubusercontent.com/digitalbazaar/forge/v1.4.2/CHANGELOG.md)。依赖审计与自测通过，真实HTTP请求容量、审核临时上传安全和800行×12列表格导出回读通过；CMS与PDF实际签署及完整CI结果另外记录。依赖审计通过仅表示当前无未处理high/critical公告，不表示所有严重级别均为零。

升级后 `pdfSignature`、`signingEvidenceProtocol`、`signingEvidenceIntegration`、`auditVerificationMultiMatch` 4份专项通过，覆盖11项密码协议检查、OpenSSL独立CMS核验、隔离库真实3步签署保存回读、篡改拒绝及HTTP上传。npm复查遇TLS连接中断时按失败处理，未放宽检查；当前进程采用IPv4优先后取得官方完整报告并通过，不修改全局网络或证书配置。完整CI仍须在包含升级的提交上重跑。

后续完整CI再次遭遇官方审计端点ECONNRESET。依赖检查增加最多3次获取完整报告的重试，间隔5秒、15秒，单次npm进程最长30秒。完整报告含漏洞时不重试消除告警，仍按原严重级别阻断；连续无报告保持失败。自测验证前两次无报告后恢复仍保留2项漏洞、三次不完整始终失败、有效报告仅请求一次。没有改为离线报告，也没有跳过依赖审计。

## 2026-11-02：原生样式浏览器夹具缺少手机视口声明

完整CI最终966项浏览器检查通过、6项失败，均在场地编辑窗口的手机模拟项目。该夹具由 `setContent` 创建，缺少 viewport meta，设置390×844后实际 `innerWidth/innerHeight` 为980×2121，导致按错误视口判断底栏越界。手写补充 `width=device-width,initial-scale=1`，并在几何检查前断言实际宽高等于目标尺寸。原按钮完整可见、滚动到末项、0/240px键盘两种状态的断言保持不变，没有调整生产CSS。对应文件4种尺寸×2种布局×3个浏览器项目的24项全部复跑通过；它只验证DOM夹具，仍不能代替微信原生及实体设备验收。完整CI未通过的轮次不生成证明、不发布。

## 2026-11-02：新版权限页面完成但门户仍指向旧版

两端门户权限卡仍指向旧权限页，原生管理员刷新只读取旧权限且没有保存当前能力，导致用户无法从实际入口到达新版。现改为门户直达新版授权页；旧页面继续兼容只读，系统治理仍限定管理身份。独立读取并绑定当前角色的能力；任一权限读取失败用明确不可用状态清理旧入口，不伪造授权模式，不回退放行。组织切换和隐藏丢弃迟到结果。

跨组织复制入口改按15类配置的分享或接收能力显示，不依赖权限分配资格；复制页只列出已授权类型和操作，仅接收部门配置时直接进入部门接收列表，不先请求无权的场地来源列表。检查使用 `server/test/authorizationPortalEntry.test.js` 的实际页面与权限方法、`authorizationMiniPage.test.js`、`organizationCopyMiniPage.test.js`，以及 `web/tests/e2e/authorization-portal-entry.spec.js` 从门户真实点击后检查新版三页签、普通岗位仅接收入口和无权限隐藏。实体手机与Pad未现场验证，浏览器夹具不能代替原生设备结果。

同轮补齐岗位性质的人事字典常规入口、受信导航白名单和能力映射，入口仅凭当前角色的岗位性质读取权限显示，不推断旧权限；`scripts/assignment-nature-entry-test.js` 以及三档Chrome共6项入口检查通过。原生现场结果由微信实际操作另行记录。

完整CI随后发现旧权限保存导航测试仍假定门户进入旧管理页。该用例明确限定切换前兼容模式，改为通过真实客户端路由进入旧深链并保留历史栈；原保存中禁止返回、保存后回读和返回门户的全部断言保持不变。切换后的旧页面只读和新版门户三页签分别独立验证，不能为保住旧测试把门户指回旧页。

后续消息批量操作VM夹具的严格依赖白名单缺少门户新增的授权读取、复制入口判断和授权语言库三项。逐项补齐，未改消息断言；全仓查找门户与权限工具的执行夹具并复跑相关消息、管理员权限、会话切换、隐私、旧页状态和门户导航检查，防止只跑新增测试遗漏旧调用方。

## 2026-11-03：权限文案跨情境复用与确认信息缺失

本轮补充发现：人事模板同名资料项按提示文字反查，会定位到错误项目；函数语料交给只接受字符串的格式器，会把函数源码显示给用户。模板保存改用服务端结构化理由、提交数组索引和保存开始时的稳定资料项标识；编辑期间改变表单后只定位仍存在的项目。填写说明超过 200 字直接调用批准的完整语料函数。防复发检查为 `server/test/hrTemplateValidationView.test.js` 与 `scripts/hr-template-save-continuation-test.js`，覆盖重复名称、无可信索引、201 字说明和合法保存后的回读。

评分结果使用独立超时控制器时，重新包装成普通 Error 会丢失已审核的超时提示。现在用前端可信错误封装传递公共超时语料；浏览器 `admin-results.spec.js` 的时钟推进用例验证超时后明确重试、不显示空列表且重试不触发写入。审核条件、模板与公示范围的完整句、分组和岗位主体由独立语言 Agent 复核；这些静态检查不替代实体设备验证。

现象：身份、允许规则、禁止规则和分配委托共用功能及字段标题，无法识别许可方向；原生预览缺少范围等完整信息；零受影响岗位被误说为设置没有变化。组织复制的来源与目标选项缺少明确标签。

根因：文案按同字复用，未区分使用权与分配权，也未由独立语言角色审阅完整场景。修复按 `docs/copy/authorization-context-20261103.md` 的六项结构和独立语言稿逐条实施；两端依 kind/effect 选择语料，原生补全预览，无已发布身份提供身份设置入口，复制明确来源和目标。授权判断和保存参数保持原逻辑。

针对性检查：`authorizationMiniPage.test.js`、`authorizationSimplification.test.js`、`organizationCopyMiniPage.test.js`、`organizationCopyPresentation.test.js` 共 24 项通过；按钮居中审计 979 项、页面注册 39 页通过，网页构建通过。实际浏览器与独立语言复审继续登记在本轮语料文档；未完成实体手机与 Pad 现场验证，不能以静态检查替代。

## 2026-11-02：权限新页面按钮层级、选择反馈与纵向间距缺失

原生实测发现规则操作连续使用大按钮，编辑页平铺62组资源，日期选择行与“不限制”按钮没有纵向间距。页面局部选中样式被通用按钮覆盖，启停开关遗漏项目蓝色。网页复制页3处下拉框使用未定义完整表面的field-select，页签使用active而共享样式要求tab-active。只验证元素存在和按钮居中不能发现这些视觉问题。

逐文件手写修复：规则操作采用场地已有紧凑蓝色编辑/复制及浅红删除文字；启停复用蓝色原生开关和网页UiSwitch；选择采用蓝边浅蓝背景并保持禁用态。能力按业务折叠和搜索，过滤不改变已选值。复制字段复用标准field-input，页签按实际数量等分。原生日期和操作区由语义容器统一间距，不增加空白占位。

检查包括authorizationMiniPage的12项方法测试、authorization.spec.js的三档按钮边界、开关、允许禁止切换及搜索保留选择，以及organization-copy.spec.js的标准字段、接收映射、确认和回读。浏览器保存使用隔离内存响应，不冒称生产保存。原生编译与真实点击证据见authorization-native-ui-refinement-20261102.md；实体手机、Pad竖屏和横屏未完成现场验证。生产权限切换与本轮前端发布分别报告。

## 2026-11-10：背景锁审计未识别混合样式表达式

签署页的 page-style 同时包含顶栏变量与 confirmHelp 的 overflow:hidden 条件，旧审计只接受整个属性由一对 Mustache 包裹，误报缺少背景锁。审计改用现有逐字符 WXML tokenizer 取得完整 page-meta 属性，再逐个读取其中表达式；不修改产品布局、不跳过签署页。补充混合属性正确锁定、遗漏真实标志仍拒绝、前置表达式含大于号三项正反例。控件检查及严格UI审计通过；不据此声称实体设备验证完成。

## 2026-11-10：审核未读计数的历史列排序规则不同导致消息接口失败

生产只读检查发现 getUnreadCounts 当日有8条排序规则冲突日志。information_schema 确认 audit_read_cursors.last_read_status 使用 utf8mb4_0900_ai_ci，而 audit_submissions.status 使用 utf8mb4_unicode_ci；countOwnUnread 直接对两列执行隐式 `<=>` 比较，MySQL拒绝查询。既有隔离测试两列排序规则相同，未覆盖历史结构差异。

仅在状态比较两侧明确使用 utf8mb4_unicode_ci，保留空值安全比较、步骤比较、当前组织、提交人、当前岗位和统一授权过滤；不修改生产结构或业务记录。没有结构变更，因此不新增迁移。

防复发检查在 authorizationIntegration.test.js 调用的 auditVerificationAuthorizationCases.js 中，将隔离库游标列设为生产所用的不同排序规则，先确认旧比较真实抛出 ER_CANT_AGGREGATE_2COLLATIONS，再通过HTTP执行 getUnreadCounts、markSubmissionRead、markAllSubmissionsRead 并回读游标。覆盖首次未读、相同值已读、空游标状态、状态变化、步骤变化，以及其他岗位和其他组织记录拒绝写入；既有禁止规则和502条批量用例继续执行。隔离数据库专项、租户SQL审计和时间体系审计通过；未据此宣称已发布或手机现场验证通过。

## 2026-11-11：评分性质条件必须贯穿编辑、待办和不可变计算依据

新增性质限制时，原评分规则编辑工具只保留身份字段；待办索引将所有全员范围视为覆盖其他条款；v2 计算投影不含性质。如果仅加表单或列，会出现旧编辑清空限制、目录与提交资格不一致、受限全员条款吞掉另一性质目标，或性质变更未进入历史摘要。

修复为评分人、被评分人各自保存性质集合，旧版省略时保留可唯一对应的限制；目录、表单、提交、任务统计和待办都核对同一岗位。只有不限性质的全员范围才能覆盖其他范围。带明确性质的新提交使用 v3 快照，原 v2 固定投影及旧记录不变。两端编辑先选性质，联动清除和旧范围变化分别确认，角色变化后丢弃确认。

防复发检查：`scoringSnapshotNatureCompatibility.test.js`、`scoringNatureTodo.test.js`、`scoringNatureMini.test.js`、`admin-rule.spec.js`，以及 `authorizationIntegration.test.js` 中真实 HTTP 保存后回读、旧请求保留和非法性质拒绝用例。浏览器固定应答与小程序方法测试不是实体手机/Pad现场验收，发布记录必须分别说明。

## 2026-11-13：身份性质限制启用必须约束实际进程及回退版本

原启用命令只有确认参数，不能证明全部实际进程理解关联限制，旧回退版本也可能忽略待配置岗位。启用现复用授权协议 2、部署锁和独立兼容回退检查，在组织启用的同一事务更新最低协议及受保护 SHA；启用前后核查全部实际进程。发布与回退继续执行现有协议检查，不允许降级最低协议。检查为 `identityNatureCutover.test.js` 与 `authorizationDeployment.test.js`，覆盖旧协议拒绝、进程不一致、事务回滚及共享发布锁。未在生产运行的启用不得记录为已部署。

## 2026-11-13：网页授权生效时间保存必须按小时换算系统时区

授权规则编辑页将系统时区偏移小时乘以 60000，误按分钟处理。UTC+8 下输入 10:15 会写成 10:07Z，重新打开变为 18:07。修复仅将小时到毫秒的换算改为 3600000；UTC 请求精度、已存规则和权限判断不变。

防复发检查：`web/tests/e2e/authorization.spec.js` 的规则新增、预览、保存及重新打开用例填写起止日期时间，核对 UTC 请求值与重开控件值，在 Chrome 手机、平板和桌面尺寸执行。固定应答浏览器回读不是生产数据库或实体手机验收。

## 2026-11-13：具体审批申请重复展示模板条件配置

具体申请的当前审批、下一步和流程节点同时展示条件组与条件摘要，使办理者误把配置规则当作当前操作说明。两端仅移除这些具体申请展示；模板配置、创建与编辑的指定岗位、服务端条件及判权均保留。语言 Agent 已批准纯删除，不新增替代文案。

防复发检查：`web/tests/e2e/audit.spec.js` 的 `application detail retains workflow actions without template condition explanations` 使用带两组条件的返回数据，验证条件及旧摘要不显示，步骤仍显示，实际点击审批提交正确 stepId；Chrome 三档 3 项通过。`auditConditionView.test.js` 的 4 项配置展示检查和 `auditSubmissionActionPage.test.js` 的拒绝/获准操作检查通过。构建、页面注册、原生兼容、按钮/控件/滚动/键盘审计通过；网页视觉对齐 87 项通过。首轮视觉对齐因预览服务未启动失败，启动本轮独立预览后重跑成功，不忽略失败。微信官方编译与实体设备现场结果由本轮主任务另行记录，本条不能替代。

## 2026-11-14：权限查询混淆授权配置与具体业务资格

旧查询将已匹配授权、超级管理员保留权限和仅存在业务入口统一解释成仍需业务检查，且搜索时改变默认过滤范围。用户无法区分已授权、禁止、未单独授权和无法确认。新增授权分类字段，保持旧客户端字段兼容；两端默认仅已授权，全部目录须明确切换，搜索不改变范围。具体数据范围、资料项和禁止规则按实际结果展示，不再给每项重复泛化说明。

分配列表按工作角色、权限角色及具体操作分层折叠，并延迟创建隐藏内容，避免大量权限挤在一屏。检查为 `authorizationExplanation.test.js`、`authorizationIntegration.test.js`、`authorizationMiniPage.test.js`、`authorizationSimplification.test.js` 及 `web/tests/e2e/authorization.spec.js`，覆盖全目录与默认范围、未知状态、同人不同岗位、大规模折叠及保存回读。语料必须先由独立语言 Agent 审核再接入；短标签去句号不能误删完整确认或拼接分句标点。

## 2026-11-15：历史评分目录被活动结束和全局最新公示同时隐藏

第四十三届当前考核活动结束后，`getRateTargets` 直接返回空目录，导致普通用户无法查看仍有权访问的评分对象。公示入口又只按全组织发布时间选择最新活动，结果选中了发布时间较晚、但只配置给少数岗位的外联部子考核，使主办考核的查看规则无法使用。生产只读核查同时确认 10,438 条评分快照全部有效，776 个有效岗位全部通过岗位性质与身份类别校验，因此问题在活动选择与展示逻辑，不在历史数据。

修复后，活动结束时仍返回当前工作角色有权查看的评分对象，并以只读状态禁止提交或修改；最近公示改为依次检查发布时间从新到旧的活动，只有当前岗位命中查看或评优规则且对应条款存在时才选择。检查为 `scoringCurrentAssignment.test.js`、`scoringPublishedActivitySelection.test.js` 和 `web/tests/e2e/scoring-directory.spec.js`。后续不得把“全组织最新”直接等同于“当前用户可访问的最新”。

同期通讯录增加岗位标签筛选。同类标签 OR、不同类别 AND，所有类别必须落在同一条岗位记录；标签只从已授权通讯录结果生成。检查为 `contactDirectoryPolicy.test.js` 和 `web/tests/e2e/contact-directory.spec.js`。以后增加人员筛选时必须同时验证跨岗位拼接、同名字典 ID、搜索组合、无岗位联系人和失败后保留旧内容。

## 2026-11-16：多维标签筛选被纵向铺成高表单

初版通讯录标签筛选把四个维度逐组展开，手机端接近半屏，视觉上像配置表单，主要搜索和联系人被推得过远。设计复核确认问题出在对分组完整展示的机械理解，不是分组数量或数据本身。

现在统一为“单行入口 → 横向分类导航 → 单一活动标签云 → 短规则说明”。收起状态只显示入口、数量、清除和展开箭头；展开后只显示当前分类标签，已选数量由入口和分类数字表达，不再为每个已选项增加摘要行。手机分类导航可横向滚动，Pad 使用同一行自适应等分；标签云自然换行。

要求已写入 `docs/ui-kit.md`、`docs/ui-components.md` 和 `docs/ui-page-templates.md` 的“紧凑分组标签筛选”。`contact-directory.spec.js` 在 Chrome 手机、Pad 竖屏和桌面验证展开后只有一个标签云且筛选器高度不超过 200px；后续相似筛选不得恢复为多组纵向长表单。

2026-11-22：通讯录人员卡片与普通端评优名单共用样式，姓名和蓝色身份类别气泡同排，下方显示部门与职能组。通讯录保留部门分组和整卡打开详情。`contact-directory.spec.js` 验证气泡和正文位置、长值边界、键盘进入，以及打开详情前不请求补充资料。

## 2026-11-14：审核岗位性质确认引用未声明的取消文案

审核模板改变岗位性质、需要清除不兼容身份类别时，确认窗口引用了本模块未声明的取消键。该引用来自此前身份性质功能提交，并非本轮短文案调整删除。改为复用公共 `common.actions.cancel`，不新增同义语料。原检查没有实际触发这一分支，故补 `auditNatureConfirmation.test.js`：取消文字有值、取消不修改配置、确认仅清除不兼容身份三项行为在一个实际方法用例验证；连同 `authorizationAuditMini.test.js` 共3项通过，39页注册及原生兼容检查通过。副本生成与微信官方编译由本轮主任务统一执行，未在此冒称现场通过。

## 2026-11-19：签署页页面比例失真与长 PDF 首次加载过重

现象：横版、带 90/270 度旋转或裁切框的 PDF，以及带 EXIF 方向的手机照片，在签署页会被压扁或拉成长竖版；部分多页 PDF 能提交却打不开书写或定位页。根因有三处：预览使用 PDF 原始 MediaBox，而不是阅读器显示的 CropBox 与 Rotation；照片按未纠正的 EXIF 宽高传给 Canvas；客户端首次就请求 4096 像素预览并共用 15 秒请求上限。最终 PDF 盖章还直接使用未旋转坐标，旋转页面的落点会错误。

现在服务端统一从实际显示页面计算宽高，照片先自动纠正方向；签署页先用 2048 像素页面进入可操作系统，再在后台升级到 4096 像素。PDF 最终叠加按页面 Rotation 反向投影印章，预览、图片合成和 PDF 合成使用同一坐标。书写工具增加硬笔、软笔与 0.15、0.3、0.5、0.8、1.2 毫米五档笔宽，并增加左右位置、上下位置和居中控制；所有调整继续进入步骤撤销历史。

防复发检查：`auditSigningAspectRatio.test.js` 以真实横版、竖版、90/180/270 度旋转和 100 页 PDF、EXIF 照片验证显示宽高、最终盖章位置和方向；`auditSigningPenStyles.test.js` 验证五档宽度逐级可辨及软笔连续边缘；`auditSigningCanvasLoad.test.js` 验证先显示 2048 像素页面再升级 4096 像素。网页签署专项覆盖五档笔宽、上下左右位置、居中、撤销重做和原有多页签署流程。微信官方编译、模拟器页面操作及实体手机或 Pad 现场结果必须分别记录，不能以浏览器或静态审计替代。

本轮针对性结果：网页签署专项在 Chrome 手机、Pad 竖屏和桌面尺寸共 63 项通过；网页视觉对齐 87 项通过。临时隔离 MySQL 上完成真实 HTTP 审批回读、PDF 原件元素保留、最终文件验签、v3 几何、重复请求、密码凭证和跨组织隔离检查。最终微信官方预览编译主包及 6 个分包通过，共 4,471,354 字节；模拟器实际打开 1600×800 横版、100 页模拟文件，确认先发出 2048 像素请求、高清 4096 请求失败后页面仍可编辑，并实际打开画笔设置与图层面板，确认无 Canvas 覆盖、零高度或异常。实体手机、Pad 竖屏和横屏尚未完成现场验证。

## 2026-11-20：签署页面返回审核详情后继承横屏

现象：空白签名板和文件签章页面从顶栏返回审核详情后，详情页均可能保持横屏。根因是用户通过通用 `navigateBack` 返回，不经过签署页的取消方法；审核详情自身又没有方向声明，旧页继承了签署页最后设置的横屏状态。后续确认文件直接书写与位置调整页虽然声明 `auto`，仍可能继承设备或页面栈上一屏的方向，因此不能只修强制横屏的空白签名板。

现在审核详情在打开空白签名板、文件直接书写或位置调整页前都记录当时窗口方向，签署页顶栏返回会先经过签署页取消逻辑，详情页再用自身 `page-meta` 恢复原方向，320ms 后恢复 `auto` 跟随设备。文件签署内容仍使用 `auto`，只有空白签名板强制横屏。防复发检查为 `auditSigningReturnOrientation.test.js` 和 `ui-navbar-test.js`，同时覆盖空白签名板、文件签章入口及顶栏返回接管。微信模拟器实际通过文件签章页顶栏返回审核详情，窗口保持 390×844 纵向，方向记录依次为 portrait、auto，异常为空。实体手机和 Pad 横竖屏未完成现场验证。

## 2026-11-20：签章面板挤压画布，原生画布遮住浮层及控件

画笔设置与图层原先占用画布尺寸，竖屏扣除高度、横屏扣除宽度；打开时又切换紧凑布局并重新测量，PDF 随面板重新适配。原生允许对被遮住的控件进行自动化点击，单测尺寸和事件因此漏掉了遮挡。实际窗口发现常规定位和 Portal 都会被原生 Canvas 覆盖，截图中仅画布外的内容受到遮罩。底栏及面板还继承了普通按钮的最小宽度，遮住翻页箭头，移除图层按钮也被截去一部分。

两端把画布放在常驻轨道，设置和图层浮在同一视口上，标题和关闭独立于滚动正文。小程序的两个面板限制在同一画布区域，给工具栏和底栏留出独立空间。原生在浮层打开时用等比预览帧承接显示，后台画布继续原尺寸绘制。临时帧失败时控件可用，关闭可回到实时画布。触点、相机和像素尺寸统一基于常驻视口。横竖屏变化和顶栏占位更新会触发有限次视口重测。图层入口只显示名称，面板显示当前页的数量、空状态和实际目标。

防复发检查为 `auditSigningCanvasLoad.test.js`、`scripts/ui-audit.js --strict` 和 `web/tests/e2e/audit-signing.spec.js`。浏览器签署专项 66 项通过，五种工作区尺寸反复切换时比较画布矩形、像素缓冲和缩放后的绘制结果。微信模拟器用竖版预览、100 页分页和印章测试数据，确认 3.05 倍缩放下的画布坐标、缓冲与相机一致。横屏页面宽 844px，滚到末项时 44px 高的“移到中间”按钮完整位于正文内，点击后更新位置。实体手机和 Pad 两方向仍需现场验证。

## 2026-11-20：跨多级返回时审核详情的方向切换影响门户

上一轮让审核详情在从签署返回后暂时设为进入前方向，320 毫秒后再切回自动旋转。这个局部恢复只测试了签署到详情一步，也让原本按竖屏显示的审核详情变成了可旋转页面。继续返回门户或经审核列表返回时，导航可能与方向切换交错。

小程序统一采用竖屏默认值。门户、审核详情和签名管理明确声明竖屏。文件签署使用自动方向，只有空白签名板固定横屏。签署工作区显式返回时统一交还竖屏，审核详情返回后不再延时切换方向。专项测试扫描 39 个页面的配置，并以连续返回为模拟器验收项。

微信模拟器分别执行竖屏文件手写经顶栏退出、横屏文件定位确认、审核空白签名板的原生返回、签名管理横屏签名经顶栏退出。每条路径沿原页面栈回到门户，审核详情、待审批列表、签名管理及门户的测量值为 390×844。横屏文件定位通过模拟器设置验证返回，自动跟随设备和实体手机、Pad 的物理旋转仍需现场验证。
## 2026-11-21：考核评分已提交记录打不开，公示拖住评优名单

第四十三届大活动共有 10,438 条记录，计算快照约 153 MB。公示每次读取整批评分记录，即使命中结果缓存也传输无关的答案依据，随后还对每个成员线性查找。小程序先等公示处理完才显示独立返回的评优名单。小程序和网页又把活动已结束误作禁止打开已评分卡片。

普通评分目录只读取当前岗位的完成标识和被评岗位快照。已提交卡片可打开原题和原始答案，结束后的保存由服务端拒绝。公示只向有业务资格的读请求加载按数据版本缓存的摘要，由后台逐个预计算，未命中时按每批 256 条连续读取并验证原快照。评优按已匹配条款查询，两部分独立显示成功、失败和重试状态。小程序去除逐条递增的动画延时，分组和扁平两种响应只向视图发送实际展示的一份列表，按岗位键渲染同名成员。身份类别单独渲染为标签。

回归覆盖 `scoringCurrentAssignment.test.js`、`scoreRecordRevisionIntegration.test.js`、`scoringHistoricalFailurePropagation.test.js`、`scoringPublicationView.test.js` 及网页 `scoring-directory.spec.js`。上线核查分别记录首次目录读取、公示的首次计算与缓存命中、评优返回和真实页面耗时。

使用第四十三届的普通工作角色在微信开发者工具打开公示，生产旧版的首次 `getPublicResults` 请求在约 15 秒被客户端取消，手动重试 9.02 秒返回 HTTP 200，显示 89 人。旧版即使命中评分缓存也会整批读取历史记录。服务端使用含历史岗位的摘要，先检查公示权限，且只在评级条款需要时读取评级区间。

结果公示和评优的重试按钮位于纵向空状态卡片内，继承常规按钮的 `280rpx` 弹性基准后被拉高。重试按钮改为随内容定宽且不伸展，手动重试只请求失败的部分。验收时从门户进入评分，核对失败、重试、切换到评优名单三种状态，以及 Network 中的实际请求次数和耗时。按钮保留 `button-alignment-test.js` 和 `ui-audit.js --strict` 检查，并单独记录现场验证结果。

候选服务端在生产数据上以只读方式执行完整公示处理函数，返回 2 组、89 人。首次无缓存计算 4.51–7.58 秒，命中进程内测试摘要 133–174 毫秒，未包含公网和界面渲染。快照查询已采用 `idx_sr_activity_org_submitted` 范围扫描。将每批扩大到 512 条的单次试验耗时 17.71 秒，保留 256 条。没有摘要缓存时，首次读取仍超过 1 秒。

首次查看不再把重算历史快照作为正常读取步骤。发布切流前使用原算分器生成存量公示结果，持久化该活动的岗位得分、必要的历史岗位字段及计算校验结果。普通查询按组织、活动、格式版本的主键读取，并同时比对当前评分版本。后台重建写入前事务内复核版本，防止慢批次覆盖新结果。活动删除随外键清理。快照重算仍分批走 `idx_sr_activity_org_submitted`，数据异常仍按原规则处理，不用不完整输入推算名次。

小程序和网页先显示首批最多 32 条可见结果，再串行预取最多 64 条的后续批次。每组保留 16 条渲染窗口和连续名次；较慢批次到达前只在所翻页面显示等待。每批复核访问权限与公示内容版本，版本变化从首批重新开始，旧客户端仍可一次取得完整结果。检查项为 `scoringPublicationMaterializationIntegration.test.js`、`scoringPublicationView.test.js` 和网页 `scoring-publication.spec.js`。

## 2026-11-21：评优已指定人数超额，保存只提示重试

只读核对第四十三届「第二学期工作考核」为两组固定名额 8 人和 3 人。第一组有 5 月 30 日的 3 条和 6 月 11 日的 8 条已存记录，第二组 3 条，合计 14 个不同岗位、14 位不同成员。按第一组原有 11 个岗位与现行名额比对，保存请求返回 `quota_mismatch`，发生在写入前。旧界面只显示实存合计，没有同时说明规则要求的 11 人。名额错误文字经前端响应过滤后丢失了具体原因。

服务器返回结构化的名额和所属条款。小程序及网页区分已指定人数、固定名额与超额人数；编辑后按当前规则校验并保留失败时的选择。修正由有资格的用户选择具体成员并保存，打开名单不会删除历史成员。多个条款一起提交时保留岗位性质条件，业务拒绝保留错误码，写入后在同一事务中回读，避免提交成功后把额外的读取失败当作写入失败。

`auditTemplateSaveIntegration.test.js` 的评分授权用例执行真实 HTTP 和隔离 MySQL，覆盖现行名额变小、超额拒绝保留旧名单、修正保存与回读。网页 `scoring-publication.spec.js` 和 `scoringPublicationView.test.js` 覆盖人数展示、同组选择及保存反馈。生产只读核对，没有修改名单。

后续现场反馈发现，评优保存复用了 `home.saved`，该键实际对应关闭恢复码。评优改用独立成功提示，保存确认和断线回读确认共用。人数不符时，点击确认即时显示具体差额，同时保留草稿和详情提示。组头沿用原有布局，每组独立卡片；展开和浏览不触发写请求。共享人员选择器的草稿数量通知仅供明确开启的页面使用，普通调用方仍只在确认时收到提交事件。

发布回归中，场地规则隔离测试未加载真实的跨日时间格式化模块，旧周期规则列表的转换抛错，编辑器随后显示默认周规则。测试恢复真实依赖后，两类规则以原参数保存，经 HTTP 与数据库回读验证，14 个日期的占用片段一致。日程测试数据补齐真实岗位关联，评分独立脚本补齐测试进程的连接配置，避免错误地连接业务库或跳过原有断言。

## 2026-11-22：权限配置只能逐项找，查看组会混入办理权限

原来只有权限角色草稿在未搜索时可以按业务模块全选。单独分配、分配资格和二级业务组只能逐项选择。两端现在共用模块、工作分组、具体操作三层显示，打开模块即展示二级组。按主要用途区分常规办理与配置维护，查看评优名单与指定评优人员分组，删除、导出和组织间复制另列。已发布角色在分配页供分组查看，不能被批量操作解除绑定。

批量选择只更新草稿里的原能力键，搜索时只处理当前结果；选项仍受可分配目录、分配资格和服务端范围约束。检查 `authorizationSimplification.test.js` 的目录不重不漏及查看组隔离，`authorizationMiniPage.test.js` 的方案、自定义、分配资格交互，以及网页 `authorization.spec.js` 的搜索后批量选择、保存草稿与重新打开。

## 2026-11-22：超级管理员打开角色发布预览返回无权限

生产当时唯一的权限角色是从未发布、无规则引用的旧草稿，109 个权限中有 8 个被现行能力目录分类为仅由超级管理员持有。角色发布校验拒绝该内容，但响应状态没有区分草稿与操作人权限。未发布草稿不能用于权限分配。

在线迁移只更新未发布、无规则和历史引用且清理后仍有一般权限的草稿，保留原稿审计并更新版本，不改有效规则和发布历史。剩余受限草稿两端列出具体权限，可在编辑页移除再保存。已授权查看者可以查阅历史版本，其中特殊权限不可通过恢复重新发布。角色发布、分配、历史读取和业务判权继续独立核验。

专项检查在隔离 MySQL 上复跑迁移两次，以真实 HTTP 参数完成发布、分配、保存后回读，并核对含特殊权限的历史仍可读且恢复被拒。两端用例覆盖受限名称、移除后保存、历史展示和确认按钮隔离。生产只读核验使用实际草稿数量和权限键，不创建或发布测试角色。

## 2026-11-23：本人补充资料无适用字段仍展示填写状态，旧草稿失权后仍提交成功

接口已按本人在当前组织的有效岗位合并适用字段，但未区分配置了字段却全部不适用与真正未配置。两端在零匹配时继续展示填写说明、审核状态和空卡。保存接口也会忽略草稿中已无权填写的现行字段，甚至在无适用字段时返回成功。现行字段失权现在整单拒绝，不写任何值或审核事件。两端隐藏零匹配的补充表单和附属状态，保留基本资料、通讯录、模板不存在和失败重试状态。直接保存时，其他字段的待审核值及其审核状态继续保留。

`selfHrProfileApplicabilityIntegration.test.js` 在隔离 MySQL 重跑迁移两次，通过实际 HTTP 回读多岗位、两组织、零匹配、撤权拒绝及生效值和待审值分别保留。`selfHrProfileSession.test.js`、`hrProfileSubmissionStatus.test.js`、`hrProfileUiContract.test.js` 检查会话、存储状态与小程序渲染条件。Chrome `profile-layout.spec.js` 在电脑、手机尺寸和 Pad 竖屏视口共 6 项通过。实体手机和 Pad 现场未验证。

## 2026-11-23：网页评分结果导出格式一行一个

评分结果的 CSV 和 Excel 按钮同为等价格式选择，原来直接放在纵向 `.stack` 容器内，两项被拉成两条整行按钮。该组件使用两列等宽布局，失败提示占完整一行，两个按钮继续平排。使用现有按钮语料与操作，未改变导出参数。

Chrome `admin-results.spec.js` 在 320px 宽下核对正常和拒绝后的两个选择按钮顶边、横向间距及右边界，并保留 3 种导出的失败重试与有效下载检查。两个用例在 3 个项目共 6 项通过。此项为网页变更，实体手机和 Pad 横竖屏未现场验证。

## 2026-11-23：获得本组织查看或改名权限后，系统管理仍不显示组织入口

两端系统管理只按超级管理员身份展示组织区域，未使用已有本组织查看和改名权限。现在按两项操作独立显示入口，普通岗位只展示当前组织。仅获得改名权时用已认证的会话组织名称准备编辑，并按保存响应更新界面；无需组织目录或全局设置读取权限。新建组织、删除组织和设置平台默认组织继续验证超级管理员身份。

`systemOrganizationControlsMini.test.js` 验证两种组织操作及超级管理员限制。`admin-settings.spec.js` 的 36 项 Chrome 测试覆盖三档视口的只读、仅改名、保存回读、全局操作旧流程和窄屏控件。实体手机和 Pad 横竖屏未现场验证。

## 2026-11-23：补充资料填写范围只有接口，组织资料模板中没有编辑入口

将设置放入两端组织当前资料模板处。选定一个资料项后，可以添加或移除岗位条件组。同一组必须由同一岗位满足，不同组任一匹配即可。空条件组不能保存，移除全部条件组后明确显示全员适用。只读授权可核对范围，单独持有修改权的岗位可直接读取配置接口，不依赖模板库读取授权。保存绑定模板编号和版本，冲突保留草稿并确认后重新读取，确认写入但回读失败时只允许重新读取。

`hrProfileApplicabilityControlsMini.test.js` 用实际小程序资源副本验证 3 项操作。`hr-profile-applicability.spec.js` 在三个 Chrome 视口共 12 项通过。`selfHrProfileApplicabilityIntegration.test.js` 在隔离 MySQL 以真实 HTTP 验证配置保存回读、保留其他资料项、拒绝旧版本和清空后本人可见结果。实体手机与 Pad 横竖屏未现场验证。

## 2026-11-24：审核、场地和组织规则界面误报办理事实

网页审核列表把业务拒绝当成空列表，把待办的当前序号当成总步数，详情将从 1 开始的序号加 1，把编辑事件编码直接展示，并把印章或文件签署记作个人签名。两端场地自动通过曾显示快照中的人员为人工审批人。修复使用实际序号、成功状态、材料类型、首次提交事件和自动通过标记。证据不足的旧提交记录显示缺失。使用 `audit.spec.js`、`audit-assignment-label.test.js` 和 `venue-detail.spec.js` 覆盖上述结果。

网页验签读取扁平别名时却依赖词表的嵌套结构，成功响应因此显示为核对失败。两端曾在编号或文件变更后保留旧结果，签署第 2 页失败后也可能重读第 1 页。修复引用正确词表，在有效输入改变时使旧结果失效，并将签署重试指向上次请求的页面。使用 `audit.spec.js`、`audit-signing.spec.js` 和 `auditVerificationResultFrontend.test.js` 检查真实显示和重试目标，验签组件测试随实际管理入口迁移到工作台分包。

评分范围的关系将配置人和实际查看人混在一起，长选项在 320px 浏览器选择框内被截断。改用短选项和独立的关系说明。身份卡的有效期只随已有的码显示。验证包含 320px 浏览器实际范围选择、两端代码编译，以及身份卡、补充资料、通讯录规则界面。实体手机与 Pad 横竖屏待验证。

## 2026-11-24：审核模板读取受编辑候选影响，印章名单缺失被解释为空

模板列表和条件编辑候选分开加载及重试。只授权读取时不请求候选。候选失败时继续显示已读取的模板，关闭依赖候选的编辑入口。印章可用人可编辑的前提是已读到该印章的完整名单，并有印章修改权限和候选读取权限。名单字段被省略时不显示无人可用，不开放可能替换名单的操作。

`auditManagementPermissionUi.test.js` 检查小程序候选单独失败和重试、印章无名单及候选权限时不发送请求。`admin-audit.spec.js` 在电脑、手机及 Pad 竖屏浏览器视口核对只读模板、独立重试和印章配置入口。实体设备现场验证未完成。

## 2026-11-24：外部日历在基础权限或委托撤销后仍可能读取日程

外部订阅此前没有按有效委托来源加载权限，也未读取或执行组织关闭的基础能力。每次订阅读取现按凭据对应的有效角色加载统一规则。关闭日程读取后移除关系默认可读的日程；仅关闭借用来源名单读取时只影响对应来源，有明确允许的记录继续可读。撤销上级分配资格后，原受托规则不再提供读取权。

`calendarIntegration.test.js` 通过隔离 MySQL 的 HTTP 接口生成凭据并读取 iCalendar，覆盖关闭日程基础读取、关闭场地来源读取、指定记录显式授权、生效后撤销及停用凭据返回 401。订阅凭据仍按原有方式关联账号和自然人。实体系统日历刷新未验证。

## 2026-11-24：通讯录规则管理页向只读和部分获授权角色显示写操作

两端使用配置接口返回的规则创建权、逐项修改权与删除权。只读规则仍能展开查看。批量全选只纳入可删除规则，确认提交再校验名单。旧接口省略权限字段时保留原操作行为。

`contactDirectoryComponent.test.js` 在小程序组件中检查只读、部分修改和删除、确认期间撤权、小程序旧接口保存读回。`contact-directory.spec.js` 在 Chrome 的 3 档视口核对旧版默认以及部分授权的实际按钮和请求。实体设备现场验证未完成。

## 2026-11-24：角色管理入口、验签历史与消息权限不一致

旧验签名单曾只在迁移时给已有工作角色授予权限，对照组织激活会漏录。新迁移补齐待处理旧名单，组织切换事务同样建立绑定。保留其按原自然人在本组织的有效工作角色计算的语义，中心撤销后旧名单与旧绑定一起清除。新增角色和委托编辑不再提供旧名单配置权限，历史能力仍可解释。重复迁移、撤销、防恢复、跨组织及真实 HTTP 路径由 `authorizationCompatibilityRoleIntegration.test.js`、`authorizationLegacyMigrationIntegration.test.js` 和 `authorizationIntegration.test.js` 检查。

两端考核公示的新增、编辑和生成子规则按当前公示的修改权限显示。创建父公示、只读配置和汇总导出各自按相应能力提供入口。日程规则的新增和复制看创建权限，已有规则的编辑和启停看逐条修改权限，勾选删除看逐条删除权限。相应场景覆盖在 `authorization-business-entry.spec.js`、`publicationNatureMini.test.js`、`calendar.spec.js` 与 `calendarRulesPermissionMini.test.js`。

通知列表和操作、手机日历订阅曾只读原规则内容，遗漏组织基础能力关闭和分配资格撤销。两者均按有效工作角色重新读取授权。通知仍只在现有收件范围查询，日程来源继续核对原事件参与资格和权限。隔离 MySQL 检查包含关闭基础能力、独立角色授权、撤销来源与恢复。缓存版本沿用已有组织授权变更记录，未调整有效期。

仅有身份卡设置修改权的角色原来无法打开设置页。两端允许进入，接口在没有明确禁止读取时返回保存必需的开关状态及版本。只读角色仍不可保存。通讯录与日程只读规则响应只下发所见规则明确引用的人员姓名，创建和修改所需的候选仍由各自设置接口提供。`identityCardIntegration.test.js`、`identity-card.spec.js` 与 `authorizationIntegration.test.js` 验证入口、读写分离、保存回读和只读候选范围。

场地审批保存曾附带修改独立预约窗口。两端将窗口保存留在既有窗口页面。审批方式切换按实际权限，在同一事务停用被替换的配置，保留步骤和历史引用。仅授权直接安排的工作角色使用公开场地名称与日程选择安排对象，不能由此读取管理详情。管理员安排在锁定场地后检查当时的开放和活动规则。`venue-admin-schedule.spec.js`、`venue-rules.spec.js`、`venueRuleEditorIntegration.test.js`、`venueConfigurationAuthorizationIntegration.test.js` 分别覆盖权限入口、请求体、历史保留、中途失败和并发关闭后的拒绝。


## 2026-11-24：只读场地流程提示无法执行的操作，组织改名弹窗滚动锁与显示条件不一致

场地规则区在流程加载成功后，按流程创建权限显示对应的空列表提示。组织改名弹窗的入口检查授权，权限刷新时同步关闭已失去权限的表单；弹窗和背景滚动由同一个显示状态控制。人事补充资料配置改用已批准的深蓝文字色值。

`scripts/ui-audit.js --strict`、`scripts/dialog-scroll-contract-audit.js`、`scripts/dialog-keyboard-audit.js` 和 `server/test/systemOrganizationControlsMini.test.js` 分别核对色值、流程空态、弹窗滚动和组织改名操作。实体手机、Pad 竖屏和横屏未现场验证。


## 2026-11-24：权限迁移后旧测试仍读取已搬迁的入口或缺少现行结构

管理工作台搬迁、验签角色切换、公示能力拆分和工作角色文案更新后，旧测试仍使用原分包位置、原文案或不完整的数据库结构。更新测试读取实际工作台文件、按组织启用状态验证旧验签兼容入口、使用真实公示规则和岗位性质，并补齐消息授权重查的夹具。

保留人事保存回读、导航跳转、场地生命周期、组织隔离、授权撤销、禁止优先及通知目标断言。逐项失败由 `scripts/ci/run.js` 登记的测试覆盖，完整验证必须对最终提交执行。


## 2026-11-24：迁移建立的权限角色无法继续维护和分配

迁移建立的角色已经发布，但角色列表、分配选择器和服务端以角色编号前缀区分来源，导致角色不能按正常流程编辑、发布、分配或复制。现在统一检查角色版本、实际授权、可分配范围和组织边界。旧客户端更新单条历史分配时，保护已发布角色的其他分配与草稿。验签名单的旧作用范围仍由原分配的来源记录确定。

授权集成检查实际分配、编辑发布、复制和旧客户端保存。两端检查同一角色在角色列表与分配页使用常规状态和选择规则。实体手机和 Pad 现场结果另计。

## 2026-11-24：门户样式未渲染，权限分配混用人员称谓与角色名称

微信开发者工具中，门户曾使用未应用页面及组件样式的布局，导致应用图标放大、卡片失去留白。只清理可重建的编译缓存并重新编译后，同一主项目在模拟器恢复卡片、导航和应用网格，实测宫格图标为 21×21。官方预览编译与模拟器渲染分别核对，保留小程序会话和项目的原有配置。该现象需要打开门户检查代表性元素，编译完成无法证明页面实际应用了样式。

权限分配按真实分配记录显示权限角色、对象、数据范围和启停状态。按条件分配和无法核实对象的分配进入同一清单筛选，历史对象缺失时不显示管理员类别。网页局部筛选按钮随宽度并排和换行。基础开关合入已发布角色并保留原关系约束。同名角色仅在职责及版本内容等价时归并，原分配内容和历史保留。

回归由 `authorizationMiniPage.test.js`、`authorizationSimplification.test.js`、`authorizationRoleMergeIntegration.test.js` 及 `web/tests/e2e/authorization.spec.js` 覆盖分配保存回读、历史映射、筛选按钮排列、角色关联和发布预览。微信开发者工具实际打开门户与权限分配，实体手机、Pad 竖屏与横屏现场验证另计。

## 2026-11-24：滚动发布时旧开关保存可能遗漏，批量选择与筛选被拆成两行

滚动发布期间，旧进程仍会写开关或新建组织。迁移后，旧开关的成功事件在同一事务追加到成员基础权限的发布版本，并保留无关草稿。数据库在组织创建时建立首个发布版本及业务关系分配。隔离授权测试覆盖旧进程开关的关闭、恢复、回滚、新组织与组织间隔离。迁移显式对齐权限键的排序规则，避免原生 MySQL 客户端的默认排序规则与历史表冲突。

两端将分配对象筛选和批量选择放在同一可换行区域。Chrome 权限测试核对三个宽度的按钮边界、行数及批量操作排列。审核模板保存、通知删除和缓存回归的隔离库补齐新增迁移结构，并保留原业务断言。

## 2026-11-25：分配资格独立于角色，基础业务开关混入权限中心

分配资格曾使用独立列表和转授开关，普通业务也受中心基础角色限制。分配能力现在作为 `assign:<能力键>` 存入正式角色，允许持有人在同一对象、数据、资料项和期限范围内继续分配。来源失效仍使依赖它的授权失效，不允许跨来源拼接范围或向本人提权。普通业务按子应用核实的本人、参与及办理关系执行，管理操作仍按正式角色判权。

21 个纯业务能力和基础角色退出中心。普通角色的退役业务项通过新发布版本移除，旧版本与分配历史保留。身份卡关闭结果迁入自身设置，重复迁移不覆盖后续设置。旧进程滚动期间相关发布由兼容触发器同步；只改其他业务项不覆盖身份卡设置，事务回滚也同步撤销。默认转移记录不把空组织变成不可删除。

两端分配页改用搜索和多维组合筛选，同一个岗位满足全部岗位条件。改变筛选或页码清空批量选择，提交前重新取可见且可编辑的交集。可授对象在分配编辑、预览和历史中独立展示。`authorizationAllocationPolicy.test.js`、`authorizationAllocationIntegration.test.js`、`authorizationBusinessRoleRetirementIntegration.test.js`、`memberBusinessPermissionsIntegration.test.js`、`authorizationMiniPage.test.js`、`authorizationSimplification.test.js` 及 Chrome `authorization.spec.js` 覆盖上述路径。实体手机、Pad 竖屏和横屏仍需分别现场验证，静态检查不代表实体设备通过。

独立复核补齐两条边界：保存时同时检查持有人与可授对象，拒绝命中分配人本人其他岗位；禁止分配规则的有限可授对象不得在编辑时丢失，只有主动清空才改为不限定对象。HTTP 拒绝用例核对无新增写入，两端共享编辑器与 Chrome 用例核对禁止范围的保存回读。最后一次改动仍须重跑原生兼容性审计；Node 语法检查不能拦住微信原生压缩器不支持的可选链。官方预览曾先报告实际存在的登录页缺失，清理编译缓存后暴露新补丁中的两处可选链；修复不能通过更改项目编译开关或清空会话完成。

旧协议审核和评分兼容测试不再用现行接口新建退役业务权限。`seedHistoricalBusinessAuthorizationRule` 只允许明确命名的隔离库及旧协议，先核对新写入被拒且无数据变化，再建立历史夹具并从正式读取路径回读。`auditTemplateSaveIntegration.test.js` 保留原审批、字段限制、公示、组织隔离和事务回滚断言；测试不能通过放宽生产写入限制修复。

## 2026-11-26：更换搜索控件后丢失与相邻内容的间距

小程序门户的搜索框改用共用筛选外观后，底部间距仍挂在不再使用的旧类上，宫格、列表和无结果区紧贴搜索框。人工核对发现组织切换的搜索框同样遗漏底部间距，旧权限目录则遗漏标题到搜索框的间距。独立搜索与结果使用明确的间距修饰类，旧权限目录只在自身目录卡内恢复标题及列表间距，避免影响引用其样式的新版权限页面。

网页门户、工作角色页与旧权限目录已有父级 stack 间距，保持原样；小程序评分结果、通讯录、人员选择、日程及新版权限筛选也保留各自父级间距，不重复添加外边距。`docs/ui-components.md` 增加更换搜索控件时逐处检查相邻内容的要求；门户定点浏览器回归覆盖宫格、列表与无结果区。微信原生编译、模拟器及实体设备验证分别记录，不用静态检查替代现场结果。

## 2026-11-26：日程顶部身份卡间距叠加且管理身份沿用浅蓝默认值

日程的纵向布局使用卡片内边距作 gap，共用 Hero 宿主又自带底部外边距，导致首控件离顶部卡片过远。两端 Hero 都将 tone 默认设为 blue，省略页面属性时不会随管理身份变深蓝。日程首页、详情、编辑、规则与手机日历设置共用一处布局：Hero 底部间距归零，页面以卡片间距分隔内容区。网页本来只有一处间距，保留不变。

共用组件按当前会话角色计算配色，已识别身份优先于旧页面传值；管理操作权限不用于推断管理身份。小程序既有身份变化事件及页面显示刷新同时更新姓名、角色和配色，网页响应式读取同一会话。`workspacePageResume.test.js` 核对角色切换、与旧 tone 冲突时的正确颜色、页面重显和监听清理；日程 Chrome 回归核对实际角色切换、管理权限与身份的区别及单次间距。微信及实体设备覆盖分别记录。

日程与门户修改阶段的网页完整交互回归 1,236 项通过，三档视觉对齐 87 项通过；后续新增参会人功能的最终完整验证另按最终提交记录。日程在 393px、768px、1280px 的顶部卡片与首控件间距分别为 11px、18px、10px。组件及页面恢复测试 5 项通过。微信模拟器门户在 430px 和 768px 的宫格、列表、无结果三种状态分别保持 12px 和 18px。日程重新编译后曾短暂只显示背景，再次进入恢复，未捕获到首个错误，不能确定原因；重进日程及打开新增页均显示深蓝管理身份卡，首控件间距实测 18px。组织切换仅临时展示搜索控件并使用 2 个真实组织核对，首组织卡间距为 18px，重进已恢复原显示条件。旧权限目录以 3 位真实管理员在 768×1024 模拟器核对，标题到搜索为 10px、搜索到首卡为 18px。实体手机、Pad 竖屏和横屏尚未完成现场验证。

## 2026-11-26：场地规则弹窗标题蓝条在 Pad 上放大并贴近文字

场地规则正文通过 root-portal 展示，原有 Pad 蓝条覆盖使用 page 祖先选择器，未覆盖弹窗内标题。文字内距已经使用受控 px，蓝条却继续使用 8rpx×28rpx，造成粗长且贴字。规则弹窗的唯一分区标题增加专用类，以手机 3.5×14px、Pad 5×20px 限定蓝条，保留原有垂直居中和标题内距。不修改网页：实际 Chrome 在 393px、768px、1280px 三档的蓝条为 3.5×14px，文字净间距分别为 6.5px、8.5px、6.5px。

修复后官方重新编译并在微信 768×1024 模拟器打开同一真实场地规则，标题左内距实测 12px，截图确认蓝条变细变短、与文字分开；伪元素尺寸来自源码，未冒充原生矩形测量。UI 严格审计、兼容性、弹窗滚动及键盘检查通过。设备尺寸不依赖 page 祖先的规则已加入 docs/ui-components.md；实体设备及该弹窗手机、横屏模拟器尚未验证。

## 2026-11-26：场地待审批的审批历史与刷新按钮高度不一致

共用待审批列表的历史入口与刷新入口分别使用 text 和独立尺寸：历史有 42rpx 最小高度再叠加内边距，刷新只有 6rpx 内边距与 line-height:1，Pad 下显著一高一扁。两者改为原生按钮，共用 pending-header-button 的紧凑高度、对称内边距和无单位行高，并在局部抵消通用大按钮的尺寸覆盖。刷新加载期间禁用，工具行可随宽度换行。

微信 768×1024 实测管理端两个按钮高度均为 32px、顶边均为 502.525px；独立待审批页高度均为 32px、顶边均为 458.725px。截图确认文字居中，真实刷新成功、历史页面可打开并返回。按钮居中、控件完整和页面注册检查通过，统一工具行动作尺寸的要求加入 docs/ui-components.md。验证期间曾出现页面脚本未注册，仅清理官方 compile 缓存后恢复，保留配置与会话。实体设备及这两个入口的手机、横屏模拟器未完成现场验证。

## 2026-11-26：新增场地活动无法同时设置参会人

原活动占用表单只提供名称和时间，参会设置只能在保存后的详情单独维护。两端现在复用共享参会来源与人员选择组件，支持指定自然人和按工作角色条件添加；活动及明确修改的名单在同一事务保存。未修改或未能加载名单时省略名单参数，旧客户端继续保留原名单；明确清空发送空数组并检查版本。读取、修改、活动配置和共享场地权限分别验证，不因进入活动编辑而扩大人员可见范围。

停用活动、停用场地及旧授权模式返回只读，不返回人员候选，仍保留原时间规则维护。读取失败显示重试，不能当作空名单。保存期间冻结表单，关闭、隐藏和切换角色丢弃迟到响应；嵌入式条件编辑定位到弹窗内实际内容，不滚动背景页。原生日程与场地共享根组件维护源，分包副本通过官方生成器同步。

`venueConfigurationAuthorizationIntegration.test.js` 与 `calendarIntegration.test.js` 在隔离 MySQL 3362 通过实际 HTTP 保存回读、非法后续项整单不写、跨组织、撤权、冻结、停用来源、旧客户端保留、清空及版本冲突检查。隔离库加载 4 个现行版本触发器，核对双写成功分别更新、失败版本整单回滚及旧请求只更新活动对应版本。没有新增生产迁移。`venueActivityParticipantsMini.test.js` 执行真实 Page/Behavior 保存参数与回读；Chrome 场地及日程专项 93 项通过，包含新增参会人场景在三档宽度的 12 项。浏览器固定响应、小程序方法测试、真实数据库和原生呈现分别记录，实体手机及 Pad 两方向未完成现场验证。

最终主项目官方微信预览成功，主包 512,823 字节，主包与 6 个分包合计 3,607,311 字节；原项目配置和登录会话保留。语言复核在三档 Chrome 逐张检查失败与只读共 6 张截图，长提示完整且操作按钮分开。最终提交的完整 CI 与生产发布结果另行记录，预览成功不代表微信正式版已发布。

首次完整 CI 的 1,248 项浏览器检查通过，但旧 `venue-rule-editor-test.js` 夹具将组织会话工具替换为空对象，新增参会设置读取触发缺失的 `beginRequest`。补齐该测试及 `submissionVenueMatrix.js` 的会话依赖，`venueRuleEditorIntegration.test.js` 显式使用旧授权的只读参会配置并等待加载完成；保留原编辑、真实时间规则保存回读和权限断言，不修改生产授权或加载逻辑。参会配置授权与名单写入继续由独立真实 HTTP 集成测试验证。修复后编辑器及参会保存回读专项通过，最终提交重新运行完整 CI。

原生实际操作补充：768×1024 模拟器以只读目录临时展示候选，完成选 1 人并确认、移除最后一组、按工作角色选 1 个性质及完成选择。776 人列表末卡上下边界为 730.975–822.375px，完整位于 296.375–856.375px 原生候选视口内；活动末分区按钮在正文内，保存底栏 888–946px 完整可见。关闭活动后 targets=0、metadataKeys=0、state=unused，没有向生产保存。自动化传数组跨运行环境曾变成数字键对象，改由原生 JSON.parse 还原数据；不修改生产组件来容忍错误夹具。

逐张复核截图又发现人员卡错误显示未记录工作角色性质。数据库目录已有 assignmentNatureName，但日程配置与参会候选的响应投影均遗漏名称；两处仅补回已有名称，保留原候选范围与隐藏岗位逻辑。隔离日程及场地配置测试必须同时核对名称和前端人员选项的实际标签，防止仅有性质编号仍显示未知。上线后另用真实候选接口核对，临时展示不能替代该结果。

## 2026-11-26：标题旁新增过宽且偏扁，空待办隐藏刷新，两端工具按钮不一致

场地标题旁的新增继承了通用按钮布局并使用紧凑高度，微信 390×844 实测为 184×27px。改为标题区内独立选择器，标准高度、紧凑左右内边距与内容宽度；左侧标题占其余空间。手机修后实测为 44.6×42px，标题可用宽度 289.2px。

普通场地和审核待办把工具行绑定到 pending.length，导致零待办时刷新节点不存在。刷新改为常驻原生按钮，加载时禁用，审核无有效工作角色时同时禁用。场地普通页、独立页和管理嵌入页共用主包 pending-toolbar 样式，历史和刷新保持同组并排，使用普通端的紧凑外观；时间独立显示真实更新时间。移除不准确的当前工作角色摘要，因为场地待办实际跨组织与工作角色聚合。独立语言复核批准复用原历史、刷新和更新时间文案，没有新增语言条目。

手机原生普通端两个按钮同顶边、同高 31px，空列表真实刷新成功，审批历史可打开并返回。native-pending-toolbar.spec.js 读取真实 WXML 片段与完整 WXSS，覆盖 320、390、768、1280 四宽度的空列表、加载禁用、无岗位禁用、并排边界与新增给标题让宽，共 16 项通过。浏览器测量和微信模拟器分别记录，实体手机与 Pad 两方向未完成现场验证。

## 2026-11-26：文字动作高度依赖标签与 page 祖先，网页横屏漏继承基础控件尺寸

共享文字动作的完整尺寸只匹配 page text，门户两个 view 动作和脱离 page 的 RootPortal 内操作遗漏最小高度；pill-link 编辑及指定操作也不在同组。逐处审阅调用方后只给门户两个独立动作添加 ui-text-action，补齐弹窗普通文字动作与 pill-link；卡片展开头、整行提示、签署翻页及关闭保留原结构。手机、Pad 竖屏、横屏仍以普通文字动作的 60rpx、34px、32px 为基准，长标签自然增高，不缩小或裁切。

网页标准控件 44px、紧凑控件 32px 只声明在 520–899px，横屏重新落回手机 41px/26px。补齐横屏六个基础尺寸令牌，保留签署、键盘和页签的专业尺寸。原视觉对齐检查没有比较按钮高度，新增实际页面高度回归与完整小程序样式层叠回归，分别验证设备边界、真实动作、长标签和专业例外。最终网页整套回归、微信编译与发布结果另行记录，静态检查不代表全局实体设备验收。

网页整套交互回归首轮 1,307 项通过，1 项新夹具遗漏 viewport 声明，手机目标 390px 实际按 980px 排版而误命中 Pad 样式。仅补齐夹具视口声明和真实布局宽度断言，不放宽尺寸要求；该文件含新增专业例外的三项目 18 项重跑全部通过。网页构建、视觉取值 87 项、控件审计 2,258 项及页面注册 40 页通过，语言质量非严格检查仍有 569 条存量提示，不称全仓零问题。未运行本轮后端完整 CI。

## 2026-11-26：审核未读计数修复遗漏历史游标编号列

生产只读检查发现 `getUnreadCounts` 有 7 条排序规则冲突日志。`audit_read_cursors` 的 `hr_id`、`submission_id`、`org_id` 与 `last_read_status` 均为 `utf8mb4_0900_ai_ci`，申请表的对应编号及状态为 `utf8mb4_unicode_ci`。11 月 10 日修复只处理状态比较，旧测试也只改变状态列，未覆盖 `submission_id=s.id` 和 `org_id=s.org_id` 两个编号连接条件。逐个只读 EXPLAIN 证明两处隐式比较都会失败；这与前端按钮样式无关。

仅修改 `countOwnUnread`：申请编号显式使用项目标准排序规则，游标组织使用与既有申请范围相同的当前组织参数。组织、人员、岗位、禁止规则及状态/步骤未读判定保持原样；生产只读查询确认保留 `(org_id,hr_id)` 索引前缀。没有生产结构或数据变更，不新增迁移，不改写已执行迁移。同模块其他游标读取和写入没有跨列 JOIN，其余审核关联表的编号排序规则一致。

回归入口经调用链核对为 `server/test/auditTemplateSaveIntegration.test.js`，由它调用 `auditVerificationAuthorizationCases.js`；旧登记所写 `authorizationIntegration.test.js` 不覆盖该 helper。隔离 MySQL 3362 将游标四个字符串列一并改为历史排序规则，分别断言旧编号及状态比较会失败，再通过真实 HTTP 执行计数、标记已读和回读。补丁前复现同一计数错误，补丁后保留标准及混合排序规则的 1→0 已读等价、其他组织及人员游标隔离、状态/步骤变化、权限拒绝、岗位失效、账号冻结与恢复和 502 条批量检查。测试在独立临时库运行；生产真实登录、设备现场及最终提交完整 CI 另行验证，不由 SQL 试算代替。

先独立发布的按钮版本为 `1e186b94651a7c43a1c1b6396f73a9eff8ecb183`。微信官方预览退出 0，主包 516,291 字节，主包加 6 个分包共 3,607,624 字节；手机新增为 44.6×42px、Pad 竖屏为 57.6×44px，标题可用宽度分别为 289.2px、613.8px。普通与管理入口的历史/刷新分别同高 31px、34px且并排；Pad 嵌入管理端以真实 pending 标签状态和正确截图复核。固定 portrait 使官方旋转后仍为 768×1024，未改配置；原生横屏及实体设备未完成现场验证。前端发布工作流 45756618555 成功，公网入口与 5 个静态资源匹配，4 个服务进程 PID 和重启次数均保持不变；后端仍为 d6acb275，未把上述未读错误声称已随样式发布修好。

## 2026-11-26：审批历史列表误用详情窄版式，场地新增与借用入口分散

场地审批历史在 768px Pad 竖屏上误用 `.page-narrow`，外层仅 600px、左边距 84px。审核审批历史、两种待审批列表及两种本人记录列表沿用同一窄版式。仅这六个列表页改用标准页面宽度，详情、验签与签署页继续保持阅读宽度。`native-pending-toolbar.spec.js` 使用真实全局样式检查六页在 390px、768px、1280px 的居中和宽度。官方 768×1024 模拟器复核场地与审核历史均为 760px、左右各 4px，卡片宽 716px；实体手机与 Pad 两方向仍未完成现场验证。

标题旁的场地新增使用了紧凑内边距，短标签又令按钮显得过小；改用现有标准按钮高度与水平内边距，并复用“新增场地”。超级管理员本来可以提交普通借用，但两端前端按“必须有岗位”错误禁用；改为读取现行超级管理员身份，小程序与网页分别验证提交资格，服务端判权不变。管理端场地卡增加已有“免审新增借用”入口，复用原日程选择和已通过借用表单。网页浏览器用真实提交参数、保存回读及入口操作检查，微信官方预览覆盖主包与六个分包；未经实体设备验证不声称全设备通过。

## 2026-11-26：普通管理员身份退役，权限由普通工作角色承接

旧库仍保存普通管理员授权及兼容资料，部分后端事务与场地候选计数仍依赖该身份。现行账号创建、上下文、请求身份及事务授权只接受超级管理员；普通用户的管理操作使用正式权限角色与工作角色。系统设置读取移除管理员身份限制，仍检查正式读取权限；修改设置保留超级管理员专属限制。删除不可达的旧登录权限装饰分支，历史迁移解析及历史授权记录保留。

新增 `20261126163000_retire_regular_admin_identity.sql`：复核每条旧授权唯一有效岗位与规则形状，转换分配对象，含学号的维护和审核能力拆为明确字段的正式角色，保留角色历史版本和迁移审计；撤销旧身份会话、删除普通管理员记录并收紧数据库 CHECK。缺失岗位、未支持规则或待处理的旧身份资料迁移阻止执行。迁移标为破坏性，生产发布须走备份、账本及明确批准维护 SHA 的流程，不能宣称零中断。

隔离 MySQL 3362 的退役专项验证了 4 个普通管理员转为工作角色、12 条分配拆为 18 条、4 个角色变为 6 个，旧记录与链接为 0；验证字段等价、跨组织、历史 9 个版本、22 条变更记录、会话撤销、重复执行、缺失岗位与未知规则拒绝。授权综合 HTTP、旧授权迁移、场地配置、记录删除、管理员身份和 CI 证明专项通过。CI 清单删除 12 个已由目录自动发现的重复入口，保留实际测试覆盖。

生产仅作只读查询：4 个有效普通管理员、3 个已撤销授权；1 条旧管理员场地规则，0 条对应待审批借用、0 条待处理跨组织资料迁移。该场地组织 3 个普通管理员没有生效的借用审批能力规则，不新增审批资格。最终 SHA 全量 CI、生产迁移及发布后数量仍待执行；本条不表示已上线，未进行设备现场验证。
退役复核同时移除离任流程中已不可达的普通管理员清理分支，启动数据检查只接受全局超级管理员。创建接口和两张身份表均不再默认身份等级；缺失等级的请求与数据库写入必须拒绝，防止旧请求隐式升级。首次完整 CI 的 1,335 项浏览器测试通过，组织 SQL 检查因精确主键例外仍匹配旧两级查询而失败；例外更新为仅匹配超级管理员查询后，148 张组织表检查通过。最终提交仍须重新完整验证。

场地跨组织查看范围同时移除普通管理员授权分支，旧记录不能扩大普通用户的可见范围。后端 311 个测试文件逐个执行，8 项旧身份夹具失败；分别更新为超级管理员操作、退役身份拒绝或历史迁移专用场景，保留字段隐私、组织边界、撤权、会话失效、离任批次、事务回滚和幂等断言。8 项单独重跑均通过；普通用户凭正式权限角色的成功操作继续由真实数据库授权综合与业务专项验证。第二轮 1,335 项浏览器测试通过，最终提交重新执行完整 CI。


## 2026-12-26 日程条件中职能组重复显示部门，人员确认后同名职能组无法区分

- 日程和场地活动共用的条件编辑器直接展示原始组名，已选人员又逐条去除部门前缀。组名缩短后相同的两个组在返回编辑器时无法分辨。人员候选手工拼接的岗位摘要还会让完整组名搜索误命中另一组。
- 在按部门筛选前按完整目录生成组名，供候选、已选范围、变更确认及人员回显使用。人员搜索保留原组名，保存参数只取编号。
- 运行 `node --test server/test/calendarRuleInteractionsMini.test.js` 与 `node scripts/personnel-picker-test.js`。覆盖先选部门或职能组、撤销部门、重开、同名与内部间隔号、原名检索及确认返回。

## 2026-12-26 日程限制未填就无限重复，确认后名单消失，详情重读时可操作旧数据

日程和场地活动更换目录或返回前台后，旧的同部门、同职能组确认仍可覆盖草稿。已关闭的指定人员窗口还可能把名单写入已换成工作角色的条件。转组后候选和摘要没有说明部门不匹配，所属部门未列出时原组名也可能消失。确认改为复查原条件、当前目录和窗口状态；已识别的组名继续回显，区分部门不匹配与暂时无法确认。运行 `node --test server/test/calendarRuleInteractionsMini.test.js` 和 `node scripts/work-group-scope-test.js`，覆盖迟到确认、目录更新和移除前后的名单一致性。

日程和场地活动共用的条件编辑器只从当前目录生成候选和摘要，目录未列出的旧性质与身份会消失，原值仍会提交。现在只在原条件中显示未确认的选择，允许经确认单独移除。缺少性质关联时保留身份，不能把未知当成冲突。运行 `node --test server/test/calendarRuleInteractionsMini.test.js`，覆盖参会人、规则两侧与场地内嵌选择，检查取消、权限变化、目录更新和明确移除。

在长名单中取消最后一人后确认，原表单仍提交空的指定人员条件。服务端会拒绝，日程编辑的错误提示又在长表单顶端。活动来源允许移除全部参会条件，但原日程入口禁用了最后一条的移除按钮。日程与规则保存前分别提示空的指定人员条件，保留其他条件和草稿。只有活动来源可显式移除最后一条。运行 `node --test server/test/calendarRuleInteractionsMini.test.js`，验证空选零写入、纠正后保存、规则两侧互不影响、活动来源全部移除与回读。

选择按日期或按次数结束后，空值会省略提交字段，服务端按不限重复处理。小程序与网页先检查当前结束条件，允许纠正后保存。原检查只覆盖切换草稿和已填写的范围。人员选择确认后，收起的参会来源仅显示姓名或数量，同名岗位和失效人员提示无法核对。名单与编辑控件现按各自条件显示。详情重新加载时清除旧操作，长地点与说明允许断行，日历视图等宽排列。

运行 `node --test server/test/calendarNavigationMini.test.js`、`node scripts/calendar-participant-source-editor-test.js` 和网页 `calendar.spec.js`。分别核对空值、越界、纠正后只提交一次、同名多岗、只读名单、重新读取时点击与取消后零写入。实体手机和 Pad 竖横屏还需检查编辑键盘、长名单最后一项和底栏。

## 2026-12-26 登录表单长组织名、门户加载空白与日程配置切换

组织选择器没有为箭头保留空间，登录抽屉缺少独立背景滚动状态，切回页面时可能显示异常。门户首次加载未区分等待与空白。日程规则在校验失败时能重新读取并清空草稿，选择同一参会来源也会清空范围。订阅确认可受旧结果和迟到响应影响。

运行 `node scripts/portal-login-ui-test.js`、`node scripts/calendar-participant-source-editor-test.js` 和 `node --test server/test/calendarRuleInteractionsMini.test.js`，核对登录表单后台返回、重复点击、单个操作的宽度、长规则名、参会来源定位和订阅切换。检查微信原生键盘、背景滚动与平板横竖屏时单独记录现场结果。

## 2026-11-27：日程导航、详情确认、日期格与查看范围不一致

旧日程的安排规则、手机日历和新建编辑分别跳到新页面，详情又单独打开一页。改为主页面内三个一级页签，日历四种视图作为二级选择，编辑和规则草稿保留在当前区域；旧链接只做携参兼容跳转。隐藏页面不提前解开正在写入的锁，组织变更清除旧草稿和迟到响应。`server/test/calendarNavigationMini.test.js` 验证原地切换、编辑返回、旧参数、订阅迟到凭据和规则草稿。

退出参会确认引用了不存在的标题样式，网页错误落在遮罩后的主页。详情改为同一标准弹窗内切换详情和确认，复用真实标题、范围及取消/关闭语义；操作固定目标编号、版本、场次和动作，失败保持确认可见，取消回详情。首次原生截图仍发现退出与关闭分处正文和底栏，按用户指出将全部业务操作统一到底栏，两列分组，退出/关闭在末排。手机尺寸微信截图确认同排；网页三档四种权限组合的实际矩形检查通过。代码与截图检查不能替代实体设备。

来源气泡作为纵向Flex直接子项被横向拉满，周/日条目没有独立表面；月格仅有日程时插入数量行导致整周增高。标题、时间、地点和来源分层，月格统一保留小点标记行，准确数量放列表标题旁；加载及失败不冒称零项。日程局部抵消共享卡片的重复外间距，不改全局尺寸。网页三档检查覆盖0/1/多项格高、长字段、筛选计数和标题旁新建按钮。

“日程管理”实际只控制列表是否排除未参会日程，不控制编辑权限。两端改为查看范围的“我的日程 / 全部可查看日程”，保持managed布尔协议和逐条判权；撤销扩展范围权限时清旧结果并恢复默认。没有增加普通管理员身份。当前小程序7项交互逻辑测试、网页45项日程测试及隔离MySQL3362日程综合测试通过。官方微信预览已覆盖主包与六分包，最终源码仍需重新编译；实体手机、Pad竖屏及横屏未完成现场验证。

后续逐项复核补齐：参会配置成功读取但 `canEdit=false` 时使用专用只读说明，保留取消和重试，禁止保存，不能误称活动不可用。切换日期或视图后清除不属于当前查询的旧结果，同日期刷新失败仍保留已有内容；小程序整月列表标题使用月份，不冒称当天结果。`calendarNavigationMini.test.js` 覆盖这三项及原导航、确认、迟到写入，总计10项通过。

## 2026-11-27：重复日程编辑范围共享草稿导致日期与规则串用

旧编辑器只在进入整个系列时覆盖四个日期字段，切回本次或以后不恢复；系列重复规则和参会来源继续留在禁用字段中，保存被后端拒绝。两端现在使用 `shared/calendarView.js` 的独立系列与场次草稿，本次和以后共用场次草稿；日期、全天、提醒、结束方式及未保存内容随所属草稿恢复，重读或离开上下文时清除。历史场次的日期和正文仍按实际记录，不将当前系列内容覆盖历史。

`calendarScopeDrafts.test.js` 验证深拷贝、移动场次日期、重复规则与参会范围隔离、提醒与结束方式、重读重置。`calendarNavigationMini.test.js` 执行真实组件的范围切换与保存参数；`calendarIntegration.test.js` 在隔离MySQL3362执行同一真实组件，分别保存本次和以后并回读3条场次，确认其他场次及原系列频率与次数保持正确。未放宽生产判权，也没有新增迁移。

## 2026-11-27：同类只读人员名单使用分散文本和卡片

日程与场地参会名单、推优指定与汇总、待评分名单及权限变更影响名单原先分别维护纯文字或人员卡片。小程序新增唯一根组件 `readonly-person-table`，网页使用 `ReadonlyPersonTable`；两个组件统一姓名与工作角色两列，自然换行并由宿主滚动。印章授权名单同步接入，小程序补齐接口已返回的人员展示。不按姓名合并记录，不把授权编号当成人员编号；历史岗位缺失和失效提示保留，不用当前岗位冒充历史。权限预览旧admin类型只显示无法确认工作角色，不再贴“管理员”标签。

`readonlyPersonTableMini.test.js` 验证同名不同岗位、多岗位、不可变输入与历史提示；权限、公示及规则专项38项通过。网页普通推优27项、管理推优12项、权限预览9项、印章12项及三档截图复核通过，后续最终整套结果另行记录。排行榜、成绩与进度专业表格、通讯录及人员选择器保留业务列和交互；组件调用规则写入 `docs/ui-components.md`，独立语料复核见 `docs/copy/calendar-refinement-20261127.md`。

主项目390×844模拟器实际显示两列表头、长名单和同排退出/关闭。自动化跨运行环境数组曾被微信组件识别为空，改用页面运行环境的数组构造临时夹具，不修改生产组件接受错误数据；夹具只驻留内存，未向生产保存。早期官方预览曾报告已存在的app-loading模板找不到，仅清理compile缓存后恢复，未修改登录会话或编译配置。实体手机、Pad竖屏和横屏仍未完成现场验证，不将浏览器或模拟器替代实体结果。

## 2026-11-28：身份卡动作按钮与经典样式不一致，当前时钟缺少秒数

身份卡两个动作原来都使用全局次按钮，刷新文字继承蓝色而非经典取消按钮的深色。查看或保存原图改为蓝底白字主按钮；刷新在身份卡局部复用经典白玻璃、深色文字和浅色描边。两者使用同一设备高度、对称内边距和居中布局，不修改全局按钮样式。

用户明确指定唯一时间例外：仅身份卡的当前时间显示到秒并每秒更新。页面内读取同一时刻，分钟部分继续使用系统时区格式化，秒部分使用 UTC 秒；系统时区按分钟换算，不产生秒偏移。历史核验时间、有效期和所有其他模块继续遵循分钟规范；未修改公共时间格式函数，也不增加网络轮询。

防复发检查：button-alignment-test.js、ui-audit.js --strict、identityCardPage.test.js 与 identity-card.spec.js。浏览器核对两个按钮同排同高、主次文字颜色、时钟逐秒前进和跨分钟后核验时间仍保留分钟。微信官方编译及模拟器另行确认；实体手机、Pad 竖屏与横屏未完成现场验证。

## 2026-11-28：场地申请时限标签冗长，兼容日程入口被误判为业务页面

场地标签原来重复“借用日期前、提交申请”，且日是从借用开始时刻倒推的连续24小时，并非日历日期。独立场景核实与语言复核后，15条语料采用“至多提前X日申请”“至少提前Y日申请”“申请截止到借用开始前”等完整短句；0日截止与默认截止一致，开放0的管理说明明确不开放申请。“免审新增借用”按用户要求改为“安排”，权限和保存参数不变。详情见 docs/copy/venue-hints-20261128.md。时间窗口测试、显示测试、三档Chrome场地专项78项及截图补验6项通过。

完整CI在1,386项浏览器测试通过后，被组织生命周期审计拦住：4个旧日程页面已经只跳转至日程主页面，却仍被要求提供业务请求生命周期。审计新增受限识别，必须只引入语言与导航尺寸工具、仅调用redirectTo且目标为日程主页面，不允许业务请求；正反例覆盖加入API、网络请求、错误导航与错误目标。实际日程主页面继续检查组织版本与请求失效。修正后40个页面问题数为0，全部静态检查通过；最终提交完整CI结果仍以发布时实际记录为准。

## 2026-11-28：普通白底按钮文字颜色不一致，身份卡时钟与资料内容层级不清

共享次按钮、紧凑动作和局部页面分别定义蓝字、灰字或深色字，单页修正未能统一最终级联。普通白玻璃动作统一使用两端 `--ui-secondary-text: #1e293b`；逐处保留禁用灰、危险红、选中蓝、主按钮白字及深色 Hero 透明动作。补测发现“我的借用”的 header-nav-btn 后续规则实际覆盖为浅蓝标签，撤回对其旧白底声明的改动，并验证最终蓝色与背景，避免误改特殊设计。

身份卡本人页和公开核验页的当前时间改为居中日期与较大秒钟两行，不显示当前时间标题，保留无障碍名称且不逐秒播报。组织、部门、身份类别、职能组和当前工作角色的字段值使用 value 字阶，标签维持原字阶；历史核验时间继续精确到分钟。不修改公共时间工具，也不增加请求轮询。

防复发检查：`secondary-button-color.spec.js` 在 320、390、768、1280 宽度加载实际共享及局部样式，核对普通、禁用、选中、危险和浅蓝导航等状态，补充后的 24 项通过；`identity-card.spec.js` 的 30 项检查覆盖字段字号、居中、逐秒与跨分钟更新、历史分钟精度和原有操作。网页完整回归 1,410 项通过，视觉对齐 87 项通过；按钮居中 889 个动作、严格 UI、原生兼容性和身份卡页面测试通过。独立语言 Agent 复核本人及公开核验共 7 张截图，详见 `docs/copy/identity-card-layout-20261128.md`。

微信官方预览一度报告实际存在的登录模板缺失，仅清理 compile 缓存后主包与 6 个分包成功；保留项目配置与登录会话。模拟器实际打开身份卡，确认居中时钟从 09:50:09 更新至 09:50:11。实体手机、Pad 竖屏和横屏未完成现场验证，极端长资料值未做截图验收；浏览器和模拟器结果不替代实体设备。纯前端修改按项目规则不运行完整 CI，发布结果另行记录。

## 2026-11-28：应用服务图标重复，放大设计缩到 21px 后失去关键轮廓

身份卡、权限管理和基本设置曾共用盾牌；组织与工作角色、人事信息共用人像；组织间复制与审核共用文件。新图形沿用透明底、`#2563eb` 单色线条。身份卡改用证件，权限管理改用水平钥匙，组织与工作角色改用双卡切换，人事信息改用清晰三人头像，组织间复制改用双楼与实心右箭头，基本设置改用对称齿轮；审核文件与验签盾牌等贴切图形保留。小程序与网页各保存同字节资源，两个图标组件的名称白名单同步。

首版仅看放大稿，三人头像、钥匙齿和组织间复制箭头缩小后辨识度不足，齿轮圆孔不居中。改用 21px 与放大图并列复核，保留箭头的中央空间和明显的实心轮廓，齿轮去掉偏移变换。以后应用服务图标遵守 `docs/ui-components.md` 的逐项语义与双尺寸检查。网页门户三档截图、浏览器交互、小程序兼容性与官方预览分别验证；实体手机和 Pad 的实际显示仍须现场确认。

后续现场反馈表明，人事信息、权限管理和组织间复制仍难辨认，双楼图形在 21px 下尤其拥挤。改用人员与资料卡、带锁孔的挂锁、重叠资料卡与右箭头三种轮廓，放弃双楼与细钥匙。检查时必须同时看 21px 宫格图和放大图，并比对小程序与网页的 SVG 字节；实际设备显示另行确认。

## 2026-11-29：小图标轮廓交叠导致复制与人员语义不清

组织间复制的两张完整卡片与箭头互相穿插，人事图标的资料框穿过人物，在 21px 下形成类似建筑的杂线。复制改用前页完整、后页只露顶部和左边的标准双页符号；人事改用独立人物和三条资料横线，取消外框并保留横向空隙。两端使用同字节透明蓝色 SVG。遵循 docs/ui-components.md：先看 21px，再看放大图，检查轮廓不得互穿；浏览器三档门户截图与官方微信预览分别验证，实体设备未完成现场验证。

应用服务还曾在宫格和列表中按序号增加 40ms 入场延迟，且权限请求前先显示部分入口、返回后再补全。两端移除四处逐项动画，首次进入或换角色时等待权限请求结束，再一次显示完整可用列表；同角色返回及后台刷新保留已有列表，过期响应不能结束新角色的加载。保留原权限判定与真实点击反馈。`workspacePageResume.test.js` 验证一次更新、失败及迟到响应，`portal.spec.js` 暂扣权限响应检查加载期间没有半份列表，释放后检查宫格和列表逐卡无动画、无延迟且完整可见，并验证搜索。

本轮最终 Chrome 回归 1413 项通过，门户专项 42 项通过，两端视觉取值 87 项通过，小程序相关逻辑 13 项通过。官方预览成功编译主包和 6 个分包，共 3649028 字节。启动自动化时曾出现只有背景的模拟器页面；仅清编译缓存、重新打开并执行编译后，主项目手机模拟器恢复显示 12 个应用入口及新图标，原配置和登录会话保留。此现象不据此归因为业务代码。实体手机、Pad 竖屏与横屏未完成现场验证。

## 2026-11-29：组织间复制逐项分享、接收按类型分散及批次提交一致性

原实现每条配置分别选择一个目标组织、分别分享，接收端必须切换配置类型查找。两端改为跨类型多选、组内选择、搜索结果全选和多组织一次分享；接收、我的副本与分享记录直接按完整批次排列，展开显示全部配置。搜索命中单项仍保留整批，旧单项记录明确作为历史单项批次，不猜测合批。配置和组织的全选以完整目录为基础，超过每批 100 项或 100 个目标时保留选择并阻止提交，禁止悄悄截断。

新增三个批次表和时间戳幂等迁移，分享、接收、应用均以完整批次为单位；应用使用同一事务，非法后续项使全部回滚。旧接口不能拆开新批次。身份合并保留说明冲突选择，预览凭证绑定既有目标主键、业务影响及授权版本，仅归一化本事务新建的随机编号；原先删去全部编号会漏掉同名目标删除重建。双方互相分享可能按相反顺序争抢组织锁，新旧入口统一账号和排序后的组织加锁顺序，移除批次 JOIN 隐式组织写锁。`organizationConfigBatchIntegration.test.js` 用两个账号、两个真实 MySQL 连接同步双向分享、接收、预览及应用，并验证旧凭证拒绝且零写入。

任一候选加载失败时不能显示整批已准备好；刷新保留仍有效的映射、清除失效选项。未知写入结果解除确认，分享和撤销只读分享记录、接收只读我的副本、应用与启用重读详情，不自动重发。分享有效状态与各接收组织处理状态分开显示；已复制字典不误称需要启用，撤销后未复制批次不误称已独立保存。`organizationCopyMiniPage.test.js` 与网页组织复制专项覆盖这些状态、跨组多选、确认取消和人员选择清空。

微信正式预览发现页面 WXSS 的通配选择器会编译失败，原审计只检查组件。改为明确的 view/text 选择器，并将通配选择器检查扩展到全部 WXSS。页面选择卡选中态提高局部选择器优先级，不改共享样式。开发者工具自动化夹具跨运行域传入数组时采用 JSON 字符串回传后在页面解析，避免虚假的空列表；夹具不进入生产依赖，也不向生产写入。手机 390×844 和 Pad 768×1024 模拟器实际查看批次展开和末项；网页三档 Chrome 分别验证。官方预览完成主包和六分包。实体手机、Pad 竖屏及横屏未完成现场验证，不以静态审计或模拟器替代。完整 CI、推送与正式部署另行记录。

首轮完整 CI 的 1461 项浏览器测试全部通过，路由权限覆盖审计发现 9 个新批次接口未登记。逐项核对统一会话包装和事务内能力校验后，补齐接口与服务方法的精确映射，并增加错误服务和缺少认证引用的拒绝自测；不增加整文件豁免、不改变生产判权。修复后 344 个路由缺失 0 个，最终修正提交必须重新完整验证。

第二轮浏览器 1461 项再次通过，`authorizationMiniPage.test.js` 仍调用退役的单项 `chooseTarget`，在迁移角色复制环节失败。该用例改为实际单项快捷分享、选择组织、确认整批请求并回读分享记录，保留原编辑、发布与分配断言；与批次页面及恢复逻辑一起重跑 48 项通过。搜索全部页面测试调用方，未保留旧页面方法调用，旧服务端兼容接口测试仍照常保留。


## 2026-11-29：复制内部阶段变成多余用户流程

组织间复制把内部接收状态、引用检查和业务写入分别暴露为接收、我的副本、核对、预览及启用，导致普通素材复制必须反复操作。新页面去掉独立副本目录、预览及复制专用启用；只读准备不生成中间记录，无缺项时一次整批复制，有确实需要用户决定的关联才显示一次选择。

新写接口在一个事务内复核权限、版本和全部关联，并按各子应用正常新建状态创建业务记录；权限角色不自动发布或分配。同批部门/性质依据保存的来源编号自动关联，不按同名推断人员或授权范围。同名身份直接阻止整批写入，避免把旧的显式合并改为未经确认的授权扩张。旧接口兼容保留，已接收旧草稿回到同一接收列表，复制历史与业务对象保留。

防复发检查为 organizationCopyMiniPage.test.js、organizationConfigBatchIntegration.test.js、真实原生页面 HTTP 提交回读及 Chrome 组织复制专项；验证只发一个复制写请求、自动关联不展示核对、必要字段不丢、非法后项整批回滚、重复请求不重复创建、未知结果只读刷新、正常业务状态及跨组织权限。微信官方预览覆盖主包和六个分包；模拟器和实体设备须分别记录，实体手机与 Pad 两方向未完成现场验证。

## 2026-12-02：开发预览与线上复制接口不同步，确认和清单层级混淆

新版小程序已调用 prepareOrganizationConfigurationBatch 与 copyOrganizationConfigurationBatch，线上仍运行 ed1a065ad47e7d1a65fae4ea72c77ce6b4c8f749，两个新路由尚未发布。12 月 2 日 10:51、10:52 的接收准备请求均返回 404，被通用只读错误显示为内容不存在或无法访问。应核对运行 release 和实际路由，配套后端验证发布后才能声称开发预览可完成线上复制；不能以接口模拟或本地通过替代线上版本核对。隔离数据库专项覆盖真实前端参数、两组织分享、直接整批复制和回读，生产排查只读，不创建测试记录。

复跑还发现并发接收测试错误假设第一个请求必先持久化，随后用写死的请求号验证跨批次冲突，导致偶发断言失败。用实际数据库保存的请求号构造冲突用例，保留冲突拒绝、整批回滚及后续成功断言，不修改或放宽生产判断。

小程序将分享、撤销确认作为普通卡片替换正文并滚顶；配置名与组织名拼为长串，展开批次直接渲染类别、名称、全部内容。修复采用标准确认弹窗、配置与接收组织独立分区、类别到配置再到详情的渐进展开，保持批次不可拆。取消保留选择和页面位置，提交期间冻结对象并防重复，未知结果只读刷新。网页沿用 GlassDialog，结构化正文不改变全局通知系统。全选按钮缩短后仍严格区分当前筛选结果、当前类别与全部已选。

防复发检查：organizationCopyMiniPage.test.js 检查确认取消零写入、固定目标和展开层级；Chrome 组织复制专项检查分区、确认弹窗、三级展开、滚动保留、长名称和三档布局；兼容性、模板运行时、弹窗滚动、键盘、按钮居中和严格 UI 审计分别执行。分包共享副本必须在所有源修改完成后统一生成，禁止以中途版本的通过结果放行。用户正在使用电脑，本轮优先无头浏览器截图和隔离接口验证，不抢占桌面；微信编译与实体设备验证的实际完成情况另行记录。

## 2026-12-02：条件编辑中的已选人员遗漏统一表格

此前统一只读名单时遗漏日程、场地活动条件及通讯录规则的已选人员区，仍以斜线或顿号拼接姓名，同名和多岗位难以区分。两端改用既有只读人员表，条件组分别显示，人数和选择入口保留；选人弹窗保持整卡选择。共享 selectedPeopleRows 保留全部工作角色与同名人员，失效人员单独显示现有提示，缺少岗位资料不能显示为无岗位。

selectedPeopleRows.test.js 覆盖全部岗位、失效及未知资料，contactDirectoryComponent.test.js 保留真实保存参数检查；网页 selected-people-tables.spec.js 在三档尺寸验证分组、同名与多岗位、未知提示和无横向溢出。折叠摘要、单个岗位组合名称、搜索索引和导出文本不属于本次错误，禁止批量替换全部 join。微信原生及实体设备验证另行记录。

同批审查发现人事导出字段弹窗的全选、清空仍使用 text.link 浅蓝文字控件。局部改为原生标准主次按钮，保持原选择事件、计数和导出行为，不修改全局 link。secondary-button-color.spec.js 新增三档实际 WXSS 投影渲染检查，验证颜色、标准高度、同排、居中和文字完整；该结果不等同微信原生或实体设备验收。

## 2026-12-02：首审批人名单挤入按钮，资料迁移确认缺少分区

两端场地首位审批人原先把姓名和岗位拼入选择表面，名单越长按钮越高。现在复用只读人员表，一条 assignmentId 一行，选择按钮保留固定短文案；空选择不显示空表，确认清空、换流程及原提交参数不变。生产候选经 decorateApproverCandidates 和 personnelPickerModel 归一化后展示岗位，不能只用简化夹具验证。小程序两处结束使用改为标准白底深字按钮，保留 catchtap、原确认及可见条件，不修改全局链接和相邻取消操作。

网页补充资料迁移使用局部 GlassDialog，分为组织、成员、资料处理方案；成员只有已知姓名，不能虚构岗位。复制行展示目标和冲突处理，跳过行隐藏无效目标。确认保存独立参数、组织角色范围和预检令牌，取消不提交且保留草稿，执行前复核原权限与令牌。

venueFirstApproverRows.test.js 检查生产候选到选择器、页面表格及提交岗位编号的完整链路。confirmed-ui-followup.spec.js 的 12 项三档浏览器检查覆盖取消零写入、原参数、成功回读、名单清空、换流程、正文真正滚底及末项完整矩形；既有场地 21 项同轮通过。实际 WXSS 投影核对两处结束按钮高度、颜色和居中。旧 UI 审计仍强制长字段结构，现改为检查独立名单与标准按钮，并保留时间键盘、日期、时间和流程字段检查。严格 UI 审计、控件正反例、100 个弹窗滚动、130 个模板键盘和微信主包加 6 个分包官方预览通过。独立设计和语言复核查看 24 个截图场景；微信原生模拟器及实体手机、Pad 两方向未完成现场验证，浏览器截图和官方预览不等同现场验收。

用户随后确认将同场景的下一步审批人一起修复。小程序 venueBooking 与网页 VenuePendingView 均改为独立只读名单和固定选择按钮，复用原文案；小程序首位与下一步共用页面内的展示映射，不改候选资格、末步骤判断或提交岗位编号。venueFirstApproverRows.test.js 增补真实选择器确认至 approveVenueBookingStep 参数、成功重读及末步隐藏；venue-approval.spec.js 与 confirmed-ui-followup.spec.js 三档专项共 30 项通过。追加后的严格 UI、905 个按钮居中、页面注册及官方预览再次通过；实体设备与原生模拟器现场验证仍未覆盖。因范围追加而主动停止旧提交 9369b909 的完整 CI，最终提交必须重新完整验证，不能使用被停止的运行签发成功证明。

首次对 ea2cb9c0 的完整 CI 为 1507 项浏览器通过、5 项失败：identity-nature-relations 的复制用例仍调用旧 receive/preview/apply 并要求合并确认，三档均失败；HR 导出按钮投影夹具缺少 viewport meta，手机项目的实际布局宽度与目标宽度不符，两项失败。仅更新这两个测试文件：前者按现行 prepare/copy 检查双性质逐项映射、缺失禁止提交、同名身份整批拒绝、保留映射、显式重试成功回读和旧写接口零调用，原手工维护身份合并用例保留；后者补真实视口声明并断言 innerWidth。专项分别 6/6 和 9/9 通过，不修改生产代码或降低尺寸断言。失败版本不推送、不发布，最终新提交重新运行完整 CI。

## 2026-12-02：分享入口仍替换列表，接收组织缺少标准选择框

上一轮只把最终确认改成弹窗，遗漏 startShare 的 sharing/composer 准备分支；点击单条或批量分享仍替换主列表，小程序还滚到页首。原测试在 startShare 之后才记录滚动基线，因此没有拦住首次入口的问题。此次取消整页准备分支，分享编辑直接进入标准弹窗，底层列表、搜索、勾选与位置保留；内外组织选择共用一个弹窗宿主，避免多层窗口争抢焦点。

配置清单与接收组织独立分区，组织使用完整选择表面和箭头，已选名称逐项展示。搜索、多选、当前结果全选和清空只操作内层草稿，取消不写回，确认允许清空；外层确认分享只提交一次。分享未知结果在窗内显示并只读刷新记录，冻结原修订、完整参数与请求号，取消重开相同参数仍复用请求号；明确业务拒绝才允许修改后重试。隐藏、卸载及角色变化清理弹窗和键盘监听。没有修改后端业务、语言源、全局样式或项目配置。

防复发检查由 organizationCopyMiniPage.test.js 与 authorizationMiniPage.test.js 覆盖原生页面方法及写入参数；organization-copy.spec.js 从列表下方首次入口记录滚动基线，检查两级取消、确认清空、单次提交、内部错误与业务拒绝，以及三档长名单末项和固定底栏。小程序样式投影只证明浏览器解释实际 WXSS 的结果，不代表微信原生视口或实体设备。微信官方预览、三档 Chrome、页面注册、分包同步、弹窗滚动/键盘、按钮居中和严格 UI 审计分别记录；本轮不操作用户桌面，原生模拟器与实体手机、Pad 两方向未完成现场验证。

截图人工复核发现分享/组织选择底栏缺少双列样式，取消与确认纵向堆叠；共享 ui-dialog-footer 只负责尺寸与留白，不能假定它自动安排按钮。仅在本页 copy-confirmation 下定义两列等宽布局，并在真实 WXSS 投影补同排、间隙和等宽断言。长配置转组织选择时通过正文 scroll-into-view 定位搜索头，返回定位组织字段，不修改页面滚动。新增 HTTP 200 内部错误测试原先在关闭弹窗后立即断言异步请求，三档提前失败；改为等待实际 outgoing 请求与记录返回，仍要求单次写入、原参数与原请求号。两套原生方法测试 54 项通过；最终浏览器首跑 99 通过、3 个上述等待断言失败，修正后相关 9 项全部通过。

## 2026-12-02：分享配置缺少展开入口，配置详情退化为拼接文本

分享弹窗仅渲染名称与类别，没有逐项展开控件；原 describeConfiguration 把条件、属性、分值和日期合成 lines，接收与分享记录也只能显示连续文本。新增每项查看/收起入口，沿用原弹窗正文，不切页；配置与组织分区、底栏和单次分享参数不变。两端用统一 configuration-detail / ConfigurationDetail 展示白名单 rows/groups，字段标签与值分列，属性用标签，人员及权限逐项成行，审批按步骤和条件组分表，评分按题目与六个字段呈现。旧 lines 仅兼容，界面不反解析字符串、不显示原始对象或内部编号。

核对 15 类真实适配器同时补齐原展示遗漏的字典名称、身份适用性质及规则性质条件。身份性质缺失、明确空列表和已有范围分别展示；保留零分、小数、完整周期日期及生效时间，不改变判权或复制业务。自然人姓名中的标点不被拆开。说明文字也位于表格字段值，不用裸段落；仅页面与专用组件样式变化。手机截图发现字段列横向留白导致六字标签孤字换行，已收紧局部单元格留白并复看。

防复发验证：organizationCopyPresentation 与借用规则/时间专项 29 项通过（含 15 类真实 normalize 输出）；两套小程序方法测试 55 项通过；三档 Chrome 108 项通过，最终表格间距补测 6 项通过；视觉对齐 87 项通过。测试覆盖默认收起、独立展开、组织选择返回保留状态、零写入取消、原分享参数、长值不溢出与滚动末项。严格 UI、101 个弹窗滚动、131 个模板键盘、908 个动作按钮、页面注册、共享同步和文案来源检查通过。微信官方预览编译主包与 6 分包，总计 3701471 字节。浏览器 WXSS 投影不是微信原生验收，原生模拟器、实体手机及 Pad 两方向未完成现场验证。

## 2026-12-02：分享配置页签源列表遗漏详情按钮

用户指出页签下每项配置仍没有展开入口。上一轮仅实现分享弹窗和接收/记录详情，测试也从分享弹窗开始，错误地把相邻入口通过当作源列表已完成。本轮在两端源配置卡片直接增加独立查看/收起按钮及箭头，复用配置字段表；选择区、动作区和详情正文分离，查看不勾选、不弹分享窗口、不发写请求。展开状态按类别和来源编号保存，搜索与取消分享保留，来源失效或工作角色变化清理。

防复发检查从分享配置页签直接开始：organizationCopyMiniPage 新增独立状态与模板事件检查，两套小程序专项共 57 项通过；organization-copy、organization-copy-edit、identity-nature-relations 三档 Chrome 共 114 项通过，新增源卡按钮样式投影 3 项通过。另有视觉取值 87 项、严格 UI、909 个动作按钮、40 页注册、共享副本及语言来源检查通过。严格 UI 曾拦住非交互外壳误用选择卡类和无用正文点击绑定，已修正生产结构，未降低检查要求。

微信官方预览成功编译主包与 6 个分包，共 3703971 字节，保留项目配置和会话。独立设计及语言复核查看三档网页源列表 6 张截图；小程序样式投影仅验证浏览器解释 WXSS 的布局，不代表原生设备。原生模拟器、实体手机及 Pad 两方向未完成现场验证。纯前端变更没有新增数据库迁移，未运行后端完整 CI。

## 2026-12-02：源配置选中态局限于标题，卡片操作误用大按钮

源配置选择表面仅覆盖标题，详情和操作仍为白底；双列等宽操作又使查看与分享变成大按钮。选中表面移至整张外壳，内层选择区保持透明并独立处理事件；详情和分享不触发勾选。动作移至详情之后，沿用部门、职能组卡片的右下角紧凑样式。经用户逐批确认，组织复制批次与详情、日程规则、审批记录、历史版本和场地借用记录的次级动作同步调整，表单保存、取消、最终确认及待审批主操作保持原尺寸。

真实样式投影发现场地通用按钮仍以 flex-grow/min-width 拉宽，日程 view.link 又未继承 text.link 的紧凑尺寸；分别增加局部自然宽度覆盖与 ui-text-action。禁用外观保留方法检查，日程初次使用属性选择器被小程序兼容检查拦截，改为组件支持的状态类后通过，不放宽审计。审批投影必须加载实际 workspace 管理页样式，不能加载已退役的 scoring 兼容页桩。

本轮网页组织复制、日程、记录删除及权限专项 279 项通过；小程序逻辑 67 项通过；新增真实 WXSS 投影 3 项覆盖 5 类卡片共 15 组布局，视觉令牌 87 项通过。独立设计复核 15 张最终投影截图，语言 Agent 放行原词复用。严格 UI、902 个动作按钮、控件完整性、弹窗滚动及 131 个模板键盘检查、40 页注册与兼容、共享副本及严格文案检查通过。上述浏览器接口使用固定应答，不作为真实生产写入证据。

最终微信官方预览成功编译主包与 6 分包，共 3705602 字节。没有修改服务端运行逻辑、数据库迁移或全局 WXSS，不运行后端完整 CI。保留原项目配置及其他未提交改动；按用户要求未打断桌面，微信原生模拟器、实体手机、Pad 竖屏和横屏未完成现场验证，小程序预览不等于微信正式发布。

## 2026-12-03：评分活动扩展中的权限、历史兼容与定位编译限制

同一评分活动增加非人员对象、指定评分岗位、活动可见范围及现场位置限制，原人员活动和历史记录继续使用原模型。复核发现活动选择目录曾返回完整管理字段，通知仍可能在评分权限明确拒绝时出现，结果按对象分组和来源筛选时记录计数未同步。目录现按用途只返回已授权字段，通知投递与读取复用待办的读取和提交权限；结果、记录、导出及缓存同时绑定活动、对象分组与来源。评分人完成数仍按真实人员统计，不能把对象目录当成人员目录。

扩展期间曾把首次评分的暂停及日期限制误加到已提交评分的修改路径，导致原来允许修改的历史记录被拦。恢复原修改行为，保留当前权限、活动可见范围、对象有效性、位置与并发版本检查；原题目和计算依据按记录保存内容恢复。对象最后一个分组成员移除或改组前，同时检查评分及公示规则引用，不能只检查对象编号。

防复发验证包括 scoringActivityDirectoryFields、scoringActivityExtension、scoringObjectResultFilters、scoreRecordRevisionIntegration、scoringObjectPolicy 和消息权限专项。auditTemplateSaveIntegration 在隔离 MySQL 3362 通过真实认证 HTTP 参数执行对象创建、评分、回读、历史修改、拒绝后重试、跨组织拒绝、筛选导出及通知允许／拒绝／恢复链；scoringObjectPublicationIntegration 验证对象公示与指定名单。网页固定应答测试另行验证界面，不作为真实数据库写入证明。

微信官方预览曾以 80058 拒绝 33 字定位说明。独立语言审核改为共享源中的 29 字说明，sync-shared-modules 增加 1 至 30 个 Unicode 字符检查后，官方主包和 6 个分包预览成功。小程序复杂管理模板同时命中元素数量上限，必须拆为语义组件再验证，不提高上限。模板、弹窗滚动、按钮、页面注册及最终官方编译分别检查；中途预览通过不能替代最终源码编译。

本轮新增 3 个时间戳迁移。其中对象评优条款需允许人员身份字段为空，按现有分类属于维护迁移，不能宣称全部在线执行。完整 CI、生产迁移、正式部署及实体手机、Pad 竖屏与横屏验收尚未执行；位置测试使用受控坐标，不证明真实设备定位或防伪能力。后续结果在评分扩展说明中补充。

追加验收发现原生网页 select 在用户取消活动切换时仍显示新选项，业务却保留旧活动；原因是父组件值未变，Vue 不会重新覆盖已被浏览器改变的选择值。共用 ScoringActivitySelect 先恢复已确认值再发出切换请求，仅在父组件确认更新后改变显示。对象公示浏览器测试保留取消后的选项、活动、草稿及零写入断言，覆盖三档尺寸。切回结果页同时恢复原 reuseExisting 行为，避免新增活动目录读取导致已加载结果被整页重载；原性能回归检查不放宽。

管理端新增保存链还查出 AdminActivityPanel 使用 UiSwitch 却没有导入，构建成功但现场评分没有可点击开关。补齐显式导入；scoring-admin-objects.spec.js 必须实际开启定位、填写并检查保存参数及回读，同时检查未解析组件和运行异常，不能只凭构建成功或模板里出现组件名判为可用。

最后截图复核补齐活动编辑时的授权岗位只读加载及两端人员表 positions 映射，保留已选 assignmentId 并防止迟到结果覆盖新活动。非人员规则编辑的标题、按钮、说明和数量改用独立审核的对象语料；人员原词不变。对象表单使用已有纵向拉伸样式，避免输入框只占卡片半宽。scoringExtensionAdminMini、scoring-admin-objects 和三档截图检查覆盖这些情况。全网页一项日程尺寸瞬时采样失败，三档各重跑两次均通过；测试改为等待原尺寸标准满足，不改变生产日程或放宽标准。

2026-12-04 完整 CI 暴露提交遗漏：工作区资源同步通过，但本轮新增的 14 条 packOptions.ignore 与用户配置共处 project.config.json，整文件排除提交导致独立检出时上传清单不一致。只提交由干净检出同步生成的 14 条资源排除项，保留用户编译条件、模拟器插件和多平台配置。防复发继续使用完整 CI 的 sync-shared-modules 检查，并在提交前从暂存版本核对生成清单；不得用脏工作区通过替代提交版本通过。此次网页完整 1563 项通过，代码检查失败，不生成 CI 成功证明；修复后对新提交重新执行完整 CI。

评分首页生命周期回归补充：测试需提供 listAccessibleScoreActivities，并等待新增异步目录链完成，不能继续仅模拟旧当前活动接口。复核发现同一活动返回评分目录仍触发公示重算，现保留活动可见范围复查与评分状态刷新，仅在活动变化、公示未加载或当前公示页签时读取公示。scoring-home-lifecycle-test 保留已有名单、无整页加载、无公示重算和评优保存断言，并验证再次读取目录仍保留原活动。

完整服务端 330 份测试另发现五处旧夹具不匹配：授权活动保存遗漏三项评分迁移；通知删除与性能缓存库遗漏对象表版本触发器；组织复制 HTTP 和页面恢复夹具未组合键盘 Behavior，前者仍使用旧接收组织与二次确认流程。逐处补实际迁移、真实 Behavior 方法及当前选择/确认入口，原权限、零提前写入、单次提交和回读断言保留。五处复测通过，组织复制真实页面 HTTP 共 27 组通过；最终完整 CI 仍须对补丁提交执行。

## 2026-12-06：评分编辑停留在列表，模板摘要覆盖完整目录，活动选择与性质选项缺少完整表面

活动、模板、评分规则及公示规则的编辑方法会更新位于页面上方的草稿，却没有把编辑区带入当前视口。点击后仍留在长列表，用户看不到变化。此前测试只断言草稿字段或编译成功，没有验证点击后的可见编辑位置。现在在视图更新后测量对应编辑器并定位，活动子组件单独测量，切换页签或离页后的迟到定位作废；规则条款与公示条款分别定位自己的编辑区，不改变保存接口与权限判断。

规则候选中的评分模板只有摘要，曾写回完整模板目录使用的同一个数组，导致题目数量消失、编辑时缺少题目，并可能被当成新建空题。候选与完整模板目录现分开维护；缺少完整题目的记录不能覆盖当前编辑草稿，不靠补空题掩盖读取不足。`scoringEditorNavigationMini.test.js` 的 7 项检查覆盖候选隔离、缺少完整题目、活动组件事件转发、规则与公示编辑定位及迟到定位失效，既有规则模板候选仍保持可选。

评分活动切换原来只有裸标签与选择框，没有独立控制卡和相邻内容间距。两端复用标准标题、完整选择表面及设备间距令牌；已有外卡的调用保留单层卡片，原生活动区删除重复的空标题卡。评分人类别的性质选项漏了样式作用域，新增规则区局部样式仅覆盖选项网格，不能误改整条规则卡；公示四处性质选项复核原作用域仍匹配。模板操作区按手机与平板分别排列，五个管理页签保持同排且文字完整。标题、按钮及提示均复用原语料，本轮没有新增界面文案。`native-scoring-admin-controls.spec.js` 与 `scoring-directory.spec.js` 继续检查真实样式中的标题、选择面、间距、按钮及选项，不以类名存在代替最终几何检查。

主项目官方微信模拟器实际读取 18 份完整模板目录，点击模板编辑后页面滚动位置从 3173.6 变为 535.2，所选模板恢复 1 道题，运行异常为 0；另读取 2 个活动并实际点击编辑，滚动位置从 1011.2 变为 469.6，运行异常为 0。证据分别为 `tmp/scoring-editor-native-report.json` 与 `tmp/scoring-activity-edit-native-report.json`，没有向生产提交测试保存。`tmp/scoring-rules-tabs-final.png` 人工复核五页签、独立活动控制卡和 3 张性质选择卡；规则目录为空，未验证真实规则编辑，不能将方法测试写成此项现场通过。

本轮网页相关专项 102 项及新增样式专项 9 项通过；表单相关逻辑 32 项、26 份修改 JS 的语法检查、933 个按钮、104 个弹窗滚动、139 份键盘模板、40 页兼容与严格 UI 检查通过。共享 39 个模块及 93 份语言副本一致，900 份 JS 的作用域检查没有异常。最终官方微信预览覆盖主包与 6 个分包，共 3818543 字节，日志为 `tmp/scoring-edit-final-preview.log`。浏览器使用固定应答，原生模拟器与实体设备分别记录，实体手机、Pad 竖屏和横屏未完成现场验证。

新的 `listAccessibleScoreActivities` 后端目录接口尚未发布到线上，原生对应读取仍失败并出现提示，活动选择框因此显示暂无可查看活动。这个前后端联调未通过，不得隐藏失败或把空选择解释为业务上没有活动；待完整后端发布后重新验证活动切换与规则目录。上述前端修复、编译及专项通过不表示生产部署完成，也不表示微信正式版已发布。


## 2026-12-06：评分系统说明仍是无边界文字，权限关系混成一句

活动的多工作角色解释、对象保存与定位指引仍使用普通 field-help，活动可见、评分资格和结果查看混在一句话内。原检查只确认文字存在和业务操作，没有要求这些系统说明具备可辨认的显示区域。评分模板、规则及公示的同类说明也存在相同问题。

两端复用评分专用说明样式；活动可见范围拆为三行事项与决定方式，短状态及性质使用标签，原生公示配额和等第范围使用字段行。保留完整句的含义和原条件，不改权限、请求、业务正文或开关所在的完整说明行。独立设计与语言审核见 docs/copy/scoring-guidance-20261206.md。

新增 admin-activity.spec.js 场景在三档 Chrome 视口核对说明边界、关系行、人员与对象切换、指定可见范围为空及定位显隐。全网页 1578 项通过；构建及 87 项视觉令牌检查通过。原生 40 页兼容与注册、139 份模板复杂度及键盘检查、104 个弹窗滚动、933 个按钮、控件完整性和严格 UI 检查通过；39 个共享模块与 93 份语言副本一致，严格文案检查通过。文案质量非严格报告仍有 570 项全仓存量提示，未声称全部清零。

微信中途出现 appLaunch timeout、自动化端口未建立，清编译缓存后曾误报已有 WXML/WXSS 文件缺失。核对磁盘文件及引用存在后，通过官方 CLI 重启工具，最终预览主包与 6 个分包成功，共 3821020 字节，证据 tmp/scoring-guidance-preview-cold.log。没有修改项目配置或清除登录数据；实际模拟器与实体手机、Pad 竖屏及横屏未完成现场验证。网页截图与预览编译不能代替此项。本轮未运行完整后端 CI，未执行生产部署或微信正式发布。

2026-12-07 原生补验发现上述编译通过仍漏掉组件样式隔离：activityPanel 的说明和状态标签只在父组件定义，apply-shared 没有让它们获得父组件的局部样式。修复为活动组件直接导入主包说明样式，并局部定义原有状态标签，保持既有文案与权限。防复发要求已加入 `.claude/rules/scoring.md`：必须核对实际渲染组件的样式可达性，并以原生截图确认边框、分列和标签，禁止用网页测试或编译成功替代。修复前后证据分别为 tmp/scoring-guidance-native-fields.jpg 与 tmp/scoring-guidance-native-complete.jpg。

新版工具通过官方 wechatide 接口并由用户授权后恢复自动化；保留登录及配置，冷编译后先开项目窗口再连接。最终微信预览主包加 6 分包共 3822053 字节，40 页兼容、933 个按钮、严格 UI、共享同步及差异检查通过，原生控制台错误查询为空。实体手机和 Pad 两方向仍未完成现场验证；本段不将模拟器、预览或网页截图等同实体设备验收。

## 2026-12-07：评分页签重复选择、嵌入返回重复，以及对象子组件局部样式缺失

宿主和内嵌管理区各提供一个返回按钮，活动选择器又不区分页签用途。现在嵌入区隐藏自身返回，独立页保留；活动与模板不放选择器，结果删除重复活动卡，规则将选择器融入评分人信息。首次整合仍产生两个同级蓝条标题，原生截图复核后新增显式字段标签模式，仅规则卡使用，其他独立选择器保留标题。只读规则用户依然可切换，编辑权限不随布局扩大。

对象选择卡依赖父工作台局部样式，活动对象编辑依赖父级的纵向列表和 textarea 样式；子组件未获得这些样式，出现纯文本选项和三字段横向窄列。组件分别拥有完整选择卡及纵向全宽字段样式，保留长内容、再次点击取消、搜索、全选、底栏与滚动结构。分组改为可选标签，并由独立语言稿说明其用于规则按组选择的含义。规则已补入 `.claude/rules/scoring.md`，不允许用类名存在或网页通过替代原生组件截图。

可见范围原仅支持指定岗位，新增同一岗位四维条件组与指定岗位并集，旧请求省略条件组保持原条件，显式清空及全部可见各有明确处理。空组拒绝；切到全部后本地可保留草稿，但请求必须归一为空集合。字典新增引用保护及组织锁，information_schema 列别名修复防止不同 MySQL 列名大小写漏检。待办原只传岗位编号，现传权威完整岗位事实，使条件人群与活动目录一致。

地图选择使用微信 chooseLocation 并声明隐私接口；原地点按 WGS84 保留，新地图点保存 GCJ02，服务端统一坐标系测距而不改历史。系统地图隐藏页面不能误丢选点结果，回调仍绑定会话、草稿代次与实例；取消、错误、换草稿、角色切换均不覆盖旧点，选点进行中阻止保存。独立语言审核见 `docs/copy/scoring-activity-usability-20261207.md`。

本轮已执行隔离 MySQL 3362 的 `auditTemplateSaveIntegration.test.js`，通过真实授权 HTTP 保存回读、非法后续组整单回滚、跨组织拒绝、旧请求保留、字典删除保护及混合坐标评分。`scoringActivityLocationSetupMini.test.js`、`scoringActivityVisibilityFormMini.test.js` 和 `scoringObjectPickerMini.test.js` 保存前端回调与选择回归。网页新增 `scoring-activity-usability.spec.js` 检查三档布局、只读活动切换、定位失败保留、保存参数与回读。最终完整网页、原生编译和实际截图结果将在完成后追加；实体手机、Pad 两方向和真实设备定位未完成现场验证。

对象字段修复后的完整网页 1593 项通过，用时 7.7 分钟（`tmp/scoring-usability-full-web-final.log`）；对应官方微信主包与 6 分包预览共 3844553 字节。原生截图 `tmp/scoring-object-native-fields.jpg` 和 `tmp/scoring-object-native-picker.jpg` 已分别确认分组、说明纵向全宽和真实部门目录的完整选择卡。截图通过页面方法打开草稿与只读目录取得，没有向生产保存测试记录；不能将其写成所有控件实点击通过。

用户随后要求对象默认折叠，并省略普通展示中的空分组标签。这是上述全网页运行之后新增的范围，必须另外验证默认收起、新增展开、收起保留草稿、换活动清理状态及空分组不残留分隔符；原规则中空字符串分组有实际授权匹配含义，不能随展示调整删除。最终新增范围的验证结果单独追加，不将此前 1593 项通过冒充新增功能已通过。

新增范围的 120 项网页专项最终通过（117 项首轮通过，另外 3 项测试名字 Grouped/Ungrouped 导致选择器重复命中，修正测试名后原断言通过），23 项原生方法测试通过，含删除前序对象后展开项保持及收起保留草稿。最终官方预览覆盖主包和 6 分包，共 3846460 字节。普通 wechatide quit 后上传仍误报已有 app-loading.wxml 缺失；两个清缓存工具返回未实现，不能记为清理成功。通过官方 cli.bat quit 完整退出再冷启动预览成功，没有改编译开关或清登录。

最终主项目模拟器读取已有对象活动的 10 个对象，默认展开索引为 -1；调用组件事件展开第 2 个对象，再收起后对象草稿逐字节一致。`tmp/scoring-object-fold-native-summary.jpg` 与 `tmp/scoring-object-fold-native-expanded.jpg` 实际确认默认摘要卡、右下小按钮、单卡全宽展开及相邻卡仍收起；采用组件方法和截图核对，不能声称全部原生点击、手机键盘、地图搜索或实体设备验收通过。严格 UI、941 个动作按钮、40 页兼容注册、139 份模板、弹窗滚动/键盘与共享副本检查通过。实体手机、Pad 两方向及真实定位仍未完成现场验证；完整后端 CI、推送、生产部署和微信正式发布尚未执行。

## 2026-12-07：评分地点有地址仍显示未命名，旧接口未保存地名

当前运行目录只读返回的地点策略只有 enabled、latitude、longitude、radiusMeters，旧 d4ecb0aa 的 locationPolicy 在保存和回读时均删除名称、地址。7ae62f47 已补元数据保留，但未发布，不能把本机前端已更新当成线上保存能力已生效。已丢失的地点名称不能根据坐标猜测恢复。

两端另外存在 name 为空就显示“未命名”的错误回退，忽略有效地址。现在选点返回名称和地址分别去首尾空格，展示优先名称、其次地址，字段含义不互换；相同名称和地址只显示一次，缺失地址不再额外展示占位行。两者均无文字时仅显示“已选位置”状态和重新选择说明，不把状态当成地名，也不假称已经保存。“使用当前位置”仅能取得坐标，两端均清理旧名称和地址，不再把定位状态文案写成地名。独立语料审核补入 docs/copy/scoring-activity-usability-20261207.md。

scoringActivityLocationSetupMini 与 scoringActivityExtension 共 16 项通过；auditTemplateSaveIntegration 在隔离 MySQL 3362 通过真实 HTTP 保存回读，明确断言名称、地址、仅地址的新点与旧客户端改半径后保留原元数据。没有向生产写入测试活动。

网页构建与 21 项三档 Chrome 专项通过，名称、地址、双空、同名同址和长值均核对保存原字段与回读；87 项视觉取值检查通过。最终源码经官方 create_preview_qrcode 成功预览主包与 6 分包，共 3846770 字节，证据 tmp/scoring-place-official-cold-final-preview.log。此前 CLI 预览停留在 Preview，已停止该等待；源码更新后曾误报现存 WXML 文件缺失，退出工具并重新打开主项目后冷编译成功，未改登录会话或构建开关。主项目模拟器分别注入仅本地草稿的名称、仅地址及双空场景，截图 tmp/scoring-place-native-{name,address,empty}.jpg 已核对实际呈现，随后恢复原草稿；这不是实际地图搜索或生产保存证据。实体手机、Pad 两方向和真实地图选点仍未完成现场验证；完整 CI 与正式发布尚未执行。

## 2026-12-09：审核签署预加载绕过原生图片兼容路径

本次用户报告陈逸凡待办申请显示“文件加载失败，请重试”。只读检查确认线上版本为 d4ecb0aa2cd4e4b15ad88153772e887e5b5b040b，两处健康检查成功。候选在办申请 SUB-20261208-002 的 PDF 原件为 131318 字节，磁盘大小及 SHA-256 与数据库一致；12 月 9 日 17:27—17:31 多次预览返回 HTTP 200。主项目模拟器以现有登录会话读取该附件，接口 success、WebP 预览 101528 个 Base64 字符、解码 1449×2048，实际签署页面 ready=true，随后取消返回，没有提交或修改生产审批。上述证据尚不足以确认报告设备的直接失败阶段；待用户确认具体申请和入口。

代码审查与真实适配器 VM 复现发现：auditSigningAssets 在返回源图前强制 OffscreenCanvas 解码 data URL；当设备不支持该内存解码而支持本地路径时，直接拒绝，signaturePad 内已有的文件兼容路径无法到达。测试模拟接口成功、内存失败、本地路径可用，旧代码仍失败且文件接口调用 0 次。兼容修复限定原生适配器，内存优先，仅对图片数据 URL 解码失败尝试一次受控临时图片；不改原件、权限或共享缓存语义。生产 PDF 字体映射警告另有记录，但当前预览成功，不能把它当成此次失败的已确认根因。

修复后的 9 项真实适配器专项通过，覆盖内存成功零写入、内存失败本地成功、超时及晚回调、二次失败不缓存、写入失败清理、非图片地址不落地、网络及权限拒绝不重试，以及真实 signing.loadPage 调用链。既有图层资源、画布加载、预览清理 3 套专项及 40 页注册、501 个 JS 兼容检查通过。实际微信运行时注入首次内存解码失败，调用真实预览接口和文件系统后，第二次本地图片解码成功（1449×2048），临时预览剩余 0；记录 tmp/audit-native-preview-runtime.log。此为故障注入验证，不是陈逸凡手机现场证据。原接口方法已恢复，未提交生产审批。正式小程序发布与报告设备现场复测仍未完成，本次仅前端适配器及测试，不执行完整后端 CI。
最终源码官方预览通过主包与 6 个分包，共 3847263 字节，记录 tmp/audit-native-preview-final-compile.log；预览编译不等于正式发布。

## 2026-12-09：旧版小程序文件与印章预览统一 PNG 兼容

用户确认 SUB-20261208-002 的旧版小程序文件加载失败，并且选择印章也提示图片加载失败，要求后端兼容而非依赖客户端升级。生产只读检查：原 PDF 大小及 SHA-256 正确；文件预览返回 image/webp，当前会话两枚已授权印章也返回 data:image/webp。旧版 d4ecb0aa 的资源模型明确使用响应 MIME 和 imageData 解码，不要求输出格式等于 previewFormat 请求值。此前仅补原生 data URL 文件兼容不足以恢复已经发布的旧客户端。

修复：审核图片、PDF 与印章预览共用实际 PNG 格式策略，即使旧请求指定 webp 也返回真实无损 PNG 字节及正确 MIME。缓存键按实际 PNG 构建，保留 2048/4096 预览尺寸、透明度、页面几何和原附件；BMP 印章保留已有原图例外。文件授权、印章授权、组织隔离、完整性校验和提交逻辑不变，没有数据库迁移。该策略修复后端预览编码的兼容风险，不能将模拟旧设备测试冒充用户实体设备现场复测。

回归：auditStampPreview 验证格式、透明像素、缓存及原图变更；auditSigningIntegration 接入 auditLegacyPreviewCases，使用未修改的旧资源模型发出 webp 请求，经真实 HTTP 返回 PNG，覆盖 PDF 两档、透明图片、印章以及原件哈希不变；原集成中的真实签署、盖章、验签、跨组织和撤权检查保留。独立发布工作树从生产 d4ecb0aa 建立，只发布本轮后端修复，不夹带尚未发布的评分改动或要求更新小程序。完整 CI、生产发布与用户设备复测结果在实际完成后记录。
上线与复测：后端 095e4f7243d2241c6fea0c26dcd308c4a6226aca 已经 GitHub Actions 48289109003 成功发布，2026-12-09 19:14:13 部署日志记录成功，用时 43 秒。按用户明确选择不运行完整 CI，validation-complete 与 audit-and-test 按设计跳过；release-ready、deploy-production 成功。同步仓库、运行 release 与部署状态 SHA 一致，2 个 API、通知和备份进程均在线并指向该 release；内外健康检查成功，维护标志不存在，迁移 pendingCount=0。

上线后未修改旧资源模型，直接发出旧 WebP 请求并使用微信 OffscreenCanvas 内存解码，无新增客户端文件回退：该申请 PDF 返回 PNG，1449×2048 和 2898×4096 均成功；两枚授权印章返回 PNG，2048×2048 和 926×2048 均成功，记录 tmp/audit-old-client-production-verify.log。随后用户明确确认原来失败的手机上“文件和印章都正常了”，未要求更新或重装小程序。隔离数据库已验证签字盖章保存回读和最终验签；没有代用户提交该生产申请。兼容规范已写入 AGENTS.md 第 11 节和审核规则第 10 节，回归已接入现有审核签署集成测试。

## 2026-12-09：评分说明空框过高、公示规则层次不足及四操作排列不稳

主项目微信模拟器实际截图确认：活动和模板说明继承多行框的固定最小高度，空值第一行贴上方；公示效果说明挤在开关左侧，`form-hint` 未定义；查看、评优和评分人类别四个操作继承通用弹性宽度，在手机形成三加一排列，按钮短句被拆成两行。此前按钮检查覆盖居中和触控尺寸，没有验证这三组操作应成对排列。证据包括 `tmp/scoring-full-before.jpg`、`tmp/scoring-publication-scroll.jpg`、`tmp/scoring-publication-lower.jpg`、`tmp/scoring-e2e-rule.jpg` 和 `tmp/scoring-e2e-template.jpg`。

活动与模板说明使用各自局部类，空值采用标准输入最小高度、对称内边距及自然增长，多行正文仍按阅读顺序排列，不对原生 textarea 使用 flex，也不改变题目分值说明的编辑区。公示效果、生成方式、指定资格、范围依据和名额要求按字段和正文展示；查看规则、评优指定规则和最终名单采用不同标题。评分表将范围、起始分和间隔分别展示，并修正原来把 `startValue` 标为“最低分”的语义错误。文案由独立语言 Agent 审阅，记录见 `docs/copy/scoring-full-review-20261209.md`；用户填写的说明和题目原文保持不变。

三组四按钮使用模块局部两列网格，清除原弹性基准、最小宽度及外边距，保留自然高度和原有权限、事件、提交参数。公示只读范围改为字段表；结构增加曾使主模板达到 2399 个元素，触发 2375 个上限，随后将只读详情抽为 `publicationRuleDetails` 真组件并自持样式，没有放宽编译检查。`publicationRuleDetailsMini.test.js` 验证展开、换项及收起不修改规则，不发起保存。

最终针对性检查：`scoringActivityLocationSetupMini.test.js`、`scoringActivityVisibilityFormMini.test.js`、`publicationRuleDetailsMini.test.js` 共 23 项通过，记录 `tmp/scoring-full-final-specialized.log`。`native-scoring-publication-controls.spec.js` 使用实际 WXSS 在 Chrome 投影 375、768、1024px 三档，三组按钮均保持两列两行、文字单行、不溢出，禁用不改变几何；按钮高度分别 41、44、44px。评分人类别新增断言在修前的三档均失败，修后均通过，最终截图与几何数据位于 `web/test-results-scoring-final-projection-20261209`。这是浏览器样式投影，不能替代微信实体设备验证。

本轮最终静态复验通过：严格 UI 检查 2368 个控件未发现阻断问题；小程序兼容检查覆盖 40 页、503 份 JS、140 份 JSON、141 份 WXML、150 份 WXSS；941 个动作按钮、104 个弹窗滚动、141 份模板键盘及控件完整显示检查通过。模板运行时检查通过 141 份 WXML 的复杂度限制，当前环境未发现 Glass-Easel 编译器，不能将其写成真实微信编译通过。共享 39 个模块与 93 份语言副本一致，19 个网页语言文件单一来源检查通过；1498 个文件的严格文案、三端本地化及指引检查均为 0 项。文案质量非严格报告仍有全仓 577 项提示和 849 个待人工结合调用核实的动态或聚合引用，没有声称全仓文案问题清零。日志均为 `tmp/scoring-final-*.log`。

原生隔离互评、现场评分及数据回读的完整结果由主 Agent 另行追加，当前不预先登记通过。实体手机、Pad 竖屏与横屏尚未完成现场验证；本条不代表完整 CI、生产部署或微信正式发布完成。

### 2026-12-10 补记：活动名称与说明层级及最终验收

普通端原把活动选择与说明放在两个同级卡片，管理端又把状态插在名称与说明之间，导致说明看起来不属于活动。现将普通端说明放回活动选择卡内、紧接选择器，使用次要字色、正常字重和自然换行；管理端及网页活动卡改为名称、说明、状态、日期、操作的顺序。没有说明时不保留空壳，没有改写用户说明。活动日期使用现有日期格式化函数生成显示字段，原始日期、列表次序及编辑索引保持不变。独立语言审核已记录于 `docs/copy/scoring-full-review-20261209.md`。

主项目原生截图 `tmp/scoring-description-hierarchy-final.jpg` 已逐项确认同卡层级及长说明换行；该说明是只用于显示检查的内存数据，截图后恢复，没有向生产保存。`tmp/scoring-admin-activity-date-final.jpg` 确认现有活动的开始、结束日期分别显示为字段行。日期观察器新增回归后，三套小程序专项合计 24 项通过，记录 `tmp/scoring-final-date-specialized.log`。最终网页全量 1626 项通过（8.0 分钟），其后活动层级及相关专项 39 项通过，分别见 `tmp/scoring-full-review-web-final.log`、`tmp/scoring-description-final-web.log`；三档视觉取值 87/87 通过，见 `tmp/scoring-full-review-parity-final.log`。

真实小程序连接隔离 MySQL 3362 和本机后端 4192，完成活动、模板、评分规则、互评提交、重新编辑、结果管理和公示查看。数据库只读回读确认 3 条评分、3 条答案：甲评乙由 85 改为 86，原记录版本递增为 2；乙评甲为 90，丙评甲为 80，版本均为 1；公示状态为已发布。证据 `tmp/scoring-native-e2e-20261209/readback.json`、`tmp/scoring-e2e-public-results.jpg`。部分自定义组件通过官方自动化调用组件事件完成，不能表述为所有按钮均经鼠标或触控操作。

现场评分在同一活动启用 200 米范围，实际打开微信地图搜索并选择地点，保存回读保留地点名称、地址及 GCJ02 坐标。原生运行时分别注入范围外、拒绝定位、精度不足和范围内的定位结果：范围外和精度不足均被真实后端拒绝；拒绝授权不发起评分提交；三种失败都保留 80 分草稿，随后范围内重试成功，回读为 80.00。地点搜索选择使用真实微信地图，定位坐标与精度由测试注入，不能视作真实设备 GPS 或可信到场验证。所有测试写入均限隔离库，生产没有新增评分或活动。

最终官方冷编译预览成功覆盖主包及 6 个分包，总计 3863127 字节，见 `tmp/scoring-full-review-final-cold-preview.log`。测试后已恢复请求、存储、定位及应用内存，保留原登录；2026-12-10 再次核对私有项目配置与测试前备份的 SHA-256 完全一致。收尾时追加运行时检查因开发者工具授权连接 TLS 中断、返回 APPID_ERROR 而未执行，不将这次连接失败记为页面验收通过。实体手机、Pad 两方向及真实 GPS 尚未完成现场验证；本轮未提交、推送、运行完整后端 CI、部署生产或正式发布小程序。

### 2026-12-13 评分“不了解”与逐题权重

新增逐题权重、不了解答案和三类累计比例时，若只在模板层保存一个上限，或只在前端校验，会出现旧客户端保存模板时清空新规则、两人同时提交后累计比例共同超额、历史评分被当前模板重算、以及 `score_questions` 与答案表字段缺失导致启动失败。现使用第 5 版计算快照保存题目权重、选项开关和提交时规则；旧 v1 至 v4 继续按原签名读取，不回写历史。三类规则分别按单次评分表、同一评分部门和身份类别的累计答案、全体评分人的累计答案计算，均以启用了不了解的题目为分母；累计检查在模板行锁内执行，编辑评分时排除该记录旧答案，累计已超限时只允许不增加不了解题数的正常答案继续提交。

新迁移 `20261213110000_scoring_unknown_answers.sql` 为题目、答案和模板规则增加字段与表，并登记缓存版本触发器；`scoringUnknownAnswers.test.js` 验证逐题权重、0 分贡献、三条规则、v5 快照签名和迁移字段。`miniprogram-compat-audit.js`、`wechat-template-runtime-audit.js`、UI、文案、网页构建及既有评分快照专项作为回归检查；未连接隔离 MySQL 时不得声称数据库集成通过。

### 2026-12-14 人事成员详情丢失跨组织任职

超级管理员或已获多个组织管理权限的账号打开成员资料时，补充资料仍可见，但“任职组织与岗位”只剩当前组织。统一授权改造后的成员身份接口只使用当前会话组织调用人员身份读取，没有像旧管理员入口那样先取得账号全部可管理工作角色；补充资料属于当前成员记录，因此没有一起消失，掩盖了任职范围的收缩。

现按账号的有效工作角色逐组织建立授权会话：超级管理员按现有全局范围展开允许组织，普通管理账号只使用其有效岗位及明确授权规则，目标人员的每个组织任职仍分别接受该组织范围和字段规则检查。没有目标组织读取权时，不返回该组织名称、岗位编号或任职数量。隔离测试增加主组织、来源组织同时有任职的正向用例，来源组织撤销后的隐藏用例，以及超级管理员完整范围用例；`personnelProfileIdentityContract.test.js` 锁定不得把读取范围重新固定为当前组织。以后修改成员身份接口必须同时验证当前组织、全部获授权组织、无权限组织三类结果。

### 2026-12-15 评分题目增加不连续可选分数

连续评分题原来只能用最低分、起始分、最高分和单一间隔描述；若在 Excel“分值间隔”列填写 `0,2,3,5,8`，旧逻辑会按非数字拒绝，评分页也无法限制列表外分数。现在模板可保存 2 至 50 个不同分数，范围由首尾自动派生，离散题在两端评分页只展示完整选项并只允许点选，服务端再次校验精确匹配；“不了解”仍按 0 分独立计分，即使 0 不在可选列表中也可选择。

Excel 继续使用唯一列名“分值间隔”，单个数字保持连续模式，逗号或全角逗号分隔时识别为离散选项，导出时写回同一格式；旧列名“分数间隔”继续自动映射。旧客户端编辑模板但未提交 `scoreOptions` 时，按唯一题面或原位置保留既有离散设置。新评分使用 v6 计算快照保存并签名选项列表，v1 至 v5 继续按原签名和原规则读取，模板后续修改不会重写历史评分。

实施时新增帮助文字一度使评分管理主模板达到 2380 个元素，超过 2375 上限；最终用每题预计算的摘要替换重复条件节点，保持完整说明，运行时审计通过 145 份模板。回归覆盖共用解析与范围派生、Excel 往返、模板保存回读、非法重复选项整单回滚、旧客户端保留、模板复制、v6 签名篡改检测、网页三档实际点选与“不了解”路径，以及隔离 MySQL 中评分答案和快照回读。

### 2026-12-16 “不了解”比例错误归属于评分模板

“不了解”比例最初挂在 `score_unknown_ratio_rules.template_id` 上，导致模板编辑、复制和共享带着比例走，也无法按同一类评分人的不同被评分人范围或部分模板集合分别限制。评分页会把模板比例误当成适用于任何规则的政策，规则更新后还可能留下无主限制。修复后新增 `score_unknown_ratio_policies`，所有新政策归属于评分人规则（`rule_id`）及可选的被评分人条款；整条条款、条款内多个模板集合和该类评分人跨记录累计分别保存并同时检查。模板接口仍接受旧字段以防已发布客户端保存失败，但只返回空的新限制、不再写入旧表，新评分也不读取旧表。第 7 版计算快照保存实际评分人、条款、模板集合和上限；v5、v6 快照继续按原签名、原模板字段读取。

防复发检查包括 `server/test/scoringUnknownAnswers.test.js`（新表、回填来源、第 7 版签名、累计范围可包含其他条款模板、旧模板复制不再带比例）、`server/test/unknownRatioRuleEditorMini.test.js`（草稿多选、不修改输入、重叠政策分别保留）、网页 `admin-rule.spec.js` 与 `admin-template.spec.js`（规则页可保存三级限制、模板页不再出现旧比例输入），以及小程序模板复杂度、UI、文案和兼容审计。数据库测试环境不可用时只能记录未执行隔离 MySQL 集成，不能把静态检查当作迁移成功。

本轮发布树独立复测通过：印章预览、签署几何、文件授权、真实 HTTP/MySQL 完整审批与 PNG 旧版兼容、语法、服务端文案、密钥及差异检查。用户明确选择完成专项检查后直接发布，不运行完整 CI；未将专项结果表述为全量 CI。

### 2026-12-17 评分权重即时生效、结果复用与“不了解”统计

本地 30 条评分规则误把 40%、60% 填成权重 40、60，结果页显示 9500 分。根因有两层：模拟配置把小数权重填成了百分数；计算和详情链只读取单条记录提交时的旧权重，修改规则后现有评分不变。现明确规定活动内模板权重属于当前规则，结果计算和导出优先按 `ruleId + templateId` 取当前活动规则权重，题目、评分标准、选项、范围、答案和历史岗位仍按提交时内容读取；没有当前规则时回退快照权重。题面或答案不需要重新导入，普通改分和权重调整都不能触发重导。

微信中把“权益部 / 未来学院学员”的 01 模板权重从 0.4 改为 0.35，未重新导入答卷，陈龚燚由 `84.1×0.4+96×0.6=91.24` 变为 `84.1×0.35+96×0.6=87.035`，其他部门余铭轩仍为 95；恢复 0.4 后回到 91.24。保存规则后客户端结果缓存同步失效，切回结果页会重新计算。

同一轮还发现三位小数通过 `toFixed(3)` 舍入会受二进制浮点影响，`62.75×0.35=21.9625` 错成 21.962；现统一稳定四舍五入为 21.963。独立脚本对 730 名有成绩对象与系统逐人比较，不一致 0 人；微信结果页再次和独立脚本比较 730 人，不一致 0 人。五类评分经微信开发者工具各修改一次，数据库对应记录均由版本 1 增至版本 2；同一评分人与被评分人没有重复记录。

“不了解”结果原先把同一种模板按 30 条部门和身份规则反复平铺，且只显示无主语的“不了解题数/可选题数”和大量相同“该类评分人累计”。现按模板合并，只显示总体三项指标和真正提供“不了解”的问卷，每份问卷显示题数、可选题数、比例、相对上限进度条和规则上限；部门筛选时仍存在汇总范围不一致，已记入 `docs/scoring-simulation-20261217.md` 待后续统一。

防复发检查：`server/test/unknownRatioSummaryMini.test.js` 验证 30 组规则汇总为每模板一行、权重当前规则覆盖和结果缓存失效；`server/test/scoringImmutableCalculationSnapshot.test.js` 验证题目答案来自提交快照而权重使用当前规则；`server/test/scoringUnknownAnswers.test.js` 验证历史累计分批读取，不再按题数近似匹配模板。隔离复算与页面证据位于 `tmp/scoring-simulation/score-calculation-audit.json`、`live-weight-change-check.json`、`miniprogram-audit-comparison.json` 和 `final-ui-score-checks-all.json`。

### 2026-12-17 补记：15% 限制必须覆盖三个可叠加层级

原实现只有“本规则内单个评分人累计”和“单个评分人对单个被评分人单次限制”，缺少“单个评分人跨本活动全部评分规则累计”；结果页也只能看到单条评分提交时保存的历史策略，管理员后来设置的现行活动上限不会立即反映到统计。

现在新增 `score_activity_unknown_ratio_policies`，策略单独归属于评分活动。提交评分时依次检查单次限制、本规则累计和本活动累计，三层同时生效，任一层超过即整次不保存。单次修改同一份评分时排除旧答案再计算当前答案；不增加“不了解”数量的正常修改仍可提交。本活动累计只读取当前评分人本人的全部评分，不按评分人部门或身份类别合并。

活动级策略保存后使评分结果缓存失效。结果汇总会读取当前活动级上限，但历史记录中的题目、答案、岗位和签名仍按原计算快照读取；v7 快照可保存空的模板集合和 `scopeType=scorer_activity_total`，旧 v1 至 v7 快照继续按原规则验签。

防复发检查：`server/test/scoringActivityUnknownRatioPolicy.test.js` 验证三层同时存在时，前两层通过而活动累计超限仍会拒绝，并验证结果统计读取当前活动策略；`server/test/scoringUnknownScoringRules.test.js` 验证活动累计的 `violatingScorerCount` 逐评分人统计；`server/test/scoringUnknownAnswers.test.js` 验证活动累计策略进入 v7 签名快照；`scripts/miniprogram-compat-audit.js` 检查新增配置接口和页面绑定。

微信开发者工具实际验证：管理员保存活动上限 0%，评分人余铭轩把曾敏思的一道题改为“不了解”后提交，页面明确显示 1 / 74=1.351% 超过 0% 且本次评分未保存；数据库回读该评分人的 8 条记录仍为 0 道“不了解”。恢复为 15% 后，结果页显示“跨全部评分规则累计”376 / 69,712、0.54%、0 / 630 名评分人超限。随后清空测试上限，数据库活动级策略回到 0 条。

### 2026-12-17 补记：考核结果一次挂载 773 张卡导致页面卡死

结果接口返回 773 名对象后，页面一次创建 773 张卡，并给第 `i` 张卡设置 `0.04 × i` 秒入场延迟；最后一张要等约 31 秒才开始显示，切到结果页后主线程持续繁忙。现在首次只渲染 50 条，滚动到底每次再增加 50 条，并移除逐卡累加延迟；接口仍返回完整统计，分批只影响页面挂载。

`server/test/unknownRatioSummaryMini.test.js` 检查模板必须使用 `overviewVisibleRows`、注册 `bindscrolltolower="loadMoreOverviewRows"` 且不得出现 `0.04 * index`。微信模拟器中结果页可交互查询约 197ms，手动加载到 100 条及滚动加载到 150 条均成功。

### 2026-12-17 补记：“不了解”按 0 分、15% 按整类评分人和开发版登录失败

“不了解”原来以 0 分参与平均，且 15% 把同部门、同身份类别的评分人合在一起计算，导致个人比例被整类平均掩盖。现在“不了解”不进入该题分子和分母；某对象某题全部“不了解”时取同职能组同维度有效平均，整组都没有有效分时该题取消。15% 的规则累计和活动累计都按每一个评分人分别统计。

开发版微信登录失败不是线上接口故障，而是本地模拟测试期间曾将 `miniprogram/utils/api.js` 临时指向 `http://127.0.0.1:4192/api`，同时本地服务使用假的 `WECHAT_APPID=local-sim-appid`，真实微信 code 无法换取会话。现场操作后已恢复 `https://accumulation93.com/api` 和原私有项目配置，并重新用真实微信账号登录成功。以后临时切换本地 API 后必须单独恢复并验证微信登录，不能只用本地口令登录代表开发版可用。

本轮再次出现 `WXML file not found: ./components/ui-icon/ui-icon.wxml`。核对 `miniprogram/components/ui-icon/` 四个文件均存在，`miniprogram-compat-audit.js` 通过 40 页、511 个 JS、145 个 WXML；原因是开发者工具编译缓存仍持有旧的组件依赖表。按既有规则执行官方 `cli.bat cache --clean compile` 并重新打开项目后，控制台编译错误消失，模拟器恢复页面。以后遇到“文件存在但编译报缺失”先核对实际路径、配置和兼容性审计，再只清理可重建的编译缓存，不修改登录数据或编译开关。

## 2026-12-23 评分前端取消定位后仍可能声明位置权限

仅移除现场评分控件时，旧活动仍可触发提交前定位，共享模块同步还会重新写入微信位置权限。此版同时移除选点、取位置、权限回填和相应分包脚本。小程序与网页新建、编辑活动均显式保存 `locationPolicy: { enabled: false }`，提交和重试均不带位置。旧活动若仍被服务端拒绝，保留答案并显示原有拒绝提示，不伪造坐标或成功状态。

运行 `node scripts/sync-shared-modules.js` 后执行 `node --test server/test/scoringLocationMini.test.js server/test/scoringActivityLocationSetupMini.test.js server/test/scoringExtensionAdminMini.test.js`，检查权限、分包、失败保留及重试。网页回归覆盖 `admin-activity.spec.js`、`scoring-admin-objects.spec.js`、`scoring-activity-usability.spec.js` 和 `scoring-objects.spec.js`。本次清理微信编译缓存后主包与 6 个分包官方预览成功，实体手机和 Pad 未完成现场验证。

## 2026-12-23 微信代码质量扫描提示包体超限和评分组件未使用

旧评分管理页只负责跳转，却注册了对象选择和活动选择两个组件。工作台分包同时携带大模板、管理脚本和与评分进度页重复的样式。微信面板把大小问题列在“主包”下，实际还要逐包核对，压缩预览通过后手动扫描仍可能超限。

移除跳转页的两个注册，保留管理页和工作台的实际依赖。由分包生成脚本将公共样式和管理模板各生成一份，两个宿主各自保留 WXS。仅对工作台脚本副本移除词法单元之间的行首缩进，保留源文件、注释、字符串内容和行号。

运行 `node scripts/miniprogram-package-resources.js` 和 `node server/test/miniprogramPackageResources.test.js`，逐包核对排除清单后的文件大小、跳转页及管理页注册、多行字符串和注释。另运行 `node --test server/test/miniprogramStaticAssets.test.js` 检查模板依赖。在微信工具重新扫描代码质量，再预览并打开主包和全部分包，分别检查工作台内嵌管理与旧入口跳转。此次官方预览共 3796147 字节，最大分包为工作台的 1155971 字节。

## 2026-12-23 工作台首次打开时模拟器报告 routeDone 找不到页面

14:55:20 同一 webviewId 40 产生一条路由错误和一次系统异常上报。微信编译日志显示当时正在首次载入工作台首页，旧评分管理链接直到 14:55:32 才打开。首页在未选择管理页签时就同步处理了管理组件及其依赖。冷启动还有工具读取 app.json 报 EMFILE、误报已有 WXML 缺失的独立现象，不能据此断定 SDK 内部错误的唯一原因。

工作台首页使用 componentPlaceholder 推迟管理组件加载，触底前确认组件方法可调用。微信工具的 watchOptions 排除临时目录、依赖、网页构建和测试产物，保留小程序源码监听与打包规则。编译日志显示首次加载的工作台页面和组件由 29 个降至 8 个，另 21 个在打开管理页签时加载。

执行 `node scripts/scoring-home-lifecycle-test.js`、`node scripts/trusted-navigation-recovery-test.js` 和 `node scripts/miniprogram-page-registration-test.js`。微信工具清编译缓存后按场地、消息、评分、审核、组织、工作台顺序打开分包，再打开内嵌管理及旧管理链接。逐次对照路由开始、完成的页面编号与控制台错误，不能只检查最终页面存在或只监听自动化异常。

15:10 冷启动复测的 11 次路由和 15:12 门户点击评分、进入管理后返回的 2 次路由，开始与完成编号全部匹配。控制台另有同步云代码列表时 TLS 连接中断，预览重试后主包和 6 个分包成功，共 3796240 字节。上述结果来自微信模拟器及官方预览，实体设备未完成现场验证。

## 2026-12-23 评分人类别修改时微信确认弹窗打不开

自动生成的评分人类别原先不限制工作角色性质。管理员选定性质后保存，微信开发者工具提示 `showModal:fail confirmText length should not larger than 4 Chinese characters`。同页清除不适用身份的按钮也超过四个汉字。两个弹窗改用原生按钮，保留范围说明、取消、确认和会话检查。

执行 `node --test server/test/scoringNatureMini.test.js server/test/scoringRuleSelfAssessment.test.js`，检查按钮长度、取消不提交、切换角色后旧确认失效、关闭自评保存和回读。执行 `node scripts/miniprogram-package-resources.js` 检查工作台副本。现场复核需从评分人类别打开原先不限性质的记录，指定性质，确认后重新打开检查性质和自评开关。

## 2026-12-23 生成评分人类别漏写工作角色性质

在职岗位已有性质，生成的类别却无法批量配置。原实现按部门和身份分组后丢失了岗位性质。生成时改为在同一事务内读取有效岗位，将每组实际出现的性质去重并逐项核对组织与身份。管理员再次生成时，仅有修改权限才可补齐未指定性质、没有范围和评分记录的条件类别。保留原编号、自评开关和已有规则，不在读取时修改数据。

运行 `node --test server/test/scoringBatchRateRules.test.js server/test/scoringPublicationAssignments.test.js` 核对多性质、重复生成、跨组织、指定岗位、已评分规则和整批回滚。使用隔离 MySQL 运行 `node server/test/auditTemplateSaveIntegration.test.js`，验证生成、无修改权限拒绝、原位补齐、批量保存以及重新读取。

## 2026-12-23 口令登录被拒时误报过期，首次设置也提示重置

小程序把登录入口的 HTTP 401 当成已有会话失效，异步读取的旧提示也可能在打开口令表单后出现。两端管理页无条件使用重置确认，不能据此推断成员已有口令。小程序仅有账号治理权限时切换成员未先清空安全详情，保存后也没有重读。原测试只检查登录入口不会跳转、确认框存在及保存后赋值，没有核对用户看到的提示及下一次读取。

登录被拒留在表单，已登录后的业务请求失效仍回登录页。成员详情只按明确的口令状态区分首次设置和重置，读取失败可重试。新客户端提交确认时的有无口令状态，服务端在事务中复查，不一致就拒绝并要求重新核对。旧客户端不传此字段仍可使用。微信模拟器还发现重置按钮超出两列布局，已将成员确认框按钮限制在各自列宽内。

运行 `node scripts/api-auth-recovery-test.js`、`node scripts/login-binding-refresh-test.js` 和 `node --test miniprogram/subpackages/scoring/pages/admin/tests/memberPassphrase.test.js miniprogram/subpackages/scoring/pages/admin/tests/personnelUiContract.test.js`。在隔离 MySQL 运行 `node server/test/authorizationIntegration.test.js`，验证初设、回读、未绑定微信登录、重置、清除、状态冲突拒绝及旧请求兼容。网页运行 `portal.spec.js` 与 `authorization-business-entry.spec.js` 的口令用例。微信开发者工具以模拟响应实际点击首次设置与重置，核对两次回读及按钮完整边界。实体手机与平板横竖屏未完成现场验证。

## 2026-12-23 单独授权重置口令后仍无法打开成员或读取口令状态

小程序首次加载人事目录时只检查部分读取权限，漏掉了单独的口令重置授权。详情接口又要求账号查看权，导致获授权的管理员无法区分初设和重置。目录把任何单项操作都标为完整账号管理权，按账号记录授权时，写入又可能误用人员编号判断范围。

小程序用同一组权限决定成员入口和首次加载。在统一授权下，只有重置权的岗位可读取指定成员的账号是否存在、口令是否已设及可执行操作，不能由此查看绑定、设备或会话。服务端按当前组织和真实账号复核，提交时在事务内再次检查。超级管理员和获授权的岗位都可重置，仍保留对超级管理员账号的保护。单项授权不再标为完整管理权。

在隔离 MySQL 运行 `node server/test/authorizationIntegration.test.js`，覆盖超级管理员、指定人员、指定账号、旧授权、明确禁止、只读、授权变更、跨组织拒绝和新旧口令登录。运行 `node --test miniprogram/subpackages/scoring/pages/admin/tests/memberPassphrase.test.js miniprogram/subpackages/scoring/pages/admin/tests/personnelUiContract.test.js` 及网页 `authorization-business-entry.spec.js` 的成员口令用例，验证回读、按钮及二次确认。

## 2026-12-23 评分详情退化为纯文字，评分人列表层次缺失

评分详情拆成独立组件后，布局和状态样式仍依赖外层工作台，组件内没有完整的题卡和标签样式。评分人列表将身份和状态挤在一起，读取失败时还会误显示空名单。

详情组件自行定义双栏人物、模板得分、逐题分数和权重的样式，零分和“不了解”分开显示。评分人列表区分已完成、未生效和未完成，只有可查的记录能进入详情。读取失败可重新加载，失败和加载中都不显示人数。网页同步核对长题目、历史岗位和评分说明。

运行 `node scripts/scoring-result-detail-test.js`、`node scripts/wechat-template-runtime-audit.js`、`node scripts/ui-audit.js --strict`、`node scripts/dialog-scroll-contract-audit.js` 和网页 `admin-results.spec.js`。分包同步后用微信开发者工具实际点击名单、详情、说明与关闭，检查末题完整进入滚动视口。实体手机和 Pad 横竖屏须另行现场验证。

## 2026-12-24 软键盘遮住当前字段，密文与资料保存栏重叠

原逻辑只让外壳随键盘高度变化。正文仍停在原滚动位置，底栏覆盖了聚焦输入框。旧检查没有正确处理结束标签，且无法判断输入框所属的滚动区。成员详情在 390 × 844 的模拟器上注入 328px 键盘高度后可复现。

每个可编辑字段绑定所在正文和焦点事件。按原生正文、键盘上沿和字段矩形计算滚动量，能容纳时把关联按钮一起滚入正文。失焦、切换焦点和离页废弃迟到测量。登录抽屉、人员选择、签名颜色浮层和可编辑确认框也要覆盖。禁止挤压或折叠正文控件、整页上推以及输入内容与操作栏重叠。

运行 `node scripts/dialog-keyboard-audit.js`、`node scripts/dialog-focus-test.js`、`node scripts/viewport-portal-keyboard-test.js`、`node scripts/dialog-scroll-contract-audit.js`、`node scripts/button-alignment-test.js`、`node scripts/ui-control-completeness-test.js` 和 `node scripts/ui-audit.js --strict`。模拟器中正文从 176px 滚到 256px，口令按钮底边 419.61px，资料保存顶边 439.43px。模拟焦点和高度只验证交互及布局，实体手机、Pad 竖横屏须现场验证键盘、滚动末项和底栏点击。

## 2026-12-24 保存资料被误认作保存口令，部分操作失败没有消息

资料与口令独立提交。旧页面未区分两个保存入口，部分权限变化和空消息分支直接返回。部分页面没有消息组件，内嵌工作台又可能重复挂载。口令草稿未提交时阻止保存资料并解释处理方法。校验拒绝、明确失败、结果未确认、写入成功但刷新失败分别提示，禁止暗中重复写入。离页失效和用户取消不能触发确认动作。

业务调用统一使用 `utils/appToast`。每个页面只挂载一个自定义消息组件。禁止微信原生消息和确认框以及失败时切回原生接口。入口、权限、提交、导出、删除、回读和重试分别运行 `node scripts/app-toast-fallback-test.js`、`node scripts/app-feedback-audit.js`、`node scripts/submission-feedback-audit.js`、`node scripts/submission-feedback-test.js`、`node scripts/loading-interface-audit.js` 和 `node --test miniprogram/subpackages/scoring/pages/admin/tests/memberPassphrase.test.js server/test/authorizationScoringRuleMini.test.js`。检查请求次数、回读状态和弹框出现时的目标成员，禁止记录输入内容。

## 2026-12-24 评分结果排序末项滑不到也点不到

横向原生滚动区继承整行宽度，左侧标签又占去 63px。即使滚到底，最右项仍完全处于可见区之外。共享筛选模板现在由独立容器分配标签后的剩余宽度，内部滚动区充满容器，选项不收缩，末项保留边距。直接使用筛选样式的页面也要检查剩余宽度。

运行 `node scripts/list-filter-row-test.js`、`node scripts/ui-audit.js --strict`，检查模板和自定义横向筛选。微信模拟器中末项“按职能组”位于 290–351px，滚动区右边界 354px。实际点击后排序值为 `workGroup_asc`。改动标签、选项或共享滚动样式后应重测长标签、最后一项及选中态，核对三档设备。

## 2026-12-24 评分与人事模板的返回确认绕过自定义消息

只检查常规消息接口会漏掉原生离页提醒。评分和人事模板按实际改动挂载 `draft-leave-guard`，顶栏和系统返回共用项目确认弹框。取消后保留草稿，恢复原值、保存或离页销毁后清除保护。返回时须等拦截容器关闭后再离开，过早调用返回可能仍停留在当前页面。

运行 `node scripts/draft-leave-test.js`、`node scripts/ui-navbar-test.js`、`node scripts/native-navigation-test.js`、`node scripts/hr-template-save-continuation-test.js` 和 `node scripts/app-feedback-audit.js`。微信开发者工具分别修改分数和模板名称，点返回后取消，核对草稿，再确认并检查页面栈。系统侧滑与实体返回键须另做现场验证。

评分成功后立即返回也可能被未卸载的拦截层消费，产生 `navigateBack intercepted`，随后错误进入工作台首页。正常提交应等拦截层的 `afterleave` 再导航。模拟器验证正常提交和超时后回读确认两条路径，均只写一次，页面栈由 2 层变为 1 层，再次打开可读到提交的 3 分。

## 2026-12-24 引用错语言文件导致解冻确认标题和按钮为空

人事模块从自身文案中读取管理工作台才有的“解除账号冻结”。网页评分明细也引用了错误的模板名称键。两处改为读取现有的正确语言条目。口令清除、设备撤销和批量凭据操作遇到无效目标时应明确提示，不能继续提交。

运行 `node scripts/copy-quality-audit-test.js`、`node scripts/copy-quality-audit.js` 和 `node --test miniprogram/subpackages/scoring/pages/admin/tests/memberPassphrase.test.js`。缺失引用或无效语言值单独阻断，不受历史标点和未使用语料统计影响。解冻测试核对标题和按钮，清除口令测试在确认前切换账号并验证没有请求。

## 2026-12-24 数值和状态靠片段拼接，同名模板覆盖现有函数

旧的计数、步骤、评分和导入说明分散在标签与调用处，容易把记录数说成设备数，或者在已经部分导入后仍提示重新导入。迁移时还可能让同名字符串覆盖正在调用的函数。按 `docs/copy/quality-582-scenes.md`、`quality-582-retirement.md` 和 `quality-582-language.md` 逐一检查原路径、同名键及替代位置，保留姓名链接与历史事实。网页和小程序共用完整模板。

运行 `node scripts/copy-quality-audit.js --strict`、`node scripts/locale-template-integrity-test.js`、`node scripts/locale-align-runtime-test.js` 和 `node scripts/wechat-template-runtime-audit.js`。检查 0 分、小数、条件组、空值、姓名中的花括号及状态分支。不得降低模板复杂度限制或按哈希跨模块删除。

## 2026-12-24 申请附件部分添加失败时缺少说明

新增和编辑原来都只在全部失败时提示。现在保留原文件和本次成功项，按文件显示读取、格式或大小错误。运行 `node server/test/auditSubmissionActionPage.test.js`，分别验证两处入口的部分失败、全部失败和重试成功。手机和两种方向的平板仍需实际验证长文件名和多项失败的弹框滚动。

## 2026-12-26 评分范围只按部门和身份匹配，无法区分各职能组的问卷

原规则将评分人绑定到部门和身份，待办、结果、录入各自判断范围，指定岗位或跨组发卷可能出现不同名单。新版保存四项独立条件或指定岗位，按实际工作角色匹配，空组不互认。迁移保留旧字段和历史成绩，旧客户端不得覆盖新版范围。

运行 `node server/test/scoringSnapshotWriteDatabaseIntegration.test.js` 两次应用迁移并比对历史范围，运行 `node server/test/auditTemplateSaveIntegration.test.js` 验证指定、同岗条件、冲突、待办、保存回读和重新评分确认。两项均使用隔离数据库。网页运行 `web/tests/e2e/admin-rule.spec.js`，小程序核对通用人员选择器的选择、取消、清空与编辑回显。

## 2026-12-26 独立管理页指定人员后只显示数量

独立页和嵌入页使用同一份模板，各自注册组件。独立页漏注册名单表和三个规则详情组件，选择后看不到已选岗位。两个入口现已对齐，运行 `node --test miniprogram/subpackages/scoring/pages/admin/tests/ruleParticipantScope.test.js` 比对组件注册，再在微信开发者工具分别打开两个入口核对名单和回显。

旧版通讯录测试库尚无评分条件列。字典引用检查需先检查列是否存在，迁移后的旧规则仅按原外键计数，新条件按实际选择模式读取。运行 `node server/test/contactDirectoryIntegration.test.js` 与 `node server/test/auditTemplateSaveIntegration.test.js` 分别覆盖两种结构。

## 2026-12-26 评分条件与名单挤出编辑区

评分人和被评分人选择“指定”时，所有候选直接加入表单。被评范围没有滚动层，类别列表沿用了取消限高的样式。现将四类候选放入可搜索的多选弹窗，确认才写入，旧值失效时仅可移除。范围和类别使用独立限高列表，标题、筛选及新增操作在滚动区域外。活动、模板和指定人员回显同步限制长列表高度。网页字典选择器末项曾因小数像素舍入显示不全，现为末项保留底部间距。

运行 `node --test miniprogram/subpackages/scoring/pages/admin/tests/ruleListLayout.test.js miniprogram/subpackages/scoring/pages/admin/tests/ruleParticipantScope.test.js`，核对独立滚动、确认、取消、失效项和跨活动草稿。网页运行 `admin-rule.spec.js`、`venue-rules.spec.js`，覆盖 42 个候选、25 个类别、18 个范围及共用选择器。微信开发者工具分别检查独立与嵌入管理端，实际滚到末行并核对操作区边界、外页位置和保存回读。实体手机、Pad 竖屏及横屏需另外现场验证。

## 2026-12-26 对象弹窗按钮重叠、短选项和人员卡相互覆盖

页面复制了多套选择窗口。双列按钮继承了最小宽度与额外内边距，窄屏时越过列间距。短选项和整行卡复用同一个选中类，改一处会连带改变另一种卡片。两类选择窗口现共用人员模板。双列操作使用 `ui-action-pair`，每列扣除间距、最小宽度为零，按钮使用边框盒和自然高度。整行与短项由不同的全局样式负责。

运行 `node scripts/ui-audit.js --strict` 检查选择器注册、共用模板、确认取消事件、样式顺序和按钮组。运行 `node scripts/button-alignment-test.js` 及网页 `native-picker-alignment.spec.js`、`native-scoring-publication-controls.spec.js`、`organization-copy.spec.js`，验证操作区和卡片的实际边界。设备端仍需分别核对手机、Pad 竖屏和横屏。

## 2026-12-26 跨部门同名职能组误选

职能组缺少独立部门筛选。部分审核表单只按名称去重或取第一条匹配，可能提交另一个部门的同名组。现在以组名为标题、单独展示部门标签，按当前范围筛选并以实际 ID 写回。个人的多项条件须在同一岗位内同时满足。选择窗口按已授权候选生成筛选项，切换部门不丢失其他选择。

运行 `node scripts/personnel-picker-test.js`，并运行 `server/test` 下的 `scoringObjectPickerMini`、`auditSubmissionActionPage`、`auditConditionPickerMini`、`authorizationPresentation`、`authorizationMiniPage` 测试和管理端 `ruleParticipantScope.test.js`。检查同名组、新建与编辑、部门切换后的冲突、撤销、清空、失效项、组别重排及提交参数。

## 2026-12-26 部门切换后职能组与选中范围不一致

编辑评分活动的可见范围时，网页只在当前部门的候选中查找已选组。已调往其他部门的组仍计入已选数，却无法逐项移除。两端也曾在标题和标签重复显示部门。现在按完整目录区分同名组，保留原编号和部门标签。范围外只补回已选组，移除后不能再次选入。原测试只覆盖主动切换部门，缺少打开旧活动时归属已变化的场景。用 `node scripts/work-group-scope-test.js` 和网页 `scoring-activity-usability.spec.js` 核对已选数、同名组、移除后候选及保存回读。

部分页面把全部职能组直接交给选择器。变更部门后，旧组仍可选，或所有已选组被清空。评分规则、日程、审核、场地、通讯录、资料适用与授权现按业务区分只读筛选和范围编辑。组筛选默认继承外层部门，冲突项按配置含义保留指定或确认清除。分包候选重新排序后，人员筛选按标识回显，历史同名组不再按去前缀后的标题合并。

运行 `node scripts/work-group-scope-test.js`、`node scripts/field-note-picker-test.js`、`node scripts/personnel-picker-test.js`、`node --test server/test/auditConditionPickerMini.test.js server/test/venueConditionPickerMini.test.js miniprogram/subpackages/scoring/pages/admin/tests/ruleParticipantScope.test.js`。网页运行三档 Chrome 测试，检查单部门、多部门、清空、取消、组失效、同名组和已选项返回。

## 2026-12-26 比例框偏上、跳题遮挡与说明不完整

四处比例输入误用按钮的 inline-flex。评分框右侧状态占用正文宽度，按钮子文字又覆盖禁用颜色。输入值和占位改用同一中心线，状态独立排布，分值与不了解改用通用短选项。跳题原先按固定高度扣除键盘，横屏侧栏也被当成底部遮挡。现以实测矩形计算。资料填写说明原来只显示三行，现由 field-note 提供展开和收起。门户角色支持换行，审核时间、单号和空态使用统一辅助文字色。

运行 `node scripts/ui-audit.js --strict`、`node scripts/scoring-question-scroll-test.js`、`node scripts/scoring-objective-mini-test.js`、`node scripts/field-note-picker-test.js`。在微信开发者工具对比空值、输入值、首题、中间题、末题、展开和收起，再用三档设备确认原生键盘与横竖屏切换。

## 2026-12-26 短屏弹窗与周表遮挡

软键盘升起后，弹窗外沿留白与正文高度同时扣减。网页的已选列表也会挤占短屏弹窗的全部正文。键盘状态改由共享弹窗布局控制，低高度网页选择器在正文内滚动。日程确认底栏使用双列布局。场地审批条件编辑遗漏工作性质，长选项挤压操作按钮，现补齐工作性质并让操作单独排布。组织授权在窄屏按两列换行。网页日程说明复用统一文本框，场地周表共用双向滚动容器，日期和时刻随滚动保持可见。

运行 `node scripts/viewport-portal-keyboard-test.js`、`node scripts/dialog-keyboard-audit.js`、`node scripts/dialog-scroll-contract-audit.js`、`node scripts/button-alignment-test.js`、`node scripts/ui-control-completeness-test.js`，并检查网页 venue-schedule 和选择器的低高度场景。实体手机、Pad 竖屏及横屏未完成现场验证。

## 2026-12-26 选择器刷新后计数与卡片不符

人员和对象列表刷新后，已选数量按草稿键计算，展开区却只显示仍在目录里的卡片。直接确认可能少保存一个人或对象。两个前端均按完整候选目录区分失效与筛选隐藏，保留可用项。失效项不显示原姓名和内部编号，逐项移除或恢复后才可确认。取消不会写回。

运行 `node scripts/personnel-picker-test.js`、`node scripts/field-note-picker-test.js`，网页运行 `venue-approval.spec.js` 和 `scoring-admin-objects.spec.js`。验证加载、刷新、搜索、重开、取消、删除单项、全部失效和恢复。微信开发者工具还要实际点按移除并检查回填。

## 2026-12-26 评分旧范围回显、标题与排序状态

旧的全员范围还可带工作性质限制，编辑器仅按范围类型显示，容易误判实际范围。带限制时两端显示按条件，直接保存保留原数据，主动选择全体才清除限制。小程序范围标题与操作居中，排序按钮原来启用色与禁用色几乎相同，现由题目和模板共用同一套按钮，去掉子控件点击时的父卡片按压效果。

运行 `node --test miniprogram/subpackages/scoring/pages/admin/tests/ruleParticipantScope.test.js server/test/scoringNatureMini.test.js`、`node scripts/ui-audit.js --strict`、`node scripts/button-alignment-test.js`，网页运行 `admin-rule.spec.js`。在微信开发者工具分别点击首尾不可移动方向，检查顺序不变，再下移、上移还原。

## 2026-12-26 选中不了解或打分后题号变了，页面却不动

微信开发者工具中，选择第 3 题的不了解后，草稿保护挂载的原生返回容器使根页面的滚动读数从 776 变成 0。第 4 题分值框位于 654 至 696 像素，键盘从 577 像素开始，点下一题无法看到输入框。取消、正常打分和选项题同样受影响。原来选项题还会把上一题、下一题和数字键盘一起移除。网页手动滚到其他题后选择不了解时，键盘仍可能给原题打分。

- 小程序题目用独立 `#score-scroll`，题卡测量、偏移读取和定位都在同一滚动区域内完成。新触摸取消迟到的定位。返回确认常驻且按草稿状态开启，恢复原值后先收起原生容器。人事模板编辑器也改用自身的滚动区域。
- 上下题与数字面板分开。切换不了解时保持本题，主动取消可恢复原分，直接键入时替换隐藏分值。快捷 0 分照常前进。提交途中不允许覆盖请求里的答案。网页同样将当前题和键盘同步。
- 运行 `node scripts/scoring-answer-input-test.js`、`node scripts/scoring-question-scroll-test.js`、`node scripts/draft-leave-test.js`、`node scripts/scoring-work-context-test.js`、`node --test server/test/scoringDiscreteScoreOptions.test.js server/test/scoringUnknownAnswers.test.js`。人事模板另跑 `node --test miniprogram/subpackages/scoring/pages/admin/tests/hrTemplateEditorDrag.test.js scripts/hr-template-save-continuation-test.js scripts/hr-profile-layout-test.js`。网页检查 `scoring-keyboard.spec.js` 和 `navigation-spacing.spec.js`，前者实际点击并提交，后者使用小程序样式和四档宽度模拟滚动。
- 微信开发者工具用 10 道混合题复测选择、取消、已有其他答案时取消、数字输入、快捷分值、0 分、离散题、收起与展开、返回取消、最后一题和提交后返回。比较题卡和输入框相对可见正文的坐标，不能仅断言题号已变。手机、Pad 竖屏和横屏还须现场验证触摸滚动、原生返回手势与实体键盘。

## 2026-12-26 嵌套列表操作落到其他规则、资料项或导入分组

内层模板、选项、批量操作按钮循环默认也使用 `index`，覆盖了外层序号。第二条“不了解”上限勾选首个模板会改变第一条规则。人事模板和人事导入页有同样的问题。资料项按钮还会被原生默认宽度挤成三行，拖动插入线在横向布局内宽度为零。

- 内层显式指定 `wx:for-index`。测试从实际模板读取事件绑定，使用不同的外层、内层序号，操作后同时验证目标值与其余项。只有一条规则或两层下标都是零的测试不能覆盖此类错误。
- 资料项拖动、上移、下移和编辑分别占一列，选项排序的插入线横跨目标行。2 至 6 个选项无需先展开即可操作。较长列表保留按需展开。
- 人事导入逐行选择复用 `ui-choice-row`，避免选中后文字贴边。全选、取消全选和反选放在同一行，单一操作占满可用宽度。用两个导入分组点击第二组的批量操作，确认名单只包含第二组勾选的来源行。
- 运行 `node --test miniprogram/subpackages/scoring/pages/admin/tests/hrTemplateEditorDrag.test.js scripts/hr-template-save-continuation-test.js scripts/hr-profile-layout-test.js server/test/unknownRatioRuleEditorMini.test.js server/test/hrImportPage.test.js`。微信开发者工具分别点击两条规则中的不同模板，再取消第二条。对第二个资料项的选项执行下移和删除，回读两个资料项。

## 2026-12-26 提交评分时切到后台，返回后无法操作

隐藏页面时清理了定时器，成功回调与待确认结果的查询可能丢失。旧版还会把任何更高版本当作这次提交成功，冲突后自动重载会清掉草稿。网页错误提示位于提交位置上方，可能已经滚出屏幕。

- 只在当前会话恢复尚未处理的结果，禁止重新发起写入。回读时核对活动、评分人、被评对象、记录、版本、模板、逐题分数和“不了解”标记。冲突保留草稿，明确拒绝允许纠正，未知结果仅允许刷新核对。异常必须使用可见的自定义弹框。
- 运行 `node scripts/scoring-answer-input-test.js`、`node scripts/draft-leave-test.js`、`node --test server/test/scoringDiscreteScoreOptions.test.js server/test/scoringUnknownAnswers.test.js`。网页运行 `scoring-reliability.spec.js` 和 `scoring-objects.spec.js`。检查延迟成功、响应丢失、只改变版本、同题 0 分与不了解不同、切换角色、重复点刷新及返回取消。

## 2026-12-26 收起键盘后切题、旧题按键串分及短屏遮挡

- 手动收起和选项题自动隐藏共用一个状态。下次定位数字题会自己展开。桌面端失焦后到达的回车可能提前切题或提交末题，旧的快捷键事件也可能写到新题。分开记录手动收起意图，按当前页、题号、焦点和按键可用状态接收事件。
- 只按屏高限制键盘，漏算顶栏和评分对象的高度。390 × 320 的网页曾只剩 12 像素用于作答。小程序用正文列容纳评分对象，按实际顶栏预留答题区，上下题按钮在按键区内固定。网页短屏可以把键盘放到右侧，调整窗口后保留当前题，用户主动滚动时停止跟随。
- 运行 `node --test scripts/scoring-answer-input-test.js scripts/scoring-question-scroll-test.js scripts/scoring-work-context-test.js scripts/draft-leave-test.js`。Chrome 检查 `navigation-spacing.spec.js`、`scoring-keyboard.spec.js`、`scoring-reliability.spec.js`。微信开发者工具从第 3 题选择、取消“不了解”，切到下一题，再用 0 分、选项、手动收起与展开测试。比较实际滚动位置和分数框边界，并拦截核对提交次数与逐题载荷。

## 2026-12-26 预约条件误清空、同名组摘要与删除确认无法区分

- 单选预约规则用了普通下拉框，网页更换部门时直接清空职能组，可能把范围扩大到整个部门。两端复用通用对象窗口。按组 ID 保留交集，清空不兼容条件会扩大范围时先确认，取消保留原值。多选与单选都保留显式清空和取消路径。
- 评分、日程和通讯录曾在选择窗口外只保留名称。已选摘要按 ID 查原目录，用组名和部门标签表示。删除确认保留部门。不同岗位的条件不能拼成一次匹配。
- 运行 `node scripts/work-group-scope-test.js`、`node scripts/personnel-picker-test.js`，以及 `node --test server/test/scoringObjectPickerMini.test.js server/test/venueConditionPickerMini.test.js miniprogram/subpackages/scoring/pages/admin/tests/ruleParticipantScope.test.js`。网页运行 `venue-rules.spec.js`、`admin-rule.spec.js`、`work-group-summary.spec.js`。覆盖同名组逐个切换、切换部门、取消、空选、失效 ID、保存和重新打开。

## 2026-12-26 搜索组织后旧岗位仍可用、长名称挤出窗口、标题被截断

- 组织列表按搜索结果过滤，岗位仍按上次的组织渲染。两端只有当前选择仍在结果里时才允许操作岗位，刷新也要重新验证。消息、授权、组织和资料的长文本允许换行，保留原生选择和键盘操作。
- 顶栏写死 12 像素估算文本宽度且无返回键时也占满左侧空间。标题改用实际字体排版，先让出左侧空白，再允许窄屏按词换行。右侧微信胶囊、左侧操作和刷新提示都需要留出空间。
- 执行 `node scripts/ui-navbar-test.js`、`node --test miniprogram/subpackages/org/pages/identitySwitch/tests/identitySwitchContract.test.js server/test/authorizationLayoutMini.test.js`。网页运行 `navigation-spacing.spec.js`、`portal.spec.js`、`profile-layout.spec.js` 和 `authorization.spec.js`。用 8 个组织验证无匹配、原组织不可见、切换后清空搜索。微信开发者工具检查“我的审批记录”和“组织与工作角色”的完整标题。

## 2026-12-26 导入读取失败被误报为结果未知

- 人员导入在字段校验前缓存了目录，字段结构不完整会引发异常，读请求错用写入结果提示。现在只接受完整字段，再同时更新选项和目录。读取失败用自定义消息说明，可重新选择文件触发重读，保留已有草稿，不干扰已发出的导入操作。
- 运行 `node server/test/hrImportPage.test.js`，检查缺字段、无效性质、连续失败后恢复、角色切换时忽略迟到结果、执行超时保留原请求和再次核对。

## 2026-12-26 短窗口内正文消失、点不到弹窗末项和场地末行

- 小程序紧凑弹窗中，静态正文不能滚动。带滚动正文的弹窗在网格分配高度后又扣了一次标题和底栏。普通弹窗按实际分段使用共享网格，留白由滚动内容承担。键盘打开和高度不超过 480px 时收紧间距，保留标题、关闭和确认按钮。场地星期栏会盖住最后一小时，宽度至少 520px 的短窗将周次控件放在标题旁。
- 网页短窗口内工具栏占满可用高度。共用弹窗将工具栏随正文滚动。跨越 480px 时保留同一输入节点，切换尺寸后仅调整最上层窗口的滚动，保持焦点、草稿与背景位置。
- 运行 `node scripts/dialog-scroll-contract-audit.js`、`node scripts/dialog-keyboard-audit.js`、`node scripts/viewport-portal-keyboard-test.js`、`node scripts/ui-control-completeness-test.js` 和 `node scripts/button-alignment-test.js`。网页运行 `calendar.spec.js`、`admin-rule.spec.js`、`objective-scoring.spec.js`。实体设备另测输入法展开与收起、长标签、滚到底后的末项矩形和底栏点击。场地管理和场地预约均核对最后一小时与星期栏的位置。

## 2026-12-26 受限状态留下空栏、页面返回时显示了无效操作

- 没有可见导航项、筛选条件或资料状态时仍渲染容器，产生空白玻璃条。组织复制按实际权限展示导航和搜索，本人资料只在有状态时展示对应内容。日程、考核和签署返回页按加载结果和可用操作展示，避免无效按钮或重复说明。签署返回时不自动重试原操作。
- 运行 `node --test server/test/auditSigningReturnOrientation.test.js server/test/calendarNavigationMini.test.js server/test/hrProfileStatusView.test.js server/test/organizationCopyMiniPage.test.js server/test/scoringActivityVisibilityFormMini.test.js`、`node scripts/submission-feedback-audit.js` 和网页 `organization-copy.spec.js`。核对无权限、权限恢复、无数据、请求失败和正常列表。

## 2026-12-26 微信组件收到数字键对象后丢失部门筛选和人员岗位

- 旧测试只传数组。微信组件收到以数字为键的嵌套列表时，职能组的部门筛选、人员候选和只读名单中的岗位可能消失。仅在已知列表字段接受数组或从 0 开始的连续数字键对象。缺号、业务字典和无效的可选岗位列表不能放宽候选范围。
- 运行 `node scripts/personnel-picker-test.js`、`node scripts/work-group-scope-test.js`、`node --test server/test/scoringObjectPickerMini.test.js server/test/calendarRuleInteractionsMini.test.js`。检查同名组、默认部门、一人多岗、取消与确认。自动化注入时仍须先还原原始数据，单独核对组件实际收到的值。

## 2026-12-26 翻题后旧数字和退格改变新题，长按回车可能提交

- 旧检查覆盖快捷分值，漏了共用键盘上的数字、退格和控制按钮。事件到达时读取当前题会改错答案。按键须核对渲染时的题号、当前面板和页面状态。实体键盘失焦后到达的旧确认和长按产生的重复回车都不得翻题或提交。运行 `node scripts/scoring-answer-input-test.js`，验证连续输入 22.5、翻题后回放旧事件、收起和重开，确认旧操作发出 0 次提交。
- 键盘两侧固定宽度不同，提交按钮偏离中心。管理页的 5 个页签又因手机换行样式排成两行，原测试遗漏实际使用的样式类。用 `navigation-spacing.spec.js` 和 `native-scoring-admin-controls.spec.js` 分别核对三列按钮的中心与边界、五项同排等宽。

## 2026-12-26 调序后评分模板重复，重开选择窗口后失效岗位又可选

- 编辑位置只记下标。拖动 B 到 A 前再保存可能得到 B、B、C，删除后又可能加回。草稿跟随原行，取消拖动保持原顺序。切换范围重置编辑位置，确认部门条件后同步外层范围名称。活动、评分人和被评分人均将已选岗位与有效候选分开，失效项须明确移除。
- 运行 `node --test server/test/scoringRuleTemplateOrderMini.test.js server/test/scoringExtensionAdminMini.test.js miniprogram/subpackages/scoring/pages/admin/tests/ruleParticipantScope.test.js`，检验换序和删除后实际发出的保存参数、模拟回读及重新打开选择窗口。

## 2026-12-26 客观录入退出丢稿、表格多列漏检，预览滚不到末行

- 切页签或返回门户会直接卸载录入区。草稿保护启用后根页面又无法滚动。改为确认离开，保留同一个独立滚动区，切换表单时在区内定位。通用 CSV 解析按表头截列，客观录入须保留多出的列，发现非空值就按原行号报错并停止预览。
- 运行 `node scripts/scoring-objective-mini-test.js` 和 `node scripts/draft-leave-test.js`，核对 0 分、恢复原值、取消离开、多余列和 123 行预览分批加载。另在微信内滚到末项，操作底部按钮与系统返回。

## 2026-12-26 未评名单误报完成，关闭评分详情后不能切页

- 评分任务把汇总当作单人名单，读取失败也显示全部完成。对象活动改读完成情况，单人按评分人标识查未评对象，分页短缺和过期响应不得当作完成。运行 `node scripts/scoring-task-pending-mini-test.js`，检查第 51 人、跨部门同名组、换岗和关闭重开。重复的行样式会让手机表头重新出现，固定操作列宽还会挤压内容。手机只保留卡内字段名，平板核对三列对齐。
- 明细读取占用整页操作状态，关闭后未释放。改由弹窗管理读取，记录不符或内容缺失时回到原名单。模板全部选择“不了解”须核对逐题标志和数量，不能把真实 0 分也显示为不计分。运行 `node scripts/scoring-result-detail-test.js`，检查读取中关闭、换页和失败后重开。

## 2026-12-26 网页结果筛选丢失可选部门，跨部门同名组难以区分

- 限定权限下只看筛后结果会丢失其他候选。网页按当前活动和视图的授权结果建立选项，选组时同时带上所属部门，换部门时清除原组。刷新后移除失效项，失权后清空原数据。授权分配下拉框也按部门分组。长选项可换行，展开最后一题时将说明滚入视野。
- 运行网页 `admin-results.spec.js` 和 `authorization.spec.js`。用两个部门的同名组检查实际请求、选项和结果，切换完成情况再撤销权限。小程序运行 `node scripts/work-group-scope-test.js`，再分别操作部门、身份类别和职能组，核对已选值和当前行。

## 2026-12-26 等第筛选缺项，评优重开后遗漏原名单

- 分组公示只读顶层展示方式，筛选后还按可见行重算选项。两端按各组判断，全部为等第时等待分页读完再筛选，保留未评级和其他等第。混合展示时不把缺分计作 0 分。小程序长等第须允许换行并给姓名留出宽度。
- 评优名单只按候选回显，失效项可能被直接丢弃。已存项单独保留，按身份和所属部门筛选，确认时核对当前窗口、公示、条款和名额。缺少选择数据不能当作主动清空，取消后的旧确认不得写入。
- 运行 `node scripts/scoring-objective-mini-test.js`、`node scripts/scoring-home-lifecycle-test.js`、`node server/test/scoringObjectPublicationAdminMini.test.js` 和网页 `scoring-publication.spec.js`。另在小程序普通端和管理端分别检查失效项重开、名额限制、取消和重复确认。

## 2026-12-26 人事详情改写未编辑的时间，旧确认可操作重新打开的成员

- 打开详情就把各类值转成日期，修改备注也可能丢失原时分秒。按类型格式化显示，未改字段保留原值。运行 `node --test scripts/hr-member-detail-view-test.js`，覆盖 4 个时区、跨年、看似日期的文本和原始秒数。目录搜索与筛选等高，长部门名换行后仍要能清除。
- 原测试只模拟同步收键盘和单次确认。初设、重置、停用口令须先结束输入，确认期间冻结已核对的值。离页或重开同一成员后旧确认失效，超时只核对原操作。运行 `node --test miniprogram/subpackages/scoring/pages/admin/tests/memberPassphrase.test.js` 和 `node scripts/dialog-focus-test.js`，核对迟到输入、取消和重复确认的请求次数。

## 2026-12-26 人事模板松手后落错行，导入复核混用不同列的决定

- 拖动末次移动可能在 33 毫秒内被略过，滚动后旧位置也会失效。松手重测本组，按单行虚影高度限制位置，取消或换表后忽略旧测量。编辑框为换行保留高度，保存忽略空行。删除和放弃确认核对当前草稿及目标。运行 `node --test miniprogram/subpackages/scoring/pages/admin/tests/hrTemplateEditorDrag.test.js` 和 `node scripts/hr-template-save-continuation-test.js`。
- 逐行编辑直接比较原表和整理后的身份信息，可能清除未修改的任职标识和版本。批量编辑共用草稿又可能把另一列的部门用于选组。按相同规则比较，分列保留草稿，只提交当前列。运行 `node --test server/test/hrImportPage.test.js server/test/hrImportReview.test.js`，检查清空再填、跨页选择、3 种列表中的逐行操作和已处理数量。

## 2026-12-26 审核列表只见首页，审批后旧详情仍可操作

- 我的提交和审批历史只读前 50、100 条，读取异常还可能显示没有待办。滚到底按原分页位置续读，按申请编号去重。续页失败保留已有行，失权清空。无未读记录不显示全部已读。零步骤不再把防止除零的 1 显示为实际进度。
- 准备审批材料后须复核页面和工作角色，审批成功后等待原详情读回。读取失败只重读，不能重发审批。运行 `node --test server/test/auditListLoading.test.js server/test/auditListRecoveryMini.test.js server/test/auditSubmissionActionPage.test.js`，检查重试、离页、换岗和连续点击。

## 2026-12-26 签名取消后空预览，旧确认和迟到文件影响新页面

- 读取失败曾显示空签名库，取消重写会丢原图。未登录不得读取签名或选文件。取消保留已确认内容，失效草稿只提供返回。保存、默认和删除不能并发，删除确认只对当前页面有效一次。返回前台只处理原请求结果。
- 验签切换匹配记录仍需同一份文件。文件内容只放本页内存，切换查询后忽略迟到的读取，失权时清除旧结果。运行 `node --test server/test/auditSignaturePagesMini.test.js server/test/auditBlankSignature.test.js server/test/auditSigningReturnOrientation.test.js server/test/auditVerificationResultFrontend.test.js`，核对取消、重写、切后台、文件读取异常和换岗。

## 2026-12-26 场地时间键盘禁用有效分钟，切周后旧时段仍可预约

- 输入第一位就按完整分钟判断，10 点 29 分时可能无法输入 10 点 45 分。同小时结束时间须按完整分钟判断，仍检查开放时段和占用。矮屏核对时间键盘确认区可点击。
- 新周读取中或失败时旧单元仍可点，普通端还按屏幕纵坐标猜时间。切周立即清除旧列，仅接受当前周有明确日期和时刻的单元。运行 `node --test server/test/venueBookingTimeKeyboardMini.test.js server/test/venueTimetableMini.test.js`，覆盖退格、切换时分、表头留白、请求乱序和重试。

## 2026-12-26 场地编辑覆盖未读字段，借用和审批列表沿用过期数据

- 场地整表保存可能把未读字段写空，3 个开关并发写入会覆盖前一次设置。字段不全禁止保存，开关逐次按已确认值写入。运行 `node scripts/venue-manage-regression.js`，检查双击、权限变化、回读失败和关闭后重开。
- 借用列表合并日期范围内记录和范围外待审批时，任一请求失败都不能继续操作旧卡片。指定状态只显示与标签相符的记录。待审批与历史刷新被拒须清除旧内容，迟到的人员列表不能重开弹窗。长申请标题随正文滚动。运行 `node server/test/venueManageBookingsMini.test.js`、`node scripts/venue-pending-panel-test.js` 和 `native-pending-toolbar.spec.js`，核对两个审批入口、断网重读、长意见和底栏。

## 2026-12-26 授权范围切换后扩大，预览失败仍可提交上一版本

- 新增岗位条件时仍保留整组织范围，按并集计算会扩大授权。明确添加条件才移除整组织范围。切换为与本人相同时按组暂存手选值，不随预览发送。恢复遇到部门冲突须确认。运行 `node server/test/authorizationMiniPage.test.js` 和网页 `authorization.spec.js`，验证两组同名组、删除前组、取消及未选部门不匹配。
- 恢复版本失败未清除上次提交参数，批量撤销只返回部分预览也可继续。切换版本即撤销旧确认，逐项对照分配人、对象、字段、时间和岗位。运行 `node scripts/authorization-changes-mini-test.js`，覆盖编码参数、2 项只返回 1 项、重复提交、权限变化和结果未确认。

## 2026-12-26 权限和分享目录串用搜索条件，读取失败误报为空

- 权限页签共用搜索词，刷新时未重算筛选人数，离开查询页签后旧岗位目录仍会弹出。各页签独立保留筛选，收起高级筛选仍能清除条件，换岗或撤权清理旧数据。运行 `node --test server/test/adminPermissionDirectoryMini.test.js server/test/authorizationMiniPage.test.js`，检查读取期间搜索、保存后刷新及失效岗位。
- 分享成功后沿用来源关键词会隐藏分享记录。重复点击当前页签保留勾选，切换目录时清理不适用的条件。只读岗位性质不保留空操作行。组织搜索保留输入中的空格，目录及身份卡区分读取失败、确无数据和未获授权。运行 `node scripts/assignment-nature-entry-test.js` 和 `node --test server/test/organizationCopyMiniPage.test.js server/test/identityCardPage.test.js miniprogram/subpackages/org/pages/identitySwitch/tests/identitySwitchContract.test.js`。

## 2026-12-26 日程规则操作名称与实际对象不符，详情滚动检查遗漏

- 日程规则卡误用“编辑日程”，改为“修改”。网页运行 `calendar.spec.js`、`work-group-summary.spec.js` 和 `card-secondary-actions.spec.js`，在规则卡内定位操作，检查只读、修改和复制权限。日程和评分详情的滚动正文同时保留共享滚动样式和自然高度，检查长说明最后一行与底栏位置。
- 人事模板的重复选项提示依赖组件内的标签选择器，改用专用类。场地列表与规则窗口的两个重试按钮补齐按压时长。用 `node scripts/miniprogram-compat-audit.js` 和 `node scripts/ui-audit.js --strict`，核对提示与操作文字换行、移除重复项只作用于当前字段、重试按钮单独反馈。
- 运行 `node scripts/dialog-scroll-contract-audit.js`、`node scripts/dialog-keyboard-audit.js`、`node scripts/ui-control-completeness-test.js` 和 `node scripts/button-alignment-test.js`。以上各条的模拟请求只核对前端参数和回读处理，浏览器中的小程序样式检查只反映布局。真实持久化和微信原生操作须单独验证。实体手机、Pad 竖屏及横屏未完成现场验证。

## 2026-12-26 页面依赖和变量变化导致旧测试误报

- 人事与评分的 6 个用例中，5 个因模拟环境遗漏 `dialogFocus` 无法加载，1 个时间检查仍匹配已改名的详情变量。补齐依赖，保留逐记录核对时间与复核状态的要求。运行 `node --test miniprogram/subpackages/scoring/pages/admin/tests/authCredentialExport.test.js miniprogram/subpackages/scoring/pages/admin/tests/personnelUiContract.test.js` 和 `node scripts/submission-feedback-test.js`，另查权限读取与保存超时分别提示、评分明细只报错一次、重开后时间标记跟随当前记录。
- 场地两份测试直接打开子编辑器，漏设父窗口可见，保存后不会回读。运行 `node --test server/test/venueActivityParticipantsMini.test.js server/test/venueConditionPickerMini.test.js`，按实际打开顺序检查活动保存后只读回一次、同名职能组保存后可重开。

## 2026-12-26 对象活动的未评任务导出只有表头

- 任务查询和导出把岗位当作活动对象，全部对象、指定对象和对象分组都匹配不到。两处现在共享评分人、目标和已提交记录的计算，只有未完成岗位进入报告。对象任务按组织、活动、评分岗位和对象识别，规则变更后保留原提交，停用规则和失效来源不再产生待评。
- 任务选择器曾把活动编号当成岗位编号。选择器、任务列表和完成度按实际岗位、性质和活动可见性检查。查看任务、导出成绩都不能替代任务导出授权，发送前再次核对获准岗位，防止授权在生成文件期间过期。工作簿的 50,000 行上限包含表头。
- 运行 `node server/test/scoringObjectTaskExport.test.js`，检查授权、对象分组、历史提交、101 个岗位分页、超量明细、人员活动与实际 XLSX 回读。在隔离数据库运行 `node server/test/auditTemplateSaveIntegration.test.js`，通过 `server/test/helpers/scoringObjectSubmissionCases.js` 核对实际提交前后、单岗授权、跨组织拒绝、撤权与成绩不变。

## 2026-12-26 评分结果的部门目录缺失和同名组误筛

- 只依赖独立字典时，已有结果的岗位也可能没有筛选入口。优先用可见目录，缺失时仅从当前活动和视图的已授权结果按同一岗位补出部门与职能组，不把两列拼成不存在的组合。切部门清空旧组，切活动和岗位后旧响应不能覆盖新列表。
- 运行 `node scripts/work-group-scope-test.js`，并在微信开发者工具分别用完整目录和空目录打开评分结果。选中两个不同部门的同名组、换部门、横滚到末项，检查可见区域、选中样式与发出的条件。

## 2026-12-26 评优名单切后台后丢失草稿

- 选择器关闭时临时选择随组件销毁，同一用户返回也得重选。仅限原账号、岗位、活动、公示、名单条件且重新取得指定权限后恢复选择。提交中离开时先回读，区分已保存和结果待确认，保留后来修改的名单，禁止自动重发。
- 运行 `node scripts/scoring-home-lifecycle-test.js` 和 `node scripts/scoring-home-return-refresh-test.js`。覆盖人员、对象、清空选择、延迟返回、撤权与换岗。

## 2026-12-26 场地日期跨日偏移、日末漏项和状态混算

- 管理列表把系统时区的文本当成数据库时间，日程还把结束日 23:59 用作不包含的上界。两条路径按配置的时差换算，整日以次日零点为排他上界。按时刻判断相交，跨日占用分段展示，保留明确的分钟或秒边界。别的组织只能看授权范围内的信息。
- 网页合并待审和日期范围内的记录后还要按显示状态筛选。读取被明确拒绝时清理列表和选中项。运行 `node --test server/test/venueBookingRange.test.js`、`node scripts/time-system-audit.js --strict` 及网页 `venue-admin-tabs.spec.js`。隔离库运行 `node server/test/venueConfigurationAuthorizationIntegration.test.js`，覆盖跨年两秒、整点、最后一分钟、31 日和 32 日。

## 2026-12-26 小程序分包重复打入大块布局

- 共享组件的模板和样式被复制到多个分包，导致分包超过项目限制。仅对没有相对依赖的指定布局共用主包模板与样式，保留分包组件注册和脚本。修改源文件后重新生成，禁止直接修改副本。
- 运行 `node scripts/miniprogram-package-resources.js --write`、同名只读校验、`node --test server/test/miniprogramPackageResources.test.js`、`node scripts/miniprogram-compat-audit.js`，检查引用、包体大小并冷启动主包和所有分包入口。

## 2026-12-26 客观题给出可选分值却只渲染输入框

- 微信开发者工具中原数据为数值数组，题上显示可选分为 0、5，视图根据嵌套数组长度判断时却显示输入框。视图使用预先计算的题型标志和独立的分值字符串列表，内外层循环分别命名。选中值按字符串比较，零分和空白分开。
- 运行 `node scripts/scoring-objective-mini-test.js`。微信内用 14 道双选项题核对 28 个分值按钮和 0 个自由输入框，点首题 0 分，滚到最后一题及保存，再验证预览由 60 行追加至 120 行和 123 行且末行完整可见。人员录入与已选录入人保留同岗的结构化标签，旧数据只有名称时不拆字猜测。

## 2026-12-26 混合模板录入候选返回多余字段，身份条件漏掉可录入任务

- 派生规则把岗位原始行直接放入候选。按原始岗位判断范围，输出时仅保留录入、分值和显示所需的字段，成功响应统一使用评分隐私处理。只有可管理条目的人员目录显示对应岗位的结构化资料。组织、任务、登录角色、未授权和旧客户端分别验证。
- 评分规则使用 `identityId`，活动可见性使用 `identityCategoryId`。漏传后者时，合法岗位无法录入，已经保存的分数也会在重算中被漏掉。两个字段现取同一个有效岗位的身份。核对身份、岗位性质、部门、职能组时不合并同一人的不同岗位。所有活动后续计算及公示重建使用相同判断，有效公示缓存继续返回原值，本次不主动重算历史。
- 运行 `node server/test/objectiveScorePrivacy.test.js`、`node server/test/scoringResponsePrivacy.test.js` 和 `node server/test/scoringResultCompleteness.test.js`，验证隐私、切岗、零分、缺分、加权、公示命中和重建。在隔离库运行 `node server/test/authorizationIntegration.test.js`，验证试导入、确认后读回、越权拒绝和混合规则缺主观分时无总分。

## 2026-12-26 同秒审核记录分页漏项，签名操作时身份已经变化

- 同秒记录只按时间排序，前后两页可能重复一条并漏掉另一条。“我的申请”和审批历史在时间后追加唯一编号排序。运行 `node --test server/test/auditListRecoveryMini.test.js`，核对跨 50 与 100 行边界。两次请求间增删记录时仍需要重新读取列表。
- 签名页显示后会话可能已经变化。进入签名板、保存、设默认或删除前重新检查，在当前窗口说明，身份变化仅重新读取，不重放旧操作。运行 `node --test server/test/auditSignaturePagesMini.test.js`。未登录、已过期、已换岗、离页和旧确认分开验证。

## 2026-12-26 小程序排期详情按设备时区重复换算

- 周表返回的旧版日期加时分已按系统时区展示。管理和普通端共用排期字段转换，仅解释旧格式；保留列表的绝对时间以及单项待核对标志，按原有授权控制详情内容。
- 运行 `node --test server/test/venueActivityTime.test.js`，分别用不同时区进程核对跨年午夜、UTC 列表和两处打开入口。周表短屏布局用 `web/tests/e2e/native-pending-toolbar.spec.js`，模拟页面设置设备视口再测末格、日期与小时，避免手机按 980 像素缩放。

## 2026-12-26 授权集成用例用微信提示代替实际应用弹窗

- 评优提交已使用项目自定义消息，测试页面仍只提供原生提示。使用实际消息模块在本地承接弹窗，缺少名额时不能发送保存，改正后只保存和回读各一次。隔离库运行 `node server/test/auditTemplateSaveIntegration.test.js`，核对自定义消息、回读名单和关闭状态。

## 2026-12-26 口令和资料同时保存，窄屏键盘弹起后口令框被底栏遮住

- 口令和资料两个保存入口在等待收键盘时共用窗口状态，互斥到提示或确认关闭。拒绝底层迟到的输入，旧窗口回调不能解除当前窗口的保护。标题在窄屏输入时仅收起重复姓名，正文及确认保留完整姓名，关闭按钮不得收缩。
- 运行 `node scripts/hr-member-passphrase-overlay-test.js`、`node scripts/hr-profile-layout-test.js`、`node scripts/dialog-keyboard-audit.js` 和 `node scripts/button-alignment-test.js`。320 × 568 模拟高度 326 的键盘，检查输入框与底栏矩形无交叠，另测两按钮交替点、错误原因可见、关闭提示后改正和取消确认。实体设备仍需现场验证。

## 2026-12-26 人事模板误删大小写不同的选项和键盘定位过早

- 去重按去除首尾空白后的原值比较，与历史填写和保存保持一致，不能把 B1 和 b1 合并。多行输入高度变化时只定位当前焦点，拖动离开边缘时不再执行上次的滚动。
- 运行 `node scripts/hr-template-save-continuation-test.js`、`node --test miniprogram/subpackages/scoring/pages/admin/tests/hrTemplateEditorDrag.test.js server/test/hrProfileTemplateSaveRoundTrip.test.js` 和 `node scripts/dialog-focus-test.js`，核对保存回读和继续输入后的首末字段。

## 2026-12-26 权限核对沿用旧岗位或已失效的确认，长名单同时传了两份

权限编辑在发出保存前只判断是否忙碌以及是否存在核对请求，没有对照打开编辑页时的工作角色。原有测试覆盖了隐藏页面后的过期响应，没有覆盖核对完毕到实际确认之间换岗、重新读取分配资格、版本不符、影响人数与行数不符、成功返回前再次点击。核对、翻页和确认都复查进入编辑页时的角色。重读资格或成功保存立即作废原确认，未确认写入结果时提示先核对，不能重复提交旧请求。核对时收起键盘并忽略迟到的输入，分配资格未选时使用现有自定义提示。

核对曾把原始结果和逐人对照值一并传入界面。按 501 个模拟岗位和目录中 64 项既有权限组合，调用实际影响分析函数后，核对期间最大一次 setData 从 1,829,762 字节降至 66,368 字节。只对当前页的 20 个岗位生成对照，26 页完整保留了 501 个岗位，模拟保存中也是 501 个岗位。运行 `node server/test/authorizationMiniPage.test.js` 复查这 9 个新增场景，另在微信手机、Pad 竖屏和横屏核对末行、真实键盘和确认按钮。

- 翻页、核对、修改和保存遇到换岗或失效预览时，均调用项目自定义弹框说明原因。只在当前可交互的页面提示，离页、处理中和加载中的旧事件不能造成第二次操作。运行 `node scripts/submission-feedback-audit.js` 及 `node --test server/test/authorizationMiniPage.test.js`，检查每个入口仅提示一次，且不提交旧预览。

## 2026-12-26 日程和通讯录无法移除失效条件，清空后范围可能放宽

- 旧值在字典中消失或职能组所属部门改变时，编辑区不能只显示摘要。按原有标识保留可移除的选项，不得重新加入。手动清空会扩大范围时显示前后条件，联动冲突分别列出每个组和所属部门，取消时保留原值。确认返回后仍须检查是否为原条件。
- 两端共用 `shared/contactDirectoryView.js`。运行 `node scripts/work-group-scope-test.js`、`node scripts/calendar-participant-source-editor-test.js`、`node --test server/test/calendarRuleInteractionsMini.test.js` 及网页 `work-group-summary.spec.js`、`contact-directory.spec.js`、`calendar.spec.js`，覆盖同名组、失效项、最后一个选择、取消和保存回读。

## 2026-12-26 列表和日程在开始或结束前一秒显示了不同状态

- 网页的无时区 SQL 时间曾按浏览器时区解释。日程详情仅有分钟精度，开始和结束可能比实际提前。列表按统一的绝对时间解析。服务端只在授权详情增加精确起止时刻，两端优先使用。原分钟字段保留，跨组织仅可看占用时不返回精确字段。
- 运行 `node --test server/test/venueActivityTime.test.js`，在隔离库运行 `node server/test/venueConfigurationAuthorizationIntegration.test.js`，网页复查 `venue-schedule.spec.js`、`venue-detail.spec.js` 和 `venue-admin-tabs.spec.js`。用跨年 2 秒的借用对比开始前、开始、零点、结束前与结束时刻，核对新旧响应及撤销后排期。

## 2026-12-26 评分结果筛选与导出不一致

- 切到规则页更新目录再返回时，结果页曾显示“全部”，实际请求仍沿用旧部门、身份和职能组。复用结果前要核对活动、授权、当前目录和组所属部门，合法条件保留，失效条件清除。运行 `node scripts/work-group-scope-test.js`，检查切换页签、同名组、查询和导出的实际请求。
- 仅有结果授权时，导出曾按可查看的评分任务算权重，页面有分数，表格却没有。总览与页面都按当前规则计算权重，记录、输出对象和完成任务仍分别按权限筛选。隔离库运行 `server/test/auditTemplateSaveIntegration.test.js` 中的 `scoringResultAuthorizationCases`，读回 Excel 核对分数和不可见行。不能只看导出成功提示。

## 2026-12-26 大字号分值遮挡与多岗重复

- 窄屏双模板汇总曾挤窄名称，放大字号后当前编辑标记、提示和键盘末键相互遮挡。分值和提示预留标记宽度，模板比例单独换行。运行 `node scripts/scoring-question-scroll-test.js` 和 `node scripts/scoring-answer-input-test.js`。检查 320 像素宽、短横屏、放大字号、快捷输入、选择和取消不了解、分值按键与最后一题。实际评分和导航栏数值居中，提示与标记不得相压。
- 同文案的部门和职能组曾被合并，任务卡、审批人、评优和任职详情又曾将同一岗位重复显示。按维度显示，摘要只补充额外角色。历史岗位缺失时不展示现任岗位。运行 `scripts/personnel-picker-test.js`、`scripts/scoring-task-pending-mini-test.js`、`scripts/scoring-home-lifecycle-test.js`、`server/test/venueFirstApproverRows.test.js`，以及网页 `scoring-directory.spec.js`、`scoring-publication-admin-objects.spec.js`、`venue-rules.spec.js`。用同名多岗、额外角色、无岗位、长姓名、历史数据和最后一行验证。

## 2026-12-26 组织切换和任职编辑的可用操作

- 岗位失效后重新加载会覆盖切换失败提示，目录刷新失败又可能保留失效操作。只提示一次，先移除已明确拒绝的组织或岗位，切换会话时清掉旧组织。运行 `miniprogram/subpackages/org/pages/identitySwitch/tests/identitySwitchContract.test.js`。
- 旧权限和统一授权两个成员详情接口都曾漏掉身份适用的工作性质。查询多个组织时，还曾把其他岗位可用的操作显示在当前岗位下。保留按组织读取的身份性质编号，编辑、删除和新增必须同时满足当前角色及行、字段权限。按成员和岗位编号合并重复摘要，保留未匹配记录。学号搜索仅限人事成员管理已授权行。
- 运行 `server/test/hrAssignmentActionScope.test.js`、`server/test/hrAssignmentNatureDirectory.test.js`、小程序 `personnelViewModel.test.js` 和网页 `authorization-business-entry.spec.js`。隔离库运行 `authorizationIntegration.test.js`，覆盖字典改名、仅职能组可写、保存回读、撤权和跨组织拒绝。测试中不得给删除能力设置字段限制。

## 2026-12-26 选人和选组确认后遗留旧条件

- 审核下一步指定人员曾丢失身份筛选，空岗位范围回退到人员编号，失效岗位无法确认移除。明确的空授权应为空，仅兼容有明确岗位编号的旧记录。清空指定部门时清除旧组，提交仅发送当前有效维度，保留工作性质限制。运行 `server/test/auditListRecoveryMini.test.js`、`server/test/auditConditionPickerMini.test.js`、网页 `admin-audit.spec.js` 与 `audit.spec.js`，核对目录加载时离页、重选、移除按钮可点、跨部门重新指定和保存参数。
- 联系人切换岗位时，旧部门和组筛选可能挡住目标。只移除冲突的筛选类别，保留其他条件，失败后可再试。运行 `server/test/contactDirectoryComponent.test.js`、网页 `contact-directory.spec.js` 与 `calendar.spec.js`，核对同名组、长角色及滚到底后能看到末项。
- 场地指定审批人曾只显示摘要，长名挤出可用区域。两端均复用岗位标签，取消不写，确认后保存岗位编号。运行 `server/test/venueConditionPickerMini.test.js`，隔离库运行 `server/test/venueRuleEditorIntegration.test.js`。测试必须从读取场地、打开规则窗口开始，新增后核对该场地的重新读取请求与新增编号。

## 2026-12-26 同名评分对象、空交集和筛选回传

- 活动引用不同部门的同名职能组时只有组名，规则与公示也无法区分来源。使用当次获准的目录按来源编号关联，部门标签与原对象分组各自筛选。公示目录只有岗位时，所有对应岗位指向同一有效部门才显示标签。缺少、冲突、失效的来源不推断，不修改保存时的对象编号和分组。公示与规则两端复用 `shared/scoringObjectChoices.js`。检查 `scripts/work-group-scope-test.js`、`server/test/scoringActivityLocationSetupMini.test.js`、`ruleParticipantScope.test.js`、网页 `scoring-admin-objects.spec.js` 与 `scoring-publication-admin-objects.spec.js`。
- 微信转交嵌套数组时偶尔使用连续数字键，直接调用数组方法会报错，或把指定部门当成了全部。统一用 `pickerList` 解析连续下标，不把任意业务字典当数组。查看候选和确认时均检查权限及目录状态。检查 `scripts/list-filter-row-test.js` 和 `scripts/work-group-scope-test.js`，在开发者工具内滑到末部门，确认同名组、两个筛选交集为空与清空重开。
- 评分输入框只有右边预留编辑标记宽度，窄屏大字号提示换行后向左偏。左右保留相同空间，允许提示分行。运行 `scripts/scoring-question-scroll-test.js`，逐行量提示中心，选中和取消不了解后再切题、输入分值、返回修改并提交。
- 网页筛选隐藏已选项后不能取消，移除后键盘焦点又会跳出弹窗。允许在选中区移除可更改项，禁用、保存中和禁止移除项不响应。按键移除后保持窗口内的焦点。运行 `scripts/personnel-picker-test.js`、`server/test/scoringObjectPickerMini.test.js` 和网页 `admin-rule.spec.js`，检查短屏长名、失效项、空格键、回车键和取消重开。

## 2026-12-26 人事调岗后筛选项消失、只读组被连带清空与同名组确认歧义

- 当最后一个岗位离开原部门或原职能组，成员目录刷新曾保留已不在候选中的条件，筛选标签全部消失但列表仍为空。普通目录与受限目录现在用本次返回的可见岗位重查旧部门和组别，保留有效交集和其他筛选条件。
- 网页任职编辑曾通过切换部门间接清空只读职能组，提交时又被字段权限拒绝。已有组且无权修改组时不可换部门，原本无组且允许修改部门时仍可操作。只读岗位和其他组织目录保持原有权限。
- 资料适用、授权、评分活动和预约规则的清除确认过去只写组名。两端现将每个冲突组与其所属部门分行显示，保留项不出现在清除提示里。取消不改草稿，确认仅移除冲突项。
- 运行 `node scripts/work-group-scope-test.js`、管理端 `hrDirectoryFilter.test.js`、`memberAssignmentAccess.test.js`、`server/test/venueConditionPickerMini.test.js`，网页检查 `authorization-business-entry.spec.js`、`authorization.spec.js`、`scoring-activity-usability.spec.js`、`venue-rules.spec.js`。核对同名组、取消重开、无组与只读组、调岗后刷新。手机及 Pad 竖屏、横屏未完成现场验证。

- 组织间复制接收配置时，原先的两端选择框只显示拼接名称，切换目标部门仍能选中其他部门的同名职能组。目标组织的候选现在保留旧名称，并从同一份授权目录补出组名、部门编号和部门名。两端按本条规则明确指定的部门编号筛选，单部门打开即选中，多部门保留并集。同批新建组跟随本批目标部门。更改部门导致组失效时须重新选择，不能把空组当成范围不限直接提交。旧服务端缺少部门编号时保留原名称和所选编号，不猜所属部门。运行 `node --test server/test/organizationCopyWorkGroups.test.js server/test/organizationCopyMiniPage.test.js` 和网页 `organization-copy.spec.js` 中的同名组与旧版候选两例，核对取消、清空、重开、部门标签和实际请求。来源记录没有提供组与部门对应关系时仍按原内容显示，不能据此推断已核实来源部门。
- 组织复制曾同时挂载岗位和字典选择器。每次只挂载当前窗口，显隐和背景锁定共用 `picker`，不要向另一个窗口传入不匹配的候选。运行 `node scripts/ui-audit.js --strict`、`node scripts/dialog-scroll-contract-audit.js`。

## 2026-12-26 审批范围、目录重试与同名人员

- 审核及场地流程重新确认原有部门时，曾把目录里已不存在的职能组悄悄删除。仅剔除已知冲突，失效项保留到主动处理。场地规则失效审批岗位也保留原编号，待完整目录返回再提示重新选择。目录失败或仍在加载时不得误报失效。场地只读状态不显示可操作入口，重试成功后恢复名称。运行 `server/test/auditConditionPickerMini.test.js`、网页 `admin-audit.spec.js`、`venue-rules.spec.js`，核对未更改就确认、明确移除、目录重试、无组部门和单一部门清空仍不能越界。
- 日程及通讯录切换到同部门或同组时可能覆盖手选条件，取消相对条件也可能扩大范围。变更前显示受影响项，取消保留原值。通讯录窄屏预留完整标签列。日程折叠区只有同名成员、无岗位区分时，使用已授权的现有岗位标签，不补查个人信息。运行 `scripts/work-group-scope-test.js`、网页 `work-group-summary.spec.js`、`contact-directory.spec.js` 和 `venue-participants-layout.spec.js`。

## 2026-12-26 文件选择和读取跨越编辑窗口

- 选章、选择验签文件和申请附件的选择或读取结果可能回到已关闭的窗口、下一份草稿或其他组织。核对组织、工作角色和当前编辑批次，卸载和取消时作废，原生选择器暂时隐藏页面时保留当前操作。读取完成前禁止抢先提交。附件正文留在页面私有内存，不随视图更新发送；移除、取消和卸载后释放。
- 运行 `node --test server/test/auditAdminMaterialMini.test.js server/test/auditAttachmentSelectionMini.test.js server/test/auditSubmissionActionPage.test.js`。检查选择和读取分别延迟、读失败重试、关闭再开、真实前端参数、保留旧附件、上传字节及保存后刷新。

## 2026-12-26 横滑末项过宽和公示页启动失败

- 320 像素宽的网页中，末项宽 348.5 像素，只有 187 像素可见。小程序的长组名也可能出现右端可点、开头已经离开视口的情况。网页通讯录的选项宽度以本行的剩余空间为限。小程序共享横滑轨道按内容定宽，只有单个选项和内部标签换行。公示的 5 行继续保留等级数量和再次点击取消。运行 `scripts/list-filter-row-test.js`、`scripts/scoring-home-lifecycle-test.js` 与网页 `contact-directory.spec.js`，检查滑到最右端后同一选项左右两边、部门标签与点击范围。实体手机与 Pad 仍需现场核对。
- 提取共用公示筛选时误删了页面的对象目录、弹窗状态及目标类型声明，构建仍能通过，打开公示页时才报错。恢复本页状态，仅抽取无副作用的筛选函数。运行 `server/test/scoringObjectChoices.test.js` 和网页 `scoring-publication-admin-objects.spec.js`，在三档宽度分别打开已有公示、指定一个评优对象、取消再选，核对传出的活动对象编号。

## 2026-12-26 切题、切人和关闭弹窗后仍收到旧输入

- 桌面端实体键盘的输入事件只核对题号，同题选择“不了解”、离开又返回后，旧输入仍能把它改成分数，失焦也可能中断新题。每次切题、切换状态和重开输入框时更换原生节点，同时核对题号和输入批次。同一题连续键入保持焦点。运行 `node scripts/scoring-answer-input-test.js`，验证连续输入、回切、旧焦点、收起再开以及提交的答案。在微信开发者工具中再用原生输入、快捷分、选项题、上题和下题复测。
- 人事详情只有一个岗位操作按钮时，底部多余留白挤走了短屏末项。确认、报错与保存时仅禁用原生口令框，背景仍有掩码，取消或换人后迟到事件还能改写新草稿。按实际按钮安排底部空间，叠窗与提交中用等尺寸占位替换原生框，每次复用检查输入批次。运行 `node scripts/hr-profile-layout-test.js` 及 `node --test scripts/hr-member-passphrase-overlay-test.js miniprogram/subpackages/scoring/pages/admin/tests/memberPassphrase.test.js`，确认取消无请求、换人为空、成功回读、错误重试及口令不进入日志。

## 2026-12-26 筛选后的阅读位置、长选项和公示权限

- 人员、对象候选滚到底后切换部门、职能组或连续搜索，内层仍可能从上一批的末项开始。共用模板在新筛选时交替定位到候选容器与首项，勾选、移除、选中区展开和无关更新保留阅读位置。运行 `node scripts/personnel-picker-test.js`、`node --test server/test/scoringObjectPickerMini.test.js`。在微信开发者工具中验证滚到末项、选中、筛选、回到底部、连续搜索和确认原选项。只改动态节点名称可能在相同结果下失效。
- 网页短屏下长标题和已选卡片互相挤压。标题限定高度并可滚动，超高卡由正文滚动承接。运行网页 `admin-rule.spec.js`，切换横竖屏时先核对可见层已适配新高度和焦点仍在末项，再分别点击或检测上下两端，核对取消、确认与返回焦点。
- 公示返回时过早用第一批名单清除了末批才出现的筛选，权限失效还可能残留筛选或旧名单。仅在同一活动、同一展示对象且仍有权限时保留条件，用完整名单核对。换活动或权限失效清除列表、选项和页码，名单缩短后以实际可见页为准。运行 `node scripts/scoring-home-lifecycle-test.js`、`node scripts/scoring-home-return-refresh-test.js`，核对续批中断、权限丢失、同名组和人数恢复。
- 授权编辑的第二条岗位条件曾显示已选 2 个职能组，但没有任何已选卡片可取消。网页过滤了已调到其他部门的组，两端又只遍历当前目录，漏掉不再可见的原部门和组。当前目录可见的旧组保留名称和部门标签，不可见项只显示已有失效提示，移除后不能直接重选。取消最后一组会使职能组不受限制时先说明并确认，取消不更新草稿，换岗、停用或离开页面后旧确认不写回。运行 `node --test server/test/authorizationMiniPage.test.js` 和网页 `authorization.spec.js`、`hr-profile-applicability.spec.js`，检查多组同名、部门缩小、取消重开、删除前组后保存末组、失效项移除与只读状态。

## 2026-12-26 目录刷新与取消后的旧选择

- 新建与编辑审批时，必选项曾提示“全部”，刷新后旧下标会指向新身份，取消的步骤名也能带入指定人员。必选项复用“请选择”，刷新清空对应下标，指定人员独立命名，加载新名单时清除上次的候选。运行 `node --test server/test/auditNativePickerMini.test.js server/test/auditConditionPickerMini.test.js server/test/auditSubmissionActionPage.test.js`，检查新建、编辑、模板首步、下一步、同名组切换和保存回读。
- 场地审批在目录变更后仍能提交旧条件，日程的旧确认也可能在切页或权限变化后触发写入。场地按现有目录再次检查可选项，未知部门不等于无限制，保留可修正的旧选择。日程确认核对当前组织、角色、编辑目标和草稿。运行 `node --test server/test/venueConditionPickerMini.test.js server/test/calendarNavigationMini.test.js`，验证失效时无请求、重新选择后正常保存。

## 2026-12-26 大字号下负分末位和规则标签换行

- 320px 宽、字号放大至 150% 时，编辑标记挤得 `-99.75` 的末位另起一行。520px、900px 宽时，规则卡的内边距和卡间距也挤断了四字标签。窄屏为编辑标记对称留空，平板缩小规则卡横向间距。运行 `node scripts/scoring-question-scroll-test.js`、`node scripts/scoring-answer-input-test.js`。用 Chrome 按小程序样式模拟的 306 个样本中，分值换行从 4 次降到 0 次，规则标签换行从 34 次降到 0 次。

## 2026-12-26 被评对象筛选显示全部却查不到结果，展开明细看不到标题

- 分组或来源失效后，控件回到“全部”，查询仍带旧值。只有完整候选能证实原项已消失时才清除该项。计算、明细、记录在续批时发现失效也要丢弃旧结果，从第一批重读。运行 `node scripts/work-group-scope-test.js`，模拟 12 项移除 1 项，核对结果与导出均为 11 项，并检查空结果及缺少候选信息时保留原条件。
- 切到完成情况后仍显示对象排序，切回明细时又沿用隐藏的评分人条件。独立任务页重试进入另一活动时也会带入原关键词和岗位条件。按视图移除不适用的条件，重试换活动与正常切换采用相同的重置逻辑。运行上项测试和 `node scripts/scoring-task-pending-mini-test.js`，检查双向切换和重试后新活动的 1 项任务可见。
- 展开部门或对象评分记录时，标题出现在屏幕外，手机上还多出空表头。展开后按需滚动外页，保留内层列表位置，收起后恢复原阅读位置。运行 `node scripts/scoring-result-detail-test.js`。用 18 个部门、12 个对象在 Chrome 模拟 320、390、768、1024px 四档宽度，8 次展开均可见标题。

## 2026-12-26 通讯录清空部门后找不到仍生效的职能组

- 部门清空后职能组候选变多，保留的已选项可能滑到可见范围外。仅在候选变化或详情返回后检查选中项，越界时只移动对应横滑区，搜索和手动滚动不重置。微信开发者工具模拟 28 个部门、112 个组，清空部门后保留 1 个匹配岗位，选中标签横坐标 112～243px，完整落在 112～355px 的横滑区内。
- 网页权限分配的原生下拉框只能显示长组名的前半截。用 `WrappingSelect` 让选中值换行，保留原选项编号。运行 `node scripts/work-group-scope-test.js` 和网页 `contact-directory.spec.js`、`authorization.spec.js`，覆盖 112 个岗位、81 条分配、同名组、同人多岗、无结果、折叠重开与清空。

## 2026-12-26 编辑任职时部门与原职能组错配，旧选择写入另一岗位

- 模拟甲部门原组仅列在乙部门时，网页显示“不设置”，小程序仍显示旧名，两端都能提交错配值。对有权改组的岗位，确认原组属于其他部门后要求重选或明确清空。仅因受限目录查不到原组时保留原值。该用例模拟目录错配，未证明线上可直接迁移在用组。
- 小程序把上一个岗位迟到的下标用于新候选，可能错选或越界清空。写回前检查本次选择、岗位、部门及下标，只有明确选择第 0 项才清空。运行 `node --test miniprogram/subpackages/scoring/pages/admin/tests/memberAssignmentAccess.test.js` 及网页 `authorization-business-entry.spec.js`，用 6 个模拟岗位核对错配零写入、只读、迟到事件、取消重开、新增和改选后保存回读。

## 2026-12-26 人员和对象选择窗口的长筛选项挤走首张卡片

- 小程序重复显示已选部门名，加上多层留白，首张卡片伸到底栏下方。合并重复留白，只在能唯一确认所属部门时省去组筛选中的重复部门名。跨部门、同名或标识缺失时保留部门信息，候选卡照常显示。微信开发者工具模拟 81 项，选择末部门和末组后，筛选区从 304px 降至 237px，首卡下沿从 802px 移至 710px，正文下沿为 723px。运行 `node scripts/personnel-picker-test.js`、`node scripts/list-filter-row-test.js`，另核对滚至第 81 项、筛选、搜索与取消零写入。
- 网页窄屏下长选项挤在两列，选择后看不到候选或空结果。长筛选项改用整行，选择后仅调整弹窗正文，空间允许时同时露出当前控件与首项或空结果。运行网页 `admin-rule.spec.js`、`scoring-admin-objects.spec.js`，在 320×440、320×640 下检查选中、重开、清除筛选和确认回填。

## 2026-12-26 场地审批历史把同名部门和职能组显示为连续重复的名称

- 小程序 5 处和网页共用的场地审批记录直接展示合并的岗位文字。身份、部门和岗位编号齐全，结构化字段能完整还原岗位说明时，复用彩色岗位标签。历史编号冲突、字段不全或另有岗位说明时保留原展示，不按分隔符猜测，不查询现任岗位。运行 `node server/test/venueFlowTimeline.test.js` 和网页 `venue-detail.spec.js`，检查同名组、长组名、自定义历史标签、岗位冲突、自动审批和不同流程的记录隔离。

## 2026-12-26 审批步骤摘要混淆同名组，重复预览结构超过微信模板上限

- 步骤摘要和展开预览只列组名，无法区分跨部门同名组，缺失项还可能被跳过。按标识逐项解析并列出所属部门，缺失、空值、失效性质或目录未就绪时标明不可用或未知。运行 `node --test server/test/auditConditionPickerMini.test.js`，检查同名组长标签、增删多条条件、切换部门、取消及模拟保存回读，提交数据不含展示字段。
- 旧审批岗位混在有效岗位中时曾被过滤，全部缺失时又显示成尚未选择人员。保留原顺序和未确认项，只有岗位与人员均未选择时显示空状态。上项测试还需覆盖旧人员记录、部分缺项、目录未就绪与重试，检查未知项不能被计入有效岗位。只读且没有候选目录权限时，同一条件的性质、身份、两个职能组曾重复显示 4 次相同提示。只对完全无法解析且没有相对范围的条件合并为 1 次，保留提交人、岗位等其他条件及它们之间的关系。复测只读、与自己相同和目录恢复三个状态。
- 管理工作台源模板和分包副本都曾达到 2382 个元素，超过 2375 个上限。将摘要和预览抽为自带样式的 `audit-condition-chips`，在两个管理入口分别注册，两份工作台模板均降至 2331 个元素。运行 `node scripts/wechat-template-runtime-audit.js`、`node scripts/miniprogram-package-resources.js`、`node scripts/miniprogram-page-registration-test.js`，另在微信开发者工具检查摘要、展开和收起。核对列表的实际条数、空状态和步骤标签，不能只检查展开状态值。

以上数据来自本地模拟请求、Chrome 页面或小程序样式模拟、微信开发者工具模拟数据和模板计数。未核对生产数据，实体手机、Pad 竖屏和横屏未完成现场验证。

## 日程与通讯录规则曾在条件卡里直接列出全部职能组

大量同名职能组无法在当前部门内搜索，点选后立即写入草稿。日程、场地活动和通讯录规则改用对象选择器。只有明确指定一个部门才预填，取消不写入，旧项仅可移除，清空或移除异常项需再次确认。运行 `node scripts/work-group-scope-test.js`、`node --test server/test/calendarRuleInteractionsMini.test.js server/test/scoringObjectPickerMini.test.js`，核对原名搜索、冲突项、隐藏返回和分包内弹窗。

## 评分规则指定无职能组的部门时，部门筛选消失

小程序原来从可选职能组反推部门，导致没有职能组的部门无法预填。评分人和被评分人指定部门时改用所选编号与可见部门目录的交集，保留空结果，旧组仍只能移除。运行 `node --test miniprogram/subpackages/scoring/pages/admin/tests/ruleParticipantScope.test.js server/test/scoringObjectPickerMini.test.js`，覆盖单选、多选、部门不在目录和不匹配旧组。

## 选择器、评分和审批的交叉复测（第七轮）

- 评分人在两个岗位任职时，选甲部门再搜索乙部门岗位曾匹配到 1 位无关人员。小程序和网页先限定命中的任职，再在本人及这些任职内匹配。若同部门两组去掉部门前缀后同名，原来会重复拼出部门名称。现在用“（含部门名）”标出原来带前缀的组。带前缀的多个原名仅空格有别时按原名排序编号，筛选不重新编号，原始选项键保持不变。运行 `node scripts/personnel-picker-test.js` 和网页 `admin-rule.spec.js`、`contact-directory.spec.js`，核对同名、跨岗位、放宽筛选和确认结果。
- 评分规则限定部门后，曾有两项已选却仅能找到一个组。现按完整目录区分筛选暂时隐藏、范围冲突和目录缺项。后两类优先展开，未处理完前阻止确认，确有冲突的卡片带橙色“待核对”。移除后切到全部、再搜索和全选也不能恢复旧项。业务允许保留的历史组不阻止确认。网页键盘移除末选项或清空后，焦点回到仍可用的操作或搜索框。运行 `node --test server/test/scoringObjectPickerMini.test.js server/test/scoringObjectPublicationAdminMini.test.js miniprogram/subpackages/scoring/pages/admin/tests/ruleParticipantScope.test.js` 和网页 `admin-rule.spec.js`、`scoring-admin-objects.spec.js`。检查单次点击只更新对应行、取消恢复和重新指定后确认。短屏滚动已选区至末卡后操作底栏。
- 人事导入手选现有组后改部门，旧实现只认名称，可能把同名组转给另一部门。现在仅对明确点选的目录项跟踪来源，变更部门后须重新核对，原表文字和手填新名称保持可编辑。网页字典的部门控件原生单行截断，改用 `WrappingSelect`。运行 `node --test server/test/hrImportPage.test.js` 和网页 `admin-dictionary.spec.js`，核对改部门、明确清除、超长名称、放大字号、保存及回读。
- 评分数字键盘在窄屏放大字号后把快捷分拆行，末键还会被底栏遮住。允许整键换行，保留分值的最小内容宽度。运行 `node scripts/scoring-question-scroll-test.js`，检查末键边界，并在微信中输入 −10.25、11.75 分、切换“不了解”并返回上一题核对原分。
- 评分活动从可见目录消失后，默认活动已切换，明细区仍显示上个活动的 12 条记录。按活动标识清理结果、任务列表和待恢复的滚动位置，拒收旧请求。仅重排或变更默认活动且原活动仍可用时保留展开状态。运行 `node scripts/scoring-result-detail-test.js`、`node scripts/admin-activity-org-switch-test.js`、`node scripts/work-group-scope-test.js`，检查明细、任务、切换页签后收起及迟到请求。
- 审批模板的步骤、发起范围早于岗位目录返回时，原摘要和草稿未及时恢复，旧弹窗确认还可能改动新草稿。现在目录返回后重建展示，未核实前保留原值，禁止确认和发出保存请求。运行 `node --test server/test/auditConditionPickerMini.test.js`，覆盖只读、目录迟到、取消重开和合法保存回读。另在微信模拟器核对同名组的部门标签和无目录权限时的提示数量。

上述画面使用微信开发者工具、本地 Chrome 或布局模拟及合成数据。实体手机、Pad 竖屏和横屏未完成现场验证。

## 评分横屏、人员导入和职能组复查（第八轮）

- 放大字体并切成矮横屏后，评分页有时只剩翻题和提交，滚到底又会把提交推到屏幕外。520–899 像素的短窗口分列放置操作与按键，900 像素及以上的矮窗口在右栏单独滚动按键。运行 `node scripts/scoring-question-scroll-test.js` 和网页 `navigation-spacing.spec.js`，检查短屏首末键、选择与取消“不了解”、滚动后提交和收起按钮中心的点击目标。常规横屏另查原布局。
- 模板列表较长时，新增表单落在视口外，末项编辑时长标题又被去极值说明挤成单字列。标题与说明换行，按当前草稿和编辑序号定位输入区。表单完全可见时不滚动，取消、删除、保存和重排后丢弃过期测量。运行 `node --test miniprogram/subpackages/scoring/pages/admin/tests/ruleListLayout.test.js`。在微信中用 12 个模板实点新增及末项编辑。
- 人员导入的已有名称和输入框分居两处，清空后又显示原组。微信开发者工具还复现了目录有值但右侧入口全空。各字段在同一处显示入口和回填结果，视图直接读取 `hasChoices`。清空投影不改原值，撤销时恢复选项。运行 `node --test server/test/hrImportPage.test.js`。微信实测有候选的三处选择入口都有非零矩形，核对换部门、清空及重新选择。
- 工作角色性质变更误清兼容身份，纯姓名目录生成虚假岗位。保留仍有效的身份，只从真实岗位构建标签。网页部门明确时，组筛选移除重复的部门标签，卡片仍显示归属。运行 `node scripts/personnel-picker-test.js`、网页 `admin-rule.spec.js`。核对自然人、岗位、切换与清空、窄屏大字号和末项确认。
- 同部门的带前缀组、普通组和原名恰好带“含部门名”的组会混淆，岗位摘要连写也会造成搜索误命中。两端按完整目录生成短名，自动标记让出真实组名。按完整组名检索时排除另一岗位摘要中的拼接命中。日程与通讯录用各项原始字段检索。运行 `node scripts/personnel-picker-test.js`、`node scripts/work-group-scope-test.js` 和网页 `admin-rule.spec.js`、`contact-directory.spec.js`。核对多岗、顺序倒置、同名组和编号回读。
- 审批、场地选择和摘要会重复展示部门，原部门删除后审批条件又可能看似只剩有效项。网页目录同时保留原名与展示名，无法查到的旧部门仍显示并阻止误存。运行网页 `admin-audit.spec.js`、`venue-rules.spec.js`，覆盖重开、取消、明确移除、修改部门后重新选组与保存回读。

上述浏览器和开发者工具使用合成数据。实体手机、Pad 竖屏和横屏未完成现场验证。

## 选择器末项、日程权限与评分输入复查（第九轮）

- 在微信开发者工具中，日程已经选了部门，候选列表仍按视窗高度的 56% 展开。内层滚到底，第 52 项下边缘比正文低 107 像素。人员与对象共用的候选区现按弹窗可用高度预留筛选、摘要和操作区，短屏输入时减少上下空白。展开已选或多行说明仍可外层滚动。运行 `node scripts/personnel-picker-test.js`、`node scripts/dialog-scroll-contract-audit.js`、`node scripts/dialog-keyboard-audit.js`。从日程规则编辑进入，单部门、52 个候选、不展开摘要，滚到内层末端，检查第 52 项完整矩形在正文和内层之内，再实际确认。不能只依据自动化点到离屏元素。
- 两种选择器关窗后残留旧搜索框的滚动位置，延迟定位还会影响重开。网页收键盘时焦点留在末项但列表跳回开头。关闭时撤销旧定位和监听，重开保留业务选择，网页按可见区域校正焦点且允许主动滚动。运行 `node scripts/personnel-picker-test.js`、`node --test server/test/scoringObjectPickerMini.test.js` 和网页 `admin-rule.spec.js`，覆盖重开、输入、撤销和末项。
- 场地与审批旧目录直接传原组名，单部门筛选未预选，无组部门还可能消失。明确归属的组按完整目录生成短名，保留原名检索，用部门 ID 限定候选；已失效的选择只供移除。普通预约在构建组目录时处理，不能把任意带部门的单选对象视作组。运行 `node scripts/work-group-scope-test.js`、`node --test server/test/venueConditionPickerMini.test.js server/test/auditConditionPickerMini.test.js server/test/auditNativePickerMini.test.js server/test/scoringObjectPickerMini.test.js` 及隔离库 `venueRuleEditorIntegration.test.js`。
- 网页通讯录条件行按内容宽度收缩，日程标题缺展开方向。两处共用 `ScopeConditionSummary` 并在测试中逐行检查可用宽度与横向溢出。部门、身份和性质切换被取消时必须同时还原可见勾选。日程权限刷新失败先隐藏待核对的编辑区，重试成功恢复草稿，权限撤回后关闭选择器和编辑器、释放页签。运行网页 `work-group-summary.spec.js`、`contact-directory.spec.js` 和 `calendar.spec.js`，检查撤权后没有写请求。
- 主观评分漏掉负小数的符号，客观评分旧控件的迟到输入可能改写下一位。允许负分的题才提供正负号，手输和按键均保留负号。客观输入绑定当前录入会话，切人、关窗和隐藏使旧事件失效。运行 `node scripts/scoring-answer-input-test.js`、`node scripts/scoring-objective-mini-test.js`、`node scripts/scoring-question-scroll-test.js`，核对负小数、不了解、取消后翻题、客观末题切人及提交回读。
- 账号操作确认层出现时底层原生输入仍有焦点，取消后旧输入可能进入当前草稿。6 个入口先结束输入、收键盘，确认层关闭后作废前一轮事件。运行 `node scripts/hr-member-passphrase-overlay-test.js` 和 `node scripts/hr-member-detail-view-test.js`，检查同人重开、切人、超时和撤权，错误时只出现一次项目提示。
- 日程与只读人员表的重复布局使工作区分包越过限制。共享只读表结构和样式，日程保留分包内模板、仅共享样式。运行 `node scripts/miniprogram-package-resources.js`、`node --test server/test/miniprogramPackageResources.test.js` 并在微信开发者工具重新编译主包与所有分包入口。模拟日程必须走实际编辑方法，跨环境直接塞入草稿数组可能使两个子组件拿到空数组。

以上是合成数据、开发者工具及本地数据库检查。实体手机、Pad 竖屏和横屏未完成现场验证。

### 评分长表单、切换活动和可见岗位标签（第十轮）

- 14 题客观录入在底部保存时看不到最先填错的题目。错误弹窗关闭后，网页定位当次表单的输入框或下拉框，小程序测量当前窗口与题目位置，仅超出窗口才在内部滚动。切人和改分作废迟到的定位。隐藏后不能继续弹出覆盖确认，取消确认后也不能让失焦事件覆盖新值。运行 `node scripts/scoring-objective-mini-test.js`、`node scripts/submission-feedback-audit.js` 和网页 `objective-scoring.spec.js`，核对首题、末题、重复定位、切人、确认和保存回读。
- 取消空题的“不了解”后，校验卡图标与文字靠左。容器和多行文字分别居中。运行 `node scripts/scoring-question-scroll-test.js`、`node scripts/scoring-answer-input-test.js`，在微信开发者工具中核对选择、取消、连翻、快捷填分及返回保留分值。
- 评分人类别改为客观或替换模板后，旧主观模板的限制仍可能留下，重复模板也能进入保存。按仍有效的主观模板更新适用范围，取消修改保留原配置。切换活动先隔离旧类别和未返回的请求，实际改变筛选后回到首个匹配项。运行评分管理页 `tests/ruleParticipantScope.test.js`、`tests/ruleActivitySwitch.test.js` 和 `tests/ruleListLayout.test.js`，覆盖规则重试、切换活动、取消修改、独立录入类别及多模板。
- 旧岗位保存返回会关闭新草稿，旧选择器也可能改写新岗位。重读任职后按当前可见部门重建候选，明确冲突时阻止保存，目录暂缺时保留原值。运行 `memberAssignmentAccess.test.js`、`node scripts/hr-member-detail-view-test.js` 和 `node scripts/work-group-scope-test.js`，核对换人、换岗、职能组调部、无组和身份过期。
- 通讯录管理只返回岗位性质编号及性质目录时，人员卡误报性质未记录，筛选只剩全部。日程、通讯录管理和详情还会丢失同部门组名的区分。按本次可见目录补全标签，详情不推断未知岗位。网页授权卡片保留同名部门与职能组两个标签，只展示已授权的岗位。评分活动系统对象没有外层部门时不能用不完整的候选目录预选部门。运行 `node --test server/test/selectedPeopleRows.test.js server/test/contactDirectoryComponent.test.js` 以及网页 `authorization.spec.js`、`scoring-admin-objects.spec.js`、`calendar.spec.js` 和 `contact-directory.spec.js`，核对同名候选、重开、缺失资料与保存编号。
- 短屏人员卡末尾空白过大。调整已选卡片尾部时，浏览器支持的子选择器组合在微信样式编译器报错。只给人员尾部添加明确的类名，不改变对象网格。运行 `node scripts/personnel-picker-test.js`、`node scripts/dialog-scroll-contract-audit.js`、`node --test server/test/miniprogramPackageResources.test.js`，使用微信官方编译器验证真实样式及共享模板，在开发者工具清理编译缓存后逐入口复核。测量末项与底栏，超长卡片须能分段看全并确认。实体手机、Pad 竖屏和横屏未完成现场验证。

### 切换草稿、搜索、翻题与审批分层（第十一轮）

- 评分表加载失败后连续重试，第二个请求会覆盖已经录入的分值。只处理仍处于失败状态且当前可见的首次重试。长题分开处理阅读与纠错。阅读先看题头，漏填回到分值和警告，历史记录不响应旧翻题键。运行 `node --test scripts/scoring-answer-input-test.js scripts/scoring-question-scroll-test.js`，核对重复重试保留 7 分、收键盘后提交漏填题、重开键盘、退后台、0 分、负分及取消“不了解”后的翻题。
- 输入新关键字后 120 毫秒内仍可选入旧候选，隐藏后迟到的确认也能改草稿。点候选前先应用待处理搜索，按当前可见编号核对。已选区单独传来源，允许移除已失效或已被过滤的岗位。人员和对象选择器均拦截关闭及退后台后的操作。运行 `node scripts/personnel-picker-test.js`、`node scripts/field-note-picker-test.js` 和 `node --test server/test/scoringExtensionAdminMini.test.js server/test/organizationCopyMiniPage.test.js`，核对恢复前后、首末项及确认清空。短屏核对彩色标签可分段读完，末项和底栏可点。
- 审核发起、步骤条件和日程、通讯录切换外层范围后，旧窗口的事件可以写入新条件。全选后再缩小范围还可能保留其他部门的组。按窗口、条件和当前可见范围核对，已选异常项仅在明确操作后移除。多组归属冲突只提示一次，每组单列实际部门，未知归属不猜测。运行 `node scripts/work-group-scope-test.js` 和 `node --test server/test/auditWorkflowContract.test.js server/test/calendarRuleInteractionsMini.test.js server/test/contactDirectoryComponent.test.js`，检查搜索全选、撤销、改回指定部门、只读和重开。
- 成员详情同时显示保存任职和保存资料，切人后旧任职、资料更正或确认仍可作用到新窗口。只保留当前编辑层的按钮，按成员、角色、打开次数和请求核对响应与点击。退回保留外层草稿，拒绝理由输入期间不挤压底栏。运行 `node scripts/hr-member-detail-view-test.js`、`node scripts/hr-member-passphrase-overlay-test.js`、`node scripts/dialog-keyboard-audit.js` 以及隔离数据库 `authorizationIntegration.test.js`。核对甲预览迟到、乙打开、同人重开、撤权、取消和正确保存回读。
- 场地预约选择人员后更换场地、流程、岗位或改为拒绝，旧审批人可能残留。管理端编辑审批条件时上层也可保存、移动或删除，导致下标错位。切换后先作废旧请求，按流程、步骤和条件分层提供操作，用版本核对旧事件，工作性质使用通用选项样式。运行 `node --test server/test/venueFirstApproverRows.test.js server/test/venueConditionPickerMini.test.js miniprogram/subpackages/venue/pages/venueManage/venueManageSafety.test.js`、`node scripts/venue-manage-regression.js` 和 `node scripts/submission-feedback-audit.js`。核对逐层取消、返回位置、无效下标、连续确认和同一流程保留岗位。
- 精细授权管理员新建审批流程时，草稿缺少启用标志，被当作不完整的旧记录。编辑条件又因跳过旧目录读取而缺失身份和工作性质。仅给新草稿设置初值，旧数据保留完整性校验。有创建或修改权时只请求组织身份字典，无权限时清空旧字典，不请求人事名单。运行上项场地条件测试，以及隔离数据库 `venueRuleEditorIntegration.test.js`、`venueConfigurationAuthorizationIntegration.test.js`。核对新建、只读、字典失败、切换角色和重试。
- 网页软键盘只改变实际可见高度时，已选名单会占满剩余正文并截住滑动，横屏末项名称也可能看不全。按可见高度切换为单层正文滚动并压缩选择器外留白，保持底栏按钮高度。日程和通讯录的长部门标签可换行。运行网页 `admin-rule.spec.js`、`work-group-summary.spec.js`、`calendar.spec.js` 和 `contact-directory.spec.js`。核对短屏连续上滑、搜索焦点、6 个已选项、最后一张卡、收键盘和连续长部门名。
- 共享模板迁移后，不能只核对源码。运行 `node scripts/miniprogram-package-resources.js --write`、`node --test server/test/miniprogramPackageResources.test.js`、`node scripts/miniprogram-compat-audit.js` 及微信开发者工具冷编译，确认共享布局、分包副本、原生语法兼容性和各入口。浏览器模拟键盘和开发者工具无法替代真机。实体手机、Pad 竖屏和横屏未完成现场验证。

## 评分规则回读、选择器键盘与成员目录更新（第十二轮）

- 选择器在 519×320 横屏打开键盘后，搜索框只露出约 8 像素。旧断点遗漏手机横屏，520×280 还会重复扣掉边距和边框。仅在输入中的短横屏选择器把关闭、取消和确认排到同一行，正文可滚动。运行 `node scripts/personnel-picker-test.js`、`node scripts/dialog-keyboard-audit.js`、`node scripts/dialog-scroll-contract-audit.js`、`node scripts/button-alignment-test.js`、`node scripts/ui-control-completeness-test.js`。检查 519、520 两侧，空列表、有无筛选、已选展开、清空、名额提示、搜索和末按钮。
- 网页对象长短卡混排留下空位，短屏滚到底时末卡还可能越界不足 1 像素。行内按可用宽度分配剩余空间，人员列表保持单列，底部保留滚动余量。通讯录的长性质名称独立换行。运行网页 `work-group-summary.spec.js`、`scoring-objects.spec.js` 和 `contact-directory.spec.js`，检查短屏选满后展开、超额提示、末项完整矩形与确认回读。
- 评分范围中标题重复，指定条件的长值过窄。只保留对应的操作标题，条件名去掉重复缩进，组名下另列部门。网页再次选择同一部门时曾把未知归属的已选组当作失配删除。保留待核对条目，明确移除并确认后才写回。运行小程序评分管理 `tests/ruleListLayout.test.js`、`tests/ruleParticipantScope.test.js` 和网页 `admin-rule.spec.js`。逐侧检查取消、同名组、切部门与缺失目录。
- 规则仅含客观模板时旧的“不了解”比例仍拦截保存。显示按编辑中的模板判断，提交按合并后的各范围判断，活动比例独立。数字索引对象先转列表，切换主客观模式不能继续读取旧模式。运行 `node --test server/test/scoringRuleTemplateOrderMini.test.js`，核对全客观、跨范围混合、取消与重新打开。
- 连点新建、异步更换活动、提交前的读取迟到会重复写入、重交旧重算确认或让加载层不消失。锁住本次保存，确认后复核活动、会话与权限，只有同一份继续编辑的草稿接收新编号。批量回读必须包含全部目标，失败只重读。运行小程序评分管理 `tests/ruleBatchSave.test.js`、`tests/ruleParticipantScope.test.js`、`server/test/scoringRescoreConfirmationMini.test.js` 和 `server/test/scoringBatchRateRules.test.js`。用隔离数据库区分重算确认与取消。网页长题漏填应显示分值和错误提示，运行 `scoring-keyboard.spec.js`。
- 目录重排后，单行导入曾把已选性质换成另一项，同名新组也可能替代旧编号。按编号恢复原值，组或性质失效后保留草稿并提示重选，批量与单行提示分开。任职条件不可选时标明前置字段。运行 `node --test server/test/hrImportPage.test.js server/test/hrImportReview.test.js miniprogram/subpackages/scoring/pages/admin/tests/memberAssignmentAccess.test.js`。日程切换工作角色后，旧响应不能卡住新编辑器，参会条件使用当前目录。运行 `node --test server/test/calendarRuleInteractionsMini.test.js`。
- 通知刷新时按行号定位会误选组织，旧响应可能改写下一身份的列表。按组织编号定位，切换后拒收旧响应，部分成功和结果待确认分开提示。只在岗位与标签均能核对时分色显示，缺少岗位不留空色块，审批原文不可无损拆分时原样保留。运行 `node --test server/test/messageBulkActionFrontend.test.js server/test/messageFactsView.test.js server/test/auditListRecoveryMini.test.js` 和 `node scripts/submission-feedback-audit.js`。
- 借用日期请求倒序会显示上一天的时段，代订连点可能重复保存，时间轴手柄压住刻度。绑定场地、日期及本次草稿，时段加载失败须提示。手柄和刻度独立排布，旋转后重新测量，关闭或卸载后不再重试。24:00 只作日界线，当日预约不得跨日。运行 `node --test server/test/venueTimetableMini.test.js server/test/venueBookingTimeKeyboardMini.test.js` 和 `node scripts/venue-manage-regression.js`。检查日期倒序、边界、相邻手柄、键盘、取消与重新提交。
- 静态检查、浏览器投影和微信开发者工具分开记录。实体手机、Pad 竖屏和横屏未完成现场验证。

## 评分名单定位、岗位限制与系统职能组名称（第十三轮）

- 输入分值或退格后，长题新增的校验提示被键盘挡住。撤销“不了解”并立即收键会让上一次测量失效。只在新增提示被遮挡时滚到当前题，收起时只补测尚未定位的提示。用户手动滑动或换题后不重放旧动作。极矮窗口的末排按键要避开底部安全区。运行 `node scripts/scoring-question-scroll-test.js` 和 `node scripts/scoring-answer-input-test.js`，另测 360×300、844×390 与 150% 字号。
- 成绩列表下方展开评分人或部门进度时，只判断标题可见会留下半张卡。慢请求返回前，页面还没有足够空间滚动，外框位移动画又会让标题移入导航栏。两处展开区按名单实际可见高度定位，新内容到达后复核，保留进入前的滚动位置。标题、末项及收起后的原位置都要在微信里测量。运行 `node scripts/scoring-result-detail-test.js` 和网页 `admin-results.spec.js`，检查无分、零分、无历史岗位、长姓名及长部门名称。
- 选择“与评分人相同”后，职能组一度列出其他部门。仅在评分人明确限定部门且部门完整可用时默认筛选，指定人和不限时不猜测。调整岗位或切换部门后不能继续使用已不可见的旧筛选，也不能丢弃未确认的选择。系统来源、已选摘要、通讯录、评分结果应按可信的所属部门与完整目录区分同名组。运行 `node scripts/work-group-scope-test.js`、`node scripts/personnel-picker-test.js`、`ruleParticipantScope.test.js`、`contactDirectoryComponent.test.js` 以及网页 `scoring-admin-objects.spec.js`、`scoring-publication-admin-objects.spec.js`、`work-group-summary.spec.js`。
- 单选载入多个旧值时不能直接确认。筛选后只选择结果，评优超额提示要在键盘上方，320×568 滚到底时不能只看到岗位而看不到姓名。部门或组名过长时给“展开”按钮留出空间。运行 `node scripts/scoring-home-lifecycle-test.js` 及两种选择器的组件测试。长标题须在 520×280 放大字号下核实横向手势。
- 旧审批模板改指定人后可能沿用不兼容的工作性质，新模板又会带入已隐藏的性质。按发起条件和审批步骤两区检查原条件。保留已有限制，不能通过重排岗位放宽权限。旧模板确需补充性质时用有效岗位编号核实，发起人本人无法推断时显式选择。缺编号、旧值冲突和不匹配须分别说明。运行 `node --test server/test/auditConditionPickerMini.test.js` 与网页 `admin-audit.spec.js`，检查兼容旧值、重排、条件切换、保存与回读。
- 场地审批目录未读完就显示条件失效，迟到请求还可能覆盖新选择。仅当前草稿可以接收目录，失败保留重试，切换方式后清除无关的提交字段。区分明确拒绝、结果不明与已保存但回读失败，未知结果不自动重发。运行 `node --test server/test/venueConditionPickerMini.test.js`、`node scripts/venue-manage-regression.js` 和 `node scripts/submission-feedback-audit.js`。
- 工作台开发包扩容后触及 1.5 MiB 预警值。按解析器识别的注释位置省略生成脚本独占一行的普通说明，保留源文件、字面量、换行、声明和指令。生成前后必须有一致的语法树，不能降低预警值。运行 `node scripts/miniprogram-package-resources.js`、`node server/test/miniprogramPackageResources.test.js`、`node scripts/miniprogram-page-registration-test.js`，冷启动后核对各分包入口及实际交互。出现空白或渲染异常须排查并重测，静态页面注册不能替代。
- 微信控制台报 `page-container: Only one instance can exist`，脚本只统计运行异常时没有发现。评分人类别合并配置和人事模板都挂了返回保护，即使 `show=false` 也会占用原生容器。仅个人客观录入和人事模板各自的页面挂载，不能在未完成退出回调时按脏值销毁。切入评分规则同步清空旧岗位映射，面板回传相同空目录、忙态和弹窗状态时不重复写入父页。运行 `node scripts/draft-leave-test.js`、`node scripts/hr-template-save-continuation-test.js` 和 `node scripts/scoring-objective-mini-test.js`。在微信控制台核对评分规则页、职能组弹窗与人事模板，测试修改、取消和返回。
- 名额说明、目录标题或人员编号尚未加载时，向字符串属性传入空值会产生微信组件类型警告。首次渲染使用空字符串，不猜测岗位，不把展示名称当成编号。运行 `node --test miniprogram/subpackages/scoring/pages/admin/tests/personnelUiContract.test.js`，复核仅有姓名的评分任务与初始未打开的人员选择器。 场地页首次挂载同样要提供页头主题色，组织状态加载后再按实际身份更新。用 `node --test server/test/venueConditionPickerMini.test.js` 检查空数据首帧。
- 横屏键盘弹出后，520×280 放大到 150% 时，评优标题仅剩约 58px。844×430 显示超额提示时，搜索框被挡约 5px。旧布局只在高度 420px 以内合并操作行，图标与按钮的分包样式还会压缩关闭键。两类选择器改为横屏输入期间统一合并，窄窗口用带读屏名称的关闭图标，保留至少 44px 点击高度和长标题横滑。运行 `node scripts/personnel-picker-test.js`、`node scripts/scoring-home-lifecycle-test.js`、`node scripts/ui-audit.js --strict` 以及弹窗、键盘、居中、控件完整性检查。按 `docs/selection-controls.md` 的短横屏场景复核页面样式、长标题末字、名额提示和输入可见范围。
- 复查 12 月 23 日的工作台首次打开问题。微信开发者工具连续使用 `reLaunch` 时曾报 1 条模拟器启动失败及同一编号的 2 条路由错误，`routeDone` 找不到对应页面。页面最终能显示，未确认原因。改用 `navigateTo` 和 `navigateBack` 从门户逐页进入并返回 9 次，控制台无错误。两种路径须分开核对控制台和实际页面，不能只看自动化异常计数。保留原有的 `node scripts/trusted-navigation-recovery-test.js` 检查和页面编号取证要求。
- 小程序模板投影、Chrome 网页和微信开发者工具使用模拟数据，分别记录。实体手机、Pad 竖屏及横屏未完成现场验证。

## 2026-12-26 快速切换筛选、旋转窗口与同名职能组显示

- 同一位置的筛选项可能在换部门、目录重排后改指另一组。旧的单选、批量点击都曾被按当前下标执行。共用 `list-filter-row` 在实际点击芯片上核对候选标识，两类选择器再核对目录版本。单纯更新选中态不更换芯片。验证 `node scripts/list-filter-row-test.js`、`node scripts/personnel-picker-test.js`、`node scripts/work-group-scope-test.js` 和 `node --test server/test/scoringObjectPickerMini.test.js`，须包括换同名组、旧事件延后送达、搜索、无效下标、重开和正常改选。
- 部门字典无搜索结果时沿用了评分对象文案。通用对象选择器根据实际候选区分空目录、仅可移除旧项、搜索未匹配，保留传入的专用文案。复测上述对象测试及 `node scripts/user-visible-copy-audit.js --strict`，检查字典映射、评分对象及系统来源三种入口。
- 竖屏转横屏时若键盘高度不变，单靠键盘高度回调不会移动选择器内的搜索框。在组件窗口变化时对当前焦点重测，避免旧窗口回调影响新窗口。矮横屏收键后，长标题换行及末卡重复留白会挤掉卡片。共用标题保留横滑，窄横屏的对象卡片使用两列。运行 `node scripts/dialog-focus-test.js`、`node scripts/viewport-portal-keyboard-test.js`、弹窗滚动及键盘审计、控件完整性及按钮居中检查。两类弹窗分别从竖屏和横屏开始，输入、旋转、收键、手势滚到最后一张卡、选择并确认，核对回传编号。
- 网页短屏切换长部门或搜索唯一匹配项时，原逻辑只在能放下整张卡片时才滚动，导致首个姓名完全不可见。调整滚动距离时保留当前输入框，允许向上滚动查看已选人员。用 `work-group-summary.spec.js` 和 `admin-rule.spec.js` 检查短屏关闭、返回已选、保留筛选和第一项可见性。
- 320px、150% 字号下，评分数值 −100.25 的末位独占一行，连续英文模板名撑宽正文。允许模板名自然折行，收紧小屏题卡的左右留白。运行 `node scripts/scoring-question-scroll-test.js`、`node scripts/scoring-answer-input-test.js` 和 `node scripts/scoring-work-context-test.js`，检查正负分、撤销“不了解”后立即翻题、迟到按键、长对象名称及收键。
- 场地管理只用选中的一条岗位生成组名，丢了同部门重名组的区分标记，流程条件还有原名泄入展示的情形。用完整岗位目录和部门目录生成标签，原名仍可搜索。通讯录搜索同时匹配原名和显示名，只改 `shared/contactDirectoryView.js` 后同步两端。运行 `node --test server/test/venueConditionPickerMini.test.js server/test/contactDirectoryComponent.test.js`、`node scripts/venue-manage-regression.js`、`node scripts/sync-shared-modules.js` 及网页 `contact-directory.spec.js`，分别验证标签、搜索、取消、保存和重开。

## 2026-12-26 日程、授权、审批与场地通知

- 日程的原生日期选择器多一层内容容器，日期框曾只占实际网格宽度的一半。星期日和第三项权限还会落单。日期单列撑开，星期和权限各自等分。日程关键词、来源和查看范围分开处理，未读取成功前不显示空日程。运行 `node --test server/test/calendarNavigationMini.test.js server/test/calendarRuleInteractionsMini.test.js` 和网页 `calendar.spec.js`，覆盖大字号、末项点击、清空搜索、切日和失败。微信检查日期框两侧间隔和可点区域。
- 授权分配、查询和预览曾拼接部门和组名，只读人员表逐行取简称又会合并同部门旧组的显示。对完整可用岗位集合生成标签，换目录或任职数组后重建索引，历史无效记录不参与消歧。搜索无结果与无角色、空版本与缺权限分开展示。运行 `node scripts/work-group-scope-test.js`、`node scripts/personnel-picker-test.js`、`node --test server/test/authorizationMiniPage.test.js server/test/readonlyPersonTableMini.test.js` 和网页 `authorization.spec.js`、`work-group-summary.spec.js`。核对跨页同名组、岗位查询参数、切回自己、折叠后保留筛选和结果数。
- 审核申请的状态被挤成两行，未读点随标题整体居中，横屏详情状态随屏宽放大。使用共用状态样式、固定标记大小和首行对齐。岗位仅在同源、同岗、同人且原文可核对时转成标签。运行 `node --test server/test/auditListRecoveryMini.test.js` 及网页 `audit.spec.js`，核对长标题、历史原文、重提和字段冲突。审核进度和原有处理权限不变。
- 场地接口缺少列表时显示了空记录，早于目标详情展示就确认通知已读。按读取成功、明确失败、无记录分别处理。查看借用通知须等列表或对应记录显示，失败保留重试。运行 `node --test miniprogram/subpackages/venue/pages/myVenueBookings/myVenueBookings.test.js server/test/messageBulkActionFrontend.test.js server/test/notificationNavigationReceipt.test.js server/test/responseFeedback.test.js`、网页 `venue-detail.spec.js` 和 `venue-notification.spec.js`。检查异常行、错误编号、迟到响应、手动重试和只回执一次。断网时区分查询、写入和清理旧通知的待审批列表。
- 门户卡片双击可能重复发起同一跳转，退出页面又会重复发送已关闭的弹窗状态。旧角色目录还可能把姓名当作岗位重复显示。运行 `node scripts/portal-route-unload-test.js`、`node scripts/workspace-hero-test.js`、`node scripts/trusted-navigation-recovery-test.js` 和键盘、弹窗滚动检查。覆盖导航失败后重试、同名真实身份、隐藏后卸载和迟到回调。模拟器自动化未捕获异常也要核对微信控制台、目标正文和返回路径。出现渲染层 `writeOnly` 错误时保留首次顺序，分别冷启动复测原顺序和分包优先顺序，不能据单次恢复认定原因。

## 2026-12-26 选择器随部门更新、评分任务统计与业务列表恢复

- 仅改变外层默认部门时，旧实现把自动选中的第一项当成了手动选择。人员目录刷新又可能按部门名称套用旧筛选。两端分别保留自动值与手选值。原编号换名时跟随，原编号消失且出现同名新部门时清除旧限制。检查 `node scripts/personnel-picker-test.js` 和 `node --test server/test/scoringObjectPickerMini.test.js web/tests/picker-scope-refresh.test.js`。覆盖手选全部、父级更改、倒序、清空、同名新编号、失效草稿与确认原键。
- 组织配置复制在确认后只剩姓名或合并的工作角色字符串，同名组可能难以区分。按完整候选目录生成显示名，用人员选择器的岗位标签回填，元数据不完整时保留原文。对照 `server/test/organizationCopyMiniPage.test.js`、网页 `organization-copy.spec.js`。核对长名称、重新打开草稿、自然人多岗、同名人员、跨部门同名组、失效事件、清空和实际映射编号。
- 评分任务的总数按评分岗位计算，页面却沿用被评成员或对象的名称，并列显示不同统计范围的记录数。切换视图先清空旧统计，完成页保留评分人与已完成，结果总览仍保留四项。运行 `node --test server/test/scoringResultPresentation.test.js`、网页 `admin-results.spec.js`，使用不同数量的评分岗和对象分别核对。小程序任务条加边框后超出父级，横屏间距随宽度增长。运行 `node scripts/scoring-task-pending-mini-test.js`，检查两端对齐、末项和横屏高度。 三个导出入口按各自授权放入同一操作区。用四种权限组合检查无权限时无空卡、仅授权的按钮可见、窄屏逐行与宽屏换行、导出参数和失败重试。部门列表标题按 WXML 节点核对，不能依赖行尾格式。
- 客观录入人员页使用对象搜索说明，网页缺少岗位搜索且有多岗混淆风险。根据评分目标类型选择提示和检索字段，岗位分行显示，原始导入标识、编号不变。运行 `node scripts/scoring-objective-mini-test.js` 和网页 `objective-scoring.spec.js`，核对同名异岗的手工修改、预览与确认后回读。
- 审批列表无标题时重复显示单号，轮询只读取数量也会改变更新时间。按标题与单号实际内容分别展示，仅完整读取成功后更新时间。当前角色与候选角色分别展示，岗位资料冲突时保留原摘要。运行 `node --test server/test/auditListRecoveryMini.test.js`，检查同数轮询、离页迟到结果、手动刷新、末条详情和返回列表。
- 场地只读用户能看到维护或审批说明，内嵌借用记录遇到缺失数组或重复编号时可能显示为无记录，旧入口跳转失败时停在加载画面。按实际能力展示，读取错误单列并可重试，详情同时保留名称与地点，旧入口失败只在原页面提示且不自动重试。运行 `node scripts/trusted-navigation-recovery-test.js`、`node scripts/submission-feedback-test.js`、`node --test server/test/venueManageBookingsMini.test.js` 及网页 `venue-admin-tabs.spec.js`、`native-pending-toolbar.spec.js`。权限完整、部分和只读都要验证，投影必须正确处理未提供的可选权限。检查隐藏、超时、重试、过期回调、最后一张卡片和操作按钮。
- 进入场地管理时读取权限失败，页面静默跳回浏览。旧跳转失败还会在离页后提示。只为主动进入和恢复管理页的操作报告结果，明确撤权与临时失败分别处理。确认取消借用或结束使用时，岗位与记录可能已经变化，发送前重查并限制并发。成功只让事件订阅者回读一次，读取失败只能重试查询。运行 `node --test miniprogram/subpackages/venue/pages/myVenueBookings/myVenueBookings.test.js`、`node scripts/submission-feedback-test.js` 和 `node scripts/trusted-navigation-recovery-test.js`。验证取消确认、重复点击、换岗、撤权、隐藏与恢复、回读失败后重试。
- 个人身份卡将无岗位状态重复用作工作角色和状态，公开核验末行仅有一格时留白过大。仅在两者确实重复时合并展示，保留组织切换，公开核验单个尾格使用整行。运行 `node --test server/test/identityCardPage.test.js` 与网页 `identity-card.spec.js`，覆盖有岗转无岗、本人、管理员、公开页以及成对字段。

## 2026-12-27　评分明细、角色切换、消息和签署提示

- 评分详情把全部回答“不了解”的模板显示为 0 分，重名评分人的历史岗位也会在展开后消失。网页沿用了数值字段，详情没有按评分记录编号带回名单中的岗位。仅有题目且全部为“不了解”才显示不计分，保留真实零分。同名时只按该条历史记录提供部门、组和身份。运行 `node scripts/scoring-result-detail-test.js` 和网页 `admin-results.spec.js`，核对模板分、加权分、同名与缺失岗位。
- 短选项的浅色边缘与底层渐变容易错位，替换选中色也会让共用文字色的浅底计数变得不可读。短选项与“选择组织”共用蓝色渐变，使用白字及同色操作图标。只在真实点击表面画一次背景，绘制范围和裁切范围都使用 `border-box`，不重复铺图。计数、排序按钮和展开提示另用浅色令牌，人员整卡与岗位卡保持原样。运行 `node scripts/ui-audit.js --strict`、`node scripts/personnel-picker-test.js`、`node scripts/list-filter-row-test.js`、`node scripts/workspace-hero-test.js` 和网页 `admin-rule.spec.js`、`portal.spec.js`。核对三档下的长短文本、末项、勾选图标、筛选标签、键盘焦点和切换前后的对齐。
- 消息卡片的未读标记和操作按钮分别占据正文整列，切换已读时正文横跳。组织选项的尾部留白与勾号没有按弹窗布局处理。窄屏正文独立排布，给未读标记留稳定位置，短组织名与当前标志并排。运行 `node scripts/message-performance-test.js`、`node scripts/list-filter-row-test.js` 和网页消息用例，复核 320、390、768、1152 像素下的已读与未读、组织末项及批量操作。
- 签名模板长名称遮住使用按钮，读取失败、列表缺项或重复编号被当作空库。名称在缩略图与操作之间换行。加载、失败、重试和真正空库分别渲染。关闭或切换角色后旧响应不得重现，选择只取当前签名库对应编号的材料。运行 `node --test server/test/auditSignaturePagesMini.test.js` 和网页 `audit.spec.js`，覆盖保存后重读失败、重试保留笔迹、重复操作、迟到响应和长名换行。用微信开发者工具和三档设备核对最后一行和手写入口。
- 文件来源未确认时，默认验签页仍显示经办人身份已核实。网页还错误引用了缺少嵌套字段的语言文件。默认摘要需与经办人展示条件一致，只有身份分项通过但来源未确认时才降低摘要状态，保留明确失败、历史不足、报告分项和原始数据。运行 `node server/test/auditVerificationResultFrontend.test.js`，用合成文件在两端核对来源未确认、失败、历史不足、完整通过和报告展开。
- 场地列表、常用事由、场地日程、结束借用、审批待办与下载失败提示曾套用其他操作的文案。网页按源文件和键显式绑定，调用处按操作复用提示，区分读取失败、提交结果未知和成功后刷新失败。运行 `node scripts/locale-reference-test.js`、`node scripts/locale-align.js --report`、`node scripts/user-visible-copy-audit.js --strict` 和 `node scripts/copy-quality-audit.js --strict`。逐项审核见 `docs/copy/ui-review-20261227-17.md`。

## 2026-12-28　首屏切换、评分跳题和审批步骤

- 评分、场地和日程进入管理时先显示普通页，再等授权改页签。消息中心也曾在第二组请求返回前显示空列表。入口只挂载已确认可用的区域，单一可用项直接展示。首次管理授权只在同一次进入、同一组织和岗位下复用，返回或换岗重查。运行 `node --test server/test/workspaceHomePerformance.test.js server/test/authorizationWorkbenchMini.test.js server/test/calendarNavigationMini.test.js server/test/messageBulkActionFrontend.test.js` 和网页 `workspace-entry.spec.js`。分别延迟权限和目录请求，观察从首帧到稳定后的全部页面。
- 页面、卡片和页签同时入场引起闪动，窄屏顶栏标题被挤成两行。检查 `scripts/ui-audit.js --strict`、`scripts/ui-navbar-test.js` 和网页 `navigation-spacing.spec.js`。顶栏按返回区和胶囊实际可用宽度排版，保留标题全文。只允许真实按压、进度和用户触发的跳题产生相关反馈。
- 评分提交校验沿用了输入框定位，长说明会把题号推到栏上方。同一题重新定位、上下题和选中不了解统一按题头与固定栏的实际位置滑动。取消和末题不前进，触摸打断后不得拉回。运行 `scripts/scoring-question-scroll-test.js`、`scripts/scoring-answer-input-test.js`、网页 `scoring-keyboard.spec.js`，复看选择、取消、末题及长说明的起止截图和题卡位移。
- 列表为零还展示全选、计数与筛选，刷新会把选中的筛选和结果拆开。空列表收起无效操作，筛选无匹配保留清除，独立录入组不参与普通规则批量选择。只读卡不产生选择，权限变化后不可写。运行 `node --test miniprogram/subpackages/scoring/pages/admin/tests/{ruleListLayout,publicationStateContract}.test.js`（Windows 分别传入两个文件）和 `scripts/submission-feedback-audit.js`。从正常入口加载数据，直接设置页面数组造成的差异不能证明生产故障。
- 本人资料的设备计数和空态曾与设备列表不同步。加载、退出和换岗都要同时更新标题、数量和列表。运行 `scripts/session-device-report-test.js`，在微信复查 0、1、2 台和退出后的空列表。
- 审核事件、步骤及空轮次曾允许展开空白。场地步骤把摘要已有的时间和缺失岗位占位当成额外详情。只按实际新增信息显示展开和按压，保留长意见、审批人、办理时岗位与办理按钮。运行 `scripts/venue-approval-history-display-test.js`、`scripts/venue-pending-panel-test.js`、`scripts/ui-audit.js --strict` 和网页 `venue-detail.spec.js`、`audit-preview.spec.js`。实际点击空节点、详情、收起并检查操作区。
- 审核模板名称误套紧凑按钮类，说明文字和评分依据又被放进蓝底标签。标题与操作分开，重复说明去掉，必要的范围、后果用完整句。指定审批人、发起人未选和历史岗位失效分开提示。运行 `scripts/ui-button-library-test.js`、`scripts/button-alignment-test.js`、`scripts/copy-quality-audit.js --strict` 和 `node --test server/test/auditConditionPickerMini.test.js server/test/venueBookingRuleCopy.test.js`。逐条记录在 `docs/copy/audit-words-20261228.md`、`venue-words-20261228.md`、`plain-words-20261228.md`。

### 2026-12-29　SCORE-36-01　活动“不了解”额度受填表顺序影响

12 月 28 日 23:35 前，28 人的 43 份评分共 212 次触发活动上限。旧代码拿已交和本次的可选题数作分母，第一份中 2/10 会被 15% 拦住，即使整场有 200 题。活动上限按同一评分人的全部应评可选题计算。已交记录沿用提交时题目，修改替换原份，待交问卷按当前有效范围、权限和主观模板计数；不计客观项、必打题、不可用对象和禁止自评的本人。单份、规则级独立上限保持原有含义。管理端统计复用题量，部分可见时不披露整场额度。

复查运行 `node server/test/scoringActivityUnknownRatioPolicy.test.js`、`node server/test/scoringUnknownScoringRules.test.js`、`node server/test/scoringResultsFiltering.test.js` 和 `node server/test/unknownRatioSummaryMini.test.js`。在本机隔离 MySQL 配置 DEPLOY_TEST_DB_* 后运行 `node server/test/scoringActivityUnknownQuotaIntegration.test.js`、`node server/test/helpers/scoreSubmissionLoad.js 1`。必须验证首份全部选“不了解”、跨范围多模板、并发竞争最后一道额度、超限拒绝后回读、修改释放和重交，不能仅测拒绝。

### 2026-12-29　评分提交、重评、计分及导出

- SCORE-37-01、SCORE-38-01、02。直接用浮点乘加，93.875 × 0.30 得到 28.162，填写页逐题舍入还会让得分超过满分。三端复用 `shared/scoreArithmetic.js`，先累计再按既定步骤保留三位小数，不改变去极值顺序。运行 `node --test server/test/scoringPrecision.test.js server/test/scoringEntryPrecision.test.js server/test/performanceAlgorithms.test.js`，覆盖负数、临界值、极值、未填和“不了解”。旧客户端有可能因原预览值相差 0.001 提示保存后未刷新，发布前需用实际旧版验证，不得按客户端合计覆盖服务端计算。
- SCORE-37-02。计算明细的答卷原始合计曾用均分乘份数倒推，含“不了解”、去极值或舍入时会失真。按每份有效答卷的模板得分相加，与均分、模板贡献分分别计算。运行 `node server/test/scoringResultCompleteness.test.js`。
- SCORE-38-03、04、05。空值和布尔值可能变成分数，重试被拒请求时空结果会被当作成功，两端同时首填也可能覆盖已交答案。数值仅接受数字和有效数字串。拒绝请求保存原结果，重复成功在事务内核对原记录，首填、编辑和等锁时发生的更新分别判断。运行 `node --test server/test/scoringUnknownAnswers.test.js server/test/scoreRecordRevisionIntegration.test.js server/test/scoreRecordRevisionContract.test.js` 和隔离库 `node server/test/scoringSubmissionReplayIntegration.test.js`。验证原值、0 分、作废、非法末题、旧版重开和提交后回读。
- SCORE-38-06、14、16。筛选后曾只用局部问卷统计全场已用量，未生效答卷也被忽略。重存规则产生的新编号还会拆散同一人的累计数。按当前筛选命中的评分人汇总完整活动已用量，保留待交题量，权限不全时隐藏。相同规则、模板集与限额按评分人合计，其他规则分开。运行 `node --test server/test/scoringResultsFiltering.test.js server/test/scoringUnknownScoringRules.test.js` 及隔离库 `node server/test/scoringActivityUnknownQuotaIntegration.test.js`，验证筛选、每人累计、边界等于上限和超过上限的回读。
- SCORE-38-07、08、15。纯客观范围被当作空主观条款比较，可能误作废无关主观记录。条款编号、展示顺序或模板权重重存会拆开必评组。混合规则还曾按两套标识重复计人。分别核查主客观影响，在原始签名验证后按完整有效范围核对 v7、v8 完成情况，按组织下的实际规则、评分人及被评人去重。运行 `node --test server/test/scoringRescoreImpact.test.js server/test/scoringBatchRateRules.test.js server/test/scoringCompletionPolicy.test.js server/test/scoringDescriptionGrouping.test.js` 和隔离库 `node server/test/scoringMixedRescoreIntegration.test.js`，保留真正改题、改变必评范围、二次确认失效等反例。
- SCORE-38-09。总览只统计主观记录，漏掉只有客观分的被评人。按可见行合并有效主观记录和已录客观值，区分 0 分和空值，不增加主观记录数。结果缓存版本升至 8。运行 `node --test server/test/scoringResultsFiltering.test.js server/test/scoringOrgCacheIsolation.test.js`，覆盖旧缓存、筛选、混合去重与部分授权。
- SCORE-38-10、11、12。选 CSV 仍返回 Excel，数值单元格原为字符串，跨模板限额误标到单个模板。两端明确传递 `exportEncoding`，旧版保留既有文件。多模板合并上限不单独标在分模板行。运行 `node --test server/test/scoringResponsePrivacy.test.js server/test/scoringObjectTaskExport.test.js server/test/scoringResultDashboardMini.test.js` 及网页 `admin-results.spec.js`。验证真实文件头、数字类型、负分、文本保护、授权与旧格式。
- SCORE-38-13。数据库的十进制分值返回 0.00 时，选项“0”未选中。仅对已确认是合法选项的非空离散答案使用两端相同的显示格式，不改数据库和连续题。运行隔离库 `node server/test/scoringDiscreteReopenIntegration.test.js`，提交并回读 0、5、5.5、5.75、“不了解”和连续分值。
- SCORE-38-17。管理工作台在微信开发者工具 2.02.2612020 的 Glass-Easel 编译结果中出现同名保留字，旧检查只识别旧工具路径。审核管理四个页签单独提取，主模板与片段分别声明实际使用的 WXS，避免嵌套 include 读取不到方法。运行 `node scripts/wechat-template-runtime-audit.js` 用本机开发、生产两种模式解析生成物，另跑 `node scripts/miniprogram-package-resources.js`、`node scripts/miniprogram-page-registration-test.js`、`node --test server/test/miniprogramStaticAssets.test.js server/test/auditConditionPickerMini.test.js` 和 `node scripts/ui-button-library-test.js`。核对真实宿主到片段的相对路径、步骤文字、选项序号和颜色值，不能用标签数量代替编译。
- SCORE-38-18。印章列表重试和审核申请筛选在权限变化时曾直接退出。主动操作遇到拒绝时清除无权内容并显示原有提示，后台刷新与过期响应不得额外弹窗。筛选成功后再切换选中状态。运行 `node scripts/audit-stamp-access-test.js` 和 `node scripts/submission-feedback-audit.js`，核对本地和服务端撤权、刷新失败、切换身份、旧响应及成功重试。

### 2026-12-29　评分、审核、场地和人事的连续操作

- CHECK-39-01　“待我审核”条数相同、最新时间未变时，较早的申请撤回重提仍显示原步骤。列表和轮询从已授权的同一批待审记录生成变更标记。运行 `server/test/auditListRecoveryMini.test.js` 和隔离库 `auditTemplateSaveIntegration.test.js`，覆盖同数量换单、更新轮次、旧请求迟到、首次更新后停止重读。
- CHECK-39-02　调组前提交的评分抵扣了调组后的新任务，失效来源又增加了应评人数。当前任务按有效范围与实际评议关系匹配，历史记录数和分数单独保留。运行 `server/test/scoringResultsFiltering.test.js`、`server/test/scoringObjectTaskExport.test.js`、`server/test/scoringOrgCacheIsolation.test.js` 和 `scripts/score-dashboard-test.js`。核对提交前后、多人多模板、两类被评范围、按组统计、分页和表格。
- CHECK-39-03　两位审批人先后处理同一场地初审，后到的旧窗口可能办了下一步。微信三个入口及网页两个入口提交所见路线和步骤，服务端加锁后核对。运行隔离库 `server/test/authorizationIntegration.test.js`、`server/test/venueApprovalEndpointRouting.test.js`、`server/test/venueMultiFlowApproval.test.js`、`scripts/venue-pending-panel-test.js` 和网页 `venue-approval.spec.js`、`venue-admin-tabs.spec.js`。旧客户端没有步骤号，普通复核和过期初审请求无法完全区分，不能宣称仅升级服务端即可防止旧窗口误办。
- CHECK-39-04　已取消的申请仍被旧窗口显示为已通过。校验操作返回的实际状态，冲突时保留意见、禁止原窗口继续提交。使用 03 的测试和 `server/test/venueLegacyApprovalCompatibility.test.js`，回读确认已结束的申请未被改写，保留旧请求格式和正常的连续自动通过。
- CHECK-39-05　场地消息取了第一条并行路线的步骤。按当前身份可办理的路线显示名称、序号，待办条数与列表用同一资格。运行 `server/test/venueTodoMultiFlow.test.js`，覆盖管理员、部门负责人、其他部门、其他组织及明确拒绝。
- CHECK-39-06　填写审核申请时切到微信再回来，后台完成的模板或步骤读取被丢弃。仅补读缺失项，保留草稿与指定人。运行 `server/test/auditTemplateRecoveryMini.test.js`、`server/test/auditStepPreviewMini.test.js`，核对后台返回、仍在读取、切换模板和失败重试。
- CHECK-39-07　成员解绑、冻结或恢复后仅改变显示行，筛选人数、选择和导出仍引用旧名单。运行 `miniprogram/subpackages/scoring/pages/admin/tests/hrGovernanceFilter.test.js`，操作后核对当前筛选和导出，保留已加载批次，不重取全目录。
- CHECK-39-08　网页评分活动选择与返回地址不同步，“不了解”下暂存的数值被计为修改。运行网页 `scoring-reliability.spec.js`，核对提交后切换、前进后退、迟到响应、恢复“不了解”、真实改分与 0 分。
- CHECK-39-09　按姓名排序会移动成绩名次，筛选后还停在列表底部。按筛选后的完整成绩计算名次，展示顺序单独变化。运行 `server/test/scoringResultDashboardMini.test.js`、`server/test/scoringResultPresentation.test.js` 和网页 `admin-results.spec.js`，核对首批 50 人以外的成员、未出分、结果不全、主动筛选和同范围刷新。
- CHECK-39-10　管理员仅更新部分资料，被另一空白必填字段拦截。网页 `authorization-business-entry.spec.js` 验证分次保存并回读，保留本人提交的必填和输入格式检查。
- CHECK-39-11　点击公示通知会打开上次的活动，或仅因跳转成功就标为已读。按有权访问的公示查目标活动，在目标内容可见后确认已读。运行 `scripts/scoring-publication-access-test.js`、`server/test/notificationFacts.test.js`、隔离库 `notificationDismissalIntegration.test.js` 和网页 `scoring-notification.spec.js`。核对公示撤回、活动不可用、切换身份、普通评分提醒和未读数。
- CHECK-39-12　同名客观模板的范围和下载文件名无法区分。使用已授权名单一致的身份、部门或组名，无法区分时使用当前可见的名单序号，下载名保留前缀。运行 `server/test/objectiveScorePrivacy.test.js`、`scripts/scoring-objective-mini-test.js` 和网页 `objective-scoring.spec.js`，核对目录、单人录入、确认及长文件名，禁止输出学号或内部标识。
- CHECK-39-13　目录与最新客观名单取交集造成调组后漏人。动态范围按最新授权名单核实，手工范围继续限制名单。用 12 的测试分别核对人数增加、同数换人、打开后再调动、下载、导入和覆盖，旧版小程序遇到调动仍需刷新。
- CHECK-39-14　管理员解绑微信将冻结或需恢复的账号重置为正常。撤销绑定和会话时保留账号状态及恢复要求，网页按权限读取实际微信绑定情况。运行隔离库 `server/test/authorizationIntegration.test.js` 中的 `accountGovernanceAuthorizationCases.js`、`scripts/hr-governance-integration-test.js` 和网页 `authorization-business-entry.spec.js`，核对四种账号状态及小程序本地回显。
- CHECK-39-15　单独获准冻结、解冻的管理员仍被额外要求具备恢复管理权限。统一授权按具体操作和目标复核，旧合并授权仍须满足原有两项条件。用 14 的授权隔离库测试核对按人和按账号授权、跨组织、明确禁止与错误目标。
- CHECK-39-16　生成和撤销恢复码、确认恢复申请也被相同的额外检查挡住。逐项复核操作、申请和目标，保留原有列表读取权限。用 14 的授权隔离库测试核对不同操作互斥、正确申请回读和批量操作中途拒绝时整批不写。
- CHECK-39-17　仅管理账号的人员打开成员详情后看不到正在操作的姓名。详情和确认从匹配当前成员的已授权目录行取姓名。使用网页 `authorization-business-entry.spec.js`，切换两名成员，核对确认对象、取消无写入、不额外读取人事资料、有资料时姓名不重复。
- CHECK-39-18　只有账号权限的名单没有学号，网页仍提示可搜学号，小程序按学号筛选会得到空结果。按本次完整可见目录决定是否展示搜索和排序项。运行 `miniprogram/subpackages/scoring/pages/admin/tests/hrDirectoryFilter.test.js` 和网页 `authorization-business-entry.spec.js`，检查有权和无权目录、筛到零人、切换后迟到的旧响应。
- CHECK-39-19　仅有微信解绑权限时，目录漏掉绑定状态，两端还请求了无权查看的安全详情。仅对允许操作的成员返回办理解绑所需的绑定状态。用 `scripts/hr-governance-integration-test.js`、网页 `authorization-business-entry.spec.js` 及隔离库 `authorizationIntegration.test.js` 核对范围内解绑、无额外详情请求、撤权、超级管理员保护、冻结保留和缺失状态。
- CHECK-39-20　单独授权清除口令时，界面追加请求账号详情被拒绝，清除入口消失。当前成员目录只提供已获授权操作需要的设置标志，操作时重新验证人员与权限。使用 `server/test/authorizationIntegration.test.js`、`scripts/hr-governance-integration-test.js` 和网页 `authorization-business-entry.spec.js`，核对单项授权、组合授权、清除后的回读和无权读取详情。
- CHECK-39-21　单独授权结束登录时，两端把没有口令设置状态当作详情读取失败。按具体操作返回必要数据，单条结束登录只允许本组织范围的指定登录，不能据此按设备退出。用 20 的测试核对同一账号在两个组织同时登录、当前登录保护、错误目标、指定一条及按设备处理的权限区别。另在网页旧授权恢复审批用例监测页面异常，确保安全详情为空时仍可办理授权操作。

### 2026-12-29　第 40 轮　审核重提、评分填写、借用时段与通知回读

- CHECK-40-01　自定义审批从两步改成一步，撤回再提时旧复核被重新加入，进度仍按两步显示。历史续审只改标题也可能丢掉首步，网页把第 0 轮草稿列为已终止。重提优先使用修订草稿，否则取最后一轮，旧接续流程仅沿相邻驳回记录恢复已通过的前序步骤。用隔离库 `server/test/auditSigningIntegration.test.js` 以及 `auditWorkflowProgress.test.js`、`auditListRecoveryMini.test.js` 复核缩短、重复撤回、驳回、接续、附件和历史。
- CHECK-40-02　修改已撤回的自定义申请时，切到模板没有选择列表，未选模板也会先上传材料。新建和修改共用模板列表，检查模板、步骤和指定审核人后才开始上传。用 `server/test/auditListRecoveryMini.test.js` 与 `auditAttachmentSelectionMini.test.js` 验证模板失效、迟到响应、切回自定义、换模板清除旧指定、保留标题和附件、无效操作零上传。
- CHECK-40-03　允许负分且间隔 0.1 的题目，网页触屏既无负号又不能用快捷分选出 -1.3。使用符合题目范围的正负切换键，保留负零和小数输入。运行 `web/tests/e2e/scoring-keyboard.spec.js`，验收 0 改 -1.3 后重开、禁负题隐藏符号、实体键盘输负分不被改成正分。
- CHECK-40-04　周表选 10:30，打开申请时被占，网页改订 09:00，小程序清空时间且不说明。保留原时刻，单独判断能否提交，明确说明占用直到主动改选合法时段。运行 `web/tests/e2e/venue-booking.spec.js`、`server/test/venueTimetableMini.test.js`、`venueBookingTimeKeyboardMini.test.js`，覆盖下周时段、查询重试、未改选零写入和改选后回读，检查冲突时不再出现“请先选择开始时间”。
- CHECK-40-05　没有普通任职的超级管理员可直接借用，网页从周表进入却被误拒。周表与借用入口共用资格判断，保持服务端原有权限复核。用 `venue-booking.spec.js`、`venue-schedule.spec.js` 及隔离库 `auditSigningIntegration.test.js` 核实普通成员、超级管理员和无资格人员。
- CHECK-40-06　客观分共用版本，另一人先保存会让网页丢弃手填草稿或表格，微信再次提交仍冲突。收到明确版本冲突时重读，核实权限、活动、规则、题目、名单与核对码，原输入和最新值一起展示，重新确认才可写入。运行 `scripts/scoring-objective-mini-test.js` 与 `web/tests/e2e/objective-scoring.spec.js`，检查单人、两次连续冲突、原有 0 分、表外数据保留、变更名单及结果不明时不重发。
- CHECK-40-07　同一成员多重身份时，驳回通知会选择非申请身份，详情打开失败仍被标已读。按提交时的身份与当前可用身份匹配，详情实际打开后才标记，失败补记仅限同次登录同一身份且限时。运行隔离库 `server/test/notificationDismissalIntegration.test.js`、`auditNotificationOpenMini.test.js`、`messageBulkActionFrontend.test.js` 和网页 `audit-notification.spec.js`，核实切换失败、不存在的记录、旧申请、断网及重复进入。
- CHECK-40-08　人事目录未提供绑定状态时，未绑定筛选误选全部成员，导出也包含状态不明的人员。只按明确状态筛选，全部未知时隐藏选项并清除旧条件。用 `miniprogram/subpackages/scoring/pages/admin/tests/hrGovernanceFilter.test.js` 验证状态齐全、全部缺失、部分缺失、全选和导出，不补读无权查看的字段。
- CHECK-40-09　指定模板的不了解超限后，自动翻题已进入另一模板，提示关闭时没有回到相关题。两端按返回范围匹配本次答案，单项用模板编号，组合用明确的模板集合，整场不做单模板限额判断。无法定位则不猜测。用 `scripts/scoring-answer-input-test.js`、`web/tests/e2e/scoring.spec.js` 与隔离库 `scoringActivityUnknownQuotaIntegration.test.js` 核对累计额度、旧响应、禁选题、修改释放、跳转与草稿保留。
- CHECK-40-10　批量已读缺少删除状态过滤，2 条当前通知连同 8 条已删除通知一起更新。单条、批量和计数一致排除已删记录。隔离运行 `server/test/notificationDismissalIntegration.test.js`，断言实际变更 2 条、剩余未读为 0、重复操作不重计。
- CHECK-40-11　跨身份打开驳回详情后立即返回，旧列表晚到会覆盖成功回执，打开第 7 条再返回前 6 条也会留下未读数。两入口按已读回执更新列表和计数，排除迟到的旧结果。用 `server/test/messageBulkActionFrontend.test.js` 等检查快返、首屏外消息、断网重进与重复写入。

### 2026-12-29　第 41 轮　评分状态、公示等第、重提指引与人员选择

- CHECK-41-01　从完成情况撤销评分，概览更新后部门和问卷仍显示已交。保留当前钻取的评分人，清除旧读取与撤销的记录，再按有效活动与条件回读。运行 `server/test/scoringResultDashboardMini.test.js`，检查两条入口、重复点击、撤销后另有新提交、读取失败与已失效目标。
- CHECK-41-02　点另一场地的借用卡片会沿用上份申请的日期。从卡片新建时使用项目当天，从周表进入使用明确选择，后台恢复保留草稿。用 `server/test/venueTimetableMini.test.js` 覆盖本地日期与 UTC 不同、重开、提交和回读。
- CHECK-41-03　评分已保存，返回名单时刷新失败却显示待评。提交确认后在原身份、活动和目标范围内同步该行与人数，刷新失败告知已提交，改分不重复计数。运行 `scripts/scoring-return-flow-test.js`，检查用户与对象、拒绝、结果不明、撤权、重试和真实页面出参。
- CHECK-41-04　填表时切到后台，活动目录在隐藏期间返回，回前台后选择器一直为空。回来时只补读未完成的目录，保留已填答案。用 `scripts/scoring-return-flow-test.js` 验证先收到题目、再隐藏并恢复，确认表单只加载一次。
- CHECK-41-05　首次允许创建公示但没有已有公示时，未记录初始表单，改开关后切活动没有确认。按实际初始状态建立比较基准。用 `miniprogram/subpackages/scoring/pages/admin/tests/publicationDraftActivity.test.js` 区分未改、取消、放弃和无权编辑。
- CHECK-41-06　活动 B 提交后目录刷新失败，重试丢掉选中意图，悄悄打开默认 A。仅在相同身份下保留待重试活动，重新核实可见范围。用 `scripts/scoring-return-flow-test.js` 核查活动、回读成绩、会话变化和失败提示。
- CHECK-41-07　公示规则的旧保存响应清空新活动、其他规则或继续编辑的内容。限定在发起保存的活动和当时表单，重新读取时保留后续输入。用 `publicationDraftActivity.test.js` 验证查看和评优规则、单项与批量操作、首次保存、开关与同活动切换。
- CHECK-41-08　对象活动切换视图或回前台后，隐藏筛选继续限制导出，或缺少独立字典时误清除合法条件。网页退出对应视图时清除无效筛选。小程序回前台保留可用视图，在当前可访问的目录中核对条件，重读期间禁用导出。运行 `web/tests/e2e/admin-results.spec.js`、`server/test/scoringResultDashboardMini.test.js`、`scoringResultPresentation.test.js`，验证人员和对象、3 类报表、合法筛选和已撤销选项。
- CHECK-41-09　网页我的申请和审批历史只有前 50 条。共用分页读取，取 51 条判断下一页，按已消费的页长推进并按编号去重。用 `web/tests/e2e/audit-pagination.spec.js` 检查第 51 条可打开、正好 50 条、筛选变化、失败重试、重叠页和标记已读。
- CHECK-41-10　个人公示读取失败再试后，原部门、职能组和搜索条件丢失，人数和均分变化。在相同活动、身份和展示类型下恢复仍有效的选择，撤权和切换须清除。运行 `scripts/scoring-home-lifecycle-test.js` 覆盖首批与中途失败、恢复和改换活动。
- CHECK-41-11　按姓名排序期间切页签再回，旧缓存标志仍有效，原始记录已空，顺序不变且看板消失。清空结果时一并清理对应加载标志及在途读取，保持已选排序。用 `server/test/scoringResultDashboardMini.test.js` 核查未完成的排序和正常切回，不能仅校验排序按钮。
- CHECK-41-12　网页撤回确认提到重提，申请详情没有说明办理入口。按当前办理状态区分确认内容，仅本人有修改权时告知微信小程序办理路径，驳回无需先撤回。用 `web/tests/e2e/audit-resubmit-guidance.spec.js` 核查办理方、无修改权、回读失败和重试。
- CHECK-41-13　审核、场地、印章分配、公示指定、人员导入和配置复制的候选转换仅保留性质编号或丢失名称，所有卡片显示未记录且无法筛选。只读候选使用同组织权威名称，选择前后保持一致，旧资料缺名称不推断。用隔离库 `auditSigningIntegration.test.js`、`stampAssignmentGrant.test.js`、`auditTemplateSaveIntegration.test.js`、`organizationConfigBatchIntegration.test.js` 及 `hrImportPage.test.js`、`organizationCopyWorkGroups.test.js`、网页审核和场地用例核实同编号不同组织、同一人多角色、仅有性质、提交字段不变。
- CHECK-41-14　审核模板仅指定工作角色性质时，候选接口把其他条件均不限误判为允许所有人，用户选完后提交才被拒。候选复用实际办理条件的匹配方法，保留原操作验证。用 `server/test/helpers/liveApprovalNatureCases.js` 随隔离库 `auditSigningIntegration.test.js` 对照不限与限定性质的候选。
- CHECK-41-15　公示等第边界为两位小数，总分有三位小数，89.992 等 36 个默认分数显示未评级。保留精确匹配优先，仅在未命中且两相邻界限正好差 0.01 时把中间分数归入较低一档。不改原始分数。运行隔离库 `server/test/scoringObjectPublicationIntegration.test.js`，核对 89.999、90.000、负分、0、缺分、重叠先后、主动留空及旧版与分页。
- CHECK-41-16　从填表页切活动会再压入一层名单，返回时重复经过旧活动。仅对同一身份直接来自评分名单的情况复用上一层，其他入口保留原跳转。运行 `scripts/scoring-return-flow-test.js` 检查连续切换、取消、不同身份和跳转失败，微信开发者工具查看页面栈。
- CHECK-41-17　场地首步和下一步选人响应把学号随当前候选及其工作角色一同返回。只在实时展示数据中移除，保持原始内部记录和历史原件不变。用隔离库 `server/test/auditSigningIntegration.test.js` 检查两个接口序列化后的实际字段及内部记录。

### 2026-12-29　第 42 轮　连续改分、申请附件与场地时刻

- CHECK-42-01　工作台整行重试按钮用链接尺寸，紧贴下方第一组。三个整行重试统一用标准次按钮，名单前留动作间距。运行 `scripts/scoring-home-lifecycle-test.js`，在微信检查提交成功后读取失败、重试后人数及答卷回读。
- CHECK-42-02　借用时间条按半小时判整段占用，两端默认选时按十分钟跳过可用起点。依实际空档、申请时间限制及开始结束边界确定默认时间，保留原拖动步长。运行 `server/test/venueTimetableMini.test.js` 和 `web/tests/e2e/venue-booking.spec.js`，检查 10:15 到 10:20、10:15 到 10:45、已满、开放段断开及当日限制。
- CHECK-42-03　新申请上传首件时仍可移除附件和改字，导致参数混合两次输入。提交前一次读取表单与附件，上传和提交时禁用修改并拦截迟到事件。用 `server/test/auditAttachmentSelectionMini.test.js` 核对模板和自选流程均能保留原输入、失败后重试与提交后回读。
- CHECK-42-04　超限拒绝后取消相关不了解，仍显示旧数量和百分比。仅在对应范围的不了解选择改变时撤下过期反馈。用 `scripts/scoring-answer-input-test.js` 覆盖全场、单模板与组合，翻题、无关改分、结果待确认和版本冲突不得误清。
- CHECK-42-05　已结束的评分页面点击分值提示联系管理员，原因被写死为历史资料不足。所有只读点击使用实际只读原因。运行 `scripts/scoring-work-context-test.js` 核对活动结束、历史资料缺失，确保只读点击不触发写入。
- CHECK-42-06　门户待办、通知加载失败时独占整行的重试被画成小字链接。仅两处整行重试使用通用次按钮并为保留的旧行留间距。运行 `scripts/portal-login-ui-test.js` 及 `scripts/message-todo-pagination-test.js`，核对分别失败、重试恢复及原列表。
- CHECK-42-07　内嵌借用记录取消或提前结束时，再次点击会覆盖首次确认，成功后列表不刷新或发出重复请求。确认到回读期间共用操作状态，身份变化或离页及时释放。用 `server/test/venueBookingActionsMini.test.js` 检查二次确认、取消、另一条借用、失败重试、已成功回读、切岗与离页。
- CHECK-42-08　仅更新附件或步骤后申请主表时间可能不变，保存成功但响应丢失时，重读仍保留待上传内容。回读除申请正文外也核对当前附件和有效步骤，保留未写入的修改。用 `server/test/auditListRecoveryMini.test.js` 验证撤回、驳回、只改步骤、只换附件、未送达及无关的历史变化。
- CHECK-42-09　停留在借用页跨越开始或结束时刻，列表、详情和操作仍是旧状态，管理筛选也不更新。按最近起止时间刷新页面上的状态，确认前重新核验，不新增轮询。运行 `server/test/venueBookingActionsMini.test.js` 和 `web/tests/e2e/venue-booking-boundary.spec.js`，检查个人列表、详情、管理筛选、审批历史、后台恢复及卸载。
- CHECK-42-10　场地时间条下三项图例色点在微信实际宽高为零。图例外层用 view 承载色点与文字。运行 `server/test/venueTimetableMini.test.js`，检查三项图例和两个周表，在微信工具测量色点实际矩形。
- CHECK-42-11　同一申请在两台设备修改时，旧页面会覆盖新增附件、恢复已移除的步骤，或提交未经核对的新版本。详情提供编辑版本，修改和重提在锁定申请后复核，旧客户端仍可省略。回执丢失按本次编辑事件确认。发生冲突时展示最新内容与本页只读草稿，放弃前必须确认。离页保护会锁住页面滚动，冲突对照使用独立原生滚动区。运行 `server/test/auditSubmissionVersion.test.js`、`server/test/auditSigningIntegration.test.js`、`server/test/auditListRecoveryMini.test.js` 及 `server/test/auditWorkflowContract.test.js`，核对新旧端、兼任、并发、步骤、指定人、附件和重提。微信中从顶部滚到放弃按钮，取消后仍能看完整草稿，确认后最新申请不变。
- CHECK-42-12　自定义消息正文强制逐字折行，20% 会断在两行。正文按词换行，保留原换行与超长串折行能力。运行 `scripts/app-feedback-audit.js`，在微信检查超限弹窗百分数、长编号与按钮可见性。
- CHECK-42-13　取消借用弹框中“取消”表示保留，“确认”表示取消，容易误选。小程序两个入口和网页明确列出保留借用与取消借用。运行 `server/test/venueBookingActionsMini.test.js` 及 `web/tests/e2e/venue-detail.spec.js`，核对前者不发请求、后者只发一次并回读已取消。

### 2026-12-29　第 43 轮　多人录分、公示、重提与管理进度

- CHECK-43-01　手填客观分后取消直接丢弃输入，保存或取消还会失去名单位置。已修改时先确认放弃。根据被评记录标识恢复搜索、已加载数量和所在行，过期测量不再滚动。运行 `scripts/scoring-objective-mini-test.js`，覆盖普通端和管理端入口、同名重排、放弃后重开、保存回读、切页和失去操作权。微信实测第 36 行从表单返回后的完整矩形。
- CHECK-43-02　已撤回申请删减审批步骤并保存后，详情只剩旧流程。将本人已保存的第 0 轮步骤单列在重提前，保留前轮记录，失去权限或已提交后移除。运行 `server/test/auditListRecoveryMini.test.js` 和 `server/test/auditWorkflowContract.test.js`，检查两步改一步、重开、冲突与撤权。
- CHECK-43-03　管理借用列表、审批历史和日程详情停留跨起止时间，状态与重新打开时不同。按最近起止时间更新当前页面，使用筛选前数据重算，不改真实审批结果。运行 `server/test/venueBookingStatusMini.test.js`，检查四种管理筛选、历史与日程详情、隐藏恢复、卸载及请求次数。
- CHECK-43-04　成绩公示同时包含部门和本人时，同一成绩重复计人及算均分。概览按任职或被评事项去重，分页和组内排名仍按原行传输。等第有冲突时保留可选项，隐藏会引起误解的人数。运行 `server/test/scoringPublicationView.test.js`、`server/test/scoringObjectPublicationMini.test.js`、`server/test/workspaceHomePerformance.test.js` 和 `web/tests/e2e/scoring-publication.spec.js`，比较重叠、同名兼任、分批、筛选、等第和旧客户端请求。
- CHECK-43-05　门户删除或全部已读失败后返回，旧的列表比较结果挡住通知与红点恢复。批量操作后或翻到末页时若有新通知，也可能漏行。恢复时重新核对列表，仅在回执或总数表明确有变化时补读。运行 `server/test/messageBulkActionFrontend.test.js`、`server/test/messageCenter.test.js`，检查隐藏后回页、批量操作、并行加载与末页新增。
- CHECK-43-06　多人交错保存客观分，重读名单和分数又遇版本变化，手填或导入预览消失。有限次对齐最新版本，核对规则、范围、录入资格及原行后再确认，禁止自动重发。运行 `scripts/scoring-objective-mini-test.js` 和 `web/tests/e2e/objective-scoring.spec.js`，检查双人、三人、连续冲突、失效和写后覆盖，回读确认仅用户再次确认才写入。
- CHECK-43-07　管理端分列选时必须先经过不可用的中间时刻，合法的开始或结束时间无法选中。共用选择逻辑优先保留分钟，必须换分钟时先明示可选时刻，结束不跨当前连续时段。运行 `scripts/venue-admin-time-selection-test.js`、`server/test/venueTimetableMini.test.js` 和 `web/tests/e2e/venue-admin-schedule.spec.js`，检查间断时段、端点、拖动、说明保留与保存回读。
- CHECK-43-08　成员账号目录不可读或缺行时，审核状态未转换，目录显示已生效而导出未提交。合并账号前先按人事资料确定审核状态，另行计算缺失项。运行 `server/test/hrProfileStatusView.test.js`、`scripts/hr-profile-export-test.js` 和 `miniprogram/subpackages/scoring/pages/admin/tests/hrGovernanceFilter.test.js`，核对标签、排序、搜索、CSV、XLSX 与权限范围。
- CHECK-43-09　主动撤回直接重提会丢失申请人指定的第一步。保留本人原先明确指定或保存的新选择，并按当前条件重新复核。驳回与前轮审批人指定的后续步骤不自动继承。运行 `server/test/auditListRecoveryMini.test.js`、`server/test/auditSigningIntegration.test.js`，比较撤回、驳回后撤回、首步已处理、编辑后取消与保存后重提。
- CHECK-43-10　首步人选离任或身份变化时，保存、重提明确回滚却显示结果未知。仅在首步人选校验失败且回滚后明确提示改选，保留输入。运行 `server/test/auditSigningIntegration.test.js` 中的 `auditFirstApproverCases.js` 及 `server/test/auditListRecoveryMini.test.js`，核对原附件、版本和标题不变、重复点击、切换任职改选、重新提交及实际经办人。网络中断仍需先核实结果。
- CHECK-43-11　公示仅有一个分组时标题可以点击，箭头变化但正文无法收起。初始显示和筛选单组默认展开，之后箭头与正文共用展开状态。运行 `scripts/scoring-home-lifecycle-test.js` 和 `web/tests/e2e/scoring-publication.spec.js`，检查收放、续批、组内翻页、清除筛选及多组状态。
- CHECK-43-12　已撤回或待处理的流程也使用“通过”描述操作方式。详情、当前步骤及管理端模板使用“审批”表示操作类型，保留实际按钮和处理结果。运行 `server/test/auditListRecoveryMini.test.js` 及语言一致性检查，核对撤回、处理中、通过、驳回与按钮用词。
- CHECK-43-13　管理进度读取旧步骤字段，第二步误显未到达，时间空白，整单通过还会把上一轮终止的步骤标成通过。复用 `shared/auditStepView.js` 按真实步骤和事件分轮，排除第 0 轮草稿。运行 `server/test/auditAdminMaterialMini.test.js`，核对待处理步骤、处理时刻、历史撤回及终止、重新提交。

### 2026-12-29　第 44 轮　清空筛选、重复提交、跨端改分与累计额度

- CHECK-44-01　搜索评分人后清空文字，列表仍有 1 人却导出 54 人。清空立即按新条件刷新，查询未完成或失败时不导出。运行 `scripts/scoring-task-pending-mini-test.js` 与 `server/test/scoringObjectTaskExport.test.js`，核对清空前后、分页、返回与导出参数。
- CHECK-44-02　本人和管理端补充资料先选时间再选日期会丢失时间。日期与时间分开暂存，只有时间时需补日期。运行 `scripts/hr-profile-personal-runtime-test.js` 与 `web/tests/e2e/profile-date.spec.js`，两种顺序都要回读到 16:30。
- CHECK-44-03　切到后台再回来重建页面，个人与管理端资料草稿消失。仅对同一会话、同一成员重新核实后恢复仍可编辑的字段。运行上项脚本和 `web/tests/e2e/authorization-business-entry.spec.js`，核对切换身份、取消、保存及字段失效。
- CHECK-44-04　连续点保存可能写入两次，回读覆盖刚输入的内容。写入期间锁定按钮和所有可编辑字段。运行 `scripts/hr-profile-personal-runtime-test.js`、`personnelUiContract.test.js` 与 `web/tests/e2e/profile-layout.spec.js`，确认只有一次写入，回执不明时只重读。
- CHECK-44-05　同一任职变更部门后，旧快照分组使完成率从 100% 变成 0%。按现行应评关系核对提交，保留原答卷和分数。运行 `server/test/scoringResultsFiltering.test.js` 和 `scripts/score-dashboard-test.js`，覆盖调入、调出、调回、混合模板及分组。
- CHECK-44-06　通讯录详情返回直接退出人事页。区分从列表打开和外部进入，保留原条件和滚动位置，失效联系人重新读取。运行 `server/test/contactDirectoryComponent.test.js` 及 `web/tests/e2e/contact-directory.spec.js`，复测筛选后查看末位、详情返回与失权。
- CHECK-44-07　离任、调出或规则停用后历史必评记录会补回当前任务。列表、看板与导出统一按现行任务统计，历史答卷保留。运行 `server/test/scoringObjectTaskExport.test.js`、`scoringResultsFiltering.test.js`，覆盖评分人及被评人分别离任、最后一条规则停用和历史记录查看。
- CHECK-44-08　按周重复的日期范围可能没有一次命中。两端与服务端计算首次有效日期，编辑失败保留原系列。运行 `server/test/calendarRecurrence.test.js`、`calendarIntegration.test.js` 和 `web/tests/e2e/calendar.spec.js`，核对间隔周、首日、截止日及空系列拒绝。
- CHECK-44-09　修改最后一次日程时误用新日期作系列起点。单次修改沿用原系列起点，允许移至截止日之后，保留原规则。运行上述日程用例，核对跨年改期后原 3 次发生仍有 3 次，提醒仅 1 条。
- CHECK-44-10　本人资料成功提示错用恢复码文案。区分直接生效、待审核、提交未确认和已保存但刷新失败。运行 `scripts/hr-profile-personal-runtime-test.js`、`web/tests/e2e/profile-layout.spec.js`，核实状态和重新加载不会重复写入。
- CHECK-44-11　审批回执丢失后允许重交，跨步骤带出旧驳回原因。提交期间或未核实结果时锁住操作与材料，只有同一未处理步骤才保留意见。材料倒序展示时改用材料标识定位与删除。运行 `server/test/auditListRecoveryMini.test.js`、`auditSigningIntegration.test.js`、网页 `audit-signing.spec.js` 和 `audit-submission-navigation.spec.js`，覆盖普通审批、直批、跨步骤和两份附件。
- CHECK-44-12　选择器的迟到请求能在保存或切换后打开，切页重进又可能缺候选，保存切后台会丢失结束回调。按会话和本次编辑区分选择与保存回执，切回重读候选。运行 `server/test/scoringActivityVisibilityFormMini.test.js`、`web/tests/e2e/admin-activity.spec.js`，核实切页、延迟返回、保存中隐藏和不同身份。
- CHECK-44-13　通讯录规则、日程规则定位编辑处时顶栏遮住首项。使用共同的顶部避让，纠正字段后移除原错误，取消编辑返回原位置。运行 `web/tests/e2e/contact-directory.spec.js` 及 `calendar.spec.js`，覆盖三档宽度、末行编辑与新增。
- CHECK-44-14　新建活动切回人员时仍发送隐藏对象。新活动只传选中类型的内容，已有对象活动禁止静默丢弃原名单。运行活动可见范围测试与 `web/tests/e2e/scoring-admin-objects.spec.js`，覆盖两种对象来源、原活动及旧客户端省略字段。
- CHECK-44-15　两个页面修改同一份评分，旧答卷可能覆盖他处新分数。事务中复核传入的记录标识和修订号，重试沿用原回执。旧端已携带版本也要校验，早期缺少版本的请求保留兼容。新版核对只读，确认后再写。运行 `server/test/scoringSubmissionReplayIntegration.test.js`、`scripts/scoring-answer-input-test.js`、`web/tests/e2e/scoring-reliability.spec.js`，覆盖同时首填、并发改分、未修改提交、零分与不了解、重新打开及重复请求。
- CHECK-44-16　取消、退出或保存日程成功后刷新失败仍能操作旧卡。明确成功才移除失效缓存，重读无需重复写入。运行 `server/test/calendarNavigationMini.test.js` 与网页日程测试，核对不同视图、重试、更新后的提醒及新建和编辑标题。
- CHECK-44-17　本人和管理员局部提交未包含的字段被当成清空，旧版导入会误改未涉及字段的待审状态。保存时区分未传、显式空值和已失效字段，并复核必填、适用范围和审核状态。隔离库运行 `server/test/selfHrProfileApplicabilityIntegration.test.js` 和 `hrTableImport.test.js`，覆盖跨组织、同名不同类型、审核、回滚和重试。
- CHECK-44-18　每人按规则累计时首交分母漏算待交任务，导致同样的 3 题先交被拒、最后交通过。保留独立百分比，按该规则选定模板的应评可选题计算。已交按有效快照，待交按现行分配，修改扣除原答卷。单份与题组限制保持独立。运行 `server/test/scoringActivityUnknownQuotaIntegration.test.js`、`scoringActivityUnknownRatioPolicy.test.js`、`scoringResultsFiltering.test.js`，覆盖首末顺序、并发最后一题、修改释放、受限范围与四种结果视图。

### 2026-12-29　第 45 轮　管理端单份评分记录

- CHECK-45-01　管理端并列显示模板得分、权重和加权得分，管理员看不到实际评分题目的满分，选了“不了解”还要对照多项统计。两端现按提交时的题目计算满分，排除选了“不了解”的题，保留真实零分。每个模板显示得分、满分和权重，有“不了解”才注记题数。全部选中显示“不计分”，旧记录无法核实满分时只显示已知得分。运行 `scripts/scoring-result-detail-test.js`、`web/tests/e2e/admin-results.spec.js` 和 `scripts/copy-quality-audit.js --strict`，核对多模板、小数题目权重、旧记录缺项、末题说明与废弃文案。结果汇总、客观分贡献和计分规则保持原样。

## 2026-12-29 考核成绩增量计算与并发查询

- CHECK-46-01　查成绩时反复读取全场答卷和逐题答案。按组织、活动保存经过校验的答卷数据和各被评人的成绩。提交事务只标记变更，全评组未齐前保留进度和“不了解”用量，补齐、撤回、改分、客观分覆盖或权重改变后按实际受影响的范围计算。查询检查源记录、汇总和公示内容，缺损时修复，后台定期从原始数据复核。运行 `server/test/scoringProjectionIntegration.test.js`，逐项对照全量结果，覆盖旧计算迟到、并发、损坏与组织边界。不得共享权限筛选后的名单。
- CHECK-46-02　隔离库 7,200 份答卷，200 人同时改分时，4 个结果请求在两次读取过程中都遇到版本改变，全部返回 results_changed。首次冲突后合并同组织请求的短暂等待，待写入稳定再取最新结果，仍须重新核对会话、授权及版本。连续两次核验冲突仍不发送过期结果。用 `server/test/helpers/scoringResultAuthorizationCases.js` 验证单次变动、持续变化与撤权，另用并发读写对照全量重算。

- CHECK-46-03　集中提交和多次重复计算争用资源。在同机并行验证时，第 64 批 190 人中有 13 次超出提交排队时限。增加按组织、活动、提交时间、记录 ID 排序的索引。只处理新读到的答卷上下文，同进程内同一场活动已经排队时，查分先等待本批提交释放执行名额，最长 8 秒，不占用数据库连接，不改变提交的 8 秒限时、人数上限和权限复核。运行 `server/test/scoringSubmissionQueue.test.js`，并以 760 人、18 轮、每批 190 人复核，分别记录首次失败、重试和并行查分。实际吞吐量受硬件及并发工作影响。
- CHECK-46-04　通知已读的组织条件写在共用 SQL 片段中，静态检查无法识别。更新和回读均直接列出通知及组织条件，保留接收人、授权和可见性筛选。运行 `node scripts/tenant-sql-audit.js` 和 `server/test/notificationDismissalIntegration.test.js`。

- CHECK-46-05　工作台把审核区域拆到 `adminWorkbenchAudit.wxml` 后，原验签入口测试只读到了外层模板。检查真实页面引用工作台，再检查工作台引用审核区域，最后在审核区域验证验签页签和按钮事件。运行 `node miniprogram/subpackages/workspace/pages/home/homeAuditVerificationEntry.test.js`。

- CHECK-46-06　平板尺寸的离散评分测试在点击提交后立即同步查找请求，偶尔早于浏览器实际发出请求。改为等待捕获第 1 次和第 2 次提交，仍逐一核对分值及“不了解”答案。运行 `web/tests/e2e/scoring.spec.js` 的两条离散评分用例，三种尺寸各重复 4 次。

- CHECK-46-07　首批 190 人提交后，两个查分请求和后台同时首次建立同一份活动汇总。MySQL 记录了 2 次写入死锁，原始答卷不受影响。原因是先对还不存在的汇总加锁，再并发插入。本次改为唯一键插入时核对组织与全局两个版本，只在两个版本均未落后时写入，并在同一事务内回读。运行 `server/test/scoringProjectionIntegration.test.js`，让 16 个新旧版本的保存请求同时创建首份汇总，独立验证每次新版本写入和最终留存的内容。压测同时检查数据库死锁计数与后台警告。

- CHECK-46-08　评分活动旧字段迁移用例没有接入小程序实际的保存完成方法，测试页提交后调用失败。补齐同一个 `finishActivitySave`，每次回读时同时检查列表只刷新一次、提交状态解除。运行 `server/test/scoringGranularityRetirementIntegration.test.js`，覆盖旧字段保留与已删除两种数据库状态。评分结果筛选测试同时核对组织和乱序答案，权重测试覆盖改权重即时重算。

- CHECK-46-09　工作台开发包在 CI 中为 1,613,110 字节，超过 1.5 MiB 限制 40,246 字节。生成器仅对工作台内管理模块的 JS 副本缩短局部变量名，保留原始源文件、属性名、事件、语言库、函数名和行数。遇到动态查找或不明确的作用域保留原名。生成时将别名还原后逐个比较语法树。运行 `node server/test/miniprogramPackageResources.test.js`，覆盖别名碰撞、简写、解构、内层参数、动态访问、入口归属与实际体积。主包和各分包都不得调高上限或排除所需文件。

- CHECK-46-10　完整 CI 在依赖检查阶段报告 node-forge 1.4.2 的高风险公告。仅将该依赖及锁文件更新至 1.6.0，保留原有阻断规则。运行 `node scripts/dependency-audit.js`，再用 `pdfSignature`、`signingEvidenceIntegration`、`signingEvidenceProtocol`、`signingRemoteProvider`、`signingTimestampAuthority`、`auditVerificationMultiMatch` 六份测试复核文件签署、身份关联、验签与回滚。升级不修改历史文件或生产密钥。

- CHECK-46-11　通知进程兼做成绩汇总。首次核对历史活动和后续更新后，常驻内存先后达到约 490 MiB、276 MiB，超过 256 MiB，PM2 两次重新启动通知进程。现由独立子进程逐次处理成绩汇总和公示补算，有任务才启动，同一时间最多一个，退出后才允许下一项。失败时保留数据库版本差，通知和提交不等待汇总。运行 `server/test/scoringProjectionIntegration.test.js` 核对独立进程写回、并发触发合并、公示补算、无任务时不创建进程和原始成绩一致性。发布前在隔离库集中提交超过 1 万份答卷，核对并发改分、调度进程内存和计算结果。发布后检查 PM2 重启记录、通知日志及实际汇总版本。

## 2026-12-30 成绩按被评分人更新

- CHECK-46-12　查询总览之前写回整场汇总，23:34 请求中同期写库耗时 4.300 秒。原应评权重表的插入顺序也影响复用判定。现在仅比较排序后的规则和模板键，保留答案、计分规则和客观项的原始顺序。管理端和个人查分按当前输入计算，不在请求内等待汇总写入。后台共用同一计算方法，保存每位被评分人的答卷事实和结果，另存共享的必评名单。活动目录仅含版本、分块键和校验值。运行 `server/test/scoreProjectionOrder.test.js`、`server/test/scoringProjectionIntegration.test.js` 和 `server/test/scoreProjectionPartsIntegration.test.js`，核对改分、全评联动、客观分、缺损修复、并发旧写与公示。
- CHECK-46-13　个人明细读取 4 份历史答卷时曾检查 3,645 行，耗时 2.499 秒。现在按任职、旧编号和自然人三种标识分别查索引，合并去重后取记录。权限查询使用同一组条件，单张答卷按主键查询。完整触发器生效时使用事务版本验证输入是否变化，同时复查会话、授权、到期与撤权。触发器不齐时保留逐条复核。运行 `server/test/scoreTargetLookupIntegration.test.js`、`server/test/scoringResultAccessScope.test.js`、`server/test/auditTemplateSaveIntegration.test.js` 和 `server/test/scoringObjectTaskExport.test.js`，覆盖三类历史身份、已离任、不可见记录、待评名单及导出。
- CHECK-46-14　隔离库混合复用和新读答卷时，两者插入顺序不同，改一份会重写 9 个被评分人的分块。现在统一遵循数据库提交时间和答卷编号顺序，保持相同内容的分块校验值稳定。复跑增量成绩集成测试，检查同一批数据全量验证后重写人数为 0，并在压测中比较改分前后的所有块。

## 2026-12-30 第 47 轮，评分、申请和列表的操作一致性

以下编号均以 CHECK-47 开头，均在本地改动。微信开发者工具使用独立项目和模拟应答。实体手机、Pad 竖屏和横屏未完成现场验证。浏览器测试路径相对 web/tests/e2e。

- CHECK-47-01、02　管理端排序反复读同一份完整成绩，首屏传输两份名单，翻页又重发已有行。两端仅在当前会话、授权、活动、筛选和结果完整性均满足要求时复用当前数据排序，从原请求发出起最多 5 秒。每次翻页只发新增行。手动刷新、已知变更、换活动或回前台须重查，刷新失败不可留旧顺序。运行 scripts/scoring-result-detail-test.js、server/test/scoringResultPresentation.test.js、admin-results.spec.js 及 score-dashboard.spec.js。
- CHECK-47-03　管理端直达结果时等待了无关的模板和规则，换页签还可能重复读取。改按当前入口准备所需数据，保留规则所需目录。运行 scripts/scoring-directory-access-test.js 和 scripts/scoring-objective-mini-test.js，核对受限管理员以及页签切换。
- CHECK-47-04　重复日程既推迟又延长时，只按两者较大值向前查找会漏掉结束前数天。按变更后结束日期相对原始日期的跨度回查。运行 server/test/calendarRecurrence.test.js 与 server/test/calendarIntegration.test.js，比较日、周、月窗口和例外日期。
- CHECK-47-05 至 08　审批选人和提交共用状态缺失，原审批晚到后能清掉下一份草稿，候选或轮询可能重复读取，撤回后详情未刷新。按当前申请和当前操作核对回执，选人期间阻止重复操作，合并同一次刷新，撤回后重新读取。运行 scripts/venue-pending-panel-test.js、server/test/venueFirstApproverRows.test.js 与 miniprogram/subpackages/venue/tests/bookingRequests.test.js。
- CHECK-47-09　首次创建申请回执不明时，再按提交会创建另一份。新客户端仅对已发出且创建结果未知的操作停用原表单并引导核查，上传中断及明确业务拒绝仍允许重试。未改旧客户端和旧接口。运行 server/test/auditListRecoveryMini.test.js、server/test/auditAttachmentSelectionMini.test.js、audit.spec.js，检查模板与自定义、第二份上传失败后重试、超时后不重复创建。
- CHECK-47-10　按状态翻页时，前页办结会移动偏移量，漏读下一页第一项。用前次多读的一条核对下页边界，变化后按页重读可见范围，再次变动不混合两批数据。运行 server/test/auditListRecoveryMini.test.js 与 audit-pagination.spec.js，覆盖 51 条变 50 条、154 条变 151 条和切换筛选。
- CHECK-47-11　月历同月切日重新读取配置及日程，更新了不用的小时格。改用当前已读区间，更换月份、权限、时区或有效数据后重新读取。运行 scripts/workspace-overview-test.js 与 calendar.spec.js、workspace-overview.spec.js。
- CHECK-47-12、13、19、20　周表跨日、到申请截止或从后台返回后，标题、可约时段和详情与当前时刻不符。快速借用、撤回的回执可能迟到或丢失。按当前时间重查业务状态，保留进行中的写入，返回页面读回结果。运行 miniprogram/subpackages/venue/tests/bookingRequests.test.js 和 venue-booking-boundary.spec.js，检查两种入口、切后台和重复点击。
- CHECK-47-14、15、24 至 26、30　切换成员保留前一个人的资料，勾选重发整表，缺字段误判为未任职或未填写，跨组织日期偏移，重复进入入口重新拉取目录。按成员和请求核对，逐行更新勾选，缺字段保留未知，按字段类型和业务时区展示，同一轮只复用成功完整的读取。运行 scripts/hr-directory-startup-test.js、scripts/hr-member-detail-view-test.js、scripts/hr-directory-board-test.js、miniprogram/subpackages/scoring/pages/admin/tests/hrGovernanceFilter.test.js。
- CHECK-47-16 至 18、28　消息写入中隐藏页面，返回时可能出现旧通知。通知重试等待待办，打开只读页面也会清缓存。冷启动恢复身份后仍缺两项资料。按各自的读写状态刷新，恢复身份后补读，禁止旧页面覆盖当前结果。运行 scripts/message-performance-test.js、scripts/message-todo-pagination-test.js、server/test/messageBulkActionFrontend.test.js 与 server/test/workspaceHomePerformance.test.js。
- CHECK-47-21 至 23　实测 100 题汇总中位数 8.4 微秒，保留原算法。已填写的题目提交时不再重传未变字段，改分返回仍读取服务端名单，只有展示内容完全一致时跳过整表更新。运行 scripts/scoring-answer-input-test.js、scripts/scoring-return-flow-test.js、scripts/scoring-question-scroll-test.js，确认首填重排、改分、拒绝及未完成定位。
- CHECK-47-27　人员选择器一次传 4,000 项，折叠状态仍传已选卡片。改为候选区和已选区分别每批 96 项，选择只更新变化行，确认仍返回完整有序名单。运行 scripts/personnel-picker-test.js 和 scripts/work-group-scope-test.js，并复核首尾项、搜索后清空与预选。
- CHECK-47-31、32　申请详情被已读请求阻塞，回执迟到时可能将未查看的步骤标为已读。新版在详情呈现后发送所见状态和步骤，服务端按现有范围在事务内核实，状态变化不写。旧版只传编号时仍按原接口处理。运行 server/test/auditTemplateSaveIntegration.test.js、server/test/auditNotificationOpenMini.test.js、audit-preview.spec.js 和 audit.spec.js。
- CHECK-47-33、34　审核轮询收到明确拒绝后仍保留旧数量，场地首屏跨过时间边界后未安排下一次刷新。拒绝时清除当前记录和看板，显示时重新检查起止时刻。运行 scripts/workflow-board-test.js、workflow-board.spec.js、venue-booking-boundary.spec.js。
- CHECK-47-36　分块内部错误字符串进入用户文案检查。改用错误码，仍拒绝同名分块和过大的包。运行 server/test/scoreProjectionPartsIntegration.test.js 和 scripts/user-visible-copy-audit.js --strict，不得向用户显示内部原因码。

### 第 47 轮看板和首屏布局

- CHECK-47-29、35　把百分比为零当成未限制，或将整场每人限制误作筛选后全体的限制。将零和缺值分开，模板题次、活动累计及超限人数各按其适用范围展示。运行 scripts/score-dashboard-test.js、server/test/unknownRatioSummaryMini.test.js、server/test/scoringResultDashboardMini.test.js 和 score-dashboard.spec.js，核对单次为零、部分范围、无答卷及整场累计。
- CHECK-47-37、38　未交最多的部门原本和完成率最高一样显示绿色，单一选项仍占两排切换键。待完成数量改按蓝色深浅表示，维度和指标各只有一项时直接展示。运行 scripts/score-dashboard-test.js 和 score-dashboard.spec.js，检查零值、单选、可切换与混合模式。
- CHECK-47-39　审核签章和场地状态重复罗列，首屏装不下第二项操作。改为审核总数与重提数、借用总数与重点状态，明细留在原卡片。运行 scripts/workflow-board-test.js、workflow-board.spec.js、native-pending-toolbar.spec.js 及 venue-booking-boundary.spec.js，核对空列表、刷新、首条位置和时间边界。
- CHECK-47-40 至 42　门户和消息总数都另占一张卡，月历以整月峰值代替选中日数量。改成预览标题旁的数字，保留全部组织与原筛选入口，月历同时显示本月天数和当前日数量。运行 scripts/workspace-overview-test.js 与 workspace-overview.spec.js，覆盖未知总数、空数据、标已读、按日切换和长数字。
- CHECK-47-43、45、46　单模板重复展示题数，多模板把后续操作挤到数屏外。模板总数与列表分开，手机先显示两个，平板四个，支持原地展开收起。共用页面的按钮最小宽度曾拉宽展开按钮，组件须用类选择器和紧凑动作，不能用标签选择器覆盖。运行 server/test/unknownRatioSummaryMini.test.js、score-dashboard.spec.js、scripts/miniprogram-compat-audit.js 与 scripts/button-alignment-test.js。在微信工具核对单模板无按钮，八个模板展开后八项可达，收起时仍显示活动累计。
- CHECK-47-44　统计入口自设边框与底色导致按压样本无法生成。使用 ui-action-link，静态数字与可点击入口分开，标题由外层玻璃卡通过插槽提供。运行 scripts/ui-button-library-test.js --press-samples、scripts/ui-audit.js --strict、secondary-button-color.spec.js 和 confirmed-ui-followup.spec.js。
- CHECK-47-47　门户组织标签占满整行，短名称右侧留下空框。短名称贴合内容，长名称可折行且保留当前组织标记。运行 workspace-overview.spec.js，核对 320、393、768、1280 宽度下短组织名、长组织名及预览末项。

### 第 47 轮成员资料、搜索与结果图表

- CHECK-47-48　只读人事等入口留下只有标题的玻璃卡，搜索框挤到首屏下方。去掉重复标题，仅在有操作、筛选或可切换内容时保留独立面板。运行 scripts/hr-profile-layout-test.js，比较纯查看、可编辑、空选项和列表加载失败。
- CHECK-47-49　统一超级管理员初次进入门户并发重复读取相同入口权限。仅同一次进入、同一个组织和角色且授权信息相符时复用在途请求。运行 server/test/portalAuthorizationRequests.test.js，覆盖不同返回顺序、失败、切换、重新进入以及独立的管理员权限校验。
- CHECK-47-50、52　成员状态未对当前角色提供时，目录误标在职，离任成员仍出现无法保存的编辑字段。前端只展示和筛选明确状态，服务端生成列表和详情可编辑字段前核对在职事实。运行 scripts/hr-member-status-test.js、server/test/authorizationIntegration.test.js，覆盖仅姓名、在职、离任及复职，仍不得额外返回未获准查看的字段。
- CHECK-47-51　原高度检查只读模板旁边的样式，遗漏五个跨分包的调用页面。scripts/hr-profile-layout-test.js 必须沿 include 和 import 核对实际宿主和滚动视口，不能用子项或最小高度替代。运行 scripts/personnel-picker-test.js，并用微信工具确认长列表末项可选、已选列表末项可见、底栏可确认。
- CHECK-47-53、54　网页版只读成员目录错误依赖账号管理资格，内嵌入口关闭详情跳到另一页面，丢失搜索条件并重读目录。按资料和账号的各自授权提供入口，内嵌页在原列表内开关详情，切换或权限变化后重新核准。运行 web/tests/e2e/hr-member-entry.spec.js，覆盖同名、只读、仅账号、编辑回读和原地址、搜索词、目录读取次数。
- CHECK-47-55、57　只有资料权限的成员行显示橙色账号提示，隐藏后关键词仍匹配该提示。列表、详情、筛选、搜索及排序使用同一可见范围。无查看权限时隐藏，读取失败或信息不足时保留未知。运行 scripts/hr-member-status-test.js、scripts/hr-directory-startup-test.js 和 hr-member-entry.spec.js，核对混合授权和授权变化。
- CHECK-47-56　人数比例映射完成度颜色，导致人数多的未完成组偏绿，已收齐的小组偏红。收评与客观录入按状态着色，人数决定条长，得分与记录数分布用同一蓝色系，完成率仍按实际百分比显示。运行 scripts/score-dashboard-test.js、server/test/scoringResultDashboardMini.test.js 和 score-dashboard.spec.js，核对三种状态人数相等、各自独占 100% 及零值。
- CHECK-47-58　网页版列表和详情分别解释待认证状态，同一成员出现两个结论。两处共用 web/src/runtime/hrAccountState.js，只有目录明确返回空字符串且处于待认证状态才表示未创建账号。运行 hr-member-entry.spec.js 和 scripts/hr-member-status-test.js，核对空字符串、有效编号、未返回、空值和临时不可用。

- CHECK-47-59　资料目录有 3 人，关键词未命中时却提示“暂无成员资料”。完整读取后保存筛选前是否有成员，未命中只显示无匹配，初始、加载中、读取失败和不完整时不得显示空目录或共 0 人。运行 scripts/hr-member-status-test.js，微信工具依次核对搜索无匹配、搜索命中、清空和实际空目录。
- CHECK-47-60　获取账号目录时提示“避免重复提交”。共享只读清单遗漏两个目录和两项只查询影响的预览，独立账号入口还覆盖了具体错误。明确登记 listHrGovernance、listHrInfo、previewHrMemberDeletion 和 previewPersonIdentityCorrection，保留 previewHrTableImport 等实际写入的结果待确认提示。运行 scripts/submission-feedback-test.js、web/tests/e2e/hr-member-entry.spec.js 及账号目录专项，分别断网、超时、明确拒绝和恢复。

- CHECK-47-61　只有一个人事栏目时，首次读取成员名单失败后关掉消息只剩空白，无法原地重试。资料与账号两路在明确失败或目录未读全且没有可见行时提供“重新加载”，读前、读取中、权限不足、切换后、正常空列表或筛选无匹配时均不提供。复用现有读取，不清筛选，不重放写入。运行 scripts/hr-member-status-test.js，核对当前页面、授权、重复点击和写入锁。微信开发者工具分别复核两路首次读取失败、关闭弹窗、连点两次只增加一次读取、成功后控件消失并恢复原列表。

- CHECK-47-62　成绩排序没有重查成绩，却对同一组姓名反复查询可跳转资料。微信对相同属性再次通知，原 4 个控件排序 4 次触发 16 次观察。只有本次成绩概览把读取序号传给 person-link。相同序号、相同引用类型及编号、同一会话的重复通知沿用本控件的读取。读取失败允许重试，明确无目标的结果可保留，过期响应不能写回。点击、显示、换人、换角色和实际重读时重新核实。运行 server/test/personLinks.test.js、scripts/scoring-directory-access-test.js、server/test/scoringResultDashboardMini.test.js 和 scripts/miniprogram-compat-audit.js。在微信工具对照有目标、无目标、排序、刷新和点击后权限变化，保持其他页面未传读取序号时的原有行为。

## 2026-12-30 第 48 轮 · 看板、翻页及返回原位置

- CHECK-48-01　工作台开发分包只余 901 字节。原有 25 个管理模块的局部名称按声明顺序缩短，多次使用的变量仍占用较长的名称。改为按使用次数分配短名称，不改变源文件、公开名称或处理范围。运行 server/test/miniprogramPackageResources.test.js，校验语法树还原、入口依赖、分包大小及重复生成结果，再用微信编译七个包。
- CHECK-48-02　待办总数与首屏 20 项不变，实际第 21 项已被替换。旧逻辑复用旧翻页位置，导致末项不刷新。刷新时核对新游标，已展开的列表按需重读，未展开的列表下次直接用新游标。运行 scripts/message-todo-pagination-test.js 和 scripts/message-performance-test.js，覆盖后台返回、定时刷新、数据变化与未变化、范围切换和游标失效。
- CHECK-48-03　日程选择器、今天、同周及列表换日重复获取同一范围，切换时还会短暂清空。已成功读取且日期区间、工作角色不变时直接更新选中日期。跨日、跨区间、出错重试和恢复显示仍刷新。运行 scripts/calendar-navigation-range-test.js、scripts/workspace-overview-test.js 和 server/test/calendarNavigationMini.test.js，逐步核对日期、可见内容和请求次数。
- CHECK-48-04　两端通知在翻页间变为已读或失效，总数、红点和行内容不一致。小程序末页核对数量和未读数，有差异时重新读取当前通知。网页还需核对新增通知与刷新期间的变化，不能拼接前后两批不一致的数据。运行 scripts/message-todo-pagination-test.js、scripts/message-performance-test.js 和 web/tests/e2e/notification-paging.spec.js，核对稳定时的读取次数、读失败后重试、组织变化和不完整结果。
- CHECK-48-05　快速从申请详情返回时，列表刷新早于已读确认，红点滞留。只在成功确认后核对同一工作角色、申请、状态、步骤和更新时间，不能消掉新进度的红点。运行 server/test/auditListRecoveryMini.test.js、web/tests/e2e/audit.spec.js，覆盖迟到响应、失败、进度变化及多份未读。
- CHECK-48-06 至 08　网页后台停止轮询时已使旧读取失效，恢复后却未重读。日程关闭后再次消费原入口参数，通知操作又额外读取待办，慢请求拖住下一次操作。恢复时及时刷新当前范围，已消费的日程详情不自动重开，通知写入后只刷新通知，失败只重试对应区域。运行 web/tests/e2e/message-foreground.spec.js，保留页面隐藏、迟到响应、恢复、手动重开、标记已读及删除的独立验证。
- CHECK-48-09　两端从第 51 份及更后面的申请返回，只看到首 50 份，网页还会丢筛选。按原选中行和筛选重新读取足够的最新记录，行已不匹配则定位相邻行。不能在工作角色改变后沿用旧数据。运行 server/test/auditListRecoveryMini.test.js、web/tests/e2e/audit-pagination.spec.js，验证第 51、151 份及列表缩短、返回方式和角色切换。
- CHECK-48-11　日程跳转页注册 3 个实际不使用的组件，另有 3 处未用导入、2 个未调用函数。清理前同时核对模块顶层副作用、模板引用、页面注册与实际跳转，不凭导入关系判断页面是否需要组件。运行 scripts/miniprogram-page-registration-test.js、scripts/miniprogram-compat-audit.js、server/test/miniprogramPackageResources.test.js 和 scripts/workspace-overview-test.js。
- CHECK-48-12　从收评进度切换到客观录入复用圆环，分组对比切换指标或维度复用原条形，动画不再播放。仅按页签或维度和指标更新图形节点的键，保留列表及滚动位置。条形动画限制在前六行，零值不绘制。运行 scripts/score-dashboard-test.js 和 server/test/scoringResultDashboardMini.test.js，微信开发者工具切换看板并读取实际透明度与缩放，确认不额外读取成绩。
- CHECK-48-13　网页待审核看板统计了重新提交的申请，行内却无法识别。仅轮次大于 1 的行展示现有轮次标签，保留步骤和签章方式。运行 web/tests/e2e/workflow-board.spec.js，在 320、375、393、768、1280 像素宽度核对常规行、重提行、顶部总数和溢出。

- CHECK-48-10　另一人已办结与真实失权可能收到相同的拒绝，原审批按钮仍可重复点击。明确拒绝后同一工作角色只补读一次原申请，按原轮次、步骤和是否跳过判断能否提示已处理。若仍可办且文件一致，保留签章、指定人和文字，禁止误报失权。已换轮或失权不能沿用旧操作。复读失败只可主动重读，不能重发审批。下一步仍能审批时提示要区分原步骤，页面恢复可见后再定位。运行 server/test/auditListRecoveryMini.test.js、server/test/auditSubmissionActionPage.test.js 和 web/tests/e2e/{audit-submission-navigation,audit-signing,repair}.spec.js。验证通过、驳回、直接处理、回执不明、不能访问、失权、原稿恢复及相同拒绝下不同办理资格。保留真正失权的断言，不能凭一次拒绝推断办理资格。
- CHECK-48-14　审批卡和流程节点同时显示两对“通过、驳回”，流程入口只滚动或打开理由编辑。流程快捷入口改用两个目的地名称，只有当下可办理步骤提供入口。定位时测量实际卡片与顶栏，不能触发提交、清空草稿，不能在步骤已变或离页后继续滚动。运行 server/test/auditListRecoveryMini.test.js，微信工具分别核对 1 步和 9 步，入口与提交动作分开，首行可见，打开理由框不发请求。

- CHECK-48-15　微信日程显示已选周三，但周视图从周一开始，390 像素宽度下周三列在横坐标 440 以外。进入周视图和主动选日后核对所选列与当前滚动区域的实际边界。只横向移入显示不完整的列，不改变日期范围。触摸开始后放弃迟到的定位，搜索、刷新和再点周视图不能拉回。运行 scripts/calendar-navigation-range-test.js 与 server/test/calendarNavigationMini.test.js，覆盖月转周、同周换日、跨月、周末、触摸与迟到回调。开发者工具确认手动滚至周日、重新选周三和跨周，全天和 24 个小时行均保留。

## 第 49 轮 · 工作台统计（2026-12-30）

- CHECK-49-01、02、07　审核管理只读第一页会漏数。场地按区间相交返回，跨日可能串入前一天的借用。审核分页要核对交界与首条，场地达到 200 条时拆分日期后按开始日重新归属。日期待核对、分页移动、读取上限、接口失败要单独标明受影响业务，不能将不完整值画成 0。运行 `node --test scripts/management-insights-test.js` 和网页 `management-insights.spec.js`。
- CHECK-49-03、04、09、10　同名场地应按场地标识区分，跨天日程按天显示、合计去重，借用趋势按实际近期或未来区间显示。运行 `scripts/workspace-insights-test.js`、`scripts/workflow-board-test.js`、`scripts/calendar-navigation-range-test.js` 和网页 `workflow-board.spec.js`、`calendar.spec.js`，检查不限日期与图上时间范围分开、地点和序号能区分同名场地。
- CHECK-49-05　共用看板转入主包可能超出体积限制。仅对生成的工作台正文布局副本去除确定安全的行首缩进，保留属性、表达式、文本、WXS 及换行。运行 `node --test server/test/miniprogramPackageResources.test.js server/test/miniprogramStaticAssets.test.js`。改压缩规则时用微信开发和生产模板编译器逐字核对前后结果。
- CHECK-49-06、13、14　权限和个人资料返回顺序不同可能遗漏概览，账号资料也可能覆盖成员主目录字段。两项读取各自完成时复核展示条件。切换工作角色、离页和失权清空，迟到结果不恢复。按人事主目录的实际可见字段统计。运行 `scripts/management-insights-test.js`、`scripts/hr-directory-board-test.js`、`server/test/workspacePageResume.test.js`、`server/test/messageBulkActionFrontend.test.js`、网页 `hr-directory-board.spec.js`。测试依赖使用真实模块，不放松依赖检查。
- CHECK-49-08、11、12　趋势边缘半截日期、峰值重复、短筛选只有半个字。按整列确定日期宽度，短筛选换行，字体和选中边框由共享库统一维护。运行 `node --test web/tests/insight-board.test.js web/tests/button-library.test.js`、`node scripts/ui-audit.js --strict`。微信开发者工具复验首尾日期、筛选、末组可见性及收起。实体手机、Pad 竖横屏另行现场验证。

## 第 50 轮 · 组织总体概览（2026-12-30）

- CHECK-50-01、04　总体概览遗漏人事与考核，跨业务标题也不能把当前名册和全部活动标成最近 7 天。每类单独核实读取权限，快照和时间区间分开展示。运行 `scripts/management-insights-test.js` 及网页 `management-insights.spec.js`，覆盖单权限、多权限、无权限、目录与结果失败、离页及权限切换。
- CHECK-50-02　直接读取完整人事资料会把不需要的个人信息带到门户。统计路由仅按组织及任职字段授权，在服务端按自然人去重并合并相同可见组合。运行 `server/test/organizationPeopleOverviewUnit.test.js`、隔离库 `server/test/organizationPeopleOverview.test.js` 及 `scripts/organization-people-test.js`，核验跨组织、授权变更、兼任与字段不可见。
- CHECK-50-03、05　首页不应自动查成绩，刷新时也不能按旧序号查询另一场活动。仅在点选单场时读取当场汇总，不读取答卷列表。活动被移除时返回目录。同名显示须避开已有序号。运行 `scripts/organization-scoring-test.js` 和控制器并发用例，核对空页分页元数据、未评分、零分、百分比舍入、记录数及不同被评类型。
- CHECK-50-06、07　主包预算紧张时，把仅工作台引用的组件样式放在使用方，保持相对引用位置和声明不变。不得放宽体积限制。生成网页时共用模块只允许可转换的导入。运行微信分包与静态资源测试、双端控制器用例及网页构建。
- CHECK-50-08　长活动名称平铺会挤走统计区。小程序长名单复用通用横滑行，网页使用通用选择控件。核对 320px、390px、Pad 竖横宽度下的短名、长名、末项和已选活动。单场仅保留一项记录数，已收及未收各显示条形、数量和占比。

### 2026-12-30 业务操作和评分历史核查

- CHECK-54-01　生产系统盘余量偏低。只处理已确认过期的系统归档和未打开、校验失败的历史临时副本。清理前后核对空间、正式备份数量、服务进程及健康结果。新增流水表上线前按 [容量及恢复说明](operation-audit.md) 单独复核。
- CHECK-54-02　无法凭 HTTP 成功区分空结果、拒绝、重放和实际写入。请求由服务端生成独立追踪号，身份只取已验证会话，回滚、提交和迟到结果分别记录。执行 `scripts/operation-coverage-audit.js` 及自测、`server/test/operationAudit.test.js`、`operationPipelineIntegration.test.js`、`businessOperationChanges.test.js` 和 `operationDirectoryChanges.test.js`。
- CHECK-54-03　覆盖评分后无法核实前一版。审计数值与变更在同一事务保存，业务仍只有当前版本。执行隔离库 `server/test/scoringAuditHistoryIntegration.test.js`，覆盖无请求号、并发、逐题、撤销、客观部分更新和历史写入失败回滚。
- CHECK-54-04　小程序新增公共行为后超出分包限额。仅调整生成器白名单内的静态资源，保留页面和业务源文件。运行 `server/test/miniprogramPackageResources.test.js`、`miniprogramStaticAssets.test.js` 和 `scripts/wechat-template-runtime-audit.js`，核实开发、生产模式和包体。
- CHECK-54-05　未设置保留期会放大备份增长。按 14、90、365 天分别限制可查询范围并分批删除。执行 `server/test/operationLedgerIntegration.test.js` 和 `scripts/tenant-sql-audit.js --self-test`，检查完整性、时间边界和组织隔离。
- CHECK-54-06、07　多个视图共用同一选择方法，无法从点击还原看板切换。用已验证的固定动作区分，禁止记录输入内容。执行 `scripts/operation-actions.js`、`scripts/operation-events-test.js`、`server/test/operationEvents.test.js`，并在本地微信开发者工具检查 7 个评分视图的顺序、次数及回读。

## 2026-12-30 第 55 轮　权限拒绝与服务端重复读取

- CHECK-55-A01　普通权限拒绝可能带出所需的权限名、角色和原始数据，旧接口还可能以 HTTP 200 表达拒绝。审计先记录受控原因，apiResponse 再生成对外响应。未登录业务请求保持 401，已登录的普通权限拒绝与未匹配请求统一 403，资源查询无结果、本人认证与有明确业务限制的操作保留原处理。执行 server/test/apiResponse.test.js、adminPermissionMiddleware.test.js、publicRouteBypass.test.js、operationAudit.test.js、隔离库 operationPipelineIntegration.test.js，以及 scripts/operation-coverage-audit.js 和自测。
- CHECK-55-P01　审核模板列表逐条查询步骤与条件。先筛选可见模板，再按组织批量读取。执行 auditTemplateListBatch.test.js 和隔离库 auditTemplateSaveIntegration.test.js。
- CHECK-55-P02　通讯录单人链接重复生成整份目录的跳转键，人事完整性计算逐人解析相同条件。只为匹配项计算，字段条件在本次请求内解析。执行 contactDirectoryReadPerformance.test.js、hrProfileSubmissionStatus.test.js、隔离库 contactDirectoryIntegration.test.js 和 selfHrProfileApplicabilityIntegration.test.js。
- CHECK-55-P03　借用列表重复查找记录，场地列表逐条查询规则和窗口，管理员补名只按全局编号查找。使用当前记录，按组织分批查询，按已授权的借用和创建组织补名，保留全局超级管理员及旧单。执行 venueBookingListPerformance.test.js、隔离库 venueConfigurationAuthorizationIntegration.test.js、venueRuleEditorIntegration.test.js、scripts/tenant-sql-audit.js 及自测。
- CHECK-55-P04　评分结果按答卷重复校验、计算和读取现行模板题目。复用同次读取的校验结果，保留计分引擎、局部可见性校验和提交快照。执行 scoringResultReadPerformance.test.js、scoringTemplateOrgIsolation.test.js、隔离库 scoringProjectionIntegration.test.js 和 scoringSubmissionReplayIntegration.test.js。
- CHECK-55-P05　编辑日程重复读时区，身份调整逐份申请重复过滤审核步骤。按请求复用时区并先按申请分组，保留原审核轮次。执行 calendarIdentityReadEfficiency.test.js、identityNatureImpact.test.js 和隔离库 identityNatureCutoverDatabase.test.js。

- CHECK-55-A02　权限拒绝统一回复后，旧版管理页误示读取失败，日历在撤权后保留此前数据。保留客户端约定的拒绝分类，统一对外权限提示，人员导入沿用原请求号约定。执行 authorizationDenialCompatibility.test.js、apiResponse.test.js、隔离库 operationPipelineIntegration.test.js 和 authorizationIntegration.test.js。
- CHECK-55-D01　新增流水进入每小时全库备份，原容量估算遗漏多份备份及临时文件。同盘合计、分盘逐个判断，日志迁移首次写入前、首次发布预检和切换前检查，余量不足或无法确认时停止。执行 logCapacityPreflight.test.js、logDiskBudget.test.js、隔离库 logCapacityIntegration.test.js、deploymentAutomation.test.js 和 Git Bash 语法检查。
- CHECK-55-D02　小时备份可能用尽系统盘，附件归档失败时可能提前轮换旧副本。写入时保留 3 GiB，按输出进度复核，附件和 SQL 都成功后才轮换。执行 hourlyBackup.test.js 和隔离库 hourlyBackupIntegration.test.js，验证新副本失败保留旧文件及恢复内容一致。

### 第 56 轮后端效率和回归

- CHECK-56-P01、P09　通用同部门、同职能组条件使完成进度、任务列表和 Excel 导出逐人扫描整个目录。共用 taskDirectory 的分组与排序，逐人核对最终条件，多组按目录顺序合并。执行 scoringBoardReadReuse.test.js、scoringObjectTaskExport.test.js 和隔离库 authorizationIntegration.test.js、scoringProjectionIntegration.test.js、scoringSubmissionReplayIntegration.test.js。
- CHECK-56-P02、P06　人事目录分别查正式和待审资料、重复组装摘要，基本导出也读取补充资料模板。合并同组织查询，按可见字段一次生成摘要，导出按需查模板。执行 hrDirectoryReadReuse.test.js、hrProfileSubmissionStatus.test.js 和隔离库 authorizationIntegration.test.js。
- CHECK-56-P03　场地周表重复解析审批快照，历史详情为已有姓名重复查人。保留缺名时的原组织补查，减少重复关联。执行 venueReadReuse.test.js 和隔离库 venueConfigurationAuthorizationIntegration.test.js。
- CHECK-56-P04　申请详情和审核进度重复解析条件、分别查询姓名，模板预览重复读条件。复用当前请求的展示资料，按需读取工作性质。执行 auditDetailReadReuse.test.js、auditTemplateSave.test.js 和隔离库 auditTemplateSaveIntegration.test.js。
- CHECK-56-P05　每分钟日历提醒逐人读写回执，人数越多占用事务越久。按 100 人一批，保留同一事务的当前读、通知和回执。隔离库执行 calendarIntegration.test.js 及其 helpers/calendarReminderBatch.js，覆盖批次失败回滚、并发重试、历史名单和过期场次。
- CHECK-56-P07、P08　窗口外日程仍展开名单，身份调整时逐条搜索上级记录。先合并例外和历史场次，按需展开当前参与者，同一事务复用上级编号索引。执行 calendarWindowReadReuse.test.js、calendarIdentityReadEfficiency.test.js 和隔离库 calendarIntegration.test.js、identityNatureCutoverDatabase.test.js。
- CHECK-56-T01　提取停用接口后，审核测试把公共路由处理函数模拟成空对象，人事测试只认内联 410。加载实际处理函数，核对路由绑定、HTTP 状态以及无业务写入。执行 auditTemplateSave.test.js、hrWriteBarrierContract.test.js 和 retiredLegacyEndpoints.test.js。

### 第 57 轮评分待办、通知与私人日程

- CHECK-57-P01、P02　评分任务合并多个范围或使用新条件时，列表、看板、导出及消息待办反复匹配全员。按目录行预选和合并，保留原序、兼任和最终逐项判断。旧范围只解析一次，避免身份、性质条件丢失。执行 taskDirectoryUnion.test.js、scoringBoardReadReuse.test.js、scoringObjectTaskExport.test.js、scoringTaskBatch.test.js、scoringCurrentAssignment.test.js、scoringNatureTodo.test.js 及隔离库 authorizationIntegration.test.js。
- CHECK-57-P03　私人日程及提醒按条遍历成员找创建人。统一按当前目录取名，缺失人员合并补查，提醒在锁定后使用新目录。执行 calendarOwnerReadReuse.test.js、calendarWindowReadReuse.test.js 和隔离库 calendarIntegration.test.js。
- CHECK-57-P04　混合通知每个类别重复筛选同一页，场地详情重复解析。共用通知类型登记表和分类结果，按事件保留授权、轮次、时间核对及顺序。执行 notificationFactReadReuse.test.js、notificationFacts.test.js 和隔离库 notificationDismissalIntegration.test.js。
- CHECK-57-P05、P06　群发评分通知逐人加载相同活动清单，个人查看通知又加载整组织任职。批次内只共用活动清单和规则配置，个人查询同时限定组织、成员、自然人和任职。执行 scoringTaskBatch.test.js、notificationActiveScoring.test.js、notificationFactsAssignment.test.js、notificationScorerReadReuse.test.js 和隔离库 auditTemplateSaveIntegration.test.js 中 helpers/scoringObjectSubmissionCases.js，对照群发名单、当前任职及各自的已交记录。

### 第 58 轮评分提醒、通讯录和场地列表

- CHECK-58-P01、P02　评分开始及截止提醒按任职逐个查资料和提交记录。改为一次读取有效任职目录，按每组 32 个任职分批查完成情况。测试中发现把拼接主体键直接用于两表连接时，统计信息变化可能导致逐人重读整场。改为先在已有索引内限定本组再去重关联。执行 scoringNotificationBatch.test.js、notificationPayloadIntegrity.test.js、notificationScorerReadReuse.test.js、隔离库 scoringNotificationBatchIntegration.test.js 和 notificationDismissalIntegration.test.js。必须对照个人结果、兼任、历史编号、实际读取量、第二批失败和重试，不能仅检查 SQL 次数或某一次 EXPLAIN。
- CHECK-58-P03　同批通知重复准备相同规则和时间边界。按一次读取建立规则索引，各任职独立取时并判断。执行 todoAssignmentBatch.test.js、messageTodoAuthorization.test.js 与隔离库 auditTemplateSaveIntegration.test.js，核对兼任、生效边界、时钟回拨和新批次重新加载。
- CHECK-58-P04、P05　只读通讯录规则配置查询全部成员和任职，身份与工作性质组合条件反复遍历目录。只读按规则涉及的人加载，需要编辑的配置仍加载全部候选。身份索引限本次目录。执行 contactDirectoryCatalogReadReuse.test.js、contactDirectoryPolicy.test.js、contactDirectoryReadPerformance.test.js 与隔离库 contactDirectoryIntegration.test.js、authorizationIntegration.test.js。
- CHECK-58-P06　场地借用已从历史申请资料中取得完整的人员信息，组装展示字段时再次解析。按申请编号使用已有的完整历史资料，旧单缺项仍按原方式显示。执行 venueApplicantDisplayReuse.test.js、venueReadReuse.test.js、venueAssignmentContext.test.js 与隔离库 venueConfigurationAuthorizationIntegration.test.js。

### 第 59 轮评分名单、成绩导出和待办查询

- CHECK-59-P01　应评范围逐个试找评分人，指定名单也要遍历全体。按“与自己相同”的维度查找评分人，指定名单按任职读取。判断同组时仍要核对部门，自评限制按自然人执行。运行 scoringExpectationReadReuse.test.js、scoringExpectationRules.test.js、scoringHistoricalSnapshots.test.js 及隔离库 scoringProjectionIntegration.test.js，比较每人的计分项、权重、顺序和增量计算。
- CHECK-59-P02、P05　管理端为每对评分人和被评人复制资料并反复读取相同模板权重。每项任务引用本次查询的目录行，同一条款内复用已解析权重。运行 scoringOverviewPlanReuse.test.js、scoringObjectTaskExport.test.js、scoringResultsFiltering.test.js。核对同模板不同规则、缺项、现行权重变更、双向详情及历史任职。
- CHECK-59-P03、P04　审核详情重复拆分审批人、部门和职能组。场地待办已取得申请时资料，又查询现姓名。运行 auditStepNameReadReuse.test.js、todoReadReuse.test.js、venueTodoMultiFlow.test.js 和隔离库 auditTemplateSaveIntegration.test.js、venueConfigurationAuthorizationIntegration.test.js。核对多轮步骤、原姓名、缺名和普通及多流程待办的数量与展示。
- CHECK-59-P06　逐题明细导出额外生成全场任务。仅在概览和完成情况生成任务，明细仍需校验答卷、历史必评要求和当前权重。运行 scoringResultsFiltering.test.js、scoringHistoricalFailurePropagation.test.js、scoringObjectTaskExport.test.js，检查调组前后导出行数、读取次数和历史记录。

### 第 60 轮管理端成绩、日历、场地和审核列表

- CHECK-60-P01、P06　互评总览按每对任务重复构建名单和额度表。现在按条款及相对条件复用名单，按自然人排除自评，逐个评分人统计待交题量。全场可见性检查仍早于筛选，停用来源仍按原规则保留历史成绩。运行 scoringOverviewPlanReuse.test.js、scoringTaskScopeReuse.test.js、scoringResultScopeBudget.test.js、scoringResultsFiltering.test.js、scoringObjectTaskExport.test.js 和 scoringActivityUnknownQuotaIntegration.test.js。覆盖兼任、同组同部门、跨规则同模板、范围重叠、在筛选外提交、缺题量、部分可见和最后一题并发争用。
- CHECK-60-P02　场地时间轴与详情重复转换同一活动时刻。复用活动完整起止时刻，当日占用仍按当天裁切。执行 venueActivityReadReuse.test.js、venueActivitySchedule.test.js、calendarIntegration.test.js 和 time-system-audit.js --strict，核对新旧周期、跨日、匿名显示和不同时区。
- CHECK-60-P03　三个审核列表均读取完整申请，额外加载任职资料等大字段。共用十个列表字段，保留数据库筛选条件与历史办理记录。执行 auditListReadReuse.test.js、auditListRecoveryMini.test.js、auditHistoryAssignmentScope.test.js 和 auditTemplateSaveIntegration.test.js，核对分页、已读和历史操作者。
- CHECK-60-P04、P05　只读日历规则载入完整人员目录，直接安排日程也读取未用的规则。只读页按点名读取，保留可编辑范围及普通成员原筛选。执行 calendarConfigurationReadReuse.test.js、calendarRulesPermissionMini.test.js、calendarIntegration.test.js、authorizationIntegration.test.js。
- CHECK-60-P07、P08　查看单人任务仍生成全员任务，不要求全评时仍按全评规则分组。只给全评答卷建组，个人查无当前任务时再按原条件确认全场是否已无现行任务。执行 scoringResultReadPerformance.test.js、scoringObjectTaskExport.test.js、scoringResultsFiltering.test.js、scoringHistoricalFailurePropagation.test.js 和 scoringMixedRescoreIntegration.test.js。每张历史答卷仍需原有校验。

### 2026-12-31　单人评分详情仍加载整场计分资料，审核与日历读取无关数据

- CHECK-61-P01、P07　单人任务生成范围已缩小，但查询仍取出全部计分资料，且同一被评人的任职资料在每条授权记录内重复解析。授权仍核对全场并在发出结果前复核，仅在任职信息齐全、版本有效时按答卷主键查计分资料。历史任职不明确时使用原路径。所选可见记录均失效时回查，区分局部异常和全部失效。执行 scoringResultAccessScope.test.js、scoringResultReadPerformance.test.js、auditTemplateSaveIntegration.test.js 以及 scoringNotificationBatchIntegration.test.js。
- CHECK-61-P02、P06　列表先解析两份随后被覆盖的人员信息，人员任务导出也读取了计分资料。列表改用校验通过的提交资料，保留提交时间。任务按人员和非人员分别选字段，非人员仍依据校验过的历史资料。执行 historicalScoreResults.test.js、scoringHistoricalSnapshots.test.js、scoringHistoricalFailurePropagation.test.js、scoringObjectTaskExport.test.js 和 scoringNotificationBatchIntegration.test.js。
- CHECK-61-P03　审核列表等四处只需人员姓名，实际取回完整人员行。沿用原组织和在职范围，只取编号和姓名。执行 auditListNames.test.js、auditHistoryAssignmentScope.test.js 和 auditTemplateSaveIntegration.test.js。
- CHECK-61-P04、P05　日历空结果仍加载目录，历史场次查询含当前清单以外的日程。无可展示日程时提前返回，有日程时只查相应历史场次。执行 calendarScheduleHistoryRead.test.js、calendarIntegration.test.js 和 authorizationIntegration.test.js，核对已取消、跨月和历史参与人。

### 2026-12-31　旧版题号、评分结果与大批量导出

- CHECK-62-P03、P07　从 0 编号的旧答案在校验时可识别，结果页却丢弃校验后的题号。整场计分先建索引又会拒绝第 0 题，累计额度也可能漏掉首题。现逐卷识别题号起点，先核对重复、缺题、可选不了解及分值，再由详情、导出、统计和汇总共用 calculateTemplateAnswer。新提交与回读原题号保持原约定。执行 scoringPrecision.test.js、scoringImmutableCalculationSnapshot.test.js、scoringActivityUnknownRatioPolicy.test.js、scoringResultsFiltering.test.js、scoringProjectionIntegration.test.js 和 scoringActivityUnknownQuotaIntegration.test.js。
- CHECK-62-P06　已保存的公示摘要在源数据版本未变时可保留旧的题数不符诊断，即使增量计分已能重读原始答卷。带该诊断且未经新版核对的摘要须重新核算。查询直接返回本次结果，后台另行刷新。其他活动不要求全量重写。管理端概览同步升级缓存版本。执行 scoringProjectionIntegration.test.js、scoringPublicationMaterializationIntegration.test.js、scoringOrgCacheIsolation.test.js 与 scoringResultsFiltering.test.js，区分公示补算和发布前只读检查。
- CHECK-62-P01、P02　明细导出先展开全部题目，最后才筛选并检查行数上限。批量答案还取回完整行并排序。改为完整校验答卷和全评条件后，先按答卷筛选、核对行数，再生成符合范围的逐题内容。批量答案只读 4 个字段。执行 scoringResultReadPerformance.test.js、scoringResponsePrivacy.test.js、scoringResultsFiltering.test.js、performanceAlgorithms.test.js 及 performance-audit.js --strict，检查乱序答案、跨模板、5 万行临界值和超限返回的精确行数。
- CHECK-62-P04　日历多场重复日程逐人扫描整场退出记录。改为先按人员归类，再由原规则核对单次、以后及全系列退出。执行 calendarExitReadReuse.test.js 和 calendarIntegration.test.js，保留历史场次与多任职名单。
- CHECK-62-P05　人事旧模板保存入口自行实现已停用响应，改用共用处理器。执行 retiredLegacyEndpoints.test.js，核对状态、返回内容和无业务写入。

### 2026-12-31　结果列表分页前重复处理整场资料

- CHECK-63-P01、P02　查询 5 条记录时，后台仍为全部 10,629 份答卷生成展示信息、区分兼任后才分页。记录、明细和计算分组还分别处理历史资料。现按完整可见范围统计兼任，按筛选后的范围排序、分页，再生成当页记录与明细。执行 scoringResultPageEquivalence.test.js、scoringResultsFiltering.test.js、scoringAssignmentParticipants.test.js 和 scoringObjectResultFilters.test.js，核对兼任在另一个部门、同分同名、跨模板、尾页、空页、无分页及对象分组。
- CHECK-63-P03、P04　大场次正常答卷不需要异常姓名索引，非全评的记录和明细列表完成计分后也不再需要保留完整题目。现只在有异常时建立姓名索引，列表保留额度统计所需的原参与编号和规则。全评判定、单份详情和逐题导出仍读取完整资料。执行 scoringResultPageEquivalence.test.js、scoringResultScopeBudget.test.js、scoringHistoricalFailurePropagation.test.js、scoringResultsFiltering.test.js、scoringPrecision.test.js、scoringCompletionPolicy.test.js 和 performance-audit.js --strict。

### 2026-12-31　全评核对、计算分组分页和待审资料转换

- CHECK-64-P01、P04　查看单份、查看被评人和查看整场曾分别维护全评核对逻辑，单份还会整行读取并排序关联答卷。现以原评分人和已校验的完成条件分组，每组建立一次应评清单，按已交答卷核销。单份和单人共用活动内的批量查询，非全评不补查。当前名单不能把先后两组未交齐的历史答卷拼成已完成。执行 scoringResultPageEquivalence.test.js、scoringResultsFiltering.test.js、scoringCompletionPolicy.test.js、scoringResultReadPerformance.test.js 和 scoringProjectionIntegration.test.js。核对名单扩员、补交、离任、改名与重新排序，逐份校验仍保留。
- CHECK-64-P02　记录和明细已按页组装，计算分组仍提前生成整场展示数据。改为先核对每个分组的可见范围、筛选、排序，再按当页组装。模板名在校验时按原顺序取首次值。执行 scoringResultReadPerformance.test.js、scoringObjectResultFilters.test.js 和 performance-audit.js --strict，覆盖首尾页、空筛选、重名、越界及总数。
- CHECK-64-P03　待审条件匹配前，先按申请筛出历史资料，再按申请重新转换一次。多个任职还会重复准备整份目录。现按每个只读请求、每个组织和申请分别准备一次提交人信息，审批条件仍按任职逐条判断。执行 auditPendingReadReuse.test.js、auditWorkflowPolicy.test.js、auditListReadReuse.test.js 和 message-performance-test.js，覆盖兼任、跨组织、旧资料分批、重试、重提及不同轮次。

### 2026-12-31　受限范围下的评分读取、审核字段和场地列表

- CHECK-65-P01、P03　结果页先校验可见答卷，又为整场任务重新校验同一批资料。进度统计还保留了完整展示数据。改为每个可见原始行只校验一次，连同未通过的记录一起标记。可见结果足以判定失败时不再处理其他记录。正常查询按原序核对剩余任务，只有可见答卷取答案和诊断，进度只保留计数和筛选字段。执行 scoringResultReadPerformance.test.js、scoringResultPageEquivalence.test.js、scoringResultsFiltering.test.js 和 scoringObjectTaskExport.test.js，区分缺少原提交资料与只缺答案，校验导出状态、全评和本人任务。
- CHECK-65-P02　待审批的轮询、列表与待办共用两张表全列查询，重复带回大字段和两组同名主键、时间。现只取这几个调用方实际需要的 16 列，主键和创建时间沿用审批步骤值。执行 auditPendingReadReuse.test.js、auditListReadReuse.test.js、auditWorkflowPolicy.test.js 和 message-performance-test.js，核对列表版本、轮次、待办名称及各任职范围。
- CHECK-65-P04、P05　我的借用、待审和管理列表在历史姓名完备时仍补查全部审批人。跨天借用还会重复核对同一条记录并格式化完整时刻。三个列表只补查缺名的审批人。日程在同一请求内逐条判断并复用，保留跨组织匿名展示和每天单独计算的分钟边界。执行 venueReadReuse.test.js、venueApprovalHistory.test.js、venueActivitySchedule.test.js、venueBookingRange.test.js 和 venueBookingListPerformance.test.js，覆盖同名、旧姓名、缺名、查询失败、跨日与秒级取整。

### 2026-12-31　评分明细、人事资料和场地待审列表的重复读取

- CHECK-66-P01　评分明细和历史答案曾取出整行，按被评人展开也重复读取计算依据中已有的身份字段。现仅取明细 5 列、列表 4 列、答案 4 列，仍从原始计分依据还原题目和身份。打开新表单和旧答卷共用活动信息转换，只解析一次定位配置，保留旧描述为空时的返回格式。执行 scoreTargetLookupIntegration.test.js、scoreFormReadOnly.test.js、scoreRecordRevisionIntegration.test.js、auditTemplateSaveIntegration.test.js，核对三种历史编号、排序、组织隔离、改分、删除后回读及对象评分。
- CHECK-66-P02　打开人事详情时，同一人的审核历史被读取两遍，当前值和待审值分别读取，不能查看审核记录时也会读取历史。改为一次读取两类资料，保留对全部待审字段的核对。只在可查看时读取一次历史，以时间和编号倒序分别找出最新本人提交与管理员维护。执行 hrPersonDetailReadReuse.test.js、hrProfileSubmissionStatus.test.js、authorizationIntegration.test.js，覆盖时间相同、无历史、停用和隐藏字段。
- CHECK-66-P03　场地列表曾取回整行并在每个动作前重复解析同一份申请人资料。列表按需查询，管理列表保留审批流程状态，每条申请复用申请人资料，各动作独立判断。执行 venueBookingListProjection.test.js、venueReadReuse.test.js、venueBookingListPerformance.test.js、venueConfigurationAuthorizationIntegration.test.js，覆盖本人借用、管理列表、跨日日程、旧资料缺失与待审流程。
- CHECK-66-P04、P05　场地待办改成实时计算后，待审列表仍逐笔检查旧通知。当前接收人没有未读通知时，原补发函数会清理这份申请在同一组织的旧待办，影响其他接收人。通过中间步骤也会连续清理两次。现读取列表不查写通知，审批提交后只清理本条借用，转入下一步时首次失败才重试一次。执行 venuePendingNotificationRead.test.js、venueBookingReuse.test.js、authorizationIntegration.test.js，核对重复打开、并发打开、跨组织、不同接收人、通过、驳回、进入下一步与清理失败。

- CHECK-66-P06　管理端每条待审申请都会重查同一成员及任职，进入流程判断又会重查一次。本组织的列表请求只在首次需要时获取当前成员与有效任职。每条申请仍核对组织、规则和流程状态，继续受最终审批权限限制。办理时先锁定记录再单独复核。执行 venueBookingReviewerReadReuse.test.js、venueLegacyApprovalCompatibility.test.js、venueConfigurationAuthorizationIntegration.test.js 和 authorizationIntegration.test.js。核对 200 份不同指定审核人、成员与管理员切换、任职失效再恢复及历史流程缺失。

## 2026-12-31 第 67 轮　并发打开多模板答卷及重复读取

- CHECK-67-P01　40 个并发请求分别打开含 4 个模板的新答卷，在隔离库三轮中分别有 13、11、13 次因 MySQL 等待队列已满而失败。原来每份问卷同时发起 8 次模板和题目查询。现在按当前组织批量读取，每份固定 2 次，按规则配置的顺序组装，保留提交事务中的版本复核。执行 scoringFormTemplatesIntegration.test.js、scoringTemplateOrgIsolation.test.js、scoringSnapshotWriteDatabaseIntegration.test.js 和 scoringSubmissionReplayIntegration.test.js。须核对题序、标题、离散分值、权重变化、缺题、不同组织、重开历史版本与并发提交回读。不得调高队列上限掩盖请求放大。
- CHECK-67-P02　审核详情、修改申请和管理进度读入附件全部 23 列，展示和编辑版本实际只需 7 列。读取当前附件时保留组织、申请、当前版本和排序条件，保留 revision_round。执行 auditDetailFileMetadata.test.js、auditDetailReadReuse.test.js、auditStepNameReadReuse.test.js 和 auditTemplateSaveIntegration.test.js。检查多附件、无附件、撤回后编辑、原件下载及签章读写仍使用各自所需的数据。
- CHECK-67-P03　按任职逐行导出时重复生成成员级任职摘要。仅在使用成员摘要时构建，导出保留各行任职和资料列。执行 hrAssignmentExportReadReuse.test.js、hrPersonDetailReadReuse.test.js 和 authorizationIntegration.test.js，覆盖多人兼任、无任职、无成员和不同资料权限。
- CHECK-67-P04　打开单份评分详情时为权重读出整套范围条件，按人查看记录又构建和排序未展示的进度表。单份只取规则、模板和权重，按人查记录时不生成进度列表。执行 scoringSingleResultRead.test.js、scoringResultReadPerformance.test.js 和 auditTemplateSaveIntegration.test.js。核对全评、未全评、旧答卷、权重及按评分人查进度，保留权限复核与相关答卷的完整性判断。
- CHECK-67-P05　同一条借用在列表展示和判断审批步骤时重复解析已保存的流程与历史。只在同一次读取中复用，按角色判断，审批操作重新核实。执行 venueBookingFlowReadReuse.test.js、venueBookingReviewerReadReuse.test.js、venueLegacyApprovalCompatibility.test.js 和 authorizationIntegration.test.js，覆盖单流程、多流程、兼任、已结束和旧记录。
- CHECK-67-P06　评分名单、打开新答卷及任务导出已读取任职关联的部门、身份和职能组，却又读取整套组织字典。现在复用同一组织的任职名称，先判断名单范围，再生成展示字段。规则中另列的身份仍按组织单独查名。执行 scoringCurrentAssignment.test.js、scoringObjectTaskExport.test.js、scoringFormTemplatesIntegration.test.js 和 scoreTargetLookupIntegration.test.js。核对兼任、空职能组、任务名单、对象活动、历史答卷和导出明细。

## 2026-12-31 第 68 轮　历史答卷与关联列表

- CHECK-68-P01　单人查看全评记录时，关联答卷逐份重复构造同一计算规则和题目。对一次读取中已完整核对的规则、条款和模板最多保留 32 组，仍按原字段结构逐份完整比较，每次都重新核对活动、人员、对象和答卷版本。不跨请求复用，不把规则标识相同当作验证成功。执行 scoringBatchPolicyRead.test.js、scoringResultCompleteness.test.js、scoringSnapshotJsonOrder.test.js、scoringSnapshotV2Normalization.test.js、scoringProjectionIntegration.test.js。应覆盖第 2 至 8 版、属性重排、规则或题目变化、同批不同人员、旧记录与新记录交错。
- CHECK-68-P02　人事资料目录重复遍历全部成员的字段权限，又为每个成员生成随后被覆盖的任职文字。表头只收集逐人判定中已允许的字段编号，个人资料仍单独筛选，保留兼容入口。执行 hrDirectoryReadReuse.test.js、authorizationIntegration.test.js、selfHrProfileApplicabilityIntegration.test.js。核对字段顺序、部分成员可见、无任职、当前值、待审核值和必填字段。
- CHECK-68-P03　首步指定审核人时读取全部流程和条件，再次查询第一步条件。只取当前组织及模板的第 1 步编号、类型和是否允许指定，再按原方式匹配全部首步条件。执行 auditFirstStepRead.test.js、auditSigningIntegration.test.js 和 auditTemplateSaveIntegration.test.js。核对新增、修改、同人兼任、后续步骤不同人员和不可指定情形。
- CHECK-68-P04　发起和编辑申请时，步骤读取默认附带全部条件，提交又单独读取条件。仅这两条流程使用无附带条件的步骤读取，保留锁定后的模板、条件复核和提交事务，预览等其他调用方仍取完整条件。执行 auditTemplateSubmissionRead.test.js、auditHistoricalRoundIntegrity.test.js、auditSigningIntegration.test.js。除减少重复查询外，核对条件来源、审批人、轮次、步骤保存、回读和失败回滚。
- CHECK-68-P05　新建和修改评分都由服务端构造生效的限制数组，旧的按整场所有人查询的分支已无调用。删除未用分支，历史展示仍保留旧规则解释。按评分人规则和整场累计两种限制继续共用本人分批读取。执行 scoringActivityUnknownRatioPolicy.test.js、scoringActivityUnknownQuotaIntegration.test.js、scoringSubmissionReplayIntegration.test.js、scoringDiscreteScoreOptions.test.js 和 scoringUnknownAnswers.test.js。覆盖无累计限制、临界值、并发占用最后额度、改分释放及旧资料回读。
- CHECK-68-P06　整组互评时，按被评人查看记录会在一次关联查询中装入过多历史答卷。按每组首份提交的大小与应评数估算总量。合计不超过 32 MiB 时沿用原查询，超过时按应评数估算每批 512 份，完成核对后再取下一批。同一评分人只查一次，单人名单超过估算时完整读取。执行 scoringResultPageEquivalence.test.js、scoringResultsFiltering.test.js、scoringSingleResultRead.test.js 及 scoreTargetLookupIntegration.test.js。核对 512 边界、跨批未完成、超大单组、完整性判断、名单排序和最终权限复核。

## CHECK-69　备份与发布目录的磁盘占用

- CHECK-69-D01　小时备份中未变化的审核附件重复占盘。附件临时包与上一份完整包核对大小和 SHA-256 后才可复用，失败时独立保留。只用独立 SQL 判断组龄，删除旧名字不能影响其余恢复点。执行 `hourlyBackup.test.js` 和隔离库 `hourlyBackupIntegration.test.js`，覆盖同大小不同内容、硬链接失败、旧组移除和附件还原。
- CHECK-69-D02　每个发布目录都展开开发资料并残留网页构建依赖，独立网页发布又跳过旧版本清理。生产同步、构建和运行按工作树分开检出。必须保留运行中、回退及授权引用版本，保护列表不可用时取消清理。执行 `productionCheckout.test.js`、`authorizationDeployment.test.js`、`deploymentAutomation.test.js`、`frontendDeployment.test.js`，在临时仓库构建网页并检查静态产物及运行依赖。


## CHECK-70　并发提交、操作记录与发布前复核

- CHECK-70-A01　模板及临时审核申请重发时使用了新的申请编号，同一请求可能误报冲突。新申请使用与操作者和请求内容关联的稳定标识。相同请求复用回执，内容改变或旧编号无法证明一致时返回冲突，回执未完成时不能认定成功。执行 `auditCreationReplay.test.js` 和 `auditTemplateSubmissionRead.test.js`，回读申请、签章与审批次数。
- CHECK-70-A02　24 人同时申请时，20 个连接被占满，身份查询、模板预读和附件检查又在等待新连接。将已借用的连接传递到上述操作，保留事务内授权与临时文件检查。执行 `auditTemplateSubmissionRead.test.js`、`auditTempUploadSecurity.test.js`，按默认连接池复测混合提交、重发、审批和逐份验签。
- CHECK-70-V01　场地创建和多步审批持锁时二次借连接，32 路并发会阻塞。新旧入口均复用已有连接，提交后先释放连接再清理待办。审批人缺少姓名快照时必须按审批组织和人员编号成对补查，日程和列表同样处理，错组不得补名。执行 `venueBookingFlowReadReuse.test.js`、`venueBookingReviewerReadReuse.test.js`、`venueReadReuse.test.js`、`venueLegacyApprovalCompatibility.test.js` 和 `scripts/tenant-sql-audit.js`，复测同一时段冲突与两步审批。
- CHECK-70-L01　相同追踪号与多行操作记录并发写入时，唯一索引争用可能使整个批次回滚。只在 MySQL 明确报告死锁后按原参数重试一次，持续失败交回队列报告。详情按版本编码，校验原始值后才解码，原始大小限制、旧对象与未知字段保持不变。执行 `operationDetailCodec.test.js`、`operationLedger.test.js`、`operationLedgerIntegration.test.js` 和 `operationPipelineIntegration.test.js`，检查跨组织查询、篡改、批次重发和旧行回读。
- CHECK-70-L02　固定长期保存所有流水会挤占业务写入空间。普通接口与交互轨迹保留 7 天，重要日志根据数据库、备份和应用目录的实际最小余量保留 7 至 90 天。清理已有表时排除仍被授权判定、验签、人员合并及迁移使用的业务事实。执行日志期限单测与隔离库测试，检查分批上限、低空间、无法测量及备份期间的短暂波动。
- CHECK-70-U01　引入操作记录 Behavior 后，原脚本把并列多个 Behavior 当作未注册。按实际 Page 顶层声明、导入和数组成员检查，不能把字符串或注释误认为有效引用。执行 `node scripts/org-lifecycle-audit.js --strict --self-test`。门户加载态使用两端已有通用组件，执行 `node scripts/loading-interface-audit.js`。


- CHECK-70-L03　口令、权限与人事旧事件可能重复保存资料或权限内容。敏感操作按服务端核实的操作者、目标、操作类型与结果记载，禁止复制请求正文、IP、权限明细与资料原值，未经确认的目标不能写成实际访问。网关敏感访问日志只输出时间、状态与追踪号。执行 `operationAudit.test.js`、`operationPipelineIntegration.test.js`、`adminPermissionPrivacy.test.js`、`operationLogPolicy.test.js`，用 Nginx 和 logrotate 分别检查配置。
- CHECK-70-H01　多人首次提交资料时，空记录和字段值索引的间隙锁可相互等待，后续重提也会受影响。仅本人提交、管理员整份保存和审批使用当前事务的读已提交级别，仍锁定人员、权限、模板及已有资料，失败不能污染后续借用。执行 `hrProfileTransaction.test.js`、`selfHrProfileApplicabilityIntegration.test.js`，复测 32 人首填、重提、并发审批与同一连接交替使用。
- CHECK-70-O01　两个管理员同时新建同名组织时，后写入的唯一约束错误曾显示成通用失败。只将对应组织名称冲突映射为已有重名提示。复制目录逐项查询导致重复取数，按权限复核后批量读回。执行 `organizationManagementIntegration.test.js` 和 `organizationConfigBatchIntegration.test.js`，同时复核同名创建、授权版本冲突、复制顺序和跨组织隔离。
- CHECK-70-S01　首页打开评分目录时，持事务锁却又借连接读取时间设置。改用同一连接，四种目录用途分别测试。执行 `scoringObjectTaskExport.test.js`，复测 24 路管理员请求和 20 个连接的混合负载。
- CHECK-70-C01　多人同时保存日历，或组织日历写入与评分和目录并发时，先锁人员再等待组织会与先锁组织的写入形成循环。需要加锁的身份查询预先锁定同一组织，复制流程先按序锁组织再锁账号。日历个人目录仅查必要成员，通讯录从组织成员表查询，定向规则只锁所选成员。执行 `calendarIntegration.test.js`、`contactDirectoryIntegration.test.js`、`organizationConfigBatchIntegration.test.js`，按业务状态核对评分和日程回读，不能只数 HTTP 200。
- CHECK-70-M01　同时打开首页的每人两路消息读取可能超过 8 个计算和 64 个等待名额。5 条消息读取在解析正文和认证前有界排队，出队再核实身份与版本。账号安全页的两项读取改为顺序取用，防止连接池排队溢出。执行 `messageReadQueue.test.js`、`adminSecurityNoAccount.test.js`，核对 128 个用户、排队期间退出、断线及权限变化。
- CHECK-70-M02　首页长时间停留时，两端每小时原本自动读取 120 轮通知与待办。仅主页分段降低频率，连续一小时共 21 轮。独立消息中心、权限复核、回前台和主动刷新保留原有行为。执行 `portalAuthorizationRequests.test.js`、`messageCenter.test.js` 和网页 `message-scope.spec.js` 的门户轮询用例。


- CHECK-70-O02　同一账号同时打开组织复制和保存部门时，旧复制流程持有账号等待组织，另一事务持有组织等待账号。复制也按组织排序、再锁账号和批次，执行 `organizationConfigBatchIntegration.test.js` 和 `authorizationActorLockOrder.test.js`，覆盖双向复制及同账号双端并发。
- CHECK-70-C02　仅调整日程写入仍可能在 64 次交叉读写中有 32 次失败。加锁读取也必须遵守同样的组织顺序。不同组织的通讯录规则不应锁住无关人员。执行 `authorizationActorLockOrder.test.js`、`calendarIntegration.test.js` 和 `contactDirectoryIntegration.test.js`，持有错组人员和同组织未被点名人员的行锁，检查规则仍可保存和启停。

- CHECK-70-S02　同活动集中交卷时，重复加锁查询活动和身份拖长等待，超过 8 秒后正常请求也可能被拒绝。提交和改分在同一事务内复用已锁定的活动与身份，逐一核对账户、组织、本人、会话、角色与目标，取规则后重验到期时间。队列等待最长 12 秒，保留断线取消。执行 `scoringLockedActor.test.js`、`scoringSnapshotWriteSafety.test.js`、`scoreRecordRevisionIntegration.test.js` 及双进程混合提交测试，检查答卷、版本、日志、跨进程回读和 15 秒客户端时限。不可用延长客户端超时或重试掩盖失败。
- CHECK-70-A03　多人查看带签章的申请详情时，只读请求也排他锁住组织，审批和查询互相等待。详情读取前和返回前各取一次独立授权快照，复核申请、步骤、附件和签章是否变化；操作权限和写事务保持原有复核。执行 `auditDetailAuthorizationRounds.test.js`、`auditDetailReadReuse.test.js`、`auditDetailFileMetadata.test.js`，交叉验证 40 人审批和 80 份签章验签，同时记录审批与详情各自耗时。

- CHECK-70-L04　不支持的日志版本曾把内部代号放入异常消息。读取拒绝未知格式，代号只留在异常的 code 字段，消息为空。执行 `operationDetailCodec.test.js`、`node scripts/user-visible-copy-audit.js --strict`。
- CHECK-70-U01　导航栏测试把组件的所有依赖都模拟成品牌名，新增的操作记录模块无法初始化，布局测量前就失败。以真实组件路径解析依赖，保留标题单行、无遮挡、返回键与胶囊间距断言。执行 `node scripts/ui-navbar-test.js` 与 `web/tests/e2e/navigation-spacing.spec.js` 三档浏览器测试。

- CHECK-70-U02　工作台和场地页同时安装操作记录与页面生命周期 Behavior 后，旧导航检查只认数组中唯一的 Behavior，误判页面没有处理顶栏高度。导航与组织生命周期检查共用 `scripts/lib/registeredPageBehavior.js`，核对实际导入、顶层 Page 注册及旋转回调。执行 `node scripts/native-navigation-test.js` 和 `node scripts/org-lifecycle-audit.js --strict --self-test`，确认错误引用、遗漏、重复注册仍会被拒绝。

- CHECK-70-S03　评分管理目录共用读取函数后，旧检查仍匹配调用代码里的固定文本，不能判断重新进入结果时是否确实请求了复用。执行 `scoringFrontendBatchContract.test.js` 时用真实管理工作台分别验证嵌入与独立模式，首次读取、切回页签和重新刷新依次要求不复用、复用、不复用。再运行 `scoringResultDashboardMini.test.js` 核对实际读取和权限变化。

- CHECK-70-S04　“不了解”整场上限测试只搜索路由是否含有共享锁语句，遗漏了真正锁定活动的实现。检查首交、改分和上限维护在同一活动行上获得独占锁，再检查同一事务重新读取上限和累计答卷的次序。执行 `scoringActivityUnknownRatioPolicy.test.js`、`scoringLockedActor.test.js`、`scoringSubmissionReplayIntegration.test.js`。运行隔离用例前确认测试库可创建触发器且启用锁等待统计，不能把测试基础条件错误归为权限或评分失败。

- CHECK-70-D01　生产稀疏检出清单先列出网页资源脚本时，旧测试把文件名首次出现的位置视为调用位置。执行 `webAssetRetention.test.js` 核对实际命令次序为网页构建、保留旧资源、移除构建依赖、开放目录权限，同时保留 8 轮发布、最多 5 代和拒绝目录越界的验证。


### CHECK-79-M01　首页漏掉整组待办，提示无法辨认出错栏目

- 2026-12-31 生产版 `f5175e2c` 把待审查询从整行改为列清单，其中 `ass.scope_type` 只在部分库存在。生产库报 1054，空待审也会失败。角色聚合捕获异常后仍返回 HTTP 200，页面只提示组织内容加载失败。新建测试库有这列，模拟查询的列断言也没有执行真实 SQL。
- 查询按列是否存在保留旧值或投影空值，资格仍以步骤条件快照核验。消息部分读取失败时操作流水记 `partial`，缺列记固定分类，禁止写入查询原文。首页和消息中心按待办、通知分别提示。
- 执行 `auditTemplateSaveIntegration.test.js`，在专用临时库先验证有旧列，再移除三列并清除表结构缓存。断言首页 `listTodos` 的 `partial=false`、失败组织为空、待办编号正确，核对计数、审核列表、未读和撤权。执行 `auditPendingReadReuse.test.js`、`todoReadReuse.test.js`、`auditImmutableAuthorization.test.js`、`operationAudit.test.js`、`crossOrgMessageRoutes.test.js`、`messageCenter.test.js`、网页 `message-scope.spec.js` 和 `notification-paging.spec.js`。发布前用生产表结构只读验证查询，发布后复核真实消息读取状态，不能以 HTTP 200 代替完整性检查。
