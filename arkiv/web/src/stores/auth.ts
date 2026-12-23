import { defineStore } from 'pinia';
import * as authApi from '../api/auth';
import type { AuthUser } from '../api/auth';

export type { AuthUser };

/**
 * 登录态（T2-7）：会话在 HttpOnly Cookie 里，页面刷新后由 fetchMe() 调 /api/auth/me 恢复。
 */
export const useAuthStore = defineStore('auth', {
  state: () => ({
    user: null as AuthUser | null,
    isAuthenticated: false,
    /** 是否已尝试恢复登录态（路由守卫据此决定是否先调 fetchMe） */
    initialized: false,
  }),
  getters: {
    isSuperAdmin: (state) => state.user?.role === 'SUPER_ADMIN',
  },
  actions: {
    async login(username: string, password: string): Promise<void> {
      const user = await authApi.login(username, password);
      this.user = user;
      this.isAuthenticated = true;
      this.initialized = true;
    },
    async fetchMe(): Promise<void> {
      try {
        const user = await authApi.me();
        this.user = user;
        this.isAuthenticated = true;
      } catch {
        this.user = null;
        this.isAuthenticated = false;
      } finally {
        this.initialized = true;
      }
    },
    async logout(): Promise<void> {
      try {
        await authApi.logout();
      } catch {
        // 退出接口失败也清本地登录态
      }
      this.clear();
    },
    clear(): void {
      this.user = null;
      this.isAuthenticated = false;
    },
    /** 修改密码成功后同步 mustChangePassword 状态 */
    markPasswordChanged(): void {
      if (this.user) this.user.mustChangePassword = false;
    },
  },
});
