/**
 * 文件类型工具（T1-2）：扩展名 → category / mimeType 映射。
 * 依据需求 3.3.1：
 * - PDF：.pdf
 * - 图片：.jpg .jpeg .png .gif .webp .bmp
 * - 视频：.mp4 .webm .m4v（保证可播放）；.mov .mkv .avi .flv 等归 VIDEO 分类但浏览器能否播放取决于编码（T7-5 前端 error 兜底）
 * - 其余：OTHER（不预览，一律附件下载）
 */
export type FileCategoryValue = 'IMAGE' | 'VIDEO' | 'PDF' | 'OTHER';

export interface DetectedFileType {
  /** 小写扩展名，不含点；无扩展名时为空串 */
  ext: string;
  category: FileCategoryValue;
  mimeType: string;
}

const IMAGE_MIME: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp',
  bmp: 'image/bmp',
};

const VIDEO_MIME: Record<string, string> = {
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  webm: 'video/webm',
  // 其他视频格式：归类 VIDEO，浏览器支持就播放，否则前端提示下载（T7-5）
  mov: 'video/quicktime',
  mkv: 'video/x-matroska',
  avi: 'video/x-msvideo',
  flv: 'video/x-flv',
  wmv: 'video/x-ms-wmv',
  mpg: 'video/mpeg',
  mpeg: 'video/mpeg',
  '3gp': 'video/3gpp',
};

const PDF_MIME: Record<string, string> = {
  pdf: 'application/pdf',
};

/** 其他常见格式的精确 MIME（仅用于下载响应头，分类一律 OTHER） */
const OTHER_MIME: Record<string, string> = {
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  txt: 'text/plain',
  md: 'text/markdown',
  csv: 'text/csv',
  json: 'application/json',
  xml: 'application/xml',
  zip: 'application/zip',
  rar: 'application/vnd.rar',
  '7z': 'application/x-7z-compressed',
  tar: 'application/x-tar',
  gz: 'application/gzip',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  flac: 'audio/flac',
  ogg: 'audio/ogg',
  aac: 'audio/aac',
  m4a: 'audio/mp4',
};

export const DEFAULT_MIME_TYPE = 'application/octet-stream';

/** 取文件名的小写扩展名（不含点）；无扩展名/隐藏文件（.gitignore）返回空串 */
export function extractExt(fileName: string): string {
  const base = fileName.trim();
  const idx = base.lastIndexOf('.');
  if (idx <= 0 || idx === base.length - 1) return '';
  return base.slice(idx + 1).toLowerCase();
}

export function categoryForExt(ext: string): FileCategoryValue {
  const key = ext.toLowerCase();
  if (key in IMAGE_MIME) return 'IMAGE';
  if (key in VIDEO_MIME) return 'VIDEO';
  if (key in PDF_MIME) return 'PDF';
  return 'OTHER';
}

export function mimeTypeForExt(ext: string): string {
  const key = ext.toLowerCase();
  return IMAGE_MIME[key] ?? VIDEO_MIME[key] ?? PDF_MIME[key] ?? OTHER_MIME[key] ?? DEFAULT_MIME_TYPE;
}

/** 按文件名识别类型（上传合并入库时使用） */
export function detectFileType(fileName: string): DetectedFileType {
  const ext = extractExt(fileName);
  return { ext, category: categoryForExt(ext), mimeType: mimeTypeForExt(ext) };
}
