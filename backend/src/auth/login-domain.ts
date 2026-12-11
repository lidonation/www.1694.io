import type { ConfigService } from '@nestjs/config';

/** The domain named in every wallet-signed 1694.io message. */
export const loginDomain = (config: ConfigService) =>
  config.get<string>('AUTH_LOGIN_DOMAIN') || '1694.io';
