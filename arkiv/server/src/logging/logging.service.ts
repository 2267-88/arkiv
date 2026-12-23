import { Injectable, LoggerService as NestLoggerService, OnModuleDestroy } from '@nestjs/common';
import { createLogger, format, transports, Logger as WinstonLogger } from 'winston';
import DailyRotateFile from 'winston-daily-rotate-file';
import { join } from 'node:path';
import { EnvDto } from '../config/env.dto';
import { ConfigService } from '@nestjs/config';

/**
 * T0-4 日志（需求 4.4）：
 * - 文件全部为按天轮转的 JSON Lines（一行一条结构化记录），错误带堆栈；
 * - logs/app-YYYY-MM-DD.log  全量；logs/error-YYYY-MM-DD.log 仅错误；logs/audit-YYYY-MM-DD.log 关键操作；
 * - 保留天数可配置（LOG_RETENTION_DAYS，默认 14 天），由 DailyRotateFile 自动清理；
 * - 控制台输出人类可读格式，便于开发与启动窗口观察。
 *
 * 关键操作（登录成败、上传完成、删除、用户增禁）在 M2+ 各任务里调用 audit() 埋点。
 */
@Injectable()
export class LoggingService implements NestLoggerService, OnModuleDestroy {
  private readonly logger: WinstonLogger;
  private readonly auditLogger: WinstonLogger;
  private readonly logDir: string;

  constructor(config: ConfigService<EnvDto, true>) {
    this.logDir = join(process.cwd(), 'logs');
    const retentionDays = `${config.get('LOG_RETENTION_DAYS', { infer: true })}d`;

    const rotate = (prefix: string): ConstructorParameters<typeof DailyRotateFile>[0] => ({
      filename: join(this.logDir, `${prefix}-%DATE%.log`),
      datePattern: 'YYYY-MM-DD',
      maxSize: '20m',
      maxFiles: retentionDays,
      auditFile: join(this.logDir, `.${prefix}-audit.json`),
      zippedArchive: false,
    });

    const jsonFileFormat = format.combine(
      format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss.SSS' }),
      format.json(),
    );

    this.logger = createLogger({
      level: 'info',
      defaultMeta: { pid: process.pid },
      transports: [
        new DailyRotateFile({ ...rotate('app'), format: jsonFileFormat }),
        new DailyRotateFile({ ...rotate('error'), level: 'error', format: jsonFileFormat }),
        new transports.Console({
          format: format.combine(
            format.colorize(),
            format.timestamp({ format: 'HH:mm:ss' }),
            format.printf(({ timestamp, level, message, context, stack }) =>
              `${timestamp} ${level}` +
              `${context ? ` [${String(context)}]` : ''}` +
              ` ${String(message)}` +
              `${stack ? `\n${String(stack)}` : ''}`,
            ),
          ),
        }),
      ],
    });

    this.auditLogger = createLogger({
      level: 'info',
      defaultMeta: { pid: process.pid },
      transports: [
        new DailyRotateFile({ ...rotate('audit'), format: jsonFileFormat }),
      ],
    });
  }

  /** 关键操作审计：一行一条 JSON（登录成败、上传完成、删除、用户增禁等） */
  audit(event: string, data: Record<string, unknown> = {}): void {
    this.auditLogger.info('', { event, ...data });
  }

  log(message: unknown, context?: string): void {
    this.logger.info(String(message), { context });
  }

  error(message: unknown, stack?: string, context?: string): void {
    this.logger.error(String(message), { context, stack: stack ?? undefined });
  }

  warn(message: unknown, context?: string): void {
    this.logger.warn(String(message), { context });
  }

  debug(message: unknown, context?: string): void {
    this.logger.debug(String(message), { context });
  }

  verbose(message: unknown, context?: string): void {
    this.logger.verbose(String(message), { context });
  }

  /** 优雅退出前把缓冲的日志刷盘 */
  onModuleDestroy(): void {
    for (const logger of [this.logger, this.auditLogger]) {
      for (const transport of logger.transports) {
        transport.close?.();
      }
    }
  }
}
