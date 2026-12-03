import { z } from 'zod';
import research from '../funding-groups/data/research-2026-11-19.json';

const HISTORICAL_GROUP = 'intersect';
const HISTORICAL_CYCLE = '2025-cardano-budget';
const RESEARCH_CYCLE = 'intersect-2025';

const sourceCycle = z
  .object({
    proposals: z.array(z.object({ id: z.string() })),
    dates: z.object({
      drep_poll_close: z.object({ value: z.iso.datetime() }),
    }),
    offchain: z.object({
      proposals_submitted: z.object({
        value: z.number().int().nonnegative(),
      }),
      met_poll_threshold: z.object({ value: z.number().int().nonnegative() }),
      poll_participating_stake: z.object({ value: z.string() }),
    }),
  })
  .parse(
    research.groups
      .find((group) => group.slug === HISTORICAL_GROUP)
      ?.cycles.find((cycle) => cycle.id === RESEARCH_CYCLE),
  );
const researchedActions = new Set(
  sourceCycle.proposals.map((proposal) => proposal.id),
);

// This is provenance for imported successful proposals, not a reconstruction of
// per-proposal shares or a live GovTool snapshot.
export function historicalPollSummary(
  group: string,
  cycle: string,
  action?: string,
) {
  if (
    group !== HISTORICAL_GROUP ||
    cycle !== HISTORICAL_CYCLE ||
    !action ||
    !researchedActions.has(action)
  )
    return null;
  const source = research.meta.sources.ix_info_2025;
  return {
    passed: true,
    submitted: sourceCycle.offchain.proposals_submitted.value,
    passedCount: sourceCycle.offchain.met_poll_threshold.value,
    closedAt: sourceCycle.dates.drep_poll_close.value,
    respondingStake: sourceCycle.offchain.poll_participating_stake.value,
    sourceName: source.label,
    sourceUrl: source.url,
    readAt: source.read,
  };
}
