import type {
  AwardedTotals,
  EntityFigure,
  EntityFunds,
  EntityUsdmPayments,
} from './entity-funds.contract';
import type { GovernanceActionFreshness } from 'src/governance-actions/governance-action-record.types';
import type { EntityCatalogue } from './entity-registry.schema';

export type EntityStatus = 'unclaimed' | 'claimed' | 'claimed_wallet_linked';
export interface EntityListRow {
  slug: string;
  name: string;
  kind: EntityCatalogue['entities'][number]['kind'];
  status: EntityStatus;
  logoAllowed: boolean;
  logo: {
    light: string;
    dark: string;
    icon: string | null;
    /** The plate the light-theme logo needs behind it. */
    plate: 'dark' | 'light';
  } | null;
  governanceActionsCount: number;
  offChainProposalsCount: number;
  awarded: EntityFigure | Extract<EntityFunds, { kind: 'on group page' }>;
  /** Every program together, Project Catalyst included; the awarded order. Absent for a group. */
  awardedTotals?: AwardedTotals;
  /** Beside Awarded. */
  paidInUsdm?: EntityUsdmPayments;
  /** Catalyst Explorer group slug when one is linked; proposals are read live. */
  catalystGroup: string | null;
  /** Whether Project Catalyst proposals are linked, by group or one by one. */
  hasCatalystProposals: boolean;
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
