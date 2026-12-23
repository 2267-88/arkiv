import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus } from '@nestjs/common';
import { Request, Response } from 'express';
import { LoggingService } from '../../logging/logging.service';
import { BusinessException } from '../business-exception';
import { codeForHttpStatus, ERRORS } from '../errors';

interface UnifiedErrorBody {
  code: number;
  message: string;
  data: null;
}

/**
 * 全局异常过滤器：任何异常统一为 { code, message, data: null }。
 * - 业务异常（BusinessException）：HTTP 200 + 业务码（正常业务失败，不写请求日志）
 * - HttpException：保持原 HTTP 状态，code 按 HTTP_STATUS_TO_CODE 映射；4xx 记 warn、5xx 记 error
 * - 未知异常：HTTP 500 + 50000，记录堆栈
 */
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  constructor(private readonly logging: LoggingService) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();
    const { status, body } = this.normalize(exception);

    if (status >= 500) {
      const stack = exception instanceof Error ? (exception.stack ?? '') : String(exception);
      this.logging.error(
        `${request.method} ${request.originalUrl} -> ${status} ${body.message}`,
        stack,
        'HttpException',
      );
    } else if (status >= 400) {
      this.logging.warn(
        `${request.method} ${request.originalUrl} -> ${status} ${body.code} ${body.message}`,
        'HttpException',
      );
    }

    response.status(status).json(body);
  }

  private normalize(exception: unknown): { status: number; body: UnifiedErrorBody } {
    if (exception instanceof BusinessException) {
      return {
        status: exception.getStatus(),
        body: { code: exception.bizCode, message: exception.message, data: null },
      };
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const payload = exception.getResponse();
      const raw = typeof payload === 'string' ? payload : (payload as { message?: string | string[] }).message;
      const message = Array.isArray(raw) ? raw.join('；') : (raw ?? exception.message);
      return { status, body: { code: codeForHttpStatus(status), message, data: null } };
    }

    return {
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      body: { code: ERRORS.INTERNAL_ERROR.code, message: ERRORS.INTERNAL_ERROR.message, data: null },
    };
  }
}
