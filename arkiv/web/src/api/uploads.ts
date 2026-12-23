import { http } from './http';

export interface RegisterUploadPayload {
  fingerprint: string;
  displayName: string;
  size: number;
  chunkSize: number;
  totalChunks: number;
}

export interface RegisterUploadResult {
  taskId: string;
  uploadedChunks: number[];
}

export interface UploadProgressInfo {
  taskId: string;
  uploadedChunks: number[];
  displayName: string;
  size: number;
  chunkSize: number;
  totalChunks: number;
}

export interface UploadedFileInfo {
  id: number;
  displayName: string;
  ext: string;
  category: string;
  mimeType: string;
  size: number;
  createdAt: string;
}

/** 登记上传任务（T4-1）：幂等，返回已传分片（断点续传） */
export function registerUpload(payload: RegisterUploadPayload): Promise<RegisterUploadResult> {
  return http.post('/uploads', payload, { silent: true }) as unknown as Promise<RegisterUploadResult>;
}

/** 按指纹查询进度（T4-1/F-31），无进行中任务返回 null */
export function getUploadByFingerprint(fingerprint: string): Promise<UploadProgressInfo | null> {
  return http.get(`/uploads/by-fingerprint/${fingerprint}`, {
    silent: true,
  }) as unknown as Promise<UploadProgressInfo | null>;
}

/** 上传分片（T4-2）：二进制 body + X-Chunk-Md5 校验 */
export function uploadChunk(
  taskId: string,
  index: number,
  chunk: Blob,
  md5: string,
  signal?: AbortSignal,
): Promise<{ index: number; size: number; hash: string }> {
  return http.put(`/uploads/${taskId}/chunks/${index}`, chunk, {
    headers: { 'Content-Type': 'application/octet-stream', 'X-Chunk-Md5': md5 },
    timeout: 180_000,
    silent: true,
    signal,
  }) as unknown as Promise<{ index: number; size: number; hash: string }>;
}

/** 合并与校验（T4-3）：大文件合并耗时较长，不设超时 */
export function completeUpload(taskId: string): Promise<UploadedFileInfo> {
  return http.post(`/uploads/${taskId}/complete`, undefined, {
    silent: true,
    timeout: 0,
  }) as unknown as Promise<UploadedFileInfo>;
}

/** 取消上传（T4-4）：删除服务端分片 */
export function cancelUpload(taskId: string): Promise<void> {
  return http.delete(`/uploads/${taskId}`, { silent: true }) as unknown as Promise<void>;
}
