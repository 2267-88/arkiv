import { createMD5 } from 'hash-wasm';

interface HashRequest {
  type: 'hash';
  file: File;
  chunkSize: number;
}

type OutMessage =
  | { type: 'progress'; processed: number; total: number }
  | { type: 'done'; fingerprint: string; chunkHashes: string[] }
  | { type: 'error'; message: string };

/** 每次读取并送入 WASM 的切片大小（4MB，避免大文件一次性进内存） */
const READ_SIZE = 4 * 1024 * 1024;

function post(message: OutMessage): void {
  // Worker 环境下的全局 postMessage（DOM lib 中带可选参数的重载可通过编译）
  (self as unknown as { postMessage(message: OutMessage): void }).postMessage(message);
}

/**
 * T5-1 文件指纹计算（在 Web Worker 中运行，不阻塞页面）：
 * - 分块读取 File（不一次性读入内存）
 * - 增量计算整文件 MD5 = fingerprint（T5-1：不用抽样，保证断点续传准确）
 * - 同时按分片边界计算每个分片的 MD5（F-42 供服务端校验）
 * - 期间 postMessage 上报校验进度（processed/total）
 */
self.onmessage = async (event: MessageEvent<HashRequest>) => {
  const data = event.data;
  if (!data || data.type !== 'hash') return;
  try {
    const { file, chunkSize } = data;
    const total = file.size;
    const totalChunks = Math.ceil(total / chunkSize);
    const fullHasher = await createMD5();
    fullHasher.init();
    const chunkHasher = await createMD5();
    const chunkHashes: string[] = [];
    let processed = 0;
    let lastReport = 0;

    for (let i = 0; i < totalChunks; i++) {
      chunkHasher.init();
      const start = i * chunkSize;
      const end = Math.min(start + chunkSize, total);
      for (let offset = start; offset < end; offset += READ_SIZE) {
        const sliceEnd = Math.min(offset + READ_SIZE, end);
        const buffer = await file.slice(offset, sliceEnd).arrayBuffer();
        const bytes = new Uint8Array(buffer);
        fullHasher.update(bytes);
        chunkHasher.update(bytes);
        processed += bytes.byteLength;
        const now = Date.now();
        if (now - lastReport >= 100) {
          lastReport = now;
          post({ type: 'progress', processed, total });
        }
      }
      chunkHashes.push(chunkHasher.digest('hex'));
    }

    post({ type: 'progress', processed: total, total });
    post({ type: 'done', fingerprint: fullHasher.digest('hex'), chunkHashes });
  } catch (error) {
    post({ type: 'error', message: error instanceof Error ? error.message : String(error) });
  }
};
