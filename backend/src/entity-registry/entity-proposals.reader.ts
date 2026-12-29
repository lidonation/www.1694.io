import { ServiceUnavailableException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { EntityManager } from 'typeorm';
import { z } from 'zod';
import {
  proposalListSchema,
  type ProposalListRow,
} from '../actions-proposals/proposal-list.contract';
import type { SyncedProposalsReader } from '../actions-proposals/synced-proposals.reader';
import type { FundingGroupsService } from '../funding-groups/funding-groups.service';
import { entityNetwork } from './entity-network';
import type {
  EntityPageQuery,
  EntityProposal,
} from './entity-profile.contract';
import { ENTITY_PROPOSALS_SQL } from './entity-profile.sql';

export type ProposalTies = {
  total: string;
  data: Array<{ source: string; id: string; matches: unknown[] }>;
};
const proposalMatch = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  group: z.object({ slug: z.string(), name: z.string() }),
  cycle: z.object({ slug: z.string(), label: z.string() }),
  steps: z
    .array(
      z.object({ key: z.string(), label: z.string(), position: z.number() }),
    )
    .min(1),
  reachedSteps: z.array(z.string()).min(1),
  readAt: z.iso.date(),
  // Stored lists are validated on import and synced rows on projection.
  row: z.custom<ProposalListRow>(
    (row) => typeof row === 'object' && row !== null,
  ),
});
/** A proposal tied to an entity, with the row of the round that lists it. */
export type EntityProposalRow = Omit<EntityProposal, 'funding'> & {
  row: ProposalListRow;
};

/** The off-chain proposals tied to an entity, stored in a round or synced from a budget process. */
export class EntityProposalsReader {
  constructor(
    private readonly config: ConfigService,
    private readonly fundingGroups?: FundingGroupsService,
    private readonly upstream?: SyncedProposalsReader,
  ) {}

  async ties(
    m: Pick<EntityManager, 'query'>,
    entityId: string,
    q: EntityPageQuery,
  ): Promise<ProposalTies> {
    const [ties] = await m.query<ProposalTies[]>(ENTITY_PROPOSALS_SQL, [
      entityId,
      entityNetwork(this.config),
      q.pageSize,
      (q.page - 1) * q.pageSize,
    ]);
    return ties;
  }

  /**
   * Call it after the transaction: upstream reads take their own connection, and a
   * transaction that waits for a second one can lock up the whole pool.
   */
  async rows(ties: ProposalTies): Promise<EntityProposalRow[]> {
    // One read per cycle for the page, however many of its ties resolve upstream.
    const cycles = new Map<
      string,
      ReturnType<EntityProposalsReader['syncedCycle']>
    >();
    const resolved = await Promise.all(
      ties.data.map(async (row) =>
        row.matches.length
          ? row.matches
          : [await this.syncedMatch(row.source, row.id, cycles)].filter(
              Boolean,
            ),
      ),
    );
    return resolved.map((matches): EntityProposalRow => {
      if (matches.length !== 1)
        throw new ServiceUnavailableException(
          'An entity proposal tie is missing or ambiguous.',
        );
      const parsed = proposalMatch.safeParse(matches[0]);
      if (!parsed.success)
        throw new ServiceUnavailableException(
          'An entity proposal snapshot is invalid.',
        );
      const p = parsed.data;
      if (p.reachedSteps.some((key) => !p.steps.some((s) => s.key === key)))
        throw new ServiceUnavailableException(
          'An entity proposal step is unknown.',
        );
      const status = p.steps
        .filter((s) => p.reachedSteps.includes(s.key))
        .sort((a, b) => b.position - a.position)[0];
      return {
        id: p.id,
        title: p.title,
        group: p.group,
        cycle: p.cycle,
        status: { key: status.key, label: status.label },
        row: p.row,
      };
    });
  }

  /** A budget proposal that was submitted but never stored in its cycle, as the proposal page projects it. */
  private async syncedMatch(
    group: string,
    id: string,
    cycles: Map<string, ReturnType<EntityProposalsReader['syncedCycle']>>,
  ) {
    if (!this.fundingGroups || !this.upstream) return null;
    const memberships = await this.upstream.memberships(id);
    if (memberships.length !== 1 || memberships[0].group_slug !== group)
      return null;
    const key = `${group}/${memberships[0].slug}`;
    if (!cycles.has(key))
      cycles.set(key, this.syncedCycle(group, memberships[0].slug));
    const { funding, cycle, rows, source } = await cycles.get(key);
    const found = rows.filter(
      (r) =>
        r.id === id ||
        r.upstream?.moduleId === id ||
        r.upstream?.ekklesiaId === id,
    );
    if (found.length !== 1) return null;
    const readAt = source?.last_success_at ?? source?.frozen_at;
    return {
      id: found[0].id,
      title: found[0].title,
      group: { slug: funding.slug, name: funding.name },
      cycle: { slug: cycle.slug, label: cycle.label },
      steps: cycle.steps,
      reachedSteps: found[0].reachedSteps,
      readAt: readAt?.toISOString().slice(0, 10),
      row: found[0],
    };
  }

  private async syncedCycle(group: string, slug: string) {
    const { group: funding, cycle } = await this.fundingGroups.findCycle(
      group,
      slug,
    );
    const stored = cycle.proposalList
      ? proposalListSchema.safeParse(cycle.proposalList)
      : null;
    if (stored && !stored.success)
      throw new ServiceUnavailableException(
        'The cycle proposal snapshot is invalid.',
      );
    const { rows, source } = await this.upstream.read(
      group,
      cycle,
      stored?.data.rows ?? [],
    );
    return { funding, cycle, rows, source };
  }
}
