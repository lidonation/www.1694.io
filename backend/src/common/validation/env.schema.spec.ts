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
      SOMETHING_ELSE: 'kept',
    };
    expect(validateEnv(env)).toBe(env);
  });

  it('treats empty values as unset', () => {
    expect(() =>
      validateEnv({ PORT: '', PDF_BASE_URL: '', JWT_SECRET: '' }),
    ).not.toThrow();
  });

  it('accepts an empty environment (every key has a fallback)', () => {
    expect(() => validateEnv({})).not.toThrow();
  });

  test.each([
    ['PORT', 'eighty'],
    ['DATABASE_PORT', '70000'],
    ['REDIS_PORT', 'tcp://10.0.0.1:6379'],
    ['PDF_BASE_URL', 'not a url'],
    ['BLOCKFROST_NETWORK_URL', 'example.org/api'],
    ['KOIOS_TREASURY_URL', 'not a url'],
  ])('rejects a malformed %s', (key, value) => {
    expect(() => validateEnv({ [key]: value })).toThrow(
      new RegExp(`Invalid environment configuration: ${key}:`),
    );
  });
});
