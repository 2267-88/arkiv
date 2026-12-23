/**
 * 后端核心流程 e2e 自动化测试（T9-4，Supertest + 真实 Nest 应用 + 独立测试库 file_system_test）。
 *
 * 运行方式：npm test（= 构建 dist → jest 单元测试 → 本脚本）；或直接 `node test/e2e.cjs`（需先 npm run build）。
 * 说明：NestJS 12 的 @nestjs/* 为纯 ESM，Jest 的 CJS 运行时无法加载；Node 22 原生支持 require(ESM)，
 *       因此 e2e 直接用 Node 跑编译后的 dist 应用 + supertest，单元测试仍由 Jest 负责。
 * 覆盖：1 登录→锁定→改密→退出；2 用户管理/越权 403；3 分片上传（含坏分片重传）→合并→列表；
 *       4 断点续传；5 下载 200/206 + 删除后 404；6 预览权限 401/400。
 */
const fs = require('node:fs');
const path = require('node:path');
const { execSync } = require('node:child_process');
const { strict: assert } = require('node:assert');
const { createHash } = require('node:crypto');

const serverDir = path.resolve(__dirname, '..');
const envPath = path.join(serverDir, '.env');
const envText = fs.existsSync(envPath) ? fs.readFileSync(envPath, 'utf8') : '';
const dbMatch = /^DATABASE_URL=(.+)$/m.exec(envText);
if (!dbMatch) {
  console.error('[e2e] server/.env 缺少 DATABASE_URL，无法准备测试库');
  process.exit(1);
}
const TEST_DB_URL = dbMatch[1].trim().replace(/\/[^/?]+(\?|$)/, '/file_system_test$1');
if (!TEST_DB_URL.includes('/file_system_test')) {
  console.error('[e2e] 无法派生测试库 URL（期望库名 file_system_test）');
  process.exit(1);
}
const TEST_DATA_DIR = path.join(serverDir, 'test', '.tmp-data');
const ADMIN_PWD = 'TestAdmin@123';

// 1) 准备独立测试库：建库 + prisma migrate deploy（绝不碰正式库 file_system）
function prepareTestDatabase() {
  const u = new URL(TEST_DB_URL.replace(/^mysql:\/\//, 'http://'));
  const mysqlCli = process.env.MYSQL_CLI || 'C:/Program Files/MySQL/MySQL Server 8.0/bin/mysql.exe';
  if (!fs.existsSync(mysqlCli)) throw new Error(`找不到 mysql 客户端（可用 MYSQL_CLI 指定）: ${mysqlCli}`);
  const dbName = u.pathname.slice(1);
  const pwd = decodeURIComponent(u.password);
  execSync(
    `"${mysqlCli}" -h ${u.hostname} -P ${u.port || 3306} -u ${decodeURIComponent(u.username)} -e "CREATE DATABASE IF NOT EXISTS \`${dbName}\` DEFAULT CHARSET utf8mb4;"`,
    { env: { ...process.env, MYSQL_PWD: pwd }, stdio: 'inherit' },
  );
  execSync('npx prisma migrate deploy', {
    cwd: serverDir,
    env: { ...process.env, DATABASE_URL: TEST_DB_URL, MYSQL_PWD: pwd },
    stdio: 'inherit',
  });
}

// 2) 必须在加载 dist 应用（ConfigModule.forRoot 在模块加载时读取环境）之前设置测试环境
process.env.DATABASE_URL = TEST_DB_URL;
process.env.DATA_DIR = TEST_DATA_DIR;
process.env.SUPER_ADMIN_USERNAME = 'admin';
process.env.SUPER_ADMIN_INITIAL_PASSWORD = ADMIN_PWD;
process.env.LOGIN_MAX_FAILS = '5';
process.env.LOCK_MINUTES = '15';
process.env.SESSION_HOURS = '24';
process.env.MIN_PASSWORD_LENGTH = '8';

function md5(data) {
  return createHash('md5').update(data).digest('hex');
}
function makeBuffer(size, seed) {
  const buf = Buffer.allocUnsafe(size);
  for (let i = 0; i < size; i++) buf[i] = (i * 31 + seed) % 251;
  return buf;
}
function binaryParser(res, callback) {
  const chunks = [];
  res.on('data', (chunk) => chunks.push(chunk));
  res.on('end', () => callback(null, Buffer.concat(chunks)));
}
function expectCode(body, code, extra) {
  assert.ok(body && body.code === code, `期望 code=${code}，实际 ${JSON.stringify(body)}${extra ? '（' + extra + '）' : ''}`);
}

let passed = 0;
let failed = 0;
async function step(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log('PASS:', name);
  } catch (error) {
    failed += 1;
    console.error('FAIL:', name);
    console.error('  ', error && error.message ? error.message : error);
  }
}

async function main() {
  prepareTestDatabase();

  const { Test } = require('@nestjs/testing');
  const { AppModule } = require('../dist/app.module.js');
  const { PrismaClient } = require('@prisma/client');
  const request = require('supertest');
  const cookieParser = require('cookie-parser');

  // 重置测试库业务数据 & 测试数据目录
  const prisma = new PrismaClient();
  await prisma.uploadChunk.deleteMany();
  await prisma.uploadTask.deleteMany();
  await prisma.file.deleteMany();
  await prisma.session.deleteMany();
  await prisma.user.deleteMany();
  fs.rmSync(TEST_DATA_DIR, { recursive: true, force: true });
  fs.mkdirSync(path.join(TEST_DATA_DIR, 'files'), { recursive: true });
  fs.mkdirSync(path.join(TEST_DATA_DIR, 'uploads'), { recursive: true });

  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication({ logger: false });
  app.use(cookieParser());
  app.setGlobalPrefix('api');
  await app.init();
  const server = app.getHttpServer();

  const admin = request.agent(server);
  const adminLogin = await admin.post('/api/auth/login').send({ username: 'admin', password: ADMIN_PWD });
  expectCode(adminLogin.body, 0, 'admin login');

  async function uploadSmall(agent, name, buffer) {
    const chunkSize = 5 * 1024 * 1024;
    const reg = await agent
      .post('/api/uploads')
      .send({ fingerprint: md5(buffer), displayName: name, size: buffer.length, chunkSize, totalChunks: 1 });
    expectCode(reg.body, 0, 'register ' + name);
    const taskId = reg.body.data.taskId;
    const put = await agent
      .put(`/api/uploads/${taskId}/chunks/0`)
      .set('Content-Type', 'application/octet-stream')
      .set('X-Chunk-Md5', md5(buffer))
      .send(buffer);
    expectCode(put.body, 0, 'chunk ' + name);
    const comp = await agent.post(`/api/uploads/${taskId}/complete`);
    expectCode(comp.body, 0, 'complete ' + name);
    return comp.body.data;
  }

  // ================= 1. 登录 → 锁定 → 改密 → 退出 =================
  console.log('\n--- 1. 登录 → 锁定 → 改密 → 退出 ---');
  const initialPwd = 'FlowPass123';
  const newPwd = 'NewFlow1234';

  await step('超管创建子管理员 flow1', async () => {
    const res = await admin.post('/api/users').send({ username: 'flow1', password: initialPwd });
    expectCode(res.body, 0);
    assert.equal(res.body.data.username, 'flow1');
  });

  let flow = request.agent(server);
  await step('连续 5 次错误密码被锁定 15 分钟，锁定期内正确密码也被拒', async () => {
    flow = request.agent(server);
    for (let i = 0; i < 4; i++) {
      const r = await flow.post('/api/auth/login').send({ username: 'flow1', password: 'WrongPass1' });
      expectCode(r.body, 10001);
    }
    const fifth = await flow.post('/api/auth/login').send({ username: 'flow1', password: 'WrongPass1' });
    expectCode(fifth.body, 10002);
    assert.ok(fifth.body.message.includes('账号被锁定'), fifth.body.message);
    const correctWhileLocked = await flow.post('/api/auth/login').send({ username: 'flow1', password: initialPwd });
    expectCode(correctWhileLocked.body, 10002);
  });

  await step('锁定到期后可登录（mustChangePassword=true）', async () => {
    await prisma.user.update({
      where: { username: 'flow1' },
      data: { lockedUntil: new Date(Date.now() - 60_000), failedAttempts: 0 },
    });
    const r = await flow.post('/api/auth/login').send({ username: 'flow1', password: initialPwd });
    expectCode(r.body, 0);
    assert.equal(r.body.data.mustChangePassword, true);
    const me = await flow.get('/api/auth/me');
    assert.equal(me.body.data.username, 'flow1');
  });

  await step('改密校验：原密码错误 10005 / 新密码过短 10004', async () => {
    const wrongOld = await flow.put('/api/auth/password').send({ oldPassword: 'WrongOld123', newPassword: newPwd });
    expectCode(wrongOld.body, 10005);
    const tooShort = await flow.put('/api/auth/password').send({ oldPassword: initialPwd, newPassword: 'short' });
    expectCode(tooShort.body, 10004);
  });

  await step('改密成功：清 mustChangePassword，新密码可登录旧密码失效', async () => {
    const ok = await flow.put('/api/auth/password').send({ oldPassword: initialPwd, newPassword: newPwd });
    expectCode(ok.body, 0);
    const me = await flow.get('/api/auth/me');
    assert.equal(me.body.data.mustChangePassword, false);
    const oldLogin = await request(server).post('/api/auth/login').send({ username: 'flow1', password: initialPwd });
    expectCode(oldLogin.body, 10001);
    const newLogin = await request(server).post('/api/auth/login').send({ username: 'flow1', password: newPwd });
    expectCode(newLogin.body, 0);
  });

  await step('退出登录后旧 Cookie 访问 → 401', async () => {
    const out = await flow.post('/api/auth/logout');
    expectCode(out.body, 0);
    const me = await flow.get('/api/auth/me');
    assert.equal(me.status, 401);
  });

  // ================= 2. 用户管理（超管专属）与越权 403 =================
  console.log('\n--- 2. 用户管理（超管专属）与越权 403 ---');
  let subId;
  let sub = request.agent(server);

  await step('超管新增子管理员 sub2；重复用户名 10006', async () => {
    const r = await admin.post('/api/users').send({ username: 'sub2', password: 'SubPass123' });
    expectCode(r.body, 0);
    subId = r.body.data.id;
    const dup = await admin.post('/api/users').send({ username: 'sub2', password: 'SubPass123' });
    expectCode(dup.body, 10006);
  });

  await step('用户列表只返回安全字段（不含 passwordHash）', async () => {
    const list = await admin.get('/api/users');
    expectCode(list.body, 0);
    const names = list.body.data.map((u) => u.username);
    assert.ok(names.includes('admin') && names.includes('sub2'), JSON.stringify(names));
    for (const u of list.body.data) assert.ok(!('passwordHash' in u), '不应返回 passwordHash');
  });

  await step('子管理员调用户管理接口 → 403', async () => {
    sub = request.agent(server);
    const login = await sub.post('/api/auth/login').send({ username: 'sub2', password: 'SubPass123' });
    expectCode(login.body, 0);
    assert.equal((await sub.get('/api/users')).status, 403);
    assert.equal((await sub.post('/api/users').send({ username: 'hack', password: 'HackPass123' })).status, 403);
    assert.equal((await sub.put(`/api/users/${subId}/status`).send({ status: 'DISABLED' })).status, 403);
  });

  await step('禁用子管理员：已有会话立即 401、再登录 10003；启用后恢复', async () => {
    const dis = await admin.put(`/api/users/${subId}/status`).send({ status: 'DISABLED' });
    expectCode(dis.body, 0);
    assert.equal((await sub.get('/api/auth/me')).status, 401);
    const loginDisabled = await request(server).post('/api/auth/login').send({ username: 'sub2', password: 'SubPass123' });
    expectCode(loginDisabled.body, 10003);
    const en = await admin.put(`/api/users/${subId}/status`).send({ status: 'ACTIVE' });
    expectCode(en.body, 0);
    const loginOk = await request(server).post('/api/auth/login').send({ username: 'sub2', password: 'SubPass123' });
    expectCode(loginOk.body, 0);
  });

  // ================= 3. 分片上传 =================
  console.log('\n--- 3. 分片上传：登记 → 3 片（含 1 次坏分片重传）→ 合并 → 大小校验 → 列表出现 ---');
  const chunkSize = 5120;
  const parts = [makeBuffer(chunkSize, 1), makeBuffer(chunkSize, 2), makeBuffer(chunkSize, 3)];
  const content = Buffer.concat(parts);
  const uploadName = 'e2e-upload.bin';
  let uploadTaskId = '';
  let uploadFileId = 0;

  await step('登记返回 taskId 与空 uploadedChunks', async () => {
    const reg = await admin
      .post('/api/uploads')
      .send({ fingerprint: md5(content), displayName: uploadName, size: content.length, chunkSize, totalChunks: 3 });
    expectCode(reg.body, 0);
    uploadTaskId = reg.body.data.taskId;
    assert.deepEqual(reg.body.data.uploadedChunks, []);
  });

  await step('坏分片（MD5 不符）→ 10103；正确重传后 3 片全部落库', async () => {
    for (const i of [0, 1]) {
      const put = await admin
        .put(`/api/uploads/${uploadTaskId}/chunks/${i}`)
        .set('Content-Type', 'application/octet-stream')
        .set('X-Chunk-Md5', md5(parts[i]))
        .send(parts[i]);
      expectCode(put.body, 0, 'chunk ' + i);
    }
    const bad = await admin
      .put(`/api/uploads/${uploadTaskId}/chunks/2`)
      .set('Content-Type', 'application/octet-stream')
      .set('X-Chunk-Md5', '0'.repeat(32))
      .send(parts[2]);
    expectCode(bad.body, 10103);
    const retry = await admin
      .put(`/api/uploads/${uploadTaskId}/chunks/2`)
      .set('Content-Type', 'application/octet-stream')
      .set('X-Chunk-Md5', md5(parts[2]))
      .send(parts[2]);
    expectCode(retry.body, 0);
    const chunks = await prisma.uploadChunk.findMany({ where: { taskId: uploadTaskId } });
    assert.equal(chunks.length, 3);
  });

  await step('合并成功并校验大小，分片目录已清理，磁盘内容一致', async () => {
    const comp = await admin.post(`/api/uploads/${uploadTaskId}/complete`);
    expectCode(comp.body, 0);
    assert.equal(comp.body.data.size, content.length);
    uploadFileId = comp.body.data.id;
    const file = await prisma.file.findUnique({ where: { id: uploadFileId } });
    assert.ok(file, 'file 行应存在');
    assert.equal(Number(file.size), content.length);
    const diskPath = path.join(TEST_DATA_DIR, 'files', file.storedName);
    assert.ok(fs.existsSync(diskPath), '磁盘文件应存在');
    assert.ok(fs.readFileSync(diskPath).equals(content), '磁盘内容应与原文件一致');
    assert.equal(fs.existsSync(path.join(TEST_DATA_DIR, 'uploads', uploadTaskId)), false, '分片目录应清理');
  });

  await step('出现在文件列表中', async () => {
    const list = await admin.get('/api/files').query({ keyword: uploadName });
    expectCode(list.body, 0);
    assert.equal(list.body.data.total, 1);
    const item = list.body.data.list[0];
    assert.equal(item.id, uploadFileId);
    assert.equal(item.displayName, uploadName);
    assert.equal(item.size, content.length);
    assert.equal(item.uploaderUsername, 'admin');
  });

  // ================= 4. 断点续传 =================
  console.log('\n--- 4. 断点续传：传 2 片 → 重新登记返回已传分片 → 补传 → 合并 ---');
  await step('重新登记幂等返回 uploadedChunks，补片合并成功', async () => {
    const rparts = [makeBuffer(chunkSize, 11), makeBuffer(chunkSize, 12), makeBuffer(chunkSize, 13)];
    const rcontent = Buffer.concat(rparts);
    const payload = {
      fingerprint: md5(rcontent),
      displayName: 'e2e-resume.bin',
      size: rcontent.length,
      chunkSize,
      totalChunks: 3,
    };
    const reg1 = await admin.post('/api/uploads').send(payload);
    expectCode(reg1.body, 0);
    const taskId = reg1.body.data.taskId;
    for (const i of [0, 1]) {
      const put = await admin
        .put(`/api/uploads/${taskId}/chunks/${i}`)
        .set('Content-Type', 'application/octet-stream')
        .set('X-Chunk-Md5', md5(rparts[i]))
        .send(rparts[i]);
      expectCode(put.body, 0, 'resume chunk ' + i);
    }
    const reg2 = await admin.post('/api/uploads').send(payload);
    expectCode(reg2.body, 0);
    assert.equal(reg2.body.data.taskId, taskId);
    assert.deepEqual(reg2.body.data.uploadedChunks, [0, 1]);
    const put2 = await admin
      .put(`/api/uploads/${taskId}/chunks/2`)
      .set('Content-Type', 'application/octet-stream')
      .set('X-Chunk-Md5', md5(rparts[2]))
      .send(rparts[2]);
    expectCode(put2.body, 0);
    const comp = await admin.post(`/api/uploads/${taskId}/complete`);
    expectCode(comp.body, 0);
    assert.equal(comp.body.data.size, rcontent.length);
  });

  // ================= 5. 下载（200 全量 + 206 Range）与删除后 404 =================
  console.log('\n--- 5. 下载（200 全量 + 206 Range）与删除后 404 ---');
  const dlContent = makeBuffer(1000, 31);
  let dlFileId = 0;
  let dlStoredName = '';

  await step('准备下载测试文件（走真实上传接口）', async () => {
    const info = await uploadSmall(admin, 'e2e-download.bin', dlContent);
    dlFileId = info.id;
    const file = await prisma.file.findUnique({ where: { id: dlFileId } });
    dlStoredName = file.storedName;
    assert.equal(Number(file.size), 1000);
  });

  await step('下载 200 全量：内容一致 + 附件头 + Accept-Ranges', async () => {
    const res = await admin.get(`/api/files/${dlFileId}/download`).buffer(true).parse(binaryParser);
    assert.equal(res.status, 200);
    assert.ok(Buffer.isBuffer(res.body));
    assert.ok(res.body.equals(dlContent), '下载内容应与原文件一致');
    assert.ok(
      res.headers['content-disposition'].includes("attachment; filename*=UTF-8''e2e-download.bin"),
      res.headers['content-disposition'],
    );
    assert.equal(res.headers['accept-ranges'], 'bytes');
  });

  await step('Range bytes=0-9 → 206 前 10 字节；bytes=-5 → 尾部 5 字节', async () => {
    const r1 = await admin
      .get(`/api/files/${dlFileId}/download`)
      .set('Range', 'bytes=0-9')
      .buffer(true)
      .parse(binaryParser);
    assert.equal(r1.status, 206);
    assert.equal(r1.headers['content-range'], 'bytes 0-9/1000');
    assert.ok(r1.body.equals(dlContent.subarray(0, 10)));
    const r2 = await admin
      .get(`/api/files/${dlFileId}/download`)
      .set('Range', 'bytes=-5')
      .buffer(true)
      .parse(binaryParser);
    assert.equal(r2.status, 206);
    assert.ok(r2.body.equals(dlContent.subarray(995)));
  });

  await step('删除后下载 404、列表不含、磁盘文件已删', async () => {
    const del = await admin.delete(`/api/files/${dlFileId}`);
    expectCode(del.body, 0);
    const dl = await admin.get(`/api/files/${dlFileId}/download`);
    assert.equal(dl.status, 404);
    const list = await admin.get('/api/files').query({ keyword: 'e2e-download' });
    assert.equal(list.body.data.total, 0);
    assert.equal(fs.existsSync(path.join(TEST_DATA_DIR, 'files', dlStoredName)), false);
  });

  // ================= 6. 预览权限 =================
  console.log('\n--- 6. 预览权限：未登录 401、非白名单 400 ---');
  let previewPdfId = 0;

  await step('未登录访问 preview/download → 401', async () => {
    const pdfInfo = await uploadSmall(admin, 'e2e-preview.pdf', Buffer.from('%PDF-1.4\n%%EOF\n'));
    previewPdfId = pdfInfo.id;
    const r1 = await request(server).get(`/api/files/${pdfInfo.id}/preview`);
    assert.equal(r1.status, 401);
    const r2 = await request(server).get(`/api/files/${pdfInfo.id}/download`);
    assert.equal(r2.status, 401);
  });

  await step('非白名单（docx/OTHER）preview → 400；白名单 PDF → 200 inline + nosniff', async () => {
    const docx = await uploadSmall(admin, 'e2e-preview.docx', Buffer.from('docx-content'));
    const r = await admin.get(`/api/files/${docx.id}/preview`);
    assert.equal(r.status, 400);
    assert.equal(r.body.code, 40001);
    const ok = await admin.get(`/api/files/${previewPdfId}/preview`).buffer(true).parse(binaryParser);
    assert.equal(ok.status, 200);
    assert.ok(ok.headers['content-type'].includes('application/pdf'));
    assert.ok(/^inline/.test(ok.headers['content-disposition']));
    assert.equal(ok.headers['x-content-type-options'], 'nosniff');
    assert.equal(ok.headers['accept-ranges'], 'bytes');
  });

  // 收尾
  await prisma.$disconnect();
  await app.close();
  await new Promise((r) => setTimeout(r, 150));
  fs.rmSync(TEST_DATA_DIR, { recursive: true, force: true });

  console.log(`\n${failed === 0 ? 'ALL E2E PASSED' : 'E2E FAILED'}: ${passed} passed, ${failed} failed`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error('E2E 运行异常:', error);
  process.exit(1);
});
