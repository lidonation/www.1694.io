import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { type Queue, UnrecoverableError } from 'bullmq';
import { WORKER_METRICS } from '../queue.constants';
import { Queues } from '../queue.types';
import { GithubActivityStore } from './github-activity.store';
import {
  GitHubLimitReached,
  GitHubSource,
  GitHubTokenRefused,
  type Repository,
} from './github.source';
import { lastWeeks } from './weeks';

/** Below a day, so each daily run reads everything, and a retry or a deployment only the rest. */
const FRESH_FOR = 20 * 3_600_000;

/** A year of commits and versions for the code in the registry: docs/specs/888-github-activity.md. */
@Processor(Queues.GITHUB_ACTIVITY, { metrics: WORKER_METRICS })
export class GithubActivityWorker extends WorkerHost implements OnModuleInit {
  private readonly logger = new Logger(GithubActivityWorker.name);

  constructor(
    private readonly config: ConfigService,
    private readonly store: GithubActivityStore,
    @InjectQueue(Queues.GITHUB_ACTIVITY) private readonly queue: Queue,
  ) {
    super();
  }

  /** One run at boot, so records that come with a deployment do not wait a day. */
  async onModuleInit() {
    try {
      await this.queue.add(
        'github-activity-job',
        {},
        {
          deduplication: { id: 'github-activity-boot' },
          backoff: { type: 'exponential', delay: 60_000 },
          removeOnComplete: 24,
          removeOnFail: 24,
        },
      );
    } catch (error) {
      this.logger.error(`Could not queue the first GitHub reading: ${error}`);
    }
  }

  async process() {
    const startedAt = new Date();
    const counts = { read: 0, missing: 0 };
    const failed: string[] = [];
    try {
      const token = this.config.get<string>('GITHUB_PUBLIC_READ_TOKEN')?.trim();
      if (!token) throw new GitHubTokenRefused('it is not set');
      const github = new GitHubSource(token);
      await this.findRepositories(github, startedAt, failed);
      counts.missing = await this.findMoved(github, startedAt, failed);
      const weeks = lastWeeks(startedAt);
      const due = await this.store.due(
        new Date(startedAt.valueOf() - FRESH_FOR),
      );
      for (const { id, name } of due) {
        const outcome = await this.attempt(name, failed, async () => {
          const activity = await github.activity(id, weeks);
          if (activity)
            await this.store.saveActivity(id, activity, weeks, startedAt);
          else await this.store.markMissing(id, startedAt);
          return activity ? 'read' : 'missing';
        });
        if (outcome) counts[outcome]++;
      }
    } catch (error) {
      if (error instanceof GitHubLimitReached) {
        this.logger.warn(
          `GitHub's request limit is reached after ${counts.read} repositories. The next run reads the rest` +
            (failed.length ? `. Failed before that: ${failed.join('; ')}` : ''),
        );
        return { ...counts, stopped: 'limit' };
      }
      if (error instanceof GitHubTokenRefused) {
        const message = `GITHUB_PUBLIC_READ_TOKEN cannot be used: ${error.message}. Nothing is read from GitHub until it is replaced`;
        this.logger.error(message);
        throw new UnrecoverableError(message);
      }
      this.logger.error(`The GitHub reading stopped: ${error}`);
      throw error;
    }
    if (failed.length) {
      const message = `${failed.length} GitHub readings failed, keeping their last copy: `;
      this.logger.error(message + failed.join('; '));
      throw new Error(message + failed.slice(0, 5).join('; '));
    }
    return counts;
  }

  /** Works out which repositories each entity holds. */
  private async findRepositories(
    github: GitHubSource,
    startedAt: Date,
    failed: string[],
  ) {
    const items = await this.store.workItems();
    const listed = new Map<string, Repository[] | null>();
    for (const { kind, ref } of items) {
      if (kind !== 'github_organisation' || listed.has(ref)) continue;
      const repositories = await this.attempt(ref, failed, () =>
        github.ownedBy(ref),
      );
      if (repositories !== undefined) listed.set(ref, repositories);
    }

    const named = new Map<string, Repository | null>();
    for (const [owner, repositories] of listed)
      for (const repository of repositories ?? [])
        named.set(
          `${owner}/${repository.name.split('/')[1].toLowerCase()}`,
          repository,
        );
    /** The names an item gives. One that its organisation no longer lists may have been renamed. */
    const namesOf = (item: (typeof items)[number]) =>
      item.kind === 'github_repository'
        ? [item.ref]
        : item.leftOut.map((name) => `${item.ref}/${name}`);
    const wanted = new Set(items.flatMap(namesOf));
    const unknown = [...wanted].filter((name) => !named.has(name));
    const found = await this.attempt('looking up names', failed, () =>
      github.byName(unknown),
    );
    for (const name of unknown) {
      if (found?.has(name)) named.set(name, found.get(name));
      else if (found) failed.push(`${name}: no usable answer`);
    }

    const absent = new Set(
      items
        .map(({ ref }) => ref)
        .filter((ref) => listed.get(ref) === null || named.get(ref) === null),
    );
    if (absent.size)
      this.logger.warn(
        `GitHub shows nothing public under ${[...absent].join(', ')}. Check these names in the entity catalogue`,
      );

    for (const item of items) {
      const names = namesOf(item);
      if (names.some((name) => !named.has(name))) continue;
      const own = names.map((name) => named.get(name)).filter(Boolean);
      let held = own.filter(({ fork }) => !fork);
      let leftOut = own.filter(({ fork }) => fork);
      if (item.kind === 'github_organisation') {
        if (!listed.has(item.ref)) continue;
        const ids = new Set(own.map(({ id }) => id));
        held = (listed.get(item.ref) ?? []).filter(
          ({ id, fork }) => !fork && !ids.has(id),
        );
        leftOut = own;
      }
      await this.attempt(item.ref, failed, () =>
        this.store.saveRepositories(item, held, leftOut, startedAt),
      );
    }
    await this.store.removeUnheld();
  }

  /** Follows repositories that left their organisation, and marks those that are gone. */
  private async findMoved(
    github: GitHubSource,
    startedAt: Date,
    failed: string[],
  ) {
    const unseen = await this.store.unseen(startedAt);
    const found = await this.attempt(
      'looking up moved repositories',
      failed,
      () => github.byId(unseen),
    );
    let missing = 0;
    for (const id of found ? unseen : []) {
      const repository = found.get(id);
      if (repository) await this.store.saveAddress(repository, startedAt);
      else if (found.has(id)) {
        await this.store.markMissing(id, startedAt);
        missing++;
      } else failed.push(`${id}: no usable answer`);
    }
    return missing;
  }

  /** One reading or save that fails must not stop the others, unless nothing more can be read at all. */
  private async attempt<T>(
    what: string,
    failed: string[],
    read: () => Promise<T>,
  ): Promise<T | undefined> {
    try {
      return await read();
    } catch (error) {
      if (
        error instanceof GitHubLimitReached ||
        error instanceof GitHubTokenRefused
      )
        throw error;
      failed.push(`${what}: ${(error as Error).message.slice(0, 200)}`);
      return undefined;
    }
  }
}
