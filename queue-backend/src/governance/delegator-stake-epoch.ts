import { createHash } from 'node:crypto';
import {
  Address,
  DRep,
  RewardAddress,
} from '@emurgo/cardano-serialization-lib-nodejs';
import { MAX_ADA_SUPPLY_LOVELACE } from '../common/ada-supply';

/** Only trusted ledger exporters may enqueue this contract. Not current-balance polling. */
export interface DelegatorStakeEpoch {
  network: 'preview' | 'mainnet';
  drepId: string;
  epoch: number;
  boundaryTime: string;
  boundarySlot: string;
  blockHash: string;
  source: string;
  sourceRevision: string;
  evidenceRef: string;
  stakeKind: 'drep_controlled_including_rewards';
  transitionsComplete: true;
  expectedMembers: number;
  expectedTotalLovelace: string;
  members: Array<{
    stakeAddress: string;
    amountLovelace: string;
    continuous: boolean;
  }>;
}
const amount = (v: unknown): v is string =>
  typeof v === 'string' &&
  /^(0|[1-9]\d{0,16})$/.test(v) &&
  BigInt(v) <= MAX_ADA_SUPPLY_LOVELACE;
const evidence = (v: unknown): v is string =>
  typeof v === 'string' && v.trim().length > 0 && v.length <= 2048;

export function validateDelegatorStakeEpoch(
  value: unknown,
  network: string | undefined,
): DelegatorStakeEpoch & { digest: string } {
  const s = value as DelegatorStakeEpoch | null;
  if (
    !s ||
    !['mainnet', 'preview'].includes(network ?? '') ||
    s.network !== network ||
    typeof s.drepId !== 'string' ||
    s.drepId.length > 128 ||
    s.stakeKind !== 'drep_controlled_including_rewards' ||
    s.transitionsComplete !== true ||
    !Number.isSafeInteger(s.epoch) ||
    s.epoch < 0 ||
    s.epoch > 2147483646 ||
    typeof s.boundaryTime !== 'string' ||
    !Number.isFinite(Date.parse(s.boundaryTime)) ||
    new Date(s.boundaryTime).toISOString() !== s.boundaryTime ||
    typeof s.boundarySlot !== 'string' ||
    !/^(0|[1-9]\d{0,18})$/.test(s.boundarySlot) ||
    BigInt(s.boundarySlot) > 9223372036854775807n ||
    typeof s.blockHash !== 'string' ||
    !/^[a-f0-9]{64}$/.test(s.blockHash) ||
    !evidence(s.source) ||
    !evidence(s.sourceRevision) ||
    !evidence(s.evidenceRef) ||
    !Number.isSafeInteger(s.expectedMembers) ||
    s.expectedMembers < 0 ||
    s.expectedMembers > 1000000 ||
    !amount(s.expectedTotalLovelace) ||
    !Array.isArray(s.members) ||
    s.members.length !== s.expectedMembers
  )
    throw new Error('Invalid authoritative delegator boundary');
  let drepId = s.drepId;
  if (!['drep_always_abstain', 'drep_always_no_confidence'].includes(drepId)) {
    let drep: DRep;
    try {
      drep = DRep.from_bech32(drepId);
    } catch {
      throw new Error('Invalid boundary DRep');
    }
    try {
      drepId = drep.to_bech32(true);
    } finally {
      drep.free();
    }
  }
  const seen = new Set<string>();
  let total = 0n;
  const members = s.members
    .map((m) => {
      if (
        !m ||
        typeof m.stakeAddress !== 'string' ||
        m.stakeAddress.length > 128 ||
        !amount(m.amountLovelace) ||
        typeof m.continuous !== 'boolean'
      )
        throw new Error('Invalid boundary member');
      let address: Address;
      try {
        address = Address.from_bech32(m.stakeAddress);
      } catch {
        throw new Error('Invalid stake address');
      }
      let stakeAddress: string;
      try {
        const reward = RewardAddress.from_address(address);
        if (!reward) throw new Error('Not a reward account');
        reward.free();
        if (address.network_id() !== (network === 'mainnet' ? 1 : 0))
          throw new Error('Stake address network mismatch');
        stakeAddress = address.to_bech32();
      } finally {
        address.free();
      }
      if (seen.has(stakeAddress)) throw new Error('Duplicate boundary account');
      seen.add(stakeAddress);
      total += BigInt(m.amountLovelace);
      return {
        stakeAddress,
        amountLovelace: m.amountLovelace,
        continuous: m.continuous,
      };
    })
    // Code-unit order keeps the immutable fingerprint independent of the runtime locale.
    .sort((a, b) => (a.stakeAddress < b.stakeAddress ? -1 : 1));
  if (total !== BigInt(s.expectedTotalLovelace))
    throw new Error('Boundary control total mismatch');
  const normalized: DelegatorStakeEpoch = {
    network: s.network,
    drepId,
    epoch: s.epoch,
    boundaryTime: s.boundaryTime,
    boundarySlot: s.boundarySlot,
    blockHash: s.blockHash,
    source: s.source,
    sourceRevision: s.sourceRevision,
    evidenceRef: s.evidenceRef,
    stakeKind: s.stakeKind,
    transitionsComplete: true,
    expectedMembers: s.expectedMembers,
    expectedTotalLovelace: s.expectedTotalLovelace,
    members,
  };
  return {
    ...normalized,
    digest: createHash('sha256')
      .update(JSON.stringify(normalized))
      .digest('hex'),
  };
}
