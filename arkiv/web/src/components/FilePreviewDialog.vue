<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { VideoPlay } from '@element-plus/icons-vue';
import PdfPreview from './PdfPreview.vue';
import { downloadUrl, previewUrl } from '../api/files';
import type { FileListItem } from '../api/files';

const props = defineProps<{
  modelValue: boolean;
  file: FileListItem | null;
  /** 当前列表中的图片文件（图片预览内可左右切换） */
  imageFiles?: FileListItem[];
}>();
const emit = defineEmits<{ 'update:modelValue': [value: boolean] }>();

const visible = computed({
  get: () => props.modelValue,
  set: (value: boolean) => emit('update:modelValue', value),
});

// ---------------- 视频（T7-5） ----------------
const videoError = ref(false);
function onVideoError(): void {
  videoError.value = true;
}

// ---------------- 图片（T7-4） ----------------
const viewerRef = ref<HTMLDivElement>();
const imageIndex = ref(0);
const imgScale = ref(1);
const imgRotation = ref(0);
const naturalWidth = ref(0);
const naturalHeight = ref(0);

const imageList = computed<FileListItem[]>(() => {
  if (props.imageFiles && props.imageFiles.length > 0) return props.imageFiles;
  return props.file && props.file.category === 'IMAGE' ? [props.file] : [];
});
const currentImage = computed<FileListItem | null>(() => imageList.value[imageIndex.value] ?? null);

watch(
  () => [props.modelValue, props.file?.id] as const,
  ([open, fileId]) => {
    if (!open || fileId == null) return;
    videoError.value = false;
    const idx = imageList.value.findIndex((item) => item.id === fileId);
    imageIndex.value = idx >= 0 ? idx : 0;
    imgScale.value = 1;
    imgRotation.value = 0;
    naturalWidth.value = 0;
    naturalHeight.value = 0;
  },
  { immediate: true },
);

function onImageLoad(event: Event): void {
  const img = event.target as HTMLImageElement;
  naturalWidth.value = img.naturalWidth;
  naturalHeight.value = img.naturalHeight;
  fitImage();
}

function fitImage(): void {
  const stage = viewerRef.value;
  if (!stage || !naturalWidth.value || !naturalHeight.value) {
    imgScale.value = 1;
    return;
  }
  const rotated = imgRotation.value % 180 !== 0;
  const width = rotated ? naturalHeight.value : naturalWidth.value;
  const height = rotated ? naturalWidth.value : naturalHeight.value;
  const fit = Math.min((stage.clientWidth - 24) / width, (stage.clientHeight - 24) / height);
  imgScale.value = Math.min(4, Math.max(0.05, fit));
}

function zoomIn(): void {
  imgScale.value = Math.min(20, imgScale.value * 1.25);
}
function zoomOut(): void {
  imgScale.value = Math.max(0.05, imgScale.value / 1.25);
}
function rotateImage(): void {
  imgRotation.value = (imgRotation.value + 90) % 360;
}
function switchImage(delta: number): void {
  if (imageList.value.length <= 1) return;
  imageIndex.value = (imageIndex.value + delta + imageList.value.length) % imageList.value.length;
  imgScale.value = 1;
  imgRotation.value = 0;
  naturalWidth.value = 0;
  naturalHeight.value = 0;
}

function onClosed(): void {
  videoError.value = false;
}
</script>

<template>
  <el-dialog
    v-model="visible"
    fullscreen
    :show-close="false"
    :destroy-on-close="true"
    class="preview-dialog"
    append-to-body
    @closed="onClosed"
  >
    <template #header>
      <div class="preview-header">
        <span class="preview-title" :title="file?.displayName">{{ file?.displayName }}</span>
        <div class="preview-header-actions">
          <a v-if="file" class="preview-download-link" :href="downloadUrl(file.id)">下载</a>
          <el-button size="small" @click="visible = false">关闭</el-button>
        </div>
      </div>
    </template>

    <div v-if="file" class="preview-body">
      <!-- PDF 预览（T7-3） -->
      <PdfPreview v-if="file.category === 'PDF'" :key="file.id" :file-id="file.id" />

      <!-- 图片预览（T7-4）：缩放 / 旋转 / 适应窗口 / 多图切换 -->
      <div v-else-if="file.category === 'IMAGE'" class="image-preview">
        <div class="image-toolbar">
          <template v-if="imageList.length > 1">
            <el-button size="small" @click="switchImage(-1)">上一张</el-button>
            <span class="image-counter">{{ imageIndex + 1 }} / {{ imageList.length }}</span>
            <el-button size="small" @click="switchImage(1)">下一张</el-button>
            <el-divider direction="vertical" />
          </template>
          <el-button size="small" @click="zoomIn">＋ 放大</el-button>
          <el-button size="small" @click="zoomOut">－ 缩小</el-button>
          <el-button size="small" @click="rotateImage">旋转 90°</el-button>
          <el-button size="small" @click="fitImage">适应窗口</el-button>
          <span class="zoom-indicator">{{ Math.round(imgScale * 100) }}%</span>
        </div>
        <div ref="viewerRef" class="image-stage">
          <img
            v-if="currentImage"
            :key="currentImage.id"
            class="preview-image"
            :src="previewUrl(currentImage.id)"
            :alt="currentImage.displayName"
            :style="{ transform: `scale(${imgScale}) rotate(${imgRotation}deg)` }"
            draggable="false"
            @load="onImageLoad"
          />
        </div>
      </div>

      <!-- 视频预览（T7-5）：原生 video controls；编码不支持时提示下载 -->
      <div v-else-if="file.category === 'VIDEO'" class="video-preview">
        <video
          v-if="!videoError"
          :key="file.id"
          class="preview-video"
          :src="previewUrl(file.id)"
          controls
          preload="metadata"
          @error="onVideoError"
        ></video>
        <div v-else class="video-error">
          <el-icon :size="48"><VideoPlay /></el-icon>
          <p>当前浏览器不支持该编码，请下载后播放</p>
          <a class="preview-download-btn" :href="downloadUrl(file.id)">下载文件</a>
        </div>
      </div>
    </div>
  </el-dialog>
</template>

<style scoped>
.preview-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}
.preview-title {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 15px;
  font-weight: 600;
  color: var(--app-text);
}
.preview-header-actions {
  display: flex;
  align-items: center;
  gap: 12px;
}
.preview-download-link {
  color: var(--el-color-primary);
  text-decoration: none;
  font-size: 13px;
}
.preview-body {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
.image-preview {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
.image-toolbar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  padding: 8px 16px;
  border-bottom: 1px solid var(--app-border);
  background: var(--app-card-bg);
}
.image-counter,
.zoom-indicator {
  font-size: 13px;
  color: var(--app-text-secondary);
  min-width: 48px;
  text-align: center;
}
.image-stage {
  flex: 1;
  min-height: 0;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #1e1e1e;
}
.preview-image {
  max-width: none;
  max-height: none;
  user-select: none;
  -webkit-user-drag: none;
  transition: transform 0.12s ease;
}
.video-preview {
  flex: 1;
  min-height: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #000;
}
.preview-video {
  max-width: 100%;
  max-height: 100%;
  outline: none;
}
.video-error {
  color: #fff;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
}
.video-error p {
  margin: 0;
  font-size: 15px;
}
.preview-download-btn {
  color: var(--el-color-primary);
  text-decoration: none;
  font-size: 14px;
  border: 1px solid var(--el-color-primary);
  border-radius: 4px;
  padding: 6px 16px;
}
</style>

<!-- el-dialog 通过 Teleport 挂到 body，scoped :deep 匹配不到，这里用全局样式控制全屏弹层布局 -->
<style>
.el-dialog.preview-dialog.is-fullscreen {
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.el-dialog.preview-dialog .el-dialog__header {
  padding: 12px 16px;
  margin-right: 0;
  border-bottom: 1px solid var(--app-border);
  background: var(--app-card-bg);
}
.el-dialog.preview-dialog .el-dialog__body {
  padding: 0;
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
</style>
