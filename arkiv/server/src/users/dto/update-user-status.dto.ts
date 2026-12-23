import { ApiProperty } from '@nestjs/swagger';
import { IsIn } from 'class-validator';

export class UpdateUserStatusDto {
  @ApiProperty({ description: '目标状态', enum: ['ACTIVE', 'DISABLED'] })
  @IsIn(['ACTIVE', 'DISABLED'], { message: 'status 只能是 ACTIVE 或 DISABLED' })
  status!: 'ACTIVE' | 'DISABLED';
}
