import axiosInstance from '../axiosInstance';

export type ProposalListQuery = Record<string, string>;
type Source = { name: string; url: string; readAt: string };
export type ProposalFigure =
  | {
      availability: 'measured' | 'reported';
      value: number;
      unit: 'ADA';
      source: Source;
      mark: string;
      note: string;
    }
  | { availability: 'not published' | 'not imported'; reason: string };
export type CycleProposal = {
  id: string;
  kind: 'proposal' | 'award' | 'programme';
  title: string;
  group: string;
  cycle: string;
  vendor: { value: string; source: Source; mark: string; note: string } | null;
  requested: ProposalFigure;
  awarded: ProposalFigure;
  paid: ProposalFigure;
  status: { key: string; label: string; mark: string; note: string };
  action: {
    id: string;
    type: string;
    status: string;
    shortId: string;
    drepYesShare: number | null;
  } | null;
  recipientAddress: string | null;
  distributionTransaction: string | null;
};
export type CycleProposalList = {
  group: string;
  cycle: string | null;
  groupName: string;
  cycleLabel: string | null;
  data: CycleProposal[];
  total: number;
  last_page: number;
  current_page: number;
  corrections: { group?: string; cycle?: string };
  droppedFilters: string[];
  cycleTotals: {
    onchain: number;
    submittedNotImported: {
      availability: string;
      value?: number;
      reason?: string;
    };
  };
  readAt: string | null;
  recordState: 'imported' | 'no-cycle';
};
export const getActionsProposals = async (
  query: ProposalListQuery = {},
  signal?: AbortSignal,
): Promise<CycleProposalList> => {
  const response = await axiosInstance.get('/actions-proposals', {
    params: query,
    ...(signal ? { signal } : {}),
  });
  return response.data;
};
