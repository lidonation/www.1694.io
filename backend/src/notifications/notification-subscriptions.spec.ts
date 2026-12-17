import { DRep, Ed25519KeyHash } from '@emurgo/cardano-serialization-lib-nodejs';
import { describe, expect, it, vi } from 'vitest';
import type { DataSource } from 'typeorm';
import {
  MAX_NOTIFICATION_SUBSCRIPTIONS,
  NotificationSubscriptions,
} from './notification-subscriptions';

const drep = DRep.new_key_hash(
  Ed25519KeyHash.from_bytes(new Uint8Array(28).fill(1)),
).to_bech32(true);
const owner = { role: 'delegator', credential: 'stake1owner' } as const;

function serviceAt(count: number, subscribed: boolean) {
  const query = vi
    .fn<(sql: string, params?: unknown[]) => Promise<unknown[]>>()
    .mockImplementation((sql) =>
      Promise.resolve(sql.includes('count(*)') ? [{ count, subscribed }] : []),
    );
  const service = new NotificationSubscriptions({
    query,
    transaction: async (run: (db: { query: typeof query }) => Promise<void>) =>
      run({ query }),
  } as unknown as DataSource);
  return { query, service };
}

describe('notification subscriptions', () => {
  it('scopes list, creation and deletion to the authenticated identity', async () => {
    const query = vi
      .fn<(sql: string, params?: unknown[]) => Promise<unknown[]>>()
      .mockResolvedValue([]);
    const service = new NotificationSubscriptions({
      query,
      transaction: async (
        run: (db: { query: typeof query }) => Promise<void>,
      ) => run({ query }),
    } as unknown as DataSource);
    await service.list(owner);
    await service.add(owner, drep);
    await service.remove(owner, drep);
    for (const [sql, params] of query.mock.calls) {
      if (sql.includes('pg_advisory_xact_lock')) continue;
      expect(sql).toContain('recipient');
      expect(params).toContain('voting-center:delegator:stake1owner');
    }
  });

  it('refuses a new DRep once the identity reaches the subscription limit', async () => {
    const { query, service } = serviceAt(MAX_NOTIFICATION_SUBSCRIPTIONS, false);
    await expect(service.add(owner, drep)).rejects.toMatchObject({
      status: 422,
    });
    expect(query.mock.calls.some(([sql]) => sql.includes('INSERT'))).toBe(
      false,
    );
  });

  it('allows re-saving an existing DRep at the subscription limit', async () => {
    const { query, service } = serviceAt(MAX_NOTIFICATION_SUBSCRIPTIONS, true);
    await expect(service.add(owner, drep)).resolves.toBeUndefined();
    expect(query.mock.calls.some(([sql]) => sql.includes('INSERT'))).toBe(true);
  });

  it('rejects invalid DRep identifiers without writing to the database', async () => {
    const query = vi.fn();
    const service = new NotificationSubscriptions({
      query,
      transaction: async (
        run: (db: { query: typeof query }) => Promise<void>,
      ) => run({ query }),
    } as unknown as DataSource);
    await expect(service.add(owner, 'not-a-drep')).rejects.toThrow();
    expect(query).not.toHaveBeenCalled();
  });
});
