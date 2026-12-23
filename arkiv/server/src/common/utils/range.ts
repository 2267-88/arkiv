export interface ByteRange {
  start: number;
  end: number;
}

export type RangeParseResult = ByteRange | 'unsatisfiable' | null;

/**
 * 解析 HTTP Range 请求头（T7-1，单区间）：
 * - `bytes=start-end` / `bytes=start-` / `bytes=-suffix`
 * - 无 Range 或语法非法/不支持（多区间、非 bytes 单位、end<start 等）→ null（调用方回退 200 全量）
 * - 语法合法但无法满足（start >= size、suffix <= 0）→ 'unsatisfiable'（调用方返回 416）
 * - end 超过文件末尾时自动截断到 size-1
 */
export function parseRange(header: string | string[] | undefined, size: number): RangeParseResult {
  if (!header) return null;
  const raw = Array.isArray(header) ? header[0] : header;
  if (!raw) return null;
  const trimmed = raw.trim();
  const unitMatch = /^bytes=(.+)$/i.exec(trimmed);
  if (!unitMatch) return null;
  const spec = unitMatch[1].trim();
  if (spec.includes(',')) return null; // 多区间不支持，回退 200 全量
  const m = /^(\d*)-(\d*)$/.exec(spec);
  if (!m) return null;
  const startStr = m[1];
  const endStr = m[2];
  if (startStr === '' && endStr === '') return null;

  if (startStr === '') {
    // 后缀区间 bytes=-N：最后 N 字节
    const suffix = Number(endStr);
    if (!Number.isSafeInteger(suffix)) return null;
    if (suffix <= 0) return 'unsatisfiable';
    if (size <= 0) return 'unsatisfiable';
    const start = Math.max(0, size - suffix);
    return { start, end: size - 1 };
  }

  const start = Number(startStr);
  if (!Number.isSafeInteger(start)) return null;
  if (start >= size) return 'unsatisfiable';
  if (endStr === '') {
    return { start, end: size - 1 };
  }
  const endRaw = Number(endStr);
  if (!Number.isSafeInteger(endRaw)) return null;
  if (endRaw < start) return null; // 语法非法 → 回退 200 全量
  return { start, end: Math.min(endRaw, size - 1) };
}
