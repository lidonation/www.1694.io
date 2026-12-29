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
const seconds = (min: number, max: number) =>
  z
    .string()
    .regex(/^\d+$/, 'Expected whole seconds')
    .refine((v) => Number(v) >= min && Number(v) <= max, {
      message: `Expected ${min}-${max} seconds`,
    });
const text = unsetIfEmpty(z.string().min(1));
export const proxyList = unsetIfEmpty(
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
 * Environment read by the backend. Chain data comes only from the Cardano and
 * Koios gateways, so their settings are required; every other key is optional,
 * but a value that is set must be well formed, so a typo fails at boot instead
 * of at first use. Values are only checked, never converted: ConfigService
 * keeps returning the strings it returned before. Unknown keys pass through.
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
  REDIS_DB_QUEUE: unsetIfEmpty(z.string().regex(/^(?:\d|1[0-5])$/)),
  REDIS_DB_CACHE: unsetIfEmpty(z.string().regex(/^(?:\d|1[0-5])$/)),
  REDIS_DB_LIMITS: unsetIfEmpty(z.string().regex(/^(?:\d|1[0-5])$/)),
  HTTP_CACHE_ENABLED: unsetIfEmpty(z.enum(['true', 'false'])),
  HTTP_CACHE_DEFAULT_TTL_SECONDS: unsetIfEmpty(seconds(0, 7 * 24 * 60 * 60)),
  HTTP_CACHE_MAX_BYTES: unsetIfEmpty(z.string().regex(/^\d+$/)),
  HTTP_CACHE_TTLS: unsetIfEmpty(
    z
      .string()
      .regex(/^\s*[A-Za-z0-9_.-]+=\d+(?:\s*,\s*[A-Za-z0-9_.-]+=\d+)*\s*$/),
  ),
  JWT_SECRET: text,
  ENTITY_DISPUTE_TRUSTED_PROXIES: proxyList,
  ADA_HANDLE_TRUSTED_PROXIES: proxyList,
  MCP_TRUSTED_PROXIES: proxyList,
  AUTH_NETWORK_ID: unsetIfEmpty(z.enum(['0', '1'])),
  AUTH_LOGIN_DOMAIN: unsetIfEmpty(z.string().min(1).max(200)),
  PDF_BASE_URL: url,
  GOVTOOL_BUDGET_ARCHIVE_ENABLED: unsetIfEmpty(z.enum(['true', 'false'])),
  METRICS_BASE_URL: url,
  CARDANO_API_URL: z.url({ protocol: /^https?$/ }),
  CARDANO_API_PROJECT_ID: z.string().trim().min(1),
  CARDANO_NETWORK: z.enum(['mainnet', 'preview']),
  /** Test-only epoch-zero override in milliseconds; checked at boot so a typo cannot 503 every timeline. */
  CARDANO_EPOCH_ANCHOR_MS: unsetIfEmpty(
    z
      .string()
      .regex(/^\d+$/)
      .refine((v) => Number.isSafeInteger(Number(v))),
  ),
  KOIOS_TREASURY_URL: z.url({ protocol: /^https$/ }),
  GOVERNANCE_STAKE_TALLIES_ENABLED: unsetIfEmpty(z.enum(['true', 'false'])),
  IPFS_GATEWAY_URL: url,
  IPFS_CLUSTER_API_URL: url,
  IPFS_KUBO_GATEWAY_URL: url,
  /** Private CMS endpoint for runtime settings (#727); unset keeps env values. */
  RUNTIME_CONFIG_SOURCE_URL: unsetIfEmpty(z.url({ protocol: /^https?$/ })),
  RUNTIME_CONFIG_READ_TOKEN: unsetIfEmpty(z.string().min(32)),
  RUNTIME_CONFIG_POLL_SECONDS: unsetIfEmpty(seconds(5, 60)),
  RUNTIME_CONFIG_STALE_SECONDS: unsetIfEmpty(seconds(30, 3600)),
  RUNTIME_CONFIG_FAIL_SAFE_SECONDS: unsetIfEmpty(seconds(60, 86400)),
});

export const envSchema = envFields.refine(
  (env) =>
    (env.RUNTIME_CONFIG_SOURCE_URL === undefined) ===
    (env.RUNTIME_CONFIG_READ_TOKEN === undefined),
  {
    message:
      'Set RUNTIME_CONFIG_SOURCE_URL and RUNTIME_CONFIG_READ_TOKEN together',
    path: ['RUNTIME_CONFIG_SOURCE_URL'],
  },
);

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
