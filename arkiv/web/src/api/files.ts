import { http } from './http';

export type FileCategory = 'IMAGE' | 'VIDEO' | 'PDF' | 'OTHER';
export type FileSortField = 'createdAt' | 'displayName' | 'size';
export type FileTypeFilter = 'all' | 'image' | 'video' | 'pdf' | 'other';

export interface FileListItem {
  id: number;
  displayName: string;
  category: FileCategory;
  /** 字节数（后端 BigInt 已在响应拦截器转 Number） */
  size: number;
  uploaderUsername: string;
  createdAt: string;
}

export interface FileListResult {
  total: number;
  list: FileListItem[];
}

export interface FileListQuery {
  page: number;
  pageSize: number;
  sort: FileSortField;
  order: 'asc' | 'desc';
  type: FileTypeFilter;
  keyword?: string;
}

/** 文件下载直链（Cookie 自动带上；T7-1 服务端支持 Range/Range 续传） */
export function downloadUrl(id: number): string {
  return `/api/files/${id}/download`;
}

/** 在线预览流地址（T7-2：仅 PDF/图片/视频允许 inline，支持 Range） */
export function previewUrl(id: number): string {
  return `/api/files/${id}/preview`;
}

/** 删除文件（T8-1）：删除后不可恢复（DB 行 + 磁盘文件） */
export function deleteFile(id: number): Promise<void> {
  return http.delete(`/files/${id}`) as unknown as Promise<void>;
}

export interface BatchDeleteResult {
  success: number[];
  failed: { id: number; message: string }[];
}

/** 批量删除（T8-1/F-82）：逐个处理，返回成功/失败清单 */
export function batchDeleteFiles(ids: number[]): Promise<BatchDeleteResult> {
  return http.post('/files/batch-delete', { ids }) as unknown as Promise<BatchDeleteResult>;
}

/** 文件列表（T6-1）：分页/排序/类型筛选/关键字搜索；silent：轮询失败不弹提示 */
export function listFiles(query: FileListQuery): Promise<FileListResult> {
  const params: Record<string, string | number> = {
    page: query.page,
    pageSize: query.pageSize,
    sort: query.sort,
    order: query.order,
    type: query.type,
  };
  const keyword = query.keyword?.trim();
  if (keyword) params.keyword = keyword;
  return http.get('/files', { params, silent: true }) as unknown as Promise<FileListResult>;
}
