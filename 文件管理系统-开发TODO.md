# 文件管理系统 · 开发 TODO

> 依据《文件管理系统-需求文档.md》v0.3（2026-12-23）拆解。
>
> **使用方式**
> - 按阶段 M0 → M10 顺序推进，后面的阶段依赖前面的产出；每完成一个子任务把 `[ ]` 改为 `[x]`。
> - 建议每完成一个任务就 git 提交一次（简短提交信息），任务号可写进提交信息，如 `feat: T2-2 登录接口与失败锁定`。
> - 标注 **P1 / P2** 的子项可以缓做（对应需求文档的优先级），其余都是 P0 必做。
> - 每个任务都给了「验收标准」——做完后自己按验收标准走一遍，过了才算完成。
>
> **待确认决策（按需求文档 8.3 的建议先执行，如后改只影响对应任务）**
> - D16：子管理员可以删除任意文件 → 影响 T8-1
> - D17：前端用 Vue 3（而不是 React）→ 影响 M0 前端初始化
> - D18：性能目标按需求文档 4.1 的数值 → 影响 T9-2、T10-3
>
> **代码目录**：全部代码放在仓库根目录下的 `arkiv/` 子目录（2026-12-23 确定）。本文各任务中的 `server/`、`web/`、`scripts/`、`data/` 均指 `arkiv/` 内对应目录；需求文档 5.3 的 `data/files`、`data/uploads` 即 `arkiv/data/` 下的目录。

## 任务总览

| 阶段 | 内容 | 涉及需求 | 依赖 |
| --- | --- | --- | --- |
| M0 | 项目初始化与基础设施（前后端骨架、配置、日志、统一响应） | 4.4、5.2、7 | 无 |
| M1 | 数据库设计与初始化（Prisma + MySQL，4 张核心表） | 5.3、4.2 | M0 |
| M2 | 登录与账号（会话、锁定、改密、超管初始化） | F-01~F-06 | M1 |
| M3 | 用户管理（超管专属） | F-10~F-13 | M2 |
| M4 | 分片上传·后端（登记/分片/合并/取消/清理/磁盘检查） | F-30~F-43、F-20~F-24 服务端 | M2 |
| M5 | 分片上传·前端（指纹、队列、并发、暂停续传、上传面板） | F-20~F-24、F-30~F-41 | M4 |
| M6 | 文件列表（分页/排序/筛选/搜索/自动刷新） | F-50~F-56 | M4 |
| M7 | 在线预览与下载（PDF/图片/视频、Range 断点下载） | F-60~F-65、F-70~F-71 | M6 |
| M8 | 删除（单个/批量） | F-80~F-82 | M6 |
| M9 | 非功能加固与自动化测试（安全、性能、日志、测试） | 第 4 章 | M2~M8 |
| M10 | 启动脚本、文档与验收走查 | 5.2、5.4、第 9 章 | M9 |

---

## M0 项目初始化与基础设施

### T0-1 建立仓库与目录结构 ✅ 2026-12-23
- [x] 在 `arkiv/`（仓库根目录下的代码目录）创建结构：`server/`（NestJS 后端）、`web/`（Vue 3 前端）、`scripts/`（启动脚本）、`data/files/`、`data/uploads/`（运行时数据，不进 git）、`docs/`
- [x] `arkiv/.gitignore`：`node_modules/`、`dist/`、`data/`、`.env`（保留 `.env.example` 可提交）、`logs/`、`coverage/`、`.idea/`、`.venv/`、系统文件
- [x] `arkiv/package.json`，只放编排脚本（`install:all`、`dev`、`build`、`start`，用 `npm --prefix server/web` 调用），不放业务依赖
- [x] 各目录附说明 README（指向对应 TODO 任务），`arkiv/README.md` 记录整体结构与状态

**验收**：目录结构清晰，`git status` 里 `data/`、`.env` 不会被跟踪。（已满足：`data/`、`.venv/`、`.idea/` 均被忽略）

### T0-2 后端 NestJS 骨架 ✅ 2026-12-23
- [x] `server/` 初始化 NestJS 项目（TypeScript strict 模式），装好 `@nestjs/config`、`class-validator`、`class-transformer`（NestJS 12 线）
- [x] 全局 `ValidationPipe`（白名单模式，未知字段剔除）、全局异常过滤器：统一响应 `{ code, message, data }`，统一业务错误码（如 `10001 用户名或密码错误`、`10002 账号被锁定`…），错误码表写在 `server/src/common/errors.ts`
- [x] 统一响应拦截器：成功返回 `{ code: 0, message: 'ok', data }`
- [x] 接入 Swagger（`@nestjs/swagger`），访问 `/api/docs` 可看接口文档
- [x] 健康检查接口 `GET /api/health`：返回 `{ status, db, diskFree }`（db 当前为 `unknown` 占位，M1 接 Prisma 后改真实检查；diskFree 由 T4-6 补）

**验收**：`npm run start:dev` 后 `/api/health` 与 `/api/docs` 都能访问，返回格式统一。（已验证：health 返回 `{code:0,...}`，docs 200，未知路由返回统一 404 `{code:40400}`）

### T0-3 配置文件管理 ✅ 2026-12-23
- [x] `server/.env` + `server/.env.example`（example 进 git，.env 不进）：
  - `DATABASE_URL`（MySQL 连接串）、`PORT`
  - `SUPER_ADMIN_INITIAL_PASSWORD`（可选，F-03）
  - `MAX_FILE_SIZE=5368709120`（5GB，F-22/D12）、`CHUNK_SIZE=5242880`（5MB）、`UPLOAD_CONCURRENCY=3`
  - `LOGIN_MAX_FAILS=5`、`LOCK_MINUTES=15`（F-06）、`SESSION_HOURS=24`（F-04）
  - `UPLOAD_EXPIRE_HOURS=24`（F-40）、`DATA_DIR=./data`（实际用 `DATA_DIR=../data`：相对 server 运行目录，指向 arkiv/data）
- [x] 写一个 `ConfigService` 封装，全部配置集中读取 + 启动时校验必填项，缺失时启动报错并提示缺哪个（`AppConfigService` 类型化 getter；class-validator 校验模型 env.dto.ts）

**验收**：改 `.env` 里的端口/限制值，重启后生效；敏感信息不出现在代码和 git 里。（已验证：PORT 3000→3001 生效；删 DATABASE_URL 启动报「缺少必填配置项: DATABASE_URL」；.env 未被 git 跟踪。MySQL 真实密码尚未配置，M1 前需要用户提供）

### T0-4 日志（4.4） ✅ 2026-12-23
- [x] 接入 `winston` + `winston-daily-rotate-file`：日志写 `logs/`，按天轮转，保留 14 天（可配置 `LOG_RETENTION_DAYS`），自动清理旧文件
- [x] 记录：错误（含堆栈）、关键操作（登录成功/失败、上传完成、删除、用户增禁）各一行结构化 JSON —— 基础设施就绪（`LoggingService.audit(event, data)` 写 `logs/audit-*.log`），具体埋点在 M2+ 各任务里加；启动事件 `server_start` 已验证
- [x] 请求日志只记错误和慢请求（>1s，阈值可配置 `SLOW_REQUEST_MS`），避免刷屏（`SlowRequestLoggingInterceptor` + 异常过滤器记 4xx warn / 5xx error 含堆栈）

**验收**：触发一个错误后 `logs/` 里能看到按天分文件的结构化日志。（已验证：app/error/audit 三类按天 JSON Lines 文件；500 异常含完整堆栈；404 记 warn；1.2s 慢请求被记录；正常快请求不写请求日志）

### T0-5 前端 Vue 3 骨架（D17） ✅ 2026-12-23
- [x] `web/` 初始化：Vite + Vue 3 + TypeScript + Vue Router + Pinia + Element Plus，按需引入（unplugin-auto-import + unplugin-vue-components）
- [x] axios 封装：`withCredentials`、统一解包 `{ code, message, data }`、统一错误提示（ElMessage）、`code !== 0` 时 reject；401 时跳转登录页（`src/api/http.ts`，40100 业务码与 HTTP 401 都处理，并发 401 只跳一次）
- [x] Vite 开发代理：`/api` → `http://localhost:3000`（避免开发期跨域，Cookie 同源更省事；已验证 5173/api/health 代理通）
- [x] 路由骨架：`/login`、`/`（主布局，含侧边菜单：文件列表、用户管理[仅超管可见]）、路由守卫（未登录跳登录页）；登录页/主布局目前为占位（T2-7 替换为真实登录）
- [x] ESLint + Prettier 统一代码规范（前后端各一套，规则一致：单引号/分号/printWidth 120/trailingComma all；`npm run lint` 前后端均 0 错误）

**验收**：`npm run dev` 打开页面能看到空主布局和登录占位页；模拟 401 能跳转登录。（已验证：未登录访问 / 重定向 /login；模拟登录进主布局；/users 菜单跳转；mock 401 → 跳登录页并提示"登录已过期，请重新登录"）

---

## M1 数据库设计与初始化

### T1-1 Prisma 接入 MySQL ✅ 2026-12-23
- [x] `server/` 安装 Prisma（6.19.3 稳定线），`datasource mysql`，`DATABASE_URL` 形如 `mysql://root:密码@localhost:3306/file_system`（本机实际值在 server/.env，不进 git）
- [x] 先确认 MySQL 可连、账号密码正确；已建库 `CREATE DATABASE file_system DEFAULT CHARSET utf8mb4;`（MySQL 8.0.26，mysql.exe 在 `C:\Program Files\MySQL\MySQL Server 8.0\bin`）
- [x] `npx prisma migrate dev --name init` 跑通，生成迁移文件 `prisma/migrations/20261223090007_init/`（以后结构变更一律走迁移，不许手改库——4.2）

**验收**：`prisma migrate dev` 与 `prisma studio` 都能正常工作。（已验证：迁移应用成功、5 张表+索引齐全、prisma studio HTTP 200）

### T1-2 数据模型（4 张核心表 + 会话表） ✅ 2026-12-23
- [x] `User`：id、username（唯一）、passwordHash、role（SUPER_ADMIN/SUB_ADMIN）、status（ACTIVE/DISABLED）、mustChangePassword、failedAttempts、lockedUntil、createdAt、updatedAt
- [x] `Session`：id（uuid，即 Cookie 值）、userId、expiresAt、createdAt —— 存 MySQL 的原因：服务重启不掉线；禁用账号能立即踢下线（F-13、4.3）
- [x] `File`：id、displayName（列表显示名，重名自动加 (1)）、storedName（磁盘随机名，唯一）、ext、category（IMAGE/VIDEO/PDF/OTHER，按扩展名归类，供 F-55 筛选）、mimeType、size（**BigInt**，5GB 超过 int32）、uploaderId、createdAt
- [x] `UploadTask`：id（uuid）、fingerprint（全文件哈希）、displayName、size、chunkSize、totalChunks、status（UPLOADING/COMPLETED/CANCELED/EXPIRED）、uploaderId、updatedAt（最后动作时间，供过期清理 F-40）、completedFileId（合并后指向 File）
- [x] `UploadChunk`：复合主键 (taskId, index)，size、hash（分片 MD5，F-42）—— 上传进度存 MySQL，服务重启不丢（F-39）
- [x] 索引：`File(category)`、`File(createdAt)`、`File(displayName)`、`UploadTask(fingerprint, status)`（另加 `UploadTask(status, updatedAt)` 给过期清理用、`Session(userId)`/`Session(expiresAt)`）
- [x] ⚠️ Prisma 的 BigInt 字段序列化 JSON 会报错：在响应拦截器里统一 `BigInt → Number`（5GB 远小于 2^53，安全；`common/utils/sanitize.ts`，已验证 raw stringify 抛错、sanitize 后 5368709120 正常）
- [x] 通用工具：扩展名 → category/mimeType 映射表（`common/utils/file-type.ts`：图片 6 种、视频 mp4/webm/m4v + mov/mkv/avi/flv 等归 VIDEO、pdf；其余 OTHER + 常见精确 MIME；无扩展名安全返回 OTHER/octet-stream）

**验收**：`prisma migrate dev` 通过；用 prisma studio 能看到全部表；BigInt 序列化无报错。（已验证；`/api/health` 的 db 字段已从占位改为真实 `SELECT 1` 检查，返回 ok）

---

## M2 登录与账号（F-01 ~ F-06） ✅ 2026-12-23

### T2-1 密码加密与会话基础 ✅
- [x] 用 **bcryptjs**（纯 JS 实现，Windows 下不用编译原生模块；算法就是 bcrypt，满足 4.3）：`hash(password, 10)`、`compare`
- [x] 登录成功创建 Session 行，`Set-Cookie: fms_sid=<uuid>; HttpOnly; SameSite=Lax; Max-Age=24h`（`Secure` 参数留配置项 `COOKIE_SECURE`，公网部署时开）
- [x] 密码规则：最短 8 位（放配置 `MIN_PASSWORD_LENGTH`，前后端都校验）

**验收**：浏览器 DevTools 里能看到 HttpOnly Cookie，JS `document.cookie` 读不到。（已验证 Cookie 响应头 `Max-Age=86400; Path=/; HttpOnly; SameSite=Lax`）

### T2-2 登录接口 + 失败锁定（F-01、F-06） ✅
- [x] `POST /api/auth/login`：用户名+密码；校验账号状态（DISABLED 拒绝并提示"账号已被禁用"）
- [x] 锁定逻辑：连续失败达 5 次（可配置 LOGIN_MAX_FAILS）→ `lockedUntil = now + 15 分钟`（可配置 LOCK_MINUTES），锁定期间即使密码正确也拒绝，返回剩余锁定时间（"账号被锁定，还剩 X 分钟"）；成功登录清零失败计数；锁定到期自动解锁
- [x] 失败原因不区分"用户不存在/密码错误"，统一提示"用户名或密码错误"（4.3 安全惯例）

**验收**：连续错 5 次被锁 15 分钟；锁定期内正确密码也被拒；换接口直接调用同样被拒（服务端校验）。（已验证：第 5 次返回 10002 锁定、锁定期内正确密码也返回 10002、改 lockedUntil 为过去时间后正确密码可登录并清零）

### T2-3 退出登录（F-02） ✅
- [x] `POST /api/auth/logout`：删除 Session 行 + 清 Cookie，立即失效

**验收**：退出后带着旧 Cookie 调任何业务接口都返回 401。（已验证：logout 返回 `Set-Cookie: fms_sid=; Expires=1970`，旧 Cookie 调 /api/auth/me 返回 401）

### T2-4 会话守卫 + 过期（F-01、F-04） ✅
- [x] 全局 `AuthGuard`（APP_GUARD）：除 `/api/auth/login`、`/api/auth/logout`、`/api/health`、`/api/docs` 外全部拦截；未登录一律 401（`{code:40100}`）
- [x] 每次请求校验：Cookie → Session 存在 → 未过期（24h，可配置）→ 用户 status=ACTIVE（禁用账号即使会话还在也拒绝，双保险；过期会话顺手删除）
- [x] 定时任务：每小时清理过期 Session 行（`MaintenanceService`，@nestjs/schedule Cron EVERY_HOUR）

**验收**：未登录 curl 直接访问列表/文件接口全部 401；超时后需要重新登录。（已验证 /api/auth/me 无 Cookie 401、过期会话 401 且被删、禁用账号登录 10003 且已有会话 401、/api/health 与 /api/docs 未登录可访问）

### T2-5 修改自己的密码（F-05） ✅
- [x] `PUT /api/auth/password`：原密码 + 新密码；验证原密码（10005）、新密码强度（10004，至少 MIN_PASSWORD_LENGTH 位）；改完使该用户**其他会话**失效（保留当前会话），并清掉 mustChangePassword 标记

**验收**：改密后旧会话（另一个浏览器）被踢下线；新密码能登录；原密码错误时拒绝。（已验证：双会话 B 被踢 401，当前会话 A 保留且 mustChangePassword=false，旧密码登录 10001、新密码可登录）

### T2-6 超级管理员初始化（F-03） ✅
- [x] 启动时检查 users 表为空 → 自动创建超级管理员（用户名默认 `admin`，配置 `SUPER_ADMIN_USERNAME`）；密码取 `SUPER_ADMIN_INITIAL_PASSWORD`，没配置则随机生成（16 位）并**打印在启动窗口**；`mustChangePassword=true`（`AdminInitService`）
- [x] 启动日志同时打印访问地址 `http://localhost:PORT`

**验收**：空库启动 → 窗口里有账号密码；第二次启动不重复创建。（已验证：空库启动日志出现"首次启动：已创建超级管理员账号：admin / 初始密码：xxx"；重启后不再创建且会话保持有效）

### T2-7 前端登录与账号页面 ✅
- [x] 登录页：用户名+密码表单、错误提示（含"账号被锁定，还剩 X 分钟"，由 http 拦截器统一 ElMessage 展示）、登录成功进主页（支持 redirect 参数回跳）
- [x] 401 全局处理：跳登录页并提示"登录已过期"（http.ts 拦截器；初始化探测 /auth/me 用 skipAuthRedirect 静默处理，不误弹"已过期"）
- [x] 首次登录弹"请修改初始密码"强提醒（读 `/api/auth/me` 的 mustChangePassword；MainLayout 监听，强制弹窗不可关闭，改完才消失）
- [x] 修改密码弹窗（原密码+新密码+确认，组件 `ChangePasswordDialog.vue`），放右上角用户菜单；用户菜单含"退出登录"（调真实接口后回登录页）；页面刷新由路由守卫调 /api/auth/me 恢复会话

**验收**：需求文档 9-1、9-2 的登录部分可走通；未登录访问任何页面都到登录页。（浏览器实测：错误密码提示→初始密码登录→强制改密弹窗→两次密码不一致校验→改密成功→刷新保持登录→退出登录→新密码登录→手动改密弹窗打开/取消→清会话刷新回登录页）

---

## M3 用户管理（F-10 ~ F-13，超管专属） ✅ 2026-12-23

### T3-1 服务端角色守卫 ✅
- [x] `RolesGuard` + `@Roles('SUPER_ADMIN')` 装饰器（`auth/roles.guard.ts`、`auth/decorators/roles.decorator.ts`，全局 APP_GUARD 在 AuthGuard 之后执行）：用户管理相关接口仅超管可用；子管理员直接调接口返回 403（`{code:40300, message:'没有权限执行此操作'}`，4.3：权限必须在服务端校验）

**验收**：用子管理员的 Cookie curl 调用户管理接口 → 403。（已验证：子管理员 GET/POST/PUT /api/users* 全部 403，/api/auth/me 正常）

### T3-2 用户管理接口 ✅
- [x] `GET /api/users`：列表（id、用户名、角色、状态、mustChangePassword、创建时间，**不含 passwordHash**），F-10
- [x] `POST /api/users`：新增子管理员（用户名唯一性校验 10006、初始密码强度校验 10004、mustChangePassword=true、role=SUB_ADMIN、status=ACTIVE），F-11
- [x] `PUT /api/users/:id/password`：重置密码，F-12（强度校验、mustChangePassword=true、清零失败计数/锁定、删除该用户所有 Session）
- [x] `PUT /api/users/:id/status`：禁用/启用；**禁用时删除该用户所有 Session**（立即踢下线，F-13），其文件保留；超管账号不允许被禁用/重置（10007「超级管理员账号不允许此操作」防自锁）；用户不存在 404；status 非法 400
- [x] 不提供删除账号接口（D13，用禁用代替）
- [x] audit 埋点：user_create / user_reset_password / user_disable / user_enable

**验收**：新增→重置密码→用新密码登录→禁用→该账号已登录的会话立即 401→再登录被拒→启用后恢复。（全部 curl 验证通过）

### T3-3 前端用户管理页 ✅
- [x] 仅超管可见的侧边菜单（已有）+ 列表页（用户名/角色/状态/创建时间 + 操作列；`src/api/users.ts` + `views/UserManageView.vue`）
- [x] 新增用户对话框（用户名+初始密码）、重置密码对话框、禁用/启用确认弹窗（提示"将立即退出其登录"）；超管行操作列显示 `—`
- [x] 子管理员登录时看不到该菜单（但真正的防线在 T3-1 服务端）；直接访问 /users 被路由守卫重定向回 /

**验收**：需求文档 9-2、9-9 完整走通。（浏览器实测：用户管理列表→新增 zhangsan→重置密码→禁用确认→状态变已禁用→启用恢复→子管理员登录无菜单且 /users 被拦截）

---

## M4 分片上传 · 后端（F-30 ~ F-43，F-20 ~ F-24 服务端） ✅ 2026-12-23

> 本阶段是全项目重点。所有接口都在 AuthGuard 之后；上传任务归属 uploaderId。

### T4-1 任务登记与进度查询（F-30、F-31、F-33、F-39） ✅
- [x] `POST /api/uploads`（登记）：入参 `{ fingerprint, displayName, size, chunkSize, totalChunks }`；服务端校验 size ≤ 上限（F-22：10100「文件超过大小限制（最大 5 GB）」）、chunkSize 与 totalChunks 一致性（40001）
- [x] 幂等：同 fingerprint+size（且同 uploaderId，防跨用户复用/越权）已有 UPLOADING 任务 → 直接返回该任务（不重复建）；分片参数变化时清空旧分片复用任务
- [x] 响应：`{ taskId, uploadedChunks: number[] }` —— **断点续传的关键**：前端只补缺失分片
- [x] `GET /api/uploads/by-fingerprint/:fingerprint`：凭指纹找回任务和已传分片（F-31），查不到返回 `null`（200），只查当前用户自己的任务
- [x] 磁盘预检（T4-6）：剩余空间 < size 时拒绝登记并明确提示「磁盘空间不足：剩余 X，需要 Y」（10101）
- [x] 建 `data/uploads/<taskId>/` 分片目录

**验收**：登记两次同一文件返回同一个 taskId；人为插入部分分片记录后，登记响应里能看出缺哪些。（已验证：两次登记同 taskId；传 1 片后再登记 uploadedChunks=[0]；by-fingerprint 返回进度；超限 10100；不一致 40001；非法 fingerprint 400）

### T4-2 分片上传接口（F-32、F-42 P1） ✅
- [x] `PUT /api/uploads/:taskId/chunks/:index`：**二进制 body**，流式写入 `data/uploads/<taskId>/<index>.part`（先写 `.tmp` 校验通过后 rename），不整体进内存（PUT+octet-stream 不经 body-parser，直接 pipeline 读 req 流）
- [x] 分片校验（F-42）：请求头 `X-Chunk-Md5`，服务端流式 MD5 比对，不符 10103「分片校验失败，请重传该分片」并删临时文件
- [x] 成功后 upsert UploadChunk 行（重复传同一 index 覆盖不报错）；每次成功动作刷新任务 `updatedAt`
- [x] 单分片大小严格校验：期望大小按 index 计算（最后一片 = size - chunkSize*(totalChunks-1)），Content-Length/实际字节不符即 10103（防写爆磁盘）
- [x] 二进制 body 处理：PUT + application/octet-stream 不经过 Express JSON body parser，直接流式读 req；无需额外 rawBody 配置

**验收**：传 3 个分片后 `data/uploads/<taskId>/` 有 3 个文件、DB 有 3 行；篡改 MD5 会被拒；重复传同一 index 覆盖不报错。（已验证：0/1/2/3.part 落盘、upload_chunks 行正确、篡改 MD5 10103 且文件不残留、重复传 0 号成功、越界 40001、任务不存在 10102、非属主 403）

### T4-3 合并与校验（F-38、F-23） ✅
- [x] `POST /api/uploads/:taskId/complete`：校验分片齐全（缺片返回 10104 及缺哪些 index）→ 按 index 顺序**流式追加**合并（createReadStream + write/drain 背压，5GB 不占满内存）
- [x] 合并后校验：实际大小 == 登记 size，不一致 → 删成品、任务置 FAILED（新增枚举值，迁移 `add_failed_upload_status`）、清分片目录与分片行、返回 10104 → 不留坏文件/半成品（4.2）
- [x] 通过 → 落盘 `data/files/<uuid>`（storedName，无扩展名含义）、写 File 行（ext/category/mimeType 由 file-type 工具识别；displayName 重名自动 `(1)` 递增，F-23）、任务置 COMPLETED + completedFileId、删除分片目录，全部在事务里
- [x] 合并过程互斥（内存 Set，同一任务并发合并第二次返回 40900）
- [x] displayName 去重逻辑独立函数 `common/utils/display-name.ts`（splitFileName/nextDisplayName）+ 单元测试 `display-name.spec.ts`（Jest + ts-jest 已配置，13 个用例全过）
- [x] 1GB 实测：`big1gb.bin` 205 片（5MB）3 并发上传 72s → 合并 36s → 落盘 md5 与源文件一致；**服务进程内存合并前 84.1MB → 合并峰值 84.3MB**（流式，无膨胀）；分片目录已清空；DB File 行正确

**验收**：传完一个 1GB 文件 → 列表接口能查到（M6 才有列表接口，M4 用 DB 查询验证：files 表有 big1gb.bin）、磁盘文件大小与原文件一致（md5 一致）、分片目录已清空、内存占用平稳（任务管理器观察）。（另验证：缺片 10104、重复合并 40900、同名 test(1).bin 自动重命名）

### T4-4 取消上传（F-34） ✅
- [x] `DELETE /api/uploads/:taskId`：仅任务属主可取消（非属主 403）；删除分片目录 + UploadChunk 行，任务置 CANCELED（F-38 规则：不留半成品）；重复取消幂等
- [x] 已 COMPLETED / EXPIRED / FAILED 的任务不允许取消（40900）

**验收**：传一半取消 → 分片目录被删、DB 无残留 UPLOADING 任务、文件列表无此文件。（已验证）

### T4-5 定时清理任务（F-40、4.2 可靠性） ✅
- [x] `@nestjs/schedule` 每小时执行（`MaintenanceService.runHourlyMaintenance`）：
  - 过期上传任务：UPLOADING 且 `updatedAt` 超过 UPLOAD_EXPIRE_HOURS（24h 可配置）→ 删分片目录、清分片行、置 EXPIRED（F-40）
  - 孤儿分片目录：`data/uploads/` 下存在但 DB 无对应任务的目录（服务崩溃残留）→ 删除
  - 过期 Session 行 → 删除
- [x] 清理动作写日志（log + audit：清理了哪些任务 id、数量、释放字节数 freedBytes）

**验收**：手工把某任务 updatedAt 改到 25h 前 → 下一轮清理后该任务 EXPIRED、分片被删。（已验证：SQL 改 updatedAt 25h 前 + 直接调用 MaintenanceService：任务 EXPIRED、目录/分片/过期会话清理、孤儿目录清理、日志含释放 75 B / 500 B）

### T4-6 磁盘空间检查（3.4.4） ✅
- [x] 工具函数 `common/utils/disk.ts`：`fs/promises.statfs` 查目录所在盘剩余空间（目录不存在回退父目录），`formatBytes` 人性化显示
- [x] 登记时：剩余 < 文件大小 → 10101 拒绝并提示；合并前再查一次（剩余 < size 兜底）；`/api/health` 的 diskFree 已改为真实字节数（T0-2 占位补齐）

**验收**：造一个比剩余空间大的假上传 → 登记被拒且提示明确。（已验证：env 覆盖 MAX_FILE_SIZE 起 3001 实例，登记 100TB 文件 → 10101「磁盘空间不足：剩余 51.5 GB，需要 90.9 TB」）

---

## M5 分片上传 · 前端（F-20 ~ F-24、F-30 ~ F-41 体验层） ✅ 2026-12-23

### T5-1 文件指纹计算（F-30） ✅
- [x] 安装 `hash-wasm`（4.13），**Web Worker**（`src/workers/hash.worker.ts`，Vite 打包为独立 chunk）里分块读取 File（每次 4MB slice）增量计算整文件 MD5，不一次性进内存，页面不卡（`src/utils/file-hash.ts` 封装 Worker 调用，支持进度回调与 AbortSignal 中止）
- [x] 指纹 = 整文件 MD5（非抽样）；同一次遍历按分片边界同时算出每个分片的 MD5（chunkHashes，供 F-42 `X-Chunk-Md5`）
- [x] 校验进度上报：Worker 每 ~100ms postMessage(processed/total)，面板显示"校验中/已校验 xx%"

**验收**：对同一个 1GB 文件两次计算结果一致且与工具比对相同；计算期间页面拖动、点击不卡顿。（已验证：30MB/60MB 确定性测试文件的 Worker 指纹与 Node 计算 md5 完全一致；刷新页面后同一 60MB 文件重新计算指纹仍匹配到服务端同一任务（两次结果一致）；哈希在 Worker 中执行不阻塞主线程。1GB 整文件浏览器哈希未单独跑（本机 4GB 内存 + IAB 曾崩溃），1GB 数据完整性已在 M4 服务端分片 MD5+合并校验中验证）

### T5-2 上传管理器（Pinia store，F-32、F-34、F-35、F-37） ✅
- [x] 每个文件一个状态机（`src/stores/upload.ts`）：queued 排队中 → hashing 校验中 → uploading 上传中 →（可暂停 paused / 失败 failed）→ merging 合并中 → completed 完成；queued/hashing/uploading/paused/failed 均可取消
- [x] 任务队列：多文件依次调度（同一时刻一个文件占用上传通道）；单文件内分片全局并发 3（`UPLOAD_CONCURRENCY` 配置常量）；单分片失败自动重试 3 次指数退避（1s/2s/4s；网络错误/超时/5xx/10103 分片校验失败才重试），仍失败 → 文件置"失败"并显示原因 + "继续"按钮
- [x] 暂停 = AbortController 中断在传请求 + 停止调度（校验中暂停则终止 Worker）；继续 = 重新 POST /api/uploads（幂等，返回已传分片）后只补缺失分片
- [x] 取消 = 停止请求 + 从面板移除 + 调 `DELETE /api/uploads/:taskId` 删除服务端分片
- [x] 全局 `online` 事件 + 30s 探测（/api/health）→ 网络恢复后自动把可重试的"失败"文件重新入队续传
- [x] 401（登录过期）：分片请求被 401 拒绝（大 body PUT 被服务端鉴权阶段提前断开时浏览器收到连接中止而非 401 → 用静默探测 `/auth/me` 区分登录过期与网络故障）→ 暂停所有任务并触发全局跳登录页；重新登录后任务仍在面板，点"继续"可完成
- [x] 速度与剩余时间：近 3s 滑动窗口平均，显示 MB/s 与 ETA（实测显示 "29.8 MB/s · 剩余 2 秒"）

**验收**：多文件混合大小时队列顺序正确；暂停/继续不丢分片；手动断网 → 失败 → 恢复网络自动续传。（headless Edge E2E 12 项全部通过：多文件队列顺序、上传中暂停于 8% 保留 3/12 分片且进度冻结、继续复用同一任务完成、后端不可用→失败显示原因→online 自动续传、30s 探测自动续传、取消、401 暂停+跳登录+重登继续）

### T5-3 断点续传对接（F-33） ✅
- [x] 选文件 → Worker 算指纹 → POST /api/uploads 登记（幂等，返回 uploadedChunks）→ 只传缺失分片 → complete
- [x] 刷新页面后重新选择同一文件：指纹匹配到服务端 UPLOADING 任务，从断点继续（`getUploadByFingerprint` 亦已封装备用）
- [x] 服务重启场景：进度全在 MySQL（T1-2/T4-1），幂等登记保证可续传（未在本轮 E2E 单独实测重启，T9-3 可靠性核查覆盖）

**验收**：需求文档 9-12、9-13、9-15 全部通过。（已验证 9-12：刷新/重选同一 60MB 文件，刷新前已传分片 0,1,2，刷新后只请求 [3..11] 且复用同一 taskId 完成；9-13 断网恢复见 T5-2；9-15 取消见 T5-2）

### T5-4 上传面板 UI（F-20、F-21、F-24、F-36、F-37） ✅
- [x] 主页面顶部"上传"按钮（MainLayout 头部，隐藏 input multiple）+ 全页拖拽区（window dragenter/dragover/dragleave/drop，拖入显示遮罩"松开鼠标即可上传文件"，可多选、任意格式）→ `upload.addFiles`
- [x] 右侧浮层上传面板 `UploadPanel.vue`：每行文件名、进度条、`已传/总大小 · 速度 · 剩余时间`、状态标签（排队中/校验中/上传中/已暂停/失败/合并中/完成）、暂停/继续/取消/移除按钮；排队中可移除 F-37；已完成可单独移除或"清除已完成"；完成后释放 File 引用避免内存占用
- [x] 失败原因明确展示（服务端 message 原样展示，如大小超限/磁盘不足/分片校验失败/网络错误；本地文件读取失败也明确提示）
- [x] 上传期间页面不卡顿：指纹计算在 Worker、分片异步上传、面板响应式更新
- [x] `http.ts` 增加 `silent` 配置：上传请求错误由面板展示不弹全局 ElMessage，避免重试时刷屏

**验收**：需求文档 9-10（进度/速度/剩余时间/不卡顿）、9-11（暂停继续）通过。（E2E 实测进度%、速度、ETA 显示与暂停/继续）

### T5-5 与列表联动（F-54 前端部分） ✅
- [x] 合并成功事件 → `fileEvents.emit('file-uploaded', file)`（`src/utils/events.ts` 类型安全 EventBus）；文件列表页在 M6（T6-4）监听该事件刷新列表
- [x] 小文件同样走分片流程（1 个分片，totalChunks=max(1, ceil(size/chunkSize))）：实测 hello.txt（11B，1 片）上传完成入库

**验收**：传完的文件不出现在列表（合并校验前）、出现（校验后）时机正确。（事件在 complete 成功后发出；文件列表占位页尚无消费方，完整联动在 M6 T6-4 验证）

---

## M6 文件列表（F-50 ~ F-56） ✅ 2026-12-23

### T6-1 列表接口（F-50、F-52、F-53、F-55、F-56） ✅
- [x] `GET /api/files?page=1&pageSize=20&sort=createdAt&order=desc&type=all&keyword=`（`src/files/` module/controller/service + `dto/query-files.dto.ts`，AuthGuard 下登录即可访问）
  - 排序字段白名单：createdAt（默认 desc）/ displayName / size；类型筛选：all/image/video/pdf/other（映射 category：IMAGE/VIDEO/PDF/OTHER）；关键字：displayName contains（LIKE，去首尾空格，空串忽略）
  - 返回 `{ total, list: [{ id, displayName, category, size, uploaderUsername, createdAt }] }`（Prisma include uploader.username；size BigInt 经响应拦截器转 Number）
- [x] 参数校验（DTO：@IsOptional/@Type/@IsInt/@Min/@Max/@IsIn/@MaxLength）：page≥1、pageSize 1~100、sort/order/type 白名单、keyword≤100；非法 400 + 40001

**验收**：curl 各参数组合排序/筛选/搜索结果正确。（26 项断言全过：默认排序/字段、三字段 asc/desc、type 各值、keyword 单用与组合、分页 10/10/5 不重不漏、6 种非法参数 400、未登录 401）

### T6-2 列表页（F-50、F-51、F-52、F-53） ✅
- [x] Element Plus 表格（`views/FileListView.vue` + `api/files.ts`）：类型图标（category→Picture/VideoPlay/Document/Files 图标）、文件名、大小（formatBytes 人性化 MB/GB）、上传人、上传时间（formatDateTime YYYY-MM-DD HH:mm:ss）
- [x] 操作列：预览 / 下载 / 删除（预览与删除当前 ElMessage 占位提示"M7/M8 实现"，M7/M8 接入）
- [x] 点列头排序（`sortable="custom"` + `@sort-change` → 接口 sort/order；文件名/大小/上传时间三列；取消排序回默认 createdAt desc）、底部分页 el-pagination（total/sizes/prev/pager/next/jumper，pageSize 10/20/50/100）
- [x] 下载按钮直接 `<a :href="/api/files/:id/download">`（Cookie 自动带上；接口在 T7-1 实现）
- [x] 顺手修复：上传面板显示时主内容区右移让位（MainLayout `.main-with-upload-panel` padding-right 400px），避免浮层面板遮挡表格操作列

**验收**：上传几个不同类型文件后列表展示、排序、翻页正常。（headless Edge E2E：25 条种子数据 20 行/页、第 2 页 5 行、三列排序升/降/复位、下载链接 href 正确）

### T6-3 类型筛选与搜索（F-55、F-56 **P1**） ✅
- [x] 顶部筛选 el-radio-group：全部/图片/视频/PDF/其他（切换重置 page=1 并重新查询）
- [x] 搜索框：@input 防抖 300ms + Enter 立即触发 + clearable 清空即搜；与筛选/排序/分页状态叠加（变化重置 page=1）

**验收**：筛选+搜索+排序组合使用结果正确。（E2E：图片 2/PDF 3/视频 2/其他 18/全部 25；搜索 report→3 且与 PDF 叠加仍 3；防抖输入 sample-1 → 7 条）

### T6-4 自动刷新（F-54） ✅
- [x] 上传合并成功事件 → `fileEvents.on('file-uploaded', ...)` 立即 `fetchFiles({silent:true})` 刷新列表（onBeforeUnmount 取消订阅）
- [x] 轻量轮询 30s（`setInterval`），仅当 `document.visibilityState === 'visible'` 时请求；`visibilitychange` 监听：隐藏时停表、恢复可见时立即刷新并重启轮询；组件卸载清理

**验收**：自己传完立刻出现；另一个浏览器传的 30s 内出现。（E2E：拖入上传完成后列表首行立即出现 fresh-upload.txt；绕过前端直接插入 DB 的一行在 ~24-29s 后自动出现）

---

## M7 在线预览与下载（F-60 ~ F-65、F-70 ~ F-71） ✅ 2026-12-23

### T7-1 下载接口（F-70、F-71） ✅
- [x] `GET /api/files/:id/download`（`src/files/files.controller.ts` + `files.service.ts`）：`Content-Disposition: attachment; filename*=UTF-8''<encodeURIComponent原名>; filename="<ASCII兜底>"`（中文名编码正确，F-70 保持原名；实测 `filename*=UTF-8''%E4%B8%AD%E6%96%87%E6%8A%A5%E5%91%8A.pdf`）
- [x] **Range 支持**：`src/common/utils/range.ts` 的 `parseRange(header, size)` 解析 `bytes=start-end` / `bytes=start-` / `bytes=-suffix`（单区间；多区间/非法语法 → null 回退 200 全量；越界 → 416 + `Content-Range: bytes */size`）；命中返回 206 + `Content-Range: bytes start-end/size` + Content-Length + `Accept-Ranges: bytes`；`createReadStream(path, {start,end})` 流式 pipe（res close 时 destroy 流）
- [x] 必须登录（AuthGuard，未登录 401）；按 id 查库取 storedName 拼 `data/files/<storedName>`（随机名，无路径穿越）；文件不存在 404
- [x] Range 解析器独立函数 + Jest 单元测试（`range.spec.ts` 11 个用例：三种区间/截断/单字节/越界 416/null 语法/多区间/大小写）

**验收**：curl 带 Range 请求返回 206 和正确字节段；浏览器下载大文件中断后能续传；中文名文件下载后名字正确。（已验证：29 项 API 断言 + E2E：200 全量内容一致、bytes=0-9/100-/-50/超界截断/非法 Range 200/多区间 200/越界 416、下载事件中文文件名 `中文报告.pdf`、大小一致 33138B）

### T7-2 预览流接口（F-60、F-64、4.3） ✅
- [x] `GET /api/files/:id/preview`：仅 **category ∈ {PDF, IMAGE, VIDEO}** 允许 inline 返回，其余类型 400 + 40001「该格式暂不支持在线预览」（4.3：非白名单一律当附件）
- [x] 响应头：`Content-Type: file.mimeType`（mp4/m4v → video/mp4）、`Content-Disposition: inline`、`X-Content-Type-Options: nosniff`、`Accept-Ranges: bytes` + Range 支持（与下载共用 streamFile 方法，视频拖进度条 206 实测）
- [x] 同样走 AuthGuard——未登录 preview/download → 401（实测）

**验收**：未登录直接访问 preview/download → 401；非白名单类型调 preview 得到 400；视频播放中拖动进度条实际生效（抓包可见 206 请求）。（已验证：headless Edge 中真实 mp4 拖动进度条 → 请求收到 206，`currentTime` 定位生效）

### T7-3 PDF 预览（F-61） ✅
- [x] 安装 `pdfjs-dist`（6.5.438），Vite worker：`import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'` + `GlobalWorkerOptions.workerSrc = workerUrl`；预览为全屏 el-dialog（`FilePreviewDialog.vue`）；`PdfPreview.vue` 用带 Cookie 的 axios 取 `arraybuffer` → `getDocument({ data })` → `page.render({ canvas, canvasContext, viewport, transform dpr })` 渲染当前页到 canvas；翻页前 cancel 上次 renderTask 防并发渲染
- [x] 工具栏：上一页/下一页、跳页输入（Enter 跳转并校验范围）、缩放（－/＋/适应宽度）、全屏按钮（`requestFullscreen`）；窗口 header 内放"下载"按钮（F-60）+ 关闭

**验收**：大 PDF（100 页+）翻页流畅，缩放、跳页、全屏可用。（120 页 PDF 实测：首页渲染、下一页 page 2、上一页、跳页 50 Enter、缩放 225%→269%→适应宽度 225%、全屏生效、关闭）

### T7-4 图片预览（F-62） ✅
- [x] 支持格式：jpg/jpeg/png/gif/webp/bmp（后端 file-type 映射 IMAGE 分类即全覆盖，preview 按 IMAGE 放行）
- [x] `FilePreviewDialog.vue` 内置图片查看器：缩放（放大/缩小 1.25 倍）、旋转 90°、适应窗口（按容器与 naturalSize 计算，兼容旋转后宽高）、多图切换（上一张/下一张/计数，取当前列表页 imageFiles 全部图片，从点击的那张开始）；显示缩放百分比

**验收**：6 种格式都能打开，缩放旋转正常。（E2E：PNG 加载 naturalWidth>0、放大 100%→125%、旋转 transform 含 rotate(90deg)、适应窗口、多图 2/2→1/2 地址切换；6 种格式均走同一 IMAGE 预览逻辑）

### T7-5 视频预览（F-63） ✅
- [x] 原生 `<video controls>`：播放/暂停/进度条/音量/全屏原生能力，靠 T7-2 Range 支持让拖动生效
- [x] `.mov/.mkv/.avi` 等（3.3.1 ⚠️）：照常尝试 inline 播放（均归 VIDEO 分类可预览）；监听 video error 事件 → 显示「当前浏览器不支持该编码，请下载后播放」+ 下载按钮
- [x] mp4 部分编码（如 hevc）浏览器不支持时同样走 error 提示

**验收**：mp4/webm 拖动进度条秒响应；放入一个 avi → 出现下载提示而不是黑屏。（真实 mp4 实测：元数据加载（520s/960px）、seek → 206 Range 请求、播放 currentTime 前进；伪造 mp4 → 立即显示下载提示兜底）

### T7-6 不支持预览的格式（F-65） ✅
- [x] FileListView 点预览时判断 category：非 IMAGE/VIDEO/PDF → `ElMessageBox.confirm('该格式暂不支持在线预览', '提示', { confirmButtonText: '下载', cancelButtonText: '关闭' })`；点下载触发浏览器附件下载
- [x] 判断读列表返回的 category，不发无效 preview 请求（E2E 抓包确认 0 次 preview 请求）

**验收**：docx 点击预览出现提示与下载按钮。（E2E：资料.docx 弹提示、点下载下载文件名正确内容一致）

---

## M8 删除（F-80 ~ F-82） ✅ 2026-12-23

### T8-1 删除接口（F-80、F-81） ✅
- [x] `DELETE /api/files/:id`（`files.controller.ts` + `files.service.ts`）：按 D16——任意登录用户可删除任意文件（子管理员删 admin 上传的文件实测通过）；删除 = 删 DB 行（`prisma.file.delete`，UploadTask.completedFileId 外键 ON DELETE SET NULL 自动置空）+ 删 `data/files/<storedName>` 磁盘文件（不可恢复，D11 无回收站）；操作写日志（audit `file_delete`：operatorId/operatorUsername/fileId/displayName/uploaderId）
- [x] 边界：文件不存在 → 404「文件不存在」（重复删除同）；DB 删成功、盘删失败 → `logging.error` 告警（含 fileId/storedName/path，便于人工清理孤儿），接口仍成功；盘文件本就不存在（ENOENT）视为成功
- [x] `POST /api/files/batch-delete`，body `{ ids: number[] }`（DTO：@IsArray @ArrayNotEmpty @ArrayMaxSize(1000) @IsInt each @Min each；F-82 P1）→ 逐个处理，不因个别失败中断，返回 `{ success: number[]; failed: { id, message }[] }`（不存在 id → failed『文件不存在』）

**验收**：删除后列表消失、磁盘文件已删；批量删除部分失败时返回明细。（API 21 项断言全过：单删 code0/DB/磁盘/列表/后续 download+preview 404、重复删 404、子管理员删他人文件、批量 success/failed 明细、5 种校验 400、未登录 401、audit 4 条含 sub1）

### T8-2 前端删除交互（F-80、F-82） ✅
- [x] `api/files.ts`：`deleteFile(id)`、`batchDeleteFiles(ids)`（批量返回 {success, failed}）
- [x] 列表页行删除按钮 → `ElMessageBox.confirm('确定要删除「文件名」吗？删除后不可恢复！', '删除文件', { type:'warning', confirmButtonText:'删除', cancelButtonText:'取消' })` → 调接口 → `ElMessage.success('已删除')` → 刷新列表（当前页删空且还有数据时自动回退一页）
- [x] 表格多选列（`<el-table-column type="selection" width="48">` + `@selection-change`）+ 工具栏「批量删除（N）」按钮（未选择时禁用）→ 确认弹窗『确定要删除选中的 N 个文件吗？删除后不可恢复！』→ 调批量接口 → 成功提示 `已删除 N 个文件`，失败明细 `M 个文件删除失败（#id：原因；…）` → 清空选择 + 刷新列表

**验收**：需求文档 9-7 通过；批量勾选删除正常。（E2E 14 项全过：按钮初始禁用、单删取消保留/确认删除 DB+磁盘+列表消失、多选 2 个显示「批量删除（2）」、批量确认文案、批量删后 DB/磁盘清理、删空显示空态）

---

## M9 非功能加固与自动化测试（第 4 章）

### T9-1 安全复查（4.3 逐条过）
- [x] 引入 `helmet`（安全响应头）；CORS 仅允许本机来源（部署阶段再收紧 HTTPS）
- [x] Cookie 参数复查：HttpOnly + SameSite=Lax + Max-Age 与会话一致；`Secure` 留配置
- [x] 全部接口输入校验复查（类型/长度/大小），无裸 `@Body()` 直用
- [x] Prisma 全部查询都是参数化的（框架自带，确认没有手拼 SQL）
- [x] 越权自查清单：子管理员调用户管理接口、未登录调文件接口、非属主取消他人上传任务——全部被拒
- [x] 上传的文件不可能被当作脚本执行：inline 白名单 + nosniff（T7-2 已做，此处复查）

**验收**：安全自查清单逐项通过并记录在提交说明里。

### T9-2 性能核查与索引（4.1，D18）
- [x] 写种子脚本：向 files 表插入 **10 万条**记录（含不同 category/时间分布/上传人）
- [x] 实测：列表翻页、排序、筛选、搜索响应 ≤ 1s（本机）；不足则补索引或改查询
- [x] 实测：登录/列表/用户管理接口响应 ≤ 500ms；预览首屏（PDF/图片 ≤ 3s、视频起播 ≤ 5s）
- [x] 并发冒烟：模拟 10 个并发上传分片 + 10 个并发下载（同时进行），观察互不影响、无内存泄漏（任务管理器/`process.memoryUsage()`）

**验收**：性能数据记录在案（写入 README 的"性能实测"小节或单独 notes）。

### T9-3 可靠性核查（4.2）
- [x] 上传中途 `Ctrl+C` 杀掉服务 → 重启 → 重新选择文件能续传（F-33/F-39）
- [x] 下载中途杀服务重启 → 客户端续传可用（Range 已实现）
- [x] 所有失败路径都有明确错误提示（抽查：锁定、超限、磁盘不足、分片校验失败、401、403、404）
- [x] 日志轮转生效、不会无限增长（T0-4 验证）

**验收**：需求文档 9-11 ~ 9-15 的异常场景全部通过。

### T9-4 自动化测试（4.4）
- [x] 后端 Jest 单元测试：Range 解析器、displayName 去重、category 映射、锁定服务逻辑
- [x] 后端 Supertest e2e（连测试库，`prisma migrate deploy`）覆盖核心流程：
  1. 登录 → 锁定 → 改密 → 退出
  2. 用户管理：超管增禁子管理员、子管理员越权 403
  3. 分片上传：登记 → 传 3 片（含 1 次坏分片重传）→ 合并 → 大小校验 → 出现在列表
  4. 续传：传 2 片 → 重新登记 → 返回已传分片 → 补传 → 合并
  5. 下载：200 全量 + 206 Range；删除后 404
  6. 预览权限：未登录 401、非白名单 400
- [x] 前端不强制自动化（4.4 核心流程指后端可覆盖的流程），但 `npm run build` 必须无错误通过

**验收**：`npm test`（server）全绿；`npm run build`（web）通过。

> **M9 实测记录（2026-12-23）**：T9-1 安全自查 31 项全过（helmet 头/CSP、`/api/docs` 200、CORS 白名单、Cookie 属性、越权 401/403/400、输入校验、nosniff）；T9-2 性能见 `arkiv/docs/性能实测.md`（10 万行种子、列表/排序/筛选/搜索/登录/首屏/并发冒烟全部达标）；T9-3 可靠性 18 项全过（上传/下载中途杀服务重启续传、锁定/超限/磁盘不足/坏分片/401/403/404、日志按天 JSON）；T9-4 `npm test` = 构建 → Jest 39 项单测 → `test/e2e.cjs` 21 步 e2e 全过（自动建 `file_system_test` 库并迁移），web `npm run build`、server/web lint 通过。

---

## M10 启动脚本、文档与验收走查（5.2、5.4、第 9 章）

### T10-1 一键启动（5.2）
- [x] `scripts/start.bat`（双击启动，`chcp 65001` 防中文乱码）：
  1. 检查 node/npm 可用
  2. `server/`、`web/` 无 node_modules 时自动 `npm install`（首次较慢，之后秒过）
  3. `prisma migrate deploy`（建表/升级，不丢数据）
  4. 确保 `data/files`、`data/uploads` 目录存在
  5. `web/` 无 dist 时先 build（首次；之后跳过）
  6. 启动 NestJS（生产模式，**单端口**同时服务 API 和前端静态文件——`ServeStaticModule` 指向 `web/dist`）
  7. 窗口打印访问地址和初始管理员密码（仅首次）
- [x] `scripts/dev.bat`：开发模式（server `start:dev` + web `dev` 双进程，Vite 代理已配好 T0-5）
- [x] 关闭窗口即停止服务（bat 直接前台运行 node）

**验收**：需求文档 9-1；模拟全新环境（删 node_modules 和 dist）双击 start.bat 一路自动完成。

### T10-2 文档（4.2、5.4）
- [x] `README.md`：项目简介、启动步骤、常用配置项说明（对照 T0-3 的 .env）、常见问题
- [x] 备份与恢复说明：`mysqldump -uroot -p file_system > backup.sql`（注明本机 MySQL bin 路径，如 `C:\Program Files\MySQL\MySQL Server 8.0\bin`）+ 拷贝 `data/` 文件夹；恢复 = 反向导入 + 放回 data；强调 **data 与数据库必须一起备份**（5.4）
- [x] 迁移服务器概要（指向需求文档第 6 章，部署方案到时再出）
- [x] 接口文档入口（/api/docs）写进 README

**验收**：照 README 从零操作能跑起来；备份恢复按文档演练一次成功。

### T10-3 验收走查（第 9 章 15 条）
- [x] 基本功能 1~9 逐条过（启动、账号、上传任意格式、列表排序、三类预览、下载一致、删除确认、未登录拦截、禁用账号）
- [x] 大文件 10~15 逐条过（1GB+ 进度/不卡顿、暂停继续、刷新续传、断网续传、完整性比对、取消无残留）
- [x] 下载文件与原文件比对（哈希一致）
- [x] 全部通过后把结果记录在本文档下方或单独验收记录

### T10-4 秒传（F-43 **P2**，可选）
- [ ] 登记时若服务端已有 **COMPLETED 且 fingerprint 相同** 的文件 → 不传分片，直接创建 File 记录返回完成
- [ ] 注意：指纹是整文件 MD5（T5-1 已保证），秒传可信

**验收**：第二次上传同一文件瞬间完成且列表出现。

---

## 需求 → 任务映射（自查用）

| 需求 | 任务 | 需求 | 任务 |
| --- | --- | --- | --- |
| F-01 登录 | T2-2/2-4/2-7 | F-31 上传前检查 | T4-1/T5-3 |
| F-02 退出 | T2-3/2-7 | F-32 分片上传 | T4-2/T5-2 |
| F-03 超管初始化 | T2-6/10-1 | F-33 断点续传 | T4-1/T5-3/T9-3 |
| F-04 状态保持 | T2-1/2-4 | F-34 暂停/继续/取消 | T4-4/T5-2 |
| F-05 修改密码 | T2-5/2-7 | F-35 自动重试 | T5-2 |
| F-06 失败锁定 | T2-2 | F-36 进度显示 | T5-4 |
| F-10~13 用户管理 | T3-2/3-3 | F-37 多文件排队 | T5-2/5-4 |
| F-20 任意格式 | T4-1（无白名单限制）/5-4 | F-38 合并校验 | T4-3 |
| F-21 选择/拖拽/多选 | T5-4 | F-39 进度保存 | T1-2/T4-1 |
| F-22 大小限制 | T4-1/T4-6 | F-40 过期清理 | T4-5 |
| F-23 同名重命名 | T4-3 | F-41 不影响其他操作 | T5-1/5-4/T9-2 |
| F-24 结果提示 | T5-4/5-5 | F-42 分片校验 P1 | T4-2 |
| F-43 秒传 P2 | T10-4 | F-50~54 列表 | T6-1/6-2/6-4 |
| F-55/56 筛选搜索 P1 | T6-3 | F-60 预览入口 | T7-2~7-6 |
| F-61 PDF | T7-3 | F-62 图片 | T7-4 |
| F-63 视频 | T7-2/7-5 | F-64 访问控制 | T2-4/T7-1/7-2 |
| F-65 不支持格式 | T7-6 | F-70/71 下载 | T7-1 |
| F-80~82 删除 | T8-1/8-2 | 4.x 非功能 | T9-1~9-4 |
| 5.2 启动 | T10-1 | 9 验收 | T10-3 |

## 关键踩坑提示（实现时对照）

1. **BigInt 序列化**：Prisma `BigInt` 直接 JSON.stringify 会抛错，必须在拦截器统一转 Number（T1-2）。
2. **bcrypt 原生模块**：Windows 下 `bcrypt` 需要编译工具链，用 `bcryptjs`（同算法）省事（T2-1）。
3. **二进制分片 body**：Nest/Express 默认 JSON body 解析会干扰 `PUT` 二进制流，需对该路由启用 rawBody 或按路由关闭 body parser（T4-2）。
4. **内存**：合并与下载一律流式（pipe），任何"先读进内存再处理"在大文件下都会爆（T4-3、T7-1）。
5. **视频拖动进度条**：靠 206 Range 响应，不是前端 video 标签的配置（T7-1/7-2 是 F-63 的前提）。
6. **Cookie 跨域**：开发期用 Vite 代理同源化，避免 SameSite/credentials 折腾（T0-5）。
7. **pdfjs worker**：Vite 下需显式配置 worker 路径，否则报错（T7-3）。
8. **进度找回的交互**：浏览器刷新后 File 引用丢失，"重新选择同一文件 → 指纹续传"是预期行为，与需求 3.4.2 文字一致（T5-3）。
9. **`data/` 与 `.env` 永远不进 git**；`data` 丢失文件不可恢复，备份必须连库一起（T0-1、T10-2）。
