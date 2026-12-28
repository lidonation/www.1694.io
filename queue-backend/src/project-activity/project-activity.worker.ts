import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { Queue } from 'bullmq';
import { DataSource } from 'typeorm';
import { WORKER_METRICS } from '../queue.constants';
import { Queues } from '../queue.types';
import { readProject, type SavedCommits } from './project-activity.source';

@Injectable()
@Processor(Queues.PROJECT_ACTIVITY, { metrics: WORKER_METRICS })
export class ProjectActivityWorker extends WorkerHost implements OnModuleInit {
  private readonly logger = new Logger(ProjectActivityWorker.name);

  constructor(
    @InjectDataSource('default') private readonly db: DataSource,
    @InjectQueue(Queues.PROJECT_ACTIVITY) private readonly queue: Queue,
  ) {
    super();
  }

  /** One run at boot, so a new deployment does not wait for the schedule. */
  async onModuleInit() {
    try {
      await this.queue.add(
        'project-activity-job',
        {},
        {
          deduplication: { id: 'project-activity-boot' },
          backoff: { type: 'exponential', delay: 30_000 },
          removeOnComplete: 24,
          removeOnFail: 24,
        },
      );
    } catch (error) {
      this.logger.error(`Could not queue the first project refresh: ${error}`);
    }
  }

  async process(): Promise<{ changes: number; work: number }> {
    const startedAt = new Date();
    try {
      const [saved]: { commits: SavedCommits | null }[] = await this.db.query(
        'SELECT commits FROM project_activity',
      );
      const { page, summary, work, commits } = await readProject(
        startedAt,
        saved?.commits,
      );
      // Two workers overlap during a rolling deploy; the later read wins.
      await this.db.query(
        `INSERT INTO project_activity AS saved (page, summary, work, commits, refreshed_at)
         VALUES ($1::jsonb, $2::jsonb, $3::jsonb, $4::jsonb, $5)
         ON CONFLICT (id) DO UPDATE
           SET page = EXCLUDED.page, summary = EXCLUDED.summary,
               work = EXCLUDED.work, commits = EXCLUDED.commits,
               refreshed_at = EXCLUDED.refreshed_at
           WHERE saved.refreshed_at < EXCLUDED.refreshed_at`,
        [
          JSON.stringify(page),
          JSON.stringify(summary),
          JSON.stringify(work),
          JSON.stringify(commits),
          startedAt,
        ],
      );
      return { changes: page.changes.length, work: work.length };
    } catch (error) {
      this.logger.error(
        `Project refresh failed, keeping the last copy: ${error}`,
      );
      throw error;
    }
  }
}
