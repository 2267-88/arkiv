import { Module, ValidationPipe } from '@nestjs/common';
import { APP_FILTER, APP_INTERCEPTOR, APP_PIPE } from '@nestjs/core';
import { HttpExceptionFilter } from './common/filter/http-exception.filter';
import { HttpResponseInterceptor } from './common/interceptor/http-response.interceptor';
import { HealthController } from './health/health.controller';

@Module({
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
    // 全局异常过滤器：任何异常统一为 { code, message, data: null }
    { provide: APP_FILTER, useClass: HttpExceptionFilter },
    // 全局响应拦截器：成功统一为 { code: 0, message: 'ok', data }
    { provide: APP_INTERCEPTOR, useClass: HttpResponseInterceptor },
  ],
})
export class AppModule {}
