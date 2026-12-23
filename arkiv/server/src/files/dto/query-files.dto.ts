import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export const FILE_SORT_FIELDS = ['createdAt', 'displayName', 'size'] as const;
export type FileSortField = (typeof FILE_SORT_FIELDS)[number];

export const FILE_TYPE_FILTERS = ['all', 'image', 'video', 'pdf', 'other'] as const;
export type FileTypeFilter = (typeof FILE_TYPE_FILTERS)[number];

/** 文件列表查询参数（T6-1：F-50/F-52/F-53/F-55/F-56） */
export class QueryFilesDto {
  @ApiPropertyOptional({ description: '页码（从 1 开始）', default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'page 必须是整数' })
  @Min(1, { message: 'page 不能小于 1' })
  page: number = 1;

  @ApiPropertyOptional({ description: '每页条数（1~100）', default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'pageSize 必须是整数' })
  @Min(1, { message: 'pageSize 不能小于 1' })
  @Max(100, { message: 'pageSize 不能超过 100' })
  pageSize: number = 20;

  @ApiPropertyOptional({ description: '排序字段', enum: FILE_SORT_FIELDS, default: 'createdAt' })
  @IsOptional()
  @IsIn(FILE_SORT_FIELDS, { message: 'sort 只能是 createdAt / displayName / size' })
  sort: FileSortField = 'createdAt';

  @ApiPropertyOptional({ description: '排序方向', enum: ['asc', 'desc'], default: 'desc' })
  @IsOptional()
  @IsIn(['asc', 'desc'], { message: 'order 只能是 asc 或 desc' })
  order: 'asc' | 'desc' = 'desc';

  @ApiPropertyOptional({ description: '类型筛选', enum: FILE_TYPE_FILTERS, default: 'all' })
  @IsOptional()
  @IsIn(FILE_TYPE_FILTERS, { message: 'type 只能是 all/image/video/pdf/other' })
  type: FileTypeFilter = 'all';

  @ApiPropertyOptional({ description: '按文件名关键字搜索', maxLength: 100 })
  @IsOptional()
  @IsString()
  @MaxLength(100, { message: 'keyword 不能超过 100 个字符' })
  keyword?: string;
}
