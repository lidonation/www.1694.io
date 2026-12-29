import { Controller, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { SyncedProposalsReader } from 'src/actions-proposals/synced-proposals.reader';
import {
  catalystGroupsFor,
  hasCatalystProposals,
} from 'src/entity-registry/catalyst-groups';
import { CATALYST_EXPLORER_WEB } from 'src/entity-registry/catalyst-proposals.contract';
import type {
  AwardSourceSummary,
  EntityAward,
} from 'src/entity-registry/entity-awards.contract';
import { EntityProposalsReader } from 'src/entity-registry/entity-proposals.reader';
import { FundingGroupsService } from 'src/funding-groups/funding-groups.service';
import { canonicalActionId } from 'src/governance/action-id';
import { GatewayActions } from 'src/governance/gateway-actions';
import { GovernanceService } from 'src/governance/governance.service';
import { BudgetProposals } from './budget-proposals.reader';
import {
  pageInfo,
  type RouteAnswer,
  type RouteInput,
  sourceFreshness,
} from './contract';
import { getEntity, listEntities } from './entities.routes';
import {
  PublicEntities,
  SiteLinks,
  StrictEntityAwards,
} from './entity-readers';
import { Input, PublicRoute, RecordReplaced } from './public-route';
import { gatewayFreshness, unavailable } from './strict-gateway';

type Entity = RouteAnswer<typeof getEntity>['data'];
type Program = NonNullable<Entity['totals']>[number];

const MOST_PROPOSALS = { page: 1, pageSize: 1000 };
const dayOf = (readAt: string) => new Date(readAt).toISOString().slice(0, 10);

@Controller()
export class PublicEntitiesController {
  private readonly proposalRows: EntityProposalsReader;

  constructor(
    private readonly entities: PublicEntities,
    private readonly awards: StrictEntityAwards,
    private readonly proposals: BudgetProposals,
    private readonly links: SiteLinks,
    private readonly actions: GatewayActions,
    private readonly governance: GovernanceService,
    @InjectDataSource() private readonly db: DataSource,
    config: ConfigService,
    groups: FundingGroupsService,
    upstream: SyncedProposalsReader,
  ) {
    this.proposalRows = new EntityProposalsReader(config, groups, upstream);
  }

  @PublicRoute(listEntities)
  async list(
    @Input() input: RouteInput<typeof listEntities>,
  ): Promise<RouteAnswer<typeof listEntities>> {
    const { rows, total, updated } = await this.entities.list(input);
    return {
      data: rows,
      page: pageInfo(total, input),
      freshness: sourceFreshness(updated),
    };
  }

  @PublicRoute(getEntity)
  async read(
    @Input() { slug }: RouteInput<typeof getEntity>,
  ): Promise<RouteAnswer<typeof getEntity>> {
    const entity = await this.entities.bySlug(slug);
    if (!entity) throw new NotFoundException('No such entity');
    if (entity.slug !== slug)
      throw new RecordReplaced(`/v1/entities/${entity.slug}`);

    const { groups, recordedOn, ...identity } =
      await this.entities.record(entity);
    const money = groups.length
      ? { awards: null, totals: null, proposals: null }
      : await this.money(entity.id, slug, identity.name);
    const onChain = money.totals?.some(
      ({ program }) => program === 'cardano-treasury',
    );
    return {
      data: {
        ...identity,
        fundingGroups: groups,
        ...money,
        notIncluded: hasCatalystProposals(slug) ? [this.catalyst(slug)] : [],
      },
      freshness: onChain
        ? await gatewayFreshness(this.actions, this.governance)
        : sourceFreshness(
            [
              recordedOn,
              ...(money.totals ?? []).map(({ readAt }) => readAt),
            ].sort()[0],
          ),
    };
  }

  private async money(
    id: string,
    slug: string,
    name: string,
  ): Promise<Pick<Entity, 'awards' | 'totals' | 'proposals'>> {
    const [funded, rows] = await Promise.all([
      this.awards.read(slug),
      this.proposalRows.ties(this.db, id, MOST_PROPOSALS).then((ties) => {
        // A list is never cut short.
        if (Number(ties.total) > ties.data.length)
          throw unavailable('Proposals');
        return this.proposalRows.rows(ties);
      }),
    ]);
    // Merged, or made a funding group, since its identity was read.
    if (!('kind' in funded) || funded.kind !== 'awards')
      throw unavailable('Awards');
    const readAt = new Map(
      funded.sources.map((program) => [program.source, totalsOf(program)]),
    );
    return {
      awards: funded.awards.map((award) =>
        this.award(award, readAt.get(award.source).readAt),
      ),
      totals: [...readAt.values()],
      proposals: await this.proposals.ofEntity(
        rows,
        this.entities.link(slug, name),
      ),
    };
  }

  private award(
    award: EntityAward,
    readAt: string,
  ): NonNullable<Entity['awards']>[number] {
    const { record, round, amount } = award;
    const actionId =
      record.kind === 'governance-action' ? canonicalActionId(record.id) : null;
    return {
      program: award.source,
      id: award.id,
      title: award.title,
      status: award.status,
      date: award.date,
      meaning: amount.meaning,
      amount:
        amount.availability === 'published'
          ? {
              amount: amount.value,
              unit: amount.currency,
              source: actionId
                ? {
                    name: 'Cardano blockchain',
                    url: this.links.governanceAction(actionId),
                    readAt,
                  }
                : {
                    name: round.label,
                    url: this.links.proposal(record.id),
                    readAt,
                  },
            }
          : null,
      shared: Boolean(award.shared),
      round: round?.page
        ? {
            label: round.label,
            group: round.page.group,
            cycle: round.page.cycle,
          }
        : null,
      governanceActionId: actionId,
      budgetProposalId: actionId ? null : record.id,
    };
  }

  private catalyst(slug: string): Entity['notIncluded'][number] {
    const [group] = catalystGroupsFor(slug);
    return {
      program: 'project-catalyst',
      url: group
        ? `${CATALYST_EXPLORER_WEB}/en/groups/${encodeURIComponent(group.slug)}/proposals`
        : CATALYST_EXPLORER_WEB,
    };
  }
}

function totalsOf(summary: AwardSourceSummary): Program {
  if (summary.availability !== 'read') throw unavailable('Awards');
  return {
    program: summary.source,
    readAt: dayOf(summary.readAt),
    awards: summary.awards,
    totals: summary.totals.map(({ meaning, currency, value }) => ({
      meaning,
      amount: value,
      unit: currency,
    })),
    notPublished: summary.notPublished,
    shared: summary.shared,
  };
}
