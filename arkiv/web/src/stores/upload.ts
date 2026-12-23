import { defineStore } from 'pinia';
import { ElMessage } from 'element-plus';
import { BizError, http } from '../api/http';
import * as uploadsApi from '../api/uploads';
import {
  CHUNK_RETRY_BASE_DELAY_MS,
  CHUNK_RETRY_TIMES,
  CHUNK_SIZE,
  MAX_FILE_SIZE,
  OFFLINE_PROBE_INTERVAL_MS,
  SPEED_WINDOW_MS,
  UPLOAD_CONCURRENCY,
} from '../config/upload';
import { fileEvents } from '../utils/events';
import { hashFileInWorker } from '../utils/file-hash';

export type UploadItemStatus = 'queued' | 'hashing' | 'uploading' | 'paused' | 'failed' | 'merging' | 'completed';

export interface UploadItem {
  id: string;
  file: File;
  fileName: string;
  size: number;
  status: UploadItemStatus;
  /** 0~100：按已上传字节计算 */
  progress: number;
  /** 0~100：校验（指纹计算）阶段进度 */
  hashProgress: number;
  /** 字节/秒（近 3s 滑动平均） */
  speed: number;
  /** 预计剩余秒数（无速度时为 null） */
  etaSeconds: number | null;
  error: string | null;
  /** 失败后是否可自动重试（网络类失败为 true） */
  retryable: boolean;
  taskId: string | null;
  fingerprint: string | null;
  chunkHashes: string[] | null;
  chunkSize: number;
  totalChunks: number;
  uploadedChunks: Set<number>;
  uploadedBytes: number;
  uploadStartedAt: number | null;
}

/** 内部中止信号（暂停/取消） */
class AbortedError extends Error {}
/** 本地文件读取/校验失败（如文件被移动/权限问题，不可自动重试） */
class LocalFileError extends Error {}
/** 登录过期/未登录（含连接被服务端鉴权阶段提前断开、浏览器读不到 401 响应的情况） */
class UnauthorizedError extends Error {}
/** 服务端返回的业务错误（来自 http 拦截器 BizError 或 axios error） */
function isAbortError(error: unknown): boolean {
  if (error instanceof AbortedError) return true;
  const e = error as { name?: string; code?: string } | null;
  return Boolean(e && (e.name === 'AbortError' || e.name === 'CanceledError' || e.code === 'ERR_CANCELED'));
}
function isUnauthorizedError(error: unknown): boolean {
  if (error instanceof BizError && error.code === 40100) return true;
  const e = error as { response?: { status?: number } } | null;
  return e?.response?.status === 401;
}
/**
 * 静默探测登录态：GET 无请求体，能得到干净的 401 响应。
 * 分片 PUT 携带大 body，会话失效时服务端可能在未读完 body 前就断开连接（浏览器只看到网络错误而非 401），
 * 此时用本探测区分“登录过期”与“网络故障”。
 */
async function probeUnauthorized(): Promise<boolean> {
  try {
    await http.get('/auth/me', { silent: true, skipAuthRedirect: true });
    return false;
  } catch (error) {
    return isUnauthorizedError(error);
  }
}
function errorMessage(error: unknown): string {
  if (error instanceof LocalFileError) return `文件读取失败：${error.message}`;
  if (error instanceof BizError) return error.message || '上传失败';
  const e = error as { response?: { data?: { message?: string } }; message?: string } | null;
  return e?.response?.data?.message || e?.message || '网络异常，上传失败';
}
/** 单分片失败是否值得重试：网络错误/超时/5xx/分片校验失败（10103） */
function isRetryableChunkError(error: unknown): boolean {
  if (isUnauthorizedError(error)) return false;
  if (error instanceof BizError) return error.code === 10103;
  const status = (error as { response?: { status?: number } } | null)?.response?.status;
  if (status === undefined) return true;
  return status >= 500;
}
/** 整个任务失败后是否可在网络恢复时自动继续：仅网络错误/5xx */
function isRetryableItemError(error: unknown): boolean {
  if (error instanceof LocalFileError) return false;
  const status = (error as { response?: { status?: number } } | null)?.response?.status;
  if (status === undefined) return true;
  return status >= 500;
}

function abortableSleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new AbortedError());
      return;
    }
    const onAbort = (): void => {
      clearTimeout(timer);
      reject(new AbortedError());
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

// 运行时（非响应式）内部状态
const abortControllers = new Map<string, AbortController>();
const speedSamples = new Map<string, { t: number; bytes: number }[]>();
let runningItemId: string | null = null;
let tickTimer: ReturnType<typeof setInterval> | null = null;
let probeTimer: ReturnType<typeof setInterval> | null = null;
let listenersBound = false;

/**
 * 上传管理器（T5-2 / T5-3，F-32~F-37）：
 * 状态机 排队中(queued) → 校验中(hashing) → 上传中(uploading) → 合并中(merging) → 完成(completed)；
 * 任意进行中状态可暂停(paused)/取消；失败(failed)可继续。
 * 多文件依次调度，单文件内分片全局并发 3；单分片失败指数退避重试 3 次；在线恢复自动续传。
 */
export const useUploadStore = defineStore('upload', {
  state: () => ({
    files: [] as UploadItem[],
  }),
  getters: {
    activeCount: (state) => state.files.filter((f) => f.status !== 'completed' && f.status !== 'failed').length,
  },
  actions: {
    /** 绑定全局事件（仅一次）：网络恢复后自动继续可重试的失败任务（F-35） */
    init(): void {
      if (listenersBound) return;
      listenersBound = true;
      window.addEventListener('online', () => {
        this.resumeRetryableFailures();
      });
    },

    /** 加入上传队列（点击选择 / 拖拽 / 多选，F-21） */
    addFiles(list: FileList | File[]): void {
      const incoming = Array.from(list);
      if (incoming.length === 0) return;
      for (const file of incoming) {
        const duplicate = this.files.some(
          (f) =>
            f.status !== 'completed' &&
            f.fileName === file.name &&
            f.size === file.size &&
            f.file.lastModified === file.lastModified,
        );
        if (duplicate) {
          ElMessage.info(`「${file.name}」已在上传列表中`);
          continue;
        }
        const item: UploadItem = {
          id: crypto.randomUUID(),
          file,
          fileName: file.name,
          size: file.size,
          status: 'queued',
          progress: 0,
          hashProgress: 0,
          speed: 0,
          etaSeconds: null,
          error: null,
          retryable: false,
          taskId: null,
          fingerprint: null,
          chunkHashes: null,
          chunkSize: CHUNK_SIZE,
          totalChunks: Math.max(1, Math.ceil(file.size / CHUNK_SIZE)),
          uploadedChunks: new Set<number>(),
          uploadedBytes: 0,
          uploadStartedAt: null,
        };
        if (file.size === 0) {
          item.status = 'failed';
          item.error = '空文件（0 字节）无法上传';
        } else if (file.size > MAX_FILE_SIZE) {
          item.status = 'failed';
          item.error = `文件超过大小限制（最大 ${MAX_FILE_SIZE / 1024 ** 3} GB）`;
        }
        this.files.push(item);
      }
      this.pump();
    },

    /** 暂停：中断在传请求并停止调度（F-34）；排队中的直接置暂停 */
    pause(id: string): void {
      const item = this.files.find((f) => f.id === id);
      if (!item) return;
      if (item.status === 'queued' || item.status === 'hashing' || item.status === 'uploading') {
        item.status = 'paused';
        item.speed = 0;
        item.etaSeconds = null;
        abortControllers.get(id)?.abort();
      }
    },

    /** 继续：重新登记（幂等，返回已传分片）后只补缺失分片（F-34/F-33） */
    resume(id: string): void {
      const item = this.files.find((f) => f.id === id);
      if (!item) return;
      if (item.status === 'paused' || item.status === 'failed') {
        item.status = 'queued';
        item.error = null;
        item.retryable = false;
        this.pump();
      }
    },

    /** 取消：停止请求并从列表移除；若有服务端任务则调 T4-4 删除服务端分片（F-34） */
    async cancel(id: string): Promise<void> {
      const item = this.files.find((f) => f.id === id);
      if (!item) return;
      if (item.status === 'completed') return;
      const taskId = item.taskId;
      item.status = 'paused'; // 先离开活动状态，让 runItem 的中止分支忽略
      abortControllers.get(id)?.abort();
      this.files = this.files.filter((f) => f.id !== id);
      speedSamples.delete(id);
      if (taskId) {
        try {
          await uploadsApi.cancelUpload(taskId);
        } catch {
          // 取消接口失败不阻塞 UI（任务可能已完成/过期）
        }
      }
    },

    /** 移除已完成/失败等仅展示项（不发请求） */
    remove(id: string): void {
      this.files = this.files.filter((f) => f.id !== id);
    },

    clearCompleted(): void {
      this.files = this.files.filter((f) => f.status !== 'completed');
    },

    /** 401（登录过期）时暂停所有进行中任务，登录回来后可点"继续"（F-34 体验） */
    pauseAll(): void {
      for (const item of this.files) {
        if (item.status === 'queued' || item.status === 'hashing' || item.status === 'uploading') {
          item.status = 'paused';
          item.speed = 0;
          item.etaSeconds = null;
        }
      }
      abortControllers.forEach((controller) => controller.abort());
    },

    /** 把所有可重试的失败任务重新入队（online 事件 / 30s 探测 / 手动调用） */
    resumeRetryableFailures(): void {
      let changed = false;
      for (const item of this.files) {
        if (item.status === 'failed' && item.retryable) {
          item.status = 'queued';
          item.error = null;
          item.retryable = false;
          changed = true;
        }
      }
      if (changed) this.pump();
      if (!this.files.some((f) => f.status === 'failed' && f.retryable)) this.stopProbe();
    },

    /** 调度：多文件依次处理（同一时刻只有一个文件占用上传通道，F-37） */
    pump(): void {
      if (runningItemId) return;
      const next = this.files.find((f) => f.status === 'queued');
      if (!next) {
        this.stopTicker();
        return;
      }
      runningItemId = next.id;
      this.startTicker();
      void this.runItem(next);
    },

    startTicker(): void {
      if (tickTimer != null) return;
      tickTimer = setInterval(() => {
        this.tickSpeed();
      }, 500);
    },

    stopTicker(): void {
      if (tickTimer != null) {
        clearInterval(tickTimer);
        tickTimer = null;
      }
    },

    /** 速度与剩余时间：近 3s 滑动窗口（F-36） */
    tickSpeed(): void {
      const now = Date.now();
      for (const item of this.files) {
        if (item.status !== 'uploading') continue;
        const samples = (speedSamples.get(item.id) ?? []).filter((s) => now - s.t <= SPEED_WINDOW_MS);
        speedSamples.set(item.id, samples);
        const bytes = samples.reduce((sum, s) => sum + s.bytes, 0);
        const elapsed = item.uploadStartedAt ? (now - item.uploadStartedAt) / 1000 : 0.3;
        const windowSeconds = Math.min(SPEED_WINDOW_MS / 1000, Math.max(0.3, elapsed));
        item.speed = bytes / windowSeconds;
        const remaining = Math.max(0, item.size - item.uploadedBytes);
        item.etaSeconds = item.speed > 0 ? Math.ceil(remaining / item.speed) : null;
      }
    },

    /** 网络恢复探测（F-35）：存在可重试失败任务时每 30s 探一次 /api/health，恢复即自动继续 */
    maybeStartProbe(): void {
      if (probeTimer != null) return;
      probeTimer = setInterval(() => {
        void this.probeRecovery();
      }, OFFLINE_PROBE_INTERVAL_MS);
    },

    stopProbe(): void {
      if (probeTimer != null) {
        clearInterval(probeTimer);
        probeTimer = null;
      }
    },

    async probeRecovery(): Promise<void> {
      if (!this.files.some((f) => f.status === 'failed' && f.retryable)) {
        this.stopProbe();
        return;
      }
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      try {
        await http.get('/health', { silent: true, skipAuthRedirect: true });
        this.resumeRetryableFailures();
      } catch {
        // 网络仍不可用，等下一轮
      }
    },

    /** 单个文件的完整处理流程：指纹 → 登记 → 分片（并发3+重试）→ 合并 */
    async runItem(item: UploadItem): Promise<void> {
      const abort = new AbortController();
      abortControllers.set(item.id, abort);
      try {
        // 1. 文件指纹 + 分片 MD5（Web Worker，T5-1）
        if (!item.fingerprint || !item.chunkHashes) {
          item.status = 'hashing';
          item.hashProgress = 0;
          let result: Awaited<ReturnType<typeof hashFileInWorker>>;
          try {
            result = await hashFileInWorker(
              item.file,
              item.chunkSize,
              (processed) => {
                item.hashProgress = Math.min(100, Math.floor((processed / item.size) * 100));
              },
              abort.signal,
            );
          } catch (hashError) {
            if (isAbortError(hashError)) throw hashError;
            throw new LocalFileError(hashError instanceof Error ? hashError.message : String(hashError));
          }
          item.fingerprint = result.fingerprint;
          item.chunkHashes = result.chunkHashes;
          item.hashProgress = 100;
        }

        // 2. 登记（幂等）：同指纹+大小+用户返回同一任务与已传分片（T4-1/F-33）
        //    注意：续传/继续时指纹已缓存（状态为 queued），这里必须先进入 uploading 再校验
        item.status = 'uploading';
        item.error = null;
        item.uploadStartedAt = Date.now();
        speedSamples.set(item.id, []);
        const reg = await uploadsApi.registerUpload({
          fingerprint: item.fingerprint,
          displayName: item.fileName,
          size: item.size,
          chunkSize: item.chunkSize,
          totalChunks: item.totalChunks,
        });
        this.assertActive(item);
        item.taskId = reg.taskId;
        item.uploadedChunks = new Set(reg.uploadedChunks);
        item.uploadedBytes = this.bytesForChunks(item, item.uploadedChunks);
        this.updateProgress(item);

        // 3. 上传缺失分片（全局并发 3，单分片失败重试 3 次指数退避，F-32/F-35）
        const pending: number[] = [];
        for (let i = 0; i < item.totalChunks; i++) {
          if (!item.uploadedChunks.has(i)) pending.push(i);
        }
        const worker = async (): Promise<void> => {
          for (;;) {
            if (item.status !== 'uploading' || abort.signal.aborted) return;
            const index = pending.shift();
            if (index === undefined) return;
            await this.uploadChunkWithRetry(item, index, abort.signal);
          }
        };
        const workerCount = Math.min(UPLOAD_CONCURRENCY, Math.max(1, pending.length));
        await Promise.all(Array.from({ length: workerCount }, () => worker()));
        this.assertActive(item);

        // 4. 合并校验（T4-3）：完成后才出现在文件列表（3.4.4）
        item.status = 'merging';
        item.speed = 0;
        item.etaSeconds = null;
        const file = await uploadsApi.completeUpload(item.taskId);
        item.status = 'completed';
        item.progress = 100;
        // 已完成的文件不再需要保留 File 引用，释放内存（大文件每个可达数百 MB）
        item.file = new File([], '');
        fileEvents.emit('file-uploaded', file);
        ElMessage.success(`「${item.fileName}」上传完成`);
      } catch (error) {
        if (item.status === 'paused' || (item.status as string) === 'canceled') {
          // 已暂停/取消：状态已由 pause()/cancel() 设置
        } else if (isAbortError(error)) {
          // 无状态变更的中止（极少见）
        } else if (error instanceof UnauthorizedError || isUnauthorizedError(error)) {
          this.pauseAll();
          // 触发全局 401 处理：http 拦截器清空登录态、提示并跳转 /login
          void http.get('/auth/me').catch(() => undefined);
        } else {
          item.status = 'failed';
          item.error = errorMessage(error);
          item.retryable = isRetryableItemError(error);
          item.speed = 0;
          item.etaSeconds = null;
          this.maybeStartProbe();
        }
      } finally {
        abortControllers.delete(item.id);
        if (runningItemId === item.id) runningItemId = null;
        this.pump();
      }
    },

    /** 单分片上传（含重试）：成功返回，重试耗尽或不可重试错误抛出 */
    async uploadChunkWithRetry(item: UploadItem, index: number, signal: AbortSignal): Promise<void> {
      const start = index * item.chunkSize;
      const end = Math.min(start + item.chunkSize, item.size);
      const chunkBytes = end - start;
      const chunkHash = item.chunkHashes![index];
      for (let attempt = 0; ; attempt++) {
        if (item.status !== 'uploading' || signal.aborted) throw new AbortedError();
        try {
          const blob = item.file.slice(start, end);
          await uploadsApi.uploadChunk(item.taskId!, index, blob, chunkHash, signal);
          item.uploadedChunks.add(index);
          item.uploadedBytes += chunkBytes;
          this.updateProgress(item);
          const samples = speedSamples.get(item.id) ?? [];
          samples.push({ t: Date.now(), bytes: chunkBytes });
          speedSamples.set(item.id, samples);
          return;
        } catch (error) {
          if (isAbortError(error) || signal.aborted || item.status !== 'uploading') throw new AbortedError();
          if (isUnauthorizedError(error)) throw new UnauthorizedError();
          // 无 HTTP 响应的连接错误：可能是服务端鉴权阶段直接断开（如 401 未读完 body），探测登录态
          const hasResponse = Boolean((error as { response?: unknown } | null)?.response);
          if (!hasResponse && (await probeUnauthorized())) throw new UnauthorizedError();
          if (attempt >= CHUNK_RETRY_TIMES || !isRetryableChunkError(error)) throw error;
          // 指数退避：1s、2s、4s
          await abortableSleep(CHUNK_RETRY_BASE_DELAY_MS * 2 ** attempt, signal);
        }
      }
    },

    assertActive(item: UploadItem): void {
      if (item.status !== 'hashing' && item.status !== 'uploading') throw new AbortedError();
    },
    bytesForChunks(item: UploadItem, chunks: Set<number>): number {
      let total = 0;
      for (const index of chunks) {
        total += Math.min(item.chunkSize, item.size - index * item.chunkSize);
      }
      return total;
    },

    updateProgress(item: UploadItem): void {
      item.progress = item.size > 0 ? Math.min(100, Math.round((item.uploadedBytes / item.size) * 1000) / 10) : 0;
    },
  },
});
