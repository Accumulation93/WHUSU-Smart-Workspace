# 评分人和被评范围用语

本稿依据[操作场景](scoring-scope-flow.md)独立审定。两端规则编辑器和服务端读取 [scoringExtension.js](../../shared/locales/zh-CN/scoringExtension.js)。以下各表逐项放行，静态文字均无参数。保留原有的类别、被评范围、模板和保存操作层级，四项条件各自显示匹配方式。界面不另加常驻说明。

## 人员选择

下表的键都位于 `participantScope`。

| 键 | 定稿 | 位置和使用限制 |
| --- | --- | --- |
| conditions | 按条件 | 评分人、被评分人按工作角色筛选 |
| assignments | 指定人员 | 两端通用人员选择器的入口选项。一人有多个岗位时分别选择 |
| any | 不限 | 当前这一项无条件限制 |
| same | 与评分人相同 | 仅用于被评分人。参照实际评分岗位，避免把“自己”误读为正在编辑的管理员 |
| specified | 指定 | 打开当前条件的多选弹窗。确认后，表单上只显示该项摘要 |
| empty | 暂无可选项 | 当前条件没有可选项。搜索后无匹配项另用搜索提示 |
| nature | 工作角色性质 | 与人员选择器、组织人事设置同名 |
| department | 部门 | 部门条件 |
| workGroup | 职能组 | 职能组条件 |
| identity | 身份类别 | 与人事设置同名 |
| chooseTargets | 选择被评分人 | 被评分人按钮及对应人员选择器标题 |

## 摘要

摘要只列实际限制项。每个选择框旁保留对应的字段名。摘要与名单不重复展开，指定人员时保留岗位明细。缺少的选项保留待处理状态。

| participantScope 下的键 | 定稿或示例 | 传入值和限制 |
| --- | --- | --- |
| sameNature | 与评分人工作角色性质相同 | 仅在性质跟随评分人时显示 |
| sameDepartment | 与评分人同部门 | 仅在部门跟随评分人时显示 |
| sameWorkGroup | 与评分人同职能组 | 仅在职能组跟随评分人时显示。空组不能组成同组 |
| sameIdentity | 与评分人身份类别相同 | 仅在身份跟随评分人时显示 |
| all | 不限工作角色 | 仅限明确四项均不限。其他自评限制仍然生效 |
| assignmentCount(count) | 已选 2 个工作角色 | count 为已选岗位数。两个岗位可以属于同一个人 |
| values(names) | 联络组、运筹组 | names 为同一条件下的非空名称数组，按原顺序用顿号分隔 |
| summary(parts) | 学习部 · 联络组、运筹组 · 职能组委员 | parts 为各有效条件的非空标签数组，按显示顺序用间隔号分隔 |

## 无法保存时的提示

| participantScope 下的键 | 定稿 | 触发条件 |
| --- | --- | --- |
| targetsRequired | 请选择被评分人的工作角色。 | 指定被评分人后未选择岗位或全部清空 |
| incomplete | 请补全指定条件，或改选“不限”。 | 某项选了指定但未选具体值 |
| unavailable | 部分选项已不可用，请重新选择。 | 所选条件、岗位不可用，原选择仍可检查 |
| overlap | 被评范围有重叠，请调整条件或名单。 | 同一评分任务命中相互冲突的被评范围 |
| scorerOverlap | 同一工作角色属于多个评分人类别，请调整条件或名单。 | 规则保存时发现同一评分岗位落在多个类别中 |
| objectOverlap | 同一对象出现在多个评分范围内，请调整对象或分组。 | 对象活动的范围设置重复包含同一对象 |
| legacyClient | 当前版本无法修改这条规则，请使用新版管理端。 | 旧管理端无法完整保留已有条件 |
| groupMismatch | 所选职能组不属于指定部门，请重新选择。 | 同时指定了部门和职能组且两者不相符 |
| forbidden | 当前工作角色无权修改评分规则，请联系管理员。 | 当前工作角色无权写入评分规则 |
| duplicate | 已有相同的评分人类别，请直接编辑。 | 新建或修改的类别与已保存的其他类别重复 |

## 沿用的提示

| 位置 | 语料或引用 | 复用原因 |
| --- | --- | --- |
| 评分人按钮及标题 | `chooseScorers` 选择评分人 | 仍选择评分人的工作角色 |
| 指定评分人未选 | `scorersRequired` 请选择评分人的工作角色 | 条件筛选不使用此提示 |
| 已选岗位暂不可查 | `unavailableAssignment` 暂时无法确认的工作角色 | 尚未证实岗位已失效 |
| 原岗位不在本次候选中 | `unavailableAssignmentHelp` 此工作角色已不在可选名单中。原选择已保留，可重选或移除。 | 仅在保留原值且可改选时显示 |
| 选项名称无法取得 | `visibilityGroups.unavailableOption` 暂未查到的选项 | 避免把未取得的条件显示为不限 |
| 性质与身份不符 | `identityNatureRelations.incompatible` 所选身份类别不适用于这种工作角色性质，请重新选择。 | 沿用组织人事限制 |
| 权限变化 | `errors.permissionChanged` 当前工作角色已无权执行此操作，请刷新后查看。 | 只用于确认权限发生变化的情形 |
| 并发编辑 | `errors.conflict` 内容已被修改，请重新加载后再操作。 | 服务端确认内容变化后显示 |
| 修改后需要重新评分 | `rescoreRequiredTitle`、`rescoreRequiredBody`、`rescoreRequiredConfirm` | 数量、示例和分支沿用[既有审定稿](scoring-mixed-language.md)，只显示服务端核实的实际影响。取消不保存 |

## 接入复核

管理端的 `generateScorerCategoriesHelp` 调整为“按部门和身份类别自动分组。”此项为生成按钮下的静态提示，已放行。已有人员条件覆盖的组合会跳过，不能承诺所有已有类别都会更新。`copy_2143a01760` 继续使用“已生成 {0} 类评分人”，只在返回实际新增数量时使用。例如新增 2 类时显示“已生成 2 类评分人”。不能将全部部门和身份组合数当成新增数量。

已检查小程序、网页和服务端的语料引用。Chrome 的手机、平板和桌面三档各核对了评分人与被评分人两张条件区截图，共 6 张。4 项条件标题、2 种评分人匹配方式和 3 种被评分人匹配方式均显示完整。微信开发者工具的评分人截图也显示了 4 项条件，均选中“不限”。截图使用模拟数据，未覆盖全部空态、服务端拒绝提示或实体设备。

核对旧版与新版调用后，移除评分管理页已无引用的 4 个键。原列表的 `copy_0fe86822a1` 和 `copy_ad183b164d` 会将有意不限制的条件显示为未设置部门或身份，现由完整条件摘要替代。成绩明细中表示历史资料缺失的同名键仍保留。原被评标题 `copy_c2453e59bf` 无法反映指定岗位和其他条件，改由被评摘要显示。原 `ruleBehavior.copy_aee0e7df2d` 和 `copy_f6ace868f2` 内容相同，前者仅用于已移除的部门、身份必填判断。旧版校验仍使用后者。

## 条件多选弹窗与列表复核

评分人与被评分人表单共用以下用语，逐项复核后放行。选择“指定”或点击摘要时打开弹窗。弹窗内修改的只是本次选择，确认后才写回表单。保存类别时仍须校验全部条件。

| 位置 | 复用键及定稿 | 核对结果 |
| --- | --- | --- |
| 弹窗标题 | `participantScope.nature` 工作角色性质、`department` 部门、`workGroup` 职能组、`identity` 身份类别 | 与当前操作项同名，不重复解释筛选方式 |
| 条件摘要与弹窗计数 | 小程序 `personnelPicker.selectedCount(count)`、网页 `controlLayout.selectedItems(count)` | count 表示选项数。单选时行内显示名称，多选时如“已选 2 项”。选择具体人员仍按工作角色计数 |
| 搜索与空态 | 两端选择器各自的 `copy_d71ef091dd` 输入关键词、`copy_cbbf92860a` 没有符合筛选条件的选项 | 原本没有候选时用 `participantScope.empty` 的“暂无可选项”。搜索不清除之前选中的其他项 |
| 小程序批量操作 | `authorization.configurationCopy.batch.selectVisible` 全选、`clearSelection` 清空已选 | 全选作用于当前搜索结果，清空已选作用于本次弹窗内所有已选项 |
| 网页批量操作 | `authorization.configurationCopy.batch.selectVisible` 全选、`clearVisible` 取消全选 | 两个操作均只作用于当前筛选结果 |
| 小程序底栏 | `personnelPicker.cancelSelection` 取消、`personnelPicker.confirm` 确认 | 取消保留原值，确认写回所选项 |
| 网页底栏 | `personnelPicker.cancelSelection` 取消、`controlLayout.confirmSelection` 确认选择 | 关闭与取消均保留原值。计数单独显示 |
| 清空后确认 | 两端计数函数显示“已选 0 项” | 仍为“指定”，可点摘要重选。保存时由 `participantScope.incomplete` 提示补全条件，不能自动扩大范围 |

本次另核对了 14 张模拟数据截图。微信开发者工具的 5 张截图位于 `tmp/scoring-scope/layout/`。其中 `ide-admin-scorer.png`、`ide-admin-window.png`、`ide-admin-target.png` 显示单项名称、“已选 2 项”、职能组弹窗和“与评分人相同”。`ide-admin-rule-scope-scroll.png` 显示第 12 个被评范围及编辑、删除按钮。`ide-admin-rule-category-scroll.png` 显示第 20 个评分人类别及其后的独立录入类别，末尾“新增规则”完整可见。两处列表保留原有标题，未增加滚动说明。

Chrome 的 9 张截图位于 `tmp/learning-44/pickweb-final/`。手机、平板和桌面三档的 `scorer.png` 与 `target.png` 均只在条件旁显示选中名称或数量。`picker-bottom.png` 中最后一个职能组选项、取消、确认选择及“已选 2 项”均完整可见。清空、取消和无搜索结果分支依据源码核对，截图未覆盖这些状态。实体手机与平板未完成现场验证。

## 共用选择窗口复核

微信开发者工具使用模拟数据，逐张核对了 `tmp/scoring-scope/layout/` 下的 6 张截图。

| 截图 | 核对结果 |
| --- | --- |
| `ide-admin-filter-before.png` | 窗口标题为“职能组”。两个同名的“文编组”分别带“模拟部门”和“协作部门”标签。组名不拼接部门名。 |
| `ide-admin-dept-filter.png` | 用“部门”筛选候选项。改选“模拟部门”后，另一部门的选择仍计入“已选 1 项”。筛选中的“全部”只表示展示全部部门。 |
| `ide-admin-window.png` | “已选 2 项”与“展开”同排。两项均已选中时，“全选”停用，“清空已选”仍可操作。底栏为“取消”和“确认”。 |
| `ide-admin-expanded.png` | “展开”切换为“收起”。已选区和候选区的组名及部门标签一致，移除与选中标记分开显示。 |
| `ide-admin-scorer.png` | 表单将工作角色性质、部门、职能组和身份类别分成 4 行。单项显示名称，多项显示“已选 2 项”。“不限”表示该项不限制评分人的范围。 |
| `ide-admin-picker.png` | “选择被评分人”按工作角色计数。姓名下方按顺序显示橙色工作角色性质、蓝色部门、绿色职能组、天蓝色身份类别。职能组筛选行显示组名和独立部门标签。底栏为“关闭”和“确认”。 |

人员和对象筛选均复用 `personnelPicker.department` 和 `personnelPicker.all`。展开与收起复用 `personnelPicker.expandSelected` 和 `personnelPicker.collapseSelected`。Chrome 在手机、平板和桌面三档各核对了 `tmp/learning-44/objweb-roles2/` 下的 `role-tags.png`、`workgroup-filter.png`、`personnel-selected.png` 和 `audit-selection.png`，共 12 张。候选及已选区域的名称、部门标签与筛选标题一致。以上截图未覆盖实体手机或平板。

### 同部门重名及失效选择（2026-12-26）

| 语料 | 使用场景与定稿 | 参数与复核 |
| --- | --- | --- |
| `personnelPicker.groupWithDepartment` | 同一部门的原始组名去掉前缀后与另一条重名，只给原来带前缀的项加标记。示例为“宣传组（含部门名）”和“宣传组”。 | `name` 是简写。多条带前缀的原名只有空格不同，按原名排序，以从 1 开始的 `index` 区分，如“策划组（含部门名 2）”。只有一种时不传序号。名称和编号仅用于显示。 |
| `authorization.configurationCopy.draft` | 复用“待核对”作为橙色标签。仅用于当前范围不允许保留的旧选项。 | 不用于普通筛选隐藏的项和允许保留的历史组，已有错误原因继续显示。 |

前端按原始任职和范围判断状态。独立语言审核已放行这两项定稿，实施后复核了 Chrome 的 320 像素候选、展开，768 像素展开及微信开发者工具同名宣传组 4 张画面。两端仍按原始标识提交。实体手机、Pad 竖屏和横屏未完成现场验证。
