# 首页与消息中心读取不完整

2026-12-31。前端流程由 portal_check79 核对，语料由 copy79 独立放行，portal_impl79 接入。保留已加载条目和重试入口。某一工作角色读取失败时，无法判断缺失多少条，也无法推断网络、登录状态或组织是否异常。整栏请求失败沿用原错误处理。

| 共享键 | 定稿 | 场景 |
| --- | --- | --- |
| messages.view.todosIncomplete | 待办列表可能不完整 | 待办读取不完整 |
| messages.view.notificationsIncomplete | 通知列表可能不完整 | 通知读取不完整 |
| portal.view.messagesIncomplete | 待办和通知列表可能不完整 | 小程序首页两栏均未读全 |
| messages.view.retry | 重试 | 消息中心部分失败提示旁的按钮 |

均为无变量固定语料。网页首页分栏提示。消息中心按当前页签展示，通知不完整时使用原有“通知”标题。语言和前端分别复核了 Chrome 模拟接口截图，测试见 message-scope.spec.js、notification-paging.spec.js 和 messageCenter.test.js。实体微信设备未完成现场验证。
