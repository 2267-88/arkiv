import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class ResetPasswordDto {
  @ApiProperty({ description: '新密码（最短长度见配置 MIN_PASSWORD_LENGTH，默认 8）' })
  @IsString()
  @IsNotEmpty({ message: '新密码不能为空' })
  @MaxLength(128)
  password!: string;
}
