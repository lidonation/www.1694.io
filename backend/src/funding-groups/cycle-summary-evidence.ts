import type {
  AvailableFigure,
  ContractDistribution,
  FigureSource,
  Lovelace,
  MonthlyWithdrawal,
  Returns,
  UnavailableFigure,
  VendorContractFigures,
  VendorContractReader,
} from './cycle-summary.contract';
import snapshot from './data/cycle-figures-2026-11-19.json';

type CountEvidence = { count: number; source: string };

type CycleEvidence = {
  closed?: {
    linked: number;
    submitted?: CountEvidence;
    governance: { enacted: number; notRatified: number; inVoting: number };
    awarded: Lovelace;
    paymentsUnpublished?: boolean;
  };
  lump?: {
    actionId: string;
    enactedOn: string;
    received: Lovelace;
    awards?: number;
    applications?: CountEvidence;
    distributed?: Lovelace;
    released?: Lovelace;
    recipientFiguresUnpublished?: boolean;
  };
  treasury?: Returns;
  treasuryUnknown?: string;
  steps?: (CountEvidence & { key: string })[];
  vendor?: { distribution: ContractDistribution; monthly: MonthlyWithdrawal[] };
  vendorUnknown?: string;
  monthly?: MonthlyWithdrawal[];
  byScope?: { label: string; awarded: Lovelace; returned: Lovelace }[];
  releases?: { label: string; amount: Lovelace; withdrawn: boolean }[];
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
export const contractSnapshot = source(
  'Sundae treasury contracts snapshot',
  'https://treasury.sundae.fi/',
);
export const amaruJournal = source(
  'Amaru treasury journal',
  'https://github.com/pragma-org/amaru-treasury',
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

/** Historical measurements only. Not a dependency on the dashboard's private API contract. */
export class SnapshotVendorContracts implements VendorContractReader {
  read(group: string, cycle: string): Promise<VendorContractFigures> {
    const evidence = evidenceFor(group, cycle);
    const vendor = evidence?.vendor;
    if (!vendor) {
      return Promise.resolve({
        distribution: evidence?.closed?.paymentsUnpublished
          ? notPublished(
              'A complete paid-out amount is not published.',
              amaruJournal,
            )
          : notImported(
              evidence?.vendorUnknown ??
                'No cycle contract distribution has been imported.',
              evidence?.vendorUnknown ? contractSnapshot : null,
            ),
      });
    }
    return Promise.resolve({
      distribution: measured(vendor.distribution, contractSnapshot),
      ...(vendor.monthly.length
        ? { withdrawalsByMonth: measured(vendor.monthly, contractSnapshot) }
        : {}),
    });
  }
}
