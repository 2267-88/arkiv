import { Injectable, NotFoundException } from '@nestjs/common';
import { User } from '@prisma/client';
import { hash } from 'bcryptjs';
import { AuthUser } from '../auth/auth.types';
import { BusinessException } from '../common/business-exception';
import { AppConfigService } from '../config/app-config.service';
import { LoggingService } from '../logging/logging.service';
import { PrismaService } from '../prisma/prisma.service';
import { CreateUserDto } from './dto/create-user.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { UpdateUserStatusDto } from './dto/update-user-status.dto';

/** 返回给前端的用户信息（绝不包含 passwordHash） */
export interface UserView {
  id: number;
  username: string;
  role: 'SUPER_ADMIN' | 'SUB_ADMIN';
  status: 'ACTIVE' | 'DISABLED';
  mustChangePassword: boolean;
  createdAt: Date;
}

const BCRYPT_ROUNDS = 10;

/**
 * 用户管理（F-10~F-13，仅超管：角色校验在 RolesGuard）。
 * 不提供删除账号接口（D13，用禁用代替）；超管账号不允许被禁用/重置（防自锁）。
 */
@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfigService,
    private readonly logging: LoggingService,
  ) {}

  async list(): Promise<UserView[]> {
    const users = await this.prisma.user.findMany({ orderBy: { id: 'asc' } });
    return users.map(toUserView);
  }

  async create(dto: CreateUserDto, operator: AuthUser): Promise<UserView> {
    const username = dto.username.trim();
    if (!username) {
      throw new BusinessException('VALIDATION_FAILED', '用户名不能为空');
    }
    this.assertPasswordStrength(dto.password);

    const existing = await this.prisma.user.findUnique({ where: { username } });
    if (existing) {
      throw new BusinessException('USERNAME_EXISTS');
    }

    const passwordHash = await hash(dto.password, BCRYPT_ROUNDS);
    const created = await this.prisma.user.create({
      data: {
        username,
        passwordHash,
        role: 'SUB_ADMIN',
        status: 'ACTIVE',
        mustChangePassword: true,
      },
    });
    this.logging.audit('user_create', { operatorId: operator.id, userId: created.id, username });
    return toUserView(created);
  }

  /** 重置密码（F-12）：mustChangePassword=true，并踢掉该用户所有会话 */
  async resetPassword(id: number, dto: ResetPasswordDto, operator: AuthUser): Promise<void> {
    const user = await this.getUserOr404(id);
    this.assertNotSuperAdmin(user);
    this.assertPasswordStrength(dto.password);

    const passwordHash = await hash(dto.password, BCRYPT_ROUNDS);
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id },
        data: { passwordHash, mustChangePassword: true, failedAttempts: 0, lockedUntil: null },
      }),
      this.prisma.session.deleteMany({ where: { userId: id } }),
    ]);
    this.logging.audit('user_reset_password', { operatorId: operator.id, userId: id, username: user.username });
  }

  /** 禁用/启用（F-13）：禁用时删除该用户所有 Session（立即踢下线），其文件保留 */
  async updateStatus(id: number, dto: UpdateUserStatusDto, operator: AuthUser): Promise<UserView> {
    const user = await this.getUserOr404(id);
    this.assertNotSuperAdmin(user);
    if (user.status === dto.status) {
      return toUserView(user);
    }

    if (dto.status === 'DISABLED') {
      const [updated] = await this.prisma.$transaction([
        this.prisma.user.update({ where: { id }, data: { status: 'DISABLED' } }),
        this.prisma.session.deleteMany({ where: { userId: id } }),
      ]);
      this.logging.audit('user_disable', { operatorId: operator.id, userId: id, username: user.username });
      return toUserView(updated);
    }

    const updated = await this.prisma.user.update({ where: { id }, data: { status: 'ACTIVE' } });
    this.logging.audit('user_enable', { operatorId: operator.id, userId: id, username: user.username });
    return toUserView(updated);
  }

  private assertPasswordStrength(password: string): void {
    const minLength = this.config.minPasswordLength;
    if (password.length < minLength) {
      throw new BusinessException('PASSWORD_TOO_WEAK', `密码至少 ${minLength} 位`);
    }
  }

  private assertNotSuperAdmin(user: User): void {
    if (user.role === 'SUPER_ADMIN') {
      throw new BusinessException('CANNOT_MODIFY_SUPER_ADMIN');
    }
  }

  private async getUserOr404(id: number): Promise<User> {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) {
      throw new NotFoundException('用户不存在');
    }
    return user;
  }
}

function toUserView(user: User): UserView {
  return {
    id: user.id,
    username: user.username,
    role: user.role,
    status: user.status,
    mustChangePassword: user.mustChangePassword,
    createdAt: user.createdAt,
  };
}
