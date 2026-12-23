<script setup lang="ts">
import { reactive, ref, watch } from 'vue';
import { ElMessage } from 'element-plus';
import type { FormInstance, FormRules } from 'element-plus';
import * as authApi from '../api/auth';
import { useAuthStore } from '../stores/auth';

const props = defineProps<{
  modelValue: boolean;
  /** 首次登录强制修改初始密码：不可关闭弹窗 */
  forced?: boolean;
}>();
const emit = defineEmits<{ 'update:modelValue': [value: boolean] }>();

const auth = useAuthStore();
const formRef = ref<FormInstance>();
const submitting = ref(false);
const form = reactive({ oldPassword: '', newPassword: '', confirmPassword: '' });

const rules: FormRules = {
  oldPassword: [{ required: true, message: '请输入原密码', trigger: 'blur' }],
  newPassword: [
    { required: true, message: '请输入新密码', trigger: 'blur' },
    { min: 8, message: '密码至少 8 位', trigger: 'blur' },
  ],
  confirmPassword: [
    { required: true, message: '请再次输入新密码', trigger: 'blur' },
    {
      validator: (_rule, value, callback) => {
        if (value !== form.newPassword) callback(new Error('两次输入的密码不一致'));
        else callback();
      },
      trigger: 'blur',
    },
  ],
};

watch(
  () => props.modelValue,
  (visible) => {
    if (visible) {
      form.oldPassword = '';
      form.newPassword = '';
      form.confirmPassword = '';
      formRef.value?.clearValidate();
    }
  },
);

function onVisibleChange(visible: boolean): void {
  if (!visible && props.forced) return; // 强制模式下禁止关闭
  emit('update:modelValue', visible);
}

async function onSubmit(): Promise<void> {
  if (!formRef.value) return;
  const valid = await formRef.value.validate().catch(() => false);
  if (!valid) return;
  submitting.value = true;
  try {
    await authApi.changePassword(form.oldPassword, form.newPassword);
    ElMessage.success('密码修改成功');
    auth.markPasswordChanged();
    emit('update:modelValue', false);
  } catch {
    // 错误提示由 axios 拦截器统一处理（如“原密码错误”“密码至少 8 位”）
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <el-dialog
    :model-value="modelValue"
    :title="forced ? '请修改初始密码' : '修改密码'"
    width="440px"
    :show-close="!forced"
    :close-on-click-modal="!forced"
    :close-on-press-escape="!forced"
    @update:model-value="onVisibleChange"
  >
    <el-alert
      v-if="forced"
      class="pwd-alert"
      type="warning"
      :closable="false"
      show-icon
      title="首次登录请先修改初始密码后再使用系统"
    />
    <el-form ref="formRef" :model="form" :rules="rules" label-width="92px" @submit.prevent="onSubmit">
      <el-form-item label="原密码" prop="oldPassword">
        <el-input v-model="form.oldPassword" type="password" show-password autocomplete="current-password" />
      </el-form-item>
      <el-form-item label="新密码" prop="newPassword">
        <el-input
          v-model="form.newPassword"
          type="password"
          show-password
          autocomplete="new-password"
          placeholder="至少 8 位"
        />
      </el-form-item>
      <el-form-item label="确认新密码" prop="confirmPassword">
        <el-input v-model="form.confirmPassword" type="password" show-password autocomplete="new-password" />
      </el-form-item>
    </el-form>
    <template #footer>
      <el-button v-if="!forced" @click="emit('update:modelValue', false)">取消</el-button>
      <el-button type="primary" :loading="submitting" @click="onSubmit">确定</el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.pwd-alert {
  margin-bottom: 16px;
}
</style>
