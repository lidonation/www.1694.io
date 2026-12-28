import type {
  AvailableFigure,
  FigureSource,
  Lovelace,
  MonthlyWithdrawal,
  Returns,
  UnavailableFigure,
} from './cycle-summary.contract';
import snapshot from './data/cycle-figures-2026-11-19.json';

type CountEvidence = { count: number; source: string };

type CycleEvidence = {
  closed?: {
    linked: number;
    submitted?: CountEvidence;
    governance: { enacted: number; notRatified: number; inVoting: number };
    awarded: Lovelace;
  };
  lump?: {
    actionId: string;
    enactedOn: string;
    received: Lovelace;
    awards?: number;
    applications?: CountEvidence;
    distributed?: Lovelace;
    recipientFiguresUnpublished?: boolean;
  };
  /**
   * Donations made outside the treasury contracts, which the queue does not read.
   * `readAt` is set when the scan is newer than the snapshot.
   */
  treasury?: Returns & { readAt?: string };
  steps?: (CountEvidence & { key: string })[];
  monthly?: MonthlyWithdrawal[];
  /** What the group calls each of its treasury contracts. */
  scopes?: Record<string, string>;
  /** What the programme calls its milestones, in contract order. */
  releaseLabels?: string[];
  plannedSplit?: { label: string; amount: Lovelace }[];
};

const figures: Record<string, CycleEvidence> = snapshot;

export const evidenceFor = (
  group: string,
  cycle: string,
): CycleEvidence | undefined => figures[`${group}/${cycle}`];

const source = (name: string, url: string): FigureSource => ({
  name,
  url,
  readAt: '2026-11-19',
});
export const chainSnapshot = source(
  'Koios chain snapshot',
  'https://api.koios.rest/api/v1/proposal_list',
);
export const transactionSnapshot = source(
  'Koios chain transaction snapshot',
  'https://api.koios.rest/api/v1/tx_info',
);
export const primeProposal = source(
  'AlphaGrowth’s Cardano PRIME proposal',
  'https://alphagrowth.io/cardano-prime/',
);

export const measured = <T>(
  value: T,
  from: FigureSource = chainSnapshot,
): AvailableFigure<T> => ({ state: 'measured', source: from, value });

export const notImported = (
  reason: string,
  from: FigureSource | null = null,
): UnavailableFigure => ({ state: 'not imported', source: from, reason });

export const notPublished = (
  reason: string,
  from: FigureSource,
): UnavailableFigure => ({ state: 'not published', source: from, reason });

export const failed = (reason: string): UnavailableFigure => ({
  state: 'failed',
  source: null,
  reason,
});
