import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { File as FileRow, FileCategory, Prisma } from '@prisma/client';
import { Request, Response } from 'express';
import { createReadStream } from 'node:fs';
import { access, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { AuthUser } from '../auth/auth.types';
import { parseRange } from '../common/utils/range';
import { AppConfigService } from '../config/app-config.service';
import { LoggingService } from '../logging/logging.service';
import { PrismaService } from '../prisma/prisma.service';
import { FileTypeFilter, QueryFilesDto } from './dto/query-files.dto';

export interface FileListItem {
  id: number;
  displayName: string;
  category: FileCategory;
  /** 字节数（BigInt，响应拦截器统一转 Number） */
  size: bigint;
  uploaderUsername: string;
  createdAt: Date;
}

export interface FileListResult {
  total: number;
  list: FileListItem[];
}

export interface BatchRemoveResult {
  success: number[];
  failed: { id: number; message: string }[];
}

const TYPE_TO_CATEGORY: Record<Exclude<FileTypeFilter, 'all'>, FileCategory> = {
  image: 'IMAGE',
  video: 'VIDEO',
  pdf: 'PDF',
  other: 'OTHER',
};

/** 允许 inline 预览的类别（T7-2 / 需求 4.3：非白名单一律当附件） */
const PREVIEWABLE_CATEGORIES: readonly FileCategory[] = ['PDF', 'IMAGE', 'VIDEO'];

@Injectable()
export class FilesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfigService,
    private readonly logging: LoggingService,
  ) {}

  /** 文件列表（T6-1，F-50/F-52/F-53/F-55/F-56） */
  async list(query: QueryFilesDto): Promise<FileListResult> {
    const { page, pageSize, sort, order, type } = query;

    const where: Prisma.FileWhereInput = {};
    if (type !== 'all') {
      where.category = TYPE_TO_CATEGORY[type];
    }
    const keyword = query.keyword?.trim();
    if (keyword) {
      where.displayName = { contains: keyword };
    }

    const orderBy: Prisma.FileOrderByWithRelationInput = { [sort]: order };

    const [total, rows] = await this.prisma.$transaction([
      this.prisma.file.count({ where }),
      this.prisma.file.findMany({
        where,
        orderBy,
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: { uploader: { select: { username: true } } },
      }),
    ]);

    return {
      total,
      list: rows.map((row) => ({
        id: row.id,
        displayName: row.displayName,
        category: row.category,
        size: row.size,
        uploaderUsername: row.uploader.username,
        createdAt: row.createdAt,
      })),
    };
  }

  /** T7-1 下载（F-70/F-71）：attachment 原始文件名 + Range 断点续传 */
  async download(id: number, req: Request, res: Response): Promise<void> {
    const { file, filePath } = await this.resolveFile(id);
    this.streamFile(req, res, file, filePath, false);
  }

  /** T7-2 预览流（F-60/F-64）：仅 PDF / 图片 / 视频允许 inline，其余 400；支持 Range（视频拖进度条） */
  async preview(id: number, req: Request, res: Response): Promise<void> {
    const { file, filePath } = await this.resolveFile(id);
    if (!PREVIEWABLE_CATEGORIES.includes(file.category)) {
      throw new BadRequestException('该格式暂不支持在线预览');
    }
    this.streamFile(req, res, file, filePath, true);
  }

  /**
   * T8-1 删除文件（F-80/F-81）：删 DB 行 + 删磁盘文件（不可恢复，D11 无回收站；D16 任意登录用户可删）。
   * 边界：DB 删成功但磁盘删失败 → 记录告警日志（便于人工清理孤儿文件），接口仍视为成功。
   */
  async remove(id: number, operator: AuthUser): Promise<void> {
    const file = await this.prisma.file.findUnique({ where: { id } });
    if (!file) {
      throw new NotFoundException('文件不存在');
    }
    // UploadTask.completedFileId 外键为 ON DELETE SET NULL，自动置空
    await this.prisma.file.delete({ where: { id } });
    await this.deleteStoredFile(file);
    this.logging.audit('file_delete', {
      operatorId: operator.id,
      operatorUsername: operator.username,
      fileId: file.id,
      displayName: file.displayName,
      uploaderId: file.uploaderId,
    });
  }

  /** T8-1 批量删除（F-82）：逐个处理，不因个别失败中断，返回成功/失败清单 */
  async batchRemove(ids: number[], operator: AuthUser): Promise<BatchRemoveResult> {
    const success: number[] = [];
    const failed: { id: number; message: string }[] = [];
    for (const id of ids) {
      try {
        await this.remove(id, operator);
        success.push(id);
      } catch (error) {
        const message =
          error instanceof NotFoundException ? '文件不存在' : error instanceof Error ? error.message : '删除失败';
        failed.push({ id, message });
      }
    }
    return { success, failed };
  }

  /** 删除 data/files 下的磁盘文件；文件本就不存在视为成功，其他失败记录告警日志 */
  private async deleteStoredFile(file: FileRow): Promise<void> {
    const filePath = join(this.config.filesDir, file.storedName);
    try {
      await unlink(filePath);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === 'ENOENT') return;
      const message = error instanceof Error ? error.message : String(error);
      this.logging.error(
        `删除磁盘文件失败（DB 行已删除，磁盘残留需人工清理）: fileId=${file.id} storedName=${file.storedName} path=${filePath}: ${message}`,
        error instanceof Error ? error.stack : undefined,
        'Files',
      );
    }
  }

  private async resolveFile(id: number): Promise<{ file: FileRow; filePath: string }> {
    const file = await this.prisma.file.findUnique({ where: { id } });
    if (!file) {
      throw new NotFoundException('文件不存在');
    }
    // 磁盘随机名（storedName 来自数据库，不含路径分隔符，无法路径穿越）
    const filePath = join(this.config.filesDir, file.storedName);
    try {
      await access(filePath);
    } catch {
      throw new NotFoundException('文件不存在');
    }
    return { file, filePath };
  }

  /** 流式发送文件（支持单区间 Range：206/416，否则 200 全量），全程 createReadStream 不占内存 */
  private streamFile(req: Request, res: Response, file: FileRow, filePath: string, inline: boolean): void {
    const size = Number(file.size);
    const disposition = `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(
      file.displayName,
    )}; filename="${this.asciiFallback(file.displayName)}"`;

    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Content-Disposition', disposition);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Accept-Ranges', 'bytes');

    const range = parseRange(req.headers.range, size);
    if (range === 'unsatisfiable') {
      res.status(416);
      res.setHeader('Content-Range', `bytes */${size}`);
      res.end();
      return;
    }

    const start = range ? range.start : 0;
    const end = range ? range.end : Math.max(0, size - 1);
    if (range) {
      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${size}`);
    } else {
      res.status(200);
    }
    res.setHeader('Content-Length', String(Math.max(0, end - start + 1)));

    const stream = createReadStream(filePath, range ? { start, end } : undefined);
    stream.on('error', () => {
      if (!res.headersSent) {
        res.status(500).end();
      } else {
        res.destroy();
      }
    });
    res.on('close', () => {
      stream.destroy();
    });
    stream.pipe(res);
  }

  /** Content-Disposition 的 ASCII 兜底文件名（避免引号/反斜杠破坏头部） */
  private asciiFallback(name: string): string {
    return name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  }
}
