import { z } from 'zod';

const text = z.string().min(1);
export const detailSourceSchema = z.object({
  name: text,
  url: z.url(),
  readAt: z.iso.date(),
});
const amount = z.number().finite().nonnegative();
const unavailable = z.object({
  availability: z.enum(['not published', 'not imported']),
  reason: text,
});
const measured = z.object({
  availability: z.enum(['measured', 'reported']),
  value: amount,
  unit: z.literal('ADA'),
  source: detailSourceSchema,
  mark: z.enum(['verified', 'reported', 'derived', 'matched']),
  note: text,
});
export const returnFigureSchema = z.union([
  unavailable,
  measured.extend({ scanned: text }),
  z.object({
    availability: z.literal('not attributable'),
    reason: text,
    scope: z.enum(['cycle', 'group']),
    figure: measured.extend({ scanned: text }),
  }),
]);
export const contractSnapshotSchema = z
  .object({
    id: text,
    /** The Sundae treasury instance that holds this contract. */
    instance: z
      .string()
      .regex(/^[0-9a-f]{56}$/)
      .optional(),
    currency: text,
    source: detailSourceSchema,
    link: z.enum(['matched', 'stated']),
    note: text,
    parts: z
      .object({
        paid: amount,
        scheduled: amount,
        paused: amount,
        cancelled: amount,
      })
      .optional(),
    milestones: z
      .array(
        z.object({
          id: text,
          amount: z.string().regex(/^\d+(?:\.\d+)?$/),
          state: z.enum(['paid', 'scheduled', 'paused', 'cancelled']),
        }),
      )
      .optional(),
  })
  .superRefine((contract, ctx) => {
    if (contract.currency !== 'ADA' && contract.parts)
      ctx.addIssue({
        code: 'custom',
        message: 'Non-ADA contracts cannot carry ADA distribution parts',
      });
    const ids = contract.milestones?.map((m) => m.id) ?? [];
    if (new Set(ids).size !== ids.length)
      ctx.addIssue({ code: 'custom', message: 'Duplicate milestone id' });
  });
export const proposalDetailInputSchema = z
  .object({
    legacyIds: z.array(text).default([]),
    completed: z.boolean().default(false),
    administrator: text.nullable(),
    contracts: z.array(contractSnapshotSchema),
    adaParts: z
      .object({
        paid: amount,
        scheduled: amount,
        paused: amount,
        cancelled: amount,
        source: detailSourceSchema,
        note: text,
      })
      .optional(),
    noMatchedContract: z.union([unavailable, measured]),
    returned: returnFigureSchema,
    sources: z.array(detailSourceSchema).min(1),
  })
  .superRefine((detail, ctx) => {
    if (
      new Set(detail.contracts.map((c) => c.id)).size !==
      detail.contracts.length
    )
      ctx.addIssue({ code: 'custom', message: 'Duplicate contract id' });
    if (detail.adaParts && detail.contracts.some((c) => c.currency !== 'ADA'))
      ctx.addIssue({
        code: 'custom',
        message: 'Non-ADA contracts cannot carry ADA distribution totals',
      });
  });
export type ProposalDetailInput = z.infer<typeof proposalDetailInputSchema>;
export type ContractSnapshot = z.infer<typeof contractSnapshotSchema>;
