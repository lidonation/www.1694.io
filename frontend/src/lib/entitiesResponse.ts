import { z } from 'zod';
import { catalystGroupSlug, hasCatalystProposals } from './catalystProposals';
import { awardSources } from './entityBodyOfWork';
import {
  entityKinds,
  entityDirectoryPageSize,
  entityTablePageSize,
} from './entityDirectory';
import { awardedTotals, usdmPayments } from './entityProfile';

const instant = z.iso.datetime({ offset: true });
const date = z.union([z.iso.date(), instant]);
const count = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const source = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('on chain'), readAt: date }),
  z.object({
    kind: z.literal('reported'),
    readAt: date,
    reports: z.array(z.unknown()),
  }),
  z.object({ kind: z.literal('entity'), recordedOn: date }),
]);
const reason = z.enum([
  'return-shared-by-cycle',
  'return-shared-by-group',
  'mixed-currencies',
  'shared-between-entities',
  'shared-project',
]);
const awarded = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('amount'),
    amount: z.string().regex(/^[0-9]+$/),
    source,
    excludesShared: z.number().int().positive().optional(),
  }),
  z.object({
    kind: z.literal('zero'),
    amount: z.literal('0'),
    source: z.object({ kind: z.literal('on chain'), readAt: date }),
    excludesShared: z.number().int().positive().optional(),
  }),
  z.object({ kind: z.literal('not published') }),
  z.object({ kind: z.literal('not attributable'), reason }),
  z.object({ kind: z.literal('on group page'), groups: z.array(z.string()) }),
]);
const image = z
  .string()
  .regex(
    /^\/(?:images\/funding-groups\/[a-z0-9-]+\.(?:png|svg|webp)|entity-logos\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/,
  );
export const entitiesResponse = z.object({
  data: z
    .array(
      z.object({
        slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
        name: z.string().min(1),
        kind: z.enum(entityKinds),
        status: z.enum(['unclaimed', 'claimed', 'claimed_wallet_linked']),
        logoAllowed: z.boolean(),
        logo: z
          .object({
            light: image,
            dark: image,
            icon: image.nullable(),
            plate: z.enum(['dark', 'light']).default('light'),
          })
          .nullable(),
        governanceActionsCount: count,
        offChainProposalsCount: count,
        awarded,
        awardedTotals: awardedTotals.optional(),
        paidInUsdm: usdmPayments.optional(),
        // The table's columns (#912). An older API has none of them, and a
        // funding group has only the two action counts.
        actionsReceivedCount: count.optional(),
        actionsAdministeredCount: count.optional(),
        paidTotals: awardedTotals.optional(),
        fundingSources: z.array(z.enum(awardSources)).optional(),
        unavailableSources: z.array(z.enum(awardSources)).optional(),
        lastAwardDate: date.nullish(),
        catalystGroup: catalystGroupSlug,
        hasCatalystProposals,
      }),
    )
    .max(entityTablePageSize),
  totalEntities: count,
  totalItems: count,
  currentPage: count.min(1),
  itemsPerPage: z.literal([entityDirectoryPageSize, entityTablePageSize]),
  totalPages: count,
  readAt: date.nullable(),
  // Older API builds do not send it.
  catalystReadAt: instant.nullish(),
  updatedAt: instant.nullable(),
  epoch: count.nullable(),
  chainEpoch: count.nullable(),
  stale: z.boolean().nullable(),
});
export type EntitiesPage = z.infer<typeof entitiesResponse>;
export type EntityListRow = EntitiesPage['data'][number];
