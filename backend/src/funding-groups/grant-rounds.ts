import { z } from 'zod';
import { milestoneProgress } from '../actions-proposals/grant-record.contract';
import type { ProposalListRow } from '../actions-proposals/proposal-list.contract';
import { cycleSchema } from './funding-groups.schema';

const text = z.string().trim().min(1);

export const grantRoundLinkSchema = z.object({
  proposalId: text,
  basis: z.enum(['committee', 'grantee']),
  rounds: z.array(text),
  grants: z.array(text),
  evidence: text,
  recordedOn: z.iso.date(),
});
export type GrantRoundLink = z.infer<typeof grantRoundLinkSchema>;

export const grantRoundSeedSchema = z.object({
  readAt: z.iso.date(),
  group: text,
  cycles: z.array(
    cycleSchema.refine(
      (c) =>
        c.round === 'grant' &&
        !c.upstream &&
        !c.actions.length &&
        !c.mandateActionId &&
        (c.proposalList?.rows ?? []).every((r) => r.kind === 'grant'),
      {
        message:
          'A grant round holds only grant rows and no chain or poll data',
      },
    ),
  ),
  links: z.array(grantRoundLinkSchema),
});
export type GrantRoundSeed = z.infer<typeof grantRoundSeedSchema>;

type CycleChoice = { slug: string; hasRecords: boolean; round?: string | null };

/** Latest cycle with records, preferring budget votes over grant rounds. */
export function defaultCycleOf(cycles: CycleChoice[]) {
  const latest = [...cycles].reverse().filter((c) => c.hasRecords);
  return (latest.find((c) => c.round !== 'grant') ?? latest[0])?.slug ?? null;
}

type Figure =
  | { availability: 'measured'; value: number }
  | { availability: 'not published' };

export type TrackRecord = {
  basis: GrantRoundLink['basis'];
  evidence: string;
  recordedOn: string;
  grants: number;
  awarded: Figure;
  unpublishedAmounts: number;
  milestones: { delivered: number; total: number };
  rounds: { group: string; cycle: string; label: string }[];
  items: {
    id: string;
    title: string;
    grantee: string;
    group: string;
    cycle: string;
    awarded: Figure;
    state: string;
    milestones: { delivered: number; total: number };
  }[];
};

type RoundRows = { slug: string; label: string; rows: ProposalListRow[] };

/** Summary of the grants a reviewed link names; amounts that aren't published are counted, never added as 0. */
export function trackRecord(
  group: string,
  link: GrantRoundLink,
  rounds: RoundRows[],
): TrackRecord {
  const items = rounds.flatMap((round) =>
    round.rows
      .filter(
        (r) =>
          r.grant &&
          (link.rounds.includes(round.slug) || link.grants.includes(r.id)),
      )
      .map((r) => ({ round, row: r, grant: r.grant })),
  );
  const published = items.filter(({ row }) => 'value' in row.awarded);
  const total = published.reduce(
    (sum, { row }) => sum + ('value' in row.awarded ? row.awarded.value : 0),
    0,
  );
  const progress = items.map(({ grant }) => milestoneProgress(grant));
  const used = [...new Set(items.map(({ round }) => round.slug))];
  return {
    basis: link.basis,
    evidence: link.evidence,
    recordedOn: link.recordedOn,
    grants: items.length,
    awarded: published.length
      ? { availability: 'measured', value: total }
      : { availability: 'not published' },
    unpublishedAmounts: items.length - published.length,
    milestones: {
      delivered: progress.reduce((s, p) => s + p.delivered, 0),
      total: progress.reduce((s, p) => s + p.total, 0),
    },
    rounds: used.map((slug) => ({
      group,
      cycle: slug,
      label: rounds.find((r) => r.slug === slug)?.label ?? slug,
    })),
    items: items.map(({ round, row, grant }) => ({
      id: row.id,
      title: row.title,
      grantee: grant.grantee,
      group,
      cycle: round.slug,
      awarded:
        'value' in row.awarded
          ? { availability: 'measured', value: row.awarded.value }
          : { availability: 'not published' },
      state: grant.status.state,
      milestones: milestoneProgress(grant),
    })),
  };
}
