<script setup lang="ts">
import { ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import ChangePasswordDialog from '../components/ChangePasswordDialog.vue';
import { useAuthStore } from '../stores/auth';

const auth = useAuthStore();
const router = useRouter();
const passwordDialogVisible = ref(false);
const passwordChangeForced = ref(false);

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
      <el-main>
        <router-view />
      </el-main>
    </el-container>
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
.user-name {
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: #303133;
}
</style>
