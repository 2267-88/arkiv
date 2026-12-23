import { nextDisplayName, splitFileName } from './display-name';

describe('splitFileName', () => {
  it('拆分普通扩展名', () => {
    expect(splitFileName('report.pdf')).toEqual({ base: 'report', ext: '.pdf' });
  });

  it('多点文件名按最后一个点拆分', () => {
    expect(splitFileName('archive.tar.gz')).toEqual({ base: 'archive.tar', ext: '.gz' });
  });

  it('无扩展名时 ext 为空', () => {
    expect(splitFileName('Makefile')).toEqual({ base: 'Makefile', ext: '' });
  });

  it('隐藏文件（点开头）视为无扩展名', () => {
    expect(splitFileName('.gitignore')).toEqual({ base: '.gitignore', ext: '' });
  });

  it('以点结尾视为无扩展名', () => {
    expect(splitFileName('weird.')).toEqual({ base: 'weird.', ext: '' });
  });
});

describe('nextDisplayName', () => {
  const makeExists = (names: string[]) => {
    const set = new Set(names);
    return (candidate: string) => set.has(candidate);
  };

  it('不存在同名时返回原名', async () => {
    await expect(nextDisplayName('a.pdf', makeExists([]))).resolves.toBe('a.pdf');
  });

  it('同名时追加 (1)', async () => {
    await expect(nextDisplayName('a.pdf', makeExists(['a.pdf']))).resolves.toBe('a(1).pdf');
  });

  it('(1) 也被占用时递增到 (2)', async () => {
    await expect(nextDisplayName('a.pdf', makeExists(['a.pdf', 'a(1).pdf']))).resolves.toBe('a(2).pdf');
  });

  it('多个连续占用时跳过已占用序号', async () => {
    await expect(
      nextDisplayName('report.docx', makeExists(['report.docx', 'report(1).docx', 'report(2).docx', 'report(4).docx'])),
    ).resolves.toBe('report(3).docx');
  });

  it('无扩展名时序号追加在末尾', async () => {
    await expect(nextDisplayName('Makefile', makeExists(['Makefile']))).resolves.toBe('Makefile(1)');
  });

  it('多点文件名在扩展名前追加序号', async () => {
    await expect(nextDisplayName('a.tar.gz', makeExists(['a.tar.gz']))).resolves.toBe('a.tar(1).gz');
  });

  it('支持异步 exists', async () => {
    const exists = async (candidate: string) => candidate === 'x.txt' || candidate === 'x(1).txt';
    await expect(nextDisplayName('x.txt', exists)).resolves.toBe('x(2).txt');
  });

  it('传入的已是 (1) 名字且同名时继续递增', async () => {
    await expect(nextDisplayName('a(1).pdf', makeExists(['a(1).pdf']))).resolves.toBe('a(1)(1).pdf');
  });
});
