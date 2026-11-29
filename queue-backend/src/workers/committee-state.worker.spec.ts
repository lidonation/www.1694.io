import { describe, expect, it, vi } from 'vitest';
import type { DataSource } from 'typeorm';
import type { ConfigService } from '@nestjs/config';
import type { Job } from 'bullmq';
import type { CommitteeEpochSnapshot } from '../governance/committee-epoch.types';
import { CommitteeStateWorker } from './committee-state.worker';

const snapshot = (): CommitteeEpochSnapshot => ({
  network: 'preview',
  epochNo: 12,
  source: 'verified-ledger-fixture',
  complete: true,
  expectedMemberCount: 1,
  confidence: 'normal',
  thresholdNumerator: 2,
  thresholdDenominator: 3,
  members: [
    {
      coldCredential: 'cold-a',
      hotCredential: 'hot-new',
      voterAliases: ['hot-old', 'hot-new'],
      expirationEpoch: 12,
      resigned: false,
    },
  ],
});
function setup(network = 'preview') {
  const query = vi
    .fn<(sql: string, args?: unknown[]) => Promise<unknown[]>>()
    .mockResolvedValue([]);
  const transaction = vi.fn(async (work: (m: unknown) => Promise<unknown>) =>
    work({ query }),
  );
  const worker = new CommitteeStateWorker(
    { transaction } as unknown as DataSource,
    { get: () => network } as unknown as ConfigService,
  );
  const run = (data: unknown) =>
    worker.process({ data } as Job<CommitteeEpochSnapshot>);
  return { query, transaction, run };
}
describe('committee snapshot ingestion boundary', () => {
  it('replays one complete epoch in a single serialized transaction, publishing completeness last', async () => {
    const { run, query, transaction } = setup();
    await run(snapshot());
    const first = query.mock.calls.map((c) => c[0]);
    expect(first[0]).toContain('pg_advisory_xact_lock');
    expect(first[1]).toContain('false');
    expect(first.at(-1)).toContain('complete = true');
    expect(
      first.some((sql) => sql.includes('DELETE FROM committee_epoch_members')),
    ).toBe(true);
    query.mockClear();
    await run(snapshot());
    expect(transaction).toHaveBeenCalledTimes(2);
    expect(query.mock.calls.map((c) => c[0])).toEqual(first);
  });
  it.each([
    [
      'short page',
      (s: CommitteeEpochSnapshot) => {
        s.expectedMemberCount = 2;
      },
    ],
    [
      'failed page',
      (s: CommitteeEpochSnapshot) => {
        s.complete = false;
      },
    ],
    [
      'invalid fraction',
      (s: CommitteeEpochSnapshot) => {
        s.thresholdDenominator = 0;
      },
    ],
    [
      'wrong network',
      (s: CommitteeEpochSnapshot) => {
        s.network = 'mainnet';
      },
    ],
    [
      'invalid epoch',
      (s: CommitteeEpochSnapshot) => {
        s.epochNo = -1;
      },
    ],
    [
      'duplicate cold',
      (s: CommitteeEpochSnapshot) => {
        s.members.push({ ...s.members[0] });
        s.expectedMemberCount = 2;
      },
    ],
    [
      'ambiguous hot key',
      (s: CommitteeEpochSnapshot) => {
        s.members.push({ ...s.members[0], coldCredential: 'cold-b' });
        s.expectedMemberCount = 2;
      },
    ],
    [
      'missing current key',
      (s: CommitteeEpochSnapshot) => {
        s.members[0].voterAliases = ['hot-old'];
      },
    ],
  ])('rejects %s before any write', async (_name, mutate) => {
    const { run, transaction } = setup();
    const s = snapshot();
    mutate(s);
    await expect(run(s)).rejects.toThrow();
    expect(transaction).not.toHaveBeenCalled();
  });
  it('fails closed when unconfigured and propagates transaction failure', async () => {
    const disabled = setup('');
    await expect(disabled.run(snapshot())).rejects.toThrow();
    expect(disabled.transaction).not.toHaveBeenCalled();
    const f = setup();
    f.query.mockRejectedValueOnce(new Error('database unavailable'));
    await expect(f.run(snapshot())).rejects.toThrow('database unavailable');
  });
  it('accepts an explicitly complete empty committee in no confidence', async () => {
    const s = snapshot();
    Object.assign(s, {
      confidence: 'no_confidence',
      members: [],
      expectedMemberCount: 0,
      thresholdNumerator: null,
      thresholdDenominator: null,
    });
    await expect(setup().run(s)).resolves.toMatchObject({
      success: true,
      epochNo: 12,
    });
  });
});
