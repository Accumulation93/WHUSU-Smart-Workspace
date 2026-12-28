# 选择器、选项与操作按钮

## 维护入口

小程序的人员和对象选择器共用一份 [窗口模板](../miniprogram/components/personnel-picker/personnel-picker.wxml) 和 [窗口样式](../miniprogram/components/personnel-picker/personnel-picker.wxss)。对象组件通过 `include` 和 `@import` 引用它们。标题、搜索、已选区、候选区、滚动及底栏改一次便会同时更新。两个入口分别处理岗位和对象的数据，页面继续负责候选权限、保存和错误处理。

| 用途 | 小程序 | 网页 |
| --- | --- | --- |
| 弹窗内选择 | `personnel-picker`、`scoring-object-picker` | [SelectionDialog.vue](../web/src/components/SelectionDialog.vue) 负责显示，PersonnelPicker 和 ObjectSelectionDialog 负责数据 |
| 整行选择卡 | [selection-rows.wxss](../miniprogram/styles/selection-rows.wxss) 的 `ui-choice-row` 和 `is-selected` | [parity.css](../web/src/styles/parity.css) 的 `selection-option-card` 和 `selection-option-card-selected` |
| 页内短选项 | [choices.wxss](../miniprogram/styles/choices.wxss) 的 `ui-choice` 和 `is-selected` | [components.css](../web/src/styles/components.css) 的 `compact-choice` 配合 `aria-pressed` 或原生勾选状态 |
| 主操作、次操作、危险操作 | [app.wxss](../miniprogram/app.wxss) 的 `primary-btn`、`secondary-btn`、`danger-btn` | `btn` 加 `btn-primary`、`btn-secondary` 或 `btn-danger` |
| 双列操作组 | `button-row ui-action-pair` | `selection-actions` |

短选项和横滑筛选选项选中时采用“选择组织”的深蓝渐变与白字。两端用 `--ui-choice-selected-fill` 控制同一配色。实际点击表面只画一层背景，使用 `no-repeat border-box`，保持选中前后的边框占位、圆角和文字中心不变。禁止叠加描边、独立底板或偏移的伪元素。勾选、移除和箭头图标跟随文字色，部门标签保留自己的配色。整行人员卡保留原来的蓝边和淡蓝背景。按钮组只规定布局，每个按钮各自处理点击、禁用和加载。导航页签、只读标签、输入框和整张业务卡不套用短选项或操作按钮样式。

网页的横向短选项列表用 `CompactChoiceStrip`。单项宽度最多为可见内容宽度，长值在项内折行。鼠标选择或键盘聚焦后，把当前整项滚入可见范围并保留内边距。清空时回到首项，仍由键盘操作列表时保留焦点。蓝底选项里的职能组部门标签跟随文字色，卡片、已选摘要和人员标签保持原来配色。

职能组主标题只写组名。部门放独立标签，筛选及保存以实际 ID 区分同名组。人员卡以姓名为主，每个岗位的标签单独成行。性质用橙色、部门用蓝色、职能组用绿色、身份用天蓝色，额外岗位用紫色。使用文字区分含义，不能只靠颜色。小程序使用 `ui-role-tag` 和 `ui-role-tag-nature`、`ui-role-tag-department`、`ui-role-tag-workGroup`、`ui-role-tag-identity`、`ui-role-tag-role` 中的一种，网页使用 [AssignmentTags.vue](../web/src/components/AssignmentTags.vue) 和 [WorkGroupLabel.vue](../web/src/components/WorkGroupLabel.vue)。

确认选择后，任务卡、名单、审批人和成员详情继续使用同一套标签。小程序使用 [roleTags](../miniprogram/components/personnel-picker/personnelPickerModel.js)，网页使用 `AssignmentTags`。部门与组的名称即使相同也各占一枚标签。旧摘要只补充尚未展示的岗位信息，组名内部的间隔号保留。若详情已分行显示维度，标题不再重复这些字段。历史岗位缺失时沿用对应提示，不用现在的任职替换。

从指定部门切到全部部门或换成指定人员时，确认值须移除不再生效的部门、组编号。仍有效的工作性质条件和其他岗位不得被一起清空。返回结果页复用列表前，按当前允许查看的目录复核所选条件。界面上显示的筛选条件必须与查询和导出一致。

## 小程序接口和调用

在宿主的 JSON 里注册组件。原始路径分别为 `/components/personnel-picker/personnel-picker` 与 `/components/scoring-object-picker/scoring-object-picker`。分包内的引用按项目分包工具配置，禁止直接改 `package-resources` 下的副本。

### 按岗位或自然人选择

评分人类别和指定被评人共用[管理端模板](../miniprogram/subpackages/scoring/pages/admin/adminWorkbenchContent.wxml)中的 `rule-personnel`。两者在 [confirmRuleScorerPicker](../miniprogram/subpackages/scoring/pages/admin/modules/ruleBehavior.js) 中按当前编辑位置分别写回。

```xml
<personnel-picker visible="{{ruleScorerPicker}}" title="{{scoringExtension.chooseScorers}}"
  options="{{ruleScorerOptions}}" value="{{ruleScorerValue}}"
  selection-level="assignment" multiple="{{true}}"
  bindcancel="closeRuleScorerPicker" bindconfirm="confirmRuleScorerPicker" />
```

- `options` 传已授权的岗位，或带 `assignments` 的人员。`selection-level="assignment"` 默认一岗一卡，以 `assignmentId` 区分。`person` 按人员主键合并，一人一卡列出全部岗位。单选传 `multiple="{{false}}"`。
- `value` 为已选键或条目数组。`confirm` 返回 `event.detail.keys` 和 `event.detail.items`。允许确认空数组。`cancel` 不写回。`emit-selection-change` 打开后，`selectionchange` 仅返回草稿数量 `count`。
- `loading`、`error-text` 与 `bindretry` 处理加载。`confirm-disabled`、`confirm-loading` 控制确认。人员卡和搜索不展示或使用学号。
- [审核配置](../miniprogram/subpackages/scoring/pages/admin/modules/auditBehavior.js)的步骤与发起条件共用岗位入口。自然人单选使用 `confirmSharedAuditPersonnelPicker`。原有权限检查和保存字段分别留在业务方法中。

### 按对象选择，可选筛选条件

[评分规则](../miniprogram/subpackages/scoring/pages/admin/modules/ruleBehavior.js)的 `openRuleCriterion` 按当前维度生成候选和筛选条件。已指定部门时保留全部已选部门，包括还没有组的部门。未指定时根据可选组列出部门，只有一个候选部门也不预选。

```js
const departmentIds = Array.isArray(criteria.departmentIds) ? criteria.departmentIds : [];
const ids = new Set(departmentIds.length ? departmentIds :
  options.filter(item => !item.removeOnly).map(item => item.departmentId));
const filters = [{
  key: 'departmentId',
  label: pickerCopy.department,
  defaultId: departmentIds.length === 1 ? departmentIds[0] : '',
  options: departments.filter(item => ids.has(item.id)).map(({ id, name }) => ({ id, name }))
}];
```

```xml
<scoring-object-picker visible="{{ruleObjectPicker}}" criterion="{{true}}"
  title="{{ruleCriterionTitle}}" options="{{ruleObjectOptions}}" value="{{ruleObjectValue}}"
  filters="{{ruleObjectFilters}}" bindcancel="closeRuleObjectPicker"
  bindconfirm="confirmRuleObjectPicker" />
```

- `options` 的每项至少包含唯一的 `id` 和 `name`，可带 `departmentId`、`departmentName`、`groupName`、`description`、`extra`。职能组名称与部门名分开传。失效旧项传 `removeOnly: true`，取消后不能被全选重新加入。
- 对象选择使用完整目录确认旧值。只有真实冲突的项才传 `removeOnly: true` 和可选的 `unavailableReason`。组件展开已选区，将冲突项排在可用项前面并标橙色“待核对”。确认前需移除冲突项。移除后即使切到全部或搜索也不再出现，取消再打开则按原值恢复。公示配置中业务允许保留的历史分组同时传 `keepOnConfirm: true`，保留时可确认，移除后不能重新加入。普通筛选隐藏的选项无需这两个标记。
- 人员搜索时，关键词中的岗位信息和部门、职能组、身份等筛选条件须命中同一份任职。姓名可直接匹配本人。组名和部门分开显示。若同部门的原名去掉前缀后相同，只给原来带前缀的组加“（含部门名）”。有多个带前缀的原名时，按去重后的原名排序追加序号，当前目录内筛选不重新编号。两端只用 `personnelPicker.groupWithDepartment` 生成显示文字，检索既能用原名，也能用卡片上的完整标签。确认保留原始编号，禁止用简写合并。
- 两端都用 [workGroupLabels.js](../shared/workGroupLabels.js) 处理名称。单条记录用 `shortGroupName(name, departmentName)`，只有可核实的部门前缀才移除，组名内部的间隔号保留。多条记录用 `groupLabels(rows, personnelPicker.groupWithDepartment)` 传入同一份完整可见目录。每行给出 `name`、`departmentName` 和可用的 `departmentId`，返回的标题按输入顺序一一对应。已有组名占用自动标记时跳过该编号。网页目录的 `displayName` 只用于展示，小程序的 `originalName` 保留用于搜索的原名，不能反向解析标签来确定归属。
- 使用 `buildAssignmentLabelSearch(rows, keyword)` 判断旧岗位摘要是否参与本次检索。只在查询完整组名时排除同部门内由字段拼接导致的误匹配。岗位名称、身份、部门、组原名和显示标签仍可分别检索。
- 指定部门后，职能组筛选的部门选项取指定编号与当前可见部门目录的交集。所选部门暂时没有职能组时仍要显示该部门和空结果。多选不遗漏没有组的部门，清空筛选不能扩大权限。部门已能唯一确定时，筛选值可以省去重复的部门标签，候选卡和已选项仍保留归属。
- `filters` 的各项使用 `{ key, label, options: [{ id, name }], defaultId?, allLabel? }`。每一行按候选的同名字段匹配，单值须相等，数组命中其中一个即可。多行之间及关键词之间同时满足。无可用选项的行不显示。切换筛选保留其他选中项。筛选仅缩小已授权的候选，不能扩展权限。
- 职能组继承上一级部门条件。调用方先通过 [workGroupScope.js](../miniprogram/utils/workGroupScope.js) 将候选限定在允许的部门内。选定一个部门时把该部门的 ID 传给 `defaultId`，多部门默认展示所选部门的并集，不限部门时展示全部有权查看的组。搜索、刷新候选和手动选择“全部”不能扩大该范围。切换部门后按组 ID 保留交集，取消操作保留原选择。
- 小程序人员选择器通过 `knownGroupDepartment` 核对匹配岗位的部门编号，再把唯一可确认的部门名传给 `<list-filter-row department-context="{{groupDepartmentContext}}">`。这个参数只省去横向筛选行中重复的部门标签。多部门、不限、编号缺失或同名部门无法区分时保留标签。候选、已选和读屏名称始终保留部门。运行 `node scripts/list-filter-row-test.js` 和 `node scripts/personnel-picker-test.js` 检查这几种状态。
- 每次打开按当前有效的 `defaultId` 初始化。若外层从甲部改为乙部或取消部门限制，未手动切换过的筛选也要跟随，即使候选数组没有变化。使用者主动选择的部门或“全部”优先，直到该选项失效或关窗。必选分页在没有默认值时保留当前有效页。切换筛选不能清空已选草稿。
- 人员目录刷新时，部门编号相同才跟随改名。原编号消失或新名称无法唯一定位原编号时，撤销对应的部门与职能组筛选，不能仅凭同名自动指向另一个部门。旧接口没有编号时保留旧名称匹配。保留失效的已选项供移除，恢复有效前不能确认。部门与职能组分开显示，跨部门同名组分别选择。
- 组织配置接收时，候选、确认后显示的岗位与原始来源分开处理。候选按完整目录生成显示名，已知部门另给标签，同名组用同一套编号消歧。来源摘要或自定义说明无结构数据时保留原文，禁止用拆分字符串猜测部门。保存传原编号。只有明确的空选择才允许清空。
- 评分活动选择系统职能组时，按系统来源编号查本次可见的工作组目录。评分规则和公示复用 [scoringObjectChoices.js](../shared/scoringObjectChoices.js)。部门和自定义分组分别传入筛选项，取两者交集。候选只碰巧来自一个部门、外层未指定部门时，不设置默认值，避免隐藏自定义对象。清空筛选仍只展示原权限范围。公示配置仅有岗位目录时，按职能组 ID 关联，所有岗位指向同一可见部门才补标签。缺少依据就保留原对象，不根据名称、分组名或另一组织的目录推断。
- 组织间复制按目标条件的部门过滤目标职能组。旧接口缺少所属部门时保留原有名称和编号，不拆分历史名称。相同组名不可相互替换。明确的部门冲突和目录失效分开处理，重新确认未变的部门不能替用户删除失效项。
- 小程序从嵌套属性接收的数组可能是连续数字键对象。用 [pickerList.js](../miniprogram/utils/pickerList.js) 读取，不将业务编号字典按顺序转成候选。
- 传 `[]` 隐藏筛选行。省略时，普通评分对象沿用 `groupName` 分组，`criterion` 模式默认无自动分组。原有 `departments` 接口继续支持按指定部门逐页核对数量，传 `[{ deptId, deptName }]` 时匹配候选的 `deptId`。[场地管理](../miniprogram/subpackages/venue/pages/venueManage/venueManagementBehavior.js)和审核配置均保留逐部门校验。
- `value` 为 ID 数组，`confirm` 返回 `event.detail.ids`，`selectionchange` 只返回 `count`。确认前只改草稿。全选只加入可见结果。`filtered-bulk` 使取消全选仅移除当前可见项，默认清空全部。可额外开启 `allow-clear-all`。参见[组织复制](../miniprogram/subpackages/org/pages/organizationCopy/organizationCopy.wxml)。
- `busy` 阻止提交中的更改，`confirm-disabled` 可阻止确认。用 `keyword-placeholder`、`empty-text`、`no-match-text` 区分搜索、无候选和没有匹配结果。文案从语言库引用。

### 单选一个职能组

[场地审批规则](../miniprogram/subpackages/venue/pages/venueManage/venueManagementContent.wxml)使用同一个对象窗口处理多选条件和普通预约的单选职能组。单选仍传数组，设置 `single="{{true}}"`，允许清空时再传 `allow-clear-all="{{true}}"`。选择第二个组替换草稿中的第一个，再点同一组取消选择。窗口内不提供全选。取消不写回，确认事件的 `detail.ids` 为零个或一个组 ID。调用方须按业务规则判断空值能否保存。

网页 [VenueApprovalRules.vue](../web/src/components/VenueApprovalRules.vue) 在同一场景传 `single` 给 `DictionaryPicker`。收起后小程序使用角色标签，网页使用 `WorkGroupLabel`。多条条件摘要使用小程序 `workGroupScope` 的 `summaryProjector` 和网页 `WorkGroupScopeSummary`，分开显示组名和部门。禁止从展示文字拆分 ID。

## 网页与回归

网页 [PersonnelPicker](../web/src/components/PersonnelPicker.vue) 的 `mode` 为 `assignment` 或 `person`，`value` 与 `confirm` 使用条目数组。网页 [DictionaryPicker](../web/src/components/DictionaryPicker.vue) 和 [ScoringObjectPicker](../web/src/components/ScoringObjectPicker.vue) 复用 [ObjectSelectionDialog](../web/src/components/ObjectSelectionDialog.vue)，传入筛选数组与 ID 数组，确认返回 ID 数组。参见 [ScoringParticipantScope.vue](../web/src/components/ScoringParticipantScope.vue)。

选择区单独展示当前已选项。筛选使已选项暂时不可见时，仍应允许在已选区移除可改项，禁用、保存中、只读或禁止移除的条目除外。键盘移除后优先聚焦同一位置的下一项，末项移除后回到本窗口的已选摘要。取消后恢复打开前的值。

小程序共用窗口在改变筛选和搜索词后从第一项显示。即使连续搜索得到相同结果，也要复位候选区。勾选、取消某项、移除和展开已选区时保留阅读位置。网页短屏或大字号下，标题、正文和操作区各自保留空间。单张卡片超过可见正文高度时，在正文内滚动查看首尾，键盘切换焦点后仍须能操作。

修改源文件后运行 `node scripts/miniprogram-package-resources.js --write`，再运行 `node scripts/ui-audit.js --strict`、`node scripts/personnel-picker-test.js`、`node --test server/test/scoringObjectPickerMini.test.js`。核对两端取消、清空、选中回显、同名跨部门、同人多岗、长文本末项与底栏。浏览器和开发者工具的结果不能替代实体手机及平板现场验证。

## 部门和职能组联动

日程和通讯录都从 [contactDirectoryView.js](../shared/contactDirectoryView.js) 取得候选，调用只需要当前授权目录、本条条件和语言对象。目录中的组应保留原名、所属部门 ID 和短名。未经授权的组不能进入候选集合。组的主标题只显示组名，部门作为独立标签，搜索同时匹配原名和展示名。同一部门出现短名冲突时使用共享的同名标记。

候选区只在筛选条已显示唯一部门、部门编号和完整名称与该条目相符时省略重复的部门标签。展开已选、清除筛选、搜索命中跨部门同名组、部门归属不明确、多归属、同名部门或旧项时保留标签。禁止根据当前搜索结果的数量推断归属。小程序共用的已选摘要行预留清空、展开操作的最小高度，首次勾选和取消末项时，同一位置的候选不得上下跳动。

```js
const pickerState = directory.groupPicker(metadata, clause, labels);
const change = directory.groupPickerChange(metadata, clause, selectedIds, labels);
```

- 第一次调用返回 `{ options, filters, value }`。只有手选职能组时才打开。指定一个部门时选中它，包括该部门没有组的情况。多个部门只在已选部门中筛选；未指定时使用授权目录。切到“全部”只清除弹窗内筛选，不能扩大业务范围。选择同部门和同职能组时，分别按具体条件解释，不能推测当前操作者所属部门。
- 第二次调用发生在确认后，需传入最新目录。结果为空说明无法采用本次选择，不能提交。结果的 `patch` 为空表示没有变化。存在 `dialog` 时先确认，核对仍为原编辑对象且有权操作后再应用 `patch`。取消、关闭、切换组织或权限失效均不得提交旧草稿。
- 小程序示例见 [日程条件](../miniprogram/components/calendar-conditions/calendar-conditions.js) 和 [通讯录规则](../miniprogram/components/contact-directory/contact-directory.js)。两处都用 `scoring-object-picker`，不在条件下铺开全部组。普通预约在 [场地规则](../miniprogram/subpackages/venue/pages/venueManage/venueManagementBehavior.js) 的 `refreshBookingRuleReferences` 中先整理组目录。不能根据对象恰好拥有部门字段推断它是职能组。
- 网页示例见 [日程](../web/src/components/CalendarConditions.vue) 和 [通讯录](../web/src/components/ContactDirectoryAdmin.vue)。两个页面共用 [ScopeConditionSummary](../web/src/components/ScopeConditionSummary.vue) 显示可展开的标题行，传入 [WorkGroupScopePicker](../web/src/components/WorkGroupScopePicker.vue) 的参数为 `clause`、`copy`、`departments`、`groups` 和 `disabled`。它通过 `DictionaryPicker` 调用对象选择器，只在确认时发出 `confirm` 和变更字段。
- 人员和对象窗口共用候选区高度规则，给已选摘要、筛选、操作和底栏留出空间。普通字号且摘要折叠时，内层滑到底后最后一张卡必须完整位于可见正文内。多行标签或短屏键盘使卡片本身超过可用高度时，正文仍须能上下翻动，不能压缩信息、缩小按钮或让底栏盖住内容。

### 通讯录与日程的已选名单

- 查看、选择和确认后都使用同一份可见岗位目录。按 `assignmentId` 或岗位键匹配，不能按姓名猜测。人员选择器、已选表和详情都显示工作角色性质、部门、职能组、身份的独立彩色标签。原始名称用于检索和复制，提交仍只传原有编号。
- 通讯录管理端调用 `directoryPeople(metadata, qualify)`。当岗位只带性质编号时，从本次配置的 `natures` 中获取名称。只有可见的同一岗位键、部门、身份和组相符时才补全详情中的缺失性质。缺少资料时不推断。
- 评分活动选系统对象时，候选组所属部门只能用于生成筛选选项。未明确指定部门时默认显示全部已授权候选，不能因目录只认出一个部门就隐藏其余候选。见 [活动对象筛选](../web/src/components/AdminActivityPanel.vue) 与 [筛选参数](../web/src/runtime/objectPickerFilters.js)。

### 快速搜索、切换窗口和短屏

- 人员候选按最新输入判断。键入后 120 毫秒内点选旧行，也须先完成当前搜索并复核该岗位是否仍可选。默认按候选区处理，只有已选区的卡片传 `data-current="{{true}}"`。筛选隐藏或已失效的岗位可以从已选区移除，不能通过旧候选事件选入或删掉。
- 共用筛选行 `list-filter-row` 用 `choiceToken` 区分不同候选，同名组、同一位置换编号或删除后重开都不能让旧点击选中新项。单选的 `change.detail.value` 仍是字符串下标，多选仍为值数组。仅更新勾选态时保留原选项标识。
- 人员、对象选择器还给筛选行传入 `scope-version="{{filterRevision}}"`。目录刷新、重开和上级条件变化后，按 `detail.scopeVersion` 排除旧目录发来的事件。空下标、负数、越界或布尔值不能代替“全部”。旧逻辑直接调用时仍可传合法的 `value`。用 `node scripts/list-filter-row-test.js`、`node scripts/personnel-picker-test.js` 和 `node --test server/test/scoringObjectPickerMini.test.js` 验证先点甲部门同名组、切到乙部门后旧点击才送达的情形。
- 没有候选和搜索无匹配分别显示。部门、职能组等目录条件不使用评分对象的占位语。已有旧选项仅可移除时，保留纠正路径，移除后如无其他候选，显示空目录。通讯录按原名和界面显示名都能检索，筛选与保存仍按原编号。
- 页面隐藏时暂停搜索并保留关键字，返回时应用最后一次输入。窗口隐藏、关闭或提交中，不处理迟到的点击和确认。外层更换成员、规则、条件或工作角色后，先前窗口的结果不能改动新草稿。
- 职能组名称和实际部门分开显示。同一条条件有多个已确认的归属冲突时，每个组标明实际部门，修改提示每条条件只显示一次。只读界面保留归属，不能要求用户执行不可用的操作。目录不全时不推断归属，连续长名称允许换行。
- 短屏按键盘以上的实际可见高度判断。网页可见高度不超过 480 像素时，已选列表随正文滚动。展开已选、滚到最后一人后，继续上滑应能到达搜索框和候选，返回时保留筛选。小程序分别检查已选区和候选区的末张卡，内容超过可见高度时须能分段读完。
- 复测运行 `node scripts/personnel-picker-test.js`、`node scripts/field-note-picker-test.js`、`node scripts/work-group-scope-test.js` 和网页 `admin-rule.spec.js`、`work-group-summary.spec.js`。用相同姓名的两个岗位检查搜索、取消、移除、切换后台及重开。

### 同名组和短横屏的验收

- 调用方传入已选部门时，按部门编号设置职能组初始筛选。更换部门只去掉能证实归属冲突的组，不能把目录缺项解释成已经取消。指定范围失效时允许移除、重选或取消，不能自动退回不限。不同部门同名，或同部门重建的同名组，都不能互相代选。
- 小程序选择器与网页选择器分别复用各端的同一套卡片和操作区。对象名称为主，部门、职能组和身份各用对应的彩色标签，不能通过中点拆解未知原文。网页短卡按行均分余宽，人员单列。长卡保留原顺序并按内容增高。
- 短横屏打开键盘，人员和对象选择器都要给搜索输入和列表留出可滚动的一行，关闭、取消、确认互不遮挡。检查 519×320、520×280、568×320，覆盖筛选开关、输入、已选展开、清空、超额和空结果。网页应把正文滚到底测最后一项，必须整张可见，不能降低面积要求来迁就滚动取整。
- 小程序横屏输入期间，两类选择器的标题、关闭入口、名额提示和操作按钮同排，正文占下一行并独立滚动。键盘收起后恢复常规布局。不按屏高切换两种输入布局，避免高度增加反而挡住搜索框。宽度不超过 640px 时使用带“关闭”无障碍名称的 ×，点击区至少 44×44px。管理页等分包的按钮样式不能覆盖此尺寸和居中方式。
- 按 100%、135%、150% 字号检查 480×280、520×280、640/641、667×420/421、844×430、844×600/601。常用的“指定评优名单”和“入选对象”首屏完整。更长的业务标题可左右滑至末字。超额时保留完整提示并检查搜索框的上沿和下沿，分别点关闭、取消、确认，核对草稿与实际返回的编号。
- 对照测试见 `scripts/personnel-picker-test.js`、小程序评分管理 `tests/ruleParticipantScope.test.js` 及网页 `work-group-summary.spec.js`、`scoring-objects.spec.js`。

### 条件切换与历史数据

- 规则的被评分人部门选“与评分人相同”时，若评分人明确限定了一个或多个仍可用的部门，打开职能组选择器默认显示这些部门的并集。按人指定、不限部门或目录不完整时不推断。使用者可以切换或清除筛选，筛选不改已选编号。切换条件后按当前草稿重新计算。
- 只有核实了所属部门的系统职能组才使用简称。调用 `shared/workGroupLabels.js` 的 `groupLabels` 时传入完整的同部门候选，复用 `personnelPicker.groupWithDepartment` 以区分简称相同的旧组。在选择器、已选摘要、筛选项、评分人和被评人详情中保持一致。名称内部的中点必须保留，自定义对象和来源不可核实时保留原名。原名仍可搜索，保存及筛选使用原始编号或原值。
- 单选传入多项旧值时，明确显示冲突，保留取消和纠正途径，未纠正前不能确认。只选择过滤后结果的动作显示“全选结果”。计数以当前实体为准，按岗位授权时同人不同岗分开计数。键盘展开后超额说明要能读到，不得挤掉关闭、取消或确认。

### 只读名单、分配和预览

- 只读名单与选择器采用同样的岗位配色。小程序通过 `readonly-person-table`，网页通过 `ReadonlyPersonTable` 和 `AssignmentTags` 展示。同一张表中的有效岗位一起计算组名，按原始部门与组名消歧。历史缺失提示不参与计算，已有的明确显示名优先。
- 授权分配用完整人员目录，预览只用本次返回的岗位集合。先计算名称，再做分页和筛选。同一工作角色同时满足性质、部门、身份、职能组条件。折叠更多筛选时，已选条件和同岗说明保留。查询他人后切回本人须清除他人的岗位标签。
- 审批历史使用当时的记录。只有人员、岗位与完整字段一致且能还原说明时才展示标签。不从现任岗位补全历史，不按中点切割自定义名称。
