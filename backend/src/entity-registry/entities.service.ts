import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { escapeLikePattern } from 'src/common/like-pattern';
import { GovernanceService } from 'src/governance/governance.service';
import { actionFreshness } from 'src/governance-actions/governance-action-freshness';
import type { EntityFunds } from './entity-funds.contract';
import { awardedTotals, byAwarded } from './entity-totals';
import { CatalystProposalsService } from './catalyst-proposals.service';
import { EntityFundsService } from './entity-funds.service';
import { catalystGroupsFor, hasCatalystProposals } from './catalyst-groups';
import { publicEntityLogoSchema } from './entity-registry.schema';
import { ENTITIES_PAGE_SIZE, type EntitiesQuery } from './entities.schemas';
import { entitiesSql } from './entities.sql';
import type { EntitiesPage, EntityListRow } from './entities.types';

/**
 * Catalogue treatments are editorial prose ("Official white file on fixed dark
 * neutral plate"); a light-theme logo that needs a dark plate says so there.
 */
export function logoPlate(treatment: string): 'dark' | 'light' {
  return /\bdark\b[^.]*\b(plate|tile)\b/i.test(treatment) ? 'dark' : 'light';
}
type StoredRow = Omit<
  EntityListRow,
  | 'logo'
  | 'logoAllowed'
  | 'awarded'
  | 'awardedTotals'
  | 'paidInUsdm'
  | 'catalystGroup'
  | 'hasCatalystProposals'
> & {
  id: string;
  rawLogo: unknown;
};

@Injectable()
export class EntitiesService {
  constructor(
    @InjectDataSource('default') private readonly db: DataSource,
    private readonly governance: GovernanceService,
    private readonly funds: EntityFundsService,
    private readonly catalyst: CatalystProposalsService,
  ) {}

  async list(query: EntitiesQuery): Promise<EntitiesPage> {
    const [chainEpoch, [page]] = await Promise.all([
      this.governance.getChainEpoch(),
      this.db.query<
        Array<{
          data: StoredRow[];
          total_entities: string;
          total_items: string;
          read_at: string | null;
        }>
      >(entitiesSql, [
        query.q ? `%${escapeLikePattern(query.q)}%` : '',
        query.kind ?? null,
        query.profile ?? null,
        // Awarded is read from the chain, so that order needs every match before paging.
        query.sort === 'awarded' ? 0 : (query.page - 1) * ENTITIES_PAGE_SIZE,
        query.sort === 'awarded' ? null : ENTITIES_PAGE_SIZE,
        query.sort,
      ]),
    ]);
    const [figures, catalyst] = page.data.length
      ? await Promise.all([
          this.funds.read(page.data.map((row) => row.id)),
          this.catalyst.funding(page.data.map((row) => row.slug)),
        ])
      : [new Map<string, EntityFunds>(), new Map<string, never>()];
    const awards = new Map(
      page.data.map((row) => [
        row.id,
        awardedTotals(figures.get(row.id), catalyst.get(row.slug)),
      ]),
    );
    const rows =
      query.sort === 'awarded'
        ? byAwarded(page.data, figures, awards).slice(
            (query.page - 1) * ENTITIES_PAGE_SIZE,
            query.page * ENTITIES_PAGE_SIZE,
          )
        : page.data;
    const totalItems = Number(page.total_items);
    return {
      data: rows.map(({ id, rawLogo, ...row }) => {
        const funds = figures.get(id);
        if (!funds)
          throw new ServiceUnavailableException(
            'Entity figures are unavailable.',
          );
        // Every published logo carries its permission (spec 17 section 6.1), as on the profile.
        const parsed = rawLogo
          ? publicEntityLogoSchema.safeParse(rawLogo)
          : null;
        const totals = awards.get(id);
        const logo = parsed?.success
          ? {
              light: parsed.data.light,
              dark: parsed.data.dark,
              icon: parsed.data.icon,
              plate: logoPlate(parsed.data.lightTreatment),
            }
          : null;
        return {
          ...row,
          logoAllowed: logo !== null,
          logo,
          awarded: funds.kind === 'figures' ? funds.awarded : funds,
          ...(totals ? { awardedTotals: totals } : {}),
          ...(funds.kind === 'figures' && funds.paidInUsdm
            ? { paidInUsdm: funds.paidInUsdm }
            : {}),
          catalystGroup: catalystGroupsFor(row.slug)[0]?.slug ?? null,
          hasCatalystProposals: hasCatalystProposals(row.slug),
        };
      }),
      totalEntities: Number(page.total_entities),
      totalItems,
      currentPage: query.page,
      itemsPerPage: ENTITIES_PAGE_SIZE,
      totalPages: Math.ceil(totalItems / ENTITIES_PAGE_SIZE),
      readAt: page.read_at,
      ...actionFreshness({ updated_at: page.read_at, epoch: null }, chainEpoch),
    };
  }
}
