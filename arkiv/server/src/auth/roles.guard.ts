import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthUser } from './auth.types';
import { ROLES_KEY } from './decorators/roles.decorator';

/**
 * 角色守卫（T3-1）：在 AuthGuard 之后全局执行。
 * 接口/控制器标了 @Roles(...) 时校验 request.user.role；子管理员直接调超管接口返回 403（4.3：权限必须在服务端校验）。
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const roles = this.reflector.getAllAndOverride<string[]>(ROLES_KEY, [context.getHandler(), context.getClass()]);
    if (!roles || roles.length === 0) return true;

    const request = context.switchToHttp().getRequest<{ user?: AuthUser }>();
    if (!request.user) {
      throw new UnauthorizedException('未登录或登录已过期');
    }
    if (!roles.includes(request.user.role)) {
      throw new ForbiddenException('没有权限执行此操作');
    }
    return true;
  }
}
