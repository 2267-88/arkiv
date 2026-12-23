import { Body, Controller, Get, Param, ParseIntPipe, Post, Put } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { CreateUserDto } from './dto/create-user.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { UpdateUserStatusDto } from './dto/update-user-status.dto';
import { UserView, UsersService } from './users.service';

@ApiTags('用户管理')
@Controller('users')
@Roles('SUPER_ADMIN')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  @ApiOperation({ summary: '子管理员列表（F-10，仅超管）' })
  list(): Promise<UserView[]> {
    return this.usersService.list();
  }

  @Post()
  @ApiOperation({ summary: '新增子管理员（F-11，仅超管）' })
  create(@Body() dto: CreateUserDto, @CurrentUser() operator: AuthUser): Promise<UserView> {
    return this.usersService.create(dto, operator);
  }

  @Put(':id/password')
  @ApiOperation({ summary: '重置密码（F-12，仅超管）：踢掉该用户所有会话' })
  async resetPassword(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ResetPasswordDto,
    @CurrentUser() operator: AuthUser,
  ): Promise<null> {
    await this.usersService.resetPassword(id, dto, operator);
    return null;
  }

  @Put(':id/status')
  @ApiOperation({ summary: '禁用/启用（F-13，仅超管）：禁用时立即踢下线' })
  updateStatus(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateUserStatusDto,
    @CurrentUser() operator: AuthUser,
  ): Promise<UserView> {
    return this.usersService.updateStatus(id, dto, operator);
  }
}
