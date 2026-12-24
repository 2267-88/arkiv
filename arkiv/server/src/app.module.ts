import { resolve } from 'node:path';
import { Module, ValidationPipe } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR, APP_PIPE } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { ServeStaticModule } from '@nestjs/serve-static';
import { AuthGuard } from './auth/auth.guard';
import { AuthModule } from './auth/auth.module';
import { RolesGuard } from './auth/roles.guard';
import { HttpExceptionFilter } from './common/filter/http-exception.filter';
import { HttpResponseInterceptor } from './common/interceptor/http-response.interceptor';
import { AppConfigModule } from './config/app-config.module';
import { validateEnv } from './config/env.validation';
import { HealthController } from './health/health.controller';
import { LoggingModule } from './logging/logging.module';
import { SlowRequestLoggingInterceptor } from './logging/slow-request.interceptor';
import { MaintenanceModule } from './maintenance/maintenance.module';
import { PrismaModule } from './prisma/prisma.module';
import { FilesModule } from './files/files.module';
import { UploadsModule } from './uploads/uploads.module';
import { UsersModule } from './users/users.module';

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
    // T10-1：生产模式单端口同时服务 API 与前端静态文件（web/dist，SPA history 路由回退到 index.html）
    // /api/* 全部交给 Nest 路由；web/dist 不存在时（开发模式）只影响页面请求，不影响 API
    ServeStaticModule.forRoot({
      rootPath: resolve(__dirname, '..', '..', 'web', 'dist'),
      exclude: /^\/api(\/|$)/,
    }),
    // T0-4：winston 日志（文件按天轮转 + 控制台）
    LoggingModule,
    // M1：Prisma + MySQL（PrismaService 全局可注入）
    PrismaModule,
    // M2：定时任务（每小时清理过期 Session 等）
    ScheduleModule.forRoot(),
    AuthModule,
    MaintenanceModule,
    // M3：用户管理（仅超管）
    UsersModule,
    // M4：分片上传（登记/分片/合并/取消）
    UploadsModule,
    // M6：文件列表（分页/排序/筛选/搜索）
    FilesModule,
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
    // T2-4：全局会话守卫（@Public 的接口与 /api/health、/api/docs 放行）
    { provide: APP_GUARD, useClass: AuthGuard },
    // T3-1：全局角色守卫（在 AuthGuard 之后执行；@Roles 标注的接口校验角色）
    { provide: APP_GUARD, useClass: RolesGuard },
    // 全局异常过滤器：任何异常统一为 { code, message, data: null }，4xx/5xx 写日志
    { provide: APP_FILTER, useClass: HttpExceptionFilter },
    // 全局响应拦截器：成功统一为 { code: 0, message: 'ok', data }
    { provide: APP_INTERCEPTOR, useClass: HttpResponseInterceptor },
    // 请求日志只记慢请求（错误由过滤器记录，需求 4.4）
    { provide: APP_INTERCEPTOR, useClass: SlowRequestLoggingInterceptor },
  ],
})
export class AppModule {}
