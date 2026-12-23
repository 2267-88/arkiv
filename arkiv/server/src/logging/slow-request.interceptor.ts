import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Request, Response } from 'express';
import { Observable, tap } from 'rxjs';
import { AppConfigService } from '../config/app-config.service';
import { LoggingService } from './logging.service';

/**
 * 请求日志只记错误与慢请求（需求 4.4，避免刷屏）：
 * - 耗时 >= SLOW_REQUEST_MS（默认 1000ms）记 warn 一行；
 * - 失败请求由 HttpExceptionFilter 统一记录，这里只补记“慢且失败”的情况，避免重复。
 */
@Injectable()
export class SlowRequestLoggingInterceptor implements NestInterceptor {
  constructor(
    private readonly logging: LoggingService,
    private readonly config: AppConfigService,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') return next.handle();
    const start = Date.now();
    const request = context.switchToHttp().getRequest<Request>();

    return next.handle().pipe(
      tap({
        next: () => this.logIfSlow(request, Date.now() - start, false),
        error: () => this.logIfSlow(request, Date.now() - start, true),
      }),
    );
  }

  private logIfSlow(request: Request, elapsedMs: number, failed: boolean): void {
    const threshold = this.config.slowRequestMs;
    if (elapsedMs < threshold) return;
    const response = request.res as Response | undefined;
    this.logging.warn(
      `慢请求: ${request.method} ${request.originalUrl} 耗时 ${elapsedMs}ms${failed ? '（失败）' : ` 状态 ${response?.statusCode ?? '?'}`}`,
      'SlowRequest',
    );
  }
}
