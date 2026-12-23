import { HttpStatus } from '@nestjs/common';

/**
 * 统一业务错误码表（所有错误码必须登记在此，禁止散落在各处硬编码）
 *
 * 分段约定：
 * - 0            成功
 * - 1xxxx        业务失败（HTTP 200 + code，前端按 code 提示），100xx 认证/账号，101xx 上传/文件
 * - 4xxxx/5xxxx  通用错误，HTTP 状态与 code 一一对应（见 HTTP_STATUS_TO_CODE）
 *
 * 抛出业务错误用 common/business-exception.ts 的 BusinessException。
 */
export const ERRORS = {
  // ---- 认证与账号（100xx） ----
  USERNAME_OR_PASSWORD_ERROR: { code: 10001, message: '用户名或密码错误' },
  ACCOUNT_LOCKED: { code: 10002, message: '账号被锁定' },
  ACCOUNT_DISABLED: { code: 10003, message: '账号已被禁用' },
  PASSWORD_TOO_WEAK: { code: 10004, message: '密码强度不足' },
  ORIGINAL_PASSWORD_ERROR: { code: 10005, message: '原密码错误' },
  USERNAME_EXISTS: { code: 10006, message: '用户名已存在' },
  CANNOT_MODIFY_SUPER_ADMIN: { code: 10007, message: '超级管理员账号不允许此操作' },
  // ---- 上传与文件（101xx） ----
  FILE_TOO_LARGE: { code: 10100, message: '文件超过大小限制' },
  DISK_INSUFFICIENT: { code: 10101, message: '磁盘空间不足' },
  UPLOAD_TASK_NOT_FOUND: { code: 10102, message: '上传任务不存在' },
  CHUNK_INVALID: { code: 10103, message: '分片校验失败' },
  MERGE_FAILED: { code: 10104, message: '文件合并失败' },
  // ---- 通用（HTTP 状态映射） ----
  VALIDATION_FAILED: { code: 40001, message: '参数校验失败' },
  UNAUTHORIZED: { code: 40100, message: '未登录或登录已过期' },
  FORBIDDEN: { code: 40300, message: '没有权限执行此操作' },
  NOT_FOUND: { code: 40400, message: '资源不存在' },
  CONFLICT: { code: 40900, message: '资源状态冲突' },
  TOO_MANY_REQUESTS: { code: 42900, message: '请求过于频繁' },
  INTERNAL_ERROR: { code: 50000, message: '服务器内部错误' },
} as const;

export type ErrorKey = keyof typeof ERRORS;

/** HTTP 状态码 → 统一错误码（非业务失败类异常走这条映射） */
export const HTTP_STATUS_TO_CODE: Record<number, number> = {
  [HttpStatus.BAD_REQUEST]: ERRORS.VALIDATION_FAILED.code,
  [HttpStatus.UNAUTHORIZED]: ERRORS.UNAUTHORIZED.code,
  [HttpStatus.FORBIDDEN]: ERRORS.FORBIDDEN.code,
  [HttpStatus.NOT_FOUND]: ERRORS.NOT_FOUND.code,
  [HttpStatus.CONFLICT]: ERRORS.CONFLICT.code,
  [HttpStatus.TOO_MANY_REQUESTS]: ERRORS.TOO_MANY_REQUESTS.code,
};

export function codeForHttpStatus(status: number): number {
  return HTTP_STATUS_TO_CODE[status] ?? ERRORS.INTERNAL_ERROR.code;
}
