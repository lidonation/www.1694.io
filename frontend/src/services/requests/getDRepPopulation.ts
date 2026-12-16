import { z } from 'zod';
import axiosInstance from '../axiosInstance';

const amount = z.string().regex(/^\d+$/);
const count = z.number().int().nonnegative();
const share = z.number().min(0).max(100);
const cohort = z.object({
  count,
  delegatedLovelace: amount,
  meanLovelace: amount.nullable(),
  medianLovelace: amount.nullable(),
  zeroStake: count,
  delegatingAddresses: count,
  everVoted: count,
  everVotedPercent: share.nullable(),
  concentration: z
    .object({ top10: share, top25: share, top50: share, top100: share })
    .nullable(),
});
export type Cohort = z.infer<typeof cohort>;
const comparison = z.object({
  population: z.literal('compare'),
  chainEpoch: count,
  votingPowerEpoch: count.nullable(),
  updatedAt: z.string().datetime(),
  populations: z.object({ active: cohort, registered: cohort }),
  inactive: z.object({
    count,
    delegatedLovelace: amount,
    delegatingAddresses: count,
  }),
});
export async function getDRepPopulation(signal: AbortSignal) {
  const { data } = await axiosInstance.get('analytics/dreps/population', {
    params: { population: 'compare' },
    signal,
  });
  return comparison.parse(data);
}
