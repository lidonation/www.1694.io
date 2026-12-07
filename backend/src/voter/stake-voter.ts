import { HttpException } from '@nestjs/common';
import type { BlockfrostService } from 'src/blockfrost/blockfrost.service';
import type { VoterData } from 'src/common/types';
import type { CurrentDelegation } from 'src/common/profile-api.types';
import {
  drepAliasKey,
  drepIdAliasKey,
  lovelaceAsAdaOrNull,
} from 'src/governance/drep-stake.util';
import type { ChainCertificate } from './chain-history.types';
import {
  drepHasScript,
  readDelegationCertificates,
  type DrepGatewayReads,
} from './drep-gateway-reads';

/** The provider and the ledger may name one DRep by different ID aliases. */
function sameDRep(certificate: ChainCertificate, target: string) {
  if (certificate.drep_id === target) return true;
  const key = drepAliasKey({
    drepId: certificate.drep_id,
    hex: certificate.chain_id,
  });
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

/**
 * A stake address's live delegation from the provider and its DRep
 * certificates from the gateway. Either may fail alone; both failing is 503.
 */
export async function loadStakeVoter(
  address: string,
  chain: Pick<
    BlockfrostService,
    'getStakeAddressInfo' | 'readGatewayGovernance'
  >,
  dreps: Pick<DrepGatewayReads, 'names'>,
  certificates: Promise<ChainCertificate[]> = readDelegationCertificates(
    chain,
    address,
  ),
): Promise<VoterData> {
  const [provider, history] = await Promise.allSettled([
    chain.getStakeAddressInfo(address) as Promise<{
      drep_id?: string | null;
      controlled_amount?: string | null;
    }>,
    certificates,
  ]);
  const info = provider.status === 'fulfilled' ? provider.value : null;
  const rows = (history.status === 'fulfilled' ? history.value : [])
    .filter((row) => row.event_type === 'delegation' && row.drep_id)
    .reverse();
  if (!info && rows.length === 0) {
    const absent =
      provider.status === 'rejected' &&
      provider.reason instanceof HttpException &&
      provider.reason.getStatus() === 404 &&
      history.status === 'fulfilled';
    throw new HttpException(
      absent ? 'Voter not found' : 'Voter data unavailable',
      absent ? 404 : 503,
    );
  }
  const hasProviderTarget =
    info && (info.drep_id === null || typeof info.drep_id === 'string');
  const target = hasProviderTarget ? info.drep_id : null;
  const currentDelegation = delegation(
    target,
    hasProviderTarget ? 'blockfrost' : 'unavailable',
  );
  const names = await dreps.names([
    ...rows.map((row) => row.drep_id),
    ...(target ? [target] : []),
  ]);
  const delegationHistory = rows.map((row) => ({
    event_id: `${row.tx_hash}:${row.cert_index}`,
    drep_id: row.drep_id,
    drep_name: names.get(row.drep_id) ?? undefined,
    given_name: names.get(row.drep_id) ?? undefined,
    has_script: drepHasScript(row.drep_id),
    chain_id: row.chain_id ?? undefined,
    tx_hash: row.tx_hash,
    timestamp: row.timestamp,
    delegation_epoch: row.epoch,
    amount: null,
    type: 'delegation',
    is_current: false,
  }));
  if (target) {
    const index = rows.findIndex((row) => sameDRep(row, target));
    if (index >= 0) delegationHistory[index].is_current = true;
    else
      delegationHistory.unshift({
        event_id: undefined,
        drep_id: target,
        drep_name: names.get(target) ?? undefined,
        given_name: names.get(target) ?? undefined,
        has_script: drepHasScript(target),
        chain_id: undefined,
        tx_hash: undefined,
        timestamp: undefined,
        delegation_epoch: undefined,
        amount: null,
        type: 'delegation',
        is_current: true,
      });
  }
  return {
    history_available: history.status === 'fulfilled',
    address,
    stake_address: address,
    drep_id: target,
    total_stake: lovelaceAsAdaOrNull(info?.controlled_amount),
    current_delegation: currentDelegation,
    delegationHistory,
    isDelegated: currentDelegation.kind !== 'none',
  };
}
