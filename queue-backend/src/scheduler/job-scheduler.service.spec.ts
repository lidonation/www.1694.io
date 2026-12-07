import { describe, it, expect, vi } from 'vitest';
import { Test } from '@nestjs/testing';
import { getQueueToken } from '@nestjs/bullmq';
import { JobSchedulerService } from './job-scheduler.service';
import { JobTypes, Queues } from '../queue.types';

describe('recurring scheduler compatibility', () => {
  it('upserts stable scheduler IDs with the existing schedule/data instead of legacy repeat jobs', async () => {
    const queues = [
      Queues.STAKE_SYNC,
      Queues.GOVERNANCE_SYNC,
      Queues.PROPOSALS_SYNC,
      Queues.DREP_VOTES_SYNC,
      Queues.TIMELINE_WATCHER,
      Queues.BUDGET_SNAPSHOTS,
      Queues.TREASURY_HISTORY,
      Queues.DELEGATION_STAKE_HISTORY,
      Queues.WALLET_LINK_PROOF,
      Queues.CIP179_INDEX,
    ];
    const mocks = queues.map(() => ({
      add: vi.fn(),
      upsertJobScheduler: vi.fn().mockResolvedValue({ id: 'fixture' }),
    }));
    const module = await Test.createTestingModule({
      providers: [
        JobSchedulerService,
        ...queues.map((queue, index) => ({
          provide: getQueueToken(queue),
          useValue: mocks[index],
        })),
      ],
    }).compile();
    const service = module.get(JobSchedulerService);
    await service.scheduleRecurringJobs();
    await service.scheduleRecurringJobs();
    const expected = [
      ['stake-sync-recurring', '0 * * * *', JobTypes.STAKE_SYNC, {}],
      ['governance-sync-recurring', '0 0 * * *', JobTypes.GOVERNANCE_SYNC, {}],
      [
        'proposals-sync-recurring',
        '0 */6 * * *',
        JobTypes.PROPOSALS_SYNC,
        { forceRefresh: false },
      ],
      [
        'drep-votes-sync-recurring',
        '0 0 * * 0',
        JobTypes.DREP_VOTES_SYNC,
        { forceRefresh: false },
      ],
      [
        'timeline-watcher-recurring',
        '*/1 * * * *',
        JobTypes.TIMELINE_WATCHER,
        {},
      ],
    ];
    expected.push([
      'budget-snapshots-recurring',
      '*/1 * * * *',
      JobTypes.BUDGET_SNAPSHOTS,
      {},
    ]);
    expected.push([
      'treasury-history-recurring',
      '*/15 * * * *',
      'treasury-history-job',
      {},
    ]);
    expected.push([
      'delegation-stake-history-recurring',
      '7,22,37,52 * * * *',
      'delegation-stake-history-job',
      {},
    ]);
    expected.push([
      'wallet-link-proof-recurring',
      '*/2 * * * *',
      'wallet-link-proof-job',
      {},
    ]);
    expected.push([
      'cip179-index-recurring',
      '*/1 * * * *',
      'cip179-index-job',
      {},
    ]);
    mocks.forEach((queue, index) => {
      const [id, pattern, name, data] = expected[index];
      expect(queue.add).not.toHaveBeenCalled();
      expect(queue.upsertJobScheduler).toHaveBeenCalledTimes(2);
      expect(queue.upsertJobScheduler).toHaveBeenCalledWith(
        id,
        { pattern },
        expect.objectContaining({ name, data }),
      );
    });
    await module.close();
  });
});
