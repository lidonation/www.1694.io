import { z } from 'zod';
import { trustedProxies } from '../../entity-disputes/dispute-client';

/** Empty values (`FOO=` in a .env file) count as unset. */
const unsetIfEmpty = <T extends z.ZodType>(schema: T) =>
  z.preprocess(
    (value) => (value === '' ? undefined : value),
    schema.optional(),
  );

const port = unsetIfEmpty(
  z
    .string()
    .regex(/^\d+$/, 'Expected a port number')
    .refine((value) => Number(value) >= 1 && Number(value) <= 65535, {
      message: 'Expected a port between 1 and 65535',
    }),
);
const url = unsetIfEmpty(z.url());
const text = unsetIfEmpty(z.string().min(1));
const proxyList = unsetIfEmpty(
  z.string().refine((value) => {
    try {
      trustedProxies(value);
      return true;
    } catch {
      return false;
    }
  }, 'Expected comma-separated deployment-owned IPs or CIDRs (no /0)'),
);

/**
 * Environment read by the backend. Every key stays optional (each has a
 * default or a guarded fallback in code), but a value that is set must be
 * well formed, so a typo fails at boot instead of at first use. Values are
 * only checked, never converted: ConfigService keeps returning the strings
 * it returned before. Unknown keys pass through.
 */
const envFields = z.looseObject({
  RUSTFS_ENDPOINT: unsetIfEmpty(z.url({ protocol: /^https?$/ })),
  RUSTFS_BUCKET: unsetIfEmpty(
    z.string().regex(/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/),
  ),
  RUSTFS_ACCESS_KEY_ID: text,
  RUSTFS_SECRET_ACCESS_KEY: text,
  RUSTFS_REGION: text,
  PUBLIC_API_ORIGIN: unsetIfEmpty(
    z
      .url({ protocol: /^https?$/ })
      .refine(
        (value) => new URL(value).origin === value,
        'Expected an API origin without a path',
      ),
  ),
  NODE_ENV: text,
  PORT: port,
  DATABASE_HOST: text,
  DATABASE_PORT: port,
  DATABASE_USERNAME: text,
  DATABASE_PASSWORD: z.string().optional(),
  DATABASE_NAME: text,
  REDIS_HOST: text,
  REDIS_PORT: port,
  REDIS_PASSWORD: z.string().optional(),
  JWT_SECRET: text,
  ENTITY_DISPUTE_TRUSTED_PROXIES: proxyList,
  AUTH_NETWORK_ID: unsetIfEmpty(z.enum(['0', '1'])),
  AUTH_LOGIN_DOMAIN: unsetIfEmpty(z.string().min(1).max(200)),
  PDF_BASE_URL: url,
  METRICS_BASE_URL: url,
  KOIOS_TREASURY_URL: url,
  GOVERNANCE_STAKE_TALLIES_ENABLED: unsetIfEmpty(z.enum(['true', 'false'])),
  GOVERNANCE_TIP_GATEWAY: unsetIfEmpty(z.enum(['true', 'false'])),
  BLOCKFROST_NETWORK_URL: url,
  BLOCKFROST_NETWORK_URL_FALLBACK: url,
  IPFS_GATEWAY_URL: url,
  IPFS_CLUSTER_API_URL: url,
  IPFS_KUBO_GATEWAY_URL: url,
});

/** GOVERNANCE_TIP_GATEWAY on Preview without the gateway would leave every governance epoch unknown. */
export const envSchema = envFields.superRefine((env, ctx) => {
  const gateway = env.CARDANO_API_URL;
  if (
    env.GOVERNANCE_TIP_GATEWAY === 'true' &&
    env.CARDANO_NETWORK === 'preview' &&
    !(typeof gateway === 'string' && gateway.trim())
  )
    ctx.addIssue({
      code: 'custom',
      path: ['GOVERNANCE_TIP_GATEWAY'],
      message: 'Requires CARDANO_API_URL on Preview',
    });
});

/** `ConfigModule.forRoot({ validate })` hook. Throws on a malformed value. */
export const validateEnv = (
  config: Record<string, unknown>,
): Record<string, unknown> => {
  const result = envSchema.safeParse(config);
  if (!result.success) {
    const problems = result.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${problems}`);
  }
  return config;
};
