import { parseRange } from './range';

describe('parseRange', () => {
  const size = 1000;

  it('无 Range 头返回 null', () => {
    expect(parseRange(undefined, size)).toBeNull();
    expect(parseRange('', size)).toBeNull();
  });

  it('bytes=start-end', () => {
    expect(parseRange('bytes=0-99', size)).toEqual({ start: 0, end: 99 });
    expect(parseRange('bytes=10-20', size)).toEqual({ start: 10, end: 20 });
  });

  it('bytes=start-（到文件末尾）', () => {
    expect(parseRange('bytes=100-', size)).toEqual({ start: 100, end: 999 });
    expect(parseRange('bytes=999-', size)).toEqual({ start: 999, end: 999 });
  });

  it('bytes=-suffix（最后 N 字节）', () => {
    expect(parseRange('bytes=-50', size)).toEqual({ start: 950, end: 999 });
    // suffix 大于文件大小 → 整个文件
    expect(parseRange('bytes=-5000', size)).toEqual({ start: 0, end: 999 });
  });

  it('end 超过文件末尾时截断到 size-1', () => {
    expect(parseRange('bytes=0-9999', size)).toEqual({ start: 0, end: 999 });
    expect(parseRange('bytes=900-2000', size)).toEqual({ start: 900, end: 999 });
  });

  it('单字节区间 bytes=0-0', () => {
    expect(parseRange('bytes=0-0', size)).toEqual({ start: 0, end: 0 });
  });

  it('start >= size → unsatisfiable', () => {
    expect(parseRange('bytes=1000-', size)).toBe('unsatisfiable');
    expect(parseRange('bytes=2000-3000', size)).toBe('unsatisfiable');
  });

  it('suffix=0 → unsatisfiable', () => {
    expect(parseRange('bytes=-0', size)).toBe('unsatisfiable');
  });

  it('end < start 语法非法 → null', () => {
    expect(parseRange('bytes=5-3', size)).toBeNull();
  });

  it('非数字/非法语法 → null', () => {
    expect(parseRange('bytes=abc', size)).toBeNull();
    expect(parseRange('bytes=-', size)).toBeNull();
    expect(parseRange('items=0-5', size)).toBeNull();
    expect(parseRange('bytes=0-1,3-4', size)).toBeNull(); // 多区间 → 回退全量
    expect(parseRange('bytes=1-2-3', size)).toBeNull();
  });

  it('大小写单位不敏感', () => {
    expect(parseRange('BYTES=0-9', size)).toEqual({ start: 0, end: 9 });
  });
});
