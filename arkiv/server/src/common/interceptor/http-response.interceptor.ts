import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable, map } from 'rxjs';
import { sanitizeForJson } from '../utils/sanitize';

export interface UnifiedResponse<T = unknown> {
  code: number;
  message: string;
  data: T;
}

/** 成功响应统一为 { code: 0, message: 'ok', data }；data 中的 BigInt 先转 Number（见 sanitize.ts） */
@Injectable()
export class HttpResponseInterceptor implements NestInterceptor {
  intercept(_context: ExecutionContext, next: CallHandler): Observable<UnifiedResponse> {
    return next.handle().pipe(
      map((data) => ({ code: 0, message: 'ok', data: sanitizeForJson(data) })),
    );
  }
}
