import { describe, expect, it, vi, afterEach, beforeEach } from 'vitest';
import {
  JobSchedulerService,
  type RetiredQueueOpener,
} from './job-scheduler.service';
import { Queues, RETIRED_QUEUES } from '../queue.types';

beforeEach(() => vi.stubEnv('BUDGET_UPSTREAM_SYNC_ENABLED', 'true'));
afterEach(() => vi.unstubAllEnvs());

const queue = () => ({
  upsertJobScheduler: vi.fn().mockResolvedValue({ id: 'fixture' }),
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
    const budget = queue();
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
