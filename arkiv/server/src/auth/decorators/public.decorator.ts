import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';

/** 标记接口/控制器无需登录（AuthGuard 放行） */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
