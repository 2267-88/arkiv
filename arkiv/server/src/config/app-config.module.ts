import { Global, Module } from '@nestjs/common';
import { AppConfigService } from './app-config.service';

/** 全局配置模块：任何模块可直接注入 AppConfigService */
@Global()
@Module({
  providers: [AppConfigService],
  exports: [AppConfigService],
})
export class AppConfigModule {}
