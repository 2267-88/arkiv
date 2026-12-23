import { hashSync } from 'bcryptjs';

// NestJS 12 的 @nestjs/common / @nestjs/config 为纯 ESM，Jest(CJS) 无法直接 require。
// 本单测只验证 AuthService 的纯业务逻辑（不依赖 Nest DI/HTTP），这里替身掉这两个模块。
jest.mock('@nestjs/common', () => {
  class HttpException extends Error {
    constructor(
      message: string,
      private readonly status = 200,
    ) {
      super(message);
    }
    getStatus(): number {
      return this.status;
    }
  }
  return {
    HttpException,
    HttpStatus: { OK: 200, BAD_REQUEST: 400, UNAUTHORIZED: 401, FORBIDDEN: 403, NOT_FOUND: 404 },
    Injectable: () => (target: unknown) => target,
    Logger: class {},
  };
});
jest.mock('@nestjs/config', () => ({ ConfigService: class ConfigService {} }));

import { BusinessException } from '../common/business-exception';
import { AuthService } from './auth.service';

interface MockUser {
  id: number;
  username: string;
  passwordHash: string;
  role: 'SUPER_ADMIN' | 'SUB_ADMIN';
  status: 'ACTIVE' | 'DISABLED';
  mustChangePassword: boolean;
  failedAttempts: number;
  lockedUntil: Date | null;
}

/** 断言 promise 以指定业务码的 BusinessException 拒绝 */
async function expectBizError(promise: Promise<unknown>, code: number, messagePart?: string): Promise<void> {
  let caught: unknown;
  try {
    await promise;
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(BusinessException);
  const biz = caught as BusinessException;
  expect(biz.bizCode).toBe(code);
  if (messagePart !== undefined) {
    expect(biz.message).toContain(messagePart);
  }
}

describe('AuthService 登录锁定与改密逻辑（F-01/F-05/F-06）', () => {
  const password = 'CorrectPass123';
  // 低轮数仅为加快单测（bcrypt 算法不变）
  const passwordHash = hashSync(password, 4);

  function makeUser(overrides: Partial<MockUser> = {}): MockUser {
    return {
      id: 1,
      username: 'u1',
      passwordHash,
      role: 'SUB_ADMIN',
      status: 'ACTIVE',
      mustChangePassword: false,
      failedAttempts: 0,
      lockedUntil: null,
      ...overrides,
    };
  }

  function setup(user: MockUser | null) {
    const prisma = {
      user: {
        findUnique: jest.fn().mockResolvedValue(user),
        update: jest.fn().mockResolvedValue(user),
      },
      session: {
        create: jest.fn().mockResolvedValue({ id: 'sid-1' }),
        deleteMany: jest.fn(),
      },
      $transaction: jest.fn().mockResolvedValue([]),
    };
    const config = { loginMaxFails: 5, lockMinutes: 15, sessionHours: 24, cookieSecure: false, minPasswordLength: 8 };
    const logging = { audit: jest.fn(), warn: jest.fn(), error: jest.fn() };
    const service = new AuthService(prisma as never, config as never, logging as never);
    const res = { cookie: jest.fn(), clearCookie: jest.fn() };
    return { prisma, logging, service, res };
  }

  it('用户不存在 → 10001（不暴露用户是否存在）', async () => {
    const { service, res } = setup(null);
    await expectBizError(service.login({ username: 'u1', password }, res as never), 10001);
  });

  it('禁用账号 → 10003', async () => {
    const { service, res, prisma } = setup(makeUser({ status: 'DISABLED' }));
    await expectBizError(service.login({ username: 'u1', password }, res as never), 10003);
    expect(prisma.session.create).not.toHaveBeenCalled();
  });

  it('密码错误未达阈值 → failedAttempts+1 并返回 10001', async () => {
    const { service, res, prisma } = setup(makeUser({ failedAttempts: 2 }));
    await expectBizError(service.login({ username: 'u1', password: 'WrongPass123' }, res as never), 10001);
    expect(prisma.user.update).toHaveBeenCalledWith({ where: { id: 1 }, data: { failedAttempts: 3 } });
    expect(prisma.session.create).not.toHaveBeenCalled();
  });

  it('失败达到 5 次 → 置 lockedUntil=now+15 分钟，返回 10002 含剩余分钟，不发会话', async () => {
    const { service, res, prisma } = setup(makeUser({ failedAttempts: 4 }));
    const before = Date.now();
    await expectBizError(service.login({ username: 'u1', password: 'WrongPass123' }, res as never), 10002, '还剩 15 分钟');
    const call = prisma.user.update.mock.calls[0][0] as { data: { failedAttempts: number; lockedUntil: Date } };
    expect(call.data.failedAttempts).toBe(0);
    expect(call.data.lockedUntil.getTime()).toBeGreaterThanOrEqual(before + 15 * 60_000 - 1000);
    expect(call.data.lockedUntil.getTime()).toBeLessThanOrEqual(Date.now() + 15 * 60_000 + 1000);
    expect(prisma.session.create).not.toHaveBeenCalled();
  });

  it('锁定期内即使密码正确也拒绝，并返回剩余锁定分钟（向上取整）', async () => {
    const { service, res, prisma } = setup(makeUser({ lockedUntil: new Date(Date.now() + 10 * 60_000) }));
    await expectBizError(service.login({ username: 'u1', password }, res as never), 10002, '账号被锁定，还剩 10 分钟');
    expect(prisma.session.create).not.toHaveBeenCalled();
  });

  it('锁定到期后（lockedUntil 已过）正确密码可登录，清零失败计数并下发 HttpOnly Cookie', async () => {
    const { service, res, prisma } = setup(makeUser({ failedAttempts: 2, lockedUntil: new Date(Date.now() - 60_000) }));
    const result = await service.login({ username: 'u1', password }, res as never);
    expect(result).toMatchObject({ id: 1, username: 'u1', role: 'SUB_ADMIN', mustChangePassword: false });
    expect(prisma.session.create).toHaveBeenCalledTimes(1);
    expect(prisma.user.update).toHaveBeenCalledWith({ where: { id: 1 }, data: { failedAttempts: 0, lockedUntil: null } });
    expect(res.cookie).toHaveBeenCalledWith(
      'fms_sid',
      'sid-1',
      expect.objectContaining({ httpOnly: true, sameSite: 'lax', path: '/', maxAge: 24 * 3600 * 1000 }),
    );
  });

  it('changePassword：新密码过短 → 10004；原密码错误 → 10005', async () => {
    const { service } = setup(makeUser());
    const current = { id: 1, username: 'u1', role: 'SUB_ADMIN' as const, mustChangePassword: false };
    await expectBizError(service.changePassword(current, 'sid-1', { oldPassword: password, newPassword: 'short' }), 10004, '密码至少 8 位');
    await expectBizError(
      service.changePassword(current, 'sid-1', { oldPassword: 'WrongOld123', newPassword: 'NewPass1234' }),
      10005,
    );
  });

  it('changePassword 成功：更新密码+清 mustChangePassword，并踢掉其他会话保留当前会话', async () => {
    const { service, prisma, logging } = setup(makeUser({ mustChangePassword: true }));
    const current = { id: 1, username: 'u1', role: 'SUB_ADMIN' as const, mustChangePassword: true };
    await service.changePassword(current, 'sid-keep', { oldPassword: password, newPassword: 'NewPass1234' });
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    const updateCall = prisma.user.update.mock.calls[0][0] as { data: { passwordHash: string; mustChangePassword: boolean } };
    expect(updateCall.data.mustChangePassword).toBe(false);
    expect(updateCall.data.passwordHash).not.toBe(password);
    expect(prisma.session.deleteMany).toHaveBeenCalledWith({ where: { userId: 1, id: { not: 'sid-keep' } } });
    expect(logging.audit).toHaveBeenCalledWith('password_change', { userId: 1, username: 'u1' });
  });
});
