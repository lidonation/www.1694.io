import type {
  AwardedTotals,
  EntityFigure,
  EntityFunds,
  EntityUsdmPayments,
} from './entity-funds.contract';
import type { AwardSource } from './entity-awards.contract';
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
  /** Every tie: the actions it received and those it only administers. */
  governanceActionsCount: number;
  actionsReceivedCount: number;
  actionsAdministeredCount: number;
  offChainProposalsCount: number;
  awarded: EntityFigure | Extract<EntityFunds, { kind: 'on group page' }>;
  /** Every program together, Project Catalyst included; the awarded order. Absent for a group. */
  awardedTotals?: AwardedTotals;
  /** Beside Awarded. */
  paidInUsdm?: EntityUsdmPayments;
  /** Paid out so far by every program, per currency, a verified 0 included. Absent for a group. */
  paidTotals?: AwardedTotals;
  /** Who funded it, as its own list of awards says. Absent for a group, like the next three. */
  fundingSources?: AwardSource[];
  /** Sources that could not be read, so the count and date leave them out. Absent when all were. */
  unavailableSources?: AwardSource[];
  awardsCount?: number;
  /** Null when no award has a published date; never a guess. */
  lastAwardDate?: string | null;
  /** Catalyst Explorer group slug when one is linked. */
  catalystGroup: string | null;
  /** Whether Project Catalyst proposals are linked, by group or one by one. */
  hasCatalystProposals: boolean;
}
export interface EntitiesPage extends GovernanceActionFreshness {
  data: EntityListRow[];
  totalEntities: number;
  totalItems: number;
  currentPage: number;
  itemsPerPage: number;
  totalPages: number;
  /** Oldest public-record observation, not the database import or request date. */
  readAt: string | null;
  /** When the saved Project Catalyst awards of these rows were read, the oldest one. Null without any. */
  catalystReadAt: string | null;
}
