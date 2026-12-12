import type {
  GovernanceActionStatus,
  GovernanceActionType,
} from './governance-actions.schemas';

export interface GovernanceActionListRow {
  id: string;
  txHash: string;
  certIndex: number;
  title: string | null;
  type: GovernanceActionType;
  status: GovernanceActionStatus;
  statusEpoch: number | null;
  statusDate: string | null;
  expirationEpoch: number | null;
  expirationDate: string | null;
  submissionEpoch: number | null;
  submissionDate: string | null;
  /** Exact integer lovelace, never a floating-point ada conversion. */
  withdrawalTotalLovelace: string | null;
  group: { slug: string; name: string } | null;
  cycle: { slug: string; label: string } | null;
  isMandate: boolean | null;
}
export interface GovernanceActionsPage {
  data: GovernanceActionListRow[];
  totalItems: number;
  currentPage: number;
  itemsPerPage: number;
  totalPages: number;
  updatedAt: string | null;
  epoch: number | null;
  chainEpoch: number | null;
  /** Null means age cannot be established, not fresh. */
  stale: boolean | null;
}
