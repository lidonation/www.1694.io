import { Injectable, Logger } from '@nestjs/common';
import { FundingGroupsService } from './funding-groups.service';
import { CycleSummaryService } from './cycle-summary.service';
import type { FundingGroup } from './funding-groups.schema';
import type {
  DirectoryCycle,
  DirectoryCycleFigures,
  DirectoryFundingSummary,
  FundingDirectoryQuery,
  FundingDirectoryResponse,
} from './funding-directory.contract';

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
    private readonly groups: FundingGroupsService,
    private readonly summaries: CycleSummaryService,
  ) {}

  async read(query: FundingDirectoryQuery): Promise<FundingDirectoryResponse> {
    // One catalogue read supplies counts and menu defaults as well as identity.
    const rows = await this.groups.findAll();
    const term = query.q?.trim().toLowerCase() ?? '';
    const filtered = rows
      .filter((record) => {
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
          a.name.localeCompare(b.name, 'en') ||
          a.slug.localeCompare(b.slug, 'en'),
      );
    const today = new Date().toISOString().slice(0, 10);
    const entries: FundingDirectoryResponse['entries'] = [];
    // Bound provider concurrency; only matching administrators read figures.
    for (const group of filtered) {
      const cycles = group.cycles;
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
    if (
      entries.some(
        ({ fundingSummary }) =>
          fundingSummary.state === 'unavailable' && fundingSummary.retryable,
      )
    )
      this.logger.warn(
        'One or more directory cycle summaries could not be read.',
      );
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
