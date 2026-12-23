import { ApiProperty } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayNotEmpty, IsArray, IsInt, Min } from 'class-validator';

export class BatchDeleteDto {
  @ApiProperty({ description: '要删除的文件 id 列表', example: [1, 2] })
  @IsArray()
  @ArrayNotEmpty({ message: 'ids 不能为空' })
  @ArrayMaxSize(1000, { message: '一次最多删除 1000 个文件' })
  @IsInt({ each: true, message: 'ids 必须是整数数组' })
  @Min(1, { each: true, message: '文件 id 必须大于 0' })
  ids!: number[];
}
