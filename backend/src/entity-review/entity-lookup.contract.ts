import { z } from 'zod';
import { pageNumber, pageSize } from '../common/validation';
import { entitySlugSchema } from '../entity-registry/entity-registry.schema';
import type { EntityPage } from '../entity-registry/entity-profile.contract';
import type {
  LinkMethod,
  PublicLinkedWallet,
} from '../entity-wallet-links/entity-wallet-links.contract';
import type { ReviewEntity } from './review-entity';

/** The directory's name search, paged (spec 18 section 6). */
export const reviewEntitiesQuerySchema = z
  .object({
    q: z.string().trim().max(512).default(''),
    page: pageNumber(1),
    pageSize: pageSize(24),
  })
  .refine((p) => Number.isSafeInteger((p.page - 1) * p.pageSize), {
    path: ['page'],
    message: 'Page offset is too large',
  });
export type ReviewEntitiesQuery = z.infer<typeof reviewEntitiesQuerySchema>;
export const reviewEntitySlugSchema = entitySlugSchema.max(200);

/** What waits on one entity in the queues. */
export type ReviewEntityWaiting = {
  claims: number;
  changes: number;
  ties: number;
};

/** One row of `/review/entities`: Entity, Kind, Managers, Links in force, Waiting. */
export type ReviewEntityRow = {
  entity: ReviewEntity;
  linksInForce: number;
  waiting: ReviewEntityWaiting;
};
export type ReviewEntitiesPage = EntityPage<ReviewEntityRow>;

/** A link that is no longer in force: withdrawn by a manager or revoked by Lido Nation. */
export type ReviewEndedLink = {
  id: string;
  stakeAddress: string;
  action: PublicLinkedWallet['action'];
  method: LinkMethod | null;
  provedAt: string | null;
  state: 'withdrawn' | 'revoked';
  endedBy: 'The entity' | 'Lido Nation';
  endedAt: string;
  reason: string | null;
};

/** A manager as the reviewer removes them: the claim is the handle, never the stake address. */
export type ReviewManager = {
  claimId: string;
  name: string;
  role: string;
  approvedAt: string;
};

export type ReviewTiedAction = {
  ref: string;
  id: string;
  title: string | null;
  basis: 'action_metadata' | 'public_record' | 'lido_nation';
  recordedOn: string;
};

export type ReviewUntiedAction = Omit<
  ReviewTiedAction,
  'basis' | 'recordedOn'
> & { untiedAt: string; reason: string };

/** A DRep linked to the entity (#838), with what the link rests on. */
export type ReviewLinkedDRep = {
  id: string;
  basis: 'public_record' | 'lido_nation';
  recordedOn: string;
  evidence: string;
};

/** One entity's page in the look-up. */
export type ReviewEntityDetail = {
  entity: ReviewEntity;
  status: 'unclaimed' | 'claimed' | 'claimed_wallet_linked';
  linksInForce: PublicLinkedWallet[];
  endedLinks: ReviewEndedLink[];
  managers: ReviewManager[];
  actions: ReviewTiedAction[];
  untiedActions: ReviewUntiedAction[];
  dreps: ReviewLinkedDRep[];
  waiting: ReviewEntityWaiting;
};
