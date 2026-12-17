import { z } from 'zod';

export const syncedProposalId = /^[a-f0-9]{24}$/;
export const syncedProposalMetadata = z.object({
  moduleId: z.string().regex(syncedProposalId).nullable(),
  ekklesiaId: z.string().regex(syncedProposalId).nullable(),
  withdrawn: z.boolean(),
});
export const syncedProposalText = z.object({
  summary: z.string().nullable(),
  rationale: z.string().nullable(),
  viewUrl: z.url({ protocol: /^https$/ }).refine((value) => {
    const url = new URL(value);
    return !url.username && !url.password;
  }),
  withdrawn: z.boolean(),
});
export const syncedProposalPoll = z.object({
  yesShare: z.number().min(0).max(100).nullable(),
  responses: z.int().nonnegative(),
  state: z.enum(['live', 'historical-final', 'certified']),
  certifiedAt: z.iso.datetime().nullable(),
});
