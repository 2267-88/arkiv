import { Injectable } from '@nestjs/common';
import { FileCategory, Prisma } from '@prisma/client';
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

const TYPE_TO_CATEGORY: Record<Exclude<FileTypeFilter, 'all'>, FileCategory> = {
  image: 'IMAGE',
  video: 'VIDEO',
  pdf: 'PDF',
  other: 'OTHER',
};

/** 文件列表（T6-1，F-50/F-52/F-53/F-55/F-56） */
@Injectable()
export class FilesService {
  constructor(private readonly prisma: PrismaService) {}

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
}
