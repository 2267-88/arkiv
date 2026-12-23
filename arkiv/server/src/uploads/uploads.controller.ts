import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Req,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { RegisterUploadDto } from './dto/register-upload.dto';
import { FileView, RegisterResult, UploadChunkResult, UploadProgressView, UploadsService } from './uploads.service';

@ApiTags('分片上传')
@Controller('uploads')
export class UploadsController {
  constructor(private readonly uploadsService: UploadsService) {}

  @Post()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '上传任务登记（F-30/F-31/F-33/F-39）：幂等，返回已传分片' })
  register(@Body() dto: RegisterUploadDto, @CurrentUser() user: AuthUser): Promise<RegisterResult> {
    return this.uploadsService.register(dto, user);
  }

  @Get('by-fingerprint/:fingerprint')
  @ApiOperation({ summary: '按指纹查询上传进度（F-31），无进行中任务返回 null' })
  byFingerprint(
    @Param('fingerprint') fingerprint: string,
    @CurrentUser() user: AuthUser,
  ): Promise<UploadProgressView | null> {
    return this.uploadsService.findByFingerprint(fingerprint, user);
  }

  @Put(':taskId/chunks/:index')
  @ApiOperation({
    summary:
      '上传分片（F-32、F-42）：二进制 body（Content-Type: application/octet-stream），流式写入；请求头 X-Chunk-Md5 校验',
  })
  uploadChunk(
    @Param('taskId') taskId: string,
    @Param('index', ParseIntPipe) index: number,
    @Req() req: Request,
    @Headers('x-chunk-md5') md5: string | undefined,
    @CurrentUser() user: AuthUser,
  ): Promise<UploadChunkResult> {
    return this.uploadsService.uploadChunk(taskId, index, req, md5, user);
  }

  @Post(':taskId/complete')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '合并与校验（F-38、F-23）：分片齐全校验→流式合并→大小校验→入库' })
  complete(@Param('taskId') taskId: string, @CurrentUser() user: AuthUser): Promise<FileView> {
    return this.uploadsService.complete(taskId, user);
  }

  @Delete(':taskId')
  @ApiOperation({ summary: '取消上传（F-34）：仅属主可取消，删除分片与目录' })
  async cancel(@Param('taskId') taskId: string, @CurrentUser() user: AuthUser): Promise<null> {
    await this.uploadsService.cancel(taskId, user);
    return null;
  }
}
