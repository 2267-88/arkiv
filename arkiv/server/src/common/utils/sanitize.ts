/**
 * 递归把 BigInt 转为 Number 后再交给 JSON 序列化。
 * 背景（TODO T1-2）：Prisma 的 BigInt 字段（File.size，5GB 超 int32）直接 JSON.stringify 会抛
 * "Do not know how to serialize a BigInt"；5GB 远小于 2^53，转 Number 安全无精度损失。
 */
export function sanitizeForJson(value: unknown): unknown {
  if (typeof value === 'bigint') return Number(value);
  if (value === null || typeof value !== 'object') return value;
  if (value instanceof Date) return value;
  if (Array.isArray(value)) return value.map(sanitizeForJson);
  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(value)) {
    out[key] = sanitizeForJson(val);
  }
  return out;
}
