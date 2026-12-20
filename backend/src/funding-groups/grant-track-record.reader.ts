import { Injectable, NotFoundException } from '@nestjs/common';
import { proposalListSchema } from '../actions-proposals/proposal-list.contract';
import seed from './data/intersect-grant-rounds-2026-12-20.json';
import { FundingGroupsService } from './funding-groups.service';
import {
  grantRoundSeedSchema,
  trackRecord,
  type GrantRoundLink,
  type TrackRecord,
} from './grant-rounds';

const parsed = grantRoundSeedSchema.parse(seed);

/** Grant history for proposals a reviewed seed link names, read from the stored rounds. */
@Injectable()
export class GrantTrackRecordReader {
  readonly group = parsed.group;
  private readonly links = new Map<string, GrantRoundLink>(
    parsed.links.map((l) => [l.proposalId, l]),
  );

  constructor(private readonly groups: FundingGroupsService) {}

  linked(ids: (string | null | undefined)[]) {
    for (const id of ids) {
      const link = id ? this.links.get(id) : undefined;
      if (link) return link;
    }
    return null;
  }

  async read(ids: (string | null | undefined)[]): Promise<TrackRecord | null> {
    const link = this.linked(ids);
    if (!link) return null;
    return trackRecord(parsed.group, link, await this.rounds());
  }

  /** Every stored round once, for callers summarising many rows. */
  async rounds() {
    const read = await Promise.all(
      parsed.cycles.map(async ({ slug }) => {
        try {
          const { cycle } = await this.groups.findCycle(parsed.group, slug);
          const list = proposalListSchema.safeParse(cycle.proposalList);
          return list.success
            ? { slug, label: cycle.label, rows: list.data.rows }
            : null;
        } catch (error) {
          if (error instanceof NotFoundException) return null;
          throw error;
        }
      }),
    );
    return read.filter((r) => r !== null);
  }
}
