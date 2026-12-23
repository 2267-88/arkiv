import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { LoggingService } from '../logging/logging.service';
import { PrismaService } from '../prisma/prisma.service';

/**
 * 定时维护任务（T2-4 起：每小时清理过期 Session；T4-5 会在此追加过期上传任务/孤儿分片清理）。
 */
@Injectable()
export class MaintenanceService {
  private readonly logger = new Logger('Maintenance');

  constructor(
    private readonly prisma: PrismaService,
    private readonly logging: LoggingService,
  ) {}

  @Cron(CronExpression.EVERY_HOUR)
  async cleanupExpiredSessions(): Promise<void> {
    try {
      const result = await this.prisma.session.deleteMany({ where: { expiresAt: { lt: new Date() } } });
      if (result.count > 0) {
        this.logger.log(`清理过期会话 ${result.count} 条`);
        this.logging.audit('cleanup_sessions', { count: result.count });
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const stack = error instanceof Error ? error.stack : undefined;
      this.logging.error(`清理过期会话失败: ${message}`, stack, 'Maintenance');
    }
  }
}
