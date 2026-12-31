import type { DataSource } from 'typeorm';
import { epochAtSql, type EpochCalendar } from '../common/epoch-calendar';
import { contractName } from '../funding-groups/group-contracts';
import { rewardCredential } from '../governance-core/entity-wallet-links/wallet-link-chain';
import {
  KNOWN_ASSETS,
  assetOf,
  combineReadings,
  isAvailable,
  readingOf,
} from '../treasury-contracts/contract-figures';
import type {
  FlowKind,
  TreasuryContract,
} from '../treasury-contracts/treasury-record.reader';
import type {
  AnalyticsPart,
  TreasuryDistribution,
  TreasuryDistributionAsset,
  TreasuryDistributionCoverage,
  TreasuryDistributionPoint,
} from './analytics.types';

export const DISTRIBUTION_SOURCE = 'Cardano treasury contracts';
const COVERAGE_SOURCE = `${DISTRIBUTION_SOURCE} / Cardano gateway proposals`;
const MAINNET_ID = 1;

/** What crosses the edge of a contract (#864, "Balance check"). Other kinds move nothing. */
const INTO = [
  'withdrawal',
  'other_in',
  'moved_in',
] as const satisfies readonly FlowKind[];
const OUT_OF = [
  'paid',
  'sent_out',
  'moved_out',
  'deposit_out',
  'returned',
] as const satisfies readonly FlowKind[];

type Contract = Pick<
  TreasuryContract,
  | 'scriptHash'
  | 'label'
  | 'readAt'
  | 'readBlock'
  | 'unbalancedSince'
  | 'uncollected'
> & {
  /** Null for a script that no contract we know explains. */
  instanceId: string | null;
  readEpoch: number | null;
};
export interface DistributionRecord {
  contracts: Contract[];
  /** Every contract together, by epoch, kind and asset. */
  movements: { epoch: number; kind: FlowKind; asset: string; amount: string }[];
}
/** An enacted withdrawal and the reward accounts it paid. */
export interface EnactedPayout {
  epoch: number;
  recipients: { address: string; amountLovelace: string }[];
}

/** One statement, so that a run that saves in between cannot mix two readings. */
export async function readDistributionRecord(
  db: Pick<DataSource, 'query'>,
  calendar: EpochCalendar,
): Promise<DistributionRecord> {
  const [{ record }] = await db.query<{ record: DistributionRecord }[]>(
    `SELECT jsonb_build_object(
       'contracts',COALESCE((SELECT jsonb_agg(jsonb_build_object(
           'instanceId',instance_id,'scriptHash',treasury_script_hash,'label',label,
           'readBlock',read_block,'readAt',read_at,'readEpoch',${epochAtSql('read_at', '$1')},
           'unbalancedSince',unbalanced_since,'uncollected',uncollected::text) ORDER BY instance_id)
         FROM treasury_contract WHERE network='mainnet'),'[]'),
       'movements',COALESCE((SELECT jsonb_agg(jsonb_build_object(
           'epoch',epoch,'kind',kind,'asset',asset,'amount',total))
         FROM (SELECT ${epochAtSql('t.block_time', '$1')} AS epoch,m.kind,m.asset,sum(m.amount)::text AS total
           FROM treasury_contract_movement m JOIN treasury_transaction t USING(network,instance_id,tx_hash)
           WHERE m.network='mainnet' AND m.asset=ANY($2::text[])
             AND m.kind=ANY($3::text[])
           GROUP BY 1,m.kind,m.asset) sums),'[]')) AS record`,
    [calendar, KNOWN_ASSETS, [...INTO, ...OUT_OF]],
  );
  return record;
}

const flowOfKind = {
  withdrawal: 'received',
  other_in: 'otherIn',
  paid: 'paid',
  sent_out: 'sentOut',
  deposit_out: 'depositOut',
  returned: 'returned',
} as const satisfies Partial<
  Record<FlowKind, Exclude<keyof TreasuryDistributionPoint, 'epoch' | 'held'>>
>;
type Flow = (typeof flowOfKind)[keyof typeof flowOfKind];
function seriesOf(
  movements: DistributionRecord['movements'],
  unit: string,
  first: number,
  from: number,
  to: number,
): TreasuryDistributionPoint[] {
  const own = movements.filter(({ asset }) => asset === unit);
  const series: TreasuryDistributionPoint[] = [];
  let held = 0n;
  for (let epoch = first; epoch <= to; epoch++) {
    const flows: Record<Flow, bigint> = {
      received: 0n,
      otherIn: 0n,
      paid: 0n,
      sentOut: 0n,
      depositOut: 0n,
      returned: 0n,
    };
    for (const { kind, amount } of own.filter((m) => m.epoch === epoch)) {
      const value = BigInt(amount);
      held += (INTO as readonly FlowKind[]).includes(kind) ? value : -value;
      // A move between contracts has no figure of its own; both sides cancel in `held`.
      if (kind in flowOfKind)
        flows[flowOfKind[kind as keyof typeof flowOfKind]] += value;
    }
    if (epoch < from) continue;
    series.push({
      epoch,
      ...(Object.fromEntries(
        Object.entries(flows).map(([flow, value]) => [flow, value.toString()]),
      ) as Record<Flow, string>),
      held: held.toString(),
    });
  }
  return series;
}

/** By receiving address, so a new withdrawal counts before anybody has matched it. */
function coverageOf(
  contracts: readonly Contract[],
  payouts: readonly EnactedPayout[],
  throughEpoch: number,
): TreasuryDistributionCoverage {
  const tracked = new Set(
    contracts.flatMap((c) => (c.instanceId ? [c.scriptHash] : [])),
  );
  const sums = { contracts: 0n, wallets: 0n, unrecognised: 0n };
  for (const { epoch, recipients } of payouts) {
    if (epoch > throughEpoch) continue;
    for (const { address, amountLovelace } of recipients) {
      const credential = rewardCredential(address, MAINNET_ID);
      let to: keyof typeof sums = 'unrecognised';
      if (credential?.kind === 'key') to = 'wallets';
      else if (credential && tracked.has(credential.hash)) to = 'contracts';
      sums[to] += BigInt(amountLovelace);
    }
  }
  return {
    throughEpoch,
    enacted: (sums.contracts + sums.wallets + sums.unrecognised).toString(),
    contracts: sums.contracts.toString(),
    wallets: sums.wallets.toString(),
    unrecognised: sums.unrecognised.toString(),
  };
}

const unavailablePart = <T>(
  name: string,
  reason: string,
): AnalyticsPart<T> => ({
  status: 'unavailable',
  source: { name, latestEpoch: null, readAt: null, readAtKind: null },
  onRecordFrom: null,
  reasons: [reason],
  data: null,
});

export function unreadDistribution(reason: string): TreasuryDistribution {
  return {
    flows: unavailablePart(DISTRIBUTION_SOURCE, reason),
    reading: null,
    unavailable: [],
    coverage: unavailablePart(COVERAGE_SOURCE, reason),
  };
}

/**
 * Received, paid, sent out, returned and held by all treasury contracts together (#864,
 * "Total received"). `payouts` is null while any enacted amount is missing: a share of
 * an incomplete sum would mislead.
 */
export function treasuryDistribution(
  { contracts, movements }: DistributionRecord,
  payouts: readonly EnactedPayout[] | null,
  from: number,
  to: number,
  /** Earlier than `to` while the list of proposals is behind the chain, so coverage is partial. */
  payoutsThrough = to,
): TreasuryDistribution {
  const known = contracts.flatMap(({ instanceId, ...contract }) =>
    instanceId ? [{ instanceId, ...contract }] : [],
  );
  if (!known.length)
    return {
      ...unreadDistribution('tracking_off'),
      reading: { state: 'off', readAt: null, block: null },
    };
  const read = known.map(({ instanceId, label }) => ({
    instanceId,
    name: contractName(instanceId, label),
    reading: readingOf({ tracked: true, contracts: known }, instanceId),
  }));
  const reading = combineReadings(read.map((contract) => contract.reading));
  const unavailable = read.filter((contract) => !isAvailable(contract.reading));
  const behind = payoutsThrough < to ? ['proposals_behind'] : [];
  const coverage: TreasuryDistribution['coverage'] = payouts
    ? {
        status: behind.length ? 'partial' : 'complete',
        source: {
          name: COVERAGE_SOURCE,
          latestEpoch: payoutsThrough,
          readAt: null,
          readAtKind: null,
        },
        onRecordFrom: null,
        reasons: behind,
        data: coverageOf(contracts, payouts, payoutsThrough),
      }
    : unavailablePart(COVERAGE_SOURCE, 'withdrawals_unavailable');
  if (unavailable.length)
    return {
      flows: unavailablePart(DISTRIBUTION_SOURCE, 'contracts_unavailable'),
      reading,
      unavailable,
      coverage,
    };

  // A total is as old as its oldest part, so no series goes past that reading.
  const readEpoch = Math.min(...known.map((c) => c.readEpoch));
  const first = movements.length
    ? Math.min(...movements.map(({ epoch }) => epoch))
    : null;
  const assets = KNOWN_ASSETS.map((unit): TreasuryDistributionAsset => ({
    ...assetOf(unit),
    series:
      first === null
        ? []
        : seriesOf(movements, unit, first, from, Math.min(to, readEpoch)),
  }));
  const reasons = to > readEpoch ? ['contracts_behind'] : [];
  return {
    flows: {
      status: reasons.length ? 'partial' : 'complete',
      source: {
        name: DISTRIBUTION_SOURCE,
        latestEpoch: readEpoch,
        readAt: reading.readAt,
        readAtKind: 'successful_sync',
      },
      onRecordFrom: first,
      reasons,
      data: {
        assets,
        uncollected:
          to < readEpoch
            ? null
            : known
                .reduce((sum, c) => sum + BigInt(c.uncollected ?? 0), 0n)
                .toString(),
      },
    },
    reading,
    unavailable,
    coverage,
  };
}
