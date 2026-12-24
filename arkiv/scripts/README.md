# scripts —— 启动脚本

- `start.bat`：一键启动（双击运行）。调用 `launcher.cjs start`：检查 Node/npm 与 `server/.env` → 按需 `npm install` + Prisma Client → `prisma migrate deploy` → 建 `data/files`、`data/uploads` → 按需构建 `web/dist`、`server/dist` → 前台运行 `node dist/main.js`（单端口同时提供 API 与前端页面，关闭窗口即停止）。
- `dev.bat`：开发模式。调用 `launcher.cjs dev`：按需安装/迁移后通过根目录 `concurrently` 同时启动后端 `start:dev`（热重载）与前端 Vite dev（代理 `/api` 到 3000）。
- `launcher.cjs`：启动逻辑（Node 实现，中文提示由 Node 输出，避免 cmd.exe 批处理 UTF-8 解析问题）。

首次运行前需准备 `server/.env`（脚本会从 `server/.env.example` 复制一份，需改好 MySQL 密码）和已创建的 MySQL 数据库；详细步骤见上级目录 `README.md`。
