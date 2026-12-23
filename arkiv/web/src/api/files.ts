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
