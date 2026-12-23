import { ApiProperty } from '@nestjs/swagger';
import { IsInt, IsNotEmpty, IsString, Matches, Max, MaxLength, Min } from 'class-validator';

export class RegisterUploadDto {
  @ApiProperty({ description: '整文件指纹（MD5 十六进制，32~64 位）', example: 'd41d8cd98f00b204e9800998ecf8427e' })
  @IsString()
  @Matches(/^[a-fA-F0-9]{32,64}$/, { message: 'fingerprint 必须为 32~64 位十六进制字符串' })
  fingerprint!: string;

  @ApiProperty({ description: '原始文件名（列表显示名，重名自动加 (1)）', example: '视频.mp4' })
  @IsString()
  @IsNotEmpty({ message: '文件名不能为空' })
  @MaxLength(255)
  displayName!: string;

  @ApiProperty({ description: '文件大小（字节）', example: 1024 })
  @IsInt()
  @Min(1)
  size!: number;

  @ApiProperty({ description: '分片大小（字节）', example: 5242880 })
  @IsInt()
  @Min(1)
  @Max(1024 * 1024 * 1024)
  chunkSize!: number;

  @ApiProperty({ description: '分片总数（必须等于 ceil(size / chunkSize)）', example: 1 })
  @IsInt()
  @Min(1)
  @Max(1_000_000)
  totalChunks!: number;
}
