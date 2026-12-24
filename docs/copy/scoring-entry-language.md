# 评分人类别、客观规则与分数录入用语

独立语言审阅以[界面场景](scoring-entry-scenes.md)和[上一版客观数据用语](objective-scoring-language.md)为依据。以下各行按指定位置放行，替换旧记录中的相应用法。唯一运行来源为 [objectiveScoring.js](../../shared/locales/zh-CN/objectiveScoring.js)。小程序、网页和服务端使用相同的键。动态项用具体值示例，序号从 1 起。放行只表示文字与场景相符，实施及界面复核单独记录。

## 类别及任务

| 键 | 定稿或示例 | 使用位置与变量 |
| --- | --- | --- |
| subjectiveTitle | 主观评分 | 评分人类别中的主观配置 |
| categoryTitle | 客观录入 | 评分人类别中的客观配置 |
| createCategory | 新增录入人类别 | 新类别入口 |
| categoryName | 类别名称 | 录入人类别编辑框 |
| categoryPlaceholder | 例如，考勤记录员 | 类别名称示例 |
| categoryHint | 同一类别下的所有规则共用录入人。更改录入人会同时更改这些规则的分工。 | 类别选人区，不能用于只影响单条规则的操作 |
| firstRuleHint | 请同时设置第一条规则。保存后，可以在这个类别下继续添加规则。 | 新建类别时设置第一条规则 |
| categoryReadonly | 新规则沿用本类别的录入人。如需更改，请编辑该类别下的已有规则。 | 在已有类别下添加规则时复用分派 |
| importer | 录入人 | 同时负责逐个录入与表格导入 |
| chooseImporter | 选择录入人 | 选择岗位或超级管理员 |
| importerCount(total) | 已选 3 个录入身份 | 以岗位和管理身份计数，不能按姓名去重 |
| noImporters | 暂无可选的录入人，请切换身份类型或联系管理员核对权限。 | 候选请求成功且集合为空 |
| invalidImporter | 请至少选择一个有效的成员岗位或超级管理员身份，已失效的身份请先移除。 | 保存时缺少有效录入人或选项失效 |
| inactiveImporter | 部分录入身份已失效，请重新选择录入人后保存。 | 编辑已有规则时某个岗位或管理身份已失效 |
| invalidCategory | 请填写类别名称，长度为 1 至 60 个字。 | 名称校验。类别失效应使用 unavailable 或 changed |
| duplicateCategory | 本次活动已有同名录入人类别，请更换名称或在已有类别下添加规则。 | 活动内名称冲突 |
| noActivities | 暂无可用的评分活动，请联系管理员核对活动设置。 | 仅用于活动目录已加载且为空 |
| noItems | 本次活动还没有客观录入规则。 | 管理空态 |
| noAssignments | 当前工作角色暂无客观数据录入任务。 | 业务端无分派 |
| addRule、create | 新增规则 | 已有类别下新增一条规则 |
| ruleCount(total) | 共 2 条规则 | 类别内规则数量 |
| itemName | 规则名称 | 同一活动中使用不同名称 |
| invalidItem | 请填写规则名称，长度为 1 至 60 个字。 | 规则名无效 |
| duplicateName | 本次活动已有同名规则，请更换名称或编辑已有规则。 | 规则名冲突 |
| weightHint | 每题得分乘以题目权重后相加，得到规则得分。规则权重默认为 1。若权重为 0.2，规则得分 80 分就按 16 分计入总分。 | 规则设置，题目权重与规则权重分开 |
| scopeConfirm(name, removedCount) | 调整「活动出勤」的范围后，将删除范围外 2 个评分对象的已有分数。确认调整吗？ | 规则名及受影响对象数 |
| deleteConfirm(name) | 删除规则「活动出勤」会同时删除这条规则下的所有分数，计算总分时将不再计入这条规则。确认删除吗？ | 仅用于删除一条规则 |
| deleteLastConfirm(name,categoryName) | 「活动出勤」是「考勤记录员」下的最后一条规则。删除后，这个录入人类别和这条规则的所有分数也会被删除。确认删除吗？ | 规则名、类别名，由管理者确认移除最后一条规则 |

## 题目与分值

按用户最新要求，主观评分和客观录入使用同一套评分模板。题目由模板提供，规则处只能选择或更换模板。模板的题目、分值等计分依据变更会影响所有引用规则。旧的单分记录保留原有格式，改用模板时不得自动拆成多题。

| 键 | 定稿或示例 | 使用位置与变量 |
| --- | --- | --- |
| questions | 题目与分值 | 只读展示题目及计分要求 |
| template | 评分模板 | 编辑规则的题目来源 |
| chooseTemplate | 选择评分模板 | 选择本组织可用的模板 |
| templateHint | 这条规则使用所选评分模板的题目和分值。修改模板中的题目或分值会影响所有使用这个模板的规则，受影响的分数需要重新填写。 | 选模板时说明引用关系 |
| keepTemplate | 保留当前模板 | 编辑时仍然使用相同模板 |
| keepSingleScore | 仍按原方式录入 | 旧规则未关联模板时，保留原先只记录一个分数的方式 |
| replaceTemplate | 重新选择模板 | 切换模板入口 |
| noTemplates | 暂无可用的评分模板，请先在「评分模板」中添加题目并保存模板。 | 目录读取成功且无可用模板 |
| invalidTemplate | 请选择含有有效题目和分值的评分模板。若找不到模板，请刷新后再试。 | 未选或失效 |
| templateLocked | 使用这个模板的活动已有结果公示，暂时无法修改题目或分值。如需更正，请联系活动管理员。 | 模板编辑因关联活动公示被拒绝 |
| legacyHint | 这条规则原来只记录一个分数。可以继续按原方式录入，也可以选择评分模板后按题录入。 | 旧单分规则进入编辑 |
| confirmReset(name,count) | 「活动出勤」将改用新的评分模板。保存后会清除这条规则下 2 个评分对象的原有分数，需要重新录入。确认保存吗？ | 更换引用的模板，原记录数为 2 |
| resetTemplate | 清除并保存 | 上述清除确认的肯定操作 |
| questionCount(total) | 共 3 题 | 规则内题数 |
| questionNumber(index) | 第 2 题 | 题号，序号从 1 起 |
| questionHeader(index,title) | 第 2 题 活动出勤 | 题序和题干，录入界面、文件列标题同用。题序区分同名题，固定前缀防止以公式符开头 |
| questionRange(min,max,step,start) | -2 至 10 分，从 0 分起，每次增减 0.5 分 | 范围、分值间隔和起始分。仅在起始分等于最低分时可省略末参 |
| questionOptions(options) | 可选分值为 0、3、5 | 仅列出可选分值，传数值数组 |
| questionWeight(weight) | 题目权重 0.5 | 单题的分值乘数 |
| questionHint | 请为每道题填写分数，客观数据不能选「不了解」。 | 逐题录入，留空不按零分处理 |
| invalidAnswer(index,title) | 请核对第 2 题「活动出勤」，并按该题要求填写分数。 | 单个对象必填、越界、间隔或可选分值不符 |
| invalidScore | 请填写 0 至 1000000 的分数，最多保留 3 位小数。 | 旧单分规则逐个录入 |

### 模板改题确认

在 [scoringExtension.js](../../shared/locales/zh-CN/scoringExtension.js) 中保留原确认标题和确认键。正文 `rescoreRequiredBody(facts)` 由主观与客观两类规则的实际影响共同决定。只改规则权重不触发此确认。仅有主观记录时沿用原文。以下两例已放行。

- `ruleCount=2, targetCount=3, scorerCount=4, recordCount=5, objectiveCount=2` 为「本次修改涉及 2 条规则和 3 个评分对象，共有 4 人提交过相关分数。保存后，共有 5 条记录将作废，其中 2 条是客观分数记录。请重新完成主观评分并重新录入客观分数。是否继续保存？」
- `ruleCount=1, targetCount=2, scorerCount=1, recordCount=2, objectiveCount=2` 为「本次修改涉及 1 条规则和 2 个评分对象，共有 1 人提交过相关分数。保存后，共有 2 条记录将作废，其中 2 条是客观分数记录。请重新录入客观分数。是否继续保存？」

## 查看及逐个录入

| 键 | 定稿或示例 | 使用位置与变量 |
| --- | --- | --- |
| openImport | 录入分数 | 打开规则，未保存 |
| manualEntry | 逐个录入 | 按对象填写，兼顾人员和非人员对象 |
| batchImport | 批量导入 | 上传表格区域 |
| enterScore | 录入 | 对象还没有记录 |
| editScore | 修改 | 已有记录，包括零分 |
| manualTitle(label) | 为「示例小组」录入分数 | 当前对象的授权显示名 |
| openImport | 录入分数 | 网页逐个录入对话框可用短标题，须在正文首行完整显示对象说明并允许换行 |
| manualConfirm(label,overwritten) | 确认保存「示例小组」的分数吗？ | 首次保存，overwritten 为 false |
| manualConfirm(label,overwritten) | 「示例小组」已有分数，保存后将覆盖这条规则下的原分数。确认覆盖吗？ | 已录入过，overwritten 为 true |
| confirmSave | 确认保存 | 首次录入提交按钮，覆盖沿用 confirmReplace |
| count | 已录入数量 | 去重后的对象数 |
| progress(count,total) | 共 10 个评分对象，已录入 8 个 | 已录入数及适用总数，含零分 |
| missing | 尚未录入 | 当前对象没有分数，不可代替 0 |
| missingResult | 还有应计入总分的客观分数尚未录入，暂时无法计算总分。 | 缺少适用规则分数 |
| resultHint | 每条规则下，同一评分对象只保留一份分数。逐个录入和批量导入共用这份记录，重新保存会覆盖原分数，不取平均。 | 对象列表和计分说明 |
| entrySaved | 分数已保存。 | 保存后已回读 |
| entryFailed | 未能保存分数，请核对各题分数后重试。 | 已明确失败 |
| entryUnknown | 暂时无法确认分数是否已保存。请先刷新并核对当前分数，避免重复保存。 | 请求结果不明 |
| entryRefreshFailed | 分数已保存，但列表未能刷新。请重新加载列表查看分数。 | 保存成功后读取失败 |

## 表格与反馈

| 键 | 定稿或示例 | 使用位置与变量 |
| --- | --- | --- |
| fileHint | 请按本规则的模板填写 CSV 或 XLSX 文件，保留表头、对象编号和对象说明。每个对象要么填完所有题，要么将分数全部留空。全部留空或未列出的对象保留原分数，0 按零分计。 | 多题文件。旧单分文件使用 singleScoreHint |
| singleScoreHint | 请按模板填写 CSV 或 XLSX 文件，保留对象编号和对象说明。分数留空会保留原值，填写 0 会计为零分。 | 旧单分文件 |
| invalidTable | 请核对文件格式和表头，并按本规则的模板填写至少一个评分对象的分数后重新选择文件。 | 无有效记录、模板不符或无法解析 |
| invalidRow(rowNumber) | 第 3 行有误，请核对对象编号、分数和列数，修改后再导入。 | 结构或编号错误，行号含表头 |
| invalidAnswers(rowNumber,questionIndex) | 第 3 行第 2 题的分数缺失或不符合要求。请按题目要求填完该行所有分数后再导入。 | 文件分值无效，缺少题号只报行；逐个录入用 invalidAnswer |
| outOfScope(rowNumber) | 第 3 行的对象不在这条规则的范围内。请下载最新模板，核对对象编号后再导入。 | 超出范围 |
| importConfirm(name,count,overwrittenCount) | 将为「活动出勤」导入 3 个评分对象的分数。其中 2 个对象已有分数，导入后将覆盖原分数。确认覆盖吗？ | 规则名、实际写入对象数、覆盖数。无覆盖时第二句起改为「确认导入吗？」 |
| saved、deleted | 规则已保存。／规则已删除。 | 规则操作成功 |
| saveFailed、deleteFailed | 未能保存规则，请核对填写内容后重试。／未能删除规则，请刷新列表后重试。 | 明确被拒绝 |
| saveUnknown、deleteUnknown | 暂时无法确认规则是否已保存。请先刷新列表核对，避免重复保存。／暂时无法确认规则是否已删除。请先刷新列表核对，避免重复删除。 | 请求发出后结果未明 |
| saveRefreshFailed、deleteRefreshFailed | 规则已保存，但列表未能刷新。请重新加载列表。／规则已删除，但列表未能刷新。请重新加载列表。 | 明确成功后刷新失败 |

其余旧键沿用已放行的定稿及各自用途。选择器、活动名称、导入模板文件名、确认取消、空态、只读公示、选人身份区分、单分表头、导入结果及网络异常的原操作事实仍成立。表格原有「分数」一列只用于旧单题规则。请勿将批量导入的行号或文件校验错误用于逐个录入。

## 评分对象检索与实施复核

两端在当前规则已获授权的对象中按名称和说明检索。以下两键直接引用 [scoringExtension.js](../../shared/locales/zh-CN/scoringExtension.js)，不重复定义。实际范围为空时沿用 `objectiveScoring.noTargets`。检索只影响当前展示，整表导入的验证及覆盖数量不随筛选结果改变。

| 键 | 定稿 | 使用位置 |
| --- | --- | --- |
| objectSearch | 搜索对象名称或说明 | 逐个录入的对象搜索框，适用于人员和非人员对象 |
| noMatchingObjects | 没有符合当前条件的评分对象 | 已有可见对象但检索无匹配时提示，允许修改或清空关键词 |

已核对小程序 `objective-panel` 和网页 `ObjectiveScoring.vue` 及其子组件的模板引用提示、首次录入与覆盖确认、题号与分值要求、批量导入和逐个录入各自的成功与失败消息，以及只剩一条规则时的类别删除确认。模板改题从两端的模板编辑器进入，确认正文使用 `rescoreRequiredBody`，公示期间拒绝修改时由服务端使用 `templateLocked`。这是代码引用复核，实际界面的完整性须结合开发者工具、浏览器和实机分别验证。
