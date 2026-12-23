<script setup lang="ts">
import { useRoute, useRouter } from 'vue-router';
import { useAuthStore } from '../stores/auth';
import { http } from '../api/http';

const auth = useAuthStore();
const route = useRoute();
const router = useRouter();

function simulateLogin(): void {
  // 占位（T2-7 替换为真实登录表单）：默认以超管身份进入，方便查看主布局
  auth.simulateLogin({ username: 'admin', role: 'SUPER_ADMIN', mustChangePassword: false });
  void router.replace((route.query.redirect as string) || '/');
}

/** 占位验证用（T0-5 验收「模拟 401 跳转登录」）：T2-7 删除 */
function simulate401(): void {
  void http.get('/simulated-401-endpoint').catch(() => undefined);
}
</script>

<template>
  <div class="login-page">
    <el-card class="login-card">
      <template #header>
        <div class="login-title">文件管理系统</div>
      </template>
      <!-- 占位：真实登录表单在 T2-7 实现 -->
      <el-form label-position="top">
        <el-form-item label="用户名">
          <el-input placeholder="登录表单占位（T2-7 实现）" disabled />
        </el-form-item>
        <el-form-item label="密码">
          <el-input type="password" placeholder="登录表单占位（T2-7 实现）" disabled />
        </el-form-item>
      </el-form>
      <div class="login-actions">
        <el-button type="primary" @click="simulateLogin">模拟登录（占位）</el-button>
        <el-button @click="simulate401">模拟 401（占位）</el-button>
      </div>
    </el-card>
  </div>
</template>

<style scoped>
.login-page {
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  background: linear-gradient(135deg, #e8edf5 0%, #f5f7fa 100%);
}
.login-card {
  width: 380px;
}
.login-title {
  text-align: center;
  font-size: 18px;
  font-weight: 600;
}
.login-actions {
  display: flex;
  justify-content: center;
  gap: 12px;
}
</style>
