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
