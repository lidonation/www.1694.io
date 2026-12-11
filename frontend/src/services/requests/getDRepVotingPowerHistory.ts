import { z } from 'zod';
import axiosInstance from '../axiosInstance';

export type DRepVotingPowerPeriod = { from: number; to: number };

const response = z.object({
  source: z.literal('dbsync'),
  unit: z.literal('lovelace'),
  from: z.number().int().nonnegative(),
  to: z.number().int().nonnegative(),
  epochs: z
    .array(
      z.object({
        epoch: z.number().int().nonnegative(),
        voting_power_lovelace: z.string().regex(/^(?:0|[1-9][0-9]{0,16})$/),
      }),
    )
    .max(30),
});

export async function getDRepVotingPowerHistory(
  credential: string,
  period: DRepVotingPowerPeriod,
  signal?: AbortSignal,
) {
  const { data } = await axiosInstance.get<unknown>(
    `analytics/dreps/${encodeURIComponent(credential)}/voting-power`,
    { params: period, signal, timeout: 4500 },
  );
  const history = response.parse(data);
  if (
    history.from !== period.from ||
    history.to !== period.to ||
    history.epochs.some(
      ({ epoch }, i, points) =>
        epoch < period.from ||
        epoch > period.to ||
        (i > 0 && epoch <= points[i - 1].epoch),
    )
  )
    throw new Error('Unexpected DRep voting power period');
  return history;
}
