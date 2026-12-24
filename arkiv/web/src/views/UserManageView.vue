<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import type { FormInstance, FormRules } from 'element-plus';
import 'element-plus/theme-chalk/el-message-box.css';
import 'element-plus/theme-chalk/el-overlay.css';
import * as usersApi from '../api/users';
import type { UserItem } from '../api/users';

const loading = ref(false);
const users = ref<UserItem[]>([]);

async function loadUsers(): Promise<void> {
  loading.value = true;
  try {
    users.value = await usersApi.listUsers();
  } catch {
    // 错误提示由 axios 拦截器统一处理
  } finally {
    loading.value = false;
  }
}

onMounted(loadUsers);

// ---- 新增用户 ----
const createVisible = ref(false);
const createSubmitting = ref(false);
const createFormRef = ref<FormInstance>();
const createForm = reactive({ username: '', password: '' });
const createRules: FormRules = {
  username: [{ required: true, message: '请输入用户名', trigger: 'blur' }],
  password: [
    { required: true, message: '请输入初始密码', trigger: 'blur' },
    { min: 8, message: '密码至少 8 位', trigger: 'blur' },
  ],
};

function openCreate(): void {
  createForm.username = '';
  createForm.password = '';
  createVisible.value = true;
  createFormRef.value?.clearValidate();
}

async function submitCreate(): Promise<void> {
  if (!createFormRef.value) return;
  const valid = await createFormRef.value.validate().catch(() => false);
  if (!valid) return;
  createSubmitting.value = true;
  try {
    await usersApi.createUser(createForm.username.trim(), createForm.password);
    ElMessage.success('新增用户成功');
    createVisible.value = false;
    await loadUsers();
  } catch {
    // 拦截器已提示（如用户名已存在）
  } finally {
    createSubmitting.value = false;
  }
}

// ---- 重置密码 ----
const resetVisible = ref(false);
const resetSubmitting = ref(false);
const resetFormRef = ref<FormInstance>();
const resetTarget = ref<UserItem | null>(null);
const resetForm = reactive({ password: '' });
const resetRules: FormRules = {
  password: [
    { required: true, message: '请输入新密码', trigger: 'blur' },
    { min: 8, message: '密码至少 8 位', trigger: 'blur' },
  ],
};

// el-table 插槽的 row 类型是 DefaultRow（Record<PropertyKey, any>），这里接受宽松类型再收窄为 UserItem
type TableRow = Record<PropertyKey, unknown>;

function openReset(row: TableRow): void {
  resetTarget.value = row as unknown as UserItem;
  resetForm.password = '';
  resetVisible.value = true;
  resetFormRef.value?.clearValidate();
}

async function submitReset(): Promise<void> {
  if (!resetFormRef.value || !resetTarget.value) return;
  const valid = await resetFormRef.value.validate().catch(() => false);
  if (!valid) return;
  resetSubmitting.value = true;
  try {
    await usersApi.resetUserPassword(resetTarget.value.id, resetForm.password);
    ElMessage.success('密码已重置，该用户需用新密码登录');
    resetVisible.value = false;
  } catch {
    // 拦截器已提示
  } finally {
    resetSubmitting.value = false;
  }
}

// ---- 禁用 / 启用 ----
async function toggleStatus(row: TableRow): Promise<void> {
  const target = row as unknown as UserItem;
  const disabling = target.status === 'ACTIVE';
  const actionText = disabling ? '禁用' : '启用';
  const message = disabling
    ? `禁用后 ${target.username} 将立即退出其登录且无法再登录，确认禁用吗？`
    : `确认启用用户 ${target.username} 吗？`;
  try {
    await ElMessageBox.confirm(message, `${actionText}用户`, {
      confirmButtonText: actionText,
      cancelButtonText: '取消',
      type: disabling ? 'warning' : 'info',
    });
  } catch {
    return; // 用户取消
  }
  try {
    await usersApi.updateUserStatus(target.id, disabling ? 'DISABLED' : 'ACTIVE');
    ElMessage.success(`已${actionText}`);
    await loadUsers();
  } catch {
    // 拦截器已提示
  }
}

function formatDateTime(value: string): string {
  return new Date(value).toLocaleString('zh-CN', { hour12: false });
}
</script>

<template>
  <div class="user-manage">
    <div class="toolbar">
      <h2>用户管理</h2>
      <el-button type="primary" @click="openCreate">
        <el-icon><Plus /></el-icon>
        新增用户
      </el-button>
    </div>

    <el-table v-loading="loading" :data="users" border stripe>
      <el-table-column prop="username" label="用户名" min-width="140" />
      <el-table-column label="角色" width="130">
        <template #default="{ row }">
          <el-tag :type="row.role === 'SUPER_ADMIN' ? 'warning' : 'info'">
            {{ row.role === 'SUPER_ADMIN' ? '超级管理员' : '子管理员' }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="状态" width="100">
        <template #default="{ row }">
          <el-tag :type="row.status === 'ACTIVE' ? 'success' : 'danger'">
            {{ row.status === 'ACTIVE' ? '正常' : '已禁用' }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="创建时间" min-width="180">
        <template #default="{ row }">
          {{ formatDateTime(row.createdAt) }}
        </template>
      </el-table-column>
      <el-table-column label="操作" width="200" fixed="right">
        <template #default="{ row }">
          <template v-if="row.role === 'SUPER_ADMIN'">
            <span class="muted">—</span>
          </template>
          <template v-else>
            <el-button link type="primary" @click="openReset(row)">重置密码</el-button>
            <el-button v-if="row.status === 'ACTIVE'" link type="danger" @click="toggleStatus(row)">禁用</el-button>
            <el-button v-else link type="success" @click="toggleStatus(row)">启用</el-button>
          </template>
        </template>
      </el-table-column>
    </el-table>

    <el-dialog v-model="createVisible" title="新增用户" width="420px">
      <el-form
        ref="createFormRef"
        :model="createForm"
        :rules="createRules"
        label-width="90px"
        @submit.prevent="submitCreate"
      >
        <el-form-item label="用户名" prop="username">
          <el-input v-model="createForm.username" placeholder="请输入用户名" maxlength="50" />
        </el-form-item>
        <el-form-item label="初始密码" prop="password">
          <el-input
            v-model="createForm.password"
            type="password"
            show-password
            placeholder="至少 8 位"
            autocomplete="new-password"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="createVisible = false">取消</el-button>
        <el-button type="primary" :loading="createSubmitting" @click="submitCreate">确定</el-button>
      </template>
    </el-dialog>

    <el-dialog
      v-model="resetVisible"
      :title="`重置密码${resetTarget ? ' - ' + resetTarget.username : ''}`"
      width="420px"
    >
      <el-form
        ref="resetFormRef"
        :model="resetForm"
        :rules="resetRules"
        label-width="90px"
        @submit.prevent="submitReset"
      >
        <el-form-item label="新密码" prop="password">
          <el-input
            v-model="resetForm.password"
            type="password"
            show-password
            placeholder="至少 8 位"
            autocomplete="new-password"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="resetVisible = false">取消</el-button>
        <el-button type="primary" :loading="resetSubmitting" @click="submitReset">确定</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.toolbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 16px;
}
.toolbar h2 {
  margin: 0;
  font-size: 20px;
  color: var(--app-text);
}
.muted {
  color: var(--app-text-muted);
}
</style>
