import { ref } from 'vue';
import type { Component } from 'vue';
import { Moon, Sunny, Sunset } from '@element-plus/icons-vue';

/** 三套主题：浅色（默认）/ 暖色 / 暗色 */
export type ThemeName = 'light' | 'warm' | 'dark';

const STORAGE_KEY = 'arkiv-theme';

export interface ThemeMeta {
  name: ThemeName;
  label: string;
  desc: string;
  icon: Component;
}

export const THEMES: ThemeMeta[] = [
  { name: 'light', label: '浅色', desc: '清爽白 · 日常办公', icon: Sunny },
  { name: 'warm', label: '暖色', desc: '奶茶陶土 · 温柔护眼', icon: Sunset },
  { name: 'dark', label: '暗色', desc: '深夜蓝黑 · 夜间使用', icon: Moon },
];

function isThemeName(value: unknown): value is ThemeName {
  return value === 'light' || value === 'warm' || value === 'dark';
}

function readSavedTheme(): ThemeName {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (isThemeName(saved)) return saved;
  } catch {
    /* 隐私模式等场景 localStorage 不可用，回退默认 */
  }
  return 'light';
}

/** 把主题落到 <html> class 上：theme-* 是自定义变量，dark 是 Element Plus 暗色变量钩子 */
export function applyThemeClass(theme: ThemeName): void {
  const root = document.documentElement;
  root.classList.remove('theme-light', 'theme-warm', 'theme-dark', 'dark');
  root.classList.add(`theme-${theme}`);
  if (theme === 'dark') root.classList.add('dark');
}

const current = ref<ThemeName>(readSavedTheme());
/** 当前主题（响应式） */
export const currentTheme = current;

/** 切换主题（带 300ms 颜色过渡动画 + 持久化到 localStorage） */
export function setTheme(theme: ThemeName): void {
  if (theme === current.value) return;
  current.value = theme;
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    /* 同上 */
  }
  const root = document.documentElement;
  root.classList.add('theme-animating');
  applyThemeClass(theme);
  window.setTimeout(() => root.classList.remove('theme-animating'), 320);
}

export function useTheme() {
  return { current, themes: THEMES, setTheme };
}
