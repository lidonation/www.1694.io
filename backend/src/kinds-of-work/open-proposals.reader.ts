import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { proposalListSchema } from '../actions-proposals/proposal-list.contract';
import { SyncedProposalsReader } from '../actions-proposals/synced-proposals.reader';
import { FundingGroupsService } from '../funding-groups/funding-groups.service';

export interface OpenProposal {
  id: string;
  title: string;
  summary: string | null;
}

/** Budget proposals that ask for treasury money in a cycle that is not closed, and have no governance action yet. */
@Injectable()
export class OpenProposalsReader {
  constructor(
    private readonly groups: FundingGroupsService,
    private readonly upstream: SyncedProposalsReader,
  ) {}

  async read(): Promise<OpenProposal[]> {
    const cycles = (await this.groups.findAll())
      .filter(({ mechanism }) => mechanism.kind === 'drep-poll')
      .flatMap((group) =>
        group.cycles
          // A grant is paid by its group, not by the treasury.
          .filter(
            ({ state, round }) =>
              (state === 'open' || state === 'ongoing') && round !== 'grant',
          )
          .map((cycle) => [group.slug, cycle.slug] as const),
      );
    const found = await Promise.all(
      cycles.map((cycle) => this.cycle(...cycle)),
    );
    return found.flat();
  }

  private async cycle(group: string, slug: string): Promise<OpenProposal[]> {
    const { cycle } = await this.groups.findCycle(group, slug);
    const list = proposalListSchema.nullish().safeParse(cycle.proposalList);
    if (!list.success)
      throw new ServiceUnavailableException(
        'The cycle proposal snapshot is invalid.',
      );
    const { rows, details } = await this.upstream.read(
      group,
      cycle,
      list.data?.rows ?? [],
    );
    return rows
      .filter(
        (row) =>
          row.kind === 'proposal' && !row.action && !row.upstream?.withdrawn,
      )
      .map(({ id, title }) => ({
        id,
        title,
        summary: details.get(id)?.summary ?? null,
      }));
  }
}
