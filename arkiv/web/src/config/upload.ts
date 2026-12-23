/** 前端上传参数（与后端默认配置对应；chunkSize/totalChunks 一致性后端会校验） */
export const CHUNK_SIZE = 5 * 1024 * 1024; // 5MB（D12）
export const UPLOAD_CONCURRENCY = 3; // 全局分片并发（F-32/D12）
export const MAX_FILE_SIZE = 5 * 1024 * 1024 * 1024; // 5GB（F-22/D12）
export const CHUNK_RETRY_TIMES = 3; // 单分片失败自动重试次数（F-35）
export const CHUNK_RETRY_BASE_DELAY_MS = 1000; // 指数退避基数（1s/2s/4s）
export const SPEED_WINDOW_MS = 3000; // 速度滑动窗口（近 3s）
export const OFFLINE_PROBE_INTERVAL_MS = 30_000; // 网络恢复探测周期（F-35）
