import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import {
  ChainHistorySource,
  HISTORY_PAGE_SQL,
  HISTORY_TIP_SQL,
  MAX_SOURCE_BUDGET_MS,
} from './chain-history-source';
const target = 'a'.repeat(56);
const row = (index: number) => ({
  tx_hash: index.toString(16).padStart(64, '0'),
  cert_index: 0,
  tx_index: index,
  slot: '100',
  epoch: 0,
  timestamp: '2026-01-01T00:00:00Z',
  event_type: 'delegation',
  drep_id: 'drep1example',
  chain_id: target,
});
function fixture(pages: unknown[][] = [[]]) {
  const query = vi.fn((sql: string) => {
    if (sql === HISTORY_TIP_SQL)
      return Promise.resolve([
        {
          block_hash: 'b'.repeat(64),
          slot: '100',
          time: new Date(),
          network: 'preview',
        },
      ]);
    if (sql === HISTORY_PAGE_SQL) return Promise.resolve(pages.shift() ?? []);
    return Promise.resolve([]);
  });
  const runner = {
    connect: vi.fn(),
    startTransaction: vi.fn(),
    query,
    commitTransaction: vi.fn(),
    rollbackTransaction: vi.fn(),
    release: vi.fn(),
    isTransactionActive: true,
  };
  vi.spyOn(DataSource.prototype, 'initialize').mockResolvedValue({
    createQueryRunner: () => runner,
  } as never);
  const config = new ConfigService({
    VOTER_HISTORY_NETWORK: 'preview',
    CARDANO_NETWORK: 'preview',
    VOTER_HISTORY_DBSYNC_COMPLETE: 'true',
    VOTER_HISTORY_DBSYNC_URL: 'postgres://test:test@localhost/test',
  });
  return { source: new ChainHistorySource(config), config, query, runner };
}
afterEach(() => vi.restoreAllMocks());
describe('db-sync certificate source', () => {
  it('pages every certificate in one read-only snapshot, including before Conway and repeated targets', async () => {
    const { source, query, runner } = fixture([
      Array.from({ length: 500 }, (_, i) => row(i)),
      [row(500)],
    ]);
    const history = await source.read('stake_test1address');
    expect(history.certificates).toHaveLength(501);
    expect(
      query.mock.calls.filter(([sql]) => sql === HISTORY_PAGE_SQL),
    ).toHaveLength(2);
    expect(query).toHaveBeenCalledWith('SET TRANSACTION READ ONLY');
    expect(runner.startTransaction).toHaveBeenCalledWith('REPEATABLE READ');
    expect(runner.commitTransaction).toHaveBeenCalledOnce();
    expect(runner.release).toHaveBeenCalledOnce();
  });
  it('rolls back on a timeout and never exposes a partial history', async () => {
    const { source, query, runner } = fixture();
    const original = query.getMockImplementation();
    query.mockImplementation((sql) =>
      sql === HISTORY_PAGE_SQL
        ? Promise.reject(new Error('timeout'))
        : original(sql),
    );
    await expect(source.read('stake_test1address')).rejects.toThrow('timeout');
    expect(runner.rollbackTransaction).toHaveBeenCalledOnce();
    expect(runner.commitTransaction).not.toHaveBeenCalled();
    expect(runner.release).toHaveBeenCalledOnce();
  });
  it.each(['malformed', 'out_of_order', 'wrong_network', 'stale'])(
    'rejects %s source evidence',
    async (mode) => {
      const { source, query } = fixture([[row(1), row(1)]]);
      if (mode === 'malformed') {
        const original = query.getMockImplementation();
        query.mockImplementation((sql) => {
          if (sql === HISTORY_PAGE_SQL)
            return Promise.resolve([{ ...row(0), chain_id: null }]);
          return original(sql);
        });
      }
      if (mode === 'wrong_network' || mode === 'stale')
        query.mockResolvedValue([
          {
            block_hash: 'b'.repeat(64),
            slot: '100',
            time: mode === 'stale' ? new Date(0) : new Date(),
            network: mode === 'wrong_network' ? 'mainnet' : 'preview',
          },
        ] as never);
      await expect(source.read('stake_test1address')).rejects.toThrow();
    },
  );
  it('requires full-history attestation and the same configured app network before connecting', async () => {
    const { source, config, runner } = fixture();
    config.set('CARDANO_NETWORK', 'mainnet');
    await expect(source.read('stake1address')).rejects.toThrow(
      'not configured',
    );
    expect(runner.connect).not.toHaveBeenCalled();
    config.set('CARDANO_NETWORK', 'preview');
    config.set('VOTER_HISTORY_DBSYNC_COMPLETE', 'false');
    expect(source.network()).toBeNull();
  });
  it('fails closed beyond 10,000 rows, with no unbounded pagination', async () => {
    const pages = Array.from({ length: 21 }, (_, page) =>
      Array.from({ length: 500 }, (_, i) => row(page * 500 + i)),
    );
    const { source, query, runner } = fixture(pages);
    await expect(source.read('stake_test1address')).rejects.toThrow('budget');
    expect(
      query.mock.calls.filter(([sql]) => sql === HISTORY_PAGE_SQL),
    ).toHaveLength(21);
    expect(runner.commitTransaction).not.toHaveBeenCalled();
  });
  it('lets a background reader take a larger, capped budget and keeps 5s for requests', async () => {
    const { source, query, runner } = fixture();
    const timeouts = () =>
      query.mock.calls
        .map(([sql]) => sql)
        .filter((sql) => sql.startsWith('SET LOCAL statement_timeout'))
        .map((sql) => Number(sql.split('= ')[1]));
    await source.readSnapshot(async (read) => read('SELECT 1'));
    expect(Math.max(...timeouts())).toBeLessThanOrEqual(5000);
    query.mockClear();
    await source.readSnapshot(async (read) => read('SELECT 1'), 30_000);
    expect(Math.max(...timeouts())).toBeGreaterThan(5000);
    expect(Math.max(...timeouts())).toBeLessThanOrEqual(30_000);
    runner.connect.mockClear();
    for (const budget of [0, 1.5, MAX_SOURCE_BUDGET_MS + 1])
      await expect(
        source.readSnapshot(async () => null, budget),
      ).rejects.toThrow('Invalid history source budget');
    expect(runner.connect).not.toHaveBeenCalled();
  });
});
