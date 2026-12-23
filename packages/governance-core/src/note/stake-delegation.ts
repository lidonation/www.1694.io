import { HttpException } from '@nestjs/common';
import { z } from 'zod';
import type { BlockfrostService } from '../../blockfrost/blockfrost.service';

const account = z.object({ drep_id: z.string().min(1).nullable() });

/** The DRep a reward account delegates to now, read live from the chain. */
export function stakeDelegation(
  chain: Pick<BlockfrostService, 'getStakeAddressInfo'>,
  stakeKey: string,
) {
  return async (): Promise<string | null> => {
    let info: unknown;
    try {
      info = await chain.getStakeAddressInfo(stakeKey);
    } catch (error) {
      // An unregistered reward account has no delegation; it is not an outage.
      if (error instanceof HttpException && error.getStatus() === 404)
        return null;
      throw error;
    }
    return account.parse(info).drep_id;
  };
}
