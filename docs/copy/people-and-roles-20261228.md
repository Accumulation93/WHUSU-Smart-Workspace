# 通讯录、日程、授权与通用人员选择器用词复核

2026 年 12 月 28 日，按用户新增的人数和工作角色用词要求，复核主项目和发布目录。下表修订主项目 `shared/locales/zh-CN/` 的 30 项，取代此前普通页面审稿中对应键的定稿。保留原有语料键、参数和调用方式。仅 `count` 是动态数量，按人选择时统计人员，按工作角色选择时统计选中的任职记录。

## 语言审阅通过

| 文件与键 | 定稿 | 使用位置 |
| --- | --- | --- |
| personnelPicker.selectedTitle | 已选工作角色 | 选中区按角色展示。 |
| personnelPicker.candidateTitle | 可选工作角色 | 候选区按角色展示。 |
| personnelPicker.searchPlaceholder | 搜索姓名或工作角色 | 两种模式均支持姓名和角色信息。 |
| personnelPicker.loadingAssignments | 正在加载可选工作角色 | 读取候选角色。 |
| personnelPicker.emptyAssignments | 暂无可选的工作角色 | 角色列表为空。 |
| personnelPicker.noMatchingAssignments | 没有符合条件的工作角色 | 筛选后无结果。 |
| personnelPicker.assignmentUnavailable | 暂时无法获取工作角色信息 | 角色资料暂不可用。 |
| personnelPicker.selectedAssignmentCount | 已选 {count} 个工作角色 | 一人选两个角色显示「已选 2 个工作角色」，按人模式仍显示「已选 1 人」。 |
| authorization.approverAssignmentId | 审批角色 | 授权变更详情区分审批人和审批角色。 |
| authorization.referenceKinds.assignments | 工作角色 | 跨组织复制按角色对应，人员另列。 |
| calendar.audienceScopeEmpty | 尚未设置谁可以安排日程 | 未设置安排人范围。 |
| calendar.addParticipantScope | 按条件添加人员 | 按身份、部门等条件添加参会人。 |
| calendar.participantScopeEmpty | 尚未设置人员范围 | 参会人员范围为空。 |
| calendar.noPosition | 暂无工作角色 | 参会人及共用人员表缺少角色。 |
| calendar.staleReferences | 所选人员或筛选条件有变化，请重新选择。 | 人员或范围选项失效。 |
| contactDirectory.addAudienceScope | 按条件添加查看者 | 查看者规则入口。 |
| contactDirectory.addTargetScope | 按条件添加人员 | 可见人员规则入口。 |
| contactDirectory.columnsHelp | 同一位联系人的不同工作角色可能显示不同资料。 | 选可见资料时说明角色差异。 |
| contactDirectory.audienceScope | 按条件筛选查看者 | 按范围选择查看者。 |
| contactDirectory.targetsScope | 按条件筛选联系人 | 按范围选择资料所属人。 |
| contactDirectory.audienceScopeHelp | 查看者的当前工作角色须符合本组所有条件。同一类选了多项时，符合一项即可。 | 查看权限与当前角色绑定。 |
| contactDirectory.targetsScopeHelp | 只显示符合本组所有条件的工作角色。同一类选了多项时，符合一项即可。 | 可见范围按每个角色判断。 |
| contactDirectory.sameScopeHelp | 「与查看者相同」以查看者的当前工作角色为准。 | 不能借用查看者的其他角色。 |
| contactDirectory.conditionHint | 同一工作角色满足任意一组的全部条件即可。同一类选了多项时，只需符合一项。 | 区分组间与组内条件。 |
| contactDirectory.samePositionHelp | 同一工作角色须满足组内所有条件。 | 多个角色不能拼合条件。 |
| contactDirectory.filterByTags | 按标签筛选 | 网页通讯录标签组的无障碍名称。 |
| contactDirectory.noPosition | 暂无可见的工作角色 | 无可见任职信息，不推断实际没有任职。 |
| contactDirectory.otherPositions | 其他可见的工作角色 | 联系人详情显示同一人的其他可见角色。 |
| contactDirectory.staleReferences | 所选人员、筛选条件或补充资料有变化，请重新选择后保存。 | 人员、范围或字段失效。 |
| contactDirectory.positionCount | {count} 个工作角色 | 角色数，例如「2 个工作角色」。人数另用 peopleCount。 |

## 兼容项与验证

发布目录 `870eaf3a` 的上述 4 个文件原本就没有「岗位」用词，保留其原有其他修改。两处目录各保留 5 个兼容值。

- `adminPersonnel.assignmentNatureLabels` 的「本会岗位」「学院对接岗位」「其他岗位」由服务端 `core/models/assignmentNature.js` 写入默认设置，`core/models/organization.js` 以原值核验，`adminCandidateView.js` 区分旧值和前端显示名称。实际显示使用 `assignmentNatureDisplayLabels`。
- `hrImport.headerAliases` 的「岗位性质」「岗位识别码」供 `pages/hrImport/hrImport.js` 识别旧 Excel 表头。界面仍用「工作角色性质」「工作角色识别码」。

两处目录均用 1 人兼任 2 个工作角色的数据检查人员选择器、人数和角色数、旧表头与角色名称，每处 11 项检查通过。主项目 4 份 JavaScript 语法检查和差异检查通过。此记录未包含生成副本同步、页面截图和实体设备验收。
