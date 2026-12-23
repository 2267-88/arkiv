<script setup lang="ts">
import { onMounted } from 'vue';
import { useUploadStore } from '../stores/upload';
import type { UploadItem } from '../stores/upload';

const upload = useUploadStore();

onMounted(() => upload.init());

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '-';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let index = -1;
  do {
    value /= 1024;
    index += 1;
  } while (value >= 1024 && index < units.length - 1);
  return `${value >= 100 ? Math.round(value) : Math.round(value * 10) / 10} ${units[index]}`;
}

function formatEta(seconds: number): string {
  if (seconds < 60) return `${seconds} 秒`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} 分 ${seconds % 60} 秒`;
  return `${Math.floor(minutes / 60)} 小时 ${minutes % 60} 分`;
}

function percent(item: UploadItem): number {
  if (item.status === 'hashing') return Math.min(100, Math.floor(item.hashProgress));
  if (item.status === 'completed') return 100;
  return Math.max(0, Math.floor(item.progress));
}

function statusText(item: UploadItem): string {
  switch (item.status) {
    case 'queued':
      return '排队中';
    case 'hashing':
      return '校验中';
    case 'uploading':
      return '上传中';
    case 'paused':
      return '已暂停';
    case 'failed':
      return '失败';
    case 'merging':
      return '合并中';
    case 'completed':
      return '完成';
    default:
      return '';
  }
}

function statusTagType(item: UploadItem): 'primary' | 'warning' | 'success' | 'danger' | 'info' {
  switch (item.status) {
    case 'uploading':
      return 'primary';
    case 'hashing':
    case 'merging':
    case 'paused':
      return 'warning';
    case 'failed':
      return 'danger';
    case 'completed':
      return 'success';
    default:
      return 'info';
  }
}

function progressStatus(item: UploadItem): 'success' | 'exception' | 'warning' | undefined {
  if (item.status === 'completed') return 'success';
  if (item.status === 'failed') return 'exception';
  if (item.status === 'paused') return 'warning';
  return undefined;
}
</script>

<template>
  <div v-if="upload.files.length > 0" class="upload-panel">
    <div class="panel-header">
      <span class="panel-title">上传列表（{{ upload.files.length }}）</span>
      <el-button link type="primary" size="small" @click="upload.clearCompleted()">清除已完成</el-button>
    </div>
    <div class="panel-body">
      <div v-for="item in upload.files" :key="item.id" class="upload-row">
        <div class="row-top">
          <span class="file-name" :title="item.fileName">{{ item.fileName }}</span>
          <el-tag :type="statusTagType(item)" size="small" disable-transitions>{{ statusText(item) }}</el-tag>
        </div>
        <el-progress :percentage="percent(item)" :stroke-width="6" :status="progressStatus(item)" />
        <div class="row-meta">
          <template v-if="item.status === 'queued'">{{ formatBytes(item.size) }}</template>
          <template v-else-if="item.status === 'hashing'">已校验 {{ item.hashProgress }}%</template>
          <template v-else-if="item.status === 'uploading'">
            {{ formatBytes(item.uploadedBytes) }} / {{ formatBytes(item.size) }}
            <template v-if="item.speed > 0"> · {{ formatBytes(item.speed) }}/s</template>
            <template v-if="item.etaSeconds != null"> · 剩余 {{ formatEta(item.etaSeconds) }}</template>
          </template>
          <template v-else-if="item.status === 'merging'">正在合并校验…</template>
          <template v-else-if="item.status === 'paused'">
            {{ formatBytes(item.uploadedBytes) }} / {{ formatBytes(item.size) }}
          </template>
          <template v-else>{{ formatBytes(item.size) }}</template>
        </div>
        <div v-if="item.error" class="row-error">{{ item.error }}</div>
        <div class="row-buttons">
          <template v-if="item.status === 'queued'">
            <el-button link type="danger" size="small" @click="upload.cancel(item.id)">移除</el-button>
          </template>
          <template v-else-if="item.status === 'hashing' || item.status === 'uploading'">
            <el-button link type="primary" size="small" @click="upload.pause(item.id)">暂停</el-button>
            <el-button link type="danger" size="small" @click="upload.cancel(item.id)">取消</el-button>
          </template>
          <template v-else-if="item.status === 'paused' || item.status === 'failed'">
            <el-button link type="primary" size="small" @click="upload.resume(item.id)">继续</el-button>
            <el-button link type="danger" size="small" @click="upload.cancel(item.id)">取消</el-button>
          </template>
          <template v-else-if="item.status === 'completed'">
            <el-button link type="info" size="small" @click="upload.remove(item.id)">移除</el-button>
          </template>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.upload-panel {
  position: fixed;
  top: 68px;
  right: 16px;
  width: 380px;
  max-height: calc(100vh - 100px);
  display: flex;
  flex-direction: column;
  background: #fff;
  border: 1px solid #e4e7ed;
  border-radius: 8px;
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.12);
  z-index: 1500;
}
.panel-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 14px;
  border-bottom: 1px solid #ebeef5;
}
.panel-title {
  font-weight: 600;
  font-size: 14px;
  color: #303133;
}
.panel-body {
  overflow-y: auto;
  padding: 8px 14px 12px;
}
.upload-row {
  padding: 8px 0;
  border-bottom: 1px solid #f2f6fc;
}
.upload-row:last-child {
  border-bottom: none;
}
.row-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 6px;
}
.file-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 13px;
  color: #303133;
}
.row-meta {
  margin-top: 4px;
  font-size: 12px;
  color: #606266;
  min-height: 16px;
}
.row-error {
  margin-top: 4px;
  font-size: 12px;
  color: #f56c6c;
  word-break: break-all;
}
.row-buttons {
  margin-top: 4px;
  display: flex;
  justify-content: flex-end;
  gap: 4px;
}
</style>
