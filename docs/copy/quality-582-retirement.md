# 582 条文案核查中的 372 个历史键

## 结论与例外

按原始 findings 从 1 开始编号，211 至 582 共 372 条。49 个键还命中前 210 条中的 58 条，表内合并列出。每行对应一个文件中的一个键。该表记录逻辑核查，语言审批、实施和设备验证另记。

- 实施后按原路径逐项读取导出对象，371 项已退役，1 项重新接入。370 项没有现行调用，另 2 项分别涉及附件读取与网页测试。
- 264 曾经只写日志。新建和编辑申请原本分别在 submissionDetail.js 第 1098、3280 行附近以全部失败为条件显示错误，导致多选部分失败没有提示。现有第 1060、3249 行共同调用 addAuditAttachments，保留成功项，按读取、格式和体积分别报告失败原因。
- 308 的旧标题属于真实的负向测试。web/tests/e2e/admin-results.spec.js 第 4、65 行原本导入管理端资源并验证这个标题不出现。现有第 65–66 行同时核实活动选择器标题和旧标题不出现。旧标题取同一管理模块的 copy_22123f353c，与原值相同，未借用 430 的评分填写页资源。

## 核对范围和查证方法

1. 以 2fb28d98 及本轮工作区为基线。对照原始资源的实际导出值、Git 历史中的旧消费者和当前处理逻辑。每一项都在原模块的 JS 或 WXML 中找到了具体的消费行及改变它的差异。下表的“变更前”标记为提交号、文件类型和旧行号，可用该提交的父版本核对。工作区表示相对 2fb28d98 的未提交改动，可在该版本查原行。
2. 核查 Git 跟踪文件及未忽略的新文件，按资源路径还原 require 和 import，核对页面、组件、WXML、网页别名及绑定表、跨包依赖、生成副本、服务端路由和导出、测试与历史审稿。76 项在其他模块存在同名调用，表内标“异源”。不能按键名跨模块移除。其余栏的横线仅表示未发现异源调用，记录、快照及生成副本不计为调用。
3. 另查哈希后缀、动态取值和对象遍历。AdminSettingsPanel.vue 第 52–53 行动态组装 25 个时区键，AdminPublicationPanel.vue 第 153 行读取 6 个范围键。均未命中 adminUtils 的 366–373。旧测试输出中的 333、370 是历史失败快照。
4. 旧客户端获取的是打包资源和接口实际响应，不能删改已有旧端响应路径。核对 confirmAutoBind、adminUnbindUser、importHrCsv、listMembershipAssignments、verifyAuditFile、mergeSignaturesIntoFile、部分公示授权和场地单步写入的既有退役响应。保留 requireUnifiedClient、rejectRetiredEndpoint、rejectLegacyFlowEndpoint 以及其他仍在使用的接口文案。此处是代码和提交历史核对，未运行旧客户端。
5. 采用原始用词供审稿追溯，反引号内以 JSON 字符串保留首尾空白。行内没有特别标注的项均指本路径旧键可退役，不改变相应操作、数据校验或权限。

## 逐项记录

### `shared/locales/zh-CN/generated/subpackages/audit/components/signaturePad/signaturePad.js`

原消费者位于 `miniprogram/subpackages/audit/components/signaturePad/signaturePad`，扩展名见表。

|编号|同项|原键|原值|变更前|同名调用|依据及处理|
|---|---|---|---|---|---|---|
|211|—|`copy_36b96c0240`|`"确认签名"`|fa1d12e0 wxml 23|—|签名板底栏改用工具栏。签名由签署页提交。|
|212|—|`copy_81bffbd366`|`"正在生成签名"`|fa1d12e0 js 233|—|导出处理中改用处理状态，旧的原生加载提示不再出现。|
|213|—|`copy_b5a7df5844`|`"请先书写签名"`|fa1d12e0 js 228|—|空画板改由 onConfirm 的 copy.empty 提示。|
|214|—|`copy_e22c5edfe9`|`"签名板尚未就绪，请稍后重试"`|fa1d12e0 js 224|—|画板未就绪改由 ready 与 copy.failed 控制。|
|215|—|`copy_ee931979e9`|`"签名板已失效，请重新打开"`|fa1d12e0 js 73|—|初始化失败通过 notice 与 error 事件告知宿主页。|

### `shared/locales/zh-CN/generated/subpackages/audit/pages/mySubmissions/mySubmissions.js`

原消费者位于 `miniprogram/subpackages/audit/pages/mySubmissions/mySubmissions`，扩展名见表。

|编号|同项|原键|原值|变更前|同名调用|依据及处理|
|---|---|---|---|---|---|---|
|216|—|`copy_e52119b17e`|`"请稍后重试"`|a59bab0f js 76|异源|我的申请列表失败留在当前页，显示 loadError 并可重试。|

### `shared/locales/zh-CN/generated/subpackages/audit/pages/pendingApprovals/pendingApprovals.js`

原消费者位于 `miniprogram/subpackages/audit/pages/pendingApprovals/pendingApprovals`，扩展名见表。

|编号|同项|原键|原值|变更前|同名调用|依据及处理|
|---|---|---|---|---|---|---|
|217|—|`copy_bba7f8b8ba`|`"请切换到有审批权限的工作角色"`|209816c7 js 101|异源|审批权限不匹配改为 showWorkContextGuide 引导切换岗位。|

### `shared/locales/zh-CN/generated/subpackages/audit/pages/signatureManager/signatureManager.js`

原消费者位于 `miniprogram/subpackages/audit/pages/signatureManager/signatureManager`，扩展名见表。

|编号|同项|原键|原值|变更前|同名调用|依据及处理|
|---|---|---|---|---|---|---|
|218|14|`copy_66a2af4df9`|`"签名 "`|7076ed11 js 104|—|新建签名名称由完整名称模板生成，编辑仍保留原名。|

### `shared/locales/zh-CN/generated/subpackages/audit/pages/submissionDetail/submissionDetail.js`

原消费者位于 `miniprogram/subpackages/audit/pages/submissionDetail/submissionDetail`，扩展名见表。

|编号|同项|原键|原值|变更前|同名调用|依据及处理|
|---|---|---|---|---|---|---|
|219|—|`copy_082505816e`|`"签名已保存到签名库"`|工作区 js 1988|异源|签署页执行 saveSignature，详情页不再重复保存或宣称已入库。|
|220|—|`copy_0c28c344e7`|`"未命名文件"`|fa1d12e0 js 1876|异源|选中的签章位置关联已有文件，旧单文件默认名分支已移除。|
|221|15|`copy_14144be09d`|`"轮"`|7076ed11 js 1294|异源|轮次标签改用 roundNumber(round)。|
|222|16、17|`copy_17bcc41217`|`" 或 "`|7076ed11 js 1345|—|条件组合由 buildConditions 统一描述，不再手拼或关系。|
|223|—|`copy_1d953e38dc`|`"签名名称（可选）"`|fa1d12e0 wxml 864|—|详情页不再给新签名命名。签署页保存时提供名称。|
|224|—|`copy_213b890c07`|`"正在加载人员列表…"`|ff450529 wxml 667|—|编辑步骤的人员加载状态由 personnel-picker 展示。|
|225|—|`copy_23590ac13f`|`"签名与印章"`|cfdcd5db wxml 847|—|审批按动作区分签名和印章，不再固定显示合并标题。|
|226|20|`copy_239cbf0257`|`" 步待处理"`|7076ed11 js 1509|—|剩余审批步数尾句并入 remainingApprovalSteps。|
|227|23|`copy_361de3f050`|`"剩余 "`|7076ed11 js 1509|—|剩余审批步数前缀并入 remainingApprovalSteps。|
|228|—|`copy_3f9ec35c15`|`"没有匹配的人员"`|ff450529 wxml 668|—|人员搜索无结果由共享人员选择器处理。|
|229|—|`copy_45ef5ac49b`|`"暂无已选人员"`|ff450529 wxml 656|—|已选人员为空由共享人员选择器处理。|
|230|26、27|`copy_4707e47a7a`|`"轮 "`|7076ed11 js 1277|—|跨轮事件由轮次标签与事件信息组合，不保留含空格后缀。|
|231|—|`copy_55de802a51`|`"第一步审批人"`|23e74122 wxml 62|—|第一步审批人在步骤内指定，外层独立标题取消。|
|232|—|`copy_5833eb9b10`|`"PDF 文件 · 放置所选签章 · 第"`|7076ed11 wxml 751|—|放置说明按动作和页码展示，取消 PDF 专用半句话。|
|233|—|`copy_5d2dc79b89`|`"模板审批步骤（共"`|7076ed11 wxml 516|—|模板步骤数量并入完整标题。|
|234|—|`copy_5fff626dd6`|`"未指定人员"`|7076ed11 wxml 53|—|临时审批步骤展示步骤自身的标题，取消拼接的默认人员名。|
|235|—|`copy_6321f35418`|`"可选"`|cfdcd5db js 2605|—|必填校验使用 actionType，禁止按警告文字中是否含某词判断。|
|236|31|`copy_66a2af4df9`|`"签名 "`|7076ed11 js 1945|—|详情页签名入库及自动命名已转移到签署页。|
|237|32|`copy_6acb97d4c6`|`"，第"`|7076ed11 js 1995|—|签章所在页由整段页码表达，取消逗号前缀。|
|238|—|`copy_7043c094bd`|`"未记录"`|fa1d12e0 wxml 384|—|操作者缺失时使用 signingCopy.actorUnknown，避免误认指定审批人。|
|239|—|`copy_72dd9e6203`|`"人）"`|209816c7 wxml 614|—|人员统计由选择器提供，取消人数右括号。|
|240|—|`copy_777df8daa0`|`"保存到签名库"`|fa1d12e0 wxml 860|—|是否入库由签署页确认，详情页不再提供重复开关。|
|241|33|`copy_7abed5378f`|`" 审批"`|7076ed11 js 1350|异源|审批条件由 buildConditions 生成，不追加审批动词。|
|242|—|`copy_7aeee7513d`|`"填写审批意见（选填）"`|cfdcd5db wxml 860|—|审批意见使用当前动作对应的输入区，旧独立文本框已移除。|
|243|—|`copy_7f23b372a9`|`"点击文件放置所选签章"`|7076ed11 wxml 691|—|文件放置说明按签名或印章分支选择整句。|
|244|34|`copy_8980340210`|`"，再次点击可调整"`|7076ed11 wxml 691|—|调整位置的说明并入对应动作提示。|
|245|—|`copy_8b1a42b718`|`"可选人员"`|ff450529 wxml 659|—|候选标题随旧私有列表一起停用。|
|246|—|`copy_8d3aac9d85`|`"驳回后重新提交"`|59115bd2 wxml 559|—|旧重新提交选项已从模板配置中取消，不影响被驳回申请的重新提交动作。|
|247|—|`copy_8ff5c9662e`|`"未指定时按模板审批条件确定第一步审批人，指定后由所选人员审批。"`|23e74122 wxml 65|—|指定和按模板审批在第一步内展示，外置说明取消。|
|248|—|`copy_95cf78856c`|`"当前：第"`|7076ed11 wxml 693|—|预览页码使用 placementPageText，不手拼当前页前缀。|
|249|36|`copy_999a2408c6`|`"页"`|7076ed11 wxml 693|—|预览页码使用 placementPageText，不手拼页单位。|
|250|37|`copy_9b774f950c`|`"由 全体 "`|7076ed11 js 1355|异源|全体指定身份审批由 buildConditions 处理。|
|251|—|`copy_9c898a71af`|`"审批步骤预览（共"`|7076ed11 wxml 66|—|步骤预览数量使用完整标题，取消固定前半句。|
|252|—|`copy_a31db08a14`|`"正在加载"`|工作区 wxml 739|—|预览加载改用 app-loading 及独立的加载文字。|
|253|—|`copy_b121b80801`|`"自动处理"`|bbcf4869 wxml 373|—|自动处理节点改用目前的流程信息，不再显示旧标签。|
|254|41|`copy_b45ad4069d`|`"已选人员（"`|209816c7 wxml 614|—|人员统计由选择器提供，取消已选前缀。|
|255|—|`copy_c76fae0e08`|`"未指定身份类别"`|7076ed11 js 1352|—|身份条件为空时交由 buildConditions 统一解释。|
|256|—|`copy_cb9e71339c`|`"数字签名"`|bbcf4869 wxml 450|—|签署记录按签署人和动作显示，取消笼统的数字签名标签。|
|257|43|`copy_d0348010eb`|`"由 同职能组 "`|7076ed11 js 1359|异源|同职能组约束交给 buildConditions 处理。|
|258|—|`copy_d14d285351`|`"点击区域放置所选签章"`|7076ed11 wxml 751|—|非 PDF 区域放置说明按动作类型显示完整句子。|
|259|44、45|`copy_d3028048b3`|`"由 "`|7076ed11 js 1350|异源|指定审批人交给 buildConditions 处理，取消单字引导词。|
|260|—|`copy_d5b151752b`|`"下一步：第"`|7076ed11 wxml 303|—|下一步编号来自完整的步骤预览信息。|
|261|—|`copy_da41cca7fe`|`"暂无可用的印章"`|fa1d12e0 wxml 658|—|印章列表区分加载、错误和空状态，不再把三种状态都当成无印章。|
|262|—|`copy_db70b8527a`|`"已指定审批人"`|23e74122 wxml 80|—|已指定人员在首步内展示，取消单独状态角标。|
|263|—|`copy_e012d6739e`|`"签署位置"`|cfdcd5db wxml 856|—|签署位置从当前审批动作进入，原独立按钮已撤下。|
|264|—|`copy_e4882ec81b`|`"文件读取失败，请重新选择文件"`|e5d5049f js 1006|—|【保留并改写】原来仅供读取文件时记日志，现用于新建和编辑申请时报告附件读取失败。|
|265|—|`copy_eeb3a23b87`|`"轮审批"`|7076ed11 wxml 422|—|流程轮次由签署轮次标题提供，取消审批轮次后缀。|
|266|—|`copy_ef0bb32ca6`|`"步）"`|7076ed11 wxml 50|—|步骤数的单位及右括号并入标题。|
|267|50|`copy_f67213967c`|`"页"`|7076ed11 js 1995|—|签章页数单位与编号一起生成。|
|268|—|`copy_f69a5ce118`|`"步已驳回，可修改后重新提交"`|7076ed11 wxml 216|—|被驳回步骤及再次提交说明由完整状态提示表达。|
|269|51|`copy_fbdf6b37eb`|`"审批条件："`|7076ed11 wxml 418|—|条件区域改用 approval-conditions，不再在外部附加标题。|
|270|52|`copy_fc98ff863c`|`"由 同部门 "`|7076ed11 js 1357|异源|同部门约束交给 buildConditions 处理。|

### `shared/locales/zh-CN/generated/subpackages/audit/pages/verification/verification.js`

原消费者位于 `miniprogram/subpackages/audit/pages/verification/verification`，扩展名见表。

|编号|同项|原键|原值|变更前|同名调用|依据及处理|
|---|---|---|---|---|---|---|
|271|—|`copy_07c93eae72`|`"签名记录"`|5ea590ee wxml 64|—|签名记录区移交 audit-verification-result。|
|272|—|`copy_0ad36ee44c`|`"签名有效；本平台暂时无法确认签名来源"`|5ea590ee wxml 94|—|签名有效与来源未确认交由组件分别判断，不能只凭签名判断可信。|
|273|56|`copy_1a50073a0e`|`"轮："`|5ea590ee wxml 72|—|轮次及记录由组件组织，取消轮次冒号后缀。|
|274|—|`copy_3196e9e72b`|`"无效"`|5ea590ee wxml 90|—|文件签名异常由组件判断，旧单一无效标签不再用。|
|275|—|`copy_3e081d0fa1`|`"签名验证通过"`|5ea590ee wxml 46|—|原总体成功标题被组件的逐项判断替代。|
|276|—|`copy_3f3f603e7b`|`"文件内容不一致"`|5ea590ee wxml 83|—|文件内容不符改由组件按文件展示。|
|277|57|`copy_4e1ba9317f`|`"文件内签名："`|5ea590ee wxml 90|—|文件内签名不再作为页面拼接的状态前缀。|
|278|—|`copy_5494a3274f`|`"有效"`|5ea590ee wxml 90|—|单项有效不能替代签名来源等核验结论。|
|279|—|`copy_61390dea0a`|`"记录完整"`|5ea590ee wxml 68|—|轮次记录完整性由组件展示，页面不单独判定。|
|280|—|`copy_6db0cdad11`|`"签名总数"`|5ea590ee wxml 54|—|页面不再单列本地统计的签名总数。|
|281|—|`copy_71234ac12a`|`"签署"`|5ea590ee wxml 93|—|组件展示各次经办动作，取消姓名后的签署片段。|
|282|—|`copy_73b11affc2`|`"签名验证未通过"`|5ea590ee wxml 46|—|未通过时由组件解释具体核验结果。|
|283|—|`copy_794d97df79`|`"暂时无法确认"`|5ea590ee wxml 83|—|暂无法判断的文件状态交给组件展示。|
|284|—|`copy_7bb4b58022`|`"暂时无法核实文件内容"`|5ea590ee wxml 87|—|内容无法核实由组件处理，不能混作内容不一致。|
|285|—|`copy_accba28cad`|`"文件内容"`|5ea590ee wxml 79|—|文件内容分区标题随原结果区移除。|
|286|—|`copy_b0ecda76b1`|`"记录内容不一致"`|5ea590ee wxml 68|—|记录内容不符由组件按核验结果处理。|
|287|58|`copy_c25d1b8a38`|`"由"`|5ea590ee wxml 93|—|经办人由组件展示，姓名前不再拼单字。|
|288|—|`copy_c9448bb954`|`"文件内签名：无"`|5ea590ee wxml 97|—|组件区分没有文件内签名和无法核验，不展示旧固定句。|
|289|—|`copy_df548b0f40`|`"个签名）"`|5ea590ee wxml 72|—|每轮签名数量不再用括号尾句。|
|290|—|`copy_fbf2871317`|`"文件内容一致"`|5ea590ee wxml 83|—|单份文件内容一致由组件判断，不能推出全部通过。|
|291|—|`copy_fde988de1e`|`"签名来源信息完整"`|5ea590ee wxml 95|—|摘要页不再将来源信息完整解释为来源可信。|

### `shared/locales/zh-CN/generated/subpackages/org/pages/adminPermissions/adminPermissions.js`

原消费者位于 `miniprogram/subpackages/org/pages/adminPermissions/adminPermissions`，扩展名见表。

|编号|同项|原键|原值|变更前|同名调用|依据及处理|
|---|---|---|---|---|---|---|
|292|—|`copy_4dbdbf9dcd`|`"未填写"`|86c44e02 wxml 31|—|授权目录已移除其他人员学号，缺失学号无需显示占位。|

### `shared/locales/zh-CN/generated/subpackages/scoring/pages/admin/admin.js`

原消费者位于 `miniprogram/subpackages/scoring/pages/admin/admin`，扩展名见表。

|编号|同项|原键|原值|变更前|同名调用|依据及处理|
|---|---|---|---|---|---|---|
|293|—|`copy_04d8c1a10d`|`"保存身份类别"`|2c7dad92 wxml 338|—|身份类别保存由 identityManager 内的按钮负责。|
|294|—|`copy_0735ccbfbd`|`"恢复评分活动"`|2c7dad92 wxml 100|—|暂停状态下的恢复由 activityPanel 根据 isPaused 提供。|
|295|—|`copy_08b30a529d`|`"应用到所选身份类别"`|2c7dad92 wxml 340|—|原批量套用身份权限的操作随授权模型调整撤下。|
|296|—|`copy_099072236c`|`"同一人只评分一次。"`|209816c7 wxml 77|—|活动编辑已取消同一人只评一次的旧选择分支，不能复用此承诺。|
|297|—|`copy_0bfd822c5b`|`"授权部门"`|2c7dad92 wxml 2273|—|授权部门的旧选择框已移出管理台。|
|298|67|`copy_105bbfcae6`|`"身份类别："`|50d77cd6 wxml 766|—|评分结果身份信息由结果标签展示，不再拼接前缀。|
|299|—|`copy_1a2083394a`|`"个）"`|4bc8491f wxml 3118|—|选中数量从确认按钮移出，取消计数单位与右括号。|
|300|—|`copy_1bc1338d71`|`"最多可指定规定名额的人选，不要求用满名额。"`|2c7dad92 wxml 2352|—|名额要求已调整，不应固定宣称名额可以不用满。|
|301|—|`copy_22296797fb`|`"新建权限"`|2c7dad92 wxml 2275|—|统一授权入口代替新建旧权限项按钮。|
|302|—|`copy_2313ec3016`|`"回到驳回人"`|7b3e391d wxml 2590|—|逐步重审替代返回驳回人选项。|
|303|—|`copy_2c5113a076`|`"工作角色信息不完整"`|209816c7 wxml 1409|—|当前岗位卡片使用 assignmentLabel 或 hrNoPosition，避免无岗位被视为信息不完整。|
|304|—|`copy_2dfaff6e87`|`"输入申请编号"`|3a2727b3 wxml 2975|—|验签编号输入使用一个完整占位提示。|
|305|—|`copy_309860972e`|`"个签名"`|5ea590ee wxml 3032|—|签名数展示由验签结果组件接管。|
|306|—|`copy_32d3256b22`|`"新增身份类别"`|2c7dad92 wxml 339|—|身份类别新增由 identityManager 负责。|
|307|—|`copy_35d04fd49e`|`"确定选择（已选"`|4bc8491f wxml 3090|—|选择数量独立显示，确认按钮不再拼接左半句。|
|308|—|`copy_35fabd21a9`|`"当前评分活动"`|2c7dad92 wxml 599|—|【迁移测试后退役】保留旧标题不出现的断言，另检查现行选择器标题。|
|309|—|`copy_3cd3d7a8c2`|`"重新逐层审批"`|7b3e391d wxml 2473|—|逐步重审已取代可切换的两种重审方式。|
|310|—|`copy_3e081d0fa1`|`"文件签名验证通过"`|5ea590ee wxml 3030|—|文件签署核验结论改由组件逐项展示。|
|311|—|`copy_3f9ec35c15`|`"没有符合筛选条件的人员"`|ff450529 wxml 3124|—|审批人员筛选无结果由共享人员选择器处理。|
|312|—|`copy_414b7d9da7`|`"考核结果公示"`|2c7dad92 wxml 31|—|公示入口使用当前工作台导航的标题。|
|313|—|`copy_43e8603f7a`|`"没有符合筛选条件的成员"`|ff450529 wxml 3183|—|指定名单筛选无结果由共享人员选择器处理。|
|314|—|`copy_44b682f101`|`"隐藏并保留资料"`|3f429aa4 js 229|—|隐藏旧值改为 hrTemplateSwitchActionHide 单选项。|
|315|—|`copy_44d2871601`|`"工作角色性质"`|209816c7 wxml 1454|—|岗位性质字段使用 hrAssignmentNature。|
|316|—|`copy_49b5b1ec92`|`"身份类别范围"`|2c7dad92 wxml 2736|—|授权条件已改为统一规则编辑，旧固定范围选择器撤下。|
|317|—|`copy_4da037e8e6`|`"保存名单（已选"`|ff450529 wxml 3187|—|指定人员由选择器确认，名单人数不再拼入保存按钮。|
|318|73|`copy_514b4a69ae`|`"文件："`|5ea590ee wxml 3034|—|文件名由验签组件展示，取消文件标签前缀。|
|319|—|`copy_5327cd39d0`|`"请先选择所属部门"`|3209da9c wxml 1080|异源|目录中的部门前置选择由 hr-directory-controls 处理。|
|320|—|`copy_5a91e32d9a`|`"全部身份类别"`|209816c7 wxml 1365|—|资料详情改为按岗位展示，取消全部身份类别分区。|
|321|—|`copy_5ece2c09c8`|`"请选择目标身份类别"`|2c7dad92 wxml 2291|异源|旧目标身份类别选择器已由当前规则范围表单替代。|
|322|—|`copy_68f7277730`|`"全部部门"`|3209da9c wxml 1080|异源|部门筛选已进入 hr-directory-controls。|
|323|—|`copy_6a48578660`|`"内容一致"`|5ea590ee wxml 3034|—|内容一致是逐文件核验状态，不在页面独立显示结论。|
|324|—|`copy_6b5de892b0`|`"组织信息暂未确认"`|145a3565 wxml 1340|—|登录设备按账号和设备展示，不再将组织当作设备标识。|
|325|—|`copy_6d4987d954`|`"可选成员"`|ff450529 wxml 3173|—|指定候选列表标题转入共享人员选择器。|
|326|—|`copy_6de6e1f11f`|`"不限制身份类别"`|2c7dad92 wxml 403|—|权限规则按当前维度处理范围，不套用旧身份不限占位。|
|327|—|`copy_726cfc3525`|`"设为当前评分活动"`|2c7dad92 wxml 98|—|设置当前活动由 activityPanel 的 setCurrentActivity 入口负责。|
|328|—|`copy_72dd9e6203`|`"人）"`|ff450529 wxml 3167|—|名单人数不再拼成标题尾部。|
|329|—|`copy_73b11affc2`|`"文件验证未通过"`|5ea590ee wxml 3030|—|验证不通过由验签组件展示具体情况。|
|330|—|`copy_74e00681c9`|`"暂停评分活动"`|2c7dad92 wxml 100|—|暂停评分由 activityPanel 根据当前状态提供。|
|331|—|`copy_74e8862ad7`|`"应用到已选权限"`|2c7dad92 wxml 2275|—|旧权限批量套用入口已取消。|
|332|76|`copy_757dfc5eab`|`"当前名单（"`|ff450529 wxml 3167|—|当前名单及数量交给共享人员选择器展示。|
|333|—|`copy_79b2d9fea4`|`"尚未设置当前评分活动"`|2c7dad92 wxml 600|—|当前活动缺失由活动选择器处理，旧结果区文案未被调用。|
|334|—|`copy_7a62b752fe`|`"确认选择"`|4bc8491f wxml 3118|—|确认按钮已统一使用当前短标签。|
|335|—|`copy_8859c785ab`|`"请选择职能组"`|3209da9c wxml 1080|—|职能组筛选由 hr-directory-controls 处理。|
|336|—|`copy_93331f8a70`|`"暂时无法读取"`|5ea590ee wxml 3034|—|文件读取异常由验签组件展示，避免误判为内容被改动。|
|337|—|`copy_95a84a25aa`|`"保存权限"`|2c7dad92 wxml 2275|—|旧权限编辑已转为统一授权入口。|
|338|—|`copy_9882d5696d`|`"项）"`|4bc8491f wxml 3090|—|项数改在摘要中显示，取消按钮右括号。|
|339|—|`copy_9a5675654c`|`"授权身份"`|2c7dad92 wxml 2274|—|旧身份授权选择随权限模型调整撤下。|
|340|—|`copy_9beb04f4f6`|`"指定人员条件"`|2c7dad92 wxml 2492|—|指定人员改走当前条件编辑和人员选择器。|
|341|—|`copy_9c0e348f1b`|`"作为"`|2c7dad92 wxml 281|—|导入映射列已按具体表单使用独立标题。|
|342|—|`copy_9ecea0b582`|`"审核状态"`|3209da9c wxml 1084|异源|审核状态筛选进入人事目录组件。|
|343|—|`copy_a025c4351f`|`"处理方式"`|e5d5049f wxml 1274|—|模板切换按资料来源列出三种操作，不再显示旧下拉框标签。|
|344|—|`copy_a859dc349b`|`"的评分情况"`|2c7dad92 wxml 741|—|评分详情使用 selectedResultTarget.title，取消拼接的后缀。|
|345|—|`copy_ade4fb64f7`|`"查看评分结果"`|2c7dad92 wxml 23|—|评分结果按工作台当前导航展示。|
|346|—|`copy_b3109890c4`|`"暂无任职记录"`|209816c7 wxml 1433|—|未任职人员使用 no-position-state 单独展示。|
|347|—|`copy_bc78ef2011`|`"工作角色"`|209816c7 wxml 1460|—|旧工作角色自由填写字段已撤下。|
|348|—|`copy_c47f370afa`|`"选择"`|6c886ca4 wxml 568|异源|规则选择卡整卡切换，取消独立选择文字。|
|349|82|`copy_c6a717f074`|`"应用「"`|2c7dad92 wxml 1166|—|模板切换直接使用目标模板标题，取消半个引号。|
|350|—|`copy_c95c079dfd`|`"指定范围"`|2c7dad92 wxml 2360|—|旧指定授权范围选择器已撤下。|
|351|—|`copy_ca0f4c277a`|`"移入新资料项"`|3f429aa4 js 229|—|迁移资料使用 hrTemplateSwitchActionMove 单选项。|
|352|—|`copy_cf96ec6e3a`|`"反选当前列表"`|2c7dad92 wxml 562|—|人事目录反选由 hr-directory-controls 触发。|
|353|83|`copy_d2005b0c5b`|`"(如"`|3a2727b3 wxml 2975|—|申请编号示例并入完整占位提示。|
|354|—|`copy_d2854566f8`|`"例如：主席团成员、学院对接人员"`|209816c7 wxml 1461|—|旧工作角色文本框移除后无需示例。|
|355|—|`copy_d7ab4890db`|`"生成默认权限"`|2c7dad92 wxml 2275|—|新授权体系不再提供生成旧默认权限的入口。|
|356|—|`copy_d80d3752da`|`"尚未选择人员"`|2c7dad92 wxml 2496|—|旧指定人员条件的占位由选择器接管。|
|357|—|`copy_da2843df2e`|`"资料项"`|4f08c225 wxml 911|—|模板编辑已逐项预览字段，取消重复泛称。|
|358|—|`copy_de101441cb`|`"删除已有资料"`|3f429aa4 js 229|—|删除资料使用 hrTemplateSwitchActionDelete 单选项。|
|359|—|`copy_e4a84c9a86`|`"按人评分"`|209816c7 js 80|—|旧按人粒度选项已从活动配置移除。|
|360|—|`copy_ec9aab61b0`|`"尚未指定人员"`|ff450529 wxml 3170|—|空名单由共享人员选择器处理。|
|361|—|`copy_f236827e3f`|`"内容已修改"`|5ea590ee wxml 3034|—|内容变化由验签组件据核验结果表达。|
|362|89|`copy_f31350a7af`|`"职能组："`|50d77cd6 wxml 767|—|职能组改用结果标签，取消文字前缀。|
|363|—|`copy_f591c0573c`|`"按人"`|209816c7 wxml 99|—|当前活动区分人员目标和对象目标，不再展示旧粒度标签。|
|364|—|`copy_f9d85998ba`|`"工作角色"`|209816c7 wxml 1394|—|岗位分区标题改用 hrPositions。|
|365|—|`copy_fcc739ca7b`|`"第一步的审批工作角色由发起人指定。后续每一步由上一步的处理人指定。"`|fa1d12e0 wxml 2716|—|首步与后续审批按实际规则指定，原固定说明不再适用。|

### `shared/locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/adminUtils.js`

原消费者位于 `miniprogram/subpackages/scoring/pages/admin/modules/adminUtils`，扩展名见表。

|编号|同项|原键|原值|变更前|同名调用|依据及处理|
|---|---|---|---|---|---|---|
|366|—|`copy_55780718f9`|`"全部身份类别"`|3209da9c js 644|异源|人事目录以筛选状态记录身份选择，取消固定文字作为默认值。|
|367|—|`copy_67f2697101`|`"未提交审核"`|3209da9c js 639|异源|未送审状态由目录筛选组件管理，旧选项表已移除。|
|368|—|`copy_68f7277730`|`"全部部门"`|3209da9c js 643|异源|部门筛选支持多选，取消使用全部部门文字作为默认值。|
|369|92|`copy_b75c3b7064`|`"位"`|7076ed11 js 1134|—|小数位限制由 localeFormat 整句提供。|
|370|—|`copy_ba359df757`|`"评分模板的权重必须大于0，请重新填写。"`|工作区 js 473|—|模板权重校验使用 extension.templateWeightInvalid。旧失败记录只含历史快照。|
|371|—|`copy_e986e973a2`|`"全部职能组"`|3209da9c js 704|异源|职能组改用选中集合，取消按全部职能组文字比较。|
|372|—|`copy_f54076411e`|`"全部职能组"`|3209da9c js 687|异源|职能组选项由新目录生成，旧数组中的全部选项已取消。|
|373|—|`copy_f8babd0e5d`|`"已生效"`|3209da9c js 639|—|生效状态由目录筛选组件管理，旧选项表已移除。|

### `shared/locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/auditBehavior.js`

原消费者位于 `miniprogram/subpackages/scoring/pages/admin/modules/auditBehavior`，扩展名见表。

|编号|同项|原键|原值|变更前|同名调用|依据及处理|
|---|---|---|---|---|---|---|
|374|94、95|`copy_17bcc41217`|`" 或 "`|7076ed11 js 1187|—|发起条件整体交给 buildStarterConditions，取消人工拼接。|
|375|96|`copy_239cbf0257`|`" 步待处理"`|7076ed11 js 1729|—|待处理步数改用 pendingSteps，取消尾句。|
|376|—|`copy_287253008b`|`"步至少需要一个审批条件"`|7076ed11 js 1197|异源|步骤缺条件使用 stepConditionRequired 指明具体步骤。|
|377|—|`copy_2dcf2e1cdf`|`"未设置审批条件"`|7076ed11 js 574|—|条件缺失时改用审批范围专用说明。|
|378|97|`copy_361de3f050`|`"剩余 "`|7076ed11 js 1729|—|剩余步数整句改用 pendingSteps，取消前缀。|
|379|—|`copy_532dbd7fc1`|`"不限制部门、身份类别和职能组。"`|7076ed11 js 602|—|范围是否受限由实际条件决定，不再按空字段一概判为不限。|
|380|—|`copy_572c4dbb58`|`"未选择人员"`|7076ed11 js 581|—|条件内未选人由统一条件展示处理。|
|381|98|`copy_7abed5378f`|`" 审批"`|7076ed11 js 1644|异源|审批动作并入 buildConditions。|
|382|—|`copy_86bbf0d28e`|`"未指定"`|7076ed11 js 1644|异源|指定人员缺失由条件组件处理。|
|383|100|`copy_9b774f950c`|`"由 全体 "`|7076ed11 js 1649|异源|全体身份条件并入 buildConditions。|
|384|—|`copy_b9283ec054`|`"未设置人员"`|7076ed11 js 583|—|没有人员设置时由条件格式化处理。|
|385|—|`copy_c76fae0e08`|`"未指定身份类别"`|7076ed11 js 1646|—|审批身份为空时不再手工补一个身份名。|
|386|—|`copy_cb20eb18bc`|`"印章使用授权已更新"`|65a0109b js 1428|—|印章授权转入独立授权流程，不用旧授权成功提示。|
|387|101|`copy_d0348010eb`|`"由 同职能组 "`|7076ed11 js 1653|异源|同组身份条件并入 buildConditions。|
|388|102、103|`copy_d3028048b3`|`"由 "`|7076ed11 js 1644|异源|指定人员条件并入 buildConditions。|
|389|104|`copy_fc98ff863c`|`"由 同部门 "`|7076ed11 js 1651|异源|同部门身份条件并入 buildConditions。|

### `shared/locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/authPersonnelBehavior.js`

原消费者位于 `miniprogram/subpackages/scoring/pages/admin/modules/authPersonnelBehavior`，扩展名见表。

|编号|同项|原键|原值|变更前|同名调用|依据及处理|
|---|---|---|---|---|---|---|
|390|—|`copy_4c2f44d390`|`"解绑后，原微信将不能用于登录，已有登录也会结束。该成员需使用其他可用方式重新登录。"`|284d4222 js 1461|—|解除微信绑定改用账号治理专用确认内容。|
|391|—|`copy_65d888be46`|`"请输入新口令"`|工作区 js 1324|—|设置和重置时校验空口令，调用 rejectMemberPassphrase 并传入 passphraseEmpty。|
|392|—|`copy_6eb4c651be`|`"清除后，该成员需要重新设置口令，才能使用口令登录。"`|284d4222 js 1365|—|清除口令确认改用 revokePassphraseConfirmation。|
|393|—|`copy_8724ac4ea3`|`"冻结后，该成员的账号将无法使用工作台，包括在其他组织的工作角色。"`|284d4222 js 1443|—|冻结和解冻根据当前状态选用账号治理确认内容。|

### `shared/locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/departmentBehavior.js`

原消费者位于 `miniprogram/subpackages/scoring/pages/admin/modules/departmentBehavior`，扩展名见表。

|编号|同项|原键|原值|变更前|同名调用|依据及处理|
|---|---|---|---|---|---|---|
|394|—|`copy_3ab009e9ad`|`"部门列表未能加载，请重试"`|ddca0704 js 17|—|部门加载失败由 dictionaryLoadFailed.departments 及重试操作处理。|
|395|—|`copy_59591bcd20`|`"部门列表读取失败"`|e5d5049f js 28|—|控制台日志已删除，用户仍能看到部门加载失败状态。|

### `shared/locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/hrInfoBehavior.js`

原消费者位于 `miniprogram/subpackages/scoring/pages/admin/modules/hrInfoBehavior`，扩展名见表。

|编号|同项|原键|原值|变更前|同名调用|依据及处理|
|---|---|---|---|---|---|---|
|396|—|`copy_028fbc8a93`|`"请先修改列出的问题资料"`|e5d5049f js 848|—|模板冲突改为可逐项查看的阻止报告，取消旧弹框标题。|
|397|—|`copy_0f62b98983`|`"是否驳回这次资料修改？"`|209816c7 js 1587|—|驳回资料申请改用 openProfileRejectDialog。|
|398|—|`copy_3cfda2ecef`|`"有 {0} 项资料不符合新模板要求，请查看明细并修改后重试。"`|e5d5049f js 848|—|冲突项目由模板报告列出，取消只列总数的弹框。|
|399|—|`copy_4f261c7609`|`"资料修改已驳回"`|209816c7 js 1607|—|驳回后结果由新的驳回流程呈现。|
|400|—|`copy_5fbd09dc2e`|`"已补齐 {0} 项基础资料"`|209816c7 js 86|—|完整性检查完成改用 integrityCheckCompleted，不能推断自动补齐数量。|
|401|—|`copy_67f2697101`|`"未提交审核"`|7076ed11 js 1928|异源|个人资料状态使用 describeProfile 统一判断。|
|402|—|`copy_68f7277730`|`"全部部门"`|3209da9c js 172|异源|部门改用目录筛选选项，取消按中文值比较。|
|403|—|`copy_6dbd8065fb`|`"资料修改未能驳回，请刷新详情后查看。"`|209816c7 js 1600|—|驳回失败由专门的驳回流程处理。|
|404|—|`copy_89be75a701`|`"资料未能更新，请刷新详情后查看"`|b7023067 js 2248|异源|模板更新结果依据实际保存及应用状态反馈。|
|405|—|`copy_99f5426801`|`"删除组织成员资料"`|209816c7 js 1688|—|离开组织改用 leaveOrganizationTitle，避免误指永久删除人员资料。|
|406|110、111|`copy_9aec79b593`|`" 条"`|7076ed11 js 3722|—|导入条数改用 importedRecords，单位并入整句。|
|407|112、113|`copy_a68c09e48e`|`" 项"`|7076ed11 js 3019|—|识别资料列数并入 templateColumns 系列模板。|
|408|—|`copy_a751bbfc34`|`"已更新"`|b7023067 js 2254|—|模板保存与应用分开判断，取消无对象的更新成功提示。|
|409|—|`copy_af444f2b01`|`"驳回资料修改"`|209816c7 js 1586|—|驳回标题由专门的驳回弹窗提供。|
|410|—|`copy_b702b25b77`|`"未发现需要补齐的基础资料"`|209816c7 js 86|—|完整性检查完成不再依据零条改动推断无缺项。|
|411|—|`copy_c76384305a`|`"批量资料维护失败"`|209816c7 js 69|—|旧批量维护日志已移除，不影响业务反馈。|
|412|—|`copy_f37be3c249`|`"请选择替换现有资料项，或追加到末尾。"`|7076ed11 js 3012|—|替换或追加的选择由资料列预览及操作按钮呈现。|

### `shared/locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/identityBehavior.js`

原消费者位于 `miniprogram/subpackages/scoring/pages/admin/modules/identityBehavior`，扩展名见表。

|编号|同项|原键|原值|变更前|同名调用|依据及处理|
|---|---|---|---|---|---|---|
|413|—|`copy_b538d2281a`|`"身份类别列表读取失败"`|e5d5049f js 28|—|原身份类别读取日志已撤，失败有字典状态。|
|414|—|`copy_f878df1668`|`"身份类别列表未能加载，请重试"`|ddca0704 js 17|—|身份类别读取失败改用统一字典加载失败提示。|

### `shared/locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/publicationBehavior.js`

原消费者位于 `miniprogram/subpackages/scoring/pages/admin/modules/publicationBehavior`，扩展名见表。

|编号|同项|原键|原值|变更前|同名调用|依据及处理|
|---|---|---|---|---|---|---|
|415|117|`copy_1b631a5d63`|`"，{0} 项操作未完成"`|cfdcd5db js 728|—|公示批量写入按接口返回成功或失败反馈，取消部分失败拼接尾句。|
|416|—|`copy_23e27d9fb0`|`"人事信息加载失败，请稍后重试"`|1a183125 js 555|—|候选改由 publicationAssignmentCandidates 提供，不再单独读取旧人事名单。|
|417|—|`copy_61c8906682`|`"已完成 {0} 项操作"`|cfdcd5db js 728|—|公示批量写入按实际规则类型及数量展示结果。|

### `shared/locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/resultBehavior.js`

原消费者位于 `miniprogram/subpackages/scoring/pages/admin/modules/resultBehavior`，扩展名见表。

|编号|同项|原键|原值|变更前|同名调用|依据及处理|
|---|---|---|---|---|---|---|
|418|—|`copy_bd06e9a531`|`"数据未能加载，请重试。"`|e5d5049f js 312|—|原提示仅用于控制台，评分结果使用当前加载结果处理。|

### `shared/locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/ruleBehavior.js`

原消费者位于 `miniprogram/subpackages/scoring/pages/admin/modules/ruleBehavior`，扩展名见表。

|编号|同项|原键|原值|变更前|同名调用|依据及处理|
|---|---|---|---|---|---|---|
|419|—|`copy_7ef5d3f1ee`|`"没有可生成的评分人类别"`|工作区 js 1142|—|规则生成结果依据当前政策判断，取消旧的零类别分支。|
|420|—|`copy_ba359df757`|`"请输入大于 0 的评分模板权重"`|工作区 js 585|异源|权重不合法使用 extension.templateWeightInvalid。|

### `shared/locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/settingsBehavior.js`

原消费者位于 `miniprogram/subpackages/scoring/pages/admin/modules/settingsBehavior`，扩展名见表。

|编号|同项|原键|原值|变更前|同名调用|依据及处理|
|---|---|---|---|---|---|---|
|421|—|`copy_0a1deb4187`|`"默认组织已更新"`|7076ed11 js 199|—|设置默认组织成功改用默认组织专用语义键。|
|422|120|`copy_0ff87aff65`|`"正在修改默认组织..."`|7076ed11 js 191|—|设置默认组织的加载状态改用语义键。|
|423|—|`copy_53d5e0a0c8`|`"切换失败，请重试"`|7076ed11 js 202|异源|默认组织切换失败使用 createResultError 与 getErrorText。|
|424|—|`copy_a58d703333`|`"设置登录默认组织"`|7076ed11 js 181|—|现有组织设为默认时采用 setSystemDefaultOrganization。|
|425|—|`copy_b3614bb93e`|`"创建失败，请重试"`|7076ed11 js 236|异源|创建组织失败按服务端结果解释。|
|426|123|`copy_e7e3787584`|`"新用户登录后将优先进入「"`|7076ed11 js 182|—|默认组织影响改用完整确认模板，取消引号前缀。|
|427|—|`copy_fcc6193afc`|`"新建登录默认组织"`|7076ed11 js 219|—|新组织设为默认同样采用 setSystemDefaultOrganization。|

### `shared/locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/workGroupBehavior.js`

原消费者位于 `miniprogram/subpackages/scoring/pages/admin/modules/workGroupBehavior`，扩展名见表。

|编号|同项|原键|原值|变更前|同名调用|依据及处理|
|---|---|---|---|---|---|---|
|428|—|`copy_5778bc8da0`|`"职能组列表未能加载，请重试"`|ddca0704 js 17|—|职能组加载失败由字典加载失败状态处理。|
|429|—|`copy_7093ebdf5f`|`"职能组列表读取失败"`|e5d5049f js 38|—|职能组旧日志已撤，失败状态仍在。|

### `shared/locales/zh-CN/generated/subpackages/scoring/pages/score/score.js`

原消费者位于 `miniprogram/subpackages/scoring/pages/score/score`，扩展名见表。

|编号|同项|原键|原值|变更前|同名调用|依据及处理|
|---|---|---|---|---|---|---|
|430|—|`copy_35fabd21a9`|`"当前评分活动"`|c9635e8b wxml 39|异源|评分页旧固定活动标题已撤。网页反向断言取自 308 的另一份资源。|
|431|—|`copy_5a607382b0`|`"请重新打开评分页"`|2b2fd31d js 467|—|评分加载失败区分历史状态与其他失败，取消统一重开页面提示。|
|432|—|`copy_89ac0b1b9d`|`"分）"`|ed0f6c9b wxml 81|—|分值与问题标题分开显示，不拼接尾括号。|

### `shared/locales/zh-CN/generated/subpackages/scoring/pages/scorerTasks/scorerTasks.js`

原消费者位于 `miniprogram/subpackages/scoring/pages/scorerTasks/scorerTasks`，扩展名见表。

|编号|同项|原键|原值|变更前|同名调用|依据及处理|
|---|---|---|---|---|---|---|
|433|—|`copy_937ade982a`|`"部门与身份类别"`|51293712 wxml 104|—|待评分人员由 readonly-person-table 显示，取消旧表头。|

### `shared/locales/zh-CN/generated/subpackages/venue/pages/pendingVenueApprovals/pendingVenueApprovals.js`

原消费者位于 `miniprogram/subpackages/venue/pages/pendingVenueApprovals/pendingVenueApprovals`，扩展名见表。

|编号|同项|原键|原值|变更前|同名调用|依据及处理|
|---|---|---|---|---|---|---|
|434|—|`copy_1fc8f9baba`|`"当前工作角色的待审批事项"`|10904e0b js 68|—|场地待办改到管理页签，取消旧弹窗标题。|
|435|—|`copy_5dbaec0fcf`|`"暂无可选的审批工作角色"`|ff450529 wxml 141|—|下一审批岗位为空由共享人员选择器处理。|
|436|—|`copy_b4432643e3`|`"驳回"`|10904e0b js 361|异源|驳回操作已转至管理页签内的待办组件。|

### `shared/locales/zh-CN/generated/subpackages/venue/pages/venueBooking/venueBooking.js`

原消费者位于 `miniprogram/subpackages/venue/pages/venueBooking/venueBooking`，扩展名见表。

|编号|同项|原键|原值|变更前|同名调用|依据及处理|
|---|---|---|---|---|---|---|
|437|—|`copy_57f8fbd947`|`"小时前"`|7076ed11 js 110|—|提前小时数改用完整时长表示。|
|438|—|`copy_584ba3052b`|`"提前申请不限时长"`|7076ed11 js 104|—|提前申请不限时长由 submissionOpenUnlimited 表达。|
|439|—|`copy_5dbaec0fcf`|`"暂无可选的审批工作角色"`|ff450529 wxml 364|—|首个审批岗位未找到时由共享选择器处理。|
|440|—|`copy_7c25b53857`|`"本次占用"`|488dd36f wxml 204|异源|占用时间进入 venue-activity-detail 组件。|
|441|—|`copy_82b3c19342`|`"分钟前"`|7076ed11 js 109|—|提前分钟数改用 durationMinutes，取消旧后缀。|
|442|—|`copy_9e824e777e`|`"申请截止到借用开始前"`|7076ed11 js 104|—|截止时间由申请时段规则提供完整说明。|
|443|—|`copy_b4432643e3`|`"驳回"`|7076ed11 js 2079|异源|审批结果按具体动作提供完整反馈，取消单字动作拼接。|
|444|—|`copy_b80d60c556`|`"周"`|7076ed11 js 87|—|原周期信息交给场地规则事实模板，取消孤立周单位。|
|445|161、162|`copy_c44dbba9e9`|`" 至 "`|7076ed11 js 85|—|起止日期由完整区间模板表达。|
|446|163|`copy_c895f6c29e`|`"原安排："`|7076ed11 js 88|—|原安排由 originalSchedule 系列模板处理。|
|447|—|`copy_d08fb8244e`|`"日前"`|7076ed11 js 115|—|提前天数改用完整日期规则说明。|
|448|166|`copy_eeb5f0e78e`|`"重复活动有效期："`|7076ed11 js 93|—|重复有效期与次数由完整模板表达。|
|449|—|`copy_fbf78f3644`|`"活动规则"`|488dd36f wxml 205|异源|活动规则进入 venue-activity-detail。|

### `shared/locales/zh-CN/generated/subpackages/venue/pages/venueManage/venueManage.js`

原消费者位于 `miniprogram/subpackages/venue/pages/venueManage/venueManage`，扩展名见表。

|编号|同项|原键|原值|变更前|同名调用|依据及处理|
|---|---|---|---|---|---|---|
|450|—|`copy_02202fc2dc`|`"按步骤审批"`|ff450529 wxml 422|—|多流程审批由规则编辑入口配置，取消旧单选显示。|
|451|170|`copy_04d00bdf17`|`"：不限"`|2c7dad92 js 779|—|借用范围由管理行为统一解释，取消不限后缀。|
|452|—|`copy_082455b28c`|`"审批流程已新增"`|ff450529 js 2061|—|新增流程先进入编辑，未保存前不能声称新增成功。|
|453|—|`copy_26f68cb229`|`"借用时间已保存"`|2c7dad92 js 2050|异源|管理员代订成功改用 bookingCreated。|
|454|—|`copy_35d04fd49e`|`"确定选择（已选"`|4bc8491f wxml 812|—|选择数量从确认按钮移出，取消前半句。|
|455|—|`copy_523e44b520`|`"借用规则"`|2c7dad92 wxml 198|—|借用规则页签由场地管理内容模板展示。|
|456|—|`copy_5da3188f19`|`"是否删除这个场地审批流程？"`|ff450529 js 1209|—|删除流程的确认由当前多流程管理操作负责。|
|457|—|`copy_6980750e90`|`"活动时间"`|2c7dad92 wxml 197|—|活动时间页签由场地管理内容模板展示。|
|458|176|`copy_70d4911767`|`" 场地不开放"`|2c7dad92 js 1851|异源|未开放时段由当前场地时间校验整句说明。|
|459|—|`copy_8dcf3fcf0b`|`"借用事由管理"`|2c7dad92 js 299|异源|借用事由入口在新场地管理台配置。|
|460|—|`copy_91fd6d9600`|`"借用时间"`|2c7dad92 wxml 199|异源|借用时间入口由场地管理内容模板展示。|
|461|—|`copy_9882d5696d`|`"项）"`|4bc8491f wxml 812|—|选中数量移出按钮后不再使用项数尾句。|
|462|182|`copy_abf766aebc`|`" 已被占用"`|2c7dad92 js 1861|—|冲突时刻交给 occupiedRange，明确被占用的时间。|
|463|184、185|`copy_c44dbba9e9`|`" 至 "`|2c7dad92 js 208|—|重复活动起止日期由完整区间表达。|
|464|—|`copy_c47f370afa`|`"选择"`|6c886ca4 wxml 801|异源|选择卡片通过整卡切换，取消独立小标签。|
|465|—|`copy_c70f4ff52a`|`"指定工作角色审批"`|ddca0704 wxml 231|—|审批岗位指定方式改用当前流程配置。|
|466|190|`copy_eeb5f0e78e`|`"重复活动有效期："`|2c7dad92 js 208|—|管理端重复活动有效期交给当前场地规则展示。|
|467|—|`copy_f600823615`|`"步审批"`|ff450529 wxml 251|异源|多流程列表不再拼接审批步数尾句。|

### `shared/locales/zh-CN/generated/utils/api.js`

原消费者位于 `miniprogram/utils/api`，扩展名见表。

|编号|同项|原键|原值|变更前|同名调用|依据及处理|
|---|---|---|---|---|---|---|
|468|—|`copy_db7d9fed8e`|`"请重新选择组织与工作角色"`|7076ed11 js 116|—|不可用岗位使用 feedbackCopy.roleUnavailable。|

### `shared/locales/zh-CN/generated/utils/authContext.js`

原消费者位于 `miniprogram/utils/authContext`，扩展名见表。

|编号|同项|原键|原值|变更前|同名调用|依据及处理|
|---|---|---|---|---|---|---|
|469|—|`copy_53d5e0a0c8`|`"切换失败，请重试"`|cb511535 js 244|异源|切换失败使用工作上下文的具体失败提示。|
|470|—|`copy_97169e852e`|`"请重新打开“组织与工作角色”选择页面"`|cb511535 js 173|—|无法继续切换时使用当前岗位选择专用提示。|
|471|—|`copy_a805235eb4`|`"请选择可访问的组织"`|cb511535 js 284|异源|组织不可选时改用 selectAccessible 系列提示。|

### `shared/locales/zh-CN/generated/utils/organizationActivation.js`

原消费者位于 `miniprogram/utils/organizationActivation`，扩展名见表。

|编号|同项|原键|原值|变更前|同名调用|依据及处理|
|---|---|---|---|---|---|---|
|472|—|`copy_53d5e0a0c8`|`"切换失败，请重试"`|55456103 js 38|异源|组织激活改用 authContext.activateOrganization 处理结果。|

### `server/src/locales/zh-CN/generated/core/models/unifiedIdentity.js`

原消费者位于 `server/src/core/models/unifiedIdentity`，扩展名见表。

|编号|同项|原键|原值|变更前|同名调用|依据及处理|
|---|---|---|---|---|---|---|
|473|—|`copy_4331db909f`|`"岗位"`|209816c7 js 75|—|岗位名称使用完整岗位信息，缺失时使用专门的未任职说明。|

### `server/src/locales/zh-CN/generated/core/routes/admin.js`

原消费者位于 `server/src/core/routes/admin`，扩展名见表。

|编号|同项|原键|原值|变更前|同名调用|依据及处理|
|---|---|---|---|---|---|---|
|474|—|`copy_4c4f7957b4`|`"账号已等待恢复，原微信和其他设备已退出"`|cfdcd5db js 336|—|旧 adminUnbindUser 已返回 410，不再声称解绑必然进入恢复。|
|475|—|`copy_a8944fafcc`|`"当前管理权限无法管理其他管理员"`|209816c7 js 303|—|账号管理先按全局账号权限复核，不沿用按管理员身份一概拒绝的旧提示。|
|476|—|`copy_c535df75ca`|`"请先添加另一名超级管理员"`|a0ae318a js 259|—|最后有效超级管理员由事务复核，不按绑定微信人数判断。|
|477|—|`copy_cc29051f62`|`"已解除微信绑定"`|cfdcd5db js 349|—|adminUnbindUser 返回 410，不能对旧请求提示成功。|
|478|—|`copy_dfd5f185c9`|`"请刷新成员列表"`|cfdcd5db js 318|—|旧管理员解绑入口不再查找目标人员，统一返回退役结果。|
|479|—|`copy_eb00430bd4`|`"请重新选择成员"`|cfdcd5db js 316|异源|旧管理员解绑入口不再自行校验 userId。|

### `server/src/locales/zh-CN/generated/core/routes/auth.js`

原消费者位于 `server/src/core/routes/auth`，扩展名见表。

|编号|同项|原键|原值|变更前|同名调用|依据及处理|
|---|---|---|---|---|---|---|
|480|—|`copy_09ac775d8a`|`"请使用账号恢复更换微信"`|e09f1acc js 272|—|confirmAutoBind 已返回 410，旧自动绑定不再引导更换微信。|
|481|—|`copy_10d3269bb4`|`"请重新选择工作角色"`|a0ae318a js 164|异源|工作上下文由统一认证校验，旧激活接口不再切换岗位。|
|482|—|`copy_13e7aea070`|`"未完成身份认证，请重试"`|e09f1acc js 299|—|原自动绑定失败分支由 confirmAutoBind 固定退役响应替代。|
|483|—|`copy_428c455ba9`|`"微信已绑定"`|e09f1acc js 291|—|旧绑定入口不得再返回微信绑定成功。|
|484|—|`copy_53d5e0a0c8`|`"未切换，请重试"`|a0ae318a js 187|异源|组织激活由统一上下文处理，原未切换分支已撤。|
|485|—|`copy_6a1287aed6`|`"请更新小程序并重新选择工作角色"`|209816c7 js 322|—|旧管理员登录使用 requireUnifiedClient 统一响应。|
|486|—|`copy_6fc6c45b56`|`"请切换到该组织的管理权限"`|a0ae318a js 158|—|管理权限由统一上下文校验，撤下旧组织激活的切换提示。|
|487|—|`copy_80a283f3f0`|`"请重新选择组织和工作角色"`|a0ae318a js 143|异源|组织与岗位组合由当前认证上下文校验，旧参数处理已撤。|
|488|—|`copy_b10d64a68c`|`"请重新登录"`|e09f1acc js 285|异源|旧自动绑定挑战码过期分支不再执行。|
|489|—|`copy_cc9e4b8129`|`"请重新选择组织"`|a0ae318a js 148|异源|激活组织不存在的旧判断已随接口切换退役。|
|490|—|`copy_d0ec43dfe5`|`"人事信息已更新，请重新登录"`|e09f1acc js 256|—|自动绑定不再根据人事信息冲突要求重新登录。|
|491|—|`copy_e9125ff384`|`"该组织中的成员账号已绑定其他微信"`|a0ae318a js 118|—|不再按组织内成员微信查找当前登录人，取消该冲突分支。|
|492|—|`copy_fe40320d45`|`"组织信息已更新，请重新登录"`|e09f1acc js 264|—|自动绑定已退役，不再根据组织信息冲突要求重登。|

### `server/src/locales/zh-CN/generated/core/routes/departments.js`

原消费者位于 `server/src/core/routes/departments`，扩展名见表。

|编号|同项|原键|原值|变更前|同名调用|依据及处理|
|---|---|---|---|---|---|---|
|493|—|`copy_40bf61128c`|`"请先调整该部门的成员"`|209816c7 js 81|—|删除部门前的成员引用改由 dictionaryUsage.deleteUnused 核查。|
|494|—|`copy_77b4594829`|`"请先调整使用该部门的评分人类别"`|209816c7 js 85|—|评分人引用该部门的判断并入统一字典引用服务。|
|495|—|`copy_c209f2986b`|`"请先移除该部门的职能组"`|209816c7 js 83|—|职能组引用部门的判断并入统一字典引用服务。|

### `server/src/locales/zh-CN/generated/core/routes/hr.js`

原消费者位于 `server/src/core/routes/hr`，扩展名见表。

|编号|同项|原键|原值|变更前|同名调用|依据及处理|
|---|---|---|---|---|---|---|
|496|—|`copy_02808711c5`|`"请重新选择{0}"`|cfdcd5db js 101|异源|旧 CSV 导入的序列值校验退出，正式导入使用 hrImportV2。|
|497|—|`copy_120171d734`|`"请修改 {0} 条格式不正确的记录"`|cfdcd5db js 977|—|importHrCsv 已返回 410，不再汇总旧记录校验错误数。|
|498|—|`copy_1364ec67c8`|`"请将{0}控制在 {1} 个字以内"`|cfdcd5db js 84|—|旧导入器的最大文字长度检查已转交新导入流程。|
|499|—|`copy_14a40dcb62`|`"人事信息已删除"`|209816c7 js 524|—|删除组织成员资料根据模型处理结果返回，不可直接宣称删除。|
|500|—|`copy_25da4c9917`|`"请在{0}中填写整数"`|cfdcd5db js 88|异源|旧导入的整数校验已随旧入口退役。|
|501|—|`copy_2a53101dd0`|`"请选择包含表头和人员资料的表格"`|cfdcd5db js 843|—|旧导入不再自行读取表头和数据行。|
|502|—|`copy_2cf6664a49`|`"请将{0}填写至至少 {1} 位"`|cfdcd5db js 93|—|旧导入的最少位数校验退出，新导入负责校验。|
|503|—|`copy_4c4f7957b4`|`"账号已等待恢复，原微信和其他设备已退出"`|80e3fd34 js 803|—|微信解绑与是否需要恢复分开处理，不再固定提示等待恢复。|
|504|—|`copy_503bd17961`|`"请将{0}控制在 {1} 位以内"`|cfdcd5db js 94|—|旧导入的最多位数限制退出，新导入负责校验。|
|505|—|`copy_5840966982`|`"表格未导入，请重试"`|1a663750 js 723|—|导入异常由 sendImportFailure 返回具体结果。|
|506|—|`copy_803a916bfb`|`"请在{0}中填写数字"`|cfdcd5db js 90|异源|旧导入的数字值校验已随旧入口退役。|
|507|—|`copy_8c36023a05`|`"请稍后刷新岗位"`|cfdcd5db js 309|—|listMembershipAssignments 已返回 410，刷新无法恢复该接口。|
|508|—|`copy_946df9f612`|`"请将{0}填写为 {1} 或更大"`|cfdcd5db js 96|—|原最小值校验已随旧导入流程退出。|
|509|—|`copy_b691796f85`|`"人事模板中没有资料项“{0}”"`|cfdcd5db js 910|—|模板列映射错误由新导入流程报告。|
|510|—|`copy_bff02f531d`|`"请将{0}填写至至少 {1} 个字"`|cfdcd5db js 83|—|原最少字数校验已随旧导入流程退出。|
|511|—|`copy_c8029d1c2a`|`"模板已更新，请刷新后重试"`|cfdcd5db js 1098|—|旧导入不再单独判断模板版本是否变化。|
|512|—|`copy_c8aa4ca152`|`"请重新填写{0}日期"`|cfdcd5db js 102|异源|日期格式由新流程校验，旧导入入口返回退役。|
|513|—|`copy_d8d00225f1`|`"请将{0}填写为 {1} 或更小"`|cfdcd5db js 97|—|原最大值校验已随旧导入流程退出。|
|514|—|`copy_e840878ac4`|`"请重新填写{0}手机号"`|cfdcd5db js 103|异源|手机号格式由新流程校验，旧导入入口返回退役。|
|515|—|`copy_f117197c23`|`"请重新填写{0}邮箱"`|cfdcd5db js 104|异源|邮箱格式由新流程校验，旧导入入口返回退役。|
|516|—|`copy_ff3a771974`|`"请先选择人事模板"`|cfdcd5db js 895|—|旧入口已不再自行读取选中的人事模板。|

### `server/src/locales/zh-CN/generated/core/routes/hrProfile.js`

原消费者位于 `server/src/core/routes/hrProfile`，扩展名见表。

|编号|同项|原键|原值|变更前|同名调用|依据及处理|
|---|---|---|---|---|---|---|
|517|—|`copy_10d3269bb4`|`"请重新选择工作角色"`|b4067741 js 229|异源|本人资料通过 resolveSelfHrProfileSubject 识别，不按旧角色关联失败处理。|
|518|—|`copy_1198118dbe`|`"请修改后重新提交"`|209816c7 js 663|—|资料驳回通知基于审核事件与拒绝原因，取消旧通用指引。|
|519|—|`copy_7ba1f77c14`|`"管理员已驳回本次修改"`|209816c7 js 654|—|记录实际审核事件，不再固定写入旧驳回理由。|
|520|—|`copy_b10d64a68c`|`"请重新登录"`|b4067741 js 228|异源|由本人资料主体解析处理登录状态，不将没有微信关联视为未登录。|
|521|—|`copy_b71a0c7ed7`|`"请重新打开小程序"`|cfdcd5db js 484|异源|旧快照写接口返回 410，重新打开无法恢复旧接口。|

### `server/src/locales/zh-CN/generated/core/routes/identities.js`

原消费者位于 `server/src/core/routes/identities`，扩展名见表。

|编号|同项|原键|原值|变更前|同名调用|依据及处理|
|---|---|---|---|---|---|---|
|522|—|`copy_20bec31d0c`|`"请先调整使用该身份类别的评分范围"`|209816c7 js 85|—|身份类别被评分对象引用时，由统一字典引用服务反馈。|
|523|—|`copy_49f1c93054`|`"请先调整使用该身份类别的成员岗位"`|209816c7 js 81|—|成员岗位引用身份类别时，由统一字典引用服务反馈。|
|524|—|`copy_7d27c30831`|`"请先调整使用该身份类别的评分范围"`|209816c7 js 83|—|评分人引用身份类别时，由统一字典引用服务反馈。|

### `server/src/locales/zh-CN/generated/core/routes/org.js`

原消费者位于 `server/src/core/routes/org`，扩展名见表。

|编号|同项|原键|原值|变更前|同名调用|依据及处理|
|---|---|---|---|---|---|---|
|525|—|`copy_20ca49e5e7`|`"请先登录"`|a0ae318a js 46|异源|组织管理请求使用 resolveRequestAdmin 识别操作者。|

### `server/src/locales/zh-CN/generated/core/routes/workGroups.js`

原消费者位于 `server/src/core/routes/workGroups`，扩展名见表。

|编号|同项|原键|原值|变更前|同名调用|依据及处理|
|---|---|---|---|---|---|---|
|526|—|`copy_6664216a6e`|`"请先调整该职能组的成员"`|209816c7 js 97|—|职能组的成员引用由 dictionaryUsage.deleteUnused 核查。|

### `server/src/locales/zh-CN/generated/core/services/currentActor.js`

原消费者位于 `server/src/core/services/currentActor`，扩展名见表。

|编号|同项|原键|原值|变更前|同名调用|依据及处理|
|---|---|---|---|---|---|---|
|527|—|`copy_c22a252e97`|`"请先登录"`|209816c7 js 74|异源|操作者通过认证上下文识别，撤销旧的登录前置判断。|
|528|—|`copy_c99b2ee9e2`|`"当前岗位已失效"`|209816c7 js 98|—|岗位有效性由当前操作者解析复核，取消旧岗位匹配分支。|

### `server/src/locales/zh-CN/generated/middleware/orgContext.js`

原消费者位于 `server/src/middleware/orgContext`，扩展名见表。

|编号|同项|原键|原值|变更前|同名调用|依据及处理|
|---|---|---|---|---|---|---|
|529|—|`copy_c22a252e97`|`"请先登录"`|209816c7 js 117|异源|组织中间件的认证失败已改用 copy_80a283f3f0。|
|530|—|`copy_cc9e4b8129`|`"请重新选择组织"`|209816c7 js 130|异源|组织由认证上下文提供，不再接受旧请求头指定。|

### `server/src/locales/zh-CN/generated/modules/audit/routes/auditAdmin.js`

原消费者位于 `server/src/modules/audit/routes/auditAdmin`，扩展名见表。

|编号|同项|原键|原值|变更前|同名调用|依据及处理|
|---|---|---|---|---|---|---|
|531|—|`copy_03d69a9d28`|`"请重新选择文件"`|cfdcd5db js 892|异源|verifyAuditFile 已返回 410，重新选择文件无法恢复旧接口。|
|532|—|`copy_cb20eb18bc`|`"印章分配已更新"`|65a0109b js 538|—|saveStampGrants 按授权保存结果返回 stampCopy.saved。|

### `server/src/locales/zh-CN/generated/modules/audit/routes/auditFile.js`

原消费者位于 `server/src/modules/audit/routes/auditFile`，扩展名见表。

|编号|同项|原键|原值|变更前|同名调用|依据及处理|
|---|---|---|---|---|---|---|
|533|—|`copy_0137b35177`|`"单个签名图片过大"`|e09f1acc js 393|—|合并签名旧入口只返回 410，不再在该入口判单个图片大小。|
|534|—|`copy_044ddd451a`|`"文件已过期，请重新上传"`|1a183125 js 245|—|文件读取统一由 readStoredAuditFile 处理，避免直接推定过期。|
|535|—|`copy_208830216b`|`"文件已被清理"`|e09f1acc js 406|—|原签名合并入口不再获取存储文件，无法判定已清理。|
|536|—|`copy_3b3ae2f786`|`"单次最多处理20个签名"`|e09f1acc js 384|—|原合并入口已退役，旧签名数量限制不适用于当前流程。|
|537|—|`copy_709e45d760`|`"图片像素尺寸过大"`|e09f1acc js 418|—|原合并入口已退役，该处像素限制判断已取消。|
|538|—|`copy_a3b626d8c1`|`"PDF页数超过100页限制"`|e09f1acc js 466|—|原合并入口已退役，该处 PDF 页数限制判断已取消。|
|539|—|`copy_b152533537`|`"请重新选择签名图片"`|e09f1acc js 389|—|原合并入口不再逐张读取签名图片。|
|540|—|`copy_f66ff9f7b5`|`"签名图片总量过大"`|e09f1acc js 398|—|原合并入口不再计算签名图片总体积。|

### `server/src/locales/zh-CN/generated/modules/audit/routes/auditSignature.js`

原消费者位于 `server/src/modules/audit/routes/auditSignature`，扩展名见表。

|编号|同项|原键|原值|变更前|同名调用|依据及处理|
|---|---|---|---|---|---|---|
|541|—|`copy_6f376151a2`|`"文件缺失，无法验证签名"`|5ea590ee js 143|—|缺少文件时由现有逐文件核验结果描述。|
|542|—|`copy_c6b6dad622`|`"非 PDF 文件"`|5ea590ee js 143|—|非 PDF 情形按文件类型处理，旧双分支消息已撤。|

### `server/src/locales/zh-CN/generated/modules/audit/routes/auditUser.js`

原消费者位于 `server/src/modules/audit/routes/auditUser`，扩展名见表。

|编号|同项|原键|原值|变更前|同名调用|依据及处理|
|---|---|---|---|---|---|---|
|543|—|`copy_162d055e98`|`"请先绑定人事信息"`|1a183125 js 305|异源|提交人使用 resolveAuditAssignmentActor 鉴别，避免误引导绑定。|
|544|—|`copy_3fff5a4097`|`"所选第一步审批人已不符合审批条件"`|209816c7 js 503|—|首步审批人由 narrowTemplateStepConditions 收窄并复核。|
|545|—|`copy_6ae85136ce`|`"请重新选择签名"`|cfdcd5db js 1449|异源|签名处理进入文件准备和签署校验，旧单一重选分支已撤。|
|546|—|`copy_7946f0a5a8`|`"审核已提交，审批流程已启动"`|3a2727b3 js 2243|—|重提需要创建新轮次并复核，不能直接宣称流程已启动。|

### `server/src/locales/zh-CN/generated/modules/audit/services/todoService.js`

原消费者位于 `server/src/modules/audit/services/todoService`，扩展名见表。

|编号|同项|原键|原值|变更前|同名调用|依据及处理|
|---|---|---|---|---|---|---|
|547|—|`copy_5d43cbef1a`|`"学号 "`|ee00fb7f js 143|—|待办说明改用 profileReviewDescription，禁止重现学号。|
|548|—|`copy_c9fa920da1`|`" · 待审核补充资料"`|ee00fb7f js 143|—|待审核说明由完整模板生成，撤下学号后缀。|

### `server/src/locales/zh-CN/generated/modules/scoring/routes/activities.js`

原消费者位于 `server/src/modules/scoring/routes/activities`，扩展名见表。

|编号|同项|原键|原值|变更前|同名调用|依据及处理|
|---|---|---|---|---|---|---|
|549|—|`copy_48f70c55c9`|`"该活动已有评分记录，如需调整评分对象，请新建活动"`|59115bd2 js 99|—|历史引用冲突由当前活动逻辑判断，不沿用旧粒度限制。|
|550|—|`copy_61d3d82d79`|`"请重新选择评分对象"`|209816c7 js 84|—|活动按岗位及目标类型配置，撤下旧粒度选择错误。|

### `server/src/locales/zh-CN/generated/modules/scoring/routes/publications.js`

原消费者位于 `server/src/modules/scoring/routes/publications`，扩展名见表。

|编号|同项|原键|原值|变更前|同名调用|依据及处理|
|---|---|---|---|---|---|---|
|551|—|`copy_162d055e98`|`"请先绑定人事信息"`|209816c7 js 960|异源|查看公示使用当前授权主体，不按旧用户关联要求补绑人事。|
|552|—|`copy_5d7d52909c`|`"该身份的评优权限已分配"`|e09f1acc js 374|—|旧评优授权接口返回退役，不再自行查重。|
|553|—|`copy_5ece2c09c8`|`"请选择目标身份"`|e09f1acc js 310|异源|旧查看权限接口返回退役，不再要求选目标身份。|
|554|—|`copy_6268aa5c49`|`"评优指定已移除"`|cfdcd5db js 515|—|旧移除指定接口返回退役，不能返回成功。|
|555|—|`copy_7a700bfd4b`|`"请先授予结果查看权限"`|e09f1acc js 368|—|旧评优授权接口不再自行判断查看权限是否先授予。|
|556|—|`copy_8f467e6dad`|`"评优名单指定权限已保存"`|e09f1acc js 397|—|旧接口已退役，不能宣称评优指定权限保存成功。|
|557|—|`copy_a6a63b1fc4`|`"查看权限已删除"`|e09f1acc js 333|—|旧接口已退役，不能宣称查看权限删除成功。|
|558|—|`copy_b2b03f8fa2`|`"请重新选择评优人选"`|cfdcd5db js 513|—|旧移除指定接口不再校验人选编号。|
|559|—|`copy_b713e58b64`|`"查看权限已创建"`|e09f1acc js 321|—|旧接口已退役，不能宣称查看权限新建成功。|
|560|—|`copy_bba7f8b8ba`|`"请使用普通岗位身份"`|209816c7 js 962|异源|现按实际授权主体校验，不再一概要求切换普通岗位。|
|561|—|`copy_df60c34fc6`|`"请完整填写授权信息"`|e09f1acc js 308|—|旧查看权限写接口已撤，不再校验旧授权参数。|
|562|—|`copy_f60a08009f`|`"查看权限已更新"`|e09f1acc js 317|—|旧接口已退役，不能宣称查看权限更新成功。|
|563|—|`copy_ff90093cad`|`"评优指定权已删除"`|e09f1acc js 421|—|旧接口已退役，不能宣称评优指定权删除成功。|

### `server/src/locales/zh-CN/generated/modules/scoring/routes/rules.js`

原消费者位于 `server/src/modules/scoring/routes/rules`，扩展名见表。

|编号|同项|原键|原值|变更前|同名调用|依据及处理|
|---|---|---|---|---|---|---|
|564|—|`copy_97abe52b9d`|`"，顺序："`|1a183125 js 349|—|导出规则的模板顺序由完整格式化模板表达。|
|565|—|`copy_cd5cb36ed6`|`"请在权重和顺序中填写正整数"`|工作区 js 307|—|权重和顺序的有效范围由新评分规则校验，不能笼统要求均为正整数。|
|566|—|`copy_de6991a9f2`|`"（权重："`|1a183125 js 349|—|导出规则的模板权重由完整格式化模板表达。|

### `server/src/locales/zh-CN/generated/modules/scoring/routes/scoring.js`

原消费者位于 `server/src/modules/scoring/routes/scoring`，扩展名见表。

|编号|同项|原键|原值|变更前|同名调用|依据及处理|
|---|---|---|---|---|---|---|
|567|—|`copy_af9ac03fc1`|`"未保存评分，请重试"`|3a2727b3 js 747|—|保存使用本次候选记录编号，取消无查询结果即断言未保存的旧判断。|
|568|—|`copy_bce1328642`|`"评分范围已更新，请重新进入评分页"`|5e3d16d0 js 1015|—|评分历史和结果读取流程调整，撤下旧范围变化分支。|

### `server/src/locales/zh-CN/generated/modules/scoring/routes/templates.js`

原消费者位于 `server/src/modules/scoring/routes/templates`，扩展名见表。

|编号|同项|原键|原值|变更前|同名调用|依据及处理|
|---|---|---|---|---|---|---|
|569|—|`copy_d976fb44d6`|`"请填写评分问题"`|1a183125 js 108|异源|规范化问题后校验整组，不能用单一的未填问题表示所有错误。|

### `server/src/locales/zh-CN/generated/modules/venue/routes/venueAdmin.js`

原消费者位于 `server/src/modules/venue/routes/venueAdmin`，扩展名见表。

|编号|同项|原键|原值|变更前|同名调用|依据及处理|
|---|---|---|---|---|---|---|
|570|—|`copy_c4a10a56e4`|`" 审批通过，进入下一步"`|209816c7 js 876|—|旧管理员多步审批入口返回 410，不能再宣称已进入下一步。|
|571|—|`copy_cba470e634`|`"审批状态已变化，请刷新"`|209816c7 js 854|—|原审批写入改为拒绝旧流程请求，不再经由该分支判断状态变化。|

### `server/src/locales/zh-CN/generated/modules/venue/routes/venueApprovalAdmin.js`

原消费者位于 `server/src/modules/venue/routes/venueApprovalAdmin`，扩展名见表。

|编号|同项|原键|原值|变更前|同名调用|依据及处理|
|---|---|---|---|---|---|---|
|572|—|`copy_11748a2634`|`"规则已更新"`|cfdcd5db js 362|异源|旧单独写规则接口已返回 410，不能宣称规则更新成功。|
|573|—|`copy_40d13b479c`|`"请重新选择审批步骤"`|cfdcd5db js 314|—|旧删除步骤接口已返回 410，不再检查旧步骤参数。|
|574|—|`copy_4b77534e2a`|`"步骤已保存"`|cfdcd5db js 187|—|旧单独保存步骤接口已返回 410，不能宣称已保存。|
|575|—|`copy_67f5f44b1e`|`"规则已删除"`|cfdcd5db js 379|异源|旧删除步骤规则接口已返回 410，不能报告规则已删除。|
|576|—|`copy_6ee33fb024`|`"审批流程已创建"`|cfdcd5db js 136|—|创建流程通过整套流程保存，旧入口已返回 410。|
|577|—|`copy_72d2fe8b04`|`"步骤已删除"`|cfdcd5db js 316|—|旧删除步骤接口已返回 410，不能宣称步骤删除成功。|
|578|—|`copy_782bc123ee`|`"审批流程已更新"`|cfdcd5db js 132|—|更新流程通过整套流程保存，旧入口已返回 410。|
|579|—|`copy_a5f604a639`|`"请重新打开审批设置"`|cfdcd5db js 175|—|旧保存步骤接口已返回 410，重开审批设置不能恢复旧调用。|
|580|—|`copy_b069f9d0fd`|`"请刷新审批步骤后重试"`|cfdcd5db js 335|—|旧保存步骤规则接口已返回 410，刷新步骤不能恢复旧调用。|
|581|—|`copy_cf3264f4d8`|`"规则已创建"`|cfdcd5db js 362|异源|旧单独写规则接口已返回 410，不能宣称规则创建成功。|
|582|—|`copy_e0725727f3`|`"请重新选择审批规则"`|cfdcd5db js 377|—|旧删除步骤规则接口已返回 410，无需提示重新选择旧参数。|
