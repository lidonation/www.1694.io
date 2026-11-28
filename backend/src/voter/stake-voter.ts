import { HttpException } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import type { BlockfrostService } from 'src/blockfrost/blockfrost.service';
import type { VoterData } from 'src/common/types';
import type { CurrentDelegation } from 'src/common/profile-api.types';
import {
  drepAliasKey,
  drepIdAliasKey,
  lovelaceAsAdaOrNull,
} from 'src/governance/drep-stake.util';

type DelegationRow = {
  drep_id: string;
  event_id?: string;
  given_name?: string;
  amount_lovelace?: string | null;
  timestamp?: Date | string;
  has_script?: boolean;
  chain_id?: string;
  tx_hash?: string;
  delegation_epoch?: number;
};

export const VOTER_HISTORY_SQL = `
  SELECT dte.id::text AS event_id, dte.drep_id, dte.metadata->>'total_stake' AS amount_lovelace,
         dte.timestamp, d.metadata->'json_metadata'->'body'->>'givenName' AS given_name,
         d.has_script, d.hex AS chain_id, dte.tx_hash, dte.epoch AS delegation_epoch
    FROM drep_timeline_event dte LEFT JOIN dreps d ON d.drep_id = dte.drep_id
   WHERE dte.stake_address = $1 AND dte.event_type = 'delegation'
   ORDER BY dte.epoch DESC, dte.slot DESC, dte.id DESC`;
export const VOTER_SNAPSHOT_SQL = `
  SELECT dd.drep_id, d.metadata->'json_metadata'->'body'->>'givenName' AS given_name,
         d.has_script, d.hex AS chain_id, dd.amount_lovelace, dd.updated_at AS timestamp
    FROM drep_delegators dd LEFT JOIN dreps d ON d.drep_id = dd.drep_id
   WHERE dd.stake_address = $1
   ORDER BY dd.updated_at DESC, dd.drep_id LIMIT 1`;

/** The provider and the local index may name one DRep by different ID aliases. */
function sameDRep(row: DelegationRow | null | undefined, target: string) {
  if (!row?.drep_id) return false;
  if (row.drep_id === target) return true;
  const key = drepAliasKey({ drepId: row.drep_id, hex: row.chain_id });
  return key.startsWith('hex:') && key === drepIdAliasKey(target);
}

function delegation(
  target: string | null,
  source: CurrentDelegation['source'],
): CurrentDelegation {
  let kind: CurrentDelegation['kind'] = target ? 'drep' : 'none';
  if (target === 'drep_always_abstain') kind = 'always_abstain';
  if (target === 'drep_always_no_confidence') kind = 'always_no_confidence';
  return { kind, drep_id: kind === 'drep' ? target : null, source };
}

export async function loadStakeVoter(
  address: string,
  db: DataSource,
  chain: BlockfrostService,
): Promise<VoterData> {
  const [provider, history, snapshot] = await Promise.allSettled([
    chain.getStakeAddressInfo(address) as Promise<{
      drep_id?: string | null;
      controlled_amount?: string | null;
    }>,
    db.query<DelegationRow[]>(VOTER_HISTORY_SQL, [address]),
    db.query<DelegationRow[]>(VOTER_SNAPSHOT_SQL, [address]),
  ]);
  const info = provider.status === 'fulfilled' ? provider.value : null;
  const rows = history.status === 'fulfilled' ? history.value : [];
  const current = snapshot.status === 'fulfilled' ? snapshot.value[0] : null;
  if (!info && rows.length === 0 && !current) {
    const absent =
      provider.status === 'rejected' &&
      provider.reason instanceof HttpException &&
      provider.reason.getStatus() === 404 &&
      history.status === 'fulfilled' &&
      snapshot.status === 'fulfilled';
    throw new HttpException(
      absent ? 'Voter not found' : 'Voter data unavailable',
      absent ? 404 : 503,
    );
  }
  const hasProviderTarget =
    info && (info.drep_id === null || typeof info.drep_id === 'string');
  const target = hasProviderTarget ? info.drep_id : (current?.drep_id ?? null);
  let source: CurrentDelegation['source'] = current
    ? 'local_snapshot'
    : 'unavailable';
  if (hasProviderTarget) source = 'blockfrost';
  const currentDelegation = delegation(target, source);
  const delegationHistory = rows.map((row) => ({
    ...row,
    drep_name: row.given_name || undefined,
    amount: row.amount_lovelace,
    type: 'delegation',
    is_current: false,
  }));
  if (target) {
    const matching = delegationHistory.find((row) => sameDRep(row, target));
    const snapshotRow = sameDRep(current, target) ? current : null;
    if (matching) matching.is_current = true;
    else
      delegationHistory.unshift({
        drep_id: target,
        has_script: snapshotRow?.has_script,
        chain_id: snapshotRow?.chain_id,
        drep_name: snapshotRow?.given_name || undefined,
        amount: snapshotRow?.amount_lovelace ?? null,
        type: 'delegation',
        is_current: true,
      });
  }
  return {
    history_available: history.status === 'fulfilled',
    address,
    stake_address: address,
    drep_id: target,
    total_stake:
      lovelaceAsAdaOrNull(info?.controlled_amount) ??
      lovelaceAsAdaOrNull(current?.amount_lovelace),
    current_delegation: currentDelegation,
    delegationHistory,
    isDelegated: currentDelegation.kind !== 'none',
  };
}
