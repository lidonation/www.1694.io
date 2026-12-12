import {
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { bech32 } from 'bech32';
import { z } from 'zod';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import { MAX_ADA_SUPPLY_LOVELACE } from '../common/ada-supply';
import { snapshotDrepAlias } from '../governance/delegator-stake.sql';

const pageSize = 100;
const maxPages = 3;
const updates = z
  .array(
    z.object({
      action: z.enum(['registered', 'updated', 'deregistered']),
      deposit: z.unknown().optional(),
    }),
  )
  .max(pageSize);

export async function readDrepRetirement(
  chain: Pick<BlockfrostService, 'getDRepUpdates'>,
  voterId: string,
) {
  // Wallets derive the legacy CIP-105 ID; the gateway is queried with CIP-129.
  const id = snapshotDrepAlias(voterId);
  const decoded = bech32.decodeUnsafe(id);
  const bytes = decoded && bech32.fromWordsUnsafe(decoded.words);
  if (decoded?.prefix !== 'drep' || bytes?.length !== 29 || bytes[0] !== 0x22)
    throw new BadRequestException('Expected a key DRep credential');
  for (let page = 1; page <= maxPages; page++) {
    const result = updates.safeParse(
      await chain.getDRepUpdates(id, page, pageSize),
    );
    if (!result.success) break;
    const lifecycle = result.data.find(({ action }) => action !== 'updated');
    if (lifecycle?.action === 'deregistered') return { retired: true } as const;
    if (lifecycle) {
      const { deposit } = lifecycle;
      if (
        typeof deposit === 'string' &&
        /^\d{1,17}$/.test(deposit) &&
        BigInt(deposit) <= MAX_ADA_SUPPLY_LOVELACE
      )
        return { retired: false, deposit } as const;
      break;
    }
    if (result.data.length < pageSize) break;
  }
  throw new ServiceUnavailableException(
    'The registered DRep deposit could not be verified',
  );
}
