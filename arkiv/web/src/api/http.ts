import axios from 'axios';
import { ElMessage } from 'element-plus';
import 'element-plus/theme-chalk/el-message.css';
import { router } from '../router';
import { useAuthStore } from '../stores/auth';

declare module 'axios' {
  export interface AxiosRequestConfig {
    /** 401 时不弹提示、不跳登录页（用于页面初始化时静默探测 /auth/me） */
    skipAuthRedirect?: boolean;
    /** 业务/网络错误不自动弹 ElMessage（由调用方自行展示，如上传面板） */
    silent?: boolean;
  }
}

/** 业务错误：HTTP 200 但 code !== 0（后端约定见 server/src/common/errors.ts） */
export class BizError extends Error {
  constructor(
    public readonly code: number,
    message: string,
  ) {
    super(message);
    this.name = 'BizError';
  }
}

const http = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL ?? '/api',
  withCredentials: true, // HttpOnly Cookie 会话
  timeout: 30000,
});

// 同一时刻只跳一次登录页，避免并发 401 刷屏
let redirectingToLogin = false;

function redirectToLogin(message: string): void {
  if (redirectingToLogin) return;
  redirectingToLogin = true;
  ElMessage.warning(message);
  const auth = useAuthStore();
  auth.clear();
  const current = router.currentRoute.value;
  if (current.path !== '/login') {
    void router.replace({ path: '/login', query: { redirect: current.fullPath } });
  }
  setTimeout(() => {
    redirectingToLogin = false;
  }, 1000);
}

http.interceptors.response.use(
  (response) => {
    const body = response.data as { code: number; message: string; data: unknown } | null;
    // 非统一格式（如文件流）直接透传
    if (!body || typeof body !== 'object' || !('code' in body)) return response;
    if (body.code === 0) return body.data as never;
    if (body.code === 40100) {
      if (!response.config.skipAuthRedirect) redirectToLogin('登录已过期，请重新登录');
    } else if (!response.config.silent) {
      ElMessage.error(body.message || '操作失败');
    }
    return Promise.reject(new BizError(body.code, body.message));
  },
  (error) => {
    const status: number | undefined = error.response?.status;
    const silent: boolean = Boolean(error.config?.silent);
    if (status === 401) {
      if (!error.config?.skipAuthRedirect) redirectToLogin('登录已过期，请重新登录');
    } else if (!silent) {
      if (status === 403) {
        ElMessage.error('没有权限执行此操作');
      } else {
        const message: string | undefined = error.response?.data?.message;
        ElMessage.error(message || '网络异常，请稍后重试');
      }
    }
    return Promise.reject(error);
  },
);

export { http };
