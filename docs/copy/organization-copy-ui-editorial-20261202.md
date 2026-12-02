# 组织间复制界面文案审稿（2026-12-02）

独立语言审阅：`copy_ui_language_review`。独立场景设计：`copy_ui_design_review`。用户已确认本批结构和精简按钮方案；以下记录语言 Agent 的已放行定稿，不代表修改后界面已验收。

| 语料键 | 定稿 | 使用范围 |
| --- | --- | --- |
| batch.selectVisible / selectGroup | 全选 | 当前筛选结果 / 当前类别内的筛选结果 |
| batch.clearVisible / clearGroup | 取消全选 | 仅取消上述范围的选择 |
| batch.clearSelection | 清空已选 | 清除全部已选，包含筛选外项目 |
| batch.visibleSelectionHelp | 全选仅限当前结果 | 有筛选时在工具区独立显示 |
| batch.confirmShare | 确认分享 | 分享弹窗标题及确认按钮，复用既有文案 |
| batch.configurations | 本批配置 | 独立配置分区，复用既有文案 |
| batch.recipients | 接收组织 | 独立组织分区，复用既有文案 |
| text.revoke | 撤销分享 | 撤销弹窗标题及执行按钮，复用既有文案 |
| batch.revokeNotice | 撤销后，接收组织将无法再复制这批配置。已复制的配置不受影响。 | 撤销弹窗的独立后果说明 |
| batch.expandCategory(name) | 展开 + name | 类别展开无障碍名称 |
| batch.collapseCategory(name) | 收起 + name | 类别收起无障碍名称 |
| batch.expandConfiguration(name) | 查看 + name | 配置展开无障碍名称 |
| batch.collapseConfiguration(name) | 收起 + name | 配置收起无障碍名称 |

取消沿用已有“取消”，计数沿用 itemCount / organizationCount。配置名和组织名保持真实业务原文，分别逐项显示，不拼为顿号长句。批次入口保留“展开配置／收起配置”；内部类别与配置名称整行配方向箭头，无需每层增加重复按钮。加载、空态、成功与失败沿用原场景已审文案，不由实施 Agent 添加或改写。

语言 Agent 已核实“取消当前结果”和“清空全部已选”是两个不同操作；短按钮必须与实际范围一致。实际界面复核及三档截图结果另行记录。

## 实施后独立语言复核

2026-12-02，`copy_ui_language_review` 复核共享语言源、两端模板与选择方法，并逐张查看网页三档分享确认、撤销确认、三级展开共 9 张截图，另查看手机宽度接收组织选择截图。截图来源为 `web/test-results-copy-ui-final-20261202/` 与 `web/test-results-copy-ui-tree-20261202/`，不是实体设备证据。

- 本批短按钮、分区标题、配置与组织数量、确认及取消按钮、撤销后果说明与定稿一致，语言复核通过。分享清单与组织清单分开逐项呈现，没有恢复名称顿号长串；撤销后果准确区分尚未复制与已经复制的配置。
- 已核对“全选／取消全选”只作用当前结果，“清空已选”覆盖全部已选；搜索时范围说明独立显示。类别行已有类别名与数量，内部配置名称与具体内容分层，未增加冗长重复按钮。加载、空态与异常仍复用既有语料。
- 小程序已核对源码引用与动作范围，本次未查看微信原生截图；实体手机、Pad 现场显示及手势未在本次语言审查中验证。不得将网页截图审稿写成这些设备的验收结果。
- 另发现存量文案候选：周期占用详情的“重复方式：每月、4 日”将周期和日期拼成顿号并列，表达不够自然。此处不属于本批新增语料，未擅自修改；应提交下一批确认，再按真实周期语义独立改写，不能批量替换顿号。

## 分享准备直接进入弹窗（后续纠正）

用户指出分享准备仍呈现为另一界面，接收组织选择过于简陋。本次结构改为：点击分享即打开编辑弹窗，保留背景列表；接收组织使用带标题的标准选择框，打开独立搜索多选弹窗。内层取消不写回，确认仅回填草稿；外层确认分享才提交一次请求，不再增加第二次分享确认。本节替代前文“页面分享准备、再弹出确认”的适用场景，不改变撤销分享。

| 语料键（configurationCopy 下） | 定稿 | 使用位置与范围 |
| --- | --- | --- |
| share | 分享配置 | 外层编辑弹窗标题，复用 |
| batch.configurations / batch.recipients | 本批配置 / 接收组织 | 外层两个独立分区，复用 |
| choose | 请选择 | 空选择框，必须紧邻“接收组织”字段标题，复用 |
| batch.selectedOrganizations(count) | 已选 {count} 个接收组织 | 外层已确认数量或内层当前草稿数量，分别取各自集合，复用 |
| batch.recipients | 接收组织 | 内层选择弹窗标题；由入口、搜索及多选内容明确选择场景，复用 |
| personnelPicker.confirm（共享 personnelPicker 源） | 确认 | 内层底栏，只回填选择，不提交分享，显式复用 |
| batch.searchOrganizations | 搜索接收组织 | 内层搜索框，复用 |
| batch.selectVisible / batch.clearVisible | 全选 / 取消全选 | 当前搜索结果范围，复用 |
| batch.clearSelection | 清空已选 | 内层全部草稿选择，包含搜索外组织，复用 |
| batch.visibleSelectionHelp | 全选仅限当前结果 | 搜索生效时独立范围说明，复用 |
| batch.confirmShare | 确认分享 | 外层底栏唯一分享提交动作，复用 |

两层取消均复用 `authorization.cancel`“取消”。已选组织名逐条显示，不拼进选择框、不附在按钮文字后。空态复用 `batch.emptyOrganizationSearch`，校验复用 `batch.chooseOrganizations`，加载、请求结果及数量上限继续使用对应既有键；不得将“请先选择接收组织。”的校验句用于常驻字段占位。允许内层确认清空外层选择，是否可分享仍由外层校验决定。

语言复核后无需新增运行语料，已撤回本次拟增的两个键。`common` 没有中性确认键；`personnelPicker.confirm` 的真实含义是确认选择并回填，与本次内层动作一致，允许显式复用，不是按相同字面值自动改绑。外层分享仍使用专门的 `batch.confirmShare`。本节全部引用放行，实际界面复核待实施截图，不以这份定稿代表原生或实体设备验收。

### 新弹窗实施后语言复核

独立语言 Agent 已逐张查看 `C:/Users/18667/AppData/Local/Temp/whusu-copy-dialog-browser-20261202/` 中三档共 12 张实际网页截图：`copy-share-editor.png`、`copy-share-selected-bottom.png`、`copy-organizations-bottom.png`、`copy-batch-recipients.png` 各三张；同时核对两端模板引用。

此次语言复核通过：外层标题“分享配置”，配置和接收组织分区明确；空字段“请选择”和已选数量都有接收组织标题，不用长名单替代按钮。内层标题“接收组织”，搜索、取消全选、清空已选、草稿数量及“取消／确认”均使用批准文案；外层仍为“取消／确认分享”，两种确认没有混用。配置名称、类别及组织名称分别呈现，英文长名称为测试业务数据，不属于新增系统语料。搜索生效时的范围说明已核对模板引用，当前截图没有该筛选状态，不把引用核对写成视觉确认。

本次仅确认网页截图和源引用，不代表微信原生或实体手机、Pad 已验收；小程序 WXSS 投影若另行提供，仍只作为浏览器证据。

随后逐张补看 `C:/Users/18667/AppData/Local/Temp/whusu-copy-dialog-final-20261202/` 中 `native-copy-empty.png`、`native-copy-selected.png`、`native-copy-organizations.png` 各三档，共 9 张小程序 WXSS 浏览器投影。标题、选择摘要、两个分区及“确认／确认分享”用词符合定稿，组织名称保持独立列表。但这组投影的三个状态、三档底栏均把两个按钮纵向堆在左侧，已交设计和实施 Agent 核实投影夹具与实际样式；不能据此认定布局通过。此处只放行文字及语义，不放行该底栏显示，也不将 WXSS 投影称为微信原生或实体设备验收。

底栏问题随后核实为页面缺少双列定义，根 Agent 在本页增加局部双列及等宽按钮规则，没有修改全局样式。独立语言 Agent 再逐张查看 `C:/Users/18667/AppData/Local/Temp/whusu-copy-dialog-correction-20261202/` 中同名三种状态、三档共 9 张修正投影，确认先前的左侧纵向堆叠已消失；两按钮同行、文字完整居中，“确认”和“确认分享”仍准确区分动作，配置与组织分区、已选数量及名单未因修正混淆。先前记录保留，当前截图显示问题已修正，语言复核通过。根 Agent 报告对应 9 项专项通过，本 Agent 未独立重跑；这些仍是浏览器投影，微信原生与实体设备未在本次审阅中验证。

## 配置详情统一字段表（后续追加，实施前放行）

用户要求分享来源提供明确详情入口，各配置的展开内容用字段表、条件组及值列表展示，不把完整配置压成文字段落。语言 Agent 已读取 `shared/organizationCopyPresentation.js`、共享语料及评分、身份字典适配器，放行以下显式复用；本次不新增运行语料，也不修改服务端副本。

以下 `text` 指 `authorization.configurationCopy`，`ui` 指 `authorization`。字段名、名称及用户填写说明是业务数据，保持原文；新结构直接读取原始 payload 和 references，禁止拆分已拼接的 `lines`、`summaryRow`、`conditionGroup` 或 `scoreRange`。

| 场景 | 已放行引用与定稿 | 使用限制 |
| --- | --- | --- |
| 明确详情动作 | `text.open` 查看详情；`text.batch.collapse` 收起配置 | 固定可见短按钮；无障碍名沿用 `expandConfiguration(name)` / `collapseConfiguration(name)`，与选择/分享事件分开 |
| 名称、说明与所属信息 | `ui.fieldLabels.name` 名称；`text.description` 说明；`text.sourceDepartment` 来源部门 | 字典本身即使只有名称也有字段表；说明在独立单元格，不能杜撰未提供的信息 |
| 身份类别适用性质 | `identityNatureRelations.applicableNatures` 适用的工作角色性质 | 有 `natureReferences` 时逐项显示 name；明确空数组用 `pending` 待配置；历史缺字段用 `natureMissing` 未记录工作角色性质，不能当成全部 |
| 条件组 | `ui.alternativeGroup(index)` 条件组 N | 独立组标题，组内按维度逐行；不能调用 `conditionGroup(index, '')` 制造孤立冒号 |
| 条件维度 | `text.referenceKinds.department/identity/workGroup/nature/person/assignments` | 部门、身份类别、职能组、工作角色性质、人员、审批工作角色各对应真实字段，不将自然人假称工作角色 |
| 相同及不限性质 | `identityNatureRelations.directorySameNature` / `calendarSameNature`；`legacyScope` 不限工作角色性质 | 仅对应真实 sameNature 或明确不限语义；其他维度继续使用原 `sameAsApplicant/Viewer/Organizer`、`all` |
| 本人或指定对象 | `text.self` 本人；`text.submitter` 申请人本人；引用名称列表 | 本人值在人员字段内，指定对象逐项展示，不从姓名推断不存在的岗位资料 |
| 评分每题 | `text.question(index)` 第 N 题 | 作为每题表格标题，真实顺序不变 |
| 评分六行 | `generated/subpackages/scoring/pages/admin/modules/templateBehavior` 的 `copy_1af596e2ba` 题目内容、`copy_fd0da10351` 分值说明、`copy_e24b33ba5f` 最低分、`copy_4366ed3bb6` 起始分、`copy_8ca6566932` 最高分、`copy_4b62966880` 分值间隔 | 显式复用同一评分题目模型的标签；`scoreLabel` 不是评分标准，不能改名；数字直接取六个对应字段 |
| 重复方式及日期 | `text.cycle` 重复方式；`text.cycles` 周期名；`ui.fieldLabels.cycleValues` 重复日期与范围 | 周期名独立为值；星期、月日或年日期逐项使用 `weekdays/monthDay/yearDays`，不再拼成“每月、4 日” |
| 日内时段 | `text.dailyTime` 每日时间；`text.timeRange(start,end)` | 使用真实规则时刻，保持分钟精度 |
| 生效时间 | `ui.conditions` 生效时间；`text.periodRange/periodCount/unlimitedPeriod` | 完整句允许保留在对应表格单元格，禁止按中文冒号反拆标签；不限与次数、日期范围须匹配真实模式 |
| 细分生效字段 | `generated/subpackages/venue/pages/venueManage/venueManage` 的 `copy_31b34bfc08` 开始日期、`copy_9bec99c980` 结束日期、`copy_2b4cce7bb9` 开始时间、`copy_2bd6adcbb9` 结束时间、`copy_eb5f7de0a2` 重复次数 | 如采用细分行，必须从相应原始字段取得值；不把日期/时刻字段与借用实际发生时间混淆 |
| 历史间隔重复 | `text.legacyRepeat` 完整句 | 只对应旧 repeat 模式，放在规则值单元格，不反拆句子 |

流程设置、操作、是否允许指定、审批方式、可见资料项、角色能力等继续逐行使用现有 `text` 对应标签和状态值。组间条件关系可用 `ui.betweenGroups`，但没有核对同一岗位匹配的规则不得滥用 `ui.withinGroup`。空字段按实际可选性省略或使用该领域已审空态，不新增泛化“无”或用“全部”掩盖缺失。

旧 `draftNotice`、`windowNotice`、`activationNotice` 及要求核对副本的说明与目前直接复制流程不符，不能借统一详情重新显示。此表是实施前语言放行；实际新详情、折叠状态、手机及 Pad 文案完整性仍待实施后复核。

### 统一详情实施后代表性截图复核

独立语言 Agent 在 `C:/Users/18667/AppData/Local/Temp/whusu-copy-detail-browser-20261202/` 查看以下 5 张代表性截图，未操作桌面：

- `organization-copy-sharing--f3190-with-independent-disclosure-phone/configuration-approval-table.png`：审核说明、发起条件组、部门及性质、步骤操作和是否允许重新指定分别进入字段表，语义正确。
- `organization-copy-sharing--f3190-with-independent-disclosure-tablet/configuration-scoring-table.png`：评分题目、分值说明和 4 个数值分别有准确标签；同图周期规则的每月、4 日、每日时间和生效次数分别呈现，没有恢复旧的顿号串。
- `organization-copy-sharing--f3190-with-independent-disclosure-computer/configuration-batch-tables.png`：批次、类别、配置名称与字段详情层次分开，审核、评分、周期规则、权限角色及身份类别均使用同一字段结构；接收组织独立显示。
- `organization-copy-sharing--f3190-with-independent-disclosure-phone/configuration-expanded-bottom.png`：权限列表、身份名称与适用性质和接收组织无语义混淆，收起配置及确认分享均沿用批准文案。
- `organization-copy-native-c-bb65d-ng-values-and-tags-complete-tablet/native-configuration-table.png`：小程序 WXSS 浏览器投影中的审批条件组、本人、全部、不限性质及操作标签符合定稿。

上述范围的最终语言复核通过，没有新增文案缺口。根 Agent 正收紧手机字段单元格横向留白，解决截图中“工作角色性质”等标签的孤字换行；本次语言结论不替代这项后续布局复验，也不宣称已检查所有配置及状态。108 项浏览器通过由根 Agent 报告，本 Agent 未重跑；WXSS 投影不是微信原生，实体手机与 Pad 未在本次审阅中验证。

### 分享配置页签的源卡片详情入口（遗漏纠正）

此前代表性截图主要覆盖分享弹窗与批次详情，不能证明“分享配置”页签下的源配置卡片已有详情入口。本次明确将入口直接放在每张源配置卡片上，打开本卡片的统一字段详情，无需先进入分享弹窗。

独立语言审核放行原样复用：收起态可见按钮用 `configurationCopy.open`“查看详情”，展开态用 `configurationCopy.batch.collapse`“收起配置”；无障碍名称分别用 `batch.expandConfiguration(name)`“查看 + 配置名称”和 `batch.collapseConfiguration(name)`“收起 + 配置名称”，名称取当前卡片的真实业务名称。这里仍是查看或收起同一份配置，语义与已审详情一致，不新增语料。

详情入口必须与选择卡片、分享此项分别操作，不能将查看详情解释成选中或开始分享；展开状态和已选状态分开表达。此结论仅放行本次源卡片入口的文案及语义，尚未查看该入口实施后的截图，先前弹窗截图不替代此次入口验收。

独立语言 Agent 随后实际查看 `C:/Users/18667/AppData/Local/Temp/whusu-source-detail-browser/` 下的 6 张新截图：`organization-copy-source-t-941aa-tion-details-before-sharing-{phone,tablet,computer}/source-configuration-expanded.png` 与 `organization-copy-source-t-3dff7-anding-other-configurations-{phone,tablet,computer}/source-configuration-tables.png`。三档均已在源配置卡片内看到“收起配置”和“分享此项”两个独立可见动作，详情字段直接位于原卡片下方；整页图明确处于“分享配置”页签，没有分享弹窗。周期规则的周期、日期、日内时间、生效限制和说明各自成行，部门名称及说明也进入字段表，文案语义复核通过。

这 6 张均为展开态，未把它们当作收起态“查看详情”或无障碍名称的截图证据，也未自行点击验证事件隔离。手机整页图的“重复日期与范围”末字另起一行，已反馈根 Agent 作为局部排版检查；不影响该字段含义，但本次不据此宣称所有断行都理想。以上均为网页截图，不是微信原生或实体手机、Pad 的验收记录。

## 卡片右下角紧凑操作（两批用户确认范围）

独立语言 Agent 放行下列原词复用。操作对象、权限、确认流程和实际结果保持原样，改为卡片右下角紧凑动作不改变这些词的含义，不新增语料。

| 已确认范围 | 原引用及语义 |
| --- | --- |
| 源配置卡片 | `configurationCopy.open` 查看详情、`batch.collapse` 收起配置、`batch.shareSingle` 分享此项；查看/分享与整卡选择分别操作，动态无障碍名称仍取本卡配置名 |
| 组织复制批次及配置详情 | `batch.expand/collapse` 展开配置/收起配置、`batch.receive` 整批复制、`configurationCopy.revoke` 撤销分享、`editCopied` 前往管理；整批操作不得改成单项动作，也不因视觉紧凑省略“整批” |
| 日程规则卡 | 保留现有 `calendar.edit/duplicate/enabled/disabled` 引用及原值，仍分别编辑、复制和启停本规则；不得混淆当前状态与点击后动作 |
| 审批记录卡 | 原删除语料和对应确认保持不变，卡片入口紧凑化不表示无需确认或删除范围变化 |
| 历史版本卡 | `authorization.previewRestore` 恢复此版本；仍进入原预览步骤，最终 `confirmRestore` 确认恢复按钮不缩成卡片动作 |
| 场地借用记录卡 | 原 `directApproveAction` 直接通过及原删除语料；直接通过、删除的条件与确认继续保留，不把“直接通过”缩成“通过” |

源卡三个可见标签均为 4 个汉字，可使用已有紧凑动作尺寸；“恢复此版本”等 5 字标签须完整显示，不能硬缩、裁切或通过变更文案适配。表单保存/提交、迁移执行及最终确认属于主操作，虽可能位于卡片容器，也不在本次紧凑化范围；例如“直接执行迁移”“提交迁移申请”“选择迁移资料的成员”须保留自身表单与选择器的空间。不能只凭存在 card-actions 类或文字长短批量改动。

本节确认原词及使用情境，不代表新的紧凑布局截图已独立复核。根 Agent 报告本轮 279 项网页与 67 项小程序逻辑测试通过；本语言 Agent 未重跑，也不以这些数字代替微信原生或实体设备检查。
