<script setup lang="ts">
import { reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import type { FormInstance, FormRules } from 'element-plus';
import { Files } from '@element-plus/icons-vue';
import ThemeSwitch from '../components/ThemeSwitch.vue';
import { useAuthStore } from '../stores/auth';

const auth = useAuthStore();
const route = useRoute();
const router = useRouter();
const formRef = ref<FormInstance>();
const loading = ref(false);
const form = reactive({ username: '', password: '' });
const rules: FormRules = {
  username: [{ required: true, message: '请输入用户名', trigger: 'blur' }],
  password: [{ required: true, message: '请输入密码', trigger: 'blur' }],
};

async function onSubmit(): Promise<void> {
  if (!formRef.value) return;
  const valid = await formRef.value.validate().catch(() => false);
  if (!valid) return;
  loading.value = true;
  try {
    await auth.login(form.username.trim(), form.password);
    const redirect = typeof route.query.redirect === 'string' ? route.query.redirect : '/';
    await router.replace(redirect);
  } catch {
    // 错误提示由 axios 拦截器统一 ElMessage 弹出（含“账号被锁定，还剩 X 分钟”）
    form.password = '';
  } finally {
    loading.value = false;
  }
}
</script>

<template>
  <div class="login-page">
    <!-- 背景装饰光斑（颜色随主题） -->
    <div class="login-glow login-glow-a" aria-hidden="true"></div>
    <div class="login-glow login-glow-b" aria-hidden="true"></div>

    <div class="login-theme-switch">
      <ThemeSwitch />
    </div>

    <el-card class="login-card" shadow="never">
      <div class="login-brand">
        <span class="brand-mark">
          <el-icon :size="24"><Files /></el-icon>
        </span>
        <div class="brand-text">
          <h1 class="brand-name">arkiv</h1>
          <p class="brand-sub">文件管理系统</p>
        </div>
      </div>
      <p class="login-slogan">本地私有网盘 · 分片上传 · 断点续传 · 在线预览</p>

      <el-form ref="formRef" :model="form" :rules="rules" label-position="top" size="large" @submit.prevent="onSubmit">
        <el-form-item label="用户名" prop="username">
          <el-input v-model="form.username" placeholder="请输入用户名" autocomplete="username" clearable />
        </el-form-item>
        <el-form-item label="密码" prop="password">
          <el-input
            v-model="form.password"
            type="password"
            placeholder="请输入密码"
            autocomplete="current-password"
            show-password
          />
        </el-form-item>
        <el-button type="primary" class="login-button" :loading="loading" native-type="submit">登 录</el-button>
      </el-form>
    </el-card>

    <p class="login-footer">arkiv · 部署在本机 / 私有服务器的文件管理系统</p>
  </div>
</template>

<style scoped>
.login-page {
  position: relative;
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  background: var(--app-login-gradient);
  overflow: hidden;
}

/* 柔和光斑装饰 */
.login-glow {
  position: absolute;
  border-radius: 50%;
  filter: blur(72px);
  pointer-events: none;
}
.login-glow-a {
  width: 480px;
  height: 480px;
  top: -160px;
  left: -120px;
  background: var(--app-login-glow-a);
}
.login-glow-b {
  width: 420px;
  height: 420px;
  bottom: -140px;
  right: -100px;
  background: var(--app-login-glow-b);
}

.login-theme-switch {
  position: absolute;
  top: 20px;
  right: 24px;
  z-index: 2;
}

.login-card {
  position: relative;
  z-index: 1;
  width: 400px;
  padding: 8px 8px 4px;
  background: var(--app-card-bg);
  border: 1px solid var(--app-border);
  box-shadow: var(--app-shadow-float);
}

.login-brand {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 4px;
}
.brand-mark {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 46px;
  height: 46px;
  border-radius: 12px;
  color: #fff;
  background: var(--app-logo-gradient);
  box-shadow: 0 4px 12px var(--app-login-glow-a);
}
.brand-name {
  margin: 0;
  font-size: 22px;
  line-height: 1.2;
  font-weight: 700;
  letter-spacing: 0.02em;
  background: var(--app-logo-gradient);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
}
.brand-sub {
  margin: 0;
  font-size: 13px;
  color: var(--app-text-secondary);
  letter-spacing: 0.14em;
}

.login-slogan {
  margin: 0 0 18px;
  font-size: 12px;
  color: var(--app-text-muted);
  letter-spacing: 0.02em;
}

.login-button {
  width: 100%;
  margin-top: 4px;
  letter-spacing: 0.3em;
  text-indent: 0.3em;
}

.login-footer {
  position: relative;
  z-index: 1;
  margin: 20px 0 0;
  font-size: 12px;
  color: var(--app-text-muted);
  letter-spacing: 0.04em;
}
</style>
