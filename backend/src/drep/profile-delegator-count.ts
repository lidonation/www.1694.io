import { z } from 'zod';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import { snapshotDrepAlias } from '../governance/delegator-stake.sql';

const directoryRow = z.tuple([
  z.object({
    drep_id: z.string(),
    delegating_addresses: z.number().int().nonnegative(),
  }),
]);

/** Read the same captured count as the directory, without walking either list. */
export async function readProfileDelegatorCount(
  chain: Pick<BlockfrostService, 'readGatewayGovernance'>,
  drepId: string,
): Promise<number | null> {
  const canonicalId = snapshotDrepAlias(drepId);
  try {
    const answer = await chain.readGatewayGovernance<unknown>(
      'drep-directory',
      { drep: canonicalId },
      AbortSignal.timeout(1_500),
    );
    const result = directoryRow.safeParse(answer.data);
    if (!result.success || result.data[0].drep_id !== canonicalId) return null;
    return result.data[0].delegating_addresses;
  } catch {
    // A missing capture or unavailable count must not hide the rest of the profile.
    return null;
  }
}
