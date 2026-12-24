import { createApp } from 'vue';
import { createPinia } from 'pinia';
import * as ElementPlusIconsVue from '@element-plus/icons-vue';
import App from './App.vue';
import { router } from './router';
import { applyThemeClass, currentTheme } from './theme/theme';
// Element Plus 暗色变量（挂 .dark 生效）；先引入，再由 theme.css 的自定义暗色调色板覆盖
import 'element-plus/theme-chalk/dark/css-vars.css';
import './theme/theme.css';

// index.html 内联脚本已提前恢复主题避免闪烁，这里再同步一次确保状态一致
applyThemeClass(currentTheme.value);

const app = createApp(App);

app.use(createPinia());
app.use(router);

// 图标全局注册（Element Plus 官方按需方案之一，图标体积小）
for (const [key, component] of Object.entries(ElementPlusIconsVue)) {
  app.component(key, component);
}

app.mount('#app');
