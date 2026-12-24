<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import type { Component } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import 'element-plus/theme-chalk/el-message-box.css';
import 'element-plus/theme-chalk/el-overlay.css';
import { Document as DocumentIcon, Files, Picture, Search, VideoPlay } from '@element-plus/icons-vue';
import * as filesApi from '../api/files';
import { downloadUrl } from '../api/files';
import type { FileCategory, FileListItem } from '../api/files';
import FilePreviewDialog from '../components/FilePreviewDialog.vue';
import { fileEvents } from '../utils/events';
import { formatBytes, formatDateTime } from '../utils/format';

type SortField = 'createdAt' | 'displayName' | 'size';
type TypeFilter = 'all' | 'image' | 'video' | 'pdf' | 'other';

const loading = ref(false);
const files = ref<FileListItem[]>([]);
const total = ref(0);
const query = reactive({
  page: 1,
  pageSize: 20,
  sort: 'createdAt' as SortField,
  order: 'desc' as 'asc' | 'desc',
  type: 'all' as TypeFilter,
  keyword: '',
});
const searchInput = ref('');
let searchTimer: ReturnType<typeof setTimeout> | null = null;
let pollTimer: ReturnType<typeof setInterval> | null = null;
let unsubscribeUploaded: (() => void) | null = null;

const hasFiles = computed(() => files.value.length > 0);

async function fetchFiles(options: { silent?: boolean } = {}): Promise<void> {
  if (!options.silent) loading.value = true;
  try {
    const result = await filesApi.listFiles({
      page: query.page,
      pageSize: query.pageSize,
      sort: query.sort,
      order: query.order,
      type: query.type,
      keyword: query.keyword.trim() || undefined,
    });
    files.value = result.list;
    total.value = result.total;
  } catch {
    // 列表接口 silent：错误不弹全局提示（轮询失败不打扰）
  } finally {
    if (!options.silent) loading.value = false;
  }
}

// ---- 列头排序（对应接口 sort/order，服务端排序） ----
interface SortChangeParams {
  prop: string | null;
  order: 'ascending' | 'descending' | null;
}
function onSortChange({ prop, order }: SortChangeParams): void {
  if (!prop || !order) {
    query.sort = 'createdAt';
    query.order = 'desc';
  } else if (prop === 'createdAt' || prop === 'displayName' || prop === 'size') {
    query.sort = prop;
    query.order = order === 'ascending' ? 'asc' : 'desc';
  }
  query.page = 1;
  void fetchFiles();
}

// ---- 分页 ----
function onPageChange(): void {
  void fetchFiles();
}
function onPageSizeChange(): void {
  query.page = 1;
  void fetchFiles();
}

// ---- 类型筛选（F-55） ----
function onTypeChange(): void {
  query.page = 1;
  void fetchFiles();
}

// ---- 搜索（F-56）：防抖 300ms + Enter 立即触发 ----
function scheduleSearch(): void {
  if (searchTimer) clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    applySearch();
  }, 300);
}
function applySearch(): void {
  if (searchTimer) {
    clearTimeout(searchTimer);
    searchTimer = null;
  }
  const keyword = searchInput.value.trim();
  if (keyword === query.keyword) return;
  query.keyword = keyword;
  query.page = 1;
  void fetchFiles();
}

// ---- 自动刷新（T6-4/F-54）：上传完成事件立即刷新 + 30s 可见性轮询 ----
function startPolling(): void {
  if (pollTimer) return;
  pollTimer = setInterval(() => {
    if (document.visibilityState === 'visible') {
      void fetchFiles({ silent: true });
    }
  }, 30_000);
}
function stopPolling(): void {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
}
function onVisibilityChange(): void {
  if (document.visibilityState === 'visible') {
    void fetchFiles({ silent: true });
    startPolling();
  } else {
    stopPolling();
  }
}

// ---- 操作列 ----
// 预览（M7）：PDF/图片/视频打开预览弹窗；其余格式提示不支持并提供下载（F-65），不发无效请求
const previewVisible = ref(false);
const previewFile = ref<FileListItem | null>(null);
const imageFiles = computed(() => files.value.filter((item) => item.category === 'IMAGE'));

const PREVIEWABLE: FileCategory[] = ['PDF', 'IMAGE', 'VIDEO'];
async function onPreview(row: FileListItem): Promise<void> {
  if (PREVIEWABLE.includes(row.category)) {
    previewFile.value = row;
    previewVisible.value = true;
    return;
  }
  try {
    await ElMessageBox.confirm('该格式暂不支持在线预览', '提示', {
      confirmButtonText: '下载',
      cancelButtonText: '关闭',
      type: 'info',
    });
    // 走浏览器下载（Content-Disposition: attachment，不跳页）
    window.location.href = downloadUrl(row.id);
  } catch {
    // 点击关闭
  }
}
// ---- 删除（M8，F-80/F-82）：确认后删除不可恢复；批量删除逐个处理返回明细 ----
const selectedIds = ref<number[]>([]);
function onSelectionChange(rows: Record<PropertyKey, unknown>[]): void {
  selectedIds.value = rows.map((row) => asFile(row).id);
}

async function refreshAfterDelete(): Promise<void> {
  await fetchFiles();
  // 当前页删除后为空且还有数据时回退一页
  if (files.value.length === 0 && query.page > 1 && total.value > 0) {
    query.page -= 1;
    await fetchFiles();
  }
}

async function onDelete(row: FileListItem): Promise<void> {
  try {
    await ElMessageBox.confirm(`确定要删除「${row.displayName}」吗？删除后不可恢复！`, '删除文件', {
      type: 'warning',
      confirmButtonText: '删除',
      cancelButtonText: '取消',
    });
  } catch {
    return; // 取消
  }
  try {
    await filesApi.deleteFile(row.id);
    ElMessage.success('已删除');
    await refreshAfterDelete();
  } catch {
    // 错误提示由 axios 拦截器统一处理
  }
}

async function onBatchDelete(): Promise<void> {
  if (selectedIds.value.length === 0) return;
  const ids = [...selectedIds.value];
  try {
    await ElMessageBox.confirm(`确定要删除选中的 ${ids.length} 个文件吗？删除后不可恢复！`, '批量删除', {
      type: 'warning',
      confirmButtonText: '删除',
      cancelButtonText: '取消',
    });
  } catch {
    return; // 取消
  }
  try {
    const result = await filesApi.batchDeleteFiles(ids);
    if (result.success.length > 0) {
      ElMessage.success(`已删除 ${result.success.length} 个文件`);
    }
    if (result.failed.length > 0) {
      const detail = result.failed.map((item) => `#${item.id}：${item.message}`).join('；');
      ElMessage.warning(`${result.failed.length} 个文件删除失败（${detail}）`);
    }
    selectedIds.value = [];
    await refreshAfterDelete();
  } catch {
    // 错误提示由 axios 拦截器统一处理
  }
}

// ---- 表格 slot 的 row 是 DefaultRow（Record<PropertyKey, unknown>），统一收窄 ----
function asFile(row: Record<PropertyKey, unknown>): FileListItem {
  return row as unknown as FileListItem;
}
function categoryIcon(category: FileCategory): Component {
  switch (category) {
    case 'IMAGE':
      return Picture;
    case 'VIDEO':
      return VideoPlay;
    case 'PDF':
      return DocumentIcon;
    default:
      return Files;
  }
}

onMounted(() => {
  void fetchFiles();
  if (document.visibilityState === 'visible') startPolling();
  document.addEventListener('visibilitychange', onVisibilityChange);
  // T6-4/T5-5：上传合并校验通过后列表自动出现新文件
  unsubscribeUploaded = fileEvents.on('file-uploaded', () => {
    void fetchFiles({ silent: true });
  });
});

onBeforeUnmount(() => {
  stopPolling();
  document.removeEventListener('visibilitychange', onVisibilityChange);
  unsubscribeUploaded?.();
  unsubscribeUploaded = null;
  if (searchTimer) clearTimeout(searchTimer);
});
</script>

<template>
  <div class="file-list">
    <div class="toolbar">
      <h2>文件列表</h2>
      <div class="toolbar-right">
        <el-radio-group v-model="query.type" @change="onTypeChange">
          <el-radio-button value="all">全部</el-radio-button>
          <el-radio-button value="image">图片</el-radio-button>
          <el-radio-button value="video">视频</el-radio-button>
          <el-radio-button value="pdf">PDF</el-radio-button>
          <el-radio-button value="other">其他</el-radio-button>
        </el-radio-group>
        <el-input
          v-model="searchInput"
          class="search-input"
          placeholder="搜索文件名"
          clearable
          @input="scheduleSearch"
          @keyup.enter="applySearch"
          @clear="applySearch"
        >
          <template #prefix>
            <el-icon><Search /></el-icon>
          </template>
        </el-input>
        <el-button type="danger" plain :disabled="selectedIds.length === 0" @click="onBatchDelete">
          批量删除{{ selectedIds.length > 0 ? `（${selectedIds.length}）` : '' }}
        </el-button>
      </div>
    </div>

    <el-table
      v-loading="loading"
      :data="files"
      row-key="id"
      :default-sort="{ prop: 'createdAt', order: 'descending' }"
      @sort-change="onSortChange"
      @selection-change="onSelectionChange"
    >
      <el-table-column type="selection" width="48" />
      <el-table-column prop="displayName" label="文件名" min-width="260" sortable="custom">
        <template #default="{ row }">
          <span class="file-name-cell">
            <el-icon class="type-icon" :size="18">
              <component :is="categoryIcon(asFile(row).category)" />
            </el-icon>
            <span class="file-name-text" :title="asFile(row).displayName">{{ asFile(row).displayName }}</span>
          </span>
        </template>
      </el-table-column>
      <el-table-column prop="size" label="大小" width="120" sortable="custom" align="right">
        <template #default="{ row }">{{ formatBytes(asFile(row).size) }}</template>
      </el-table-column>
      <el-table-column label="上传人" width="140">
        <template #default="{ row }">{{ asFile(row).uploaderUsername }}</template>
      </el-table-column>
      <el-table-column prop="createdAt" label="上传时间" width="180" sortable="custom">
        <template #default="{ row }">{{ formatDateTime(asFile(row).createdAt) }}</template>
      </el-table-column>
      <el-table-column label="操作" width="200" fixed="right">
        <template #default="{ row }">
          <el-button link type="primary" @click="onPreview(asFile(row))">预览</el-button>
          <a class="download-link" :href="downloadUrl(asFile(row).id)">下载</a>
          <el-button link type="danger" @click="onDelete(asFile(row))">删除</el-button>
        </template>
      </el-table-column>
      <template #empty>
        <el-empty :description="hasFiles ? '暂无数据' : '暂无文件，点击右上角「上传」或拖拽文件到页面即可上传'" />
      </template>
    </el-table>

    <div class="pagination">
      <el-pagination
        v-model:current-page="query.page"
        v-model:page-size="query.pageSize"
        :total="total"
        :page-sizes="[10, 20, 50, 100]"
        layout="total, sizes, prev, pager, next, jumper"
        background
        @current-change="onPageChange"
        @size-change="onPageSizeChange"
      />
    </div>

    <FilePreviewDialog v-model="previewVisible" :file="previewFile" :image-files="imageFiles" />
  </div>
</template>

<style scoped>
.file-list :deep(.el-table) {
  --el-table-header-bg-color: var(--el-fill-color-light);
  --el-table-header-text-color: var(--app-text-secondary);
  --el-table-border-color: var(--app-border-soft);
  --el-table-row-hover-bg-color: var(--el-color-primary-light-9);
  border: 1px solid var(--app-border);
  border-radius: 12px;
  box-shadow: var(--app-shadow);
  overflow: hidden;
}
.toolbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
  margin-bottom: 16px;
}
.toolbar h2 {
  margin: 0;
  font-size: 20px;
  color: var(--app-text);
}
.toolbar-right {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}
.search-input {
  width: 220px;
}
.file-name-cell {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  max-width: 100%;
}
.type-icon {
  color: var(--el-color-primary);
  flex-shrink: 0;
}
.file-name-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.download-link {
  color: var(--el-color-primary);
  text-decoration: none;
  font-size: 13px;
  margin: 0 8px;
}
.download-link:hover {
  color: var(--el-color-primary-light-3);
}
.pagination {
  margin-top: 16px;
  display: flex;
  justify-content: flex-end;
}
</style>
