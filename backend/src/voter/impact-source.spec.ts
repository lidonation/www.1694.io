import { describe, expect, it, vi } from 'vitest';
import { ConfigService } from '@nestjs/config';
import {
  ChainHistorySource,
  HISTORY_PAGE_SQL,
  HISTORY_TIP_SQL,
} from './chain-history-source';
import {
  readImpactSnapshot,
  IMPACT_ACTIONS_SQL,
  IMPACT_REVISIONS_SQL,
} from './impact-snapshot-source';
import type { QueryRunner } from 'typeorm';
function fixture() {
  const runner = {
    connect: vi.fn(),
    startTransaction: vi.fn(),
    commitTransaction: vi.fn(),
    rollbackTransaction: vi.fn(),
    release: vi.fn(),
    isTransactionActive: true,
    query: vi.fn((sql: string) => {
      if (sql === HISTORY_TIP_SQL)
        return Promise.resolve([
          {
            block_hash: '1'.repeat(64),
            slot: '1000',
            time: new Date(),
            network: 'preview',
          },
        ]);
      if (sql.startsWith('SELECT epoch_no'))
        return Promise.resolve([{ epoch: 10 }]);
      if (
        [HISTORY_PAGE_SQL, IMPACT_ACTIONS_SQL, IMPACT_REVISIONS_SQL].includes(
          sql,
        )
      )
        return Promise.resolve([]);
      return Promise.resolve([]);
    }),
  };
  return runner;
}
describe('complete Impact source bounds', () => {
  it('requires both independent retention gates, network and URL, before connecting', async () => {
    const config = new ConfigService({
      CARDANO_NETWORK: 'preview',
      VOTER_HISTORY_NETWORK: 'preview',
      VOTER_HISTORY_DBSYNC_COMPLETE: 'true',
      VOTER_HISTORY_DBSYNC_URL: 'postgres://example.invalid',
    });
    const source = new ChainHistorySource(config);
    expect(source.impactNetwork()).toBeNull();
    await expect(source.readImpact('stake')).rejects.toThrow('not configured');
    config.set('VOTER_IMPACT_DBSYNC_COMPLETE', 'true');
    expect(source.impactNetwork()).toBe('preview');
    config.set('CARDANO_NETWORK', 'mainnet');
    expect(source.impactNetwork()).toBeNull();
  });
  it('reads one read-only snapshot with bounded queries, and releases on timeout', async () => {
    const r = fixture();
    const result = await readImpactSnapshot(
      r as unknown as QueryRunner,
      'stake',
      'preview',
    );
    expect(result.votes).toEqual([]);
    expect(r.startTransaction).toHaveBeenCalledWith('REPEATABLE READ');
    expect(r.query).toHaveBeenCalledWith('SET TRANSACTION READ ONLY');
    expect(
      r.query.mock.calls.filter(([sql]) => !sql.startsWith('SET ')),
    ).toHaveLength(5);
    const timeout = fixture();
    let calls = 0;
    const now = Date.now();
    const clock = vi
      .spyOn(Date, 'now')
      .mockImplementation(() => (++calls > 3 ? now + 10000 : now));
    try {
      await expect(
        readImpactSnapshot(
          timeout as unknown as QueryRunner,
          'stake',
          'preview',
        ),
      ).rejects.toThrow('Impact source timeout');
      expect(timeout.rollbackTransaction).toHaveBeenCalled();
      expect(timeout.release).toHaveBeenCalled();
    } finally {
      clock.mockRestore();
    }
  });
  it('rejects sentinel overflow instead of presenting truncated counts', async () => {
    const r = fixture();
    const query = r.query.getMockImplementation();
    r.query.mockImplementation((sql: string) =>
      sql === IMPACT_ACTIONS_SQL
        ? Promise.resolve(
            Array.from({ length: 10001 }, () => ({
              tx_hash: 'a'.repeat(64),
              index: 0,
              type: 'info_action',
              ratified: null,
              enacted: null,
              expired: null,
              dropped: null,
              expiration: 20,
              lovelace: null,
            })),
          )
        : query(sql),
    );
    await expect(
      readImpactSnapshot(r as unknown as QueryRunner, 'stake', 'preview'),
    ).rejects.toThrow();
    expect(r.commitTransaction).not.toHaveBeenCalled();
    expect(r.release).toHaveBeenCalled();
  });
});
