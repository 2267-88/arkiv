export interface FileHashResult {
  /** 整文件 MD5（十六进制小写），即文件指纹 */
  fingerprint: string;
  /** 每个分片的 MD5（按 chunkSize 切分，F-42） */
  chunkHashes: string[];
}

/**
 * 在 Web Worker 里计算文件指纹与每个分片的 MD5（T5-1），支持进度回调与中止。
 * Worker 通过 Vite 的 `new Worker(new URL(...), { type: 'module' })` 方式打包。
 */
export function hashFileInWorker(
  file: File,
  chunkSize: number,
  onProgress?: (processed: number, total: number) => void,
  signal?: AbortSignal,
): Promise<FileHashResult> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const worker = new Worker(new URL('../workers/hash.worker.ts', import.meta.url), { type: 'module' });
    let settled = false;

    const cleanup = (): void => {
      worker.terminate();
      signal?.removeEventListener('abort', onAbort);
    };
    const onAbort = (): void => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new DOMException('Aborted', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });

    worker.onmessage = (event: MessageEvent) => {
      const message = event.data as
        | { type: 'progress'; processed: number; total: number }
        | { type: 'done'; fingerprint: string; chunkHashes: string[] }
        | { type: 'error'; message: string };
      if (message.type === 'progress') {
        onProgress?.(message.processed, message.total);
      } else if (message.type === 'done') {
        if (settled) return;
        settled = true;
        cleanup();
        resolve({ fingerprint: message.fingerprint, chunkHashes: message.chunkHashes });
      } else if (message.type === 'error') {
        if (settled) return;
        settled = true;
        cleanup();
        reject(new Error(message.message));
      }
    };
    worker.onerror = (event) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error(event.message || '文件校验失败'));
    };
    worker.postMessage({ type: 'hash', file, chunkSize });
  });
}
