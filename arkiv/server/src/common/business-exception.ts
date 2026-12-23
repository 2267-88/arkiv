import { HttpException, HttpStatus } from '@nestjs/common';
import { ERRORS, ErrorKey } from './errors';

/**
 * 业务异常：HTTP 200 + 统一错误码，由全局过滤器输出 { code, message, data: null }。
 * 用法：throw new BusinessException('USERNAME_OR_PASSWORD_ERROR')；
 *      throw new BusinessException('ACCOUNT_LOCKED', `账号被锁定，还剩 ${minutes} 分钟`)。
 */
export class BusinessException extends HttpException {
  readonly bizCode: number;

  constructor(key: ErrorKey, overrideMessage?: string, status: HttpStatus = HttpStatus.OK) {
    super(overrideMessage ?? ERRORS[key].message, status);
    this.bizCode = ERRORS[key].code;
  }
}
