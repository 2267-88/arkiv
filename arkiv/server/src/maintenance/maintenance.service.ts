import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { Dirent } from 'node:fs';
import { readdir, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { AppConfigService } from '../config/app-config.service';
import { formatBytes } from '../common/utils/format';
import { LoggingService } from '../logging/logging.service';
import { PrismaService } from '../prisma/prisma.service';

/** 递归统计目录占用字节数（目录不存在返回 0） */
async function dirSize(dir: string): Promise<number> {
  let total = 0;
  let entries: Dirent[];
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return 0;
  }
  for (const entry of entries) {
    const target = join(dir, entry.name);
    if (entry.isDirectory()) {
      total += await dirSize(target);
    } else {
      try {
        total += (await stat(target)).size;
      } catch {
        // 文件可能已被删除，忽略
      }
    }
  }
  return total;
}

/**
 * 定时维护任务（每小时）：
 * - T2-4：清理过期 Session 行
 * - T4-5：清理过期上传任务（UPLOADING 且超过 UPLOAD_EXPIRE_HOURS 无动作）→ 删分片目录、置 EXPIRED
 * - T4-5：清理孤儿分片目录（data/uploads/ 下 DB 无对应任务的目录，服务崩溃残留）
 */
@Injectable()
export class MaintenanceService {
  private readonly logger = new Logger('Maintenance');

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfigService,
    private readonly logging: LoggingService,
  ) {}

  @Cron(CronExpression.EVERY_HOUR)
  async runHourlyMaintenance(): Promise<void> {
    await this.cleanupExpiredSessions();
    await this.cleanupExpiredUploadTasks();
    await this.cleanupOrphanUploadDirs();
  }

  async cleanupExpiredSessions(): Promise<void> {
    try {
      const result = await this.prisma.session.deleteMany({ where: { expiresAt: { lt: new Date() } } });
      if (result.count > 0) {
        this.logger.log(`清理过期会话 ${result.count} 条`);
        this.logging.audit('cleanup_sessions', { count: result.count });
      }
    } catch (error) {
      this.logError('清理过期会话失败', error);
    }
  }

  /** 过期上传任务（F-40）：UPLOADING 且 updatedAt 超过 UPLOAD_EXPIRE_HOURS（默认 24h） */
  async cleanupExpiredUploadTasks(): Promise<void> {
    try {
      const cutoff = new Date(Date.now() - this.config.uploadExpireHours * 3_600_000);
      const expired = await this.prisma.uploadTask.findMany({
        where: { status: 'UPLOADING', updatedAt: { lt: cutoff } },
      });
      let freedBytes = 0;
      const cleanedIds: string[] = [];
      for (const task of expired) {
        const dir = join(this.config.uploadsDir, task.id);
        freedBytes += await dirSize(dir);
        await rm(dir, { recursive: true, force: true }).catch(() => undefined);
        await this.prisma.uploadChunk.deleteMany({ where: { taskId: task.id } });
        await this.prisma.uploadTask.update({ where: { id: task.id }, data: { status: 'EXPIRED' } });
        cleanedIds.push(task.id);
        this.logger.log(`过期上传任务已清理: ${task.id}（${task.displayName}）`);
      }
      if (cleanedIds.length > 0) {
        this.logger.log(`本轮清理过期上传任务 ${cleanedIds.length} 个，释放 ${formatBytes(freedBytes)}`);
        this.logging.audit('cleanup_upload_tasks', { count: cleanedIds.length, freedBytes, taskIds: cleanedIds });
      }
    } catch (error) {
      this.logError('清理过期上传任务失败', error);
    }
  }

  /** 孤儿分片目录（服务崩溃残留）：data/uploads/ 下存在但 DB 无对应任务 */
  async cleanupOrphanUploadDirs(): Promise<void> {
    try {
      const uploadsDir = this.config.uploadsDir;
      let entries: Dirent[];
      try {
        entries = await readdir(uploadsDir, { withFileTypes: true });
      } catch {
        return; // 目录尚不存在
      }
      let removed = 0;
      let freedBytes = 0;
      for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        const task = await this.prisma.uploadTask.findUnique({ where: { id: entry.name }, select: { id: true } });
        if (task) continue;
        const dir = join(uploadsDir, entry.name);
        freedBytes += await dirSize(dir);
        await rm(dir, { recursive: true, force: true }).catch(() => undefined);
        removed += 1;
        this.logger.log(`孤儿分片目录已清理: ${entry.name}`);
      }
      if (removed > 0) {
        this.logger.log(`清理孤儿分片目录 ${removed} 个，释放 ${formatBytes(freedBytes)}`);
        this.logging.audit('cleanup_orphan_uploads', { count: removed, freedBytes });
      }
    } catch (error) {
      this.logError('清理孤儿分片目录失败', error);
    }
  }

  private logError(message: string, error: unknown): void {
    const errorMessage = error instanceof Error ? error.message : String(error);
    const stack = error instanceof Error ? error.stack : undefined;
    this.logging.error(`${message}: ${errorMessage}`, stack, 'Maintenance');
  }
}
