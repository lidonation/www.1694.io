import type { Reading } from '../treasury-contracts/contract-figures';
import type { TreasuryDonorWallet } from './analytics.schemas';

export interface AnalyticsPeriod {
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
  wallets: TreasuryDonorWallet[];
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
  /** Received by more than one entity: never split between them. */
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

/** All treasury contracts together in one epoch, in one asset's smallest unit. */
export interface TreasuryDistributionPoint {
  epoch: number;
  /** Collected from the Cardano treasury. */
  received: string;
  /** Swap proceeds and top-ups. Never part of what was received. */
  otherIn: string;
  paid: string;
  /** Never part of what was paid. */
  sentOut: string;
  depositOut: string;
  returned: string;
  /** At the end of the epoch, or at the reading in the last one. */
  held: string;
}

export interface TreasuryDistributionAsset {
  unit: string;
  ticker: string;
  decimals: number;
  series: TreasuryDistributionPoint[];
}

/** Where every enacted withdrawal went, from governance's start to the end of `throughEpoch`. */
export interface TreasuryDistributionCoverage {
  throughEpoch: number;
  enacted: string;
  /** To the contracts we track. */
  contracts: string;
  /** To ordinary wallets, which publish nothing to read. */
  wallets: string;
  /** To scripts that match no contract we know. */
  unrecognised: string;
}

/** What the treasury contracts did with the money enacted for them (#877). */
export interface TreasuryDistribution {
  /** Never the sum of the rest: null data while any contract is unavailable. */
  flows: AnalyticsPart<{
    assets: TreasuryDistributionAsset[];
    /** Lovelace enacted and not collected yet. Null for a period that ended before the reading. */
    uncollected: string | null;
  }>;
  reading: Reading | null;
  unavailable: { instanceId: string; name: string | null; reading: Reading }[];
  coverage: AnalyticsPart<TreasuryDistributionCoverage>;
}

export interface TreasuryAnalytics {
  network: 'mainnet' | 'preview';
  chainEpoch: number | null;
  period: AnalyticsPeriod;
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
  /** Null off Mainnet, where the contracts are. */
  distribution: TreasuryDistribution | null;
}
