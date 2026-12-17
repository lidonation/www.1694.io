import { z } from 'zod';
import type { BodyTally } from '../../types/governance-tally';

const count = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const stake = z.string().regex(/^\d+$/).nullable();
const percentage = z.number().min(0).max(100).nullable();
export const votingBody = z.enum(['drep', 'spo', 'committee']);

// One wire contract for every surface that renders GovernanceTallyRows.
export const governanceTally = z.object({
  votingBodies: z.array(votingBody),
  securityRelevant: z.boolean().nullable(),
  bootstrapPhase: z.boolean().nullable(),
  tallyState: z.enum(['open', 'final', 'unknown', 'unavailable']),
  evaluationEpoch: count.nullable(),
  // strict is off, so Zod infers .nullable() fields as optional; pin the
  // inferred row to the runtime type GovernanceTallyRows reads.
  tallies: z.array(
    z.object({
      body: votingBody,
      yes: count,
      no: count,
      abstain: count,
      yesStakeLovelace: stake,
      noStakeLovelace: stake,
      abstainStakeLovelace: stake,
      yesPercentage: percentage,
      noPercentage: percentage,
      // Newer fields: a payload cached before they existed reads as unknown.
      explicitNoPercentage: percentage.default(null),
      threshold: percentage,
      fallbackThreshold: percentage.unwrap().optional(),
      membersSeated: count.nullable(),
      seatedYes: count.nullable(),
      seatedNo: count.nullable(),
      seatedAbstain: count.nullable(),
      seatedNotVoted: count.nullable().default(null),
      availability: z.array(z.string()),
    }),
  ) as z.ZodType<BodyTally[]>,
});
