import { categoryForExt, detectFileType, extractExt, mimeTypeForExt } from './file-type';

describe('file-type 映射（需求 3.3.1）', () => {
  it('图片 6 种格式归 IMAGE 且 MIME 正确', () => {
    for (const ext of ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp']) {
      expect(categoryForExt(ext)).toBe('IMAGE');
    }
    expect(mimeTypeForExt('jpg')).toBe('image/jpeg');
    expect(mimeTypeForExt('jpeg')).toBe('image/jpeg');
    expect(mimeTypeForExt('png')).toBe('image/png');
    expect(mimeTypeForExt('gif')).toBe('image/gif');
    expect(mimeTypeForExt('webp')).toBe('image/webp');
    expect(mimeTypeForExt('bmp')).toBe('image/bmp');
  });

  it('视频 mp4/webm/m4v 归 VIDEO（m4v 的 MIME 是 video/mp4）', () => {
    expect(categoryForExt('mp4')).toBe('VIDEO');
    expect(mimeTypeForExt('mp4')).toBe('video/mp4');
    expect(categoryForExt('webm')).toBe('VIDEO');
    expect(mimeTypeForExt('webm')).toBe('video/webm');
    expect(categoryForExt('m4v')).toBe('VIDEO');
    expect(mimeTypeForExt('m4v')).toBe('video/mp4');
  });

  it('其他视频格式（mov/mkv/avi/flv）也归 VIDEO（能否播放由前端 error 兜底）', () => {
    for (const ext of ['mov', 'mkv', 'avi', 'flv']) {
      expect(categoryForExt(ext)).toBe('VIDEO');
    }
    expect(mimeTypeForExt('mov')).toBe('video/quicktime');
    expect(mimeTypeForExt('mkv')).toBe('video/x-matroska');
    expect(mimeTypeForExt('avi')).toBe('video/x-msvideo');
  });

  it('pdf 归 PDF', () => {
    expect(categoryForExt('pdf')).toBe('PDF');
    expect(mimeTypeForExt('pdf')).toBe('application/pdf');
  });

  it('其他格式归 OTHER，常见格式给精确 MIME，未知给 octet-stream', () => {
    expect(categoryForExt('docx')).toBe('OTHER');
    expect(mimeTypeForExt('docx')).toContain('wordprocessingml');
    expect(mimeTypeForExt('zip')).toBe('application/zip');
    expect(mimeTypeForExt('txt')).toBe('text/plain');
    expect(mimeTypeForExt('no-such-ext')).toBe('application/octet-stream');
    expect(categoryForExt('')).toBe('OTHER');
  });

  it('detectFileType 按文件名识别且大小写不敏感', () => {
    expect(detectFileType('A.PDF')).toEqual({ ext: 'pdf', category: 'PDF', mimeType: 'application/pdf' });
    expect(detectFileType('photo.JPG')).toEqual({ ext: 'jpg', category: 'IMAGE', mimeType: 'image/jpeg' });
    expect(detectFileType('noext')).toEqual({ ext: '', category: 'OTHER', mimeType: 'application/octet-stream' });
    expect(detectFileType('.gitignore').ext).toBe('');
    expect(detectFileType('archive.tar.gz')).toEqual({ ext: 'gz', category: 'OTHER', mimeType: 'application/gzip' });
  });

  it('extractExt 边界：多点取最后一段、隐藏文件/以点结尾视为无扩展名', () => {
    expect(extractExt('archive.tar.gz')).toBe('gz');
    expect(extractExt('weird.')).toBe('');
    expect(extractExt('.hidden')).toBe('');
    expect(extractExt('   spaced.MP4 ')).toBe('mp4');
  });
});
