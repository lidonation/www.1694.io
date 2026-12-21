import { HttpService } from '@nestjs/axios';
import {
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { firstValueFrom } from 'rxjs';
import { catalystGroupsFor } from './catalyst-groups';
import {
  byNewestFund,
  CATALYST_EXPLORER_WEB,
  summarise,
  toCatalystProposal,
  upstreamPageSchema,
  type CatalystProposals,
  type UpstreamProposal,
} from './catalyst-proposals.contract';

const PER_PAGE = 60;
const MAX_PAGES = 5;
const TTL_MS = 15 * 60_000;
const TIMEOUT_MS = 10_000;

/** Reads an entity's Project Catalyst proposals live from Catalyst Explorer; never stored. */
@Injectable()
export class CatalystProposalsService {
  private readonly logger = new Logger(CatalystProposalsService.name);
  private readonly baseUrl: string;
  private readonly cache = new Map<
    string,
    { at: number; value: Promise<CatalystProposals> }
  >();

  constructor(
    config: ConfigService,
    private readonly http: HttpService,
  ) {
    this.baseUrl = (config.get<string>('METRICS_BASE_URL') ?? '').replace(
      /\/+$/,
      '',
    );
  }

  read(slug: string): Promise<CatalystProposals> {
    const groups = catalystGroupsFor(slug);
    if (!groups.length)
      return Promise.reject(
        new NotFoundException('This entity has no Project Catalyst group.'),
      );
    const key = groups.map((g) => g.id).join(',');
    const hit = this.cache.get(key);
    if (hit && Date.now() - hit.at < TTL_MS) return hit.value;
    const value = Promise.all(groups.map((g) => this.fetch(g.id))).then(
      (reads) => {
        // A proposal filed under two of the entity's groups is counted once.
        const rows = new Map(reads.flat().map((row) => [row.id, row]));
        const proposals = [...rows.values()]
          .map(toCatalystProposal)
          .sort(byNewestFund);
        return {
          groups: groups.map((g) => ({
            slug: g.slug,
            url: `${CATALYST_EXPLORER_WEB}/en/groups/${encodeURIComponent(g.slug)}/proposals`,
          })),
          summary: summarise(proposals),
          proposals,
          readAt: new Date().toISOString(),
        };
      },
    );
    this.cache.set(key, { at: Date.now(), value });
    // A failed read is not cached, so the next visitor tries again.
    value.catch(() => this.cache.delete(key));
    return value;
  }

  private async fetch(groupId: string): Promise<UpstreamProposal[]> {
    if (!this.baseUrl)
      throw new ServiceUnavailableException(
        'Catalyst Explorer is not configured.',
      );
    const rows = new Map<string, UpstreamProposal>();
    for (let page = 1; page <= MAX_PAGES; page++) {
      const url = new URL(`${this.baseUrl}/proposals`);
      url.searchParams.set('groups', groupId);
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
          `Catalyst Explorer proposals failed for group ${groupId}: ${error instanceof Error ? error.message : 'unknown error'}`,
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
      // A Catalyst Explorer without the groups filter answers with every proposal.
      if (parsed.data.total > PER_PAGE * MAX_PAGES)
        throw new ServiceUnavailableException(
          'Catalyst Explorer did not apply the group filter.',
        );
      for (const row of parsed.data.data) rows.set(row.id, row);
      if (!parsed.data.next_page_url || parsed.data.data.length === 0) break;
    }
    return [...rows.values()];
  }
}
