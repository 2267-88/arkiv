import { statfs } from 'node:fs/promises';
import { dirname } from 'node:path';

/**
 * 查询目录所在磁盘的剩余可用字节数（T4-6，Node 22 的 fs.statfs）。
 * 目录不存在时回退到父目录链上最近存在的目录。
 */
export async function getDiskFreeBytes(dirPath: string): Promise<number> {
  let current = dirPath;
  for (let i = 0; i < 16; i++) {
    try {
      const stats = await statfs(current);
      return Number(stats.bavail) * Number(stats.bsize);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code !== 'ENOENT') throw error;
      const parent = dirname(current);
      if (parent === current) throw error;
      current = parent;
    }
  }
  throw new Error(`无法查询磁盘剩余空间: ${dirPath}`);
}
