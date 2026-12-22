import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { Queue } from 'bullmq';
import { DataSource } from 'typeorm';
import { sourceApi } from '../og-images/types/governance-action';
import { Queues } from '../queue.types';
import { sitemapFiles } from './sitemap-inventory';

@Injectable()
@Processor(Queues.SITEMAP)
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
        { jobId: 'sitemap-boot', removeOnComplete: true, removeOnFail: true },
      );
    } catch (error) {
      this.logger.error(`Could not queue the first sitemap build: ${error}`);
    }
  }

  /** Builds everything first, so a failed run keeps the previous files. */
  async process(): Promise<{ files: number; urls: number }> {
    const files = await sitemapFiles(this.read);
    await this.db.transaction(async (manager) => {
      await manager.query('DELETE FROM sitemap_files');
      for (const file of files)
        await manager.query(
          'INSERT INTO sitemap_files (name, paths) VALUES ($1, $2::jsonb)',
          [file.name, JSON.stringify(file.paths)],
        );
    });
    return {
      files: files.length,
      urls: files.reduce((sum, file) => sum + file.paths.length, 0),
    };
  }
}
