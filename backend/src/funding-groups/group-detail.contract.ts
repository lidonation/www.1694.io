import type { FundingCycle, FundingGroup } from './funding-groups.schema';
import type { ProposalListRow } from '../actions-proposals/proposal-list.contract';

export type GroupIdentity = Pick<
  FundingGroup,
  'slug' | 'name' | 'kind' | 'kindLabel' | 'identitySource'
> &
  (
    | {
        variant: 'entity-linked';
        entity: { id: string; slug: string; href: string };
      }
    | {
        variant: 'standalone';
        logo: FundingGroup['logo'];
        description: string;
        /** Null for a historical record. */
        officialSite: { url: string; host: string } | null;
      }
  );
export type GroupDetailCycle = Pick<
  FundingCycle,
  | 'slug'
  | 'label'
  | 'position'
  | 'state'
  | 'stale'
  | 'pollThreshold'
  | 'startDate'
  | 'endDate'
  | 'dateMeaning'
  | 'steps'
  | 'sources'
  | 'evidence'
  | 'round'
> & { hasRecords: boolean };
export type GroupProcess =
  | { status: 'no-process'; reason: string }
  | {
      status: 'published' | 'dates-unconfirmed';
      fundingModel: FundingGroup['fundingModel'];
      mechanism: FundingGroup['mechanism'];
      cycles: GroupDetailCycle[];
      selectedCycle: string | null;
      defaultCycle: string | null;
      budgetRecords: string;
      participation: FundingGroup['participation'];
    }
  | { status: 'read-failed'; message: string; retryable: true };
export type OwnWorkRecord = Pick<
  ProposalListRow,
  | 'id'
  | 'kind'
  | 'title'
  | 'requested'
  | 'awarded'
  | 'paid'
  | 'reportedFigures'
  | 'attribution'
  | 'statusEvidence'
> & {
  evidence: { url: string; readAt: string }[];
  recordHref: string;
};
export type GroupDetail = {
  identity: GroupIdentity;
  fundingRoles: FundingGroup['fundingRoles'];
  relationships: FundingGroup['relationships'];
  reportedFigures: FundingGroup['reportedFigures'];
  correction: {
    corrected: boolean;
    requestedCycle: string | null;
    cycle: string | null;
  };
  process: GroupProcess;
  ownWork: {
    status:
      'records' | 'not-applicable' | 'no-verified-records' | 'read-failed';
    records: OwnWorkRecord[];
    coverage: string;
    retryable?: true;
  };
  provenance: {
    sources: FundingGroup['sources'];
    evidence: FundingGroup['evidence'];
    coverage: string[];
  };
};
