import type { EntityRecordTemplate } from './entity-record-templates';
import { reviewChanges } from '../entity-review/entity-review.contract';
import {
  walletLinkChanges,
  type PublicLinkedWallet,
} from '../entity-wallet-links/entity-wallet-links.contract';
import { z } from 'zod';
import type {
  AwardedTotals,
  AwardItem,
  EntityFunds,
} from './entity-funds.contract';
import type { ProposalFunding } from '../actions-proposals/proposal-funding';
import { pageNumber, pageSize } from '../common/validation';
import type { EntityCatalogue } from './entity-registry.schema';
import type {
  GovernanceActionStatus,
  GovernanceActionType,
} from '../governance-actions/governance-actions.schemas';

export const entityPageSchema = z
  .object({
    page: pageNumber(1),
    pageSize: pageSize(24),
  })
  .refine((p) => Number.isSafeInteger((p.page - 1) * p.pageSize), {
    path: ['page'],
    message: 'Page offset is too large',
  });
export type EntityPageQuery = z.infer<typeof entityPageSchema>;
export type EntityDetail =
  EntityCatalogue['entities'][number]['details'][number];
export type SourcedDetail<T> = {
  value: T;
  source: 'public_record' | 'entity';
  recordedOn: string;
};
export type EntityPage<T> = {
  data: T[];
  totalItems: number;
  currentPage: number;
  itemsPerPage: number;
  totalPages: number;
};
export const entityPage = <T>(
  data: T[],
  total: number,
  q: EntityPageQuery,
): EntityPage<T> => ({
  data,
  totalItems: total,
  currentPage: q.page,
  itemsPerPage: q.pageSize,
  totalPages: Math.ceil(total / q.pageSize),
});
export type EntityAction = {
  id: string;
  type: GovernanceActionType | null;
  status: GovernanceActionStatus | null;
  title: string | null;
  /** What a treasury withdrawal asks for; null for other actions, or when it cannot be read. */
  withdrawalTotalLovelace: string | null;
  basis: 'action_metadata' | 'public_record' | 'lido_nation';
  /** Whether the entity receives the withdrawal or administers it for others. */
  role: 'recipient' | 'administrator';
  /** Received by another entity too, so its amount cannot be split between them (#499). */
  shared: boolean;
  recordedOn: string;
};
export type EntityProposal = {
  id: string;
  title: string;
  group: { slug: string; name: string };
  cycle: { slug: string; label: string };
  status: { key: string; label: string };
  funding: ProposalFunding;
};
/** Only exact public templates are published. Free-form audit messages are never a public API. */
export const publicEntityChanges = [
  ...Object.values(reviewChanges),
  'Built from the public record',
  'Claim approved',
  'Name changed',
  'Description changed',
  'Logo changed',
  'Website changed',
  'X changed',
  'GitHub changed',
  'Cardano Forum changed',
  'Reviewed change approved',
  ...Object.values(walletLinkChanges),
] as const;
export type PublicEntityRecord = {
  id: string;
  recordedAt: string;
  author: 'The entity' | 'Lido Nation' | 'Public record';
} & (
  | EntityRecordTemplate
  | {
      change: (typeof publicEntityChanges)[number];
      /** Legacy wallet-link endings carry the reason in a separate field. */
      reason?: string;
    }
);
export type EntityProfile = {
  id: string;
  slug: string;
  identity: {
    name: SourcedDetail<string>;
    kind: SourcedDetail<EntityCatalogue['entities'][number]['kind']>;
    status: SourcedDetail<'unclaimed' | 'claimed' | 'claimed_wallet_linked'>;
    description: SourcedDetail<string> | null;
    logo: SourcedDetail<Exclude<EntityDetail['value'], string>> | null;
    links: Array<SourcedDetail<string> & { kind: string }>;
  };
  governanceActions: EntityPage<EntityAction>;
  linkedWallets: PublicLinkedWallet[];
  alsoOn1694: {
    groups: Array<{ slug: string; name: string }>;
    dreps: Array<{ id: string; network: string }>;
  };
  /** Catalyst Explorer group slug when one is linked; proposals are read live. */
  catalystGroup: string | null;
  /** Whether Project Catalyst proposals are linked, by group or one by one. */
  hasCatalystProposals: boolean;
  readAt: string;
  stale: boolean;
  /** Absent for group-entities. */
  proposals?: EntityPage<EntityProposal>;
  /** Absent for group-entities; reuse #499's single aggregate contract. */
  funds?: Omit<Extract<EntityFunds, { kind: 'figures' }>, 'awards'>;
  /** Every program together, Project Catalyst included, as on the directory. Absent for group-entities. */
  awardedTotals?: AwardedTotals;
  /** Each award behind `awardedTotals`, counted or left out (#908). Absent when there is none. */
  awardItems?: AwardItem[];
};
export type EntityRedirect = { slug: string; redirected: true };
