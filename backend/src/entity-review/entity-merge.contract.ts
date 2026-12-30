import { z } from 'zod';
import type { PublicLinkedWallet } from '../entity-wallet-links/entity-wallet-links.contract';
import {
  reviewEntitySlugSchema,
  type ReviewManager,
  type ReviewTiedAction,
} from './entity-lookup.contract';
import type { ReviewEntity } from './review-entity';

/** `GET /entity-review/entities/:slug/merge?with=<slug>`: the other entry. */
export const mergeComparisonQuerySchema = z.object({
  with: reviewEntitySlugSchema,
});
export type MergeComparisonQuery = z.infer<typeof mergeComparisonQuerySchema>;

/** `POST /entity-review/entities/:slug/merge`: `:slug` goes, `into` stays (spec 18 section 11). */
export const mergeEntitiesSchema = z.strictObject({
  into: reviewEntitySlugSchema,
});
export type MergeEntities = z.infer<typeof mergeEntitiesSchema>;

/** The audit reason of every merge: spec 18 section 8 gives the merge no reviewer's words. */
export const MERGE_REASON = 'The same organisation was listed twice';

/** How and when an entry was created: its first Record entry. */
export type MergeEntryCreated = {
  at: string;
  by: 'Public record' | 'Lido Nation' | 'The entity';
  change: string;
};

export type MergeProposal = {
  source: string;
  id: string;
  /** The curated proposal's title, or null when its snapshot names none. */
  title: string | null;
  recordedOn: string;
};

/** One column of `Review: Merge entries` (spec 18 section 6.1). */
export type MergeEntry = {
  entity: ReviewEntity;
  status: 'unclaimed' | 'claimed' | 'claimed_wallet_linked';
  created: MergeEntryCreated;
  managers: ReviewManager[];
  actions: ReviewTiedAction[];
  proposals: MergeProposal[];
  groups: { slug: string; name: string }[];
  linksInForce: PublicLinkedWallet[];
};

/**
 * What the reviewer must settle before the two entries can be merged; each needs a decision
 * this merge does not make for them. The merge answers 409 while any is left.
 */
export type MergeBlocker =
  /** One account has a waiting claim on one entry and a waiting or approved claim on the other. */
  | { kind: 'claims'; claimIds: [string, string] }
  | {
      /** Both entries have a link in force, or both an open tie request, for one action; or one ties an action the other untied. */
      kind: 'wallet_links' | 'tie_requests' | 'untied_action';
      network: 'mainnet' | 'preview' | 'preprod';
      actionRef: string;
    }
  | {
      /** Both entries have an open request about the same work (#892). */
      kind: 'work_requests';
      network: 'mainnet' | 'preview' | 'preprod';
      work: string;
    };

export type MergeComparison = {
  /** `:slug` first, then `with`. */
  entries: [MergeEntry, MergeEntry];
  /** The slug the page proposes keeps: the claimed one, else the older. */
  proposedToStay: string;
  blockers: MergeBlocker[];
};

export type MergedEntities = {
  merged: Pick<ReviewEntity, 'id' | 'slug' | 'name'>;
  into: Pick<ReviewEntity, 'id' | 'slug' | 'name'>;
  mergedAt: string;
  recordId: string;
};
