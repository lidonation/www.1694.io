import { describe, it, expect, beforeEach, vi, type Mock } from 'vitest';
vi.mock('../blockfrost/sync-run', () => ({
  batchDatabase: (db: unknown) => db,
  runBatch: (
    _db: unknown,
    _job: unknown,
    _token: unknown,
    work: () => Promise<unknown>,
  ) => work(),
  targets: (_key: string, work: () => Promise<unknown>) => work(),
  syncItem: (_key: string, work: () => Promise<unknown>) => work(),
}));
import { Test, TestingModule } from '@nestjs/testing';
import { TimelineWatcherWorker } from './timeline-watcher.worker';
import { getDataSourceToken } from '@nestjs/typeorm';
import { Queues } from '../queue.types';
import { SYNTHETIC_TX_INDEX_OFFSET } from '../queue.constants';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { Job } from 'bullmq';
import { ProviderDeferred } from '../blockfrost/request-budget';

describe('TimelineWatcherWorker', () => {
  let worker: TimelineWatcherWorker;
  let mockDataSource: any;
  let mockSyncStateRepo: any;
  let mockTimelineRepo: any;
  let insertValues: Mock;
  let insertExecute: Mock;
  let rawQuery: Mock;
  let mockQueue: any;

  const mockJob = {} as Job;

  beforeEach(async () => {
    mockSyncStateRepo = {
      findOne: vi.fn().mockResolvedValue({ lastProcessedId: '0' }),
      create: vi.fn(),
      save: vi.fn(),
    };

    mockTimelineRepo = {
      find: vi.fn(),
      findOne: vi.fn(async ({ where }: { where: { id: string } }) => {
        const rows = await mockTimelineRepo.find();
        return rows.find((row: { id: string }) => row.id === where.id) ?? null;
      }),
    };

    insertExecute = vi.fn().mockResolvedValue({ identifiers: [{ id: '999' }] });
    insertValues = vi.fn().mockReturnValue({
      orIgnore: vi.fn().mockReturnValue({ execute: insertExecute }),
    });
    rawQuery = vi.fn().mockResolvedValue([]);

    mockDataSource = {
      transaction: (work: () => Promise<unknown>) => work(),
      getRepository: vi.fn((entity) => {
        if (entity.name === 'SyncState') return mockSyncStateRepo;
        if (entity.name === 'DrepTimelineEvent') return mockTimelineRepo;
        return {};
      }),
      query: rawQuery,
      createQueryBuilder: vi.fn().mockReturnValue({
        insert: vi.fn().mockReturnValue({
          into: vi.fn().mockReturnValue({ values: insertValues }),
        }),
        update: vi.fn().mockReturnValue({
          set: vi.fn().mockReturnValue({
            where: vi
              .fn()
              .mockReturnValue({ execute: vi.fn().mockResolvedValue({}) }),
          }),
        }),
      }),
    };

    mockQueue = { add: vi.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TimelineWatcherWorker,
        { provide: getDataSourceToken('default'), useValue: mockDataSource },
        {
          provide: BlockfrostService,
          useValue: { getStakeAddressInfo: vi.fn().mockResolvedValue(null) },
        },
        { provide: `BullQueue_${Queues.GOVERNANCE_SYNC}`, useValue: mockQueue },
        { provide: `BullQueue_${Queues.PROPOSALS_SYNC}`, useValue: mockQueue },
        { provide: `BullQueue_${Queues.DREP_VOTES_SYNC}`, useValue: mockQueue },
      ],
    }).compile();

    worker = module.get<TimelineWatcherWorker>(TimelineWatcherWorker);
  });

  it('advances the cursor to the last event id in the batch', async () => {
    mockTimelineRepo.find.mockResolvedValue([
      { id: '10', eventType: 'proposal', metadata: {} },
      { id: '11', eventType: 'vote', metadata: {} },
    ]);

    await worker.process(mockJob);

    expect(mockSyncStateRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({ lastProcessedId: '11' }),
    );
  });

  describe('Delegation transfer logic', () => {
    it('generates no undelegation when there is no prior delegation', async () => {
      mockTimelineRepo.find.mockResolvedValue([
        {
          id: '1',
          eventType: 'delegation',
          drepId: 'drepB',
          metadata: { stake_address: 'stake1xxx' },
        },
      ]);
      rawQuery.mockResolvedValue([]); // no previous delegation row

      await worker.process(mockJob);

      expect(insertValues).not.toHaveBeenCalled();
    });

    it('generates no undelegation when re-delegating to the same drep', async () => {
      mockTimelineRepo.find.mockResolvedValue([
        {
          id: '2',
          eventType: 'delegation',
          drepId: 'drepA',
          metadata: { stake_address: 'stake1yyy' },
        },
      ]);
      rawQuery.mockResolvedValue([{ drep_id: 'drepA' }]);

      await worker.process(mockJob);

      expect(insertValues).not.toHaveBeenCalled();
    });

    it('synthesizes an undelegation for the previous drep on a transfer', async () => {
      mockTimelineRepo.find.mockResolvedValue([
        {
          id: '3',
          eventType: 'delegation',
          drepId: 'drepB',
          timestamp: new Date('2026-01-01'),
          epoch: 500,
          slot: '100000',
          txHash: 'txhash123',
          txIndex: 0,
          blockHash: 'block1',
          metadata: { stake_address: 'stake1yyy' },
        },
      ]);
      rawQuery.mockResolvedValue([{ drep_id: 'drepA' }]);

      await worker.process(mockJob);

      expect(insertValues).toHaveBeenCalledWith(
        expect.objectContaining({
          eventType: 'undelegation',
          drepId: 'drepA',
          previousDrep: 'drepA',
          txHash: 'txhash123',
          stakeAddress: 'stake1yyy',
          metadata: expect.objectContaining({
            stake_address: 'stake1yyy',
            target_drep: 'drepB',
          }),
        }),
      );
    });

    it('gives the synthesized row a non-colliding tx_index (regression: (tx_hash, tx_index) unique + NOT NULL)', async () => {
      mockTimelineRepo.find.mockResolvedValue([
        {
          id: '4',
          eventType: 'delegation',
          drepId: 'drepB',
          timestamp: new Date('2026-01-01'),
          epoch: 500,
          slot: '100000',
          txHash: 'txhash456',
          txIndex: 2,
          metadata: { stake_address: 'stake1zzz' },
        },
      ]);
      rawQuery.mockResolvedValue([{ drep_id: 'drepA' }]);

      await worker.process(mockJob);

      const values = insertValues.mock.calls[0][0];
      expect(values.txIndex).toBe(2 + SYNTHETIC_TX_INDEX_OFFSET);
      expect(values.txIndex).not.toBe(2);
    });

    it('uses an idempotent insert so retries do not fail the batch', async () => {
      mockTimelineRepo.find.mockResolvedValue([
        {
          id: '5',
          eventType: 'delegation',
          drepId: 'drepB',
          txHash: 'txhash789',
          txIndex: 0,
          metadata: { stake_address: 'stake1aaa' },
        },
      ]);
      rawQuery.mockResolvedValue([{ drep_id: 'drepA' }]);

      const orIgnore = vi.fn().mockReturnValue({ execute: insertExecute });
      insertValues.mockReturnValue({ orIgnore });

      await worker.process(mockJob);

      expect(orIgnore).toHaveBeenCalled();
    });
  });

  it('does not replay a source event removed by rollback while the job was staged', async () => {
    mockTimelineRepo.find.mockResolvedValue([
      { id: '20', eventType: 'vote', metadata: {} },
    ]);
    mockTimelineRepo.findOne.mockResolvedValue(null);
    await worker.process(mockJob);
    expect(mockQueue.add).not.toHaveBeenCalled();
    expect(rawQuery).not.toHaveBeenCalled();
  });

  it('persists a retryable gap without advancing past a failed event', async () => {
    mockTimelineRepo.find.mockResolvedValue([
      {
        id: '20',
        eventType: 'delegation',
        drepId: 'drepB',
        metadata: { stake_address: 'boom' },
      },
      { id: '21', eventType: 'vote', metadata: {} },
    ]);
    rawQuery.mockRejectedValueOnce(new Error('db exploded'));

    await expect(worker.process(mockJob)).rejects.toBeInstanceOf(
      ProviderDeferred,
    );
    expect(mockSyncStateRepo.save).not.toHaveBeenCalled();
    expect(rawQuery).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO timeline_event_gap'),
      ['20', 'processing'],
    );
    expect(mockQueue.add).not.toHaveBeenCalled();
  });

  it('records provider deferral as a gap and clears it only after successful replay', async () => {
    mockTimelineRepo.find.mockResolvedValue([
      {
        id: '20',
        eventType: 'delegation',
        drepId: 'drepB',
        metadata: { stake_address: 'boom' },
      },
    ]);
    const deferred = new ProviderDeferred('test', 'budget', Date.now() + 1000);
    rawQuery.mockRejectedValueOnce(deferred);
    await expect(worker.process(mockJob)).rejects.toBe(deferred);
    expect(mockSyncStateRepo.save).not.toHaveBeenCalled();
    expect(rawQuery).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO timeline_event_gap'),
      ['20', 'budget'],
    );
    rawQuery.mockResolvedValue([]);
    await worker.process(mockJob);
    expect(rawQuery).toHaveBeenCalledWith(
      expect.stringContaining('DELETE FROM timeline_event_gap'),
      ['20'],
    );
    expect(mockSyncStateRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({ lastProcessedId: '20' }),
    );
  });
});
