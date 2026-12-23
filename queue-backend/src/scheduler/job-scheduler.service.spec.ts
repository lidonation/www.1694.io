import { describe, expect, it, vi, afterEach, beforeEach } from 'vitest';
import {
  JobSchedulerService,
  type RetiredQueueOpener,
  type ScheduledQueue,
} from './job-scheduler.service';
import { INTERVAL_COMPLETED_JOBS } from '../queue.constants';
import { OG_QUEUE } from '../og-images/queue';
import { Queues, RETIRED_QUEUES } from '../queue.types';
import schedules from './recurring-jobs.json';

beforeEach(() => vi.stubEnv('BUDGET_UPSTREAM_SYNC_ENABLED', 'true'));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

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

const NOTICE_QUEUES = [
  Queues.FOLLOWED_VOTE_NOTICES,
  Queues.DELEGATED_VOTE_NOTICES,
  Queues.GOVERNANCE_ACTION_NOTICES,
  Queues.DREP_DELEGATION_NOTICES,
  Queues.VOTE_INBOX_NOTICES,
  Queues.NOTIFICATION_CLEANUP,
];

const runs = { watch: vi.fn(), forget: vi.fn() };

const scheduler = (
  budgetSnapshots: ScheduledQueue,
  walletLinkProof: ScheduledQueue,
  budgetUpstreamSync: ScheduledQueue,
  sitemap: ScheduledQueue,
  projectActivity: ScheduledQueue,
  open: RetiredQueueOpener,
  others: [string, ScheduledQueue][] = [],
) =>
  new JobSchedulerService(
    new Map([
      ...NOTICE_QUEUES.map((name) => [name, queue()] as const),
      [Queues.BUDGET_SNAPSHOTS, budgetSnapshots],
      [Queues.WALLET_LINK_PROOF, walletLinkProof],
      [Queues.BUDGET_UPSTREAM_SYNC, budgetUpstreamSync],
      [Queues.SITEMAP, sitemap],
      [Queues.PROJECT_ACTIVITY, projectActivity],
      [Queues.SURVEY_PUBLISHER, queue()],
      [Queues.OG_WATCH, queue()],
      ...others,
    ]),
    runs,
    open,
  );

describe('recurring jobs', () => {
  it('watches every schedule even when registering one fails, and forgets a dropped one', async () => {
    const snapshots = queue();
    snapshots.upsertJobScheduler.mockRejectedValue(new Error('Redis is down'));
    await expect(
      scheduler(
        snapshots,
        queue(['old-schedule']),
        queue(),
        queue(),
        queue(),
        opener().open,
      ).scheduleRecurringJobs(),
    ).rejects.toThrow('Redis is down');
    for (const { queue: name, id, pattern, every } of schedules)
      expect(runs.watch).toHaveBeenCalledWith(
        name,
        id,
        expect.objectContaining(pattern ? { pattern } : { every }),
      );
    expect(runs.forget).toHaveBeenCalledExactlyOnceWith(
      'wallet-link-proof',
      'old-schedule',
    );
  });

  it('refuses a schedule for a queue that is not on the list', async () => {
    const listed = Array.from({ length: 5 }, () => queue());
    const [snapshots, wallet, budget, sitemap, activity] = listed;
    await expect(
      scheduler(
        snapshots,
        wallet,
        budget,
        sitemap,
        activity,
        opener().open,
      ).scheduleRecurringJobs([
        {
          queue: 'unlisted',
          id: 'unlisted-recurring',
          name: 'unlisted-job',
          pattern: '0 * * * *',
          data: {},
          opts: {},
        },
      ]),
    ).rejects.toThrow('Unknown recurring queue: unlisted');
    for (const { upsertJobScheduler } of listed)
      expect(upsertJobScheduler).not.toHaveBeenCalled();
  });

  it('leaves the schedules of a queue that registers its own', async () => {
    const images = queue(['og-sweep-drep']);
    await scheduler(
      queue(),
      queue(),
      queue(),
      queue(),
      queue(),
      opener().open,
      [[OG_QUEUE, images]],
    ).scheduleRecurringJobs();
    expect(images.removeJobScheduler).not.toHaveBeenCalled();
    expect(images.setGlobalConcurrency).not.toHaveBeenCalled();
  });

  it('upserts only the app-owned schedulers, idempotently', async () => {
    const budgetSnapshots = queue();
    const walletLinkProof = queue();
    const budgetUpstreamSync = queue();
    const projectActivity = queue();
    const service = scheduler(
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

  it('registers survey publishing one run at a time, without a retry', async () => {
    const surveys = queue();
    await scheduler(
      queue(),
      queue(),
      queue(),
      queue(),
      queue(),
      opener().open,
      [[Queues.SURVEY_PUBLISHER, surveys]],
    ).scheduleRecurringJobs();
    expect(surveys.setGlobalConcurrency).toHaveBeenCalledWith(1);
    expect(surveys.upsertJobScheduler).toHaveBeenCalledExactlyOnceWith(
      'survey-publisher-recurring',
      { pattern: '*/5 * * * *' },
      {
        name: 'survey-publisher-job',
        data: {},
        opts: { attempts: 1, removeOnComplete: 2016 },
      },
    );
  });

  it('schedules an interval with a short history, one run at a time', async () => {
    const wallet = queue();
    const service = scheduler(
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
    await scheduler(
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
      scheduler(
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
    const service = scheduler(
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
    const service = scheduler(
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
    await scheduler(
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
