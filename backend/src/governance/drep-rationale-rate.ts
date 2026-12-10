import { z } from 'zod';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import type { DRepRationaleRate } from '../common/drep-scorecard.types';
import { gatewayDrepVotesQuery } from './gateway-drep-votes';

const count = z.number().int().nonnegative();
const rationaleRecord = z.object({
  epoch: count.min(1),
  rationale: z
    .object({ votes: count, with_rationale: count })
    .refine(({ votes, with_rationale }) => with_rationale <= votes),
});

export async function readDRepRationaleRate(
  chain: Pick<BlockfrostService, 'getGatewayDrepVotingData'>,
  voter: string,
): Promise<DRepRationaleRate> {
  const result = rationaleRecord.safeParse(
    await chain.getGatewayDrepVotingData(
      'drep-voting-record',
      gatewayDrepVotesQuery(1, 0, {}),
      voter,
    ),
  );
  if (!result.success) throw new Error('Invalid gateway rationale record');
  const { epoch, rationale } = result.data;
  return {
    snapshotEpoch: epoch - 1,
    verified: rationale.with_rationale,
    votes: rationale.votes,
  };
}
