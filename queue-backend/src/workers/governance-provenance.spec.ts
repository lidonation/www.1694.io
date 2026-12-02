// Partial infrastructure doubles exercise the public contract without constructing full TypeORM/BullMQ clients.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GovernanceSyncWorker } from './governance-sync.worker';
import * as batch from '../blockfrost/sync-run';
import { ProviderDeferred } from '../blockfrost/request-budget';

const setup = () => {
  const query = vi.fn().mockResolvedValue([]);
  const assertGovernanceSourceFresh = vi.fn().mockResolvedValue({ ok: false });
  const db = {
    query,
    transaction: (work: (manager: unknown) => Promise<unknown>) =>
      work({ query }),
  };
  const worker = new GovernanceSyncWorker(
    { assertGovernanceSourceFresh } as any,
    {} as any,
    db as any,
  );
  vi.spyOn(batch, 'runBatch').mockImplementation(
    async (_db, _job, _token, work) => work(),
  );
  for (const method of [
    'syncDReps',
    'syncDRepDelegators',
    'updateDelegationCounts',
    'syncProposals',
    'syncProposalMetadataAndVotes',
  ] as const)
    vi.spyOn(worker as any, method).mockResolvedValue(0);
  return { worker, query, assertGovernanceSourceFresh };
};
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('successful DRep sync marker', () => {
  it.each([undefined, 'dreps'])(
    'records a successful quiet run including DReps (%s)',
    async (syncOnly) => {
      const { worker, query } = setup();
      await worker.process({ data: { syncOnly } } as any);
      expect(query).toHaveBeenCalledTimes(1);
      expect(query.mock.calls[0][0]).toContain(
        "VALUES ('dreps:last-success', 0, clock_timestamp())",
      );
    },
  );
  it.each(['delegators', 'proposals', 'metadata-votes'])(
    'never marks another phase (%s)',
    async (syncOnly) => {
      const { worker, query } = setup();
      await worker.process({ data: { syncOnly } } as any);
      expect(query).not.toHaveBeenCalled();
    },
  );
  it.each([
    new Error('partial failure'),
    new ProviderDeferred('batch', 'busy', Date.now() + 1000),
  ])('never marks a failed/deferred later phase (%s)', async (error) => {
    const { worker, query } = setup();
    vi.mocked(worker['syncProposals']).mockRejectedValue(error);
    await expect(worker.process({ data: {} } as any)).rejects.toBe(error);
    expect(query).not.toHaveBeenCalled();
  });
});

describe('epoch counts', () => {
  it.each([100, 101])(
    'does not attribute an observation across an epoch boundary (end %d)',
    async (end) => {
      const { worker, query, assertGovernanceSourceFresh } = setup();
      assertGovernanceSourceFresh
        .mockResolvedValueOnce({ ok: true, epoch: 100 })
        .mockResolvedValueOnce({ ok: true, epoch: end });
      await worker.process({ data: {} } as any);
      const inserts = query.mock.calls.filter(([sql]) =>
        String(sql).includes('INSERT INTO drep_analytics_epoch'),
      );
      if (end === 100)
        expect(inserts).toEqual([[expect.any(String), [100, true]]]);
      else expect(inserts).toEqual([]);
    },
  );
  it('keeps the governance sync when the observation cannot be written', async () => {
    const { worker, query, assertGovernanceSourceFresh } = setup();
    assertGovernanceSourceFresh.mockResolvedValue({ ok: true, epoch: 100 });
    query.mockImplementation((sql: string) =>
      sql.includes('INSERT INTO drep_analytics_epoch')
        ? Promise.reject(new Error('relation does not exist'))
        : Promise.resolve([]),
    );
    const result = await worker.process({ data: {} } as any);
    expect(result.success).toBe(true);
    expect(
      query.mock.calls.some(([sql]) =>
        String(sql).includes("'dreps:last-success'"),
      ),
    ).toBe(true);
  });
});

describe('metadata anchor persistence', () => {
  const sync = async (metadata: unknown, missing = false) => {
    vi.useFakeTimers();
    const upsert = vi.fn();
    const api = {
      getAllDRepsWithPagination: vi
        .fn()
        .mockResolvedValue([{ drep_id: 'drep1a', hex: 'abc' }]),
      getDRepInfo: vi.fn().mockResolvedValue({ amount: '1' }),
      getDRepMetadata: missing
        ? vi
            .fn()
            .mockRejectedValue(
              Object.assign(new Error('no anchor'), { status: 404 }),
            )
        : vi.fn().mockResolvedValue(metadata),
    };
    const worker = new GovernanceSyncWorker(
      api as any,
      {} as any,
      { getRepository: () => ({ upsert }) } as any,
    );
    const result = worker['syncDReps']();
    await vi.runAllTimersAsync();
    await result;
    return upsert.mock.calls[0][0];
  };
  it('retains URL/hash when fetching or parsing content fails', async () => {
    const metadata = {
      url: 'https://example.test/drep.json',
      hash: 'hash',
      json_metadata: null,
      error: { code: 'DECODE_ERROR' },
    };
    expect((await sync(metadata)).metadata).toEqual(metadata);
  });
  it('clears previous metadata on authoritative no-anchor, rather than retaining an old name', async () => {
    expect((await sync(null, true)).metadata).toBeNull();
  });
});

describe('snapshot departure provenance', () => {
  it('records repeated observations without creating dated ledger events', async () => {
    vi.useFakeTimers();
    const ledgerUpsert = vi.fn();
    const query = vi.fn().mockResolvedValue([]);
    const delegators = {
      find: vi
        .fn()
        .mockResolvedValue([{ stakeAddress: 'stakeA', amountLovelace: '100' }]),
      createQueryBuilder: () => ({
        delete: () => ({
          where: () => ({ andWhere: () => ({ execute: vi.fn() }) }),
        }),
      }),
    };
    const db = {
      query,
      getRepository: (entity: { name: string }) =>
        entity.name === 'Drep'
          ? { find: async () => [{ drepId: 'drepA' }] }
          : entity.name === 'DrepDelegator'
            ? delegators
            : { upsert: ledgerUpsert },
      transaction: async (work: (manager: unknown) => Promise<unknown>) =>
        work(db),
    };
    const worker = new GovernanceSyncWorker(
      { getDRepDelegators: async () => [] } as any,
      {} as any,
      db as any,
    );
    for (const method of ['targets', 'syncItem'] as const)
      vi.spyOn(batch, method).mockImplementation(async (_key, work) => work());
    vi.spyOn(batch, 'multiDaySnapshot').mockReturnValue(false);
    for (let n = 0; n < 2; n++) {
      const pending = worker['syncDRepDelegators']();
      await vi.runAllTimersAsync();
      await pending;
      vi.advanceTimersByTime(1000);
    }
    expect(ledgerUpsert).not.toHaveBeenCalled();
    const observations = query.mock.calls.filter(([sql]) =>
      sql.includes('INSERT INTO timeline_snapshot_observation'),
    );
    expect(observations).toHaveLength(2);
    expect(observations[0][1][0]).toBe('drepA');
    expect(observations[0][1][1]).not.toEqual(observations[1][1][1]);
    expect(JSON.parse(observations[0][1][2] as string)).toEqual([
      { address: 'stakeA', amountLovelace: '100' },
    ]);
  });
  it('stages no observation time for a DRep whose snapshot has no departures', async () => {
    const query = vi
      .fn<(sql: string, params?: unknown[]) => Promise<unknown[]>>()
      .mockResolvedValue([]);
    const delegators = {
      find: vi
        .fn()
        .mockResolvedValue([{ stakeAddress: 'stakeA', amountLovelace: '100' }]),
    };
    const db = {
      query,
      getRepository: (entity: { name: string }) =>
        entity.name === 'Drep'
          ? { find: () => Promise.resolve([{ drepId: 'drepA' }]) }
          : delegators,
      transaction: async (work: (manager: unknown) => Promise<unknown>) =>
        work(db),
    };
    const worker = new GovernanceSyncWorker(
      {
        getDRepDelegators: (_id: string, page: number) =>
          Promise.resolve(
            page === 1 ? [{ address: 'stakeA', amount: '100' }] : [],
          ),
      } as never,
      {} as never,
      db as never,
    );
    const targets = vi
      .spyOn(batch, 'targets')
      .mockImplementation(async (_key, work) => work());
    vi.spyOn(batch, 'syncItem').mockImplementation(async (_key, work) =>
      work(),
    );
    vi.spyOn(batch, 'multiDaySnapshot').mockReturnValue(false);
    vi.useFakeTimers();
    const pending = worker['syncDRepDelegators']();
    await vi.runAllTimersAsync();
    await pending;
    expect(
      targets.mock.calls.some(([key]) =>
        key.startsWith('delegator-observation-time:'),
      ),
    ).toBe(false);
    expect(
      query.mock.calls.some(([sql]) =>
        sql.includes('INSERT INTO timeline_snapshot_observation'),
      ),
    ).toBe(false);
  });
});
