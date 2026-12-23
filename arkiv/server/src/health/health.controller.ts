import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';

@ApiTags('系统')
@Controller('health')
export class HealthController {
  @Get()
  @ApiOperation({ summary: '健康检查' })
  check(): { status: string; db: string; diskFree: number | null } {
    return {
      status: 'ok',
      // db：M1 接入 Prisma 后改为真实检查 ok/fail；diskFree：T4-6 补（fs.statfs）
      db: 'unknown',
      diskFree: null,
    };
  }
}
