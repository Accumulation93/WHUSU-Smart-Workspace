# 评分“不了解”与逐题权重文案定稿

> 2026-12-16 调整：本文件中的模板级比例配置已被评分人规则和被评分人范围条款配置取代。现行配置文案见 `docs/copy/scoring-unknown-ratio-policy-20261216.md`；本文件保留为第 5、6 版历史评分和已发布客户端兼容依据。

日期：2026-12-13

## 一、业务场景确认

1. 管理员可以在每道题上设置“题目权重”，并决定这道题是否提供“不了解”选项。题目权重必须大于 0。
2. 每个评分模板可以同时设置三类“不了解”比例上限：
   - 单次评分表：一名评分人给一名被评分人填写的一份评分表。
   - 同类别累计：评分人的部门和身份类别都相同的全部已提交评分表。
   - 全体累计：当前活动内，该模板由所有评分人提交的全部答案。
3. 三类上限可以同时启用。任何一项会让比例继续升高并超过上限时，整份评分表都不保存。
4. 比例只统计已启用“不了解”选项的题目。没有提供“不了解”的题目不计入分母。
5. 选择“不了解”后，这道题按 0 分计入总分，同时计入“不了解”比例。评分人取消选择后，可以继续填写原来的数字分数。
6. 如果管理员后来收紧规则，而历史累计已经超过上限，新的正常评分仍可以提交，以便逐步降低比例；但任何增加“不了解”题数且仍超过上限的提交不能保存。
7. 修改模板和规则只影响之后打开的评分表。历史评分继续使用提交时保存的题目、权重、规则和答案。

## 二、评分模板管理

| 语义键 | 定稿 |
|---|---|
| `scoring.template.questionWeight.label` | 题目权重 |
| `scoring.template.questionWeight.placeholder` | 例如 1 |
| `scoring.template.questionWeight.invalid` | 题目权重必须是大于 0 的数字。 |
| `scoring.template.unknownOption.label` | 提供“不了解”选项 |
| `scoring.template.unknownOption.enabled` | 提供“不了解” |
| `scoring.template.unknownOption.disabled` | 不提供“不了解” |
| `scoring.template.unknownOption.csvYes` | 是 |
| `scoring.template.unknownOption.csvNo` | 否 |
| `scoring.template.unknownRatio.title` | “不了解”比例限制 |
| `scoring.template.unknownRatio.help` | 留空表示不限制。填写 0 到 100 的百分比，可以同时启用多项。比例只统计提供“不了解”选项的题目。 |
| `scoring.template.unknownRatio.placeholder` | 例如 25 |
| `scoring.template.unknownRatio.invalid` | “不了解”比例必须是 0 到 100 之间的数字。 |
| `scoring.template.unknownRatio.record` | 单次评分表上限 |
| `scoring.template.unknownRatio.scorerCategory` | 同类别累计上限 |
| `scoring.template.unknownRatio.allScorers` | 全体累计上限 |

### 三类范围名称

| 语义键 | 定稿 |
|---|---|
| `scoring.unknownRatio.scope.record` | 单次评分表 |
| `scoring.unknownRatio.scope.scorer_category` | 同类别累计 |
| `scoring.unknownRatio.scope.all_scorers` | 全体累计 |

字段说明：

- “单次评分表上限”用于限制一位评分人在一份评分表中的选择。
- “同类别累计上限”中的“同类别”明确指评分人的部门和身份类别相同。
- “全体累计上限”用于限制当前活动内该模板的全部评分答案。
- 题目收起后的摘要继续显示“题目权重 1”和“提供不了解”或“不提供不了解”。

## 三、评分填写页

| 语义键 | 定稿 |
|---|---|
| `scoring.fill.unknownOption.select` | 选择“不了解” |
| `scoring.fill.unknownOption.cancel` | 取消“不了解” |
| `scoring.fill.unknownOption.selected` | 不了解 |
| `scoring.fill.unknownOption.scoreHelp` | 选择“不了解”后，本题按 0 分计入总分，同时计入“不了解”比例。 |
| `scoring.fill.questionWeight` | 题目权重 |
| `scoring.fill.unknownRatio.label` | 本次评分表的“不了解”比例 |

动态文案：

| 语义键 | 定稿 | 参数示例 |
|---|---|---|
| `scoring.fill.unknownRatio.value` | 不了解 {unknownCount} 题，共 {eligibleCount} 题可选，占 {percent}% | 不了解 1 题，共 4 题可选，占 25% |
| `scoring.fill.unknownRatio.limit` | 上限 {limitPercent}% | 上限 25% |
| `scoring.fill.unknownRatio.rule.record` | 单次评分表上限 {limitPercent}% | 单次评分表上限 25% |
| `scoring.fill.unknownRatio.rule.scorer_category` | 同类别累计上限 {limitPercent}% | 同类别累计上限 30% |
| `scoring.fill.unknownRatio.rule.all_scorers` | 全体累计上限 {limitPercent}% | 全体累计上限 20% |

填写页展示要求：

1. 模板标题下只显示实际启用的上限。
2. 每道启用“不了解”的题提供独立操作入口。未选择时显示“选择不了解”，已选择时可显示“取消不了解”。
3. 选择后，数字输入隐藏或禁用，题目状态显示“不了解”。取消后恢复之前输入的数字草稿。
4. 每个模板底部显示本次评分表的“不了解题数”“可选了解题数”和实际比例。
5. 如果存在单次评分表上限，同时显示实际比例与上限；同类别累计和全体累计只显示配置上限，不把本次比例当成累计比例。

## 四、超限反馈

| 语义键 | 定稿 |
|---|---|
| `scoring.fill.unknownRatio.exceeded.record` | 本次评分表有 {unknownCount} 道题选择了“不了解”，占 {eligibleCount} 道可选题的 {actualPercent}%，超过“{templateName}”的单次评分表上限 {limitPercent}%。本次评分尚未保存，请取消部分“不了解”选择后再提交。 |
| `scoring.fill.unknownRatio.exceeded.scorer_category` | 本次提交后，“{templateName}”在部门和身份类别相同的评分中累计有 {unknownCount} 道“不了解”，占 {eligibleCount} 道可选题的 {actualPercent}%，超过同类别累计上限 {limitPercent}%。本次评分尚未保存，请取消部分“不了解”选择后再提交。 |
| `scoring.fill.unknownRatio.exceeded.all_scorers` | 本次提交后，“{templateName}”由全体评分人累计产生 {unknownCount} 道“不了解”，占 {eligibleCount} 道可选题的 {actualPercent}%，超过全体累计上限 {limitPercent}%。本次评分尚未保存，请取消部分“不了解”选择后再提交。 |
| `server.scoring.unknownRatioExceeded` | 本次评分尚未保存，填写内容超过“不了解”比例限制。请调整后重试。 |

“本次评分尚未保存”必须明确显示，不能只提示比例错误。反馈必须指出具体模板、具体范围、实际比例和允许上限。

## 五、评分结果页

| 语义键 | 定稿 |
|---|---|
| `scoring.results.unknownRatio.title` | “不了解”比例统计 |
| `scoring.results.unknownRatio.categoryTitle` | 按评分部门与身份类别统计 |
| `scoring.results.questionWeight` | 题目权重 |
| `scoring.results.unknownSelected` | 不了解 |
| `scoring.results.noUnknownOption` | 这份评分提交时没有提供“不了解”选项。 |

动态文案：

| 语义键 | 定稿 | 参数示例 |
|---|---|---|
| `scoring.results.unknownRatio.actual` | 不了解 {unknownCount} 题 / {eligibleCount} 题，占 {percent}% | 不了解 6 题 / 24 题，占 25% |
| `scoring.results.unknownRatio.rule.record` | 单次评分表上限 {limitPercent}% | 单次评分表上限 25% |
| `scoring.results.unknownRatio.rule.scorer_category` | 同类别累计上限 {limitPercent}% | 同类别累计上限 30% |
| `scoring.results.unknownRatio.rule.all_scorers` | 全体累计上限 {limitPercent}% | 全体累计上限 20% |
| `scoring.results.unknownRatio.recordViolationCount` | 超过单次上限的记录 {count} 条 | 超过单次上限的记录 2 条 |
| `scoring.results.unknownRatio.categoryGroup` | {department} · {identity} | 秘书处 · 部门负责人 |

展示要求：

1. 每个模板先显示全体累计的“不了解题数”“可选题数”和实际比例。
2. 显示提交时启用的全部上限，不能只显示最低的一项。
3. 有单次评分表上限时，单独显示超过该上限的记录数。
4. 只有启用同类别累计上限时，才显示按评分部门与身份类别分组的累计明细。
5. 没有启用“不了解”题目的模板不显示空比例或“0 题”。

## 六、单条评分详情

1. 每个模板显示模板得分、模板权重和计入最终结果的分数。
2. 模板内显示本次评分表的不了解题数、可选题数、比例，以及提交时启用的三类上限。
3. 每道题显示题目、所得分数或“不了解”、最高分、题目权重。
4. 历史详情缺少旧版本“不了解”信息时，不补造“已了解”或“不了解 0 题”，只在确实提供过该选项时展示比例。

## 七、导出字段

| 语义键 | 定稿 |
|---|---|
| `scoring.export.questionWeight` | 题目权重 |
| `scoring.export.unknownAnswer` | 是否选择“不了解” |
| `scoring.export.unknownCount` | 不了解题数 |
| `scoring.export.unknownEligibleCount` | 可选“不了解”题数 |
| `scoring.export.unknownPercent` | 不了解比例 |
| `scoring.export.recordUnknownRatioLimit` | 单次评分表上限 |
| `scoring.export.knownAnswerValue` | 已评分 |
| `scoring.export.unknownAnswerValue` | 不了解 |

导出中的“不了解比例”使用百分比数值。没有启用“不了解”的历史记录保留空值。

## 八、放行状态

本轮文案已完成独立语言审核，可按以上定稿接入共享语言库。实施时不得缩短超限反馈、删去“本次评分尚未保存”或把三类范围合并成“比例超限”。
