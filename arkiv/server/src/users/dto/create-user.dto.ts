import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class CreateUserDto {
  @ApiProperty({ description: '用户名（唯一）', example: 'zhangsan' })
  @IsString()
  @IsNotEmpty({ message: '用户名不能为空' })
  @MaxLength(50)
  username!: string;

  @ApiProperty({ description: '初始密码（最短长度见配置 MIN_PASSWORD_LENGTH，默认 8）' })
  @IsString()
  @IsNotEmpty({ message: '初始密码不能为空' })
  @MaxLength(128)
  password!: string;
}
