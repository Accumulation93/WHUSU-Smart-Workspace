# 小程序弹框与成员口令提示审阅

前端设计由 design 提供，独立语言审阅由 language 完成，主实施负责接入和验证。键盘避让与自定义消息、确认弹框迁移可复用原场景同一含义、同一动作、同一参数的文案。原有设置与重置确认沿用 [口令登录与状态稿](./passphrase-login-status-20261223.md)。所有用户操作均需核对提前返回和异常处理。禁止原生弹框与静默失败。

下表均为固定文案，无变量。前 18 项属于 `authorization.unified`，其中长度提示复用。后 3 项属于 `requestFeedback`。语言放行，需按表中状态分开呈现。

| 键 | 定稿 | 场景 |
| --- | --- | --- |
| passphraseDismiss | 知道了 | 关闭消息，留在详情 |
| passphraseNotSaved | 口令未保存 | 明确未提交或拒绝 |
| passphraseResultUnknown | 口令保存结果待确认 | 结果未知 |
| passphraseSaved | 口令已保存 | 已成功但回读失败 |
| passphraseEmpty | 请输入新口令。口令不能只包含空格。 | 空输入 |
| passphraseLengthInvalid | 口令需包含 12 至 128 个字符，首尾空格不计入长度。 | 长度不符 |
| passphraseWeakHelp | 这个口令的开头过于常见，容易被猜到。请换一个开头再保存。 | 弱口令 |
| passphraseForbidden | 你当前的工作角色无权修改这名成员的口令。请联系有权限的管理员。 | 权限不足 |
| passphraseMemberUnavailable | 当前无法修改这名成员的口令。请重新打开成员详情，核对成员的在职状态。 | 成员不可修改 |
| passphraseDisabledHelp | 工作台已停用口令登录，暂时无法设置或重置口令。请联系管理员核对登录设置。 | 全局停用 |
| passphraseChangedHelp | 这名成员的口令状态已变化。请先核对最新状态，再决定是否修改口令。 | 状态冲突 |
| passphraseReadFailed | 未能读取这名成员的口令状态。请重新加载成员详情，核对状态后再操作。 | 提交前读取失败 |
| passphraseUnknownHelp | 未能确认这次保存是否成功。请先核对口令状态，不要重复提交。如果原来已有口令，仅凭“已设置”无法判断这次重置是否成功。 | 写入超时或响应不明确 |
| passphraseSavedReadFailed | 新口令已保存，但未能加载最新的账号信息。请重新加载成员详情，无需再次保存口令。 | 已保存后刷新失败 |
| passphraseDraftTitle | 口令尚未提交 | 有口令草稿时点保存资料 |
| passphraseDraftHelp | 本次未保存资料。请先在口令输入框下点击“保存口令”或“取消”，再点击“保存资料”。 | 保留草稿，两项均不提交 |
| saveMemberProfile | 保存资料 | 成员资料底栏 |
| memberProfileSaved | 资料已保存 | 资料写入成功 |
| incompleteTitle | 操作未完成 | 已知未完成 |
| unknownTitle | 操作结果待确认 | 结果未知，配合 writeResultUnknown |
| incompleteHelp | 未能完成这次操作。请稍后再试，若仍有问题，请联系管理员。 | 确定未完成且可重试，无具体原因时 |

错误优先使用具体业务原因。结果未知不自动重放。校验错误保留输入，权限失效或状态冲突清除敏感输入。弹框开启前收键盘，底层输入与掩码不得穿透。语料放行不代表实现验证完成。主包、分包所有操作与手机、Pad 竖横屏的实际界面复核仍待实施后验证。
