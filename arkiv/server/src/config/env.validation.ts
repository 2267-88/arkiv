import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { EnvDto, REQUIRED_ENV_KEYS } from './env.dto';

/**
 * ConfigModule 的 validate 钩子（T0-3）：
 * 1. 必填项缺失 → 启动报错并指明缺哪个；
 * 2. 其余配置用 class-validator 校验类型/范围。
 */
export function validateEnv(config: Record<string, unknown>): EnvDto {
  const missing = REQUIRED_ENV_KEYS.filter((key) => {
    const value = config[key];
    return value === undefined || value === null || String(value).trim() === '';
  });
  if (missing.length > 0) {
    throw new Error(
      `缺少必填配置项: ${missing.join(', ')}。请在 server/.env 中配置（参考 server/.env.example）`,
    );
  }

  const dto = plainToInstance(EnvDto, config, { exposeDefaultValues: true });
  const errors = validateSync(dto, { whitelist: true });
  if (errors.length > 0) {
    const detail = errors
      .map((error) => `${error.property}: ${Object.values(error.constraints ?? {}).join('; ')}`)
      .join('\n  ');
    throw new Error(`配置项校验失败，请修正 server/.env:\n  ${detail}`);
  }
  return dto;
}
