import { z } from 'zod';
import { urls } from '@/constants/urls';
import { linkedContract } from '@/lib/treasuryTracking';
import {
  catalystGroupSlug,
  hasCatalystProposals,
} from '@/lib/catalystProposals';
import { logoPlate } from '@/lib/fundingGroups';
import { actionStatuses, actionTypes } from '@/lib/governanceActionParams';
import { entityKinds } from '@/lib/entityDirectory';
import { isEntitySlug } from '@/lib/entityRoutes';
import { instant } from '@/lib/valueFormatters';
import type {
  EntityStatus,
  LinkedWalletProps,
} from '@/components/entities/entity.types';
import { governanceActionPath } from '@/lib/governanceActionRoute';

// The contract of GET /entities/:slug (#498) and its paged lists. Anything
// outside it fails the read rather than rendering a guessed detail.
const day = z.string().refine((value) => instant(value) !== null);
// Curated assets stay on the frontend; approved uploads are served by the API.
const logoPath = z
  .string()
  .regex(
    /^\/(?:images\/funding-groups\/[a-z0-9-]+\.(?:png|svg|webp)|entity-logos\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/,
  );
const lovelace = z.string().regex(/^\d+$/);
const sourced = <T extends z.ZodType>(value: T) =>
  z.object({
    value,
    source: z.enum(['public_record', 'entity']),
    recordedOn: day,
  });
const page = <T extends z.ZodType>(row: T) =>
  z.object({
    data: z.array(row),
    totalItems: z.number().int().nonnegative(),
    currentPage: z.number().int().positive(),
    itemsPerPage: z.number().int().positive(),
    totalPages: z.number().int().nonnegative(),
  });

export const entityActionSchema = z.object({
  id: z.string().min(1),
  type: z.enum(actionTypes).nullable(),
  status: z.enum(actionStatuses).nullable(),
  title: z.string().nullable(),
  /** Absent from an older API. */
  withdrawalTotalLovelace: z.string().regex(/^\d+$/).nullish(),
  basis: z.enum(['action_metadata', 'public_record', 'lido_nation']),
  recordedOn: day,
});
const fundingAmountSchema = z.union([
  z.object({
    value: z.number().finite().nonnegative(),
    currency: z.enum(['ADA', 'USDM']),
  }),
  z.object({
    availability: z.enum(['not published', 'not imported', 'not awarded']),
  }),
]);
export const entityProposalSchema = z.object({
  id: z.string().min(1),
  title: z.string(),
  group: z.object({ slug: z.string(), name: z.string() }),
  cycle: z.object({ slug: z.string(), label: z.string() }),
  status: z.object({
    key: z.string(),
    label: z.string(),
    interfaceLabel: z.enum(['funded', 'not-funded']).optional(),
  }),
  /** Absent from an API older than this page. */
  funding: z
    .object({
      requested: fundingAmountSchema,
      awarded: fundingAmountSchema,
      distributed: fundingAmountSchema,
    })
    .optional(),
});

const reportedSource = z.object({
  kind: z.literal('reported'),
  reports: z
    .array(z.object({ name: z.string().min(1), url: z.string(), readAt: day }))
    .min(1),
  readAt: day,
});
const figureSource = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('on chain'), readAt: day }),
  reportedSource,
  z.object({ kind: z.literal('entity'), recordedOn: day }),
]);
export const entityLinkKinds = [
  'website',
  'x',
  'github',
  'cardano_forum',
] as const;
export const notAttributableReasons = [
  'return-shared-by-cycle',
  'return-shared-by-group',
  'mixed-currencies',
  'shared-between-entities',
  'shared-project',
] as const;
const tokenAmount = z.object({
  ticker: z.string().min(1),
  amount: z.string().regex(/^\d+(?:\.\d+)?$/),
});
const tokens = z.array(tokenAmount);
/** Absent from an API older than #872. */
const projectTotal = {
  tokens: tokens.optional(),
  countedOnce: z.number().int().positive().optional(),
};
const figure = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('amount'),
    amount: lovelace,
    source: figureSource,
    excludesShared: z.number().int().positive().optional(),
    ...projectTotal,
  }),
  z.object({
    kind: z.literal('zero'),
    amount: z.literal('0'),
    source: z.object({ kind: z.literal('on chain'), readAt: day }),
    excludesShared: z.number().int().positive().optional(),
    ...projectTotal,
  }),
  z.object({ kind: z.literal('not published') }),
  z.object({
    kind: z.literal('not attributable'),
    reason: z.enum(notAttributableReasons),
  }),
]);
const milestones = z.object({
  kind: z.literal('milestones'),
  completed: z.number().int().nonnegative(),
  // None are left to count once every milestone was cancelled.
  total: z.number().int().nonnegative(),
  readAt: day.optional(),
  excludesShared: z.number().int().positive().optional(),
  ...projectTotal,
});

const awardsGap = z.enum(['unpublished', 'shared', 'catalyst']);
/** Awards of every program, one amount per currency; absent from an older API. */
export const awardedTotals = z.object({
  totals: tokens,
  missing: z.array(awardsGap).optional(),
});
export type AwardedTotals = z.infer<typeof awardedTotals>;

const awardSource = z.discriminatedUnion('kind', [
  z.object({
    kind: z.enum(['action', 'proposal']),
    id: z.string().min(1),
    title: z.string().nullable(),
  }),
  z.object({ kind: z.enum(['entity', 'catalyst']) }),
]);
/** One award behind the totals: its amount, or why it is not counted. */
const awardItem = awardSource.and(
  z.union([
    z.object({ amount: tokenAmount }),
    z.object({ notCounted: awardsGap, ticker: z.string().optional() }),
  ]),
);
export type AwardItem = z.infer<typeof awardItem>;

/** Paid under the entity's own USDM agreements; absent from an API older than #884. */
export const usdmPayments = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('amount'),
    currency: z.literal('USDM'),
    amount: z.string().regex(/^\d+(?:\.\d+)?$/),
    source: reportedSource,
    excludesShared: z.number().int().positive().optional(),
  }),
  z.object({
    kind: z.literal('not attributable'),
    reason: z.literal('shared-between-entities'),
  }),
]);

// A link in force from the wallet-link API (#516), shaped for the LinkedWallet row.
const linkedWallet = z
  .object({
    stakeAddress: z.string().min(1),
    action: z.object({
      id: z.string().regex(/^gov_action1[a-z0-9]+$/),
      title: z.string().nullable(),
    }),
    method: z.enum([
      'signed_message',
      'signed_message_offline',
      'transaction',
      'transaction_reviewed',
    ]),
    provedAt: day,
    sharedWithActions: z.number().int().nonnegative().nullable(),
  })
  .transform((wallet): LinkedWalletProps => ({
    stakeAddress: wallet.stakeAddress,
    action: {
      title: wallet.action.title ?? wallet.action.id,
      href: `${governanceActionPath}/${encodeURIComponent(wallet.action.id)}`,
    },
    method: wallet.method.startsWith('transaction')
      ? 'transaction'
      : 'signed-message',
    provedAt: wallet.provedAt,
    otherActions: wallet.sharedWithActions,
  }));

export const entityProfileSchema = z
  .object({
    id: z.string(),
    slug: z.string().refine(isEntitySlug),
    identity: z.object({
      name: sourced(z.string().min(1)),
      kind: sourced(z.enum(entityKinds)),
      status: sourced(
        z.enum(['unclaimed', 'claimed', 'claimed_wallet_linked']),
      ),
      description: sourced(z.string()).nullable(),
      logo: sourced(
        z.object({
          light: logoPath,
          dark: logoPath,
          permission: z.string(),
          lightTreatment: z.string().optional(),
        }),
      ).nullable(),
      links: z.array(
        sourced(z.string().regex(/^https?:\/\/[^\s]+$/)).extend({
          kind: z.enum(entityLinkKinds),
        }),
      ),
    }),
    governanceActions: page(entityActionSchema),
    linkedWallets: z.array(linkedWallet),
    alsoOn1694: z.object({
      groups: z.array(z.object({ slug: z.string(), name: z.string() })),
      dreps: z.array(z.object({ id: z.string(), network: z.string() })),
    }),
    catalystGroup: catalystGroupSlug,
    hasCatalystProposals,
    readAt: day,
    stale: z.boolean(),
    proposals: page(entityProposalSchema).optional(),
    awardedTotals: awardedTotals.optional(),
    /** Absent from an API older than #908. */
    awardItems: z.array(awardItem).optional(),
    funds: z
      .object({
        kind: z.literal('figures'),
        awarded: figure,
        distributed: z.union([figure, milestones]),
        returned: figure,
        sharedProjects: z
          .array(
            z.object({
              id: z.string(),
              title: z.string().nullable(),
              url: z.url({ protocol: /^https$/ }).nullable(),
              paid: tokens,
              readAt: day.optional(),
            }),
          )
          .optional(),
        contracts: z.array(linkedContract).optional(),
        paidInUsdm: usdmPayments.optional(),
        onlyUsdm: z.literal(true).optional(),
      })
      .optional(),
  })
  // A group-entity has neither (#498); one without the other is outside the contract.
  .refine((profile) => !profile.proposals === !profile.funds);

export type EntityProfile = z.infer<typeof entityProfileSchema>;
export type EntityProfileAction = z.infer<typeof entityActionSchema>;
export type EntityProfileProposal = z.infer<typeof entityProposalSchema>;
export type EntityFunds = NonNullable<EntityProfile['funds']>;
export type EntityFundsFigure = EntityFunds['awarded'];

export type EntityProfileResult =
  | { status: 'found'; value: EntityProfile }
  | { status: 'moved'; slug: string }
  | { status: 'not-found' }
  | { status: 'failed' };

const movedSchema = z.object({
  slug: z.string().refine(isEntitySlug),
  redirected: z.literal(true),
});

/** Read one API answer: a profile, a retired alias, or nothing usable. */
export function entityProfileFromBody(body: unknown): EntityProfileResult {
  const moved = movedSchema.safeParse(body);
  if (moved.success) return { status: 'moved', slug: moved.data.slug };
  const profile = entityProfileSchema.safeParse(body);
  return profile.success
    ? { status: 'found', value: profile.data }
    : { status: 'failed' };
}

/** The API's name for a status, as the status badge takes it. */
export const entityBadgeStatus = (
  status: EntityProfile['identity']['status']['value'],
): EntityStatus =>
  status === 'claimed_wallet_linked' ? 'wallet-linked' : status;
export const entityStatus = (profile: EntityProfile) =>
  entityBadgeStatus(profile.identity.status.value);

/** Proposals and figures of its own; a group-entity has neither (#498). */
export function hasOwnFigures(
  profile: EntityProfile,
): profile is EntityProfile &
  Required<Pick<EntityProfile, 'proposals' | 'funds'>> {
  return Boolean(profile.proposals && profile.funds);
}

/** Uploaded logos are served by the API; catalogue logos ship with the site. */
export const entityLogoUrl = (path: string) =>
  path.startsWith('/entity-logos/')
    ? `${urls.baseServerUrl.replace(/\/$/, '')}${path}`
    : path;

/** A logo is published only with its permission (spec 17 section 6.1), in both themes. */
export function entityLogo(profile: EntityProfile) {
  const logo = profile.identity.logo?.value;
  if (!logo) return null;
  return {
    light: entityLogoUrl(logo.light),
    dark: entityLogoUrl(logo.dark),
    plate: logoPlate(logo.lightTreatment ?? ''),
  };
}

export const entityProfilePreview = 3;
