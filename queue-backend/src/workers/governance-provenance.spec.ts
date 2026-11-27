// Partial infrastructure doubles exercise the public contract without constructing full TypeORM/BullMQ clients.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GovernanceSyncWorker } from './governance-sync.worker';
import * as batch from '../blockfrost/sync-run';
import { ProviderDeferred } from '../blockfrost/request-budget';

const setup = () => {
  const query = vi.fn().mockResolvedValue([]);
  const worker = new GovernanceSyncWorker(
    {} as any,
    {} as any,
    { query } as any,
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
  return { worker, query };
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
