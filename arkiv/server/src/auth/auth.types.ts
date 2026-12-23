import { Request } from 'express';

/** 会话 Cookie 名（T2-1） */
export const SESSION_COOKIE_NAME = 'fms_sid';

/** 当前登录用户（AuthGuard 校验通过后挂到 request.user） */
export interface AuthUser {
  id: number;
  username: string;
  role: 'SUPER_ADMIN' | 'SUB_ADMIN';
  mustChangePassword: boolean;
}

/** 经过 AuthGuard 的请求：带 user 与 sessionId（cookies 由 cookie-parser 注入） */
export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
  sessionId?: string;
}
