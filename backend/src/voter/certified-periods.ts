import type { CurrentDelegation } from 'src/common/profile-api.types';
import {
  currentImpactKey,
  eventKey,
  periodKind,
  type QueryPeriod,
} from './voter-impact';
import type { ChainCertificate } from './chain-history.types';

/** Input is a validated complete source snapshot, in ledger certificate order. */
export function certifiedPeriods(
  certificates: ChainCertificate[],
  current: CurrentDelegation,
): QueryPeriod[] {
  return certificates.flatMap((start, index) => {
    if (start.event_type !== 'delegation' || !start.drep_id) return [];
    const end = certificates[index + 1];
    const key = eventKey({ drep_id: start.drep_id, chain_id: start.chain_id });
    const isCurrent = !end && key === currentImpactKey(current);
    return [
      {
        id: `${start.tx_hash}:${start.cert_index}`,
        key,
        kind: periodKind(start.drep_id),
        drep_id: start.drep_id,
        drep_name: null,
        start: start.timestamp,
        end: end?.timestamp ?? null,
        start_epoch: start.epoch,
        end_epoch: end?.epoch ?? null,
        start_slot: start.slot,
        end_slot: end?.slot ?? null,
        is_current: isCurrent,
        usable: !!end || isCurrent,
      },
    ];
  });
}
