import { z } from 'zod';
import type { CycleSummary } from './cycleSummary.types';

export const amount = z.string().regex(/^\d+$/);
export const count = z
  .number()
  .int()
  .nonnegative()
  .max(Number.MAX_SAFE_INTEGER);
const source = z.object({
  name: z.string().min(1),
  url: z.string(),
  readAt: z.union([z.iso.date(), z.iso.datetime({ offset: true })]),
});
const missing = z.object({
  state: z.enum(['not published', 'not imported', 'failed']),
  source: source.nullable(),
  reason: z.string(),
});
export const available = <T extends z.ZodType>(value: T) =>
  z.object({ state: z.enum(['measured', 'reported']), source, value });
export const figure = <T extends z.ZodType>(value: T) =>
  z.union([available(value), missing]);
const money = figure(amount);
const number = figure(count);
export const returns = z.object({
  amount,
  scanned: z.string(),
  transactions: z.array(
    z.object({ txId: z.string(), date: z.string(), amount }),
  ),
});
const returned = figure(returns);
const body = z.enum(['drep', 'spo', 'committee']);
const percentage = z.number().min(0).max(100).nullable();
const tally = z.object({
  votingBodies: z.array(body),
  securityRelevant: z.boolean().nullable(),
  bootstrapPhase: z.boolean().nullable(),
  tallyState: z.enum(['open', 'final', 'unknown']),
  evaluationEpoch: count.nullable(),
  tallies: z.array(
    z.object({
      body,
      yes: count,
      no: count,
      abstain: count,
      yesStakeLovelace: amount.nullable(),
      noStakeLovelace: amount.nullable(),
      abstainStakeLovelace: amount.nullable(),
      yesPercentage: percentage,
      noPercentage: percentage,
      threshold: percentage,
      membersSeated: count.nullable(),
      seatedYes: count.nullable(),
      seatedNo: count.nullable(),
      seatedAbstain: count.nullable(),
      availability: z.array(z.string()),
    }),
  ),
});
export const comparison = z.object({
  metric: z.string(),
  primary: figure(z.union([amount, count])),
  reports: z.array(
    z.object({
      figure: available(
        z.union([z.number().nonnegative().finite(), z.string()]),
      ),
      difference: z.union([amount, z.number().nonnegative(), z.null()]),
    }),
  ),
  reportState: z.enum([
    'reported',
    'no figure from the group',
    'group does not report',
  ]),
});
const base = z.object({
  group: z.string().min(1),
  cycle: z.string().min(1),
  bySource: z.array(comparison),
});
const response = z.discriminatedUnion('kind', [
  base.extend({
    kind: z.literal('open-per-proposal'),
    cards: z.object({
      submissions: z.object({ count: number, requested: money }),
      currentStep: figure(
        z.object({ key: z.string(), endsAt: z.iso.datetime({ offset: true }) }),
      ),
      poll: figure(
        z.object({
          aboveThreshold: count,
          threshold: z.number().min(0).max(100),
          comparison: z.enum(['gt', 'gte']),
        }),
      ),
      requestLimit: z.object({ requested: money, limit: money }),
    }),
  }),
  base.extend({
    kind: z.literal('closed-per-proposal'),
    cards: z.object({
      reachedChain: z.object({ linked: number, submitted: number }),
      governanceOutcome: figure(
        z.object({ enacted: count, notRatified: count, inVoting: count }),
      ),
      awardedAndDistributed: z.object({
        awarded: money,
        paid: money,
        distribution: figure(
          z.object({
            paid: amount,
            scheduled: amount,
            paused: amount,
            cancelled: amount,
            unmatched: amount,
          }),
        ),
      }),
      returnedToTreasury: returned,
    }),
  }),
  base.extend({
    kind: z.literal('lump-sum'),
    cards: z.object({
      lumpSum: z.object({
        received: money,
        action: figure(
          z.object({
            id: z.string(),
            enactedOn: z
              .string()
              .refine((value) => Number.isFinite(Date.parse(value))),
          }),
        ),
        vote: figure(tally),
      }),
      awards: z.object({ made: number, applications: number }),
      distribution: z.object({
        distributed: money,
        received: money,
        releasedToProgramme: money,
      }),
      returnedToTreasury: returned,
    }),
  }),
]);

export const summaryPath = (group: string, cycle: string) =>
  `funding-groups/${encodeURIComponent(group)}/cycles/${encodeURIComponent(cycle)}/summary`;

// Validate the card boundary; chart series are deliberately not consumed here.
export function parseCycleSummary(value: unknown): CycleSummary {
  return { ...response.parse(value), series: {} } as CycleSummary;
}
