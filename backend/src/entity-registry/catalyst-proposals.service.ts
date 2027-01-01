import {
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { catalystGroupsFor, hasCatalystProposals } from './catalyst-groups';
import {
  byNewestFund,
  CATALYST_EXPLORER_WEB,
  catalystFunding,
  summarise,
  toCatalystProposal,
  type CatalystFunding,
  type CatalystProposals,
  type UpstreamProposal,
} from './catalyst-proposals.contract';
import { CATALYST_PROPOSALS_SQL } from './catalyst-proposals.sql';

export type CatalystRows = { rows: UpstreamProposal[]; readAt: string };

/**
 * An entity's Project Catalyst proposals, from the copy that the daily `catalyst-proposals`
 * queue job saves: docs/specs/914-saved-catalyst-awards.md.
 */
@Injectable()
export class CatalystProposalsService {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  /**
   * The saved proposals of each entity as Catalyst Explorer gave them, where a missing amount
   * is not yet a 0. Null when nothing was saved yet; entities without a link are absent.
   */
  async known(
    slugs: readonly string[],
  ): Promise<Map<string, CatalystRows | null>> {
    const linked = slugs.filter(hasCatalystProposals);
    if (!linked.length) return new Map();
    const saved = await this.db.query<
      { slug: string; read_at: Date; rows: UpstreamProposal[] }[]
    >(CATALYST_PROPOSALS_SQL, [linked]);
    const found = new Map(
      saved.map(({ slug, read_at, rows }) => [
        slug,
        { rows, readAt: read_at.toISOString() },
      ]),
    );
    return new Map(linked.map((slug) => [slug, found.get(slug) ?? null]));
  }

  /** What Project Catalyst awarded each entity, in each currency, under the rules of `known`. */
  async funding(
    slugs: readonly string[],
  ): Promise<Map<string, (CatalystFunding & { readAt: string }) | null>> {
    return new Map(
      [...(await this.known(slugs))].map(([slug, saved]) => [
        slug,
        saved && { ...catalystFunding(saved.rows), readAt: saved.readAt },
      ]),
    );
  }

  async readRows(slug: string): Promise<CatalystRows> {
    const saved = (await this.known([slug])).get(slug);
    if (saved === undefined)
      throw new NotFoundException(
        'This entity has no linked Project Catalyst proposals.',
      );
    if (!saved)
      throw new ServiceUnavailableException(
        'The Project Catalyst proposals of this entity have not been read yet.',
      );
    return saved;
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
}
