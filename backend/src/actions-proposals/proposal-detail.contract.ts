import { z } from 'zod';
import { KINDS_OF_WORK } from '../kinds-of-work/kinds-of-work';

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
    /** Whether the last good reading of Sundae's site lists it, so a link to it works. */
    onSundae: z.boolean().optional(),
    /** What most of its money pays for; null until a person has confirmed it (#941). */
    kindOfWork: z.enum(KINDS_OF_WORK).nullable().optional(),
    currency: text,
    source: detailSourceSchema,
    link: z.enum(['matched', 'stated']),
    note: text,
    title: text.nullable().optional(),
    /** The other actions this project pays for. */
    sharedWith: z.array(text).optional(),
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
          /** The label its project gives it, which two milestones can share. */
          id: text,
          /** Its place in the contract, counted from 1. It never changes. */
          position: z.int().positive(),
          /** A milestone that pays in two assets has a row for each. */
          asset: text,
          amount: z.string().regex(/^\d+(?:\.\d+)?$/),
          state: z.enum([
            'paid',
            'scheduled',
            'paused',
            'cancelled',
            'replaced',
          ]),
          claimFrom: z.iso.datetime(),
          /** When and where the chain last changed it: for a paid one, its payment. */
          changedAt: z.iso.datetime(),
          txHash: z.string().regex(/^[0-9a-f]{64}$/),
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
    // Real projects repeat labels, so only the position tells milestones apart.
    const rows =
      contract.milestones?.map((m) => `${m.position} ${m.asset}`) ?? [];
    if (new Set(rows).size !== rows.length)
      ctx.addIssue({ code: 'custom', message: 'Duplicate milestone position' });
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

/** A contract reader supplies source-dated snapshots; progress is computed from its actual milestone rows. */
export function contractProgress<C extends ContractSnapshot>(
  contracts: C[],
  aggregate?: ProposalDetailInput['adaParts'],
  /** Why there is no contract to show. */
  reason = 'No vendor contract data has been imported.',
) {
  const matched = contracts.some((c) => c.link === 'matched');
  if (!contracts.length)
    return {
      mode: 'unavailable' as const,
      contracts,
      matched,
      availability: 'not imported' as const,
      reason,
    };
  if (contracts.some((c) => c.currency !== 'ADA')) {
    const complete = contracts.every((c) => c.milestones !== undefined);
    // Each milestone once, whatever number of assets it pays in. One that was
    // cancelled or replaced is no longer there to complete.
    const milestones = contracts.flatMap((c) => [
      ...new Map(
        c.milestones
          ?.filter((m) => m.state !== 'cancelled' && m.state !== 'replaced')
          .map((m) => [m.position, m]),
      ).values(),
    ]);
    return {
      mode: 'milestones' as const,
      contracts,
      matched,
      availability: complete
        ? ('measured' as const)
        : ('not imported' as const),
      completed: complete
        ? milestones.filter((m) => m.state === 'paid').length
        : null,
      total: complete ? milestones.length : null,
    };
  }
  if (aggregate)
    return {
      mode: 'ada' as const,
      contracts,
      matched,
      availability: 'measured' as const,
      parts: aggregate,
    };
  const complete = contracts.every((c) => c.parts !== undefined);
  return {
    mode: 'ada' as const,
    contracts,
    matched,
    availability: complete ? ('measured' as const) : ('not imported' as const),
    parts: complete
      ? contracts.reduce(
          (sum, c) => ({
            paid: sum.paid + c.parts.paid,
            scheduled: sum.scheduled + c.parts.scheduled,
            paused: sum.paused + c.parts.paused,
            cancelled: sum.cancelled + c.parts.cancelled,
          }),
          { paid: 0, scheduled: 0, paused: 0, cancelled: 0 },
        )
      : null,
  };
}
