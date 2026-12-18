import { isAxiosError } from 'axios';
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
  retired: z.object({ count }).optional(),
  inactive: z.object({
    count,
    delegatedLovelace: amount,
    delegatingAddresses: count,
  }),
});
export type DRepPopulationSnapshot = z.infer<typeof comparison>;
const indexed = z.object({
  epoch: count,
  activeInDistribution: count,
  registeredAtEpochStart: count,
});

export async function getDRepPopulation(signal: AbortSignal) {
  const path = 'analytics/dreps/population';
  try {
    const { data } = await axiosInstance.get(path, {
      params: { population: 'compare' },
      signal,
    });
    return { kind: 'complete' as const, data: comparison.parse(data) };
  } catch (error) {
    if (!isAxiosError(error) || error.response?.status !== 503) throw error;
    const { data } = await axiosInstance.get(`${path}/indexed`, { signal });
    return { kind: 'partial' as const, data: indexed.parse(data) };
  }
}
