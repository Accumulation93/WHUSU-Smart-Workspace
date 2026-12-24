# 考核评分客观数据录入场景

独立前端逻辑设计记录。两端使用同一套业务数据和语料键。下表是语言 Agent 写作和实施 Agent 接线所需的场景说明，不是界面文字。键名对应 objectiveScoring.js，最终语料和放行状态由语言 Agent 另行记录。

## 路径与可用性

- 两端共用同级页签 objective。业务区按 scoring、objective、results、meritList 排列，管理区按 activities、templates、rules、objective、results、publications 排列。保留其他页签原有可见条件和相对顺序。选中即在当前页签下显示内容，禁止额外启动按钮、外层目录弹窗、页面跳转和独立路由。
- 小程序业务区复用 `miniprogram/subpackages/workspace/pages/home/home.js` 的 SUB_APP_USER_TABS、rebuildUserTabs 和 switchUserTab。管理区复用 `adminWorkbenchBehavior.js` 的 visibleTabs 和 `adminWorkbenchContent.wxml`。两处只在当前选中区域挂载内联组件，保留页面原有标题和页签。长列表分页由当前滚动宿主继续触发，注意原有 onReachBottom 的转发。确认框、选择器与键盘状态由所在页面接收，退出后释放滚动锁。
- 网页业务区在 `ScoringTasksView.vue` 与 `ScoringPublication.vue` 的现有页签组显示对应内容，避免公示和评优面板接管客观数据。管理区由 `AdminConsoleView.vue` 在 rules 与 results 之间显示相同组件 `ObjectiveScoring.vue`。保留编辑、预览、消息和确认的局部交互。切换页签不改变浏览器路由。
- `AuthorizedManagementTabs.vue` 可能只渲染管理区。指定导入人无主观任务、缺少规则管理权或主观活动目录为空时，仍应能从当前可用区域直接访问 objective。若它是唯一可用页签则直接选中。页签可见不授予创建、修改、删除或导入权限，依照服务端各项权限分别显示操作。让 listObjectiveScoreItems 可独立请求，避免只有选中页签后才加载决定该页签是否可见的数据。
- 切到 objective 后只显示一组活动选择器，来源为当前身份的 listObjectiveScoreItems 授权目录。原活动仅在目录包含它时作为初选。目录失败仍能重试，活动为空仍能展示空状态。切回其他页签恢复各自活动和筛选，保存或导入成功后重新读取关联结果。离开期间的旧请求不得覆盖新会话。正在提交时防止重复操作，选择文件后返回原有页签和项目。
- 业务区面向本人分派的项目，保留已锁定项目供查阅。管理区展示服务端允许管理或本人负责导入的项目，确保只进入管理区的指定管理员仍能导入。两端同样区分 canManage 与 canImport，锁定后只读。
- 活动配置使用 scoring-activity-select。导入人单选复用 personnel-picker，有效岗位使用 assignment，超级管理员使用 person。岗位目标多选仍按 assignmentId，非人员对象用 scoring-object-picker。网页使用对应的 ScoringActivitySelect、PersonnelPicker 和 ScoringObjectPicker。对象说明要让同名者可分辨，组织、岗位和职能组来自授权选项，全链路排除学号。
- 业务卡片使用蓝色玻璃样式。标签与数值用可换行的气泡分组，动作与整卡事件隔离。短表单内联，项目列表和预览沿页面自然滚动。使用共享选择器、项目自定义消息框和确认框，叠窗前结束输入焦点并收起键盘。手机、Pad 竖屏和横屏均需验证长文本、末项和底部操作。未实际操作前不能视为现场通过。

## 场景与语料映射

| 键或功能 | 使用者、位置与触发 | 已发生的事实、下一步和相邻控件 |
| --- | --- | --- |
| title、activity、chooseActivity | 规则管理者、指定岗位或指定超级管理员选中同级页签 | 两端业务区和管理区页签均采用 title。myImports 仅用于描述本人负责的集合，不再作为独立启动按钮。切换活动后清空旧活动的选项和预览。 |
| openImport、currentScore | 小程序项目卡片触发 openScores | 指定导入人且项目未锁定使用 openImport。此时仅加载本项分数列表，接下来可下载模板或选择文件，尚未选择文件或提交。只有查看权限或已锁定时使用 currentScore，分数可读，不能导入。无对象则提示 noTargets 并停留目录。 |
| backToList、cancel | 小程序分数列表、预览和编辑页 | 非预览分数列表的 cancel 方法使用 backToList，回到当前活动目录，查看和可导入状态一致。预览中的 discardPreview 使用 cancel，撤销本次预览并回到本项分数列表。编辑表单的 cancel 仍表示放弃编辑。三者均不写入。 |
| download、chooseFile、currentScore | 网页项目卡片直接操作 | 有导入权且活动和项目都未锁定时直接展示两个文件操作。inspect 打开只读分数对话框，关闭回目录。选择文件后单独打开预览对话框，取消时回到目录。无需再设置小程序式二级导入入口。 |
| loading、refresh、retry、loadFailed、noAssignments、noItems | 目录请求中、读取失败或成功返回空集合 | 加载失败可重试，不能冒充空集合。无管理权且无分派的人没有录入任务。可管理的空活动旁提供创建入口。 |
| progress(count,total)、targetCount(total)、locked | 单项卡片，展示 importedCount、targetCount 及发布状态 | 已有值数量含零分。相邻展示项目名、权重、导入人。发布锁定后不再允许写入。 |
| create、edit、save、cancel、itemName、itemPlaceholder、invalidItem、duplicateName | 管理者新建或编辑本活动的评分项 | 名称去首尾空格后 1 至 60 字符，同一活动不能建立同名项目。修改沿用 itemId，取消不写入。 |
| weight、weightHint、invalidWeight | 管理者编辑项目权重 | 初值为 1，取值大于 0 且不超过 10000，最多三位小数。改权重后用已有分值重算。 |
| importer、member、chooseImporter | 管理者在小程序编辑区或网页 ObjectiveScoreEditor 中选择 assignment | 普通成员和通过岗位获得管理权限的管理员均在此选择。候选是能访问本次活动的有效成员岗位，单选后提交 assignmentId。同一人的其他岗位不继承这次指定。切换类别清空原选择。 |
| admin、chooseImporter | 管理者选择 admin | 仅限服务端返回的有效超级管理员，保存其有效授权记录编号。一般授权管理员应在 member 类别选择对应岗位。管理权本身不授予导入权。 |
| invalidImporter | 编辑时未选择导入人或保存时原选择已失效 | 管理者需重新核对类型并选择有效人选。 |
| noImporters | 当前导入人类型的候选集合成功返回且为空 | 管理者可以改选另一类别。请求失败时用读取失败提示。 |
| importerUnavailable | 已配置项目的 importerLabel 为空 | 卡片保留 importer 字段标签，值用简短的不可用状态，避免失去指代。仅有管理权且未锁定者可以编辑。 |
| scope、allTargets、selectedTargets、chooseTargets、invalidScope、noTargets | 管理者编辑活动内适用范围 | all 用活动全部目标，selected 至少一个目标。getObjectiveScoreOptions 返回有效的目标 ID。没有候选时不得保存无效范围。 |
| scopeConfirm(name,removedCount)、confirmScope | 管理者保存已导入项目且排除原有对象 | 明示已存分数将被移除的数量。取消保留草稿，确认后按原版本保存。与导入时留空保留旧值的行为区分。 |
| remove、deleteConfirm(name)、confirmDelete | 管理者从已有项目发起删除 | 指出具体项目和该项已有分数将一起删除。取消不写，确认后 deleteObjectiveScoreItem 携带活动、项目与版本。 |
| download、templateName(name)、targetCode、targetLabel、score、downloadFailed | 指定导入人在授权项目下载 CSV 模板 | 通过 getObjectiveScoreOptions 传 itemId，仅取得该项范围。按目标 ID、说明、待填分数三列生成。模板名含扩展名，工具追加扩展名时避免重复。失败仍可重试。 |
| chooseFile、fileHint、singleSheet、invalidTable、previewFailed | 指定导入人选择 CSV 或单工作表 XLSX | CSV 本地读取，XLSX 使用 parseObjectiveScoreFile 单独核权，不能要求通用人事或评分模板管理权。多表、表头错误或无有效分数均不得提交，修正后重选。主动取消不发请求。 |
| invalidRow(rowNumber)、duplicateRow(rowNumber)、outOfScope(rowNumber) | 文件校验失败 | 依据源表行定位错误，检查目标 ID、重复与范围。分值 0 至 1000000，最多三位小数。空白和未列出的对象保留原值，0 是有效分值。任一非法记录阻止整单落库。 |
| preview、currentScore、incomingScore、importConfirm(name,count,overwrittenCount)、confirmImport、confirmReplace | 指定导入人预览并确认 | 先以 confirm=false 请求服务端校验，在项目名下比较已有值和本次值。按服务端统计显示有效行与覆盖数量，空白不会移除已有分数。取消不写，确认时锁定同一项目、版本、数据并传 confirm=true。 |
| changed、forbidden、unavailable | 操作时发现版本过期、身份失效、对象或项目不可用 | 失效预览不能继续提交。刷新后重新选择或核对当前岗位。组织或角色切换时丢弃上一个身份的返回数据。 |
| saveFailed、importFailed、deleteFailed | 对应写操作被明确拒绝 | 提示具体原因。可修正的表单保留原输入，再由本人决定是否重试。 |
| saveUnknown、importUnknown、deleteUnknown | 请求已发出但未能确认服务端写入结果 | 先查目录、版本和目标现值，不自动再次提交。 |
| saved、imported、deleted、saveRefreshFailed、importRefreshFailed、deleteRefreshFailed | 写入得到成功响应后回读目录和当前分值 | 区分刷新成功和仅刷新失败。刷新失败只重读，不要求重新执行已成功操作。 |
| missing、missingResult、resultHint、weightedScore、currentScore、weight | 有结果查看权限的人打开某一被评目标 | 目标详情中单独展示适用客观项、原值、权重和贡献值。missing 表示该项没有分数，missingResult 表示因缺少适用项而无总分。不把导入人计入主观评分人数或生成主观评分记录。 |

## 核验依据与待执行测试

在两端分别检查业务页签、管理页签、仅有指定导入任务的岗位及仅有导入任务的管理身份。验证无主观任务、主观活动读取失败、目录重试、切换活动与页签、首尾页签完整可见、滚过第 60 行、选择文件返回和导入后结果刷新。页面栈与浏览器路由保持原值。确认不再出现原独立入口、重复活动选择器或整页目录弹窗。

管理端结果对应 `web/src/components/AdminResultPanel.vue` 的 state.target 和小程序 resultBehavior。已有总分逻辑在 `server/src/modules/scoring/utils/scoreCalc.js` 中累计各项贡献并检查缺项。目标明细应读取服务端计算结果。仅有客观项时，即便主观评分人列表为空也应显示该项。

测试需包含指定岗位与管理员各自导入、同人切换到未授权岗位、跨组织拒绝、重名对象、零分、留空、重复行、末行无效整单不写、覆盖后回读、缩减范围、并发冲突、发布锁定、删除后重算及两端一致性。示例采用同一项先录入 60 再录入 80，最终该项为 80。另一个目标留空时保留其上次值。此处仅记录设计，不代表实施、语言复核或设备验收已经完成。
