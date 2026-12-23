import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser, AuthenticatedRequest, SESSION_COOKIE_NAME } from './auth.types';
import { IS_PUBLIC_KEY } from './decorators/public.decorator';

/** 无需登录即可访问的路径前缀（F-01 / T0-2：文档与健康检查） */
const PUBLIC_PATHS = ['/api/docs', '/api/health'];

/**
 * 全局会话守卫（T2-4）：
 * Cookie(fms_sid) → Session 存在 → 未过期（SESSION_HOURS）→ 用户 status=ACTIVE（双保险，禁用账号即使会话还在也拒绝）。
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') return true;

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const path = (request.originalUrl ?? request.url).split('?')[0];
    if (
      PUBLIC_PATHS.some((prefix) => path === prefix || path.startsWith(`${prefix}/`) || path.startsWith(`${prefix}-`))
    ) {
      return true;
    }

    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const sessionId = request.cookies?.[SESSION_COOKIE_NAME];
    if (!sessionId) {
      throw new UnauthorizedException('未登录或登录已过期');
    }

    const session = await this.prisma.session.findUnique({
      where: { id: sessionId },
      include: { user: true },
    });
    if (!session) {
      throw new UnauthorizedException('未登录或登录已过期');
    }
    if (session.expiresAt.getTime() <= Date.now()) {
      await this.prisma.session.deleteMany({ where: { id: session.id } });
      throw new UnauthorizedException('未登录或登录已过期');
    }
    if (session.user.status !== 'ACTIVE') {
      throw new UnauthorizedException('账号已被禁用');
    }

    const user: AuthUser = {
      id: session.user.id,
      username: session.user.username,
      role: session.user.role,
      mustChangePassword: session.user.mustChangePassword,
    };
    request.user = user;
    request.sessionId = session.id;
    return true;
  }
}
