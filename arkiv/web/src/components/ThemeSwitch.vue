<script setup lang="ts">
import { Check } from '@element-plus/icons-vue';
import { useTheme, type ThemeName } from '../theme/theme';

const { current, themes, setTheme } = useTheme();

function onCommand(theme: string): void {
  setTheme(theme as ThemeName);
}
</script>

<template>
  <el-dropdown trigger="click" @command="onCommand">
    <span class="theme-trigger" title="切换主题（浅色 / 暖色 / 暗色）">
      <el-icon :size="18"><component :is="themes.find((t) => t.name === current)?.icon" /></el-icon>
    </span>
    <template #dropdown>
      <el-dropdown-menu class="theme-menu">
        <el-dropdown-item v-for="t in themes" :key="t.name" :command="t.name" class="theme-option">
          <el-icon class="theme-option-icon"><component :is="t.icon" /></el-icon>
          <span class="theme-option-text">
            <span class="theme-option-label">{{ t.label }}</span>
            <span class="theme-option-desc">{{ t.desc }}</span>
          </span>
          <el-icon v-if="current === t.name" class="theme-option-check"><Check /></el-icon>
        </el-dropdown-item>
      </el-dropdown-menu>
    </template>
  </el-dropdown>
</template>

<style scoped>
.theme-trigger {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border-radius: 8px;
  cursor: pointer;
  color: var(--app-text-secondary);
  transition: background-color 0.2s ease, color 0.2s ease;
  outline: none;
}
.theme-trigger:hover {
  background: var(--app-border-soft);
  color: var(--app-text);
}
</style>

<!-- 下拉面板挂到 body：用全局样式（浅/暖/暗三态都由 EP 变量 + 自定义变量覆盖） -->
<style>
.theme-menu {
  min-width: 200px;
}
.theme-option {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 8px 12px;
}
.theme-option-icon {
  margin-right: 8px;
  font-size: 16px;
}
.theme-option-text {
  display: flex;
  flex-direction: column;
  line-height: 1.35;
  flex: 1;
}
.theme-option-label {
  font-size: 13px;
  font-weight: 600;
}
.theme-option-desc {
  font-size: 11px;
  color: var(--app-text-muted);
}
.theme-option-check {
  color: var(--el-color-primary);
}
</style>
