import type { MirWithdrawal } from '../actions-proposals/mir-withdrawal.contract';
import type { GovernanceTally } from '../common/governance-tally.types';
import type {
  ContractFigures,
  Reading,
} from '../treasury-contracts/contract-figures';

export type FigureSource = { name: string; url: string; readAt: string };

export type AvailableFigure<T> = {
  state: 'measured' | 'reported';
  source: FigureSource;
  value: T;
};

export type UnavailableFigure = {
  state: 'not published' | 'not imported' | 'failed';
  source: FigureSource | null;
  reason: string;
};

export type CycleFigure<T> = AvailableFigure<T> | UnavailableFigure;

// Decimal integer string in lovelace, not a rounded figure in ada.
export type Lovelace = string;
export type Comparison = {
  metric: string;
  primary: CycleFigure<Lovelace | number>;
  reports: {
    figure: AvailableFigure<number | string>;
    difference: Lovelace | number | null;
  }[];
  reportState:
    'reported' | 'no figure from the group' | 'group does not report';
};

export type Donation = { txId: string; date: string; amount: Lovelace };
export type Returns = {
  amount: Lovelace;
  scanned: string;
  transactions: Donation[];
};
export type ContractDistribution = {
  paid: Lovelace;
  scheduled: Lovelace;
  paused: Lovelace;
  cancelled: Lovelace;
  unmatched: Lovelace;
};

export type CycleSeries = {
  onChain: CycleFigure<{ linked: number; notLinked: number }>;
  steps: { key: string; count: AvailableFigure<number> }[];
  awardedAndDistributed: {
    round: string;
    amounts: AvailableFigure<{ awarded: Lovelace; distributed: Lovelace }>;
  }[];
  withdrawalsByMonth: AvailableFigure<{ month: string; amount: Lovelace }[]>;
  returnedToTreasury: AvailableFigure<Returns>;
  byScope: AvailableFigure<
    { label: string; awarded: Lovelace; returned: Lovelace }[]
  >;
  releases: AvailableFigure<
    { label: string; amount: Lovelace; withdrawn: boolean }[]
  >;
  plannedSplit: AvailableFigure<{ label: string; amount: Lovelace }[]>;
};

export type CycleSummaryBase = {
  group: string;
  cycle: string;
  series: Partial<CycleSeries>;
  bySource: Comparison[];
  /** When the contract figures were read from the chain. Null for a cycle with none. */
  reading: Reading | null;
  /** The treasury contracts that hold this cycle's money, each as a whole. */
  contracts: ContractFigures[];
};

export type CycleSummary = CycleSummaryBase &
  (
    | {
        kind: 'open-per-proposal';
        cards: {
          submissions: {
            count: CycleFigure<number>;
            requested: CycleFigure<Lovelace>;
          };
          currentStep: CycleFigure<{ key: string; endsAt: string }>;
          poll: CycleFigure<{
            aboveThreshold: number;
            threshold: number;
            comparison: 'gt' | 'gte';
          }>;
          requestLimit: {
            requested: CycleFigure<Lovelace>;
            limit: CycleFigure<Lovelace>;
          };
        };
      }
    | {
        kind: 'closed-per-proposal';
        cards: {
          reachedChain: {
            linked: CycleFigure<number>;
            submitted: CycleFigure<number>;
          };
          governanceOutcome: CycleFigure<{
            enacted: number;
            notRatified: number;
            inVoting: number;
          }>;
          awardedAndDistributed: {
            awarded: CycleFigure<Lovelace>;
            distribution: CycleFigure<ContractDistribution>;
            paid: CycleFigure<Lovelace>;
          };
          returnedToTreasury: CycleFigure<Returns>;
        };
      }
    | {
        /** What one pot paid before governance. The reserves are never added to the treasury. */
        kind: 'historical-record';
        cards: {
          pot: MirWithdrawal['pot'];
          paid: CycleFigure<Lovelace>;
          withdrawals: CycleFigure<number>;
        };
      }
    | {
        kind: 'lump-sum';
        cards: {
          lumpSum: {
            received: CycleFigure<Lovelace>;
            action: CycleFigure<{ id: string; enactedOn: string }>;
            vote: CycleFigure<GovernanceTally>;
          };
          awards: {
            made: CycleFigure<number>;
            applications: CycleFigure<number>;
          };
          distribution: {
            distributed: CycleFigure<Lovelace>;
            received: CycleFigure<Lovelace>;
            releasedToProgramme: CycleFigure<Lovelace>;
          };
          returnedToTreasury: CycleFigure<Returns>;
        };
      }
  );

export type MonthlyWithdrawal = { month: string; amount: Lovelace };
export type VendorContractFigures = {
  reading: Reading | null;
  contracts: ContractFigures[];
  distribution: CycleFigure<ContractDistribution>;
  returned: CycleFigure<Returns>;
  withdrawalsByMonth?: AvailableFigure<MonthlyWithdrawal[]>;
  /** Those still to complete or paid, each with its place in its project. */
  milestones?: AvailableFigure<
    {
      position: number;
      label: string;
      amount: Lovelace;
      withdrawn: boolean;
    }[]
  >;
};

/** Cycle-scoped read; a provider can be replaced without changing the public response. */
export interface VendorContractReader {
  read(
    group: string,
    cycle: string,
    /** Null when the award is not known; returns can still be read. */
    awarded: Lovelace | null,
  ): Promise<VendorContractFigures>;
}

export const VENDOR_CONTRACT_READER = Symbol('VENDOR_CONTRACT_READER');
