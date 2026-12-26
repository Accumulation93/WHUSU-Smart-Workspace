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

短选项以蓝色渐变、高光和加深的文字表示选中，禁止恢复细蓝描边。整行人员卡保留原来的蓝边和淡蓝背景。按钮组只规定布局，每个按钮各自处理点击、禁用和加载。导航页签、只读标签、输入框和整张业务卡不套用短选项或操作按钮样式。

职能组主标题只写组名。部门放独立标签，筛选及保存以实际 ID 区分同名组。人员卡以姓名为主，每个岗位的标签单独成行。性质用橙色、部门用蓝色、职能组用绿色、身份用天蓝色，额外岗位用紫色。使用文字区分含义，不能只靠颜色。小程序使用 `ui-role-tag` 和`ui-role-tag-nature`、`ui-role-tag-department`、`ui-role-tag-workGroup`、`ui-role-tag-identity`、`ui-role-tag-role` 中的一种，网页使用 [AssignmentTags.vue](../web/src/components/AssignmentTags.vue) 和 [WorkGroupLabel.vue](../web/src/components/WorkGroupLabel.vue)。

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

[评分规则](../miniprogram/subpackages/scoring/pages/admin/modules/ruleBehavior.js)的 `openRuleCriterion` 按当前维度生成候选和筛选条件。下例只显示与本次可选组关联的部门。

```js
const ids = new Set(options.filter(item => !item.removeOnly).map(item => item.departmentId));
const filters = [{
  key: 'departmentId',
  label: pickerCopy.department,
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
- `filters` 的各项使用 `{ key, label, options: [{ id, name }], allLabel? }`。每一行按候选的同名字段匹配，单值须相等，数组命中其中一个即可。多行之间及关键词之间同时满足。无可用选项的行不显示。切换筛选保留其他选中项。筛选仅缩小已授权的候选，不能扩展权限。
- 传 `[]` 隐藏筛选行。省略时，普通评分对象沿用 `groupName` 分组，`criterion` 模式默认无自动分组。原有 `departments` 接口继续支持按指定部门逐页核对数量，传 `[{ deptId, deptName }]` 时匹配候选的 `deptId`。[场地管理](../miniprogram/subpackages/venue/pages/venueManage/venueManagementBehavior.js)和审核配置均保留逐部门校验。
- `value` 为 ID 数组，`confirm` 返回 `event.detail.ids`，`selectionchange` 只返回 `count`。确认前只改草稿。全选只加入可见结果。`filtered-bulk` 使取消全选仅移除当前可见项，默认清空全部。可额外开启 `allow-clear-all`。参见[组织复制](../miniprogram/subpackages/org/pages/organizationCopy/organizationCopy.wxml)。
- `busy` 阻止提交中的更改，`confirm-disabled` 可阻止确认。用 `keyword-placeholder`、`empty-text`、`no-match-text` 区分搜索、无候选和没有匹配结果。文案从语言库引用。

## 网页与回归

网页 [PersonnelPicker](../web/src/components/PersonnelPicker.vue) 的 `mode` 为 `assignment` 或 `person`，`value` 与 `confirm` 使用条目数组。网页 [DictionaryPicker](../web/src/components/DictionaryPicker.vue) 和 [ScoringObjectPicker](../web/src/components/ScoringObjectPicker.vue) 复用 [ObjectSelectionDialog](../web/src/components/ObjectSelectionDialog.vue)，传入筛选数组与 ID 数组，确认返回 ID 数组。参见 [ScoringParticipantScope.vue](../web/src/components/ScoringParticipantScope.vue)。

修改源文件后运行 `node scripts/miniprogram-package-resources.js --write`，再运行 `node scripts/ui-audit.js --strict`、`node scripts/personnel-picker-test.js`、`node --test server/test/scoringObjectPickerMini.test.js`。核对两端取消、清空、选中回显、同名跨部门、同人多岗、长文本末项与底栏。浏览器和开发者工具的结果不能替代实体手机及平板现场验证。
