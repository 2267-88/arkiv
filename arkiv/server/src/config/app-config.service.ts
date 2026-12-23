import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { resolve } from 'node:path';
import { EnvDto } from './env.dto';

/**
 * 类型化配置读取入口：业务代码一律注入本服务，不直接用 ConfigService 裸取字符串。
 */
@Injectable()
export class AppConfigService {
  constructor(private readonly config: ConfigService<EnvDto, true>) {}

  get port(): number {
    return this.config.get('PORT', { infer: true });
  }

  get databaseUrl(): string {
    return this.config.get('DATABASE_URL', { infer: true });
  }

  /** 超管初始密码，未配置返回 null（T2-6 随机生成并打印） */
  get superAdminInitialPassword(): string | null {
    return this.config.get('SUPER_ADMIN_INITIAL_PASSWORD', { infer: true }) ?? null;
  }

  /** 初始超级管理员用户名（F-03） */
  get superAdminUsername(): string {
    return this.config.get('SUPER_ADMIN_USERNAME', { infer: true });
  }

  /** 密码最短长度（T2-1） */
  get minPasswordLength(): number {
    return this.config.get('MIN_PASSWORD_LENGTH', { infer: true });
  }

  /** 会话 Cookie 是否带 Secure（公网 HTTPS 部署时开） */
  get cookieSecure(): boolean {
    return this.config.get('COOKIE_SECURE', { infer: true }) === 'true';
  }

  /** 单文件上限（字节） */
  get maxFileSize(): number {
    return this.config.get('MAX_FILE_SIZE', { infer: true });
  }

  get chunkSize(): number {
    return this.config.get('CHUNK_SIZE', { infer: true });
  }

  get uploadConcurrency(): number {
    return this.config.get('UPLOAD_CONCURRENCY', { infer: true });
  }

  get loginMaxFails(): number {
    return this.config.get('LOGIN_MAX_FAILS', { infer: true });
  }

  get lockMinutes(): number {
    return this.config.get('LOCK_MINUTES', { infer: true });
  }

  get sessionHours(): number {
    return this.config.get('SESSION_HOURS', { infer: true });
  }

  get uploadExpireHours(): number {
    return this.config.get('UPLOAD_EXPIRE_HOURS', { infer: true });
  }

  /** 数据目录绝对路径（arkiv/data），路径统一在此解析，业务层不拼相对路径 */
  get dataDir(): string {
    return resolve(process.cwd(), this.config.get('DATA_DIR', { infer: true }));
  }

  /** 上传完成的文件存放目录（data/files，需求 5.3） */
  get filesDir(): string {
    return resolve(this.dataDir, 'files');
  }

  /** 未完成上传的分片目录（data/uploads，需求 5.3） */
  get uploadsDir(): string {
    return resolve(this.dataDir, 'uploads');
  }

  /** 日志保留天数（T0-4） */
  get logRetentionDays(): number {
    return this.config.get('LOG_RETENTION_DAYS', { infer: true });
  }

  /** 慢请求阈值毫秒（T0-4） */
  get slowRequestMs(): number {
    return this.config.get('SLOW_REQUEST_MS', { infer: true });
  }
}
