import { Controller, Get, Param, ParseIntPipe, Query, Req, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Request, Response } from 'express';
import { QueryFilesDto } from './dto/query-files.dto';
import { FileListResult, FilesService } from './files.service';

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
}
