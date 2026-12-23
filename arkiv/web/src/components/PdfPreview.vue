<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';
import * as pdfjsLib from 'pdfjs-dist';
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { http } from '../api/http';

// Vite 下显式配置 pdf.js worker（踩坑提示 7 / T7-3）
pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;

const props = defineProps<{ fileId: number }>();

const rootRef = ref<HTMLDivElement>();
const containerRef = ref<HTMLDivElement>();
const canvasRef = ref<HTMLCanvasElement>();
const loading = ref(true);
const errorMessage = ref('');
const pageCount = ref(0);
const pageNumber = ref(1);
const pageInput = ref('1');
const scale = ref(1);
const fitWidthMode = ref(true);

let pdfDoc: PDFDocumentProxy | null = null;
let loadingTask: PDFDocumentLoadingTask | null = null;
let currentTask: RenderTask | null = null;
let renderToken = 0;
let resizeTimer: ReturnType<typeof setTimeout> | null = null;

async function load(): Promise<void> {
  loading.value = true;
  errorMessage.value = '';
  try {
    // 用带 Cookie 的 axios 取 PDF 数据（注意 http 实例 baseURL 已是 /api，这里用相对路径 /files/...）
    const response = (await http.get(`/files/${props.fileId}/preview`, {
      responseType: 'arraybuffer',
      silent: true,
      timeout: 180_000,
    })) as unknown as { data: ArrayBuffer };
    const task = pdfjsLib.getDocument({ data: new Uint8Array(response.data) });
    loadingTask = task;
    pdfDoc = await task.promise;
    pageCount.value = pdfDoc.numPages;
    pageNumber.value = 1;
    pageInput.value = '1';
    fitWidthMode.value = true;
    await renderPage();
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'PDF 加载失败';
  } finally {
    loading.value = false;
  }
}

async function renderPage(): Promise<void> {
  if (!pdfDoc || !canvasRef.value) return;
  const token = ++renderToken;
  // 取消上一次仍在进行的渲染，避免同一 canvas 并发渲染报错
  if (currentTask) {
    try {
      currentTask.cancel();
    } catch {
      /* ignore */
    }
    await currentTask.promise.catch(() => undefined);
    currentTask = null;
  }
  if (token !== renderToken) return;

  const page = await pdfDoc.getPage(pageNumber.value);
  if (token !== renderToken) return;

  let targetScale = scale.value;
  if (fitWidthMode.value) {
    const containerWidth = containerRef.value?.clientWidth ?? 900;
    const baseViewport = page.getViewport({ scale: 1 });
    targetScale = Math.max(0.1, (containerWidth - 32) / baseViewport.width);
  }
  scale.value = targetScale;

  const viewport = page.getViewport({ scale: targetScale });
  const dpr = window.devicePixelRatio || 1;
  const canvas = canvasRef.value;
  canvas.width = Math.floor(viewport.width * dpr);
  canvas.height = Math.floor(viewport.height * dpr);
  canvas.style.width = `${Math.floor(viewport.width)}px`;
  canvas.style.height = `${Math.floor(viewport.height)}px`;
  const context = canvas.getContext('2d');
  if (!context) return;

  const task = page.render({
    canvas,
    canvasContext: context,
    viewport,
    transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined,
  });
  currentTask = task;
  try {
    await task.promise;
  } catch (error) {
    // 被后续翻页/缩放取消属于正常流程
    const name = (error as { name?: string } | null)?.name;
    if (name !== 'RenderingCancelledException') {
      errorMessage.value = error instanceof Error ? error.message : 'PDF 渲染失败';
    }
  } finally {
    if (currentTask === task) currentTask = null;
  }
}

function goToPage(page: number): void {
  const target = Math.min(pageCount.value, Math.max(1, Math.floor(page)));
  pageNumber.value = target;
  pageInput.value = String(target);
  void renderPage();
}

function prevPage(): void {
  if (pageNumber.value > 1) goToPage(pageNumber.value - 1);
}
function nextPage(): void {
  if (pageNumber.value < pageCount.value) goToPage(pageNumber.value + 1);
}
function jumpToPage(): void {
  const parsed = Number(pageInput.value);
  if (!Number.isFinite(parsed)) {
    pageInput.value = String(pageNumber.value);
    return;
  }
  goToPage(parsed);
}

function zoomIn(): void {
  fitWidthMode.value = false;
  scale.value = Math.min(5, scale.value * 1.2);
  void renderPage();
}
function zoomOut(): void {
  fitWidthMode.value = false;
  scale.value = Math.max(0.2, scale.value / 1.2);
  void renderPage();
}
function fitWidth(): void {
  fitWidthMode.value = true;
  void renderPage();
}

function toggleFullscreen(): void {
  const el = rootRef.value;
  if (!el) return;
  if (document.fullscreenElement) {
    void document.exitFullscreen();
  } else {
    void el.requestFullscreen().catch(() => undefined);
  }
}

function onResize(): void {
  if (!fitWidthMode.value) return;
  if (resizeTimer) clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    void renderPage();
  }, 150);
}

onMounted(() => {
  void load();
  window.addEventListener('resize', onResize);
});

onBeforeUnmount(() => {
  window.removeEventListener('resize', onResize);
  if (resizeTimer) clearTimeout(resizeTimer);
  if (currentTask) {
    try {
      currentTask.cancel();
    } catch {
      /* ignore */
    }
    currentTask = null;
  }
  void loadingTask?.destroy();
  loadingTask = null;
  pdfDoc = null;
});
</script>

<template>
  <div ref="rootRef" class="pdf-preview">
    <div class="pdf-toolbar">
      <el-button size="small" :disabled="loading || pageNumber <= 1" @click="prevPage">上一页</el-button>
      <span class="page-indicator">
        <el-input v-model="pageInput" class="page-input" size="small" @keyup.enter="jumpToPage" />
        <span class="page-total">/ {{ pageCount }} 页</span>
      </span>
      <el-button size="small" :disabled="loading || pageNumber >= pageCount" @click="nextPage">下一页</el-button>
      <el-divider direction="vertical" />
      <el-button size="small" :disabled="loading" @click="zoomOut">－</el-button>
      <span class="zoom-indicator">{{ Math.round(scale * 100) }}%</span>
      <el-button size="small" :disabled="loading" @click="zoomIn">＋</el-button>
      <el-button size="small" :disabled="loading" @click="fitWidth">适应宽度</el-button>
      <el-divider direction="vertical" />
      <el-button size="small" @click="toggleFullscreen">全屏</el-button>
    </div>
    <div ref="containerRef" v-loading="loading" class="pdf-canvas-wrap">
      <div v-if="errorMessage" class="pdf-error">{{ errorMessage }}</div>
      <canvas v-show="!errorMessage" ref="canvasRef" class="pdf-canvas"></canvas>
    </div>
  </div>
</template>

<style scoped>
.pdf-preview {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
}
.pdf-toolbar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  padding: 8px 16px;
  border-bottom: 1px solid #e4e7ed;
  background: #fff;
}
.page-indicator {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.page-input {
  width: 64px;
}
.page-total,
.zoom-indicator {
  font-size: 13px;
  color: #606266;
  min-width: 48px;
  text-align: center;
}
.pdf-canvas-wrap {
  flex: 1;
  min-height: 0;
  overflow: auto;
  background: #525659;
  padding: 16px;
  text-align: center;
}
.pdf-canvas {
  display: block;
  margin: 0 auto;
  background: #fff;
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.4);
}
.pdf-error {
  color: #fff;
  padding: 40px 0;
  font-size: 14px;
}
</style>
