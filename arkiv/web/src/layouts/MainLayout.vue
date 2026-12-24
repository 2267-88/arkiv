<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { Folder } from '@element-plus/icons-vue';
import ChangePasswordDialog from '../components/ChangePasswordDialog.vue';
import ThemeSwitch from '../components/ThemeSwitch.vue';
import UploadPanel from '../components/UploadPanel.vue';
import { useAuthStore } from '../stores/auth';
import { useUploadStore } from '../stores/upload';

const auth = useAuthStore();
const upload = useUploadStore();
const router = useRouter();
const passwordDialogVisible = ref(false);
const passwordChangeForced = ref(false);
const fileInputRef = ref<HTMLInputElement>();
const dragging = ref(false);
let dragDepth = 0;

// 首次登录（mustChangePassword=true）强提醒：强制弹出改密弹窗，修改前不可关闭
watch(
  () => auth.user?.mustChangePassword,
  (mustChange) => {
    if (mustChange) {
      passwordChangeForced.value = true;
      passwordDialogVisible.value = true;
    } else if (passwordChangeForced.value) {
      passwordChangeForced.value = false;
    }
  },
  { immediate: true },
);

function openChangePassword(): void {
  passwordChangeForced.value = false;
  passwordDialogVisible.value = true;
}

async function onLogout(): Promise<void> {
  await auth.logout();
  await router.replace('/login');
}

// ---- 上传：选择文件 / 全页拖拽（T5-4，F-21） ----
function pickFiles(): void {
  fileInputRef.value?.click();
}

function onFileChange(event: Event): void {
  const input = event.target as HTMLInputElement;
  if (input.files && input.files.length > 0) {
    upload.addFiles(input.files);
  }
  input.value = '';
}

function hasFiles(event: DragEvent): boolean {
  const types = event.dataTransfer?.types;
  if (!types) return false;
  return Array.from(types).includes('Files');
}

function onDragEnter(event: DragEvent): void {
  if (!hasFiles(event)) return;
  event.preventDefault();
  dragDepth += 1;
  dragging.value = true;
}

function onDragOver(event: DragEvent): void {
  if (!hasFiles(event)) return;
  event.preventDefault();
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
}

function onDragLeave(event: DragEvent): void {
  if (!hasFiles(event)) return;
  dragDepth = Math.max(0, dragDepth - 1);
  if (dragDepth === 0) dragging.value = false;
}

function onDrop(event: DragEvent): void {
  if (!hasFiles(event)) return;
  event.preventDefault();
  dragDepth = 0;
  dragging.value = false;
  const files = event.dataTransfer?.files;
  if (files && files.length > 0) {
    upload.addFiles(files);
  }
}

onMounted(() => {
  upload.init();
  window.addEventListener('dragenter', onDragEnter);
  window.addEventListener('dragover', onDragOver);
  window.addEventListener('dragleave', onDragLeave);
  window.addEventListener('drop', onDrop);
});

onBeforeUnmount(() => {
  window.removeEventListener('dragenter', onDragEnter);
  window.removeEventListener('dragover', onDragOver);
  window.removeEventListener('dragleave', onDragLeave);
  window.removeEventListener('drop', onDrop);
});
</script>

<template>
  <el-container class="main-layout">
    <el-aside width="200px" class="main-aside">
      <div class="logo">
        <span class="logo-mark">
          <el-icon :size="17"><Folder /></el-icon>
        </span>
        <span class="logo-text">arkiv</span>
      </div>
      <el-menu :default-active="$route.path" router class="side-menu">
        <el-menu-item index="/">
          <el-icon><Document /></el-icon>
          <span>文件列表</span>
        </el-menu-item>
        <!-- 仅超管可见（真正的防线在服务端 T3-1） -->
        <el-menu-item v-if="auth.isSuperAdmin" index="/users">
          <el-icon><UserFilled /></el-icon>
          <span>用户管理</span>
        </el-menu-item>
      </el-menu>
    </el-aside>
    <el-container>
      <el-header class="main-header">
        <div class="header-right">
          <ThemeSwitch />
          <el-button type="primary" size="small" @click="pickFiles">
            <el-icon><Upload /></el-icon>
            上传
          </el-button>
          <input
            ref="fileInputRef"
            class="hidden-file-input"
            type="file"
            multiple
            aria-label="选择上传文件"
            @change="onFileChange"
          />
          <el-dropdown>
            <span class="user-name">
              {{ auth.user?.username ?? '未登录' }}
              <el-icon><ArrowDown /></el-icon>
            </span>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item @click="openChangePassword">修改密码</el-dropdown-item>
                <el-dropdown-item @click="onLogout">退出登录</el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
        </div>
      </el-header>
      <el-main :class="{ 'main-with-upload-panel': upload.files.length > 0 }">
        <router-view />
      </el-main>
    </el-container>

    <!-- 全页拖拽区（拖入即加入上传队列） -->
    <div v-if="dragging" class="drop-overlay">
      <div class="drop-overlay-inner">松开鼠标即可上传文件</div>
    </div>

    <UploadPanel />
  </el-container>
  <ChangePasswordDialog v-model="passwordDialogVisible" :forced="passwordChangeForced" />
</template>

<style scoped>
.main-layout {
  height: 100%;
}
.main-aside {
  background-color: var(--app-aside-bg);
  border-right: 1px solid var(--app-border);
  transition: background-color 0.3s ease, border-color 0.3s ease;
}
.logo {
  height: 60px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
}
.logo-mark {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: 8px;
  color: #fff;
  background: var(--app-logo-gradient);
}
.logo-text {
  font-size: 20px;
  font-weight: 700;
  letter-spacing: 0.03em;
  background: var(--app-logo-gradient);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
}
.side-menu {
  border-right: none;
  background-color: transparent;
}
.side-menu :deep(.el-menu-item) {
  margin: 4px 10px;
  border-radius: 8px;
  height: 44px;
}
.side-menu :deep(.el-menu-item.is-active) {
  background: var(--el-color-primary-light-9);
}
.main-header {
  background-color: var(--app-header-bg);
  backdrop-filter: blur(8px);
  border-bottom: 1px solid var(--app-border);
  display: flex;
  align-items: center;
  justify-content: flex-end;
  transition: background-color 0.3s ease, border-color 0.3s ease;
}
/* 上传面板显示时给主内容区让出右侧空间，避免浮层面板遮挡表格操作列 */
.main-with-upload-panel {
  padding-right: 400px;
}
.header-right {
  display: flex;
  align-items: center;
  gap: 14px;
}
.hidden-file-input {
  display: none;
}
.user-name {
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--app-text);
}
.drop-overlay {
  position: fixed;
  inset: 0;
  z-index: 2000;
  background: var(--app-login-glow-a);
  border: 2px dashed var(--el-color-primary);
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: none;
}
.drop-overlay-inner {
  font-size: 20px;
  font-weight: 600;
  color: var(--el-color-primary);
  background: var(--app-card-bg);
  padding: 16px 32px;
  border-radius: 10px;
  box-shadow: var(--app-shadow-float);
}
</style>
