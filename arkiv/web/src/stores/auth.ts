import { defineStore } from 'pinia';

export interface AuthUser {
  username: string;
  /** SUPER_ADMIN | SUB_ADMIN */
  role: string;
  mustChangePassword: boolean;
}

/**
 * 登录态（T0-5 骨架）：
 * M2 起 login() 调 POST /api/auth/login、me() 调 GET /api/auth/me，
 * 当前为占位（T2-7 替换），isAuthenticated 仅由模拟登录置位。
 */
export const useAuthStore = defineStore('auth', {
  state: () => ({
    user: null as AuthUser | null,
    /** 占位：T2-7 用真实会话接口替换（页面刷新后由 /api/auth/me 恢复） */
    isAuthenticated: false,
  }),
  getters: {
    isSuperAdmin: (state) => state.user?.role === 'SUPER_ADMIN',
  },
  actions: {
    /** 占位（T2-7 替换为真实登录接口调用） */
    simulateLogin(user: AuthUser): void {
      this.user = user;
      this.isAuthenticated = true;
    },
    logout(): void {
      this.clear();
    },
    clear(): void {
      this.user = null;
      this.isAuthenticated = false;
    },
  },
});
