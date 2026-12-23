import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { hash } from 'bcryptjs';
import { randomInt } from 'node:crypto';
import { AppConfigService } from '../config/app-config.service';
import { LoggingService } from '../logging/logging.service';
import { PrismaService } from '../prisma/prisma.service';

/** 随机密码字符集（去掉 0/O/1/l/I 等易混淆字符） */
const PASSWORD_CHARSET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';

/**
 * 超级管理员初始化（F-03 / T2-6）：
 * 启动时 users 表为空 → 创建超级管理员（mustChangePassword=true）；
 * 初始密码取 SUPER_ADMIN_INITIAL_PASSWORD，未配置则随机生成并打印在启动窗口。
 */
@Injectable()
export class AdminInitService implements OnApplicationBootstrap {
  private readonly logger = new Logger('AdminInit');

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfigService,
    private readonly logging: LoggingService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    const count = await this.prisma.user.count();
    if (count > 0) return;

    const username = this.config.superAdminUsername;
    const fromConfig = this.config.superAdminInitialPassword;
    const password = fromConfig ?? this.generatePassword(16);
    const passwordHash = await hash(password, 10);
    await this.prisma.user.create({
      data: {
        username,
        passwordHash,
        role: 'SUPER_ADMIN',
        status: 'ACTIVE',
        mustChangePassword: true,
      },
    });

    this.logger.log('============================================================');
    this.logger.log(`首次启动：已创建超级管理员账号：${username}`);
    this.logger.log(
      `初始密码：${password}${fromConfig ? '（来自配置 SUPER_ADMIN_INITIAL_PASSWORD）' : '（随机生成，仅本次显示，请立即登录并修改）'}`,
    );
    this.logger.log(`访问地址：http://localhost:${this.config.port}`);
    this.logger.log('============================================================');
    this.logging.audit('super_admin_init', { username });
  }

  private generatePassword(length: number): string {
    let out = '';
    for (let i = 0; i < length; i++) {
      out += PASSWORD_CHARSET[randomInt(PASSWORD_CHARSET.length)];
    }
    return out;
  }
}
