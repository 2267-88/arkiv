import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/decorators/public.decorator';
import { LoggingService } from '../logging/logging.service';
import { PrismaService } from '../prisma/prisma.service';

@ApiTags('系统')
@Controller('health')
@Public()
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly logging: LoggingService,
  ) {}

  @Get()
  @ApiOperation({ summary: '健康检查（无需登录）' })
  async check(): Promise<{ status: string; db: 'ok' | 'fail'; diskFree: number | null }> {
    return {
      status: 'ok',
      // db：真实查询数据库（T1-2 起）；diskFree：T4-6 补（fs.statfs）
      db: await this.checkDb(),
      diskFree: null,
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
}
