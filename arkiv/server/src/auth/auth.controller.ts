import { Body, Controller, Get, HttpCode, HttpStatus, Post, Put, Req, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { CurrentUser } from './decorators/current-user.decorator';
import { Public } from './decorators/public.decorator';
import { AuthService } from './auth.service';
import { AuthUser, AuthenticatedRequest, SESSION_COOKIE_NAME } from './auth.types';
import { ChangePasswordDto } from './dto/change-password.dto';
import { LoginDto } from './dto/login.dto';

@ApiTags('认证')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '登录（F-01、F-06）；成功后 Set-Cookie fms_sid' })
  login(@Body() dto: LoginDto, @Res({ passthrough: true }) res: Response): Promise<AuthUser> {
    return this.authService.login(dto, res);
  }

  @Public()
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '退出登录（F-02）：删除会话并清 Cookie' })
  async logout(@Req() req: AuthenticatedRequest, @Res({ passthrough: true }) res: Response): Promise<null> {
    const sessionId = req.cookies?.[SESSION_COOKIE_NAME];
    await this.authService.logout(sessionId, res);
    return null;
  }

  @Get('me')
  @ApiOperation({ summary: '当前登录用户信息（含 mustChangePassword）' })
  me(@CurrentUser() user: AuthUser): AuthUser {
    return user;
  }

  @Put('password')
  @ApiOperation({ summary: '修改自己的密码（F-05）：踢掉其他会话，保留当前会话' })
  async changePassword(
    @CurrentUser() user: AuthUser,
    @Req() req: AuthenticatedRequest,
    @Body() dto: ChangePasswordDto,
  ): Promise<null> {
    await this.authService.changePassword(user, req.sessionId ?? '', dto);
    return null;
  }
}
