import { z } from 'zod';
import axiosInstance from '../axiosInstance';
import type { DRepVotingPowerPeriod } from './getDRepVotingPowerHistory';

const amount = z.string().regex(/^(?:0|[1-9][0-9]{0,16})$/);
const epoch = z.number().int().nonnegative();
const response = z.object({
  source: z.literal('dbsync'),
  unit: z.literal('lovelace'),
  from: epoch,
  to: epoch,
  epochs: z
    .array(
      z.object({
        epoch,
        credentialed_drep_count: z.number().int().nonnegative(),
        credentialed_voting_power_lovelace: amount,
        always_abstain_lovelace: amount.nullable(),
        always_no_confidence_lovelace: amount.nullable(),
      }),
    )
    .max(30),
});

export async function getNetworkDRepVotingPower(
  period: DRepVotingPowerPeriod,
  signal?: AbortSignal,
) {
  const { data } = await axiosInstance.get<unknown>(
    'analytics/dreps/voting-power-history',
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
    throw new Error('Unexpected network DRep voting-power period');
  return history;
}
