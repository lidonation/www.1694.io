import { z } from 'zod';

const amount = z.number().nonnegative();
const count = z.number().int().nonnegative();
const epoch = count.nullable();

export const metricsResponse = z.object({
  totalRegisteredDReps: count,
  totalActiveDReps: count,
  totalLiveStake: amount.nullable(),
  totalLiveStakeAsOf: z.iso.datetime({ offset: true }).optional(),
  totalLiveStakeAlwaysAbstainSnapshot: z
    .object({ lovelace: z.string().regex(/^\d+$/), epoch: count })
    .nullable()
    .optional(),
  totalVotingPower: amount,
  totalRegisteredStakeAddresses: count,
  totalProposals: count.optional(),
  liveProposals: count.nullable().optional(),
  votingPower: z
    .object({
      delegatedToDReps: amount,
      alwaysAbstain: amount,
      alwaysNoConfidence: amount,
      total: amount,
    })
    .optional(),
  treasury: z
    .object({
      withdrawn: amount.nullable(),
      balance: amount.nullable(),
      epoch,
    })
    .optional(),
  epoch: epoch.optional(),
  chainEpoch: epoch.optional(),
  updatedAt: z.string().nullable().optional(),
  gatewayStale: z.boolean().optional(),
  votingPowerConcentration: z
    .object({
      top10: amount,
      top25: amount,
      top50: amount,
      top100: amount,
    })
    .optional(),
  drepTurnout: z
    .object({
      percentage: amount.nullable(),
      actionCount: count,
      windowEpochs: z.literal(6),
      denominator: z.enum([
        'epoch_snapshot',
        'current',
        'mixed',
        'unavailable',
      ]),
      voteCount: count,
      storedPowerVoteCount: count,
      missingPowerVoteCount: count,
    })
    .optional(),
});
