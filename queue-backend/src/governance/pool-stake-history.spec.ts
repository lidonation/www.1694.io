import { describe, expect, it, vi } from 'vitest';
import { of, throwError, type Observable } from 'rxjs';
import { Ed25519KeyHash } from '@emurgo/cardano-serialization-lib-nodejs';
import type { HttpService } from '@nestjs/axios';
import type { ConfigService } from '@nestjs/config';
import type { DataSource } from 'typeorm';
import { ProviderDeferred } from '../blockfrost/request-budget';
import { PoolStakeHistory, replaceStakeEpoch } from './pool-stake-history';

const pool = (n: number) =>
  Ed25519KeyHash.from_hex(n.toString(16).padStart(56, '0')).to_bech32('pool');
const row = (n = 1) => ({
  pool_id_bech32: pool(n),
  epoch_no: 12,
  amount: '45000000000000000',
});
function source(responses: unknown[], base = 'https://koios.internal/api/v1') {
  type Request = (
    url: string,
    options: {
      headers: Record<string, string>;
      maxRedirects: number;
      params: { offset: number };
    },
  ) => Observable<unknown>;
  const get = vi.fn<Request>();
  for (const response of responses)
    get.mockReturnValueOnce(
      response instanceof Error ? throwError(() => response) : of(response),
    );
  const config = { get: vi.fn(() => base) } as unknown as ConfigService;
  return {
    service: new PoolStakeHistory(config, { get } as unknown as HttpService),
    get,
  };
}
const page = (data: unknown[], range = '0-0/1') => ({
  data,
  headers: { 'content-range': range },
});
describe('pool epoch history source', () => {
  it('is disabled without an explicit endpoint and does not send gateway credentials', async () => {
    const { service, get } = source([], '');
    expect(service.isConfigured()).toBe(false);
    await expect(service.read(12)).rejects.toThrow('not configured');
    expect(get).not.toHaveBeenCalled();
    const configured = source([page([row()])]);
    const epoch = await configured.service.read(12);
    expect(epoch).toMatchObject({
      epoch: 12,
      expectedMembers: 1,
      members: [
        {
          voter: pool(1),
          amountLovelace: '45000000000000000',
          defaultVote: null,
        },
      ],
    });
    const options = configured.get.mock.calls[0][1];
    expect(options.headers).toEqual({ Prefer: 'count=exact' });
    expect(options.maxRedirects).toBe(0);
  });
  it.each([
    'http://internal/api/v1',
    'https://u:p@internal',
    'https://internal?a=b',
    'https://internal/#x',
    'https://api.koios.rest/api/v1',
    'https://preview.koios.rest/api/v1',
    'https://api.koios.rest./api/v1',
    'https://guild.koios.rest/api/v1',
  ])('rejects unsafe or public indexing endpoint %s', async (base) => {
    const { service, get } = source([], base);
    await expect(service.read(12)).rejects.toThrow();
    expect(get).not.toHaveBeenCalled();
  });
  it.each([
    page([row()], '0-0/*'),
    page([row()], '0-1/2'),
    page([row()], '1-1/2'),
    page([{ ...row(), epoch_no: 13 }]),
    page([{ ...row(), amount: null }]),
    page([{ ...row(), amount: 9e18 }]),
    page([{ ...row(), amount: '-1' }]),
    page([{ ...row(), amount: '45000000000000001' }]),
    page([{ ...row(), pool_id_bech32: 'not-a-pool' }]),
    page([]),
  ])(
    'does not accept malformed or short epoch evidence %#',
    async (response) => {
      const attempt = source([response]);
      await expect(attempt.service.read(12)).rejects.toThrow();
      expect(attempt.get).toHaveBeenCalledTimes(1);
    },
  );
  it('honors rate-limit deferral instead of immediately retrying a throttled endpoint', async () => {
    const error = Object.assign(new Error('throttled'), {
      isAxiosError: true,
      response: { status: 429, headers: { 'retry-after': '120' } },
    });
    const now = Date.now();
    const rejection: unknown = await source([error])
      .service.read(12)
      .catch((e: unknown) => e);
    expect(rejection).toBeInstanceOf(ProviderDeferred);
    if (!(rejection instanceof ProviderDeferred))
      throw new Error('Expected deferral');
    expect(rejection.reason).toBe('throttle');
    expect(rejection.retryAt).toBeGreaterThanOrEqual(now + 120000);
  });
  it('pages by the exact count and rejects duplicates, count changes or a later failure', async () => {
    const rows = Array.from({ length: 1000 }, (_, i) => ({
      ...row(i + 1),
      amount: '1',
    }));
    const first = page(rows, '0-999/1001');
    const ok = source([
      first,
      page([{ ...row(1001), amount: '1' }], '1000-1000/1001'),
    ]);
    expect((await ok.service.read(12)).members).toHaveLength(1001);
    expect(ok.get.mock.calls[1][1].params.offset).toBe(1000);
    await expect(
      source([first, page([row(1)], '1000-1000/1001')]).service.read(12),
    ).rejects.toThrow();
    await expect(
      source([first, page([row(1001)], '1000-1000/1002')]).service.read(12),
    ).rejects.toThrow();
    await expect(
      source([first, new Error('offline')]).service.read(12),
    ).rejects.toThrow('offline');
  });
});
describe('atomic epoch replacement', () => {
  const snapshot = {
    body: 'spo' as const,
    epoch: 12,
    expectedMembers: 1,
    source: 'fixture',
    members: [
      {
        voter: pool(1),
        amountLovelace: '12345678901234567',
        active: true,
        defaultVote: null,
      },
    ],
  };
  const database = () => {
    const query = vi
      .fn<(sql: string, args?: unknown[]) => Promise<unknown[]>>()
      .mockResolvedValue([{ epoch_no: 12 }]);
    const transaction = vi.fn(
      (work: (manager: { query: typeof query }) => Promise<unknown>) =>
        work({ query }),
    );
    return { db: { transaction } as unknown as DataSource, query, transaction };
  };
  it('writes unknown defaults as incomplete, atomically and idempotently', async () => {
    const { db, query, transaction } = database();
    await replaceStakeEpoch(db, snapshot);
    await replaceStakeEpoch(db, snapshot);
    expect(transaction).toHaveBeenCalledTimes(2);
    expect(
      query.mock.calls.filter(([sql]) =>
        sql.includes('INSERT INTO governance_stake_epoch_members'),
      ),
    ).toHaveLength(2);
    expect(
      query.mock.calls.filter(([sql]) =>
        sql.includes('UPDATE governance_stake_epochs'),
      )[0][1],
    ).toEqual(['spo', 12, false]);
  });
  it('can publish verified none, but refuses short/duplicate/invalid evidence before touching the database', async () => {
    const { db, query, transaction } = database();
    await replaceStakeEpoch(db, {
      ...snapshot,
      members: [{ ...snapshot.members[0], defaultVote: 'none' }],
    });
    expect(query.mock.calls.at(-1)?.[1]).toEqual(['spo', 12, true]);
    transaction.mockClear();
    for (const bad of [
      { ...snapshot, expectedMembers: 2 },
      {
        ...snapshot,
        expectedMembers: 2,
        members: [snapshot.members[0], snapshot.members[0]],
      },
      {
        ...snapshot,
        members: [{ ...snapshot.members[0], amountLovelace: '-1' }],
      },
    ])
      await expect(replaceStakeEpoch(db, bad)).rejects.toThrow();
    expect(transaction).not.toHaveBeenCalled();
  });
  it('never downgrades a complete snapshot or publishes a marker after a write failure', async () => {
    const { db, query } = database();
    query.mockResolvedValueOnce([]);
    await replaceStakeEpoch(db, snapshot);
    expect(query).toHaveBeenCalledTimes(1);
    query.mockClear();
    query
      .mockResolvedValueOnce([{ epoch_no: 12 }])
      .mockRejectedValueOnce(new Error('disk full'));
    await expect(replaceStakeEpoch(db, snapshot)).rejects.toThrow('disk full');
    expect(query).toHaveBeenCalledTimes(2);
  });
});
