# WHUSU Smart Workspace 自动部署与协作调试

## 日常链路

1. 本地在当前任务授权的工作分支完成修改和测试；标准 Codex 交付在门禁通过后可将已验证提交推送到唯一生产发布分支 `main`，需要评审时先合并功能分支。
2. GitHub Actions 执行全部质量门禁。
3. 只有 `audit-and-test` 成功后，`deploy-production` 才通过固定 SSH 主机指纹连接生产服务器。
4. 远端部署目标必须等于 `origin/main` 的完整 SHA；过期任务自动跳过。
5. 服务端有变化时创建独立 release，完成依赖安装、语法检查和迁移后原子切换 `whusu-smart-workspace-current`。

## 实施完成后的自动交付

每次代码、规范或配置实施完成后，默认自动执行以下顺序：

1. 按改动范围运行语法检查、静态审计、单元/集成测试、`git diff --check` 和数据库迁移预检。
2. 全部通过后自动创建中文 commit 并推送 `main`，记录完整提交 SHA。
3. 跟进同一 SHA 的 `audit-and-test` 与 `deploy-production`；质量门禁或部署健康检查失败时停止并修复，不绕过 CI。
4. 只有涉及数据库结构或数据时才新增带时间戳的幂等迁移；纯前端、文档和样式改动不创建空迁移。
5. 现场验证必须单独记录；电脑控制能力不可用时，必须明确报告未完成现场验证，不能用静态测试替代。

小程序代码推送不会发布微信正式版本。若 `server/` 没有变化，远端只同步仓库，不重启 PM2。服务端 release 切换时，API、通知 Worker 与备份进程按部署脚本重建/加载当前 release；有迁移时备份进程会先停止，迁移完成后恢复。不要把“无服务端变更不重启 PM2”和“有服务端变更备份进程重建”混为同一规则。

## 本地协作命令

本机 SSH 别名为 `whusu-smart-workspace-prod`，常用入口：

```powershell
.\scripts\remote-collab.ps1 status
.\scripts\remote-collab.ps1 health
.\scripts\remote-collab.ps1 logs
.\scripts\remote-collab.ps1 attach
```

`retry` 仅允许重试最新 `main` 提交，并会先通过 GitHub API 确认对应 `audit-and-test` 已成功，不能绕过质量门禁。

## 远端目录

- `/home/ubuntu/whusu-smart-workspace`：干净的同步仓库，只允许快进更新。
- `/home/ubuntu/whusu-smart-workspace-releases/<sha>`：服务端 release。
- `/home/ubuntu/whusu-smart-workspace-current`：PM2 使用的原子软链接。
- `/home/ubuntu/whusu-smart-workspace-shared/server.env`：共享生产环境配置，权限为 `600`。
- `/home/ubuntu/whusu-smart-workspace-shared/uploads/audit`：审核附件永久目录；release 内只保留指向共享 `uploads` 的软链接。
- `/home/ubuntu/whusu-smart-workspace-deploy`：部署状态、日志、锁和迁移前数据库快照；这是故障回退用快照，不是日常备份目录。
- `/home/ubuntu/backups/whusu-smart-workspace`：备份 Worker 的每小时数据库与审核附件备份，分别保留 `.sql.gz` 和 `.uploads.tar.gz`；两类备份用途和恢复入口不同，不得混用。
- `whusu-smart-workspace-collab`：持久 tmux 会话，包含 shell、API、Worker、部署和健康窗口。

### 生产文件与开发资料

GitHub 保存完整开发历史。开发机照常检出文档、小程序项目、网页源码、测试和工程配置。生产脚本只在部署锁覆盖的同步目录和本次新建的工作树执行 Git 稀疏检出，不在开发机执行。稀疏检出减少展开的文件，Git 对象库仍保存历史。只改文档时不重建业务进程。

同步和运行时保留服务端、版本化数据库迁移、共享模块及必要的 Git 和网页元数据。构建时额外检出网页源码、构建配置、锁文件和旧静态资源保留脚本。启用服务器复核时，构建阶段同时取出部署测试及其依赖。发布前收回这些构建文件并清除本次网页安装的依赖，保留 `web/dist`、整个服务端运行依赖以及指向私有环境和上传目录的链接。

默认保留最近 2 个发布目录，另保护当前后台、当前网页、切换前的回退版本和授权仍引用的版本。查询保护记录失败时不清理。旧版本的运行日志先在部署日志目录按提交号归档。无法归档、存在手工变更或目录归属不明时保留该版本。Git 提交只用于还原代码，数据库、附件、私有配置及签署凭据需要各自的独立备份。

### 小时备份与恢复

每次独立生成全量 SQL 和附件临时包。附件大小和 SHA-256 都与上一组一致时，用同盘硬链接复用附件。轮换以独立 SQL 的完成时间为准，最短保留 24 小时。文件系统不支持硬链接或比对失败时保留完整新副本，空间预算始终按全量估算。硬链接共享文件内容，严禁原地编辑、截断或覆盖归档。恢复时先将同一时间戳的两份文件复制到隔离目录，验证压缩包，再还原数据库并核对附件。硬链接不能代替异盘备份。

## Nginx 上传体积

- Nginx `http` 块必须设置 `client_max_body_size 15m`，与服务端
  `MAX_UPLOAD_JSON_BODY_BYTES`（15MB）保持一致。
- 审核附件、表格解析等接口通过 JSON base64 上传，单文件上限 10MB（base64 后约
  13.3MB）；若 Nginx 上限低于此值，请求会在到达 Express 前被 413 拒绝，前端只能
  兜底提示“未上传，请重试”。重装或重建 Nginx 后必须核对此项。

## 网页静态站点

网页版挂在 `https://accumulation93.com/web`，与接口同源，因此不需要修改服务端的跨域名单。
静态产物随服务端 release 一起构建：部署脚本在 release 内执行 `npm ci` 与 `npm run build`，
产物位于 `<release>/web/dist`；`web/dist/index.html` 不存在时本次发布直接失败，不切换
`whusu-smart-workspace-current`，线上继续使用上一个已验证的静态版本。

**当前生产服务器已经配置完成**，下面是配置原文，供重装、重建服务器或迁移域名时照抄。
其中的 `^~` 不能省略：站点里还有一条匹配 `.css`、`.js` 的正则位置块，
前缀位置块不带 `^~` 时会被它抢走，网页的脚本和样式会去博客目录里找而返回 404。

```nginx
# WHUSU 智慧工作台网页版：静态产物随 release 原子切换
location = /web { return 308 /web/; }
location ^~ /web/ {
    alias /home/ubuntu/whusu-smart-workspace-current/web/dist/;
    try_files $uri $uri/ /web/index.html;
}
```

- `alias` 必须写在 `/home/ubuntu/whusu-smart-workspace-current/` 这一层，不要写死某个 release 目录，
  否则回退旧版本时网页不会跟着回退。
- 配置改动只允许写进 `/etc/nginx/sites-enabled/` 下的正式站点文件；备份文件必须放到
  `/var/backups/whusu-nginx/` 一类目录，放进 `sites-enabled` 会被 Nginx 当成第二个配置加载，
  直接报 upstream 重复而无法重载。
- `/api/` 的既有反向代理规则保持不变，网页与接口必须同源；一旦换成独立子域名，
  服务端的来源核对与跨域名单都要同步修改。
- Nginx 运行用户必须能读取该目录，且上传体积上限仍是 15MB。
- 服务端环境文件里新增 `MIN_WEB_CLIENT_VERSION`（默认 `1.0.0`）。网页构建注入的
  `X-Client-Version` 低于该值时，网页请求会被要求刷新；小程序继续使用 `MIN_CLIENT_VERSION`，
  两者互不影响。

### 网页目录的读取权限

部署脚本以收紧权限运行，网页产物随 release 一起生成，因此需要让 Nginx 的运行用户
能够沿路径进入并读取静态文件。**当前服务器采用方案二，已经执行完成**；
重装或迁移时二选一即可：

```bash
# 方案一：把 Nginx 运行用户加入部署账号的用户组（家目录已是 750，同组即可进入）
sudo usermod -aG ubuntu www-data
sudo systemctl reload nginx

# 方案二：只给家目录增加“可穿过”权限，其他用户仍然无法列出目录内容
sudo chmod 751 /home/ubuntu
```

部署脚本会在每次发布时把 release 根目录设为 `711`、网页子树设为 `755`、静态文件设为 `644`。
只放开网页子树，服务端源码、环境文件与上传目录维持构建时的收紧权限。

核对方式：请求 `https://accumulation93.com/web/` 应当返回网页首页；
若返回 403 或 404，按上面的顺序逐层检查 `/home/ubuntu`、release 目录与 `web/dist` 的实际权限。

### 网页在流水线里的位置

网页与后端同一次发布、同一个 release，因此**一次提交同时更新两端**；回滚也是整包回退。

CI 的 `audit-and-test` 里与网页相关的步骤（顺序执行，任一失败即阻断发布）：

1. `node scripts/sync-shared-modules.js`、`node scripts/locale-single-source-audit.js`、`node scripts/locale-align.js --report`：共用副本与语言库单一来源。
2. `node scripts/user-visible-copy-audit.js --localization-prefix=web/ --strict-localization` 与 `--strict-guidance`：网页不得硬编码文案。
3. `Install web dependencies` → `Build web client` → `Install browser for web tests` → `Web browser tests`：`web/` 的 `npm ci`、`vite build` 与 Playwright（电脑与手机两档，共 48 条）。

这些步骤在网页刚接入时被拆成独立步骤，就是为了失败时能直接看出停在哪一环，不必依赖服务器日志权限。

本地等价命令见 `docs/web-client.md` 第 3 节与第 7 节。

## 数据库迁移

新迁移放入 `server/db/deploy/`，文件名必须是：

```text
YYYYMMDDHHMMSS_description.sql
```

部署系统按名称排序，仅执行 `schema_migrations` 中尚未记录的文件。已执行文件的 SHA-256 发生变化时部署立即失败，不得直接修改旧迁移。

自动发布遇到待执行迁移时停止切换。数据维护须单独确认目标提交、备份与恢复方案，需要停服时另行确认。上线前先核对备份可读性和适用范围。审核原件及签署成品独立保管，部署和回退都不搬迁或覆盖附件。在线维护失败时保留原服务，避免恢复旧快照覆盖新提交。

UTC 历史迁移不是“整库统一减八小时”。来源能够由旧连接时区与 `CURRENT_TIMESTAMP` 证明为 UTC+8 墙上时间的字段，按字段减 480 分钟并记录前后统计；存在手工 UTC 与数据库墙上时间混写可能的字段只物化逐记录待核对账本，不猜测平移。逐记录物化使用主键游标、有界批次和本轮 token，可重入恢复并清理已经不存在的源记录；响应展示映射采用 `record-id+raw-value:v1`。未解决记录存在时 cutover 为 `review_pending`，健康门禁要求映射数等于未解决数；未解决数为零才允许 `verified`。离任等带 `ON UPDATE` 的历史迁移必须显式保留事实时间。

## 故障判断

- CI 失败：生产服务器不会被连接，先修复失败门禁。
- 部署锁返回 75：已有部署执行中，后续任务不得并行覆盖。
- 自动回退成功：检查部署日志和失败 release，不需要恢复数据库。
- 自动回退后仍不健康：系统保持维护状态；禁止手工删除维护 flag，应先通过 tmux 和 PM2 日志定位原因。
