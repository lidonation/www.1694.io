import { describe, expect, it, vi, afterEach, beforeEach } from 'vitest';
import {
  JobSchedulerService,
  type RetiredQueueOpener,
} from './job-scheduler.service';
import { INTERVAL_COMPLETED_JOBS } from '../queue.constants';
import { Queues, RETIRED_QUEUES } from '../queue.types';

beforeEach(() => vi.stubEnv('BUDGET_UPSTREAM_SYNC_ENABLED', 'true'));
afterEach(() => vi.unstubAllEnvs());

const queue = (registered: string[] = []) => ({
  getJobSchedulers: vi
    .fn()
    .mockResolvedValue(registered.map((key) => ({ key, next: 1000 }))),
  setGlobalConcurrency: vi.fn().mockResolvedValue(1),
  upsertJobScheduler: vi.fn().mockResolvedValue({ id: 'fixture' }),
  remove: vi.fn().mockResolvedValue(1),
  removeJobScheduler: vi.fn().mockResolvedValue(true),
  close: vi.fn().mockResolvedValue(undefined),
});

const opener = (
  make: (name: string) => ReturnType<typeof queue> = () => queue(),
) => {
  const opened = new Map<string, ReturnType<typeof queue>>();
  const open: RetiredQueueOpener = (name) => {
    const q = make(name);
    opened.set(name, q);
    return q;
  };
  return { open, opened };
};

describe('recurring jobs', () => {
  it('upserts only the app-owned schedulers, idempotently', async () => {
    const budgetSnapshots = queue();
    const walletLinkProof = queue();
    const budgetUpstreamSync = queue();
    const projectActivity = queue();
    const service = new JobSchedulerService(
      budgetSnapshots,
      walletLinkProof,
      budgetUpstreamSync,
      queue(),
      projectActivity,
      opener().open,
    );
    await service.scheduleRecurringJobs();
    await service.scheduleRecurringJobs();
    for (const [mock, id, pattern, name] of [
      [
        budgetSnapshots,
        'budget-snapshots-recurring',
        '*/1 * * * *',
        'budget-snapshots-job',
      ],
      [
        walletLinkProof,
        'wallet-link-proof-recurring',
        '*/2 * * * *',
        'wallet-link-proof-job',
      ],
      [
        budgetUpstreamSync,
        'budget-upstream-sync-recurring',
        '0 * * * *',
        'budget-upstream-sync-job',
      ],
      [
        projectActivity,
        'project-activity-recurring',
        '10,40 * * * *',
        'project-activity-job',
      ],
    ] as const) {
      expect(mock.upsertJobScheduler).toHaveBeenCalledTimes(2);
      expect(mock.upsertJobScheduler).toHaveBeenCalledWith(
        id,
        { pattern },
        expect.objectContaining({ name, data: {} }),
      );
    }
  });

  it('schedules an interval with a short history, one run at a time', async () => {
    const wallet = queue();
    const service = new JobSchedulerService(
      queue(),
      wallet,
      queue(),
      queue(),
      queue(),
      opener().open,
    );
    await service.scheduleRecurringJobs([
      {
        queue: Queues.WALLET_LINK_PROOF,
        id: 'fast',
        name: 'fast-job',
        every: 3000,
        data: {},
        opts: { attempts: 1 },
      },
    ]);
    expect(wallet.upsertJobScheduler).toHaveBeenCalledWith(
      'fast',
      { every: 3000 },
      {
        name: 'fast-job',
        data: {},
        opts: { attempts: 1, removeOnComplete: INTERVAL_COMPLETED_JOBS },
      },
    );
    // The limit is in place before the first run can start.
    expect(wallet.setGlobalConcurrency).toHaveBeenCalledWith(1);
    expect(
      wallet.setGlobalConcurrency.mock.invocationCallOrder[0],
    ).toBeLessThan(wallet.upsertJobScheduler.mock.invocationCallOrder[0]);
  });

  it('removes a dropped schedule and keeps going when one queue fails', async () => {
    const budgetSnapshots = queue();
    budgetSnapshots.getJobSchedulers.mockRejectedValue(new Error('redis down'));
    const wallet = queue(['wallet-link-proof-recurring', 'dropped']);
    await new JobSchedulerService(
      budgetSnapshots,
      wallet,
      queue(),
      queue(),
      queue(),
      opener().open,
    ).scheduleRecurringJobs();
    expect(wallet.removeJobScheduler.mock.calls).toEqual([['dropped']]);
    expect(wallet.remove.mock.calls).toEqual([['repeat:dropped:1000']]);
  });

  it('removes a dropped schedule even when registering another fails', async () => {
    const budgetSnapshots = queue();
    budgetSnapshots.upsertJobScheduler.mockRejectedValue(
      new Error('redis down'),
    );
    const wallet = queue(['dropped']);
    await expect(
      new JobSchedulerService(
        budgetSnapshots,
        wallet,
        queue(),
        queue(),
        queue(),
        opener().open,
      ).scheduleRecurringJobs(),
    ).rejects.toThrow('redis down');
    expect(wallet.removeJobScheduler.mock.calls).toEqual([['dropped']]);
  });

  it('registers no chain-sync queue', () => {
    const names: string[] = Object.values(Queues);
    for (const retired of RETIRED_QUEUES) expect(names).not.toContain(retired);
  });

  it('removes the scheduler of every retired chain-sync queue and closes it', async () => {
    const { open, opened } = opener();
    const service = new JobSchedulerService(
      queue(),
      queue(),
      queue(),
      queue(),
      queue(),
      open,
    );
    await service.retireChainSyncSchedulers();
    expect([...opened.keys()]).toEqual([...RETIRED_QUEUES]);
    for (const [name, q] of opened) {
      expect(q.removeJobScheduler).toHaveBeenCalledWith(`${name}-recurring`);
      expect(q.close).toHaveBeenCalled();
    }
  });

  it('schedules the app jobs and keeps retiring the rest when one retired queue fails', async () => {
    const budgetSnapshots = queue();
    const walletLinkProof = queue();
    const budgetUpstreamSync = queue();
    const { open, opened } = opener((name) => {
      const q = queue();
      if (name === RETIRED_QUEUES[0])
        q.removeJobScheduler.mockRejectedValue(new Error('redis down'));
      return q;
    });
    const service = new JobSchedulerService(
      budgetSnapshots,
      walletLinkProof,
      budgetUpstreamSync,
      queue(),
      queue(),
      open,
    );
    await service.onModuleInit();
    expect(budgetSnapshots.upsertJobScheduler).toHaveBeenCalledTimes(1);
    expect(walletLinkProof.upsertJobScheduler).toHaveBeenCalledTimes(1);
    expect(budgetUpstreamSync.upsertJobScheduler).toHaveBeenCalledTimes(1);
    expect([...opened.keys()]).toEqual([...RETIRED_QUEUES]);
    for (const q of opened.values()) expect(q.close).toHaveBeenCalled();
  });
});

it.each([undefined, 'false', '1'])(
  'removes the hourly sync scheduler with flag %s',
  async (value) => {
    vi.stubEnv('BUDGET_UPSTREAM_SYNC_ENABLED', value);
    const budget = queue(['budget-upstream-sync-recurring']);
    const wallet = queue();
    await new JobSchedulerService(
      queue(),
      wallet,
      budget,
      queue(),
      queue(),
      opener().open,
    ).scheduleRecurringJobs();
    expect(budget.removeJobScheduler).toHaveBeenCalledWith(
      'budget-upstream-sync-recurring',
    );
    expect(budget.upsertJobScheduler).not.toHaveBeenCalled();
    expect(wallet.upsertJobScheduler).toHaveBeenCalledOnce();
  },
);
