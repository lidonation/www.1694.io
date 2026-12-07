import type { GatewayGovernanceEnvelope } from '../blockfrost/gateway-governance';
import type { BudgetCloseCapture } from '../actions-proposals/budget-snapshot.contract';
import { formatLovelaceAsAda } from '../governance/drep-stake.util';

export type GatewayGovernanceRead = <T>(
  route: string,
  query?: Record<string, string | number>,
) => Promise<GatewayGovernanceEnvelope<T>>;

/** The DRep powers a closing `drep-poll` cycle freezes, from one epoch's ledger distribution. */
export interface DrepPollPowers {
  epoch: number;
  source: 'gateway drep-distribution';
  powers: BudgetCloseCapture['powers'];
}

type DistributionRow = { drep_id: string; amount: string };

/**
 * Reads the newest completed epoch's DRep distribution, every page, from the
 * gateway. Any failed page fails the whole read, so a close never freezes a
 * partial set.
 */
export async function readDrepPollPowers(
  read: GatewayGovernanceRead,
): Promise<DrepPollPowers> {
  const tip = await read<unknown>('tip');
  const epoch = tip.epoch - 1;
  const route = `drep-distribution/${epoch}/dreps`;
  const powers: DrepPollPowers['powers'] = [];
  let after: string | null | undefined;
  do {
    const page = await read<DistributionRow[]>(route, {
      limit: 100,
      ...(after ? { after } : {}),
    });
    for (const { drep_id, amount } of page.data) {
      if (!drep_id.startsWith('drep1')) continue;
      if (!/^\d+$/.test(amount))
        throw new Error(`Invalid DRep distribution amount for ${drep_id}`);
      powers.push({
        drepId: drep_id,
        powerAda: formatLovelaceAsAda(BigInt(amount)),
      });
    }
    after = page.next_cursor;
  } while (after);
  powers.sort((a, b) => (a.drepId < b.drepId ? -1 : 1));
  return { epoch, source: 'gateway drep-distribution', powers };
}
