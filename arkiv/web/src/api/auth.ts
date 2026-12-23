import { http } from './http';

export interface AuthUser {
  id: number;
  username: string;
  role: 'SUPER_ADMIN' | 'SUB_ADMIN';
  mustChangePassword: boolean;
}

/** 登录（F-01）：成功后服务端下发 HttpOnly Cookie fms_sid */
export function login(username: string, password: string): Promise<AuthUser> {
  return http.post('/auth/login', { username, password }) as unknown as Promise<AuthUser>;
}

/** 退出登录（F-02） */
export function logout(): Promise<void> {
  return http.post('/auth/logout') as unknown as Promise<void>;
}

/** 当前登录用户（初始化时静默调用，401 不弹提示不跳转） */
export function me(): Promise<AuthUser> {
  return http.get('/auth/me', { skipAuthRedirect: true }) as unknown as Promise<AuthUser>;
}

/** 修改自己的密码（F-05） */
export function changePassword(oldPassword: string, newPassword: string): Promise<void> {
  return http.put('/auth/password', { oldPassword, newPassword }) as unknown as Promise<void>;
}
