import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { DataSource } from 'typeorm';
import { Job, Queue } from 'bullmq';
import { TimelineWatcherWorker } from './timeline-watcher.worker';
import { DrepTimelineEvent } from '../entities/governance/drep-timeline-event.entity';
import { SyncState } from '../entities/sync-state.entity';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { ProviderDeferred } from '../blockfrost/request-budget';
import { batchDatabase } from '../blockfrost/sync-run';
const url = process.env.METRICS_TEST_DATABASE_URL;
describe.skipIf(!url)(
  'watcher durable gap with real staged transactions',
  () => {
    let db: DataSource;
    const schema = `timeline_watcher_${randomUUID().replaceAll('-', '')}`;
    beforeAll(async () => {
      const bootstrap = await new DataSource({
        type: 'postgres',
        url,
      }).initialize();
      await bootstrap.query(`CREATE SCHEMA ${schema}`);
      await bootstrap.destroy();
      db = await new DataSource({
        type: 'postgres',
        url,
        entities: [DrepTimelineEvent, SyncState],
        extra: { options: `-c search_path=${schema}` },
      }).initialize();
      await db.query(`CREATE TABLE sync_state(key text PRIMARY KEY,last_processed_id bigint DEFAULT 0,updated_at timestamptz DEFAULT now());
  CREATE TABLE drep_timeline_event(id bigserial PRIMARY KEY,event_type text,timestamp timestamptz,epoch int,slot bigint,tx_hash text,tx_index int,block_hash text,drep_id text,metadata jsonb,stake_address text,previous_drep text,created_at timestamptz);
  CREATE TABLE timeline_event_gap(event_id bigint PRIMARY KEY REFERENCES drep_timeline_event(id) ON DELETE CASCADE,reason text,attempts int,first_failed_at timestamptz DEFAULT now(),last_failed_at timestamptz DEFAULT now());
  CREATE TABLE cardano_sync_run(scope text PRIMARY KEY,id uuid UNIQUE,options jsonb,started_at timestamptz DEFAULT now(),finished boolean DEFAULT false,next_run_at timestamptz,reason text);
  CREATE TABLE cardano_sync_stage(run_id uuid REFERENCES cardano_sync_run(id) ON DELETE CASCADE,key text,value jsonb,PRIMARY KEY(run_id,key));
  INSERT INTO drep_timeline_event(event_type,metadata) VALUES('delegation','{}'),('vote','{}');
  CREATE TABLE processed(event_id bigint PRIMARY KEY)`);
    });
    afterAll(async () => {
      if (db?.isInitialized) {
        await db.query(`DROP SCHEMA ${schema} CASCADE`);
        await db.destroy();
      }
    });
    it('commits the gap and unfinished run, then replays idempotently after restart', async () => {
      const queue = { add: vi.fn().mockResolvedValue({}) } as unknown as Queue;
      const makeWorker = () =>
        new TimelineWatcherWorker(
          db,
          {} as BlockfrostService,
          queue,
          queue,
          queue,
        );
      const job = {
        id: 'retry-test',
        queueName: 'timeline-watcher',
        data: {},
        updateData: vi.fn().mockResolvedValue(undefined),
        updateProgress: vi.fn().mockResolvedValue(undefined),
      } as unknown as Job;
      const worker = makeWorker();
      vi.spyOn(
        worker as unknown as { handleDelegation: () => Promise<void> },
        'handleDelegation',
      ).mockImplementation(async () => {
        await batchDatabase(db).query('INSERT INTO processed VALUES(1)');
        throw new Error('broken event');
      });
      await expect(worker.process(job)).rejects.toBeInstanceOf(
        ProviderDeferred,
      );
      expect(
        await db.query(
          'SELECT event_id,reason,attempts FROM timeline_event_gap',
        ),
      ).toEqual([{ event_id: '1', reason: 'processing', attempts: 1 }]);
      expect(await db.query('SELECT * FROM processed')).toEqual([]);
      expect(
        await db.query('SELECT last_processed_id FROM sync_state'),
      ).toEqual([{ last_processed_id: '0' }]);
      expect(await db.query('SELECT finished FROM cardano_sync_run')).toEqual([
        { finished: false },
      ]);
      await db.query('UPDATE cardano_sync_run SET next_run_at=NULL');
      const resumed = makeWorker();
      vi.spyOn(
        resumed as unknown as { handleDelegation: () => Promise<void> },
        'handleDelegation',
      ).mockResolvedValue(undefined);
      await resumed.process(job);
      expect(await db.query('SELECT * FROM timeline_event_gap')).toEqual([]);
      expect(
        await db.query('SELECT last_processed_id FROM sync_state'),
      ).toEqual([{ last_processed_id: '2' }]);
      expect(await db.query('SELECT finished FROM cardano_sync_run')).toEqual([
        { finished: true },
      ]);
      expect(await db.query('SELECT * FROM cardano_sync_stage')).toEqual([]);
    });
    it('resumes after the failed event without replaying staged successes', async () => {
      await db.query(
        `INSERT INTO drep_timeline_event(id,event_type,metadata) VALUES(3,'delegation','{}'),(4,'vote','{}'),(5,'delegation','{}')`,
      );
      const add = vi.fn().mockResolvedValue({});
      const queue = { add } as unknown as Queue;
      const job = {
        id: 'resume-test',
        queueName: 'timeline-watcher',
        data: {},
        updateData: vi.fn().mockResolvedValue(undefined),
        updateProgress: vi.fn().mockResolvedValue(undefined),
      } as unknown as Job;
      const handled: string[] = [];
      const run = async (failOn: string | null) => {
        const worker = new TimelineWatcherWorker(
          db,
          {} as BlockfrostService,
          queue,
          queue,
          queue,
        );
        vi.spyOn(
          worker as unknown as {
            handleDelegation: (event: DrepTimelineEvent) => Promise<void>;
          },
          'handleDelegation',
        ).mockImplementation((event: DrepTimelineEvent) => {
          handled.push(event.id);
          return event.id === failOn
            ? Promise.reject(new Error('broken event'))
            : Promise.resolve();
        });
        await worker.process(job);
      };
      await expect(run('5')).rejects.toBeInstanceOf(ProviderDeferred);
      expect(handled).toEqual(['3', '5']);
      expect(add).not.toHaveBeenCalled();
      await db.query('UPDATE cardano_sync_run SET next_run_at=NULL');
      await run(null);
      expect(handled).toEqual(['3', '5', '5']);
      expect(add).toHaveBeenCalledTimes(1);
      expect(
        await db.query('SELECT last_processed_id FROM sync_state'),
      ).toEqual([{ last_processed_id: '5' }]);
      expect(await db.query('SELECT * FROM timeline_event_gap')).toEqual([]);
    });
  },
);
