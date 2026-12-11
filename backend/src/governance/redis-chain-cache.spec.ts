import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { RedisChainCache } from './redis-chain-cache';

const redis = vi.hoisted(() => ({
  set: vi.fn(),
  on: vi.fn(),
  disconnect: vi.fn(),
}));
vi.mock('ioredis', () => ({
  default: class {
    constructor() {
      return redis;
    }
  },
}));

beforeEach(() => vi.clearAllMocks());
describe('shared chain cache expiry', () => {
  const cache = () =>
    new RedisChainCache(new ConfigService({ CARDANO_NETWORK: 'preview' }));
  it('uses Redis expiry for bounded answers', async () => {
    await cache().set('votes:drep:v2:1:after:start', { rows: [] }, 42);
    expect(redis.set).toHaveBeenCalledWith(
      'chain:preview:votes:drep:v2:1:after:start',
      '{"rows":[]}',
      'EX',
      42,
    );
  });
  it('preserves existing non-expiring callers', async () => {
    await cache().set('anchor:abc', { document: null });
    expect(redis.set).toHaveBeenCalledWith(
      'chain:preview:anchor:abc',
      '{"document":null}',
    );
  });
  it.each([0, -1, 0.5, Infinity, NaN])(
    'rejects invalid TTL %s without writing',
    async (ttl) => {
      await expect(cache().set('key', null, ttl)).rejects.toThrow(
        'positive integer',
      );
      expect(redis.set).not.toHaveBeenCalled();
    },
  );
});
