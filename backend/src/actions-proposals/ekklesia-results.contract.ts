import { z } from 'zod';

export const voteLabel = z.enum(['Yes', 'No', 'Abstain']);
const power = z
  .union([z.int().nonnegative(), z.string().regex(/^\d+$/)])
  .transform((value) => BigInt(value).toString());
const option = z.object({
  label: voteLabel,
  count: z.int().nonnegative(),
  votingPower: power,
});
export const storedOptions = z.object({
  source: z.enum(['live', 'final', 'certified']).optional(),
  results: z.array(option),
  resultsByGroup: z
    .record(
      z.string(),
      z.object({
        results: z.array(option),
        totalVotes: z.int().nonnegative().optional(),
      }),
    )
    .nullish(),
});
const participation = z.object({
  totalVotingPower: z.record(z.string(), power),
  voterCount: z.record(z.string(), z.int().nonnegative()),
});
export const storedParticipation = z.object({
  ballotParticipation: participation.nullish(),
  proposalParticipation: participation.nullish(),
  participatingAbstainers: participation.nullish(),
});
export const pollThreshold = z
  .object({
    percent: z.number().min(0).max(100),
    comparison: z.enum(['gt', 'gte']),
  })
  .nullable();
export type PollThreshold = z.infer<typeof pollThreshold>;

export function thresholdMet(
  yes: bigint,
  no: bigint,
  threshold: PollThreshold,
) {
  const expressed = yes + no;
  if (!threshold || expressed === 0n) return null;
  const [decimal, exponent = '0'] = threshold.percent.toString().split('e');
  const [whole, fraction = ''] = decimal.split('.');
  const places = fraction.length - Number(exponent);
  const left = 100n * yes * 10n ** BigInt(Math.max(0, places));
  const right =
    expressed * BigInt(whole + fraction) * 10n ** BigInt(Math.max(0, -places));
  return threshold.comparison === 'gt' ? left > right : left >= right;
}
