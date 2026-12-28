import type { BlockfrostService } from 'src/blockfrost/blockfrost.service';
import type { CommitteeEpochSnapshot } from '../common/committee-epoch.types';
import { committeeReadNetwork } from './committee-epoch';
import { loadGatewayCommittees } from './committee-gateway';
import { hardcodedCommitteeSnapshot } from './committee-roster';

/**
 * The committee at one evaluation epoch, or null when nothing can say who sat.
 * The tally and the votes list both read it here, so they see the same members.
 * The tally counts only members with a hot key; the list shows the others as
 * not voted.
 * Without the committee settings no gateway committee is read: Mainnet uses the
 * hardcoded roster and every other network has no committee.
 */
export async function committeeAtEpoch(
  chain: BlockfrostService,
  epoch: number,
  committeeVotes: Array<{ vote_epoch: number | null }>,
): Promise<CommitteeEpochSnapshot | null> {
  const network = committeeReadNetwork();
  if (network) {
    const committees = await loadGatewayCommittees(
      chain,
      network,
      [epoch],
      committeeVotes,
    );
    return committees.get(epoch) ?? null;
  }
  return process.env.CARDANO_NETWORK === 'mainnet'
    ? hardcodedCommitteeSnapshot('mainnet', epoch)
    : null;
}
