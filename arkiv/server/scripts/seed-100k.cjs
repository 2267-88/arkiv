// 性能测试种子脚本（T9-2）：向 files 表插入 10 万条记录（仅 DB 行，不写磁盘文件）
// 用法（在 server 目录）：node --env-file=.env scripts/seed-100k.cjs
// 清理：DELETE FROM files WHERE storedName LIKE 'seed-perf-%';
const { PrismaClient } = require('@prisma/client');

const TOTAL = Number(process.argv[2] || 100000);
const BATCH = 2000;

(async () => {
  const prisma = new PrismaClient();
  const users = await prisma.user.findMany({ select: { id: true }, take: 2, orderBy: { id: 'asc' } });
  if (users.length === 0) {
    console.error('users 表为空：请先启动一次后端（自动创建超管）再运行本脚本');
    process.exit(1);
  }
  const userIds = users.map((u) => u.id);
  const categories = [
    { category: 'IMAGE', ext: 'png', mime: 'image/png', weight: 30 },
    { category: 'VIDEO', ext: 'mp4', mime: 'video/mp4', weight: 15 },
    { category: 'PDF', ext: 'pdf', mime: 'application/pdf', weight: 20 },
    { category: 'OTHER', ext: 'txt', mime: 'text/plain', weight: 35 },
  ];
  const totalWeight = categories.reduce((s, c) => s + c.weight, 0);
  const pick = () => {
    let r = Math.random() * totalWeight;
    for (const c of categories) {
      r -= c.weight;
      if (r <= 0) return c;
    }
    return categories[categories.length - 1];
  };
  const now = Date.now();
  const started = Date.now();
  let inserted = 0;
  while (inserted < TOTAL) {
    const rows = [];
    const n = Math.min(BATCH, TOTAL - inserted);
    for (let i = 0; i < n; i++) {
      const idx = inserted + i + 1;
      const c = pick();
      rows.push({
        displayName: `seed-perf-${String(idx).padStart(6, '0')}.${c.ext}`,
        storedName: `seed-perf-${idx}-${Math.random().toString(36).slice(2, 10)}`,
        ext: c.ext,
        category: c.category,
        mimeType: c.mime,
        size: BigInt(Math.floor(Math.random() * 500 * 1024 * 1024) + 1024),
        uploaderId: userIds[idx % userIds.length],
        createdAt: new Date(now - Math.floor(Math.random() * 365 * 86400000)),
      });
    }
    await prisma.file.createMany({ data: rows });
    inserted += n;
    if (inserted % 20000 === 0) console.log(`inserted ${inserted}/${TOTAL} (${((Date.now() - started) / 1000).toFixed(1)}s)`);
  }
  const count = await prisma.file.count();
  console.log(`DONE: inserted ${TOTAL} seed rows in ${((Date.now() - started) / 1000).toFixed(1)}s, files total=${count}`);
  await prisma.$disconnect();
})().catch(async (e) => {
  console.error(e);
  process.exit(1);
});
