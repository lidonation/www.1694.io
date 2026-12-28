import { bech32 } from 'bech32';
import { sundaeBudgetUrl } from '../actions-proposals/sundae-project-url';
import type {
  AssetTotals,
  FlowKind,
  TreasuryContract,
  TreasuryRecord,
} from './treasury-record.reader';

export const LOVELACE = 'lovelace';
/** Four missed runs of the 15-minute job (#864, "Freshness"). */
export const STALE_AFTER_MS = 60 * 60 * 1000;

const known: Record<string, string> = {
  [LOVELACE]: 'ADA',
  c48cbb3d5e57ed56e276bc45f99ab39abe94e6cd7ac39fb402da47ad0014df105553444d:
    'USDM',
  '1f3aec8bfe7ea4fe14c5f121e2a92e301afe414147860d557cac7e345553444378': 'USDCx',
};
/** An asset we do not know keeps its own ID and its smallest unit, so its amount is never misread. */
export const assetOf = (unit: string) => ({
  unit,
  ticker: known[unit] ?? unit,
  decimals: known[unit] ? 6 : 0,
});

export function decimalAmount(amount: bigint, decimals: number): string {
  if (!decimals) return amount.toString();
  const digits = amount.toString().padStart(decimals + 1, '0');
  const fraction = digits.slice(-decimals).replace(/0+$/, '');
  return digits.slice(0, -decimals) + (fraction && `.${fraction}`);
}
/** The API's ada figures are numbers; six decimals survive the way there and back. */
export const adaNumber = (lovelace: bigint) =>
  Number(decimalAmount(lovelace, 6));

export type ReadingState =
  'current' | 'stale' | 'unbalanced' | 'not-read' | 'off';
/** When the figures were last read from the chain, and whether they can be shown. */
export interface Reading {
  state: ReadingState;
  /** The last read that balanced, also while the contract is unbalanced. */
  readAt: string | null;
  block: number | null;
}

export const isAvailable = ({ state }: Reading) =>
  state === 'current' || state === 'stale';

const unavailableReasons: Record<
  Exclude<ReadingState, 'current' | 'stale'>,
  string
> = {
  unbalanced:
    'The last check found that this contract does not balance, so its figures are not shown.',
  'not-read': 'These figures have not been read from the chain yet.',
  off: 'Treasury tracking is not running on this site.',
};
/** Null while the figures can be shown. */
export const readingReason = ({ state }: Reading): string | null =>
  state === 'current' || state === 'stale' ? null : unavailableReasons[state];

export function readingOf(
  record: Pick<TreasuryRecord, 'tracked' | 'contracts'>,
  instanceId: string,
): Reading {
  const contract = record.contracts.find((c) => c.instanceId === instanceId);
  const readAt =
    contract?.readAt == null ? null : new Date(contract.readAt).toISOString();
  const at = { readAt, block: contract?.readBlock ?? null };
  if (!record.tracked) return { state: 'off', ...at };
  if (contract?.unbalancedSince) return { state: 'unbalanced', ...at };
  if (!readAt) return { state: 'not-read', ...at };
  const stale = Date.now() - Date.parse(readAt) > STALE_AFTER_MS;
  return { state: stale ? 'stale' : 'current', ...at };
}

const severity: ReadingState[] = [
  'off',
  'not-read',
  'unbalanced',
  'stale',
  'current',
];
/** Several contracts are as good as the worst of them, and as old as the oldest. */
export function combineReadings(readings: readonly Reading[]): Reading | null {
  return (
    [...readings].sort(
      (a, b) =>
        severity.indexOf(a.state) - severity.indexOf(b.state) ||
        (a.readAt ?? '').localeCompare(b.readAt ?? ''),
    )[0] ?? null
  );
}

/** One asset of a whole contract, each amount in its smallest unit. */
export interface ContractAsset {
  unit: string;
  ticker: string;
  decimals: number;
  /** Received from the Cardano treasury. */
  received: string;
  otherIn: string;
  movedIn: string;
  paid: string;
  /** Sent out directly. Never part of what was paid. */
  sentOut: string;
  movedOut: string;
  depositOut: string;
  returned: string;
  held: string;
}

/** Everything one contract received and did. It is never one action's own figure. */
export interface ContractFigures {
  instanceId: string;
  label: string | null;
  /** The transaction that registered the contract on chain. */
  registryTx: string | null;
  /** Where it holds its money, for a block explorer. Null while it is unknown. */
  address: string | null;
  /** Its page on Sundae's treasury site, for the few that Sundae lists. */
  budgetUrl: string | null;
  reading: Reading;
  /** Null while the figures are unavailable; `reason` says why. */
  assets: ContractAsset[] | null;
  /** Lovelace approved for the contract and not collected yet. */
  uncollected: string | null;
  reason: string | null;
}

export const flowOf = (
  flows: Partial<Record<FlowKind, AssetTotals>>,
  kind: FlowKind,
  unit = LOVELACE,
) => BigInt(flows[kind]?.[unit] ?? 0);

const outsideFlows = {
  received: 'withdrawal',
  otherIn: 'other_in',
  movedIn: 'moved_in',
  paid: 'paid',
  sentOut: 'sent_out',
  movedOut: 'moved_out',
  depositOut: 'deposit_out',
  returned: 'returned',
} as const satisfies Partial<Record<keyof ContractAsset, FlowKind>>;

function assetsOf(contract: TreasuryContract): ContractAsset[] {
  const units = new Set([
    LOVELACE,
    ...Object.values(outsideFlows).flatMap((kind) =>
      Object.keys(contract.flows[kind] ?? {}),
    ),
    ...Object.keys(contract.held ?? {}),
  ]);
  return [...units].map((unit) => ({
    ...assetOf(unit),
    ...(Object.fromEntries(
      Object.entries(outsideFlows).map(([name, kind]) => [
        name,
        flowOf(contract.flows, kind, unit).toString(),
      ]),
    ) as Record<keyof typeof outsideFlows, string>),
    held: contract.held?.[unit] ?? '0',
  }));
}

/** These contracts stake with their own script, so one hash gives the whole address. */
export function contractAddress(scriptHash: string): string {
  const mainnetScriptByScript = '31';
  const bytes = Buffer.from(
    mainnetScriptByScript + scriptHash + scriptHash,
    'hex',
  );
  return bech32.encode('addr', bech32.toWords(bytes), 108);
}

export function contractFigures(
  record: TreasuryRecord,
  instanceId: string,
): ContractFigures {
  const contract = record.contracts.find((c) => c.instanceId === instanceId);
  const reading = readingOf(record, instanceId);
  const shown = contract && isAvailable(reading) ? contract : null;
  return {
    instanceId,
    label: contract?.label ?? null,
    registryTx: contract?.registryTx ?? null,
    address: contract ? contractAddress(contract.scriptHash) : null,
    budgetUrl: sundaeBudgetUrl(instanceId),
    reading,
    assets: shown && assetsOf(shown),
    uncollected: shown?.uncollected ?? null,
    reason: readingReason(reading),
  };
}

/** Where a reader can check the figures of a contract. */
export function chainSource(
  record: Pick<TreasuryRecord, 'contracts'>,
  instanceIds: readonly string[],
  readAt: string,
) {
  const registryTx = record.contracts.find((c) =>
    instanceIds.includes(c.instanceId),
  )?.registryTx;
  return {
    name: 'Cardano treasury contracts',
    url: registryTx
      ? `https://cardanoscan.io/transaction/${registryTx}`
      : 'https://cardanoscan.io/',
    readAt: readAt.slice(0, 10),
  };
}
