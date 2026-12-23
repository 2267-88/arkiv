/**
 * 同名文件自动重命名（F-23，T4-3）：
 * 不覆盖，自动重命名为 `文件名(1).扩展名`、`文件名(2).扩展名` …
 */

/** 拆文件名：ext 含点（如 '.pdf'）；无扩展名/隐藏文件名时 ext 为空串 */
export function splitFileName(name: string): { base: string; ext: string } {
  const idx = name.lastIndexOf('.');
  if (idx <= 0 || idx === name.length - 1) {
    return { base: name, ext: '' };
  }
  return { base: name.slice(0, idx), ext: name.slice(idx) };
}

/**
 * 计算不重名的显示名。
 * @param name   原始文件名
 * @param exists 判断某候选名是否已被占用（可同步可异步，通常查 files.displayName）
 */
export async function nextDisplayName(
  name: string,
  exists: (candidate: string) => boolean | Promise<boolean>,
): Promise<string> {
  if (!(await exists(name))) return name;
  const { base, ext } = splitFileName(name);
  let n = 1;
  for (;;) {
    const candidate = `${base}(${n})${ext}`;
    if (!(await exists(candidate))) return candidate;
    n += 1;
  }
}
