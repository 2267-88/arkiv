import { Global, Module } from '@nestjs/common';
import { LoggingService } from './logging.service';

/** 全局日志模块：任何模块可直接注入 LoggingService（业务埋点用 audit()） */
@Global()
@Module({
  providers: [LoggingService],
  exports: [LoggingService],
})
export class LoggingModule {}
