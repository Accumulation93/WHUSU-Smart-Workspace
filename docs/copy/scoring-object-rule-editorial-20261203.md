# 对象范围规则语料补充复核

2026-12-03。场景由主任务核实：管理端对象评分活动仍沿用被评分人范围的标题、按钮、规则数量与完成评分说明。仅在 targetKind 为 object 时引用本次定稿；人员活动保留原语料。

本次语言复核由 scoring_extension_results 执行。该 Agent 未实施管理评分规则区域；主任务负责两端规则实现及最终界面复核。此前该 Agent 实施的结果、公示区域不在本次独立语言放行范围内。

| 共享键 | 定稿 | 位置及变量 | 状态 |
| --- | --- | --- | --- |
| objectScopeTitle | 当前评分对象范围 | 当前规则列表标题 | 语言放行 |
| addObjectScopeRule | 新增对象范围规则 | 打开新增规则的按钮 | 语言放行 |
| objectScopeRuleCount | {count} 条对象规则 | 已有范围规则数量；count为非负整数，如1条规则传1 | 语言放行 |
| objectScopeEditorTitle | 编辑对象范围 | 范围编辑区标题 | 语言放行 |
| objectScopeEditing | 正在编辑对象范围规则 | 编辑已有规则时的状态说明 | 语言放行 |
| objectScopeNewPrompt | 新增一条对象范围规则 | 新增规则时的状态说明 | 语言放行 |
| objectScopeField | 评分对象范围 | 范围选择字段标签 | 语言放行 |
| objectCompleteRequiredHelp | 评分人完成规定的全部评分后，所给分数才计入各对象的评分结果。 | 必须完成全部评分的开关说明；条件、计分时机均与原逻辑一致 | 语言放行 |
| saveObjectScope | 保存对象范围 | 保存已有范围编辑 | 语言放行 |
| addObjectScope | 加入当前对象范围 | 将新范围加入当前规则 | 语言放行 |

“取消编辑被评分人范围”在独立编辑操作区复用现有公共“取消”按钮文案，无需新增 cancelObjectScopeEdit。这里取消的是尚未保存的编辑，与退出整项活动无关；实现必须保留原取消行为。

以上内容的唯一运行来源为 shared/locales/zh-CN/scoringExtension.js。本文件只记录情境和语言审稿。生成副本、参数检查和两端界面复核由主任务执行；本轮语言编辑未改生产实现、未运行完整CI。
