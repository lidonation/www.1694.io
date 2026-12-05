import { z } from 'zod';
import { instant } from '@/lib/valueFormatters';

export const entityRecordPageSize = 24;
// GET /entities/:slug/record publishes only these templates (#498, #507, #516).
// Never render a new free-form audit message as a public change.
export const entityRecordChanges = {
  'Built from the public record': 'built',
  'Claim approved': 'claimed',
  'Name changed': 'name',
  'Description changed': 'description',
  'Logo changed': 'logo',
  'Website changed': 'website',
  'X changed': 'x',
  'GitHub changed': 'github',
  'Cardano Forum changed': 'forum',
  'Reviewed change approved': 'reviewed',
  'Governance action tied': 'actionTied',
  'Governance action tie removed': 'actionUntied',
  'Proposal tied': 'proposalTied',
  'Proposal tie removed': 'proposalUntied',
  'Wallet linked by signed message': 'walletLinked',
  'Wallet linked by signed message, signed offline': 'walletLinkedOffline',
  'Wallet link withdrawn': 'walletWithdrawn',
  'Wallet link revoked': 'walletRevoked',
} as const;
export const entityRecordEntrySchema = z.object({
  id: z.string().min(1),
  recordedAt: z.string().refine((value) => instant(value) !== null),
  change: z.enum(
    Object.keys(entityRecordChanges) as [
      keyof typeof entityRecordChanges,
      ...(keyof typeof entityRecordChanges)[],
    ],
  ),
  author: z
    .unknown()
    .transform((value) =>
      value === 'The entity' || value === 'Lido Nation'
        ? value
        : ('Public record' as const),
    ),
  // Only an explicitly public API reason, never a private audit endpoint.
  reason: z.string().optional(),
});
export const entityRecordSchema = z
  .object({
    data: z.array(entityRecordEntrySchema).max(entityRecordPageSize),
    totalItems: z.number().int().nonnegative(),
    currentPage: z.number().int().positive(),
    itemsPerPage: z.literal(entityRecordPageSize),
    totalPages: z.number().int().nonnegative(),
  })
  .refine((page) => page.currentPage <= Math.max(1, page.totalPages))
  .refine(
    (page) =>
      page.totalPages === Math.ceil(page.totalItems / page.itemsPerPage),
  )
  .refine(
    (page) =>
      page.data.length ===
      Math.min(
        page.itemsPerPage,
        Math.max(
          0,
          page.totalItems - (page.currentPage - 1) * page.itemsPerPage,
        ),
      ),
  )
  .refine(
    (page) =>
      new Set(page.data.map((entry) => entry.id)).size === page.data.length,
  );
export type EntityRecordEntry = z.infer<typeof entityRecordEntrySchema>;
export type EntityRecordPage = z.infer<typeof entityRecordSchema>;
