import { z } from 'zod';
import type { GovernanceReader } from '../../../action-surveys/shared/gateway-governance';

export const ACTIONS_ON_RECORD_FROM = 507;
/** About a year of five-day epochs. */
export const DEFAULT_PERIOD_EPOCHS = 73;
export const TREASURY_CURRENT_TTL = 60;
const lovelace = z.string().regex(/^\d+$/);
const rowSchema = z.object({
  epoch: z.number().int().nonnegative(),
  treasury: lovelace,
  reserves: lovelace,
  fees: lovelace,
  deposits_stake: lovelace,
  deposits_drep: lovelace,
  deposits_proposal: lovelace,
});
/** The ledger's pots at the start of one epoch, as exact lovelace strings. */
export type GatewayPot = {
  epoch: number;
  treasury: string;
  reserves: string;
  fees: string;
  depositsStake: string;
  depositsDrep: string;
  depositsProposal: string;
  updatedAt: string;
  tipEpoch: number;
};

export const treasuryPotKey = (epoch: number) =>
  `analytics:treasury-pots:v1:${epoch}`;

/** Leaves room for near-tip rollbacks before a snapshot is kept for good. */
export const treasuryPotTtl = (pot: GatewayPot) =>
  pot.epoch <= pot.tipEpoch - 2 ? undefined : TREASURY_CURRENT_TTL;

/** The pots of each epoch from `from` to `to`, oldest first. The gateway gives at most 100. */
export async function fetchTreasuryPots(
  chain: GovernanceReader,
  from: number,
  to: number,
): Promise<GatewayPot[]> {
  const envelope = await chain.readGatewayGovernance<unknown>('treasury', {
    from,
    to,
  });
  const rows = z.array(rowSchema).parse(envelope.data);
  if (
    rows.length !== to - from + 1 ||
    rows.some(({ epoch }, i) => epoch !== from + i) ||
    to > envelope.epoch ||
    !Number.isFinite(Date.parse(envelope.updated_at))
  ) {
    throw new Error('Treasury snapshot unavailable for requested epoch');
  }
  return rows.map((row) => ({
    epoch: row.epoch,
    treasury: row.treasury,
    reserves: row.reserves,
    fees: row.fees,
    depositsStake: row.deposits_stake,
    depositsDrep: row.deposits_drep,
    depositsProposal: row.deposits_proposal,
    updatedAt: envelope.updated_at,
    tipEpoch: envelope.epoch,
  }));
}

export async function fetchTreasuryPot(
  chain: GovernanceReader,
  epoch: number,
): Promise<GatewayPot> {
  const [pot] = await fetchTreasuryPots(chain, epoch, epoch);
  return pot;
}
