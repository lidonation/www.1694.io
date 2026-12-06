import { describe, it, test, expect } from 'vitest';
import { validateEnv } from './env.schema';

describe('validateEnv', () => {
  it('accepts a typical environment and returns it unchanged', () => {
    const env = {
      NODE_ENV: 'production',
      PORT: '8000',
      DATABASE_PORT: '5432',
      REDIS_PORT: '6379',
      PDF_BASE_URL: 'https://pdf.example.org',
      IPFS_GATEWAY_URL: 'https://ipfs.example.org/ipfs',
      GOVERNANCE_TIP_GATEWAY: 'true',
      SOMETHING_ELSE: 'kept',
    };
    expect(validateEnv(env)).toBe(env);
  });

  it('treats empty values as unset', () => {
    expect(() =>
      validateEnv({ PORT: '', PDF_BASE_URL: '', JWT_SECRET: '' }),
    ).not.toThrow();
  });

  it('validates the dispute trusted-proxy list at boot, not at first use', () => {
    expect(() =>
      validateEnv({ ENTITY_DISPUTE_TRUSTED_PROXIES: '10.0.0.0/8,::1' }),
    ).not.toThrow();
    for (const bad of ['10.0.0.0/99', '0.0.0.0/0', 'ingress.internal'])
      expect(() =>
        validateEnv({ ENTITY_DISPUTE_TRUSTED_PROXIES: bad }),
      ).toThrow(/ENTITY_DISPUTE_TRUSTED_PROXIES/);
  });

  it('accepts an empty environment (every key has a fallback)', () => {
    expect(() => validateEnv({})).not.toThrow();
  });

  test.each(['true', 'false'])(
    'accepts GOVERNANCE_STAKE_TALLIES_ENABLED=%s',
    (value) => {
      expect(() =>
        validateEnv({ GOVERNANCE_STAKE_TALLIES_ENABLED: value }),
      ).not.toThrow();
    },
  );

  it('refuses the Preview governance tip switch without a gateway', () => {
    const preview = {
      GOVERNANCE_TIP_GATEWAY: 'true',
      CARDANO_NETWORK: 'preview',
    };
    for (const CARDANO_API_URL of [undefined, '', '  '])
      expect(() => validateEnv({ ...preview, CARDANO_API_URL })).toThrow(
        /Invalid environment configuration: GOVERNANCE_TIP_GATEWAY:/,
      );
    expect(() =>
      validateEnv({ ...preview, CARDANO_API_URL: 'https://gw.example.org' }),
    ).not.toThrow();
    expect(() =>
      validateEnv({
        GOVERNANCE_TIP_GATEWAY: 'true',
        CARDANO_NETWORK: 'mainnet',
      }),
    ).not.toThrow();
    expect(() =>
      validateEnv({
        GOVERNANCE_TIP_GATEWAY: 'false',
        CARDANO_NETWORK: 'preview',
      }),
    ).not.toThrow();
  });

  test.each([
    ['PORT', 'eighty'],
    ['DATABASE_PORT', '70000'],
    ['REDIS_PORT', 'tcp://10.0.0.1:6379'],
    ['PDF_BASE_URL', 'not a url'],
    ['BLOCKFROST_NETWORK_URL', 'example.org/api'],
    ['KOIOS_TREASURY_URL', 'not a url'],
    ['GOVERNANCE_TIP_GATEWAY', 'TRUE'],
    ['GOVERNANCE_TIP_GATEWAY', '1'],
    ['GOVERNANCE_STAKE_TALLIES_ENABLED', 'TRUE'],
    ['GOVERNANCE_STAKE_TALLIES_ENABLED', '1'],
  ])('rejects a malformed %s', (key, value) => {
    expect(() => validateEnv({ [key]: value })).toThrow(
      new RegExp(`Invalid environment configuration: ${key}:`),
    );
  });
});
