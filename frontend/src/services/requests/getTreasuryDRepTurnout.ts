import { z } from 'zod';
import axiosInstance from '../axiosInstance';

const amount = z.string().regex(/^(?:0|[1-9][0-9]{0,16})$/);
const response = z.object({
  source: z.literal('dbsync'),
  unit: z.literal('lovelace'),
  actionId: z.string(),
  observation_epoch: z.number().int().nonnegative(),
  eligible_credentialed_lovelace: amount.refine((value) => value !== '0'),
  participating_lovelace: amount,
  yes_lovelace: amount,
  no_lovelace: amount,
  explicit_abstain_lovelace: amount,
  non_voting_lovelace: amount,
  always_abstain_lovelace: amount.nullable(),
  always_no_confidence_lovelace: amount.nullable(),
});

export async function getTreasuryDRepTurnout(
  action: string,
  signal?: AbortSignal,
) {
  const { data } = await axiosInstance.get<unknown>(
    'analytics/dreps/treasury-turnout',
    {
      params: { action },
      timeout: 4500,
      signal,
    },
  );
  const result = response.parse(data);
  if (result.actionId !== action) throw new Error('Unexpected Treasury action');
  return result;
}
