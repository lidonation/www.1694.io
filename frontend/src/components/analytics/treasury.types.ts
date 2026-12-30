import type { TreasuryReading } from '@/lib/treasuryTracking';

/** The period the API served, which may be clamped from the requested one. */
export interface TreasuryPeriod {
  from: number;
  to: number;
  requestedTo: number | null;
  clamped: boolean;
  horizonSource: 'chain' | 'treasury_history';
}

export interface AnalyticsSource {
  name: string;
  latestEpoch: number | null;
  readAt: string | null;
  readAtKind: 'successful_sync' | 'record_update' | 'curated_read' | null;
}

/** Complete describes the returned local records, not an assertion of chain sync. */
export interface AnalyticsPart<T> {
  status: 'complete' | 'partial' | 'unavailable';
  source: AnalyticsSource;
  onRecordFrom: number | null;
  reasons: string[];
  data: T | null;
}

export interface AmountCount {
  amount: string;
  count: number;
}

export interface TreasuryPotsPoint {
  epoch: number;
  balance: string;
  reserves: string;
  fees: string;
  depositsStake: string;
  depositsDrep: string;
  depositsProposal: string;
}

export interface TreasuryIncomePoint {
  epoch: number;
  fromFees: string | null;
  fromReserves: string | null;
  derived: boolean;
  donations: string;
  potTransfers: string;
  complete: boolean;
}

export interface TreasuryDonation {
  epoch: number;
  reference: string;
  transaction: string;
  amount: string;
  occurredAt: string;
  payingAddresses: { address: string; stake_address: string | null }[] | null;
  kind: 'donation' | 'deposit_not_returned';
  depositKind: 'proposal_deposit' | 'pool_deposit' | null;
  wallets: {
    address: string;
    additionalAddressCount: number;
    stakeAddress: string | null;
    name: {
      text: string;
      kind: 'drep' | 'entity';
      href: string;
      method: 'signed_message' | 'signed_message_offline';
      provedAt: string;
      lastConfirmed: boolean;
    } | null;
    cannotCarryName: 'script' | 'no_stake_key' | null;
  }[];
}

export interface TreasuryWithdrawalData {
  series: ({ epoch: number; runningTotal: string } & AmountCount)[];
  period: AmountCount;
  requested: AmountCount;
  enacted: AmountCount;
  inVoting: AmountCount;
  expired: AmountCount;
  /** Includes ratified awaiting enactment and dropped actions; never silently omitted. */
  other: AmountCount;
}

export interface TreasuryLimitData {
  mark: 'curated';
  amount: string;
  firstEpoch: number;
  lastEpoch: number;
  infoAction: string;
  url: string;
  readAt: string;
  inForce: boolean;
  withdrawn: string | null;
  throughEpoch: number;
}

/** Enacted withdrawals by the entity the public record names as receiving them. */
export interface TreasuryRecipientData {
  recipients: ({ slug: string; name: string } & AmountCount)[];
  sharedBetweenEntities: AmountCount;
  noRecipientLinked: AmountCount;
  total: string;
}

export interface TreasuryGroupData {
  groups: ({
    slug: string;
    name: string;
    sources: { url: string; readAt: string }[];
  } & AmountCount)[];
  noGroupLinked: AmountCount;
  total: string;
}

/** All treasury contracts together in one epoch, in the asset's smallest unit. */
export interface TreasuryDistributionPoint {
  epoch: number;
  received: string;
  otherIn: string;
  paid: string;
  sentOut: string;
  depositOut: string;
  returned: string;
  held: string;
}

export interface TreasuryDistributionAsset {
  unit: string;
  ticker: string;
  decimals: number;
  series: TreasuryDistributionPoint[];
}

/** Where every enacted withdrawal went, up to the end of `throughEpoch`. */
export interface TreasuryDistributionCoverage {
  throughEpoch: number;
  enacted: string;
  contracts: string;
  wallets: string;
  unrecognised: string;
}

/** What the treasury contracts did with the money enacted for them (#877). */
export interface TreasuryDistribution {
  /** Null data while any contract is unavailable, never the sum of the rest. */
  flows: AnalyticsPart<{
    assets: TreasuryDistributionAsset[];
    uncollected: string | null;
  }>;
  /** Null when the figures could not be read at all. */
  reading: TreasuryReading | null;
  unavailable: {
    instanceId: string;
    name: string | null;
    reading: TreasuryReading;
  }[];
  coverage: AnalyticsPart<TreasuryDistributionCoverage>;
}

export interface TreasuryAnalytics {
  network: 'mainnet' | 'preview';
  chainEpoch: number | null;
  period: TreasuryPeriod;
  pots: AnalyticsPart<TreasuryPotsPoint[]>;
  income: AnalyticsPart<TreasuryIncomePoint[]>;
  donations: AnalyticsPart<{
    series: { epoch: number; amount: string }[];
    rows: TreasuryDonation[];
  }>;
  out: AnalyticsPart<
    {
      epoch: number;
      paid: string;
      unpaid: string;
      legacyTreasuryRewards: string;
      enacted: AmountCount | null;
    }[]
  >;
  withdrawals: AnalyticsPart<TreasuryWithdrawalData>;
  netChangeLimit: AnalyticsPart<TreasuryLimitData>;
  byGroup: AnalyticsPart<TreasuryGroupData>;
  byRecipient: AnalyticsPart<TreasuryRecipientData>;
  /** Null off Mainnet. Absent from an older API. */
  distribution?: TreasuryDistribution | null;
}

export type TreasuryDonorWallet = TreasuryDonation['wallets'][number];
