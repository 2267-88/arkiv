import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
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

  // T9-1 安全响应头（helmet）：CSP 允许 Swagger UI 所需的内联脚本/样式与 data:/blob: 资源；
  // 前端在 Web Worker 中用 hash-wasm 计算 MD5（WebAssembly），需 wasm-unsafe-eval（比 unsafe-eval 安全）
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", "'unsafe-inline'", "'wasm-unsafe-eval'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:', 'blob:'],
          mediaSrc: ["'self'", 'blob:'],
          connectSrc: ["'self'"],
          workerSrc: ["'self'", 'blob:'],
          fontSrc: ["'self'", 'data:'],
          objectSrc: ["'none'"],
        },
      },
    }),
  );
  // T9-1 CORS 仅允许本机来源（开发期 Vite 代理/生产同源；公网部署时再收紧 HTTPS）
  app.enableCors({
    origin: [/^http:\/\/localhost(:\d+)?$/, /^http:\/\/127\.0\.0\.1(:\d+)?$/],
    credentials: true,
  });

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
