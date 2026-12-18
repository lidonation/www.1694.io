import { describe, it, test, expect } from 'vitest';
import { validateEnv } from './env.schema';

const gateway = {
  CARDANO_API_URL: 'http://koios-gateway.internal/api/v0',
  CARDANO_API_PROJECT_ID: 'preview-project',
  CARDANO_NETWORK: 'preview',
  KOIOS_TREASURY_URL: 'https://preview.koios.example.org/api/v1',
};

describe('validateEnv', () => {
  it('requires the runtime config source and token together, with bounded timings', () => {
    const source = {
      RUNTIME_CONFIG_SOURCE_URL:
        'http://cms-payload.voltaire-cms-preview.svc:3000/runtime-config/current',
      RUNTIME_CONFIG_READ_TOKEN: 'r'.repeat(32),
    };
    expect(() => validateEnv({ ...gateway, ...source })).not.toThrow();
    expect(() =>
      validateEnv({ ...gateway, ...source, RUNTIME_CONFIG_READ_TOKEN: '' }),
    ).toThrow(/together/);
    expect(() =>
      validateEnv({ ...gateway, RUNTIME_CONFIG_READ_TOKEN: 'r'.repeat(32) }),
    ).toThrow(/together/);
    expect(() =>
      validateEnv({
        ...gateway,
        ...source,
        RUNTIME_CONFIG_READ_TOKEN: 'short',
      }),
    ).toThrow(/RUNTIME_CONFIG_READ_TOKEN/);
    expect(() =>
      validateEnv({ ...gateway, RUNTIME_CONFIG_POLL_SECONDS: '1' }),
    ).toThrow(/RUNTIME_CONFIG_POLL_SECONDS/);
    expect(() =>
      validateEnv({ ...gateway, RUNTIME_CONFIG_FAIL_SAFE_SECONDS: '600' }),
    ).not.toThrow();
  });

  it('accepts a typical environment and returns it unchanged', () => {
    const env = {
      ...gateway,
      NODE_ENV: 'production',
      PORT: '8000',
      DATABASE_PORT: '5432',
      REDIS_PORT: '6379',
      PDF_BASE_URL: 'https://pdf.example.org',
      IPFS_GATEWAY_URL: 'https://ipfs.example.org/ipfs',
      SOMETHING_ELSE: 'kept',
    };
    expect(validateEnv(env)).toBe(env);
  });

  it('treats empty optional values as unset', () => {
    expect(() =>
      validateEnv({ ...gateway, PORT: '', PDF_BASE_URL: '', JWT_SECRET: '' }),
    ).not.toThrow();
  });

  it('validates the dispute trusted-proxy list at boot, not at first use', () => {
    expect(() =>
      validateEnv({
        ...gateway,
        ENTITY_DISPUTE_TRUSTED_PROXIES: '10.0.0.0/8,::1',
      }),
    ).not.toThrow();
    for (const bad of ['10.0.0.0/99', '0.0.0.0/0', 'ingress.internal'])
      expect(() =>
        validateEnv({ ...gateway, ENTITY_DISPUTE_TRUSTED_PROXIES: bad }),
      ).toThrow(/ENTITY_DISPUTE_TRUSTED_PROXIES/);
  });

  it('validates the handle trusted-proxy list at boot, not at first use', () => {
    expect(() =>
      validateEnv({ ...gateway, ADA_HANDLE_TRUSTED_PROXIES: '10.0.0.0/8,::1' }),
    ).not.toThrow();
    for (const bad of ['10.0.0.0/99', '0.0.0.0/0', 'ingress.internal'])
      expect(() =>
        validateEnv({ ...gateway, ADA_HANDLE_TRUSTED_PROXIES: bad }),
      ).toThrow(/ADA_HANDLE_TRUSTED_PROXIES/);
  });

  test.each(Object.keys(gateway))(
    'refuses to boot without %s: chain data comes only from the gateways',
    (key) => {
      for (const value of [undefined, ''])
        expect(() => validateEnv({ ...gateway, [key]: value })).toThrow(
          new RegExp(`Invalid environment configuration: ${key}:`),
        );
    },
  );

  test.each(['true', 'false'])(
    'accepts GOVERNANCE_STAKE_TALLIES_ENABLED=%s',
    (value) => {
      expect(() =>
        validateEnv({ ...gateway, GOVERNANCE_STAKE_TALLIES_ENABLED: value }),
      ).not.toThrow();
    },
  );

  test.each([
    ['PORT', 'eighty'],
    ['DATABASE_PORT', '70000'],
    ['REDIS_PORT', 'tcp://10.0.0.1:6379'],
    ['PDF_BASE_URL', 'not a url'],
    ['CARDANO_API_URL', 'example.org/api'],
    ['CARDANO_NETWORK', 'preprod'],
    ['KOIOS_TREASURY_URL', 'http://koios.example.org/api/v1'],
    ['GOVERNANCE_STAKE_TALLIES_ENABLED', 'TRUE'],
    ['GOVERNANCE_STAKE_TALLIES_ENABLED', '1'],
  ])('rejects a malformed %s', (key, value) => {
    expect(() => validateEnv({ ...gateway, [key]: value })).toThrow(
      new RegExp(`Invalid environment configuration: ${key}:`),
    );
  });
  it('rejects a malformed epoch anchor at boot, not on first timeline request', () => {
    expect(() =>
      validateEnv({ ...gateway, CARDANO_EPOCH_ANCHOR_MS: '1.5e12' }),
    ).toThrow('CARDANO_EPOCH_ANCHOR_MS');
    expect(() =>
      validateEnv({ ...gateway, CARDANO_EPOCH_ANCHOR_MS: '' }),
    ).not.toThrow();
  });
});
