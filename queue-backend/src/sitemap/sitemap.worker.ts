import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { Queue } from 'bullmq';
import { DataSource } from 'typeorm';
import { sourceApi } from '../og-images/types/governance-action';
import { WORKER_METRICS } from '../queue.constants';
import { Queues } from '../queue.types';
import { sitemapFiles } from './sitemap-inventory';

@Injectable()
@Processor(Queues.SITEMAP, { metrics: WORKER_METRICS })
export class SitemapWorker extends WorkerHost implements OnModuleInit {
  private readonly logger = new Logger(SitemapWorker.name);
  private readonly read = sourceApi();

  constructor(
    @InjectDataSource('default') private readonly db: DataSource,
    @InjectQueue(Queues.SITEMAP) private readonly queue: Queue,
  ) {
    super();
  }

  /** One run at boot, so a new deployment does not wait for the schedule. */
  async onModuleInit() {
    try {
      await this.queue.add(
        'sitemap-job',
        {},
        {
          // Replicas starting together share one run; a failed one is kept.
          deduplication: { id: 'sitemap-boot' },
          backoff: { type: 'exponential', delay: 30_000 },
          removeOnComplete: 24,
          removeOnFail: 24,
        },
      );
    } catch (error) {
      this.logger.error(`Could not queue the first sitemap build: ${error}`);
    }
  }

  /** Builds everything first, so a failed run keeps the previous files. */
  async process(): Promise<{ files: number; urls: number }> {
    try {
      return await this.build();
    } catch (error) {
      this.logger.error(`Sitemap build failed, keeping the last one: ${error}`);
      throw error;
    }
  }

  private async build() {
    const files = await sitemapFiles(this.read);
    await this.db.transaction(async (manager) => {
      // Two workers overlap during a rolling deploy; the later save waits.
      await manager.query(
        "SELECT pg_advisory_xact_lock(hashtext('sitemap_files'))",
      );
      await manager.query('DELETE FROM sitemap_files WHERE name <> ALL($1)', [
        files.map((file) => file.name),
      ]);
      // built_at is the index's lastmod, so it moves only when the list does.
      for (const file of files)
        await manager.query(
          `INSERT INTO sitemap_files AS saved (name, paths) VALUES ($1, $2::jsonb)
           ON CONFLICT (name) DO UPDATE SET paths = EXCLUDED.paths, built_at = now()
           WHERE saved.paths IS DISTINCT FROM EXCLUDED.paths`,
          [file.name, JSON.stringify(file.paths)],
        );
    });
    return {
      files: files.length,
      urls: files.reduce((sum, file) => sum + file.paths.length, 0),
    };
  }
}
