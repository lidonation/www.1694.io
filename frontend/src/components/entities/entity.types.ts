import type { ReactNode } from 'react';
import type { entityKinds } from '@/lib/entityDirectory';
import type { AwardedTotals } from '@/lib/entityProfile';

export type EntityKind = (typeof entityKinds)[number];

/** Spec 17 section 6.2: a link only "Last confirmed" still counts as linked. */
export type EntityStatus = 'unclaimed' | 'claimed' | 'wallet-linked';

export type EntityReference = {
  slug: string;
  name: string;
  status: EntityStatus;
  /** Present only where 1694.io has permission to show the logo. */
  logoUrl?: string | null;
  /** The dark-theme variant of logoUrl, under the same permission. */
  darkLogoUrl?: string | null;
  /** A white logo that needs a dark plate in the light theme. */
  logoPlate?: 'dark' | 'light';
};

/** The card's one headline figure (spec 17 section 5). */
export type EntityCardFigure =
  /** Every program, in each currency. */
  | { kind: 'totals'; totals: AwardedTotals['totals'] }
  | { kind: 'awarded'; lovelace: string }
  | { kind: 'usdm'; amount: string }
  | { kind: 'not-published' }
  | { kind: 'not-attributable'; reason: string }
  | { kind: 'group' };

export type EntityCardProps = {
  entity: EntityReference & { kind: EntityKind };
  governanceActions: number;
  proposals: number;
  figure?: EntityCardFigure;
  /** What the figure leaves out. */
  missing?: AwardedTotals['missing'];
  headingLevel?: 2 | 3;
  /** Whether the entity has Project Catalyst proposals to read. */
  catalyst?: boolean;
};

/** Spec 17 section 9: how the tie between an action and an entity was made. */
export type EntityTieBasis = 'metadata' | 'public-record' | 'person';

export type EntityLineProps = {
  label: 'entity' | 'submitted-by';
  entity: EntityReference;
  basis?: EntityTieBasis;
};

export type EntityLinkBlockProps =
  | { to: 'group'; name: string; groupSlug: string }
  /** `showId` tells apart the DReps of an entity that has several. */
  | { to: 'drep'; name: string; drepId: string; showId?: boolean }
  | { to: 'entity'; name: string; slug: string };

export type WalletLinkMethod = 'signed-message' | 'transaction';

export type LinkedWalletProps = {
  header?: ReactNode;
  children?: ReactNode;
  stakeAddress: string;
  action: { title: string; href: string };
  method: WalletLinkMethod;
  /** ISO instant or calendar date of the last proof. */
  provedAt: string;
  /** How many other governance actions return their deposit to this address. */
  /** Null when the gateway could not count them. */
  otherActions: number | null;
  /** Public and manager views only: never inside signing, proof or review. */
  showHandle?: boolean;
};
