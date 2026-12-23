<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import ChangePasswordDialog from '../components/ChangePasswordDialog.vue';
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
      <div class="logo">arkiv</div>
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
  background-color: #fff;
  border-right: 1px solid #e4e7ed;
}
.logo {
  height: 60px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 22px;
  font-weight: 700;
  color: #409eff;
}
.side-menu {
  border-right: none;
}
.main-header {
  background-color: #fff;
  border-bottom: 1px solid #e4e7ed;
  display: flex;
  align-items: center;
  justify-content: flex-end;
}
/* 上传面板显示时给主内容区让出右侧空间，避免浮层面板遮挡表格操作列 */
.main-with-upload-panel {
  padding-right: 400px;
}
.header-right {
  display: flex;
  align-items: center;
  gap: 16px;
}
.hidden-file-input {
  display: none;
}
.user-name {
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: #303133;
}
.drop-overlay {
  position: fixed;
  inset: 0;
  z-index: 2000;
  background: rgba(64, 158, 255, 0.12);
  border: 2px dashed #409eff;
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: none;
}
.drop-overlay-inner {
  font-size: 20px;
  font-weight: 600;
  color: #409eff;
  background: #fff;
  padding: 16px 32px;
  border-radius: 8px;
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.12);
}
</style>
