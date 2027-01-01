// Mirrors the public #371 response; amounts are integer lovelace strings.
import type { GovernanceTally } from '../../types/governance-tally';

// Source reads may have day precision (YYYY-MM-DD) or an ISO timestamp.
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
          pot: 'treasury' | 'reserves';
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
