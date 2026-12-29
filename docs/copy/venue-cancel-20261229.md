# 第 42 轮取消借用确认

CHECK-42-13。主会话确认交互方案，copy42 独立审校，fix_actions42 负责接入。仅适用于场地取消借用这一项操作。

## 触发条件

申请人在场地借用的内嵌列表、小程序独立的“我的借用”或网页“我的借用”中，点击允许取消的借用记录。微信开发者工具原图 `tmp/ui-inspection/pass42/wx/clock-confirm.png` 显示标题“确认取消”，左侧“取消”实际保留当前借用，右侧“确认”才执行取消。网页原左键“取消”和右键“确认取消”同样含义相近。

## 文字与动作

以下均为固定文本，没有动态变量。三个入口采用相同措辞。

| 位置 | 定稿 | 操作结果 |
| --- | --- | --- |
| 标题 | 取消借用 | 指明本次要确认的动作。 |
| 正文 | 要取消这次借用吗？取消后如需使用场地，请重新申请。 | 告知取消后再次借用需要重新申请。 |
| 左侧按钮 | 保留借用 | 关闭确认框，不发送取消请求，不改变借用状态。 |
| 右侧按钮 | 取消借用 | 复核当前状态，仍允许取消才发送取消请求。只在确认成功后显示已取消。 |

唯一新增的键为[场地借用](../../shared/locales/zh-CN/generated/subpackages/venue/pages/venueBooking/venueBooking.js)的 `keepBooking`。小程序两个入口、网页都从这个键取“保留借用”。标题与右键沿用各入口已有的 `copy_059dd7bc2c`，网页沿用 `venue.cancelAction`。正文沿用场地借用的 `copy_ff9e9017e0`、[我的借用](../../shared/locales/zh-CN/generated/subpackages/venue/pages/myVenueBookings/myVenueBookings.js)的 `copy_589d645596` 和网页的 `venue.cancelConfirm`。两个旧标题键 `copy_10bd4c9a19` 只服务于原取消确认框，随这两处入口改用“取消借用”一并移除。

“结束使用”、其他业务确认框和通用组件的默认动作文字维持原样。取消后是否成功、失败或结果待确认，继续沿用已有反馈。

## 复核记录

已对照小程序两个入口及网页的标题、正文、按钮引用，文字与表中定稿一致。微信开发者工具内嵌列表与 Chrome 手机宽度各 3 张截图显示左侧“保留借用”和右侧“取消借用”均完整可读。选保留后仍为待审批，未发送取消请求。选取消后显示已取消，操作入口消失，发送了 1 次取消请求。测试使用模拟借用记录，结果在 `tmp/ui-inspection/pass42/` 下的 `wx/cancel.log`、`venue-actions-fix/13-actions.log` 和 `venue-actions-fix/13-web.log`。未完成实体设备现场验证。
