import {
  BadRequestException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { z } from 'zod';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import { GatewayGovernanceUnavailable } from '../blockfrost/gateway-governance';
import { gatewayFailureReason } from './gateway-failure';

export const DELEGATORS_PAGE_SIZE = 24;

const delegator = z.object({
  stake_address: z.string().min(1),
  amount: z.string().regex(/^\d+$/),
  tx_hash: z.string().regex(/^[0-9a-f]{64}$/),
  cert_index: z.number().int().nonnegative(),
  epoch: z.number().int().nonnegative(),
  slot: z.number().int().nonnegative(),
});
const page = z.object({
  stake_epoch: z.number().int().nonnegative(),
  items: z.array(z.unknown()),
});

export interface DRepDelegatorsPage {
  data: {
    stakeAddress: string;
    /** ADA held at `stakeEpoch`'s snapshot; a delegation newer than it shows 0. */
    votingPower: string;
    delegationEpoch: number;
    txHash: string;
  }[];
  stakeEpoch: number;
  nextCursor: string | null;
  updatedAt: string;
  epoch: number;
}

export interface DRepDelegatorsQuery {
  after?: string;
  order?: 'asc' | 'desc';
  limit?: number;
}

/** Exact lovelace to ADA, without floating point. */
function ada(lovelace: string): string {
  const padded = lovelace.padStart(7, '0');
  const whole = padded.slice(0, -6).replace(/^0+(?=\d)/, '');
  const fraction = padded.slice(-6).replace(/0+$/, '');
  return fraction ? `${whole}.${fraction}` : whole;
}

/** Current delegators of one DRep, straight from the gateway's indexed view. */
export async function readDRepDelegators(
  chain: Pick<BlockfrostService, 'readGatewayGovernance'>,
  drepId: string,
  { after, order = 'desc', limit = DELEGATORS_PAGE_SIZE }: DRepDelegatorsQuery,
): Promise<DRepDelegatorsPage> {
  let answer: Awaited<ReturnType<BlockfrostService['readGatewayGovernance']>>;
  try {
    answer = await chain.readGatewayGovernance<unknown>(
      `dreps/${drepId}/delegators`,
      { order, limit, ...(after ? { after } : {}) },
    );
  } catch (error) {
    if (error instanceof GatewayGovernanceUnavailable) {
      if (error.status === 404) throw new NotFoundException('DRep not found');
      if (error.status === 400 && !after)
        throw new BadRequestException('Invalid DRep ID');
      if (error.status === 400 || error.status === 409)
        throw new BadRequestException(
          'This delegator list position is no longer available; reload from the start.',
        );
    }
    throw new ServiceUnavailableException(
      `DRep delegators are unavailable (${gatewayFailureReason(error)}).`,
    );
  }
  const parsed = page.safeParse(answer.data);
  if (!parsed.success)
    throw new ServiceUnavailableException(
      'DRep delegators are unavailable (unexpected list shape).',
    );
  return {
    data: parsed.data.items.flatMap((raw) => {
      const row = delegator.safeParse(raw);
      return row.success
        ? [
            {
              stakeAddress: row.data.stake_address,
              votingPower: ada(row.data.amount),
              delegationEpoch: row.data.epoch,
              txHash: row.data.tx_hash,
            },
          ]
        : [];
    }),
    stakeEpoch: parsed.data.stake_epoch,
    nextCursor: answer.next_cursor ?? null,
    updatedAt: new Date(answer.updated_at).toISOString(),
    epoch: answer.epoch,
  };
}
