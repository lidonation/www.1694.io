import { z } from 'zod';

// One runtime contract for the public list: the server seed validates with it and
// the browser types derive from it, so the two cannot drift apart.
const source = z.object({ name: z.string(), url: z.url(), readAt: z.string() });
const figure = z.union([
  z.object({
    availability: z.enum(['measured', 'reported']),
    value: z.number(),
    unit: z.literal('ADA'),
    source,
    mark: z.string(),
    note: z.string(),
  }),
  z.object({
    availability: z.enum(['not published', 'not imported']),
    reason: z.string(),
  }),
]);
export const cycleProposalListSchema = z.object({
  group: z.string(),
  cycle: z.string().nullable(),
  groupName: z.string(),
  cycleLabel: z.string().nullable(),
  data: z.array(
    z.object({
      id: z.string(),
      kind: z.enum(['proposal', 'award', 'programme']),
      title: z.string(),
      group: z.string(),
      cycle: z.string(),
      vendor: z
        .object({
          value: z.string(),
          source,
          mark: z.string(),
          note: z.string(),
        })
        .nullable(),
      requested: figure,
      awarded: figure,
      paid: figure,
      status: z.object({
        key: z.string(),
        label: z.string(),
        mark: z.string(),
        note: z.string(),
      }),
      action: z
        .object({
          id: z.string(),
          type: z.string(),
          status: z.string(),
          shortId: z.string(),
          drepYesShare: z.number().nullable(),
        })
        .nullable(),
      recipientAddress: z.string().nullable(),
      distributionTransaction: z.string().nullable(),
    }),
  ),
  total: z.number(),
  last_page: z.number(),
  current_page: z.number(),
  corrections: z.object({
    group: z.string().optional(),
    cycle: z.string().optional(),
  }),
  droppedFilters: z.array(z.string()),
  cycleTotals: z.object({
    onchain: z.number(),
    submittedNotImported: z.object({
      availability: z.string(),
      value: z.number().optional(),
      reason: z.string().optional(),
    }),
  }),
  readAt: z.string().nullable(),
  recordState: z.enum(['imported', 'no-cycle']),
});

export type ProposalFigure = z.infer<typeof figure>;
export type CycleProposalList = z.infer<typeof cycleProposalListSchema>;
export type CycleProposal = CycleProposalList['data'][number];
