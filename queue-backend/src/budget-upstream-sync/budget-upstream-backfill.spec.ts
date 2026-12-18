import { expect, it, vi } from 'vitest';
import type { DataSource } from 'typeorm';
import { parseCycles } from '../backfill-budget-upstream';
import { ProviderDeferred } from '../blockfrost/request-budget';
import type {
  BudgetUpstreamVotersStore,
  VoterPassProgress,
} from '../budget-upstream-voters/budget-upstream-voters.store';
import { BudgetUpstreamBackfill } from './budget-upstream-backfill';
import type { BudgetUpstreamSyncStore } from './budget-upstream-sync.store';
import type { CertifiedFreezeStore } from './certified-freeze.store';

const cycle = { group_slug: 'intersect', cycle_slug: '2025-cardano-budget' };

it('waits out provider deferrals and resumes the captured voter prefix', async () => {
  const report = {
    frozen_at: null,
    last_error: null,
    basis: null,
    fingerprint: null,
    proposals: 0,
    ballotProposals: 0,
    results: 0,
    voters: 0,
    votes: 0,
  };
  const db = {
    query: vi.fn((sql: string) =>
      Promise.resolve(
        sql.includes('JOIN funding_groups')
          ? [{ state: 'closed', kind: 'drep-poll', frozen: false }]
          : [report],
      ),
    ),
  } as unknown as DataSource;
  const deferral = () =>
    new ProviderDeferred('ekklesia', 'throttle', Date.now() + 30_000);
  const syncCycle = vi
    .fn()
    .mockRejectedValueOnce(deferral())
    .mockResolvedValue('synced');
  const partial = { revision: 'r', captured: [{}] } as VoterPassProgress;
  const run = vi
    .fn<BudgetUpstreamVotersStore['run']>()
    .mockImplementationOnce(async (_resume, checkpoint) => {
      await checkpoint?.(partial);
      throw deferral();
    })
    .mockResolvedValue({ synced: 1 });
  const freeze = vi.fn().mockResolvedValue(false);
  const backfill = new BudgetUpstreamBackfill(
    db,
    { syncCycle } as unknown as BudgetUpstreamSyncStore,
    { run } as unknown as BudgetUpstreamVotersStore,
    { freeze } as unknown as CertifiedFreezeStore,
  );
  const wait = vi.fn(async () => {});
  Object.assign(backfill, { wait });

  await backfill.run([cycle]);

  expect(syncCycle).toHaveBeenCalledTimes(2);
  expect(run).toHaveBeenCalledTimes(2);
  expect(run.mock.calls[0][0]).toBeUndefined();
  expect(run.mock.calls[1][0]).toBe(partial);
  expect(run.mock.calls[1][2]).toEqual([cycle]);
  expect(wait).toHaveBeenCalledTimes(2);
  for (const [ms] of wait.mock.calls as unknown as [number][])
    expect(ms).toBeGreaterThan(1000);
  expect(freeze).toHaveBeenCalledWith(cycle);
});

it('accepts only explicit group/cycle slugs on the command line', () => {
  expect(
    parseCycles([
      'intersect/2025-cardano-budget',
      'intersect/cardano-budget-2026',
    ]),
  ).toEqual([
    cycle,
    { group_slug: 'intersect', cycle_slug: 'cardano-budget-2026' },
  ]);
  for (const args of [
    [],
    ['intersect'],
    ['intersect/a/b'],
    ['Intersect/x'],
    ['a/b c'],
  ])
    expect(() => parseCycles(args)).toThrow();
});

it('fails instead of skipping a cycle that another worker is syncing', async () => {
  const db = {
    query: vi.fn(() =>
      Promise.resolve([{ state: 'closed', kind: 'drep-poll', frozen: false }]),
    ),
  } as unknown as DataSource;
  const run = vi.fn();
  const backfill = new BudgetUpstreamBackfill(
    db,
    {
      syncCycle: vi.fn().mockResolvedValue('skipped'),
    } as unknown as BudgetUpstreamSyncStore,
    { run } as unknown as BudgetUpstreamVotersStore,
    { freeze: vi.fn() } as unknown as CertifiedFreezeStore,
  );
  await expect(backfill.run([cycle])).rejects.toThrow(
    'is being synced by another worker',
  );
  expect(run).not.toHaveBeenCalled();
});
