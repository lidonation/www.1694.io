import { z } from 'zod';

export const CATALYST_EXPLORER_WEB = 'https://www.catalystexplorer.com';

/** A number, or one in a string. An empty string is refused, since `Number('')` is 0. */
const amountSchema = z
  .union([z.number(), z.string().trim().min(1).pipe(z.coerce.number())])
  .nullable();

/** A proposal row from Catalyst Explorer's public `/api/proposals`. */
export const upstreamProposalSchema = z.object({
  id: z.string().min(1),
  title: z.string(),
  status: z.string().nullable(),
  funding_status: z.string().nullable(),
  amount_requested: amountSchema,
  amount_received: amountSchema,
  currency: z.string().nullable(),
  link: z.string().nullable(),
  slug: z.string().nullable().optional(),
  fund: z.object({ title: z.string().nullable() }).nullable(),
  campaign: z.object({ title: z.string().nullable() }).nullable(),
});
export type UpstreamProposal = z.infer<typeof upstreamProposalSchema>;

export const upstreamPageSchema = z.object({
  data: z.array(upstreamProposalSchema),
  next_page_url: z.string().nullable().optional(),
  // Required: it is how an ignored filter and a short reply are caught.
  total: z.number().int().nonnegative(),
});
