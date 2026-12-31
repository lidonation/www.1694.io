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
  'Wallet linked by transaction': 'walletLinkedTransaction',
  'Wallet link withdrawn': 'walletWithdrawn',
  'Wallet link revoked': 'walletRevoked',
} as const;
const recordBase = z.object({
  id: z.string().min(1),
  recordedAt: z.string().refine((value) => instant(value) !== null),
  author: z
    .unknown()
    .transform((value) =>
      value === 'The entity' || value === 'Lido Nation'
        ? value
        : ('Public record' as const),
    ),
});
const text = z.string();
const changed = z.object({ old: text.nullable(), new: text });
const templatedRecord = z.discriminatedUnion('key', [
  z.object({
    key: z.enum([
      'claim_approved',
      'second_manager_approved',
      'logo_added',
      'logo_changed',
      'manager_removed',
      'manager_stopped',
      'last_manager_stopped',
      'last_manager_removed',
    ]),
    params: z.object({}),
  }),
  z.object({
    key: z.enum(['name_changed', 'website_changed']),
    params: changed,
  }),
  z.object({
    key: z.literal('link_revoked'),
    params: z.object({ address: text, reason: text }),
  }),
  z.object({
    key: z.literal('action_tied'),
    params: z.object({ title: text }),
  }),
  z.object({
    key: z.literal('action_untied'),
    params: z.object({ title: text, reason: text }),
  }),
  z.object({
    key: z.literal('drep_linked'),
    params: z.object({ drepId: text }),
  }),
  z.object({
    key: z.literal('drep_unlinked'),
    params: z.object({ drepId: text, reason: text }),
  }),
  z.object({ key: z.literal('work_added'), params: z.object({ work: text }) }),
  z.object({
    key: z.enum(['work_linked', 'work_unlinked']),
    params: z.object({ work: text, award: text }),
  }),
  z.object({ key: z.literal('merged'), params: z.object({ entry: text }) }),
  z.object({
    key: z.literal('plutus_link_published'),
    params: z.object({ address: text, action: text }),
  }),
]);
export const entityRecordEntrySchema = recordBase.and(
  z.union([
    templatedRecord,
    z.object({
      change: z.enum(
        Object.keys(entityRecordChanges) as [
          keyof typeof entityRecordChanges,
          ...(keyof typeof entityRecordChanges)[],
        ],
      ),
      // Only an explicitly public API reason, never a private audit endpoint.
      reason: z.string().optional(),
    }),
  ]),
);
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
