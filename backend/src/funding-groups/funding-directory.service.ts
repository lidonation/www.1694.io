import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { CycleSummaryService } from './cycle-summary.service';
import type { FundingGroup } from './funding-groups.schema';
import type {
  DirectoryCycle,
  DirectoryCycleFigures,
  DirectoryFundingSummary,
  FundingDirectoryQuery,
  FundingDirectoryResponse,
} from './funding-directory.contract';

type DirectoryRow = {
  slug: string;
  position: number;
  record: Omit<FundingGroup, 'slug' | 'position'>;
  cycles: DirectoryCycle[];
};
const roleLabel = (roles: FundingGroup['fundingRoles']) => {
  const recipient = roles.recipient.status === 'confirmed';
  const administrator = roles.administrator.status === 'confirmed';
  if (recipient && administrator) return 'Recipient and administrator';
  if (recipient) return 'Recipient';
  if (administrator) return 'Administrator';
  return roles.recipient.status === 'none' &&
    roles.administrator.status === 'none'
    ? 'No funding role'
    : 'Role unverified';
};

@Injectable()
export class FundingDirectoryService {
  private readonly logger = new Logger(FundingDirectoryService.name);
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly summaries: CycleSummaryService,
  ) {}

  async read(query: FundingDirectoryQuery): Promise<FundingDirectoryResponse> {
    // Counts and filtered identities originate from one catalogue read. Search
    // is literal, so SQL wildcard characters cannot broaden a name or alias.
    const rows: DirectoryRow[] = await this.db.query(`
      SELECT g.*, COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'slug',c.slug,'label',c.record->>'label','state',c.record->>'state',
        'position',c.position,'startDate',c.start_date::text,'endDate',c.end_date::text,
        'hasRecords',(COALESCE(jsonb_array_length(c.record->'proposalList'->'rows'),0)>0 OR EXISTS(
          SELECT 1 FROM funding_cycle_actions a WHERE a.group_slug=c.group_slug AND a.cycle_slug=c.slug))) ORDER BY c.position)
        FROM funding_cycles c WHERE c.group_slug=g.slug),'[]'::jsonb) AS cycles
      FROM funding_groups g
    `);
    const term = query.q?.trim().toLowerCase() ?? '';
    const filtered = rows
      .filter(({ record }) => {
        const roles = record.fundingRoles;
        return (
          (!term ||
            [record.name, ...record.aliases].some((name) =>
              name.toLowerCase().includes(term),
            )) &&
          (!query.kind || record.kind.toLowerCase() === query.kind) &&
          (!query.role ||
            (query.role === 'both'
              ? roles.recipient.status === 'confirmed' &&
                roles.administrator.status === 'confirmed'
              : roles[query.role].status === 'confirmed'))
        );
      })
      .toSorted(
        (a, b) =>
          a.record.name.localeCompare(b.record.name, 'en') ||
          a.slug.localeCompare(b.slug, 'en'),
      );
    const today = new Date().toISOString().slice(0, 10);
    const entries: FundingDirectoryResponse['entries'] = [];
    // Bound provider concurrency; only matching administrators read figures.
    for (const { slug, position, record, cycles } of filtered) {
      const group = { slug, position, ...record };
      entries.push({
        ...group,
        cycles,
        defaultCycle:
          cycles.findLast((cycle) => cycle.hasRecords)?.slug ?? null,
        fundingRole: {
          label: roleLabel(group.fundingRoles),
          facts: group.fundingRoles,
        },
        fundingSummary: await this.fundingSummary(group, cycles, today),
      });
    }
    return { total: rows.length, count: entries.length, entries };
  }

  private async fundingSummary(
    group: FundingGroup,
    cycles: DirectoryCycle[],
    today: string,
  ): Promise<DirectoryFundingSummary> {
    if (group.fundingModel === 'not-applicable')
      return {
        state: 'not-applicable',
        model: 'not-applicable',
        label: 'Not applicable',
        reason: group.fundingModelReason,
      };
    const unavailable = (
      reason: string,
      historical: DirectoryCycleFigures | null = null,
    ): Extract<DirectoryFundingSummary, { state: 'unavailable' }> => ({
      state: 'unavailable',
      model: group.fundingModel,
      label: 'Current cycle unavailable',
      reason,
      historical,
    });
    if (group.fundingRoles.administrator.status !== 'confirmed')
      return unavailable(
        group.fundingRoles.administrator.status === 'unresolved'
          ? 'Funding administrator role unverified.'
          : 'No funding administration for other recipients.',
      );
    const current = cycles.findLast(
      (cycle) => cycle.startDate <= today && today <= cycle.endDate,
    );
    const historical = cycles
      .filter((cycle) => cycle.endDate < today)
      .toSorted(
        (a, b) => b.endDate.localeCompare(a.endDate) || b.position - a.position,
      )[0];
    try {
      if (current)
        return {
          state: 'available',
          model: group.fundingModel,
          current: await this.figures(group.slug, current, 'Current'),
        };
      return unavailable(
        cycles.length
          ? 'No confirmed cycle covers the current date.'
          : 'Dates not confirmed.',
        historical
          ? await this.figures(group.slug, historical, 'Historical')
          : null,
      );
    } catch {
      this.logger.warn(
        `Directory cycle summary could not be read for ${group.slug}.`,
      );
      return {
        ...unavailable('Cycle figures could not be read.'),
        retryable: true,
      };
    }
  }

  private async figures(
    group: string,
    cycle: DirectoryCycle,
    scope: DirectoryCycleFigures['scope'],
  ): Promise<DirectoryCycleFigures> {
    const { kind, cards, bySource } = await this.summaries.read(
      group,
      cycle.slug,
    );
    return { scope, cycle, kind, cards, bySource };
  }
}
