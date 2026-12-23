import { ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { File as FileRow, UploadTask } from '@prisma/client';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, rename, rm, stat, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { AuthUser } from '../auth/auth.types';
import { BusinessException } from '../common/business-exception';
import { getDiskFreeBytes } from '../common/utils/disk';
import { nextDisplayName } from '../common/utils/display-name';
import { detectFileType } from '../common/utils/file-type';
import { formatBytes } from '../common/utils/format';
import { AppConfigService } from '../config/app-config.service';
import { LoggingService } from '../logging/logging.service';
import { PrismaService } from '../prisma/prisma.service';
import { RegisterUploadDto } from './dto/register-upload.dto';

export interface RegisterResult {
  taskId: string;
  uploadedChunks: number[];
}

export interface UploadProgressView {
  taskId: string;
  uploadedChunks: number[];
  displayName: string;
  size: bigint;
  chunkSize: number;
  totalChunks: number;
}

export interface UploadChunkResult {
  index: number;
  size: number;
  hash: string;
}

export interface FileView {
  id: number;
  displayName: string;
  ext: string;
  category: string;
  mimeType: string;
  size: bigint;
  createdAt: Date;
}

/**
 * 分片上传后端（M4，F-30~F-43）：
 * T4-1 登记/进度查询、T4-2 分片流式上传+MD5 校验、T4-3 合并校验+重名处理、
 * T4-4 取消、T4-6 磁盘空间预检。
 */
@Injectable()
export class UploadsService {
  private readonly logger = new Logger('Uploads');
  /** 合并互斥：同一任务同一时刻只允许一次合并（T4-3） */
  private readonly mergingTasks = new Set<string>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfigService,
    private readonly logging: LoggingService,
  ) {}

  // ---------------- T4-1 任务登记与进度查询 ----------------

  async register(dto: RegisterUploadDto, user: AuthUser): Promise<RegisterResult> {
    if (dto.size > this.config.maxFileSize) {
      throw new BusinessException('FILE_TOO_LARGE', `文件超过大小限制（最大 ${formatBytes(this.config.maxFileSize)}）`);
    }
    const expectedTotalChunks = Math.ceil(dto.size / dto.chunkSize);
    if (dto.totalChunks !== expectedTotalChunks) {
      throw new BusinessException(
        'VALIDATION_FAILED',
        `chunkSize 与 totalChunks 不一致（按 size/chunkSize 应为 ${expectedTotalChunks} 个分片）`,
      );
    }
    const displayName = dto.displayName.trim();
    if (!displayName) {
      throw new BusinessException('VALIDATION_FAILED', '文件名不能为空');
    }
    const fingerprint = dto.fingerprint.toLowerCase();
    const size = BigInt(dto.size);

    await this.ensureDirs();
    // T4-6 磁盘预检：剩余空间不足直接拒绝登记
    await this.assertDiskSpace(dto.size);

    // 幂等：同用户 + 同指纹 + 同大小 的 UPLOADING 任务直接复用（断点续传关键）
    const existing = await this.prisma.uploadTask.findFirst({
      where: { uploaderId: user.id, fingerprint, size, status: 'UPLOADING' },
      orderBy: { updatedAt: 'desc' },
      include: { chunks: { select: { index: true } } },
    });
    if (existing) {
      if (existing.chunkSize === dto.chunkSize && existing.totalChunks === dto.totalChunks) {
        await mkdir(this.taskDir(existing.id), { recursive: true });
        if (existing.displayName !== displayName) {
          await this.prisma.uploadTask.update({ where: { id: existing.id }, data: { displayName } });
        }
        return {
          taskId: existing.id,
          uploadedChunks: existing.chunks.map((chunk) => chunk.index).sort((a, b) => a - b),
        };
      }
      // 分片参数变了（例如 CHUNK_SIZE 配置调整）：清空旧分片，复用同一任务
      await this.removeTaskData(existing.id);
      await this.prisma.uploadTask.update({
        where: { id: existing.id },
        data: { chunkSize: dto.chunkSize, totalChunks: dto.totalChunks, displayName },
      });
      await mkdir(this.taskDir(existing.id), { recursive: true });
      return { taskId: existing.id, uploadedChunks: [] };
    }

    const task = await this.prisma.uploadTask.create({
      data: {
        fingerprint,
        displayName,
        size,
        chunkSize: dto.chunkSize,
        totalChunks: dto.totalChunks,
        uploaderId: user.id,
        status: 'UPLOADING',
      },
    });
    await mkdir(this.taskDir(task.id), { recursive: true });
    this.logging.audit('upload_register', { userId: user.id, taskId: task.id, displayName, size: dto.size });
    return { taskId: task.id, uploadedChunks: [] };
  }

  async findByFingerprint(fingerprint: string, user: AuthUser): Promise<UploadProgressView | null> {
    const task = await this.prisma.uploadTask.findFirst({
      where: { uploaderId: user.id, fingerprint: fingerprint.toLowerCase(), status: 'UPLOADING' },
      orderBy: { updatedAt: 'desc' },
      include: { chunks: { select: { index: true } } },
    });
    if (!task) return null;
    return {
      taskId: task.id,
      uploadedChunks: task.chunks.map((chunk) => chunk.index).sort((a, b) => a - b),
      displayName: task.displayName,
      size: task.size,
      chunkSize: task.chunkSize,
      totalChunks: task.totalChunks,
    };
  }

  // ---------------- T4-2 分片上传 ----------------

  async uploadChunk(
    taskId: string,
    index: number,
    req: NodeJS.ReadableStream & { headers: Record<string, string | string[] | undefined> },
    md5Header: string | undefined,
    user: AuthUser,
  ): Promise<UploadChunkResult> {
    const task = await this.findOwnedTask(taskId, user);
    if (task.status !== 'UPLOADING') {
      throw new BusinessException('CONFLICT', `上传任务已结束（${task.status}），无法继续上传分片`);
    }
    if (!Number.isInteger(index) || index < 0 || index >= task.totalChunks) {
      throw new BusinessException('VALIDATION_FAILED', `分片序号越界，有效范围 0 ~ ${task.totalChunks - 1}`);
    }

    const expectedSize = this.expectedChunkSize(task, index);
    const contentLength = Number(req.headers['content-length']);
    if (Number.isFinite(contentLength) && contentLength !== expectedSize) {
      throw new BusinessException(
        'CHUNK_INVALID',
        `分片大小不正确（期望 ${expectedSize} 字节，Content-Length 为 ${contentLength}）`,
      );
    }

    const dir = this.taskDir(task.id);
    await mkdir(dir, { recursive: true });
    const tmpPath = join(dir, `${index}.part.tmp`);
    const finalPath = join(dir, `${index}.part`);

    const hash = createHash('md5');
    let bytes = 0;
    let overflow = false;
    const meter = new Transform({
      transform(piece: Buffer, _encoding, callback) {
        bytes += piece.length;
        if (bytes > expectedSize) {
          overflow = true;
          callback(new BusinessException('CHUNK_INVALID', '分片大小超过预期，已拒绝'));
          return;
        }
        hash.update(piece);
        callback(null, piece);
      },
    });

    try {
      await pipeline(req, meter, createWriteStream(tmpPath));
    } catch (error) {
      await unlink(tmpPath).catch(() => undefined);
      if (error instanceof BusinessException) throw error;
      if (overflow) throw new BusinessException('CHUNK_INVALID', '分片大小超过预期，已拒绝');
      this.logger.warn(`分片上传中断: task=${task.id} index=${index}: ${String(error)}`);
      throw new BusinessException('CHUNK_INVALID', '分片上传中断，请重试');
    }

    if (bytes !== expectedSize) {
      await unlink(tmpPath).catch(() => undefined);
      throw new BusinessException('CHUNK_INVALID', `分片大小不正确（期望 ${expectedSize} 字节，实际 ${bytes} 字节）`);
    }

    const md5 = hash.digest('hex');
    if (md5Header && md5Header.toLowerCase() !== md5) {
      await unlink(tmpPath).catch(() => undefined);
      throw new BusinessException('CHUNK_INVALID', '分片校验失败，请重传该分片');
    }

    await rename(tmpPath, finalPath);
    await this.prisma.uploadChunk.upsert({
      where: { taskId_index: { taskId: task.id, index } },
      create: { taskId: task.id, index, size: bytes, hash: md5 },
      update: { size: bytes, hash: md5 },
    });
    // 刷新任务最后动作时间（过期清理依据 F-40）
    await this.prisma.uploadTask.update({ where: { id: task.id }, data: { updatedAt: new Date() } });
    return { index, size: bytes, hash: md5 };
  }

  // ---------------- T4-3 合并与校验 ----------------

  async complete(taskId: string, user: AuthUser): Promise<FileView> {
    const task = await this.findOwnedTask(taskId, user);
    if (task.status === 'COMPLETED') {
      throw new BusinessException('CONFLICT', '上传任务已完成，无需重复合并');
    }
    if (task.status !== 'UPLOADING') {
      throw new BusinessException('CONFLICT', `上传任务状态为 ${task.status}，无法合并`);
    }
    if (this.mergingTasks.has(task.id)) {
      throw new BusinessException('CONFLICT', '该上传任务正在合并中，请稍候');
    }
    this.mergingTasks.add(task.id);
    try {
      return await this.doComplete(task);
    } finally {
      this.mergingTasks.delete(task.id);
    }
  }

  private async doComplete(task: UploadTask): Promise<FileView> {
    // 1. 分片齐全校验
    const chunks = await this.prisma.uploadChunk.findMany({
      where: { taskId: task.id },
      orderBy: { index: 'asc' },
    });
    const uploaded = new Set(chunks.map((chunk) => chunk.index));
    const missing: number[] = [];
    for (let i = 0; i < task.totalChunks; i++) {
      if (!uploaded.has(i)) missing.push(i);
    }
    if (missing.length > 0) {
      const preview = missing.slice(0, 10).join(', ') + (missing.length > 10 ? ' 等' : '');
      throw new BusinessException('MERGE_FAILED', `分片不完整，缺少 ${missing.length} 个分片（${preview}）`);
    }

    // 2. 合并前磁盘预检（T4-6）：剩余空间不足则拒绝
    await this.assertDiskSpace(Number(task.size));
    await this.ensureDirs();

    // 3. 按 index 顺序流式合并（不整体读入内存），先落盘到 data/files/<storedName>
    const storedName = randomUUID();
    const destPath = join(this.config.filesDir, storedName);
    const out = createWriteStream(destPath);
    try {
      for (let i = 0; i < task.totalChunks; i++) {
        const chunkPath = this.chunkPath(task.id, i);
        const rs = createReadStream(chunkPath);
        for await (const piece of rs) {
          if (!out.write(piece)) {
            await once(out, 'drain');
          }
        }
      }
      await new Promise<void>((resolve, reject) => {
        out.end(() => resolve());
        out.once('error', reject);
      });
    } catch (error) {
      out.destroy();
      await rm(destPath, { force: true }).catch(() => undefined);
      const message = error instanceof Error ? error.message : String(error);
      this.logging.error(
        `上传任务 ${task.id} 合并失败: ${message}`,
        error instanceof Error ? error.stack : undefined,
        'Uploads',
      );
      throw new BusinessException('MERGE_FAILED', '文件合并失败，请重新上传');
    }

    // 4. 合并后校验大小（4.2：不出坏文件）
    const merged = await stat(destPath);
    if (merged.size !== Number(task.size)) {
      await rm(destPath, { force: true }).catch(() => undefined);
      await this.prisma.uploadTask.update({ where: { id: task.id }, data: { status: 'FAILED' } });
      // 失败不留半成品（3.4.4）：清掉分片记录与分片目录
      await this.removeTaskData(task.id);
      this.logging.warn(
        `上传任务 ${task.id} 合并后大小校验失败：期望 ${task.size} 字节，实际 ${merged.size} 字节`,
        'Uploads',
      );
      this.logging.audit('upload_failed', {
        taskId: task.id,
        expected: Number(task.size),
        actual: merged.size,
      });
      throw new BusinessException(
        'MERGE_FAILED',
        `文件大小校验失败（期望 ${Number(task.size)} 字节，实际 ${merged.size} 字节），请重新上传`,
      );
    }

    // 5. 写 File 行（displayName 重名自动加 (1)，F-23）+ 任务置 COMPLETED + 清分片记录
    const fileType = detectFileType(task.displayName);
    const uniqueName = await nextDisplayName(task.displayName, async (candidate) => {
      const found = await this.prisma.file.findFirst({ where: { displayName: candidate }, select: { id: true } });
      return found !== null;
    });
    const file = await this.prisma.$transaction(async (tx) => {
      const created = await tx.file.create({
        data: {
          displayName: uniqueName,
          storedName,
          ext: fileType.ext,
          category: fileType.category,
          mimeType: fileType.mimeType,
          size: task.size,
          uploaderId: task.uploaderId,
        },
      });
      await tx.uploadTask.update({
        where: { id: task.id },
        data: { status: 'COMPLETED', completedFileId: created.id },
      });
      await tx.uploadChunk.deleteMany({ where: { taskId: task.id } });
      return created;
    });

    // 6. 删除分片目录
    await rm(this.taskDir(task.id), { recursive: true, force: true }).catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      this.logging.warn(`删除分片目录失败: task=${task.id}: ${message}`, 'Uploads');
    });

    this.logging.audit('upload_complete', {
      taskId: task.id,
      fileId: file.id,
      displayName: file.displayName,
      size: Number(file.size),
    });
    return this.toFileView(file);
  }

  // ---------------- T4-4 取消上传 ----------------

  async cancel(taskId: string, user: AuthUser): Promise<void> {
    const task = await this.findOwnedTask(taskId, user);
    if (task.status === 'COMPLETED') {
      throw new BusinessException('CONFLICT', '上传任务已完成，不能取消');
    }
    if (task.status === 'EXPIRED' || task.status === 'FAILED') {
      throw new BusinessException('CONFLICT', '上传任务已结束，不能取消');
    }
    await this.removeTaskData(task.id);
    if (task.status !== 'CANCELED') {
      await this.prisma.uploadTask.update({ where: { id: task.id }, data: { status: 'CANCELED' } });
    }
    this.logging.audit('upload_cancel', { userId: user.id, taskId: task.id });
  }

  // ---------------- 内部工具 ----------------

  private async findOwnedTask(taskId: string, user: AuthUser): Promise<UploadTask> {
    const task = await this.prisma.uploadTask.findUnique({ where: { id: taskId } });
    if (!task) {
      throw new BusinessException('UPLOAD_TASK_NOT_FOUND');
    }
    if (task.uploaderId !== user.id) {
      throw new ForbiddenException('没有权限操作此上传任务');
    }
    return task;
  }

  /** 第 index 个分片的期望字节数（最后一片可能不足 chunkSize） */
  private expectedChunkSize(task: UploadTask, index: number): number {
    if (index === task.totalChunks - 1) {
      return Number(task.size) - task.chunkSize * (task.totalChunks - 1);
    }
    return task.chunkSize;
  }

  private taskDir(taskId: string): string {
    return join(this.config.uploadsDir, taskId);
  }

  private chunkPath(taskId: string, index: number): string {
    return join(this.taskDir(taskId), `${index}.part`);
  }

  private async ensureDirs(): Promise<void> {
    await mkdir(this.config.filesDir, { recursive: true });
    await mkdir(this.config.uploadsDir, { recursive: true });
  }

  private async assertDiskSpace(requiredBytes: number): Promise<void> {
    const free = await getDiskFreeBytes(this.config.dataDir);
    if (free < requiredBytes) {
      throw new BusinessException(
        'DISK_INSUFFICIENT',
        `磁盘空间不足：剩余 ${formatBytes(free)}，需要 ${formatBytes(requiredBytes)}`,
      );
    }
  }

  private async removeTaskData(taskId: string): Promise<void> {
    await this.prisma.uploadChunk.deleteMany({ where: { taskId } });
    await rm(this.taskDir(taskId), { recursive: true, force: true }).catch(() => undefined);
  }

  private toFileView(file: FileRow): FileView {
    return {
      id: file.id,
      displayName: file.displayName,
      ext: file.ext,
      category: file.category,
      mimeType: file.mimeType,
      size: file.size,
      createdAt: file.createdAt,
    };
  }
}
