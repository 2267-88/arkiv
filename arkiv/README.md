# arkiv —— 文件管理系统代码目录

需求与任务拆解见仓库根目录：《文件管理系统-需求文档.md》《文件管理系统-开发TODO.md》。

## 目录结构

```
arkiv/
├─ server/     # NestJS + TypeScript + Prisma 后端（待初始化，TODO T0-2）
├─ web/        # Vue 3 + Vite + Element Plus + Pinia 前端（待初始化，TODO T0-5）
├─ scripts/    # 启动脚本（一键启动 start.bat 等，TODO T10-1）
├─ docs/       # 开发期文档与记录（性能实测、验收走查记录等）
└─ data/       # 运行时数据（已 gitignore，不进版本库）
   ├─ files/   # 上传完成的文件（磁盘随机名，原始文件名在数据库）
   └─ uploads/ # 未完成上传的分片（合并后自动清空）
```

## 状态

- 2026-12-23：目录骨架已创建（TODO T0-1 完成），代码初始化尚未开始。
- 下一步：按 TODO 顺序执行 T0-2（后端骨架）→ T0-3（配置文件）→ T0-5（前端骨架）。

## 约定

- `data/` 与 `.env` 永不提交；`data/` 丢失后文件无法恢复，备份必须连同 MySQL 一起（见 TODO T10-2）。
- 根 `package.json` 只放编排脚本（`install:all` / `dev` / `build` / `start`），业务依赖分别装在 `server/`、`web/`。
- 开发期用 `npm --prefix server run start:dev`（后端热重载）+ `npm --prefix web run dev`（前端 Vite），前后端通过 Vite 代理同源。
