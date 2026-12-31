import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { escapeLikePattern } from 'src/common/like-pattern';
import { GovernanceService } from 'src/governance/governance.service';
import { actionFreshness } from 'src/governance-actions/governance-action-freshness';
import type { EntityFunds } from './entity-funds.contract';
import {
  amountIn,
  awardedTotals,
  byAwarded,
  byValue,
  paidTotals,
} from './entity-totals';
import { CatalystProposalsService } from './catalyst-proposals.service';
import type { AwardsSummary } from './entity-awards.contract';
import { EntityAwardsService } from './entity-awards.service';
import { EntityFundsService } from './entity-funds.service';
import { catalystGroupsFor, hasCatalystProposals } from './catalyst-groups';
import { publicEntityLogoSchema } from './entity-registry.schema';
import { FIGURE_SORTS, type EntitiesQuery } from './entities.schemas';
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
  | 'paidTotals'
  | 'fundingSources'
  | 'unavailableSources'
  | 'awardsCount'
  | 'lastAwardDate'
  | 'catalystGroup'
  | 'hasCatalystProposals'
> & {
  id: string;
  rawLogo: unknown;
};

const awardColumns = ({
  sources,
  unavailable,
  count,
  lastAwardDate,
}: AwardsSummary) => ({
  fundingSources: sources,
  ...(unavailable.length ? { unavailableSources: unavailable } : {}),
  awardsCount: count,
  lastAwardDate,
});

@Injectable()
export class EntitiesService {
  constructor(
    @InjectDataSource('default') private readonly db: DataSource,
    private readonly governance: GovernanceService,
    private readonly funds: EntityFundsService,
    private readonly catalyst: CatalystProposalsService,
    private readonly awards: EntityAwardsService,
  ) {}

  async list(query: EntitiesQuery): Promise<EntitiesPage> {
    const { sort, limit, currency } = query;
    const dir = query.dir ?? (sort === 'name' ? 'asc' : 'desc');
    const offset = (query.page - 1) * limit;
    const byFigure = FIGURE_SORTS.some((figure) => figure === sort);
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
        byFigure ? 0 : offset,
        byFigure ? null : limit,
        sort,
        dir,
      ]),
    ]);
    // An order by amount is known before the awards are read, so only its page needs them.
    const byAmount = sort === 'awarded' || sort === 'paid';
    const [figures, catalyst, early] = page.data.length
      ? await Promise.all([
          this.funds.read(page.data.map((row) => row.id)),
          this.catalyst.funding(page.data.map((row) => row.slug)),
          byAmount ? null : this.awards.summaries(page.data),
        ])
      : [new Map<string, EntityFunds>(), new Map<string, never>(), null];
    const totalsBy = (totals: typeof awardedTotals) =>
      new Map(
        page.data.map((row) => [
          row.id,
          totals(figures.get(row.id), catalyst.get(row.slug)),
        ]),
      );
    const awarded = totalsBy(awardedTotals);
    const paid = totalsBy(paidTotals);
    const isGroup = (id: string) => figures.get(id)?.kind === 'on group page';
    const ordered = () => {
      if (sort === 'last-award')
        return byValue(
          page.data,
          ({ id }) =>
            isGroup(id) ? null : (early?.get(id)?.lastAwardDate ?? null),
          dir,
        );
      return sort === 'paid'
        ? byValue(page.data, ({ id }) => amountIn(paid.get(id), currency), dir)
        : byValue(
            byAwarded(page.data, figures, awarded),
            ({ id }) => amountIn(awarded.get(id), currency),
            dir,
          );
    };
    const rows = byFigure ? ordered().slice(offset, offset + limit) : page.data;
    const summaries =
      early ??
      (await this.awards.summaries(rows.filter(({ id }) => !isGroup(id))));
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
        const totals = awarded.get(id);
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
          ...(isGroup(id)
            ? {}
            : {
                paidTotals: paid.get(id),
                ...awardColumns(summaries.get(id)),
              }),
          catalystGroup: catalystGroupsFor(row.slug)[0]?.slug ?? null,
          hasCatalystProposals: hasCatalystProposals(row.slug),
        };
      }),
      totalEntities: Number(page.total_entities),
      totalItems,
      currentPage: query.page,
      itemsPerPage: limit,
      totalPages: Math.ceil(totalItems / limit),
      readAt: page.read_at,
      catalystReadAt:
        rows
          .flatMap(({ slug }) => catalyst.get(slug)?.readAt ?? [])
          .sort()[0] ?? null,
      ...actionFreshness({ updated_at: page.read_at, epoch: null }, chainEpoch),
    };
  }
}
