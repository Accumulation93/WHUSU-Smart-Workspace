# 评分对象与活动选择：独立语言稿

本稿由独立语言 Agent 撰写。场景来自 scoring_extension_design 对现行两端页面的核对，服务端边界由 scoring_extension_backend 提供；实现者不代写或代放行。唯一运行语料为 `shared/locales/zh-CN/scoringExtension.js`，原人员评分未改变情境的按钮和标签沿用原引用。

## 已放行的首批位置与定稿

| 语料键 | 位置与条件 | 定稿 / 使用限制 |
| --- | --- | --- |
| activitySelect / chooseActivity | 两端评分入口、结果、进度及管理页面的活动选择 | 评分活动 / 选择评分活动；不写“设为当前”，浏览选择不改变组织默认活动 |
| activityLoading / activityLoadFailed / noVisibleActivities | 活动目录加载、失败或明确返回空目录 | 正在加载评分活动 / 评分活动未能加载，请重试。/ 暂无可查看的评分活动；失败不得显示空目录 |
| activityUnavailable | 已选择活动被删除或权限变化 | 这项评分活动已不存在，或当前工作角色无权查看。请选择其他活动。；只在当前选择明确不可访问时使用 |
| switchActivityTitle / switchActivityConfirm | 管理表单有未保存修改时切换 | 切换评分活动 / 当前修改尚未保存，切换后不会保留。是否继续？ |
| switchScoreConfirm | 普通评分表有未提交修改时切换 | 当前评分尚未提交，切换后修改不会保留。是否继续？ |
| confirmSwitch / cancelSwitch | 上述确认层按钮 | 继续切换 / 暂不切换；提交进行中不应开放切换 |
| targetKind / person / object / objectKindHelp | 原活动编辑器新增类型 | 评分对象类型 / 人员 / 非人员对象 / 用于项目、作品、方案等对象的评分。；object仍属于原评分活动 |
| targets / objectName / objectDescription / objectGroup | 非人员对象管理和普通对象卡片 | 评分对象 / 对象名称 / 说明 / 分组；不把非人员对象称为被评分人，不显示身份、自评或人员头像 |
| createObject / editObject / deleteObject | 对象清单操作 | 新增对象 / 编辑对象 / 删除对象；保存、取消等继续复用已有控件语料 |
| objectSearch / emptyObjects / noMatchingObjects | 对象搜索及空态 | 搜索对象名称或说明 / 尚未添加评分对象 / 没有符合当前条件的评分对象；筛选为空与未建对象分开 |
| scorerScope / scorerByConditions / scorerByAssignments / chooseScorers | 原评分规则扩展评分人资格 | 谁可以评分 / 按工作角色条件 / 指定工作角色 / 选择评分人；选择器实际按工作角色一岗一卡，不能绑定自然人后允许任意岗位 |
| targetScope / allObjects / objectGroups / specifiedObjects | 非人员对象的规则目标 | 可以评哪些对象 / 全部对象 / 指定分组 / 指定对象；只有真实支持的选项可呈现 |
| visibility / visibilityAll / visibilityRestricted | 活动可见设置 | 活动可见范围 / 本组织所有有效工作角色 / 指定范围；all以服务端有效岗位事实为准，不误称全体自然人成员 |
| visibilityHelp | 可见设置旁的说明 | 这里设置谁能看到活动；评分资格和结果查看范围仍由各自规则决定。 |
| activityPaused / activityNotStarted / activityEnded | 当前活动的权威状态 | 这项活动已暂停评分 / 这项活动尚未开始评分 / 这项活动已结束评分；不据此声称历史记录或已公示结果不可查看 |
| noScoringTargets / targetUnavailable | 可见活动无可评分对象；旧对象已不可评分 | 当前活动没有可评分的对象 / 这个评分对象已不存在，或你已无权对它评分。请重新加载对象列表。 |

其余对象/选择校验短提示与已确认保存、删除提示在同一源文件逐键手写。`objectSaved`、`objectDeleted`、`visibilitySaved` 只能在明确成功时使用；`objectSaveUnknown`、`visibilitySaveUnknown` 不能被“保存失败，请重试”替代；`objectSavedReadFailed` 要求写入明确成功但列表读取失败。三个条件不相互代用。

## 动态变量

`objectCount` 的 `{count}` 为实际对象总数，例如“共 12 项对象”；`selectedObjectCount` 的 `{count}` 为实际已选对象数，例如“已选 3 项对象”。不将计数拼进按钮，也不截断用户填写的对象名称、分组或说明。

## 尚待业务确认的条目

- `errors.targetKindLocked` 用“这项活动已有评分配置或记录，不能更改评分对象类型。”；服务端须在已有规则/记录以及公示引用时保护原事实，机器码拟为 `scoring_activity_kind_locked`。
- 对象删除稿 `objectDeleteConfirm` 与 `errors.objectReferenced` 暂按规则或记录引用均拒绝。服务端最初提案只保护评分记录，已退回核对被规则引用的对象移除后的行为，未确认前不得把这条说明直接当作已实现事实。
- `errors.invalidObject` 对应拟定 `scoring_object_invalid`，含空名、同活动重名与越活动引用；机器码绑定由最终接口合同确认，前端不从原始 message 猜错误。
- 可见范围条件形式与空范围语义仍待最终合同确认：设计包含工作角色条件，后端首稿只有指定岗位。`visibilityConditions`、`visibilityRequired` 仅在真实支持条件组后放行；不能显示实际不存在的功能。
- “定位评分”未取得用户含义答复，不放行 GPS 或地理定位相关文案。

## 验证状态

首批语言源 `node --check` 通过。尚未进行实施后文案引用、运行页面截图或设备复核；本稿不代替完整交互、数据保存与发布验收。

## 最终合同补充（由主 Agent 确认，替代上述待确认方案）

- 对象与活动整单保存，不能单项持久化。`deleteObject` 改为“移除对象”；`objectDeleteConfirm` 定稿为“确认从本次编辑中移除这个对象？保存活动后才会生效；已被引用的对象不能移除。”，说明 `objectDraftHelp` 为“对象的新增、修改和移除随活动一起保存。”。已放行这些草稿操作表述；不得使用 `objectSaved` / `objectDeleted` 冒称单项已经保存。
- 可见范围本轮只有所有有效工作角色、指定工作角色，多人多岗位；不出现条件组入口。`visibilityConditions` 不放行实施。空指定允许保存，不能用 `visibilityRequired` 阻断；中性摘要 `visibilityNobody` 为“暂无工作角色可查看”，提示 `visibilityNobodyHelp` 为“未选择工作角色。保存后，普通用户将无法查看这项活动。”，不声称管理人员也失去治理权限。
- 类型锁定范围为已有评分规则、评分记录或结果公示；没有引用的对象清空后允许切回人员。`errors.targetKindLocked` 定稿为“这项活动已有评分规则、评分记录或结果公示，不能更改评分对象类型。”。
- 非人结果及评优备用字段 `objectResult/objectDetails/objectProgress/objectAwardList` 分别为对象评分结果/对象详情/对象评分进度/入选对象；对象数量模板使用“项对象”，评分人数量仍用“人”。这些条目仅在对象分支接入，不更换原人员活动词语。

## 现场定位评分与不可确认的工作角色

用户已明确“定位评分”是按地理位置限制现场评分，取代上文待澄清状态。活动可选开启，旧活动默认关闭。主 Agent 确认配置为地点中心经纬度与半径，普通端每次提交新取位置，定位失败保留本页分数并拒绝提交；未承诺离页、关闭或换设备后保留草稿。以下语料已按该场景独立放行，具体机器码须按后端最终合同绑定。

| 键 | 情境与完整定稿 |
| --- | --- |
| location.title / enabled | 活动编辑开关：现场评分 / 限制提交位置 |
| location.help | 开关说明：开启后，评分人须在指定范围内提交评分。 |
| location.center / latitude / longitude / radius | 管理配置：范围中心 / 纬度 / 经度 / 允许距离（米） |
| location.useCurrent / locating / centerUpdated | 当前地点填入动作、进行中、明确完成：使用当前位置 / 正在获取位置 / 已填入当前位置；成功只代表填入草稿，不代表活动保存 |
| location.centerHelp | 可使用当前位置设置中心，再填写允许距离。设置随活动一起保存。 |
| location.requirement | 普通端范围提示：请在指定地点 {radius} 米内提交评分。变量来自活动配置，例如“请在指定地点 200 米内提交评分。” |
| location.submitHelp | 提交时会重新获取你的位置。仅开启时显示，不要求进入评分表先授权 |
| location.permissionDenied | 未获得位置权限，评分尚未提交。已填分数保留在本页，请允许获取位置后再提交。 |
| location.unavailable | 暂时无法获取位置，评分尚未提交。已填分数保留在本页，请检查定位服务后再试。 |
| location.unsupported | 当前设备或浏览器无法提供位置，不能提交本次评分。已填分数保留在本页。 |
| location.timedOut | 获取位置超时，评分尚未提交。已填分数保留在本页，请重新尝试。 |
| location.inaccurate | 本次定位精度不足，评分尚未提交。已填分数保留在本页，请到信号较好的位置再试。 |
| location.outside | 当前位置不在允许范围内，评分尚未提交。已填分数保留在本页，请到指定地点后再提交。 |
| location.expired / required | 过期或缺失位置：分别说明本次信息已过期、需要获取当前位置；只有服务端明确零写入拒绝时使用“尚未提交”，网络未知结果仍使用原未知提交提示 |
| location.invalidSettings | 请填写有效的经纬度，并将允许距离设为大于 0 的数值。若服务端另有限定距离区间，必须补实际区间，不擅自写最大值 |
| location.setupPermissionDenied / setupUnavailable / setupUnsupported / setupTimedOut / setupInaccurate | 管理设置取位置失败单独用语：说明对应原因，并给重新获取或手工填写中心经纬度入口。不得套用普通评分的“分数保留／尚未提交” |
| unavailableAssignment | 已保存编号不在候选目录：暂时无法确认的工作角色。不展示内部编号，也不把无法确认一概写成已删除 |
| unavailableAssignmentHelp | 这项已保存的工作角色未出现在当前可选名单中。已保留原选择，可重新选择或明确移除。仅在原编号确实保留时使用，不允许先清掉再显示保留 |

普通端不显示坐标系术语，不承诺定位不能伪造、位置绝对准确或已经确认评分人真实到场。各失败详情使用完整提示区域或弹窗，不裁成 Toast。设置与提交的定位状态必须分别使用本组对应语料。

## 系统对象扩展与数量单位补充（2026-12-02）

本节由独立语言 Agent 根据用户追加要求及 `scoringObjectRegistry.js`、`activityExtension.js` 当前实现核对，替代前文“对象只在活动中手工创建”的限制。当前目录登记 16 类来源；这是可扩展的来源目录，不表示所有未来业务类型已经接入。只放行显示服务端返回的类型，不向用户承诺未实现的类型。

| 键或键组 | 情境、定稿与变量 |
| --- | --- |
| objectKindHelp | 活动对象类型说明：“可选择部门、职能组、场地等系统对象，也可自定义项目、作品等评分对象。”不另建应用或人员身份。 |
| objectSource / systemObjects / customObjects | 来源字段和两条路径：“对象来源／系统对象／自定义对象”。 |
| chooseSourceType / chooseSystemObjects / sourceSearch | 类别选择、候选弹窗和名称搜索：“选择对象类别／选择系统对象／搜索对象名称”。 |
| sourceTypes | 16 个注册键完整对应。14 项直接引用 authorization.resources；venue.resources 用“场地”，因本接口实际选场地而非占用规则；venue.approvals 用“场地审批流程”，明确被评的是流程对象。不能把内部类型键作为未知类型的用户可见替代。 |
| noSourceTypes / noSourceObjects / sourceLoadFailed | 分别说明当前角色没有可选类别、类别下无对象、请求失败。不得以空态掩盖失败或权限检查未完成。 |
| sourceUnavailable / sourceUnavailableHelp | 已权威确认来源消失或停用：“原对象已不可用”；详情说明不能再提交且既有评分记录保留。来源接口失败只用 sourceUnconfirmed“暂时无法确认原对象状态”，不得猜成删除。 |
| sourceBindingHelp | 已保存系统对象：“保存后不能替换关联的系统对象，名称保留添加时的内容。”此说明仅适用于来源绑定，不阻止编辑活动内说明或分组。 |
| objectCountValue / objectTotal / objectGroupCount | 对象统计分别为“{count} 项对象／对象总数／对象分组数”。count 为实际整数；例如“12 项对象”。评分人数量继续使用原人员单位。 |
| noAwardedObjects | 入选结果为空：“尚未指定入选对象”。不能用“尚未添加评分对象”，后者指活动对象目录。 |
| unlimitedObjects / exactObjectQuota / maximumObjectQuota | 对象配额：“不限对象数量／需指定 {count} 项对象／最多指定 {count} 项对象”。count 取当前分组规则，不取已选数。 |
| objectAwardSelection | 与原 awardSelection 相同的 17 个键，逐条使用对象单位。saved 是已保存数，extra 是超出数，missing 是缺少数，required 是规则要求数。成功、失败、未知结果和已保存未刷新分别保留，不互换。 |
| errors.objectDuplicate / sourceDuplicate | 自定义对象同名和系统来源重复分开：“本活动已有同名自定义对象，请换一个名称。”／“这个系统对象已在本活动中，无需重复添加。”不同类型系统对象可同名，不得全局禁止。 |
| errors.sourceBindingLocked / invalidObject | 绑定替换明确拒绝与通用对象参数拒绝分开。当前后端若只返回 scoring_object_invalid，使用 invalidObject，不推断为同名或绑定错误。 |
| errors.objectReferenced | “这个对象已被规则、评分记录或入选结果引用，不能移除。”覆盖评分规则、公示条款和评优指定事实；不声称已有记录可以删除。 |
| location.invalidSettings | 已核对实际范围，修订为“请填写有效的经纬度，允许距离应为 50 至 10000 米。”替代此前大于 0 的文案。 |
| location.permissionDescription | 微信定位用途声明：“用于设置现场评分地点，并在提交评分时确认你的位置是否符合活动要求。”覆盖管理员填入中心和评分人提交；只描述用途，不承诺位置绝对准确或反作弊能力。配置若必须为静态字符串，应由共享源生成，禁止手写第二份。 |

本节语料已放行上述具体场景；尚未放行最终界面完成。对象结果仍需逐处替换原“人”“涉及部门”“不限人数”和人员搜索提示，并使用对象分组；指定规则仍按真实评分人工作角色展示，不能把评分人也改成对象。页面截图与实际设备未复核。本轮仅修改共享语言源及本编辑记录，没有运行生成器或修改业务实现。

本轮验证：`node --check shared/locales/zh-CN/scoringExtension.js` 通过；直接加载语言源确认 16 个来源标签及 17 个对象指定反馈键。两端同步、语料审计和场景截图由主 Agent 在接入后继续执行。

## 微信定位说明上限与对象评分统计复核（2026-12-03）

独立语言 Agent 根据官方预览错误 80058 及结果统计字段实际含义复核，以下定稿替代上文同键旧文案。

| 键 | 放行情境与定稿 |
| --- | --- |
| location.permissionDescription | “用于设置现场评分地点，并确认提交评分时的位置是否符合要求。”共 29 个 Unicode 字符，满足微信本次明确返回的 30 字上限。保留设置地点和提交位置检查两种用途，不承诺真实到场或防伪定位。 |
| objectScored | “已有评分的对象”。用于对象活动的 scoredMembers 统计，表示至少已有一条评分的对象数，不表示全部评分人均已完成。无变量，由相邻数值展示实际数量。 |

completedMembers 仍是完成全部任务的评分人数量，继续沿用人员标签，不接入 objectScored。本次只审核并修改上述 2 项语料和编辑记录；生成副本、微信重试与两端引用检查由主 Agent 执行，不能据此声称微信预览已通过。
