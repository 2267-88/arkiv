import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';

/** 启动时必填、缺失直接报错的配置项 */
export const REQUIRED_ENV_KEYS = ['DATABASE_URL'] as const;

/**
 * 环境变量校验模型（T0-3）：启动时全量校验，缺失/非法直接拒绝启动并指明是哪一项。
 * 默认值与《文件管理系统-开发TODO.md》T0-3 清单一致。
 */
export class EnvDto {
  @IsString()
  @Matches(/^mysql:\/\//, { message: '必须是 mysql:// 开头的连接串' })
  DATABASE_URL!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  PORT: number = 3000;

  /** 可选：配置了就用它作为超管初始密码，否则随机生成（F-03） */
  @IsOptional()
  @IsString()
  SUPER_ADMIN_INITIAL_PASSWORD?: string;

  /** 初始超级管理员用户名（仅空库首次启动创建，F-03） */
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(50)
  SUPER_ADMIN_USERNAME: string = 'admin';

  /** 密码最短长度（T2-1，前后端都校验） */
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(128)
  MIN_PASSWORD_LENGTH: number = 8;

  /** 会话 Cookie 是否带 Secure（公网 HTTPS 部署时设 true） */
  @IsOptional()
  @IsString()
  @IsIn(['true', 'false'])
  COOKIE_SECURE: string = 'false';

  /** 单文件上限，字节（默认 5GB，F-22/D12） */
  @Type(() => Number)
  @IsInt()
  @Min(1024)
  MAX_FILE_SIZE: number = 5368709120;

  /** 分片大小，字节（默认 5MB，F-32） */
  @Type(() => Number)
  @IsInt()
  @Min(1024 * 1024)
  CHUNK_SIZE: number = 5242880;

  /** 分片并发上传数（F-32） */
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(16)
  UPLOAD_CONCURRENCY: number = 3;

  /** 登录连续失败锁定阈值（F-06） */
  @Type(() => Number)
  @IsInt()
  @Min(1)
  LOGIN_MAX_FAILS: number = 5;

  /** 锁定时长，分钟（F-06） */
  @Type(() => Number)
  @IsInt()
  @Min(1)
  LOCK_MINUTES: number = 15;

  /** 会话有效期，小时（F-04） */
  @Type(() => Number)
  @IsInt()
  @Min(1)
  SESSION_HOURS: number = 24;

  /** 未完成上传任务过期时间，小时（F-40） */
  @Type(() => Number)
  @IsInt()
  @Min(1)
  UPLOAD_EXPIRE_HOURS: number = 24;

  /** 数据目录，相对 server 运行目录（指向 arkiv/data） */
  @IsString()
  DATA_DIR: string = '../data';

  /** 日志保留天数（T0-4，按天轮转自动清理旧文件） */
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(365)
  LOG_RETENTION_DAYS: number = 14;

  /** 慢请求阈值毫秒（T0-4：请求日志只记错误和慢请求） */
  @Type(() => Number)
  @IsInt()
  @Min(1)
  SLOW_REQUEST_MS: number = 1000;
}
