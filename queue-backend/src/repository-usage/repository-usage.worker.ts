import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { errorReason } from '../common/error-reason';
import { WORKER_METRICS } from '../queue.constants';
import { Queues } from '../queue.types';
import {
  EcosystemsSource,
  NO_PACKAGE,
  SourceLimitReached,
} from './ecosystems.source';
import {
  type DueRepository,
  RepositoryUsageStore,
} from './repository-usage.store';

const HOUR = 3_600_000;
/** Below seven days, so that each repository keeps its hour of the week. */
const FRESH_FOR = 7 * 24 * HOUR - HOUR;
const TRY_AGAIN_AFTER = 20 * HOUR;
/** Repositories whose packages are asked for in one request. */
const BATCH = 50;
/** After this many failures with no library read in between, it is the source that fails. */
const MAX_FAILURES = 3;

/** Which projects use the packages of entities' code: docs/specs/955-repository-reach.md. */
@Processor(Queues.REPOSITORY_USAGE, { metrics: WORKER_METRICS })
export class RepositoryUsageWorker extends WorkerHost {
  private readonly logger = new Logger(RepositoryUsageWorker.name);

  constructor(private readonly store: RepositoryUsageStore) {
    super();
  }

  async process() {
    const startedAt = new Date();
    const before = (age: number) => new Date(startedAt.valueOf() - age);
    const source = new EcosystemsSource();
    const counts = { read: 0, withPackages: 0 };
    const failed: string[] = [];
    let inARow = 0;
    /** One that fails must not stop the others, unless nothing more can be read at all. */
    const attempt = async <T>(
      what: string,
      repositories: DueRepository[],
      read: () => Promise<T>,
    ): Promise<T | undefined> => {
      try {
        return await read();
      } catch (error) {
        if (error instanceof SourceLimitReached) throw error;
        failed.push(`${what}: ${errorReason(error as Error).slice(0, 200)}`);
        inARow++;
        await this.store.markTried(
          repositories.map(({ id }) => id),
          startedAt,
        );
        return undefined;
      }
    };

    let stopped: 'limit' | undefined;
    try {
      const due = await this.store.due(
        before(FRESH_FOR),
        before(TRY_AGAIN_AFTER),
      );
      for (
        let from = 0;
        from < due.length && inARow < MAX_FAILURES;
        from += BATCH
      ) {
        const batch = due.slice(from, from + BATCH);
        const withPackages = await attempt(
          `packages of ${batch.length} repositories from ${batch[0].name}`,
          batch,
          () => source.withPackages(batch),
        );
        if (!withPackages) continue;
        for (const repository of batch) {
          if (inARow >= MAX_FAILURES) break;
          const usage = await attempt(
            repository.name,
            [repository],
            async () => {
              const read = withPackages.has(repository)
                ? await source.usage(repository)
                : NO_PACKAGE;
              await this.store.save(repository.id, read, startedAt);
              return read;
            },
          );
          if (!usage) continue;
          // One without a package asked nothing here, so it does not show that the source works.
          if (withPackages.has(repository)) inARow = 0;
          counts.read++;
          if (usage.packages) counts.withPackages++;
        }
      }
    } catch (error) {
      // Refused from the start is no limit that the next run gets past by itself.
      if (!(error instanceof SourceLimitReached && counts.read)) {
        this.logger.error(`The reading of repository usage stopped: ${error}`);
        throw error;
      }
      stopped = 'limit';
    }
    if (failed.length) {
      const message = `${failed.length} readings from ecosyste.ms failed, keeping their last copy: `;
      this.logger.error(message + failed.join('; '));
      throw new Error(message + failed.slice(0, 5).join('; '));
    }
    return stopped ? { ...counts, stopped } : counts;
  }
}
