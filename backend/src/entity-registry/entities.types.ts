import type { ProposalFigure } from 'src/actions-proposals/proposal-list.contract';
import type { GovernanceActionFreshness } from 'src/governance-actions/governance-action-record.types';
import type { EntityCatalogue } from './entity-registry.schema';

export type EntityStatus = 'unclaimed' | 'claimed' | 'claimed_wallet_linked';
export type EntityGroup = { slug: string; name: string };
export interface EntityListRow {
  slug: string;
  name: string;
  kind: EntityCatalogue['entities'][number]['kind'];
  status: EntityStatus;
  logoAllowed: boolean;
  logo: { light: string; dark: string; icon: string | null } | null;
  governanceActionsCount: number;
  offChainProposalsCount: number;
  awarded:
    ProposalFigure | { availability: 'group page'; groups: EntityGroup[] };
}
export interface EntitiesPage extends GovernanceActionFreshness {
  data: EntityListRow[];
  totalEntities: number;
  totalItems: number;
  currentPage: number;
  itemsPerPage: 24;
  totalPages: number;
  /** Oldest public-record observation, not the database import or request date. */
  readAt: string | null;
}
