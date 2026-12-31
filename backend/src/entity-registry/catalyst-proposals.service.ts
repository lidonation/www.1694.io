import { HttpService } from '@nestjs/axios';
import {
  Injectable,
  Logger,
  NotFoundException,
  OnApplicationBootstrap,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { firstValueFrom } from 'rxjs';
import { inBatches } from 'src/common/in-batches';
import {
  catalystGroupsFor,
  catalystProposalIdsFor,
  catalystSlugs,
  hasCatalystProposals,
} from './catalyst-groups';
import {
  byNewestFund,
  CATALYST_EXPLORER_WEB,
  catalystFunding,
  summarise,
  toCatalystProposal,
  upstreamPageSchema,
  type CatalystFunding,
  type CatalystProposals,
  type UpstreamProposal,
} from './catalyst-proposals.contract';

const PER_PAGE = 60;
const MAX_PAGES = 5;
const TTL_MS = 15 * 60_000;
const TIMEOUT_MS = 10_000;
const REFRESH_CONCURRENCY = 6;
/** How long a directory page waits for amounts it has never read. */
const FUNDING_WAIT_MS = 2_000;
/** An entity whose read failed is left alone this long, so an outage is not hammered. */
const RETRY_MS = 60_000;

type CatalystRows = { rows: UpstreamProposal[]; readAt: string };

/** Reads an entity's Project Catalyst proposals live from Catalyst Explorer; never stored. */
@Injectable()
export class CatalystProposalsService implements OnApplicationBootstrap {
  private readonly logger = new Logger(CatalystProposalsService.name);
  private readonly baseUrl: string;
  private readonly cache = new Map<
    string,
    { at: number; value: Promise<CatalystRows> }
  >();

  /** The last good read of each entity, which answers while a newer one loads or fails. */
  private readonly last = new Map<
    string,
    { read: CatalystRows; funding: CatalystFunding }
  >();
  /** When each entity was last refreshed. */
  private readonly askedAt = new Map<string, number>();

  /** Settles when every refresh asked for so far has. */
  private refreshing: Promise<void> = Promise.resolve();

  constructor(
    config: ConfigService,
    private readonly http: HttpService,
  ) {
    this.baseUrl = (config.get<string>('METRICS_BASE_URL') ?? '').replace(
      /\/+$/,
      '',
    );
  }

  /** Reads every entity once at the start, so the first directory page has the amounts. */
  onApplicationBootstrap() {
    if (this.baseUrl) void this.refresh(catalystSlugs);
  }

  /**
   * What Project Catalyst awarded each entity, in each currency; null when it is not
   * known yet. Known amounts answer at once and are refreshed behind the answer.
   * Entities without linked proposals are absent.
   */
  async funding(
    slugs: readonly string[],
  ): Promise<Map<string, CatalystFunding | null>> {
    const linked = await this.lastReads(slugs);
    return new Map(linked.map(([slug, last]) => [slug, last?.funding ?? null]));
  }

  /** The proposals behind `funding`, under the same rules; a caller of both waits only once. */
  async known(
    slugs: readonly string[],
    { wait = true } = {},
  ): Promise<Map<string, CatalystRows | null>> {
    const linked = await this.lastReads(slugs, wait);
    return new Map(linked.map(([slug, last]) => [slug, last?.read ?? null]));
  }

  private async lastReads(slugs: readonly string[], wait = true) {
    const linked = slugs.filter(hasCatalystProposals);
    const refresh = this.refresh(linked);
    if (wait && linked.some((slug) => !this.last.has(slug))) {
      let timer: NodeJS.Timeout | undefined;
      const waited = new Promise<void>((resolve) => {
        timer = setTimeout(resolve, FUNDING_WAIT_MS);
      });
      await Promise.race([refresh, waited]);
      clearTimeout(timer);
    }
    return linked.map((slug) => [slug, this.last.get(slug)] as const);
  }

  private refresh(slugs: readonly string[]): Promise<void> {
    const now = Date.now();
    const due = slugs.filter((slug) => {
      const read = this.cache.get(slug);
      return read
        ? now - read.at >= TTL_MS
        : now - (this.askedAt.get(slug) ?? -Infinity) >= RETRY_MS;
    });
    for (const slug of due) this.askedAt.set(slug, now);
    if (due.length) {
      // `load` keeps what it read and logs its own failure.
      const refresh = inBatches(due, REFRESH_CONCURRENCY, (slug) =>
        this.load(slug).catch(() => undefined),
      );
      this.refreshing = Promise.all([this.refreshing, refresh]).then(() => {});
    }
    return this.refreshing;
  }

  async read(slug: string): Promise<CatalystProposals> {
    const { rows, readAt } = await this.readRows(slug);
    const proposals = rows.map(toCatalystProposal).sort(byNewestFund);
    return {
      groups: catalystGroupsFor(slug).map((g) => ({
        slug: g.slug,
        url: `${CATALYST_EXPLORER_WEB}/en/groups/${encodeURIComponent(g.slug)}/proposals`,
      })),
      summary: summarise(proposals),
      proposals,
      readAt,
    };
  }

  /** The rows as Catalyst Explorer gives them, where a missing amount is not yet a 0. */
  async readRows(slug: string): Promise<CatalystRows> {
    const last = this.last.get(slug);
    if (!last) return this.load(slug);
    void this.refresh([slug]);
    return last.read;
  }

  private load(slug: string): Promise<CatalystRows> {
    const groups = catalystGroupsFor(slug);
    const ids = catalystProposalIdsFor(slug);
    if (!groups.length && !ids.length)
      return Promise.reject(
        new NotFoundException(
          'This entity has no linked Project Catalyst proposals.',
        ),
      );
    const hit = this.cache.get(slug);
    if (hit && Date.now() - hit.at < TTL_MS) return hit.value;
    const value = Promise.all([
      ...groups.map((g) => this.fetchGroup(slug, g.id)),
      ...chunk(ids, PER_PAGE).map((part) => this.fetchProposals(slug, part)),
    ]).then((reads) => {
      // A proposal reached twice, by two groups or a group and its id, is counted once.
      const rows = new Map(reads.flat().map((row) => [row.id, row]));
      const read = {
        rows: [...rows.values()],
        readAt: new Date().toISOString(),
      };
      this.last.set(slug, { read, funding: catalystFunding(read.rows) });
      return read;
    });
    this.cache.set(slug, { at: Date.now(), value });
    // A failed read is not cached, so the next visitor tries again.
    value.catch(() => this.cache.delete(slug));
    return value;
  }

  private fetchGroup(
    slug: string,
    groupId: string,
  ): Promise<UpstreamProposal[]> {
    // A Catalyst Explorer without the groups filter answers with every proposal.
    return this.fetch(slug, 'groups', groupId, PER_PAGE * MAX_PAGES);
  }

  private async fetchProposals(
    slug: string,
    ids: readonly string[],
  ): Promise<UpstreamProposal[]> {
    const rows = await this.fetch(slug, 'ids', ids.join(','), ids.length);
    const missing = ids.length - rows.length;
    if (missing > 0)
      this.logger.warn(
        `Catalyst Explorer no longer has ${missing} of ${ids.length} proposals linked to ${slug}`,
      );
    return rows;
  }

  /** Reads every page of one filter; more than `most` rows means it was ignored. */
  private async fetch(
    slug: string,
    filter: 'groups' | 'ids',
    value: string,
    most: number,
  ): Promise<UpstreamProposal[]> {
    if (!this.baseUrl)
      throw new ServiceUnavailableException(
        'Catalyst Explorer is not configured.',
      );
    const rows = new Map<string, UpstreamProposal>();
    for (let page = 1; page <= MAX_PAGES; page++) {
      const url = new URL(`${this.baseUrl}/proposals`);
      url.searchParams.set(filter, value);
      url.searchParams.set('per_page', String(PER_PAGE));
      url.searchParams.set('page', String(page));
      let body: unknown;
      try {
        const response = await firstValueFrom(
          this.http.get<unknown>(url.toString(), {
            timeout: TIMEOUT_MS,
            upstream: 'catalyst',
          }),
        );
        body = response.data;
      } catch (error) {
        this.logger.warn(
          `Catalyst Explorer proposals failed for ${slug}, by ${filter}: ${error instanceof Error ? error.message : 'unknown error'}`,
        );
        throw new ServiceUnavailableException(
          'Catalyst Explorer is not answering.',
        );
      }
      const parsed = upstreamPageSchema.safeParse(body);
      if (!parsed.success)
        throw new ServiceUnavailableException(
          'Catalyst Explorer answered in an unexpected shape.',
        );
      if (parsed.data.total > most)
        throw new ServiceUnavailableException(
          `Catalyst Explorer did not apply the ${filter} filter.`,
        );
      for (const row of parsed.data.data) rows.set(row.id, row);
      if (!parsed.data.next_page_url || parsed.data.data.length === 0) break;
    }
    return [...rows.values()];
  }
}

function chunk<T>(items: readonly T[], size: number): T[][] {
  return Array.from({ length: Math.ceil(items.length / size) }, (_, i) =>
    items.slice(i * size, (i + 1) * size),
  );
}
