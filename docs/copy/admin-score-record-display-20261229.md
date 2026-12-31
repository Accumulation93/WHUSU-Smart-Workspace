# 管理端单份评分记录的得分显示

2026-12-29，前端设计由 record_design 核对，语言由 record_words 独立审阅。以下条目允许两端复用原语料，不增加运行文案。

## 场景

管理员从被评人或评分人名单打开一条已提交的评分记录，查看各模板和每道题的得分。小程序使用 `scoreRecordDetailDialog`，网页使用 `AdminResultPanel.vue`。服务端 `getScoreResults` 的 `recordDetail` 返回提交时的题目、分值和作答状态。

一个模板显示一组得分、可选的题数注记和权重。单份记录不再显示“加权”及重复的“不了解”题数、可选题数和比例。结果统计与客观分汇总各自保留原用途。撤销操作、逐题说明和未计入最终成绩的原有提示不变。

## 放行的语料

简称均相对 `shared/locales/zh-CN/`。score 指 `generated/subpackages/scoring/pages/score/score.js`，admin 指同级 `admin/admin.js`，extension 指 `scoringExtension.js`。

| 语料键 | 定稿 | 条件与示例 |
| --- | --- | --- |
| `admin.copy_4675a7e226` | 模板得分 | 紧邻本模板的分数，防止误作最终成绩。 |
| `score.scoreRatio` | {value} / {max} 分 | value 为本模板已评分题目的合计，max 为同一批题的满分。题目权重同时作用于两者，均不乘模板权重。示例为 81 / 90 分。 |
| `score.unknownCountNote(count)` | （1 题选“不了解”） | count 是本模板已选“不了解”的题数。仅在大于 0 时显示，完整括号由该函数生成。 |
| `extension.unknownRatio.fill.notScored` | 不计分 | 模板所有题都明确选了“不了解”时沿用普通评分显示，另列题数注记。 |
| `admin.copy_30e235fb56` | 权重 | 对应模板原有的 weight。独立显示，例如权重 0.3。 |
| `extension.unknownRatio.results.questionWeight` | 题目权重 | 每道题沿用原有的题目权重标签，与模板权重分开。 |
| `extension.unknownRatio.results.unknownSelected` | 不了解 | 题目实际选择“不了解”时显示，不能显示成 0 分。 |
| `score.scoreValue` | {value} 分 | 历史资料只保留得分且无法核实满分时，只显示已知得分。 |
| `score.historicalScoreUnavailable` | 历史分数未留存 | 仅用于旧记录缺少可信得分的情形，不用“未评完”代替。 |
| `extension.unknownRatio.results.excludedRecordNotice` | 评分人还没评完所有应评对象。这条记录会保留，但不计入最终成绩。 | 只在服务端明确返回 excludedByRequireAll 时沿用。 |

## 复核要求

普通评分的对应逻辑见 `shared/scoreFillSummary.js`。有实际 0 分时计入满分。选“不了解”时排除该题分值及其满分。多个模板分别计算，不能借用别的模板的题数或当前模板的新满分。可选但没选“不了解”与不提供该选项时都隐藏注记。全部选中时避免显示 0 / 0 分。

## 实施与复核结果

两端均调用 `shared/scoreFillSummary.js` 的 `scoreRecordSummary`。已核对入参、条件和输出。模板分取自本次提交的记录，满分取自同一记录内实际评分的各题。缺少可信满分时仅显示已有得分。题数与逐题记录不一致时不推算分母，也不显示未经核实的题数。历史缺项按源码与测试分支核对。

已逐张查看 `tmp/ui-inspection/record45/` 中 11 张本地截图，语言复核通过。

- 微信开发者工具独立项目的 `wx/record-0.png` 至 `wx/record-4.png` 共 5 张。部分题选“不了解”显示 8 / 20 分和 1 题注记，17 / 20 分不显示括号。全部选中时显示“不计分”和 2 题注记，真实零分保留 0 / 10 分。带题目权重的示例显示 19.875 / 22.875 分，模板权重 0.235 单独展示。
- 网页的 `pw/` 目录下按手机、平板和电脑宽度分别查看 `record-summary.png`、`record-unknown.png`，共 6 张。80 / 170 分与 1 题注记紧邻，权重 2 单独显示。多个模板中的“不计分”与 0 / 10 分明确区分。两端截图均无“加权”标签和重复的题数统计。以上未覆盖实体设备。

首次文案质量审计命中 1 个失去引用的键。核对小程序、网页、服务端和语料别名后，删除单份评分详情专用的 `admin.copy_01fb465b6e`（加权）。规则设置中的“加权平均”与客观分汇总中的“加权得分”继续使用各自的原键。
