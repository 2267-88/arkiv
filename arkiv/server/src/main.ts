import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import { mkdirSync } from 'node:fs';
import { AppModule } from './app.module';
import { AppConfigService } from './config/app-config.service';
import { LoggingService } from './logging/logging.service';

async function bootstrap(): Promise<void> {
  // bufferLogs：启动早期的日志先缓冲，等 winston（LoggingService）就绪后再刷出
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  const logging = app.get(LoggingService);
  app.useLogger(logging);
  app.flushLogs();
  const logger = new Logger('Bootstrap');

  // 解析 Cookie（fms_sid 会话，T2-1）
  app.use(cookieParser());

  // 所有接口统一挂在 /api 前缀下（前端 Vite 代理与 Swagger 路径都按此约定）
  app.setGlobalPrefix('api');
  // 优雅退出（onModuleDestroy 里统一收尾：日志刷盘，后续 Prisma 断开等）
  app.enableShutdownHooks();

  const swaggerConfig = new DocumentBuilder()
    .setTitle('文件管理系统 API')
    .setDescription(
      'arkiv 文件管理系统接口文档（统一响应 { code, message, data }，业务错误码见 server/src/common/errors.ts）',
    )
    .setVersion('0.1.0')
    .build();
  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api/docs', app, document);

  const config = app.get(AppConfigService);
  // 确保运行时数据目录存在（需求 5.3：data/files 已完成文件，data/uploads 未完成分片）
  mkdirSync(config.filesDir, { recursive: true });
  mkdirSync(config.uploadsDir, { recursive: true });
  await app.listen(config.port);
  logger.log(`接口已就绪: http://localhost:${config.port}/api/health`);
  logger.log(`接口文档:   http://localhost:${config.port}/api/docs`);
  logging.audit('server_start', { port: config.port, logDir: 'logs/' });
}

void bootstrap();
