import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { AppConfigService } from './config/app-config.service';

async function bootstrap(): Promise<void> {
  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create(AppModule);

  // 所有接口统一挂在 /api 前缀下（前端 Vite 代理与 Swagger 路径都按此约定）
  app.setGlobalPrefix('api');
  // 优雅退出（后续接入 Prisma/定时任务后统一在 onModuleDestroy 里收尾）
  app.enableShutdownHooks();

  const swaggerConfig = new DocumentBuilder()
    .setTitle('文件管理系统 API')
    .setDescription('arkiv 文件管理系统接口文档（统一响应 { code, message, data }，业务错误码见 server/src/common/errors.ts）')
    .setVersion('0.1.0')
    .build();
  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api/docs', app, document);

  const config = app.get(AppConfigService);
  await app.listen(config.port);
  logger.log(`接口已就绪: http://localhost:${config.port}/api/health`);
  logger.log(`接口文档:   http://localhost:${config.port}/api/docs`);
}

void bootstrap();
