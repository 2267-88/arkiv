import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Request, Response } from 'express';
import { AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { BatchDeleteDto } from './dto/batch-delete.dto';
import { QueryFilesDto } from './dto/query-files.dto';
import { BatchRemoveResult, FileListResult, FilesService } from './files.service';

@ApiTags('文件')
@Controller('files')
export class FilesController {
  constructor(private readonly filesService: FilesService) {}

  @Get()
  @ApiOperation({ summary: '文件列表（F-50~F-56）：分页/排序/类型筛选/关键字搜索' })
  list(@Query() query: QueryFilesDto): Promise<FileListResult> {
    return this.filesService.list(query);
  }

  @Get(':id/download')
  @ApiOperation({ summary: '下载文件（F-70/F-71）：原始文件名 + Range 断点续传' })
  download(@Param('id', ParseIntPipe) id: number, @Req() req: Request, @Res() res: Response): Promise<void> {
    return this.filesService.download(id, req, res);
  }

  @Get(':id/preview')
  @ApiOperation({ summary: '在线预览流（F-60/F-64）：仅 PDF / 图片 / 视频 inline，支持 Range' })
  preview(@Param('id', ParseIntPipe) id: number, @Req() req: Request, @Res() res: Response): Promise<void> {
    return this.filesService.preview(id, req, res);
  }

  @Delete(':id')
  @ApiOperation({ summary: '删除文件（F-80/F-81）：删 DB 行 + 磁盘文件，不可恢复（任意登录用户可删）' })
  async remove(@Param('id', ParseIntPipe) id: number, @CurrentUser() operator: AuthUser): Promise<null> {
    await this.filesService.remove(id, operator);
    return null;
  }

  @Post('batch-delete')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '批量删除（F-82）：逐个处理，返回成功/失败清单' })
  batchRemove(@Body() dto: BatchDeleteDto, @CurrentUser() operator: AuthUser): Promise<BatchRemoveResult> {
    return this.filesService.batchRemove(dto.ids, operator);
  }
}
