import { http } from './http';

export interface UserItem {
  id: number;
  username: string;
  role: 'SUPER_ADMIN' | 'SUB_ADMIN';
  status: 'ACTIVE' | 'DISABLED';
  mustChangePassword: boolean;
  createdAt: string;
}

/** 用户列表（F-10，仅超管） */
export function listUsers(): Promise<UserItem[]> {
  return http.get('/users') as unknown as Promise<UserItem[]>;
}

/** 新增子管理员（F-11） */
export function createUser(username: string, password: string): Promise<UserItem> {
  return http.post('/users', { username, password }) as unknown as Promise<UserItem>;
}

/** 重置密码（F-12）：该用户所有会话会被踢下线 */
export function resetUserPassword(id: number, password: string): Promise<void> {
  return http.put(`/users/${id}/password`, { password }) as unknown as Promise<void>;
}

/** 禁用/启用（F-13）：禁用立即踢下线 */
export function updateUserStatus(id: number, status: 'ACTIVE' | 'DISABLED'): Promise<UserItem> {
  return http.put(`/users/${id}/status`, { status }) as unknown as Promise<UserItem>;
}
