import { Injectable } from '@nestjs/common';
import { compare, hash } from 'bcryptjs';
import { Response } from 'express';
import { AppConfigService } from '../config/app-config.service';
import { BusinessException } from '../common/business-exception';
import { LoggingService } from '../logging/logging.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser, SESSION_COOKIE_NAME } from './auth.types';
import { ChangePasswordDto } from './dto/change-password.dto';
import { LoginDto } from './dto/login.dto';

/** 密码 bcrypt 计算轮数（T2-1） */
const BCRYPT_ROUNDS = 10;

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfigService,
    private readonly logging: LoggingService,
  ) {}

  /**
   * 登录（F-01、F-06）：
   * - 不区分"用户不存在/密码错误"，统一 10001；
   * - 连续失败 LOGIN_MAX_FAILS 次锁定 LOCK_MINUTES 分钟，锁定期间正确密码也拒绝并返回剩余分钟；
   * - 成功登录清零失败计数并创建会话（Set-Cookie HttpOnly）。
   */
  async login(dto: LoginDto, res: Response): Promise<AuthUser> {
    const now = new Date();
    const username = dto.username.trim();
    const user = await this.prisma.user.findUnique({ where: { username } });

    if (!user) {
      this.logging.audit('login_fail', { username, reason: 'user_not_found' });
      throw new BusinessException('USERNAME_OR_PASSWORD_ERROR');
    }

    if (user.status === 'DISABLED') {
      this.logging.audit('login_fail', { username, userId: user.id, reason: 'disabled' });
      throw new BusinessException('ACCOUNT_DISABLED');
    }

    // 锁定期间即使密码正确也拒绝，返回剩余锁定时间
    if (user.lockedUntil && user.lockedUntil.getTime() > now.getTime()) {
      const minutes = Math.ceil((user.lockedUntil.getTime() - now.getTime()) / 60_000);
      this.logging.audit('login_fail', { username, userId: user.id, reason: 'locked' });
      throw new BusinessException('ACCOUNT_LOCKED', `账号被锁定，还剩 ${minutes} 分钟`);
    }

    const passwordOk = await compare(dto.password, user.passwordHash);
    if (!passwordOk) {
      const failedAttempts = user.failedAttempts + 1;
      if (failedAttempts >= this.config.loginMaxFails) {
        const lockedUntil = new Date(now.getTime() + this.config.lockMinutes * 60_000);
        await this.prisma.user.update({ where: { id: user.id }, data: { failedAttempts: 0, lockedUntil } });
        this.logging.audit('login_fail', { username, userId: user.id, reason: 'locked_now' });
        throw new BusinessException('ACCOUNT_LOCKED', `账号被锁定，还剩 ${this.config.lockMinutes} 分钟`);
      }
      await this.prisma.user.update({ where: { id: user.id }, data: { failedAttempts } });
      this.logging.audit('login_fail', { username, userId: user.id, reason: 'bad_password', failedAttempts });
      throw new BusinessException('USERNAME_OR_PASSWORD_ERROR');
    }

    // 登录成功：清零失败计数与锁定状态，创建会话（过期时间 = 现在 + SESSION_HOURS）
    const expiresAt = new Date(now.getTime() + this.config.sessionHours * 3_600_000);
    const session = await this.prisma.session.create({ data: { userId: user.id, expiresAt } });
    await this.prisma.user.update({ where: { id: user.id }, data: { failedAttempts: 0, lockedUntil: null } });
    this.setSessionCookie(res, session.id, this.config.sessionHours * 3600);
    this.logging.audit('login_success', { userId: user.id, username: user.username });
    return this.toAuthUser(user);
  }

  /** 退出登录（F-02）：删除 Session 行 + 清 Cookie，立即失效 */
  async logout(sessionId: string | undefined, res: Response): Promise<void> {
    if (sessionId) {
      return this.prisma.session.deleteMany({ where: { id: sessionId } }).then(() => {
        this.logging.audit('logout', { sessionId });
        this.clearSessionCookie(res);
      });
    }
    this.clearSessionCookie(res);
  }

  /** 修改自己的密码（F-05）：校验原密码/新密码强度，改完踢掉该用户其他会话（保留当前会话），清 mustChangePassword */
  async changePassword(current: AuthUser, sessionId: string, dto: ChangePasswordDto): Promise<void> {
    const minLength = this.config.minPasswordLength;
    if (dto.newPassword.length < minLength) {
      throw new BusinessException('PASSWORD_TOO_WEAK', `密码至少 ${minLength} 位`);
    }

    const user = await this.prisma.user.findUnique({ where: { id: current.id } });
    if (!user) {
      throw new BusinessException('UNAUTHORIZED');
    }
    const oldOk = await compare(dto.oldPassword, user.passwordHash);
    if (!oldOk) {
      throw new BusinessException('ORIGINAL_PASSWORD_ERROR');
    }

    const passwordHash = await hash(dto.newPassword, BCRYPT_ROUNDS);
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: user.id },
        data: { passwordHash, mustChangePassword: false },
      }),
      this.prisma.session.deleteMany({ where: { userId: user.id, id: { not: sessionId } } }),
    ]);
    this.logging.audit('password_change', { userId: user.id, username: user.username });
  }

  private toAuthUser(user: {
    id: number;
    username: string;
    role: 'SUPER_ADMIN' | 'SUB_ADMIN';
    mustChangePassword: boolean;
  }): AuthUser {
    return {
      id: user.id,
      username: user.username,
      role: user.role,
      mustChangePassword: user.mustChangePassword,
    };
  }

  private setSessionCookie(res: Response, sessionId: string, maxAgeSeconds: number): void {
    res.cookie(SESSION_COOKIE_NAME, sessionId, {
      httpOnly: true,
      sameSite: 'lax',
      secure: this.config.cookieSecure,
      path: '/',
      maxAge: maxAgeSeconds * 1000,
    });
  }

  private clearSessionCookie(res: Response): void {
    res.clearCookie(SESSION_COOKIE_NAME, {
      httpOnly: true,
      sameSite: 'lax',
      secure: this.config.cookieSecure,
      path: '/',
    });
  }
}
