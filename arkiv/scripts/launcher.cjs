#!/usr/bin/env node
/**
 * arkiv 启动器（由 scripts/start.bat / scripts/dev.bat 调用）。
 * 所有中文提示都由 Node 输出（避免 cmd.exe 批处理 chcp 65001 的 UTF-8 解析问题）。
 *   node scripts/launcher.cjs start  # 生产模式：按需安装/迁移/构建 → 单端口启动（关闭窗口即停止）
 *   node scripts/launcher.cjs dev    # 开发模式：按需安装/迁移 → concurrently 同时跑后端与 Vite
 */
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const serverDir = path.join(root, 'server');
const webDir = path.join(root, 'web');
const mode = process.argv[2] === 'dev' ? 'dev' : 'start';
const isWin = process.platform === 'win32';

process.title = 'arkiv 文件管理系统';

function log(line = '') {
  console.log(line);
}
function pause() {
  if (!process.stdin.isTTY) return;
  log('\n按回车键关闭窗口...');
  try {
    const buf = Buffer.alloc(1);
    fs.readSync(0, buf, 0, 1, null);
  } catch {
    /* 忽略非交互 stdin */
  }
}
function die(message) {
  console.error('\n[错误] ' + message);
  pause();
  process.exit(1);
}
/** 运行命令（继承当前窗口输入输出）；失败返回 false */
function run(command, cwd) {
  const result = spawnSync(command, {
    cwd,
    stdio: 'inherit',
    shell: true,
  });
  return result.status === 0;
}

function main() {
  const [major] = process.versions.node.split('.').map(Number);
  if (major < 22) {
    die(`当前 Node.js 版本为 v${process.versions.node}，需要 Node.js 22 或更高版本。`);
  }

  // Windows 控制台：禁用 QuickEdit 选择模式。
  // 默认配置下，在窗口里单击/拖动鼠标会进入"选择"状态，此时任何控制台输出都会阻塞 → 服务整个卡死（浏览器一直转圈）。
  // 禁用后点击窗口不会再冻结服务（右键粘贴等操作不受影响）。
  if (isWin) {
    try {
      spawnSync(
        'powershell',
        [
          '-NoProfile',
          '-NonInteractive',
          '-Command',
          [
            '$sig="[DllImport(`"kernel32.dll`")] public static extern IntPtr GetStdHandle(int n); [DllImport(`"kernel32.dll`")] public static extern bool GetConsoleMode(IntPtr h, out uint m); [DllImport(`"kernel32.dll`")] public static extern bool SetConsoleMode(IntPtr h, uint m);"',
            '$t=Add-Type -MemberDefinition $sig -Name Con -Namespace Win32Con -PassThru',
            '$h=$t::GetStdHandle(-10); $m=0; [void]$t::GetConsoleMode($h,[ref]$m)',
            '[void]$t::SetConsoleMode($h,(($m -band -bnot 64) -bor 128))',
          ].join('; '),
        ],
        { stdio: 'ignore', windowsHide: true },
      );
    } catch {
      // 禁用失败不影响启动
    }
  }

  // 1) 检查 server/.env
  const envPath = path.join(serverDir, '.env');
  const envExamplePath = path.join(serverDir, '.env.example');
  if (!fs.existsSync(envPath)) {
    if (fs.existsSync(envExamplePath)) {
      fs.copyFileSync(envExamplePath, envPath);
      die(
        '未找到 server\\.env，已从 server\\.env.example 复制生成。\n' +
          '      请先打开 server\\.env，把 DATABASE_URL 里的 MySQL 密码改为你的密码，然后重新双击启动脚本。',
      );
    }
    die('未找到 server\\.env，请参考 server\\.env.example 创建。');
  }

  log('============================================================');
  if (mode === 'dev') {
    log('  arkiv 文件管理系统 - 开发模式');
    log('  后端 http://localhost:3000（热重载）  前端 http://localhost:5173');
  } else {
    log('  arkiv 文件管理系统 - 一键启动');
  }
  log('============================================================');
  log(`Node.js v${process.versions.node}`);

  // 2) 按需安装依赖
  log('[1/5] 检查依赖...');
  if (!fs.existsSync(path.join(serverDir, 'node_modules'))) {
    log('      安装后端依赖（首次较慢，请耐心等待）...');
    if (!run('npm install', serverDir)) die('后端依赖安装失败，请检查网络后重试。');
    if (!run('npx prisma generate', serverDir)) die('Prisma Client 生成失败。');
  }
  if (!fs.existsSync(path.join(webDir, 'node_modules'))) {
    log('      安装前端依赖（首次较慢，请耐心等待）...');
    if (!run('npm install', webDir)) die('前端依赖安装失败，请检查网络后重试。');
  }
  if (mode === 'dev') {
    const concurrentlyBin = path.join(root, 'node_modules', '.bin', isWin ? 'concurrently.cmd' : 'concurrently');
    if (!fs.existsSync(concurrentlyBin)) {
      log('      安装根目录编排依赖...');
      if (!run('npm install', root)) die('根目录依赖安装失败，请检查网络后重试。');
    }
  }

  // 3) 同步数据库表结构
  log('[2/5] 同步数据库表结构...');
  if (!run('npx prisma migrate deploy', serverDir)) {
    die(
      '数据库迁移失败：请确认 MySQL 服务已启动、已创建数据库（默认 file_system），\n' +
        '      且 server\\.env 中 DATABASE_URL 的账号密码/库名正确。',
    );
  }
  fs.mkdirSync(path.join(root, 'data', 'files'), { recursive: true });
  fs.mkdirSync(path.join(root, 'data', 'uploads'), { recursive: true });

  if (mode === 'dev') {
    log('启动前后端开发进程（按 Ctrl+C 或关闭本窗口停止）...');
    const ok = run('npm run dev', root);
    process.exit(ok ? 0 : 1);
  }

  // 4) 按需构建
  log('[3/5] 构建前端（如有需要）...');
  if (!fs.existsSync(path.join(webDir, 'dist', 'index.html'))) {
    if (!run('npm run build', webDir)) die('前端构建失败。');
  } else {
    log('      已存在 web\\dist，跳过（前端代码有改动时请删除 web\\dist 或执行 npm --prefix web run build）');
  }
  log('[4/5] 构建后端（如有需要）...');
  if (!fs.existsSync(path.join(serverDir, 'dist', 'main.js'))) {
    if (!run('npm run build', serverDir)) die('后端构建失败。');
  } else {
    log('      已存在 server\\dist，跳过');
  }

  // 5) 前台启动服务
  const envText = fs.readFileSync(envPath, 'utf8');
  const portMatch = /^PORT\s*=\s*(\d+)\s*$/m.exec(envText);
  const port = portMatch ? portMatch[1] : '3000';
  log('[5/5] 启动服务...');
  log();
  log(`  访问地址：http://localhost:${port}`);
  log(`  接口文档：http://localhost:${port}/api/docs`);
  log('  首次启动会自动创建超级管理员，初始密码打印在下方日志中（仅显示一次）。');
  log('  按 Ctrl+C 或直接关闭本窗口即可停止服务。');
  log();
  const result = spawnSync(process.execPath, ['dist/main.js'], { cwd: serverDir, stdio: 'inherit' });
  process.exit(result.status === null ? 1 : result.status);
}

main();
