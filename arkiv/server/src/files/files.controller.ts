import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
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
}
