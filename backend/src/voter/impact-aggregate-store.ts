import { Injectable, Logger } from '@nestjs/common';
import type { CurrentDelegation } from 'src/common/profile-api.types';
import {
  IMPACT_ACTION_TYPES,
  type ImpactActionType,
  type ImpactAggregates,
  type ImpactContext,
} from 'src/common/voter-impact.types';
import {
  GatewayActions,
  mapBounded,
  type ActionList,
  type GatewayAction,
} from 'src/governance/gateway-actions';
import { gatewayFailureReason } from 'src/governance/gateway-failure';
import type { ChainCertificate } from './chain-history.types';
import type { DrepVote } from './drep-gateway-reads';
import {
  aggregateImpact,
  unavailableAggregates,
  type ImpactAction,
} from './impact-aggregates';
import { currentImpactKey, eventKey } from './voter-impact';

export interface ImpactAggregateInput {
  current: CurrentDelegation;
  coverage: ImpactContext['history']['coverage'];
  certificates: ChainCertificate[];
  /** Full revisions for boundary attribution, or null when only the list is available. */
  votes: DrepVote[] | null;
  filter?: string;
  /** Every action, read only when the totals can be computed. */
  actions: () => Promise<ActionList>;
}

function lastKey(certificates: ChainCertificate[]): string | null {
  const last = certificates.at(-1);
  return last?.event_type === 'delegation' && last.drep_id
    ? eventKey({ drep_id: last.drep_id, chain_id: last.chain_id })
    : null;
}

const impactType = (type: string): type is ImpactActionType =>
  (IMPACT_ACTION_TYPES as readonly string[]).includes(type);

/**
 * A delegator's per-type and treasury totals, computed per request from the
 * gateway reads the impact page already holds. Withdrawal amounts come from
 * the action read layer, which keeps them once on chain.
 */
@Injectable()
export class ImpactAggregateStore {
  private readonly logger = new Logger(ImpactAggregateStore.name);

  constructor(private readonly gateway: GatewayActions) {}

  async load({
    current,
    coverage,
    certificates,
    votes,
    filter,
    actions: readActions,
  }: ImpactAggregateInput): Promise<ImpactAggregates> {
    if (coverage !== 'complete')
      return unavailableAggregates('delegation_history_unavailable');
    if (
      votes === null ||
      current.source !== 'blockfrost' ||
      lastKey(certificates) !== currentImpactKey(current)
    )
      return unavailableAggregates('historical_votes_unavailable');
    const list = await readActions();
    const typed = list.actions.filter((a) => impactType(a.governance_type));
    const failures: unknown[] = [];
    const amounts = await mapBounded(typed, (a) =>
      this.withdrawn(a).catch((error: unknown) => {
        failures.push(error);
        return null;
      }),
    );
    if (failures.length)
      this.logger.warn(
        `Impact treasury amounts unavailable (${gatewayFailureReason(failures[0])})`,
      );
    const actions: ImpactAction[] = typed.map((a, i) => ({
      tx_hash: a.tx_hash,
      index: a.cert_index,
      type: a.governance_type as ImpactActionType,
      ratified: a.ratified_epoch,
      enacted: a.enacted_epoch,
      expired: a.expired_epoch,
      dropped: a.dropped_epoch,
      expiration: a.expiration,
      lovelace: amounts[i],
    }));
    return aggregateImpact(
      { epoch: list.epoch, certificates, actions, votes },
      filter,
    );
  }

  private async withdrawn(action: GatewayAction): Promise<string | null> {
    if (
      action.governance_type !== 'treasury_withdrawals' ||
      action.enacted_epoch === null
    )
      return null;
    const rows = await this.gateway.withdrawals(action);
    return rows
      .reduce((sum, row) => sum + BigInt(row.amountLovelace), BigInt(0))
      .toString();
  }
}
