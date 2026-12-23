import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class ChangePasswordDto {
  @ApiProperty({ description: '原密码' })
  @IsString()
  @IsNotEmpty({ message: '原密码不能为空' })
  @MaxLength(128)
  oldPassword!: string;

  @ApiProperty({ description: '新密码（最短长度由配置 MIN_PASSWORD_LENGTH 决定，默认 8）' })
  @IsString()
  @IsNotEmpty({ message: '新密码不能为空' })
  @MaxLength(128)
  newPassword!: string;
}
