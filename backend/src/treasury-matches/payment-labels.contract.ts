import { z } from 'zod';
import { mirWithdrawalId } from '../actions-proposals/mir-withdrawal.contract';

const text = z.string().trim().min(1);

const labelEntrySchema = z
  .strictObject({
    /** One pot, one epoch and one kind (#922). It is the key of the payment everywhere. */
    id: z.string().regex(mirWithdrawalId),
    /** 'report-only' has a source to show and no purpose of ours. */
    status: z.enum(['sourced', 'open', 'report-only']),
    purpose: text.nullable(),
    catalystFunds: z
      .array(z.int().positive())
      .refine(
        (funds) => new Set(funds).size === funds.length,
        'A fund can be in an entry only once',
      ),
    entityId: text.nullish(),
    sources: z.array(
      z.strictObject({ url: z.url({ protocol: /^https$/ }), supports: text }),
    ),
    /** For the people who maintain the file. It is not stored. */
    openQuestion: text.nullable(),
    readAt: z.iso.date(),
    checkedBy: text.nullable(),
    checkedAt: z.iso.date().nullable(),
  })
  .superRefine((entry, context) => {
    const refuse = (message: string) =>
      context.addIssue({ code: 'custom', message: `${entry.id}: ${message}` });
    if ((entry.status === 'sourced') !== (entry.purpose !== null))
      refuse('only a sourced entry has a purpose, and it needs one');
    if ((entry.status === 'open') !== (entry.sources.length === 0))
      refuse('only an open entry has no source');
    if (!entry.purpose && (entry.catalystFunds.length || entry.entityId))
      refuse('a fund or an entity needs a purpose');
    if ((entry.checkedBy === null) !== (entry.checkedAt === null))
      refuse('a review needs a person and a day');
    if (entry.checkedAt !== null && entry.checkedAt < entry.readAt)
      refuse('the review is from before the sources were read');
    if (entry.status === 'open' && entry.checkedBy !== null)
      refuse('an open entry has nothing to confirm');
  });

/** A dated file of labels, such as `data/early-treasury-purposes-2026-12-31.json`. */
export const labelFileSchema = z.strictObject({
  network: z.enum(['mainnet', 'preview', 'preprod']),
  readAt: z.iso.date(),
  entries: z
    .array(labelEntrySchema)
    .min(1)
    .refine(
      (entries) => new Set(entries.map(({ id }) => id)).size === entries.length,
      'An entry can be in a file only once',
    ),
});

/** What a confirmed label says about one payment. */
export interface PaymentLabel {
  /** Null when the sources are all we show, as for the payment of October 2021. */
  purpose: string | null;
  catalystFunds: number[];
  entity: { slug: string; name: string } | null;
  sources: Array<{ url: string; supports: string }>;
  readOn: string;
  reviewer: string;
  reviewedOn: string;
}
