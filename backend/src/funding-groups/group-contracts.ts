import { CYCLE_CONTRACTS } from '../treasury-contracts/action-distribution';
import {
  combineReadings,
  contractFigures,
  isAvailable,
  readingReason,
  type ContractAsset,
  type ContractFigures,
  type Reading,
} from '../treasury-contracts/contract-figures';
import type { TreasuryRecord } from '../treasury-contracts/treasury-record.reader';

export interface GroupContract extends ContractFigures {
  /** The name the contract published, or else what the group calls it. */
  name: string | null;
  /** The funding cycle whose money it holds. */
  cycle: string;
}

/** One asset over all of a group's contracts. */
export interface GroupContractAsset extends ContractAsset {
  /** Sent from one of these contracts to another, and left out of `movedIn` and `movedOut`. */
  movedWithin: string;
}

export interface GroupContracts {
  group: string;
  /** Null for a group with no treasury contract. */
  reading: Reading | null;
  contracts: GroupContract[];
  /** Null while any contract is unavailable: a total is never the sum of the rest. */
  total: GroupContractAsset[] | null;
  reason: string | null;
}

/** The five contracts that never published a name (treasury distribution research, 27 December 2026). */
const UNPUBLISHED_NAMES: Readonly<Record<string, string>> = {
  '38c627d45835744a2d6c727124f2b5852e5564aeab3f608e0e84ea6d':
    'Amaru 2026: network compliance',
  bd7d70eff456af39f86e708fb634b7b69edf5c2aafae7a422f905f5c:
    'Amaru 2026: ops and use cases',
  '1e1ee91b8e2bddc9d583d92fd1ba5ea47b8a3e62c1eacb0ec799b99b':
    'Amaru 2026: core development',
  '7d275cf8c09fd91e73879993ef13cb73915196478d5e3777992f9888':
    'Amaru 2026: contingency',
  def2913d56acc4c81de20b7b5039e10ceb261c79ed968dc526596638:
    'Amaru 2026: middleware',
};

/** What a contract published as its name, or else what its group calls it. */
export const contractName = (instanceId: string, label: string | null) =>
  label ?? UNPUBLISHED_NAMES[instanceId] ?? null;

/** The contracts of every cycle of one group. */
export const groupInstances = (group: string) =>
  Object.entries(CYCLE_CONTRACTS)
    .filter(([key]) => key.startsWith(`${group}/`))
    .flatMap(([key, ids]) =>
      ids.map((id) => ({ id, cycle: key.slice(group.length + 1) })),
    );

export function groupContracts(
  record: TreasuryRecord,
  group: string,
): GroupContracts {
  const own = groupInstances(group);
  const contracts = own.map(({ id, cycle }) => {
    const figures = contractFigures(record, id);
    return {
      ...figures,
      name: contractName(id, figures.label),
      cycle,
    };
  });
  const reading = combineReadings(contracts.map((c) => c.reading));
  return {
    group,
    reading,
    contracts,
    total: reading && isAvailable(reading) ? totalOf(record, contracts) : null,
    reason: reading && readingReason(reading),
  };
}

const summed = [
  'received',
  'otherIn',
  'movedIn',
  'paid',
  'sentOut',
  'movedOut',
  'depositOut',
  'returned',
  'held',
] as const satisfies (keyof ContractAsset)[];

/**
 * What the group's contracts sent each other, by asset. Each contract is read and saved
 * on its own, so only a transfer that both sides have recorded is left out of the total.
 */
function movedWithin(
  record: TreasuryRecord,
  contracts: readonly ContractFigures[],
): Map<string, bigint> {
  const ids = new Set(contracts.map((c) => c.instanceId));
  const transfers = new Map<
    string,
    { asset: string; moved_out: bigint; moved_in: bigint }
  >();
  for (const { instanceId, moves } of record.contracts)
    for (const { kind, counterparty, asset, amount } of moves) {
      if (!ids.has(instanceId) || !ids.has(counterparty)) continue;
      const [from, to] =
        kind === 'moved_out'
          ? [instanceId, counterparty]
          : [counterparty, instanceId];
      const key = `${from} ${to} ${asset}`;
      const transfer = transfers.get(key) ?? {
        asset,
        moved_out: 0n,
        moved_in: 0n,
      };
      transfer[kind] += BigInt(amount);
      transfers.set(key, transfer);
    }
  const within = new Map<string, bigint>();
  for (const {
    asset,
    moved_out: sent,
    moved_in: arrived,
  } of transfers.values())
    within.set(
      asset,
      (within.get(asset) ?? 0n) + (sent < arrived ? sent : arrived),
    );
  return within;
}

function totalOf(
  record: TreasuryRecord,
  contracts: readonly ContractFigures[],
): GroupContractAsset[] {
  const inside = movedWithin(record, contracts);
  const totals = new Map<string, ContractAsset>();
  for (const asset of contracts.flatMap((c) => c.assets ?? [])) {
    const sum = totals.get(asset.unit);
    if (!sum) totals.set(asset.unit, { ...asset });
    else
      for (const flow of summed)
        sum[flow] = (BigInt(sum[flow]) + BigInt(asset[flow])).toString();
  }
  return [...totals.values()].map((asset) => {
    const within = inside.get(asset.unit) ?? 0n;
    return {
      ...asset,
      movedIn: (BigInt(asset.movedIn) - within).toString(),
      movedOut: (BigInt(asset.movedOut) - within).toString(),
      movedWithin: within.toString(),
    };
  });
}
