# 口令登录与成员口令设置提示

2026-12-23，前端逻辑设计由 `/root/flow` 核实，独立语言审阅由 `/root/language` 完成，实施由 `/root` 负责。本文记录小程序与网页的共同场景和定稿。运行文案只在 `shared/locales/zh-CN/` 维护。

## 登录页

用户在学号和口令输入框下点击登录。此时还没有建立新会话。服务端 `authenticateWithPassphrase` 对凭据无效、暂时锁定、策略限制等情况统一返回 `login_failed`。这项结果不能证明账号存在、口令错误或微信绑定有问题。两端都应保留表单，允许用户检查输入。登录成功后的微信绑定邀请不参与口令判断。

| 语料键 | 定稿 | 适用条件及审核意见 |
| --- | --- | --- |
| `login.messages.loginInvalid` | 口令登录未通过 | 放行。小程序短提示和网页表单反馈复用此键。只描述本次验证结果，不推断是哪一项输入有误。 |
| `requestFeedback.sessionExpired` | 登录已失效，请重新登录 | 保留。仅在已有会话失效的场景使用，不覆盖口令登录被拒的结果。 |

## 人事管理中的成员详情

管理员持有当前成员的口令设置权限，填写新口令后点击“保存口令”。确认前以该成员安全详情的 `passphraseSet` 布尔值判断。账号已创建、账号已认证、微信已绑定这三项都不能代替口令状态。成员未建账号或原口令已清除时，也可能处于未设置状态。状态缺失、读取失败、切换成员或结果过期时，禁止把未知当成未设置。确认取消后不提交。

下表中 `admin` 指共享库的 `generated/subpackages/scoring/pages/admin/admin.js`，`authPersonnel` 指其同级 `modules/authPersonnelBehavior.js`。各句均无动态变量。小程序单独展示当前成员的姓名，例如“张三”，不得将口令或学号写入提示。

| 语料键 | 定稿 | 适用条件及审核意见 |
| --- | --- | --- |
| `admin.copy_563acb4455` | 登录口令 | 保留。与相邻微信绑定状态分开显示。 |
| `admin.copy_02a2beb65d` | 已设置 | 保留。状态明确为真。 |
| `admin.copy_2b4df49497` | 未设置 | 保留。状态明确为假。 |
| `admin.copy_10c21cf3bc` | 输入新口令 | 保留。两种操作都需要输入新口令。 |
| `admin.savePassphrase` | 保存口令 | 保留。点击后进入确认。 |
| `admin.copy_4a52a9d301` | 设置登录口令 | 放行。未设置时的确认标题。 |
| `authorization.unified.setPassphraseConfirmation` | 要为这名成员设置登录口令吗？该成员在所有组织中共用这一口令。 | 放行。说明口令的适用范围，不声称已有旧口令或保证账号一定能登录。 |
| `authorization.capabilityNames['auth.accounts.resetPassphrase']` | 重置成员登录口令 | 保留。仅在明确已设置时用于确认标题。 |
| `authorization.unified.resetPassphraseConfirmation` | 重置后，原口令将失效。该成员在所有组织中共用新口令，已登录的设备不会退出。 | 放行。说明原口令、跨组织使用及已有登录的影响，避免暗示微信登录也会失效。 |
| `admin.copy_bd24ac5b0c` | 确认 | 保留。小程序沿用确认层既有前缀。网页沿用确认层默认按钮。 |
| `authorization.save` | 保存 | 保留。设置时小程序完整按钮为“确认保存”。 |
| `authorization.unified.resetPassphraseAction` | 重置 | 放行。重置时小程序完整按钮为“确认重置”。与人事录入表单的重置操作分开维护。 |
| `admin.copy_06dbb49961` | 取消 | 保留。关闭确认层并放弃本次提交。 |
| `authPersonnel.copy_cd01c4669c` | 口令已更新 | 保留。仅在保存明确成功后显示。 |
| `authPersonnel.copy_e58fa637eb` | 账号认证信息未能加载，请重试 | 保留。初次读取或保存后重新读取失败时，在成员详情中说明读取结果。 |
| `authorization.retry` | 重试 | 保留。与读取错误相邻，点击只重新读取，不再次写入。 |

## 未保存时的反馈

以下各键位于 `authorization.unified`，均无动态变量。确认操作时发生的业务拒绝不会替换原口令。网络中断或超时等结果未知的情况不能套用这些提示。

| 语料键 | 定稿 | 适用条件及审核意见 |
| --- | --- | --- |
| `passphraseStatusChanged` | 请核对口令状态 | 放行。提交前发现状态变化或服务端返回 `passphrase_status_changed`，应先重新读取，交由管理员核对。 |
| `passphraseLengthInvalid` | 口令需包含 12 至 128 个字符，首尾空格不计入长度。 | 放行。表单内显示，适用于 `passphrase_length_invalid`。上下限均包含在内。 |
| `passphraseWeak` | 请换个口令开头 | 放行。服务端 `weak_passphrase` 明确拒绝常见开头时，提示修改输入。 |
| `passphraseDisabled` | 口令登录已停用 | 放行。仅限设置口令返回的 `method_disabled`，不得套用到其他认证方式。 |

## 复核进度

独立语言审阅已核对共享库的 8 项新增或修订用语、两端登录分支和成员详情的确认、错误及重试引用。两端均按口令状态选择设置或重置，未把微信绑定当成口令状态。

网页专项复跑的 18 项用例通过。`web/tests/e2e/portal.spec.js` 与 `web/tests/e2e/authorization-business-entry.spec.js` 使用模拟响应，在电脑、手机和平板三个浏览器尺寸下核对了登录拒绝、会话过期、成员详情重读、长度提示和两种确认正文。隔离数据库与 HTTP 用例另行验证口令登录和会话。以上结果不代表微信真机或实体平板的显示效果。

微信开发者工具模拟器的两张截图均通过独立语言复核。`set-final.png` 显示“设置登录口令”和“确认保存”，`reset-final.png` 显示“重置成员登录口令”和“确认重置”。两处成员姓名、正文和取消按钮均完整可见，正文各占两行，与定稿逐字一致。

同轮 `tmp/passphrase-01a2a310/native.log` 记录的小程序版本为 `1.2.2-security`。口令登录被拒时提示“口令登录未通过”。测试成员的口令状态从未设置变为已设置，首次设置和重置各显示一次“口令已更新”，两次保存后均重新读取。该记录只证明模拟器中的提示和调用顺序，未完成实体手机及平板横竖屏现场验证。
