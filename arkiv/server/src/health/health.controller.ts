import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/decorators/public.decorator';
import { getDiskFreeBytes } from '../common/utils/disk';
import { AppConfigService } from '../config/app-config.service';
import { LoggingService } from '../logging/logging.service';
import { PrismaService } from '../prisma/prisma.service';

@ApiTags('系统')
@Controller('health')
@Public()
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfigService,
    private readonly logging: LoggingService,
  ) {}

  @Get()
  @ApiOperation({ summary: '健康检查（无需登录）' })
  async check(): Promise<{ status: string; db: 'ok' | 'fail'; diskFree: number | null }> {
    return {
      status: 'ok',
      db: await this.checkDb(),
      diskFree: await this.checkDiskFree(),
    };
  }

  private async checkDb(): Promise<'ok' | 'fail'> {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return 'ok';
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const stack = error instanceof Error ? error.stack : undefined;
      this.logging.error(`健康检查数据库连接失败: ${message}`, stack, 'Health');
      return 'fail';
    }
  }

  /** 数据目录所在磁盘剩余字节数（T4-6） */
  private async checkDiskFree(): Promise<number | null> {
    try {
      return await getDiskFreeBytes(this.config.dataDir);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logging.warn(`健康检查磁盘空间失败: ${message}`, 'Health');
      return null;
    }
  }
}
