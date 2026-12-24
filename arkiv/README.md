# arkiv 文件管理系统

一个最简可用、按生产级质量实现的本机文件管理系统：支持大文件分片上传与断点续传、文件列表（排序 / 筛选 / 搜索）、PDF / 图片 / 视频在线预览、下载（支持断点续传）和删除（单删 / 批量删除）。

- 后端：Node.js 22 + NestJS 12 + Prisma 6 + MySQL 8
- 前端：Vue 3 + TypeScript + Vite 8 + Element Plus + Pinia
- 数据：账号 / 文件元数据在 MySQL，文件本体在本地 `data/` 目录（见「数据与备份」）

需求与任务拆解见仓库根目录《文件管理系统-需求文档.md》《文件管理系统-开发TODO.md》。

## 目录结构

```
arkiv/
├─ server/     # NestJS 后端（API、分片上传、Prisma、日志、单元测试与 e2e）
├─ web/        # Vue 3 前端（构建产物 web/dist 由后端单端口托管）
├─ scripts/    # 启动脚本：start.bat（一键启动）、dev.bat（开发模式）、launcher.cjs
├─ docs/       # 开发文档与记录（交接文档、性能实测、验收记录）
├─ data/       # 运行时数据（已 gitignore）：files/ 已完成文件、uploads/ 未完成分片
└─ logs/       # 运行日志（位于 server/logs，按天轮转，已 gitignore）
```

## 环境要求

| 项 | 要求 |
| --- | --- |
| 操作系统 | Windows 10 / 11（本项目按本机 Windows 环境提供 `.bat` 启动脚本） |
| Node.js | 22 或更高版本（已验证 v22.22.0） |
| MySQL | 8.0（本机已验证 8.0.26，服务名 `MySQL80`） |
| 浏览器 | Chrome 或 Edge（本机无 Docker 依赖） |

## 快速开始（一键启动）

1. **确保 MySQL 服务已启动，并已创建数据库**（只做一次；库名默认 `file_system`，utf8mb4）：

   ```bat
   "C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe" -uroot -p -e "CREATE DATABASE IF NOT EXISTS file_system DEFAULT CHARSET utf8mb4;"
   ```

2. **配置 `server\.env`**：首次双击 `scripts\start.bat` 时，若 `server\.env` 不存在会自动从 `server\.env.example` 复制一份并提示退出。用记事本打开 `server\.env`，把 `DATABASE_URL` 里的 `root` 密码改成你的 MySQL 密码（其余配置按需修改，见下方「常用配置项」）。

3. **双击 `arkiv\scripts\start.bat`**。脚本会自动完成：
   - 检查 Node.js / npm 与 `server\.env`
   - 首次自动安装 `server`、`web` 依赖并生成 Prisma Client
   - `prisma migrate deploy` 同步数据库表结构（不丢数据）
   - 创建 `data\files`、`data\uploads` 目录
   - 首次自动构建前端 `web\dist` 与后端 `server\dist`
   - 前台启动服务（**单端口**同时提供 API 与前端页面）

   窗口会打印访问地址、接口文档地址；首次启动（空库）会自动创建超级管理员 `admin`，**随机初始密码打印在窗口日志中（仅显示一次）**。

4. **浏览器打开 <http://localhost:3000>**，用初始管理员登录并按提示修改密码。之后可登录后在「用户管理」中创建子管理员。

> 停止服务：按 `Ctrl+C` 或直接关闭启动窗口即可（脚本直接前台运行 `node`）。
> 首次启动需安装依赖和构建，耗时较长（几分钟）；之后每次启动只需几秒。
> 启动窗口已自动禁用"快速编辑"（QuickEdit）：在窗口里点鼠标不会冻结服务；最小化到任务栏即可。

### 开机自启（可选）

已按用户要求配置（本机）：Windows「启动」文件夹里放有 `arkiv.lnk`（目标 `scripts\start.bat`，最小化启动）。
开机登录后服务自动在后台启动（任务栏可见最小化的 arkiv 窗口），直接打开 http://localhost:3000 即可，无需手动双击。
MySQL 服务（MySQL80）已设置为开机自动启动。取消自启：删除
`C:\Users\<用户名>\AppData\Roaming\Microsoft\Windows\Start Menu\Programs\Startup\arkiv.lnk` 即可。

### 开发模式

双击 `arkiv\scripts\dev.bat`（或在本目录执行 `npm run dev`）：后端 `start:dev` 热重载（3000）+ 前端 Vite dev（5173，代理 `/api` 到 3000）。同样支持首次自动安装依赖、迁移数据库。

### 命令行方式

```bat
cd arkiv
npm --prefix server install
npm --prefix web install
npm --prefix server exec prisma migrate deploy
npm --prefix web run build
npm --prefix server run start:prod
```

## 常用配置项（`server\.env`）

完整模板见 `server\.env.example`。不修改的项使用默认值。

| 配置项 | 默认值 | 说明 |
| --- | --- | --- |
| `DATABASE_URL` | 必填 | MySQL 连接串，如 `mysql://root:密码@localhost:3306/file_system` |
| `PORT` | `3000` | 服务端口 |
| `SUPER_ADMIN_USERNAME` | `admin` | 超级管理员用户名（仅空库首次启动创建时使用） |
| `SUPER_ADMIN_INITIAL_PASSWORD` | 不配置 | 超管初始密码；不配置则首次启动随机生成并打印在窗口 |
| `MIN_PASSWORD_LENGTH` | `8` | 密码最短长度 |
| `COOKIE_SECURE` | `false` | 会话 Cookie 是否带 `Secure`（公网 HTTPS 部署时设为 `true`） |
| `MAX_FILE_SIZE` | `5368709120`（5GB） | 单文件大小上限（字节） |
| `CHUNK_SIZE` | `5242880`（5MB） | 分片大小（字节） |
| `UPLOAD_CONCURRENCY` | `3` | 前端单文件分片并发上传数 |
| `LOGIN_MAX_FAILS` | `5` | 连续登录失败多少次后锁定 |
| `LOCK_MINUTES` | `15` | 锁定时长（分钟） |
| `SESSION_HOURS` | `24` | 会话有效期（小时） |
| `UPLOAD_EXPIRE_HOURS` | `24` | 未完成上传任务过期清理时间（小时） |
| `DATA_DIR` | `../data` | 数据目录（相对 `server` 运行目录） |
| `LOG_RETENTION_DAYS` | `14` | 日志按天轮转保留天数（`server/logs/`） |
| `SLOW_REQUEST_MS` | `1000` | 慢请求日志阈值（毫秒） |

## 接口文档

服务启动后访问 Swagger：<http://localhost:3000/api/docs>（JSON：`/api/docs-json`）。所有接口统一响应 `{ code, message, data }`，业务错误码见 `server/src/common/errors.ts`。

## 测试

```bat
cd server
npm test
```

`npm test` = 构建后端 → Jest 单元测试（Range、displayName 去重、文件类型映射、登录锁定/改密）→ 核心流程 e2e（`test/e2e.cjs`，Supertest + 真实 Nest 应用）。e2e 会**自动创建独立测试库 `file_system_test`** 并 `prisma migrate deploy`，不会碰正式库 `file_system`；测试数据写入 `server/test/.tmp-data`，结束后清理。

前端构建检查：`cd web && npm run build`。性能实测记录见 [`docs/性能实测.md`](docs/性能实测.md)，验收走查见 [`docs/验收记录.md`](docs/验收记录.md)。

## 数据与备份恢复

| 位置 | 存放内容 |
| --- | --- |
| MySQL 数据库 `file_system` | 账号、会话、文件元数据、上传任务与分片进度 |
| `arkiv\data\files` | 上传完成的文件（磁盘随机名，原始文件名在数据库） |
| `arkiv\data\uploads` | 未完成上传的分片（合并后自动清空） |

**重要：`data` 文件夹与 MySQL 数据库必须一起备份。** 文件本体只存在 `data\files`，丢失后无法恢复；只备份数据库无法还原文件内容。

以下命令中的 MySQL 路径为本机安装位置：`C:\Program Files\MySQL\MySQL Server 8.0\bin`。

### 备份（建议先停止服务，保证数据库与磁盘文件一致）

```bat
set MYSQL_BIN=C:\Program Files\MySQL\MySQL Server 8.0\bin

"%MYSQL_BIN%\mysqldump.exe" -uroot -p --databases file_system --result-file="D:\backup\file_system-20261223.sql"

xcopy /E /I /Y "D:\zcode文件管理\arkiv\data" "D:\backup\arkiv-data-20261223"
```

（`mysqldump` 会提示输入 root 密码；也可把数据库连接写成 `-h localhost -P 3306 -uroot -p`。任选一个同一时刻的备份目录名。）

### 恢复

```bat
set MYSQL_BIN=C:\Program Files\MySQL\MySQL Server 8.0\bin

"%MYSQL_BIN%\mysql.exe" -uroot -p -e "CREATE DATABASE IF NOT EXISTS file_system DEFAULT CHARSET utf8mb4;"
"%MYSQL_BIN%\mysql.exe" -uroot -p file_system < "D:\backup\file_system-20261223.sql"

rem 把备份的 data 文件夹覆盖回 arkiv\data（先停服务）
xcopy /E /I /Y "D:\backup\arkiv-data-20261223" "D:\zcode文件管理\arkiv\data"
```

恢复后双击 `scripts\start.bat`；启动时会自动 `prisma migrate deploy` 补齐迁移。若换到新机器，还需按「环境要求」安装 Node.js 22、MySQL 8，并重新配置 `server\.env`。

### 迁移到服务器（概要）

迁移 = 在服务器上按「恢复」步骤导入数据库 + 拷贝 `data` 文件夹；部署到公网云服务器时的 HTTPS、反向代理、`COOKIE_SECURE=true`、小内存 MySQL 调优等约束见需求文档第 6 章（本期未实施，部署方案后续单独出）。

## 常见问题

| 现象 | 处理 |
| --- | --- |
| 窗口提示 `未找到 server\.env` | 编辑 `server\.env`（已从 `.env.example` 复制），把 `DATABASE_URL` 的 MySQL 密码改对后重新双击 |
| `prisma migrate deploy` 失败 / 连不上数据库 | 确认 MySQL 服务已启动（`net start MySQL80`），数据库 `file_system` 已创建，`DATABASE_URL` 账号密码/库名正确 |
| 端口被占用（`EADDRINUSE`） | 修改 `server\.env` 的 `PORT`（开发模式的 Vite 代理固定为 3000）；或结束占用端口的进程 |
| 页面打开 404 或还是旧页面 | 删除 `web\dist` 后重新运行 `start.bat`（或 `npm --prefix web run build`） |
| 改了后端代码没有生效（生产模式） | 删除 `server\dist` 后重新运行 `start.bat`，或 `npm --prefix server run build`；开发请用 `dev.bat` |
| 忘记超管密码 / 想重新初始化 | 停止服务后清空 `users`、`sessions` 表（或重建库），重新启动会创建新的超管并打印初始密码 |
| 上传大文件失败/空间不足 | 检查磁盘剩余空间（接口 `/api/health` 返回 `diskFree`）；大文件受 `MAX_FILE_SIZE` 限制 |
| 需要排查问题 | 查看 `server\logs\app-YYYY-MM-DD.log`（错误看 `error-*.log`，关键操作看 `audit-*.log`，均为 JSON 行） |
| 修改了 `server\.env` 后未生效 | 重启服务 |

## 约定

- `data/`、`server/.env`、`logs/` 永不提交到 git；密码只放在本机 `server/.env`，不要写进任何仓库文件。
- 根 `package.json` 只放编排脚本（`install:all` / `dev` / `build` / `start`），业务依赖分别装在 `server/`、`web/`。
- 提交信息风格：`feat:` / `fix:` / `docs:` / `test:` / `chore:` + 简短中文。
