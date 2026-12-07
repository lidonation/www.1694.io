import {
  actionStatus,
  type ActionWithdrawal,
  type GatewayAction,
  type GatewayActions,
} from 'src/governance/gateway-actions';
import { anchorText } from './action-text';
import type { IndexedAction } from './governance-action-record.sql';
import {
  governanceActionTypes,
  type GovernanceActionType,
} from './governance-actions.schemas';

/** The ledger's action type name to the public slug. */
export const publicActionType = new Map(
  Object.entries(governanceActionTypes).map(([slug, stored]) => [
    stored as string,
    slug as GovernanceActionType,
  ]),
);

const INT4_MAX = 2147483647;

/** One action's record, read from the gateway; null when the ledger has no such action. */
export async function readActionRecord(
  gateway: GatewayActions,
  ref: string,
  chainEpoch: number | null,
): Promise<IndexedAction | null> {
  const action: GatewayAction | null = await gateway.find(ref);
  if (!action) return null;
  const epochs = [
    ...new Set(
      [
        action.expiration,
        action.ratified_epoch,
        action.enacted_epoch,
        action.expired_epoch,
        action.dropped_epoch,
        action.ratified_epoch !== null && action.ratified_epoch < INT4_MAX
          ? action.ratified_epoch + 1
          : null,
      ].filter((e): e is number => e !== null),
    ),
  ];
  const treasury = action.governance_type === 'treasury_withdrawals';
  const [snapshot, anchor, withdrawals, bounds] = await Promise.all([
    gateway.snapshot(),
    gateway.anchor(action),
    treasury
      ? gateway.withdrawals(action)
      : Promise.resolve<ActionWithdrawal[]>([]),
    gateway.epochBounds(epochs),
  ]);
  return {
    id: action.id,
    tx_hash: action.tx_hash,
    cert_index: action.cert_index,
    type: publicActionType.get(action.governance_type) ?? null,
    status: actionStatus(action, chainEpoch),
    title: anchorText(anchor, 'title'),
    abstract: anchorText(anchor, 'abstract'),
    motivation: anchorText(anchor, 'motivation'),
    rationale: anchorText(anchor, 'rationale'),
    anchor_url: action.anchor_url,
    anchor_hash: action.anchor_hash,
    anchor_state: anchor.state,
    deposit_lovelace: action.deposit,
    return_stake_address: action.return_address,
    block_time:
      action.submitted_at === null ? null : new Date(action.submitted_at),
    submission_epoch: action.submitted_epoch,
    expiration_epoch: action.expiration,
    ratified_epoch: action.ratified_epoch,
    enacted_epoch: action.enacted_epoch,
    expired_epoch: action.expired_epoch,
    dropped_epoch: action.dropped_epoch,
    facts_version: 1,
    withdrawal_total_lovelace: treasury
      ? withdrawals
          .reduce((sum, w) => sum + BigInt(w.amountLovelace), 0n)
          .toString()
      : null,
    withdrawals,
    boundaries: epochs.flatMap((epoch) => {
      const bound = bounds.get(epoch);
      return bound ? [{ epoch, ...bound }] : [];
    }),
    updated_at: new Date(snapshot.updatedAt),
    epoch: snapshot.epoch,
  };
}
