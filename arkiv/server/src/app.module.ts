import { resolve } from 'node:path';
import { Module, ValidationPipe } from '@nestjs/common';
import { APP_FILTER, APP_INTERCEPTOR, APP_PIPE } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { HttpExceptionFilter } from './common/filter/http-exception.filter';
import { HttpResponseInterceptor } from './common/interceptor/http-response.interceptor';
import { AppConfigModule } from './config/app-config.module';
import { validateEnv } from './config/env.validation';
import { LoggingModule } from './logging/logging.module';
import { SlowRequestLoggingInterceptor } from './logging/slow-request.interceptor';
import { PrismaModule } from './prisma/prisma.module';
import { HealthController } from './health/health.controller';

@Module({
  imports: [
    // T0-3：加载 server/.env 并在启动时全量校验（缺失/非法直接拒绝启动并指明问题项）
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      envFilePath: resolve(process.cwd(), '.env'),
      validate: validateEnv,
    }),
    AppConfigModule,
    // T0-4：winston 日志（文件按天轮转 + 控制台）
    LoggingModule,
    // M1：Prisma + MySQL（PrismaService 全局可注入）
    PrismaModule,
  ],
  controllers: [HealthController],
  providers: [
    // 全局管道：whitelist 剔除未知字段 + 自动类型转换（DTO 校验在 M2 起各接口补充）
    {
      provide: APP_PIPE,
      useValue: new ValidationPipe({
        whitelist: true,
        transform: true,
        transformOptions: { enableImplicitConversion: true },
      }),
    },
    // 全局异常过滤器：任何异常统一为 { code, message, data: null }，4xx/5xx 写日志
    { provide: APP_FILTER, useClass: HttpExceptionFilter },
    // 全局响应拦截器：成功统一为 { code: 0, message: 'ok', data }
    { provide: APP_INTERCEPTOR, useClass: HttpResponseInterceptor },
    // 请求日志只记慢请求（错误由过滤器记录，需求 4.4）
    { provide: APP_INTERCEPTOR, useClass: SlowRequestLoggingInterceptor },
  ],
})
export class AppModule {}
