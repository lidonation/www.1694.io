import { ConfigService } from '@nestjs/config';
import type { RuntimeConfigService } from 'src/runtime-config/runtime-config.service';
import { runtimeSetting } from 'src/runtime-config/runtime-settings.contract';
import { z } from 'zod';
import { proxyList } from '../common/validation/env.schema';

const whole = (fallback: number, max: number) =>
  z.preprocess(
    (value) => (value === undefined || value === '' ? fallback : value),
    z.coerce.number().int().min(1).max(max),
  );

/** The ceilings of one public pod. The chart sets them; these are its defaults. */
const limits = {
  PUBLIC_API_MAX_REQUESTS: whole(200, 1000),
  PUBLIC_API_REQUEST_TIMEOUT_MS: whole(10_000, 60_000),
  PUBLIC_API_GATEWAY_CONCURRENCY: whole(4, 100),
  PUBLIC_API_DATABASE_POOL_SIZE: whole(4, 20),
  PUBLIC_API_CACHE_MAX_BYTES: whole(64 * 1024 * 1024, 1024 ** 3),
};

const settings = z.looseObject({
  ...limits,
  CARDANO_NETWORK: z.enum(['preview', 'mainnet']),
  CARDANO_API_URL: z.url({ protocol: /^https?$/ }),
  CARDANO_API_PROJECT_ID: z.string().min(1),
  // Keys the hash that stands for a client's address in Redis.
  PUBLIC_API_CLIENT_KEY: z.string().min(32),
  PUBLIC_API_TRUSTED_PROXIES: proxyList,
});

/** `ConfigModule.forRoot({ validate })` hook: a wrong value stops the start. */
export const validatePublicApiEnv = (
  env: Record<string, unknown>,
): Record<string, unknown> => {
  const result = settings.safeParse(env);
  if (!result.success)
    throw new Error(
      `Invalid public API settings:\n${z.prettifyError(result.error)}`,
    );
  return env;
};

export const publicApiLimit = (
  config: ConfigService,
  name: keyof typeof limits,
): number => limits[name].parse(config.get(name));

/**
 * The app's switches as they were deployed. These pods do not read the live
 * settings, so a change made there reaches them with the next deploy.
 */
export const deployedSettings = (
  config: ConfigService,
): Pick<RuntimeConfigService, 'isEnabled'> => ({
  isEnabled(id) {
    const env = new Proxy(
      {},
      { get: (_, key) => config.get<string>(String(key)) },
    );
    return runtimeSetting(id).baseline(env, config.get('CARDANO_NETWORK'));
  },
});
