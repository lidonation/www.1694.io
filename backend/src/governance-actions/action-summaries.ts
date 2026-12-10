import {
  actionRef,
  actionStatus,
  mapBounded,
  type ActionAnchor,
  type ActionStatus,
  type AnchorState,
  type GatewayActions,
} from 'src/governance/gateway-actions';
import { anchorAuthors, anchorText } from './action-text';
import { publicActionType } from './action-record';
import type { GovernanceActionType } from './governance-actions.schemas';

/** What app pages show about an action they link to, read from the gateway. */
export interface ActionSummary {
  ref: string;
  id: string;
  txHash: string;
  certIndex: number;
  governanceType: string;
  type: GovernanceActionType | null;
  status: ActionStatus;
  title: string | null;
  authors: string[];
  anchorState: AnchorState | null;
  returnAddress: string | null;
  depositLovelace: string | null;
  submittedAt: string | null;
  submittedEpoch: number | null;
  expirationEpoch: number | null;
  ratifiedEpoch: number | null;
  enactedEpoch: number | null;
  droppedEpoch: number | null;
  expiredEpoch: number | null;
}

/**
 * Summaries of the actions behind `<tx hash>#<index>` references, keyed by the
 * normalised reference. A reference the ledger does not have is left out.
 */
export async function readActionSummaries(
  gateway: GatewayActions,
  refs: string[],
  chainEpoch: number | null,
  { anchors = true }: { anchors?: boolean } = {},
): Promise<Map<string, ActionSummary>> {
  const wanted = [...new Set(refs.map((ref) => ref.toLowerCase()))];
  const byRef = await gateway.byIds(wanted);
  const actions = wanted.flatMap((ref) => {
    const action = byRef.get(ref);
    return action ? [action] : [];
  });
  const documents: ActionAnchor[] = anchors
    ? await mapBounded(actions, (a) => gateway.anchor(a))
    : actions.map(() => ({ state: null, document: null }));
  return new Map(
    actions.map((a, i) => [
      actionRef(a),
      {
        ref: actionRef(a),
        id: a.id,
        txHash: a.tx_hash,
        certIndex: a.cert_index,
        governanceType: a.governance_type,
        type: publicActionType.get(a.governance_type) ?? null,
        status: actionStatus(a, chainEpoch),
        title: anchorText(documents[i], 'title'),
        authors: anchorAuthors(documents[i]),
        anchorState: documents[i].state,
        returnAddress: a.return_address,
        depositLovelace: a.deposit,
        submittedAt:
          a.submitted_at === null
            ? null
            : new Date(a.submitted_at).toISOString(),
        submittedEpoch: a.submitted_epoch,
        expirationEpoch: a.expiration,
        ratifiedEpoch: a.ratified_epoch,
        enactedEpoch: a.enacted_epoch,
        droppedEpoch: a.dropped_epoch,
        expiredEpoch: a.expired_epoch,
      },
    ]),
  );
}

/**
 * How many actions return their deposit to each address: one filtered count
 * per address from the gateway. A gateway without the `return_address` filter
 * is answered from the whole action list instead.
 */
export async function sharedReturnCounts(
  gateway: GatewayActions,
  addresses: string[],
): Promise<Map<string, number>> {
  const counts = new Map(addresses.map((address) => [address, 0]));
  if (!counts.size) return counts;
  const wanted = [...counts.keys()];
  const filtered = await mapBounded(wanted, (address) =>
    gateway.returnAddressCount(address),
  );
  if (filtered.every((count): count is number => count !== null))
    return new Map(wanted.map((address, i) => [address, filtered[i]]));
  const { actions } = await gateway.listActions();
  for (const a of actions)
    if (a.return_address !== null && counts.has(a.return_address))
      counts.set(a.return_address, (counts.get(a.return_address) ?? 0) + 1);
  return counts;
}
