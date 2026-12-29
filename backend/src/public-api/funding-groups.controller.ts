import { Controller, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import type {
  FundingCycle,
  FundingGroup,
} from 'src/funding-groups/funding-groups.schema';
import { canonicalActionId } from 'src/governance/action-id';
import {
  pageOf,
  type RouteAnswer,
  type RouteInput,
  sourceFreshness,
} from './contract';
import { SiteLinks } from './entity-readers';
import { getFundingGroup, listFundingGroups } from './funding-groups.routes';
import { Input, PublicRoute } from './public-route';

type StoredGroup = Omit<FundingGroup, 'position'> & {
  entity: string | null;
  cycles: (Omit<
    FundingCycle,
    'groupSlug' | 'position' | 'actions' | 'proposalList'
  > & { actions: string[]; proposals: number })[];
};

// The lists of proposals are large, so they stay in the database.
const GROUPS_SQL = `SELECT g.record || jsonb_build_object('slug',g.slug,
    'entity',(SELECT min(e.slug) FROM entity_groups l JOIN entities e ON e.id=l.entity_id WHERE l.group_slug=g.slug),
    'cycles',COALESCE((SELECT jsonb_agg((c.record - 'proposalList') || jsonb_build_object(
        'slug',c.slug,'startDate',c.start_date::text,'endDate',c.end_date::text,
        'proposals',COALESCE(jsonb_array_length(c.record->'proposalList'->'rows'),0),
        'actions',ARRAY(SELECT a.action_id FROM funding_cycle_actions a
          WHERE a.group_slug=c.group_slug AND a.cycle_slug=c.slug ORDER BY a.action_id)) ORDER BY c.position)
      FROM funding_cycles c WHERE c.group_slug=g.slug),'[]')) AS "group"
  FROM funding_groups g WHERE $1::text IS NULL OR g.slug=$1 ORDER BY g.position,g.slug`;

@Controller()
export class PublicFundingGroupsController {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly links: SiteLinks,
  ) {}

  @PublicRoute(listFundingGroups)
  async list(
    @Input() input: RouteInput<typeof listFundingGroups>,
  ): Promise<RouteAnswer<typeof listFundingGroups>> {
    const groups = await this.groups();
    const { rows, page } = pageOf(groups, input);
    return {
      data: rows.map((group) => ({
        ...this.summary(group),
        cycles: group.cycles.map((cycle) => this.cycle(group.slug, cycle)),
      })),
      page,
      freshness: sourceFreshness(lastRead(groups)),
    };
  }

  @PublicRoute(getFundingGroup)
  async read(
    @Input() { group: slug }: RouteInput<typeof getFundingGroup>,
  ): Promise<RouteAnswer<typeof getFundingGroup>> {
    const [group] = await this.groups(slug);
    if (!group) throw new NotFoundException('No such funding group');
    return {
      data: {
        ...this.summary(group),
        process: group.mechanism,
        cycles: group.cycles.map((cycle) => ({
          ...this.cycle(slug, cycle),
          dateMeaning: cycle.dateMeaning,
          steps: [...cycle.steps].sort((a, b) => a.position - b.position),
          pollThreshold: cycle.pollThreshold,
          governanceActionIds: cycle.actions.map(canonicalActionId),
          sources: cycle.sources.map(sourceOf),
        })),
        sources: group.sources.map(sourceOf),
      },
      freshness: sourceFreshness(lastRead([group])),
    };
  }

  private async groups(slug: string | null = null) {
    const rows = await this.db.query<{ group: StoredGroup }[]>(GROUPS_SQL, [
      slug,
    ]);
    return rows.map(({ group }) => group);
  }

  private summary(group: StoredGroup) {
    return {
      slug: group.slug,
      name: group.name,
      kind: group.kindLabel,
      fundingModel: group.fundingModel,
      description: group.description,
      website: group.officialUrl,
      entity: group.entity,
      url: this.links.group(group.slug),
    };
  }

  private cycle(group: string, cycle: StoredGroup['cycles'][number]) {
    return {
      slug: cycle.slug,
      label: cycle.label,
      round: cycle.round ?? 'vote',
      state: cycle.state,
      startDate: cycle.startDate,
      endDate: cycle.endDate,
      proposals: cycle.proposals,
      url: this.links.cycle(group, cycle.slug),
    };
  }
}

const sourceOf = ({ label, url, readAt }: StoredGroup['sources'][number]) => ({
  name: label,
  url,
  readAt,
});

const lastRead = (groups: StoredGroup[]) =>
  groups
    .flatMap((group) => [group, ...group.cycles])
    .flatMap(({ sources }) => sources.map(({ readAt }) => readAt))
    .sort()
    .at(-1) ?? null;
